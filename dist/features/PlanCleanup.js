"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.PlanCleanup = exports.cleanupJobKey = exports.cleanupDigest = void 0;
exports.failedFastExecutorStopped = failedFastExecutorStopped;
exports.busyEvidenceFromError = busyEvidenceFromError;
exports.isolationReceiptComplete = isolationReceiptComplete;
exports.cleanupError = cleanupError;
exports.cleanupRelative = cleanupRelative;
exports.isolateRequiredInputPaths = isolateRequiredInputPaths;
exports.classifyCleanupCandidates = classifyCleanupCandidates;
const node_crypto_1 = require("node:crypto");
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const StateStore_1 = require("../state/StateStore");
const FastDeleteContract_1 = require("./FastDeleteContract");
const ObservationRound_1 = require("./ObservationRound");
const ProjectRootMap_1 = require("./ProjectRootMap");
const IsolationEmptyParents_1 = require("./IsolationEmptyParents");
function completedCleanupNode(node) {
    const { sshBinding: _binding, ...identity } = node;
    return identity;
}
function failedFastExecutorStopped(snapshot, node) {
    const failure = snapshot?.batchExecutorFailed;
    return snapshot?.batchExecuting === false && Boolean(failure) && (failure.notStarted === true
        || Number.isInteger(failure.exitCode) && (node.kind === "local" && failure.endProof === "local_managed_exit"
            || node.kind === "remote" && failure.endProof === "remote_window_exit"));
}
function fastObservationAbsent(observation) {
    return observation?.isolationStatus === "gone" ? observation.status === "gone"
        : observation?.isolationStatus === undefined && observation?.status === "gone";
}
const ledgerBaseline = Symbol("cleanupLedgerBaseline");
const clone = (value) => {
    const result = JSON.parse(JSON.stringify(value));
    if (value && typeof value === "object" && Object.prototype.hasOwnProperty.call(value, ledgerBaseline))
        Object.defineProperty(result, ledgerBaseline, { value: clone(value[ledgerBaseline]), writable: true, configurable: true });
    return result;
};
function trackedOperation(value) {
    Object.defineProperty(value, ledgerBaseline, { value: clone(value), writable: true, configurable: true });
    return value;
}
// SimpleSFTP bounds each local/SSH cleanup read at 60 seconds. Let that
// transport finish instead of racing it with a shorter independent deadline.
const CLEANUP_QUERY_TIMEOUT_MS = 65_000;
const cleanupDigest = (value) => (0, node_crypto_1.createHash)("sha256").update(JSON.stringify(value)).digest("hex");
exports.cleanupDigest = cleanupDigest;
const cleanupJobKey = (job) => (0, exports.cleanupDigest)(job ? [job.workflowId, job.index, job.commandId, job.purpose || "failed_review"] : null);
exports.cleanupJobKey = cleanupJobKey;
/**
 * 只接受配套 SimpleSFTP 那份 schemaVersion:1 忙快照的形状：未知字段一律丢弃、字符串截断、队列键只有一向哈希。
 * 目的是把“是哪一类忙、各多少条”作为结构化证据带回审核链，而不是靠错误文案的字符串再解析一次。
 */
function busyEvidenceFromError(error) {
    const source = error && error.apiData && error.apiData.busy;
    if (!source || typeof source !== "object" || source.schemaVersion !== 1)
        return undefined;
    const flag = (value) => value === true;
    const row = (value, fields) => value && typeof value === "object"
        ? Object.fromEntries(fields.filter(field => typeof value[field] === "string" && value[field]).map(field => [field, String(value[field]).slice(0, 40)])) : null;
    const transferList = (value) => Array.isArray(value) ? value.map(item => {
        const base = row(item, ["id", "status", "operation", "phase"]);
        // 只读观测标记只认真布尔：外部对象不能用字符串冒充，也不能带进其它字段。
        if (!base)
            return null;
        return { ...base, readOnlyObserver: flag(item.readOnlyObserver), selfAttempt: flag(item.selfAttempt) };
    }).filter(Boolean).slice(0, 12) : [];
    const list = (value, fields) => Array.isArray(value) ? value.map(item => row(item, fields)).filter(Boolean).slice(0, 12) : [];
    const count = (value) => Number.isInteger(value) && Number(value) >= 0 ? Number(value) : 0;
    const rows = transferList(source.activeTransfers);
    const reportedBlocking = Number.isInteger(source.blockingTransferCount) && Number(source.blockingTransferCount) >= 0;
    // 旧版配套（0.2.103 及更早）的封套里没有 blocking/observer 之分：那时每条非终态传输都真的算阻断。
    // 缺字段就按「全部在途传输都阻断」保守回退，绝不凭空报 0；同时留下 legacyBusyShape 事实，
    // 让文案说明这是旧版封套的保守口径，而不是实测出来的只读/写入拆分。
    const totalTransfers = Number.isInteger(source.activeTransferCount)
        ? Math.max(Number(source.activeTransferCount), rows.length) : rows.length;
    const queues = source.uploadQueues && typeof source.uploadQueues === "object" ? source.uploadQueues : {};
    const hashes = Array.isArray(queues.keyHashes) ? queues.keyHashes.map(String).filter((key) => /^[0-9a-f]{6,64}$/.test(key)).slice(0, 12) : [];
    const evidence = {
        schemaVersion: 1,
        observedAt: String(source.observedAt || "").slice(0, 40),
        instanceId: String(source.instanceId || "").slice(0, 60),
        busy: source.busy === true,
        activeTransferCount: count(source.activeTransferCount),
        blockingTransferCount: reportedBlocking ? Number(source.blockingTransferCount) : totalTransfers,
        activeTransfers: rows,
        uploadOperationCount: count(source.uploadOperationCount),
        uploadOperations: list(source.uploadOperations, ["id", "stage"]),
        uploadQueueCount: count(source.uploadQueueCount) || hashes.length,
        uploadQueues: { count: count(source.uploadQueueCount) || hashes.length, keyHashes: hashes },
    };
    if (source.truncated === true)
        evidence.truncated = true;
    // 新增计数字段缺失就整体不带：缺证据不等于 0 条，宁可让文案显示未报也不虚报。
    for (const field of ["observerTransferCount", "selfAttemptCount"]) {
        const value = source[field];
        if (Number.isInteger(value) && Number(value) >= 0)
            evidence[field] = value;
    }
    if (!reportedBlocking)
        evidence.legacyBusyShape = true;
    return evidence;
}
/** 隔离移动的完成回执用于作业准入；永久删除另按当前路径审核。 */
function isolationReceiptComplete(rows) {
    const sources = rows.filter(row => row.disposition === "isolate");
    return sources.length > 0 && sources.every(row => Boolean(row.isolationReceipt) && row.isolationReceipt.renamed === true
        && row.isolationReceipt.sourceMissingAtMove === true && row.isolationReceipt.registered === true);
}
function cleanupError(code, detail = code) {
    const error = Object.assign(new Error(detail), { apiCode: code === "CONFIRM_REQUIRED" ? 2001 : 2010, apiData: { code, detail } });
    throw error;
}
function cleanupRelative(value) {
    if (!value || value.length > 4096 || /[\\:\x00-\x1f*?\[\]{}]/.test(value) || value.startsWith("/")
        || value.split("/").some(part => !part || part === "." || part === ".."))
        cleanupError("UNSAFE_PATH");
    return value;
}
/**
 * Isolate previews must carry the job's own declared checkpoint/config inputs as
 * requiredInputs so the frozen B guard (≤200 items, each 1..4096, POSIX relative;
 * backslash/colon/control and . or .. segments rejected) refuses parent-directory
 * isolation that would move those inputs. Values come from the PLAN job's
 * structured checkpoint_source *_path entries; root-prefixed values are anchored
 * and stripped per node, relative values anchor to that node's root. Anything the
 * chain cannot resolve safely (foreign root, drive leftover, .., forbidden chars,
 * length/count overflow) returns an explicit error so the caller pauses that job —
 * never a silent drop, research-path rewrite or input copy.
 */
function isolateRequiredInputPaths(declaration, node) {
    const source = declaration?.checkpoint_source ?? declaration?.checkpointSource;
    if (source === undefined || source === null)
        return { inputs: [] };
    const entries = typeof source === "string" ? [["checkpoint_source", source]]
        : typeof source === "object" && !Array.isArray(source)
            ? Object.entries(source).filter(([key]) => key.endsWith("_path"))
            : [];
    if (!entries.length)
        return typeof source === "object" && !Array.isArray(source) ? { inputs: [] } : { error: "checkpoint_source 不是结构化的路径映射" };
    const root = String(node.root || "").replace(/\\/g, "/").replace(/\/+$/, "");
    const fold = process.platform === "win32" || /^[a-z]:\//i.test(root);
    const startsWith = (value, prefix) => fold ? value.toLowerCase().startsWith(prefix.toLowerCase()) : value.startsWith(prefix);
    const inputs = new Set();
    for (const [key, value] of entries) {
        if (typeof value !== "string" || !value.trim())
            return { error: "checkpoint_source." + key + " 不是可用的非空路径" };
        let rel = value.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/");
        if (rel.startsWith("/") || /^[a-z]:\//i.test(rel)) {
            if (!root || !startsWith(rel, root + "/"))
                return { error: "checkpoint_source." + key + " 为本机无法锚定到该服务器根的路径" };
            rel = rel.slice(root.length + 1);
        }
        const parts = rel.split("/").filter(part => part !== ".");
        if (!parts.length || parts.some(part => !part || part === ".."))
            return { error: "checkpoint_source." + key + " 含无法安全解析的路径段" };
        rel = parts.join("/");
        if (!rel || rel.length > 4096 || /[\x00-\x1f:*?\[\]{}]/.test(rel))
            return { error: "checkpoint_source." + key + " 无法表示为服务器要求的相对路径合同" };
        inputs.add(rel);
    }
    if (inputs.size > 200)
        return { error: "checkpoint_source 声明的输入数量超过服务器上限 200" };
    return { inputs: [...inputs].sort() };
}
const under = (base, file) => file === base || file.startsWith(base + "/");
/** Ownership is an explicit registry join. Names, modification times and prefixes are never evidence. */
function classifyCleanupCandidates(scope) {
    return scope.candidates.map(input => {
        const row = clone(input), rel = cleanupRelative(row.relativePath);
        // Machine state is excluded ONLY through the verified four-root mapping:
        // prefixes come from the resolved absolute state root of this project/Worker
        // (ProjectRootMap), so a legitimate work_dirs/... tree or an unmapped
        // directory called "state" is never touched. Ancestors are protected too:
        // deleting a parent directory of the state root would destroy machine state.
        const guard = scope.machineStateByNode?.[String(row.nodeId || "")];
        if (guard?.unknown)
            row.scopeProtectedReason ||= "机器状态映射不可用（配置无效），暂不可清理";
        else if (guard && (0, ProjectRootMap_1.isUnderMachineStatePrefixes)(rel, guard.prefixes, true))
            row.scopeProtectedReason ||= "机器状态（运行时状态根，非科研产物，不可清理）";
        // A PLAN review cannot expand into shared configuration or the PLAN itself.
        // This restriction is separate from ownership warnings on exact artifact paths.
        if (row.scopeProtectedReason) {
            row.protectedReason = row.scopeProtectedReason;
            return row;
        }
        if (scope.authorizationMode === "confirmed_paths" && row.nodeId !== "pluginState") {
            if (row.protectedReason)
                row.evidence.push("原关联提示（由用户核对路径后决定）：" + row.protectedReason);
            delete row.protectedReason;
            return row;
        }
        const protectedParts = new Set([".git", "clean_dir", "models", "trainers", "encoders", "data", "datasets", "paper", "splits", "clean", "low_quality", "biomedclip"]);
        if (rel.split("/").some(part => protectedParts.has(part.toLowerCase())))
            row.protectedReason ||= "受保护资产";
        if (!row.evidence.length || !row.owners.length || row.owners.some(owner => owner !== scope.planKey))
            row.protectedReason ||= "所有权不唯一或证据不足";
        if (row.dependencies.length)
            row.protectedReason ||= "存在外部引用：" + row.dependencies.join("；");
        return row;
    });
}
/** Shared coordinator for Webview and JSON-RPC. Preview remains entirely read-only. */
class PlanCleanup {
    ports;
    previews = new Map();
    busy = new Set();
    cancelled = new Set();
    observing = new Map();
    constructor(ports) {
        this.ports = ports;
    }
    file(id) { if (!/^[a-f0-9]{48}$/.test(id))
        cleanupError("INVALID_OPERATION_ID"); return path.join(this.ports.storageRoot, id + ".json"); }
    async confirmedOperation(id) {
        let operation;
        try {
            operation = trackedOperation(JSON.parse(await fs.readFile(this.file(id), "utf8")));
        }
        catch (error) {
            if (error.code === "ENOENT")
                cleanupError("OPERATION_NOT_FOUND");
            throw error;
        }
        if (operation.id !== id)
            cleanupError("INVALID_OPERATION_ID");
        if (operation.continuedBy || operation.restoredBy)
            cleanupError("OPERATION_SUPERSEDED");
        if (operation.preview.confirmations !== (operation.preview.action === "delete" ? 2 : 1))
            cleanupError("CONFIRM_REQUIRED");
        return operation;
    }
    async registeredIsolationSource(id) {
        const record = JSON.parse(await fs.readFile(this.file(id), "utf8"));
        const source = record?.preview?.registeredIsolationOperationId;
        return record?.id === id && record?.preview?.action === "delete" && typeof source === "string" && /^[a-f0-9]{48}$/.test(source) ? source : undefined;
    }
    async markRestored(operation, restoreId) {
        if (operation.restoredBy && operation.restoredBy !== restoreId)
            cleanupError("OPERATION_SUPERSEDED");
        operation.restoredBy = restoreId;
        await this.save(operation);
    }
    async save(operation) {
        operation.updatedAt = new Date().toISOString();
        for (const [token, item] of Object.entries(operation.executionFailures || {})) {
            if (operation.loggedExecutionFailures?.[token])
                continue;
            try {
                if (!this.ports.reportExecutionFailure)
                    throw new Error("操作日志入口不可用");
                this.ports.reportExecutionFailure(operation.id, item.nodeId, item.operationId, item.failure);
                (operation.loggedExecutionFailures ||= {})[token] = true;
            }
            catch (error) {
                const detail = "执行器失败记录写入操作日志失败：" + String(error?.message || error);
                console.error(detail, operation.id, item.nodeId, item.operationId, item.failure);
                operation.error = [operation.error, detail].filter(Boolean).join("；");
            }
        }
        if (operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths"
            && operation.state === "completed" && !operation.pendingNodes.length && !operation.retirementPendingNodes?.length) {
            const groups = new Map();
            for (const group of operation.pendingBackendFinalizations || [])
                groups.set(group.token, group);
            for (const row of operation.preview.rows)
                if (row.disposition === "delete" && row.backendToken && row.backendDigest
                    && !operation.finalizedBackendTokens?.includes(row.backendToken))
                    groups.set(row.backendToken, { token: row.backendToken, digest: row.backendDigest, rootIdentity: row.rootIdentity });
            operation.pendingBackendFinalizations = [...groups.values()];
        }
        const record = clone(operation);
        if (Object.values(record.targets).some(target => target.receipt?.notStarted === true))
            operation.executionNotStarted = record.executionNotStarted = true;
        if (record.executionFailures) {
            if (Object.keys(record.executionFailures).some(token => !record.loggedExecutionFailures?.[token]))
                record.failureLogError = true;
            record.executionFailures = Object.fromEntries(Object.entries(record.executionFailures).map(([token, item]) => [token,
                { nodeId: item.nodeId, operationId: item.operationId, failure: { code: String(item.failure?.code || "CLEANUP_FAILED"),
                        ...(item.failure?.notStarted === true ? { notStarted: true } : {}),
                        ...(item.failure?.mutationStarted === false ? { mutationStarted: false } : {}),
                        ...(["structured_response", "remote_window_exit", "local_managed_exit"].includes(item.failure?.endProof) ? { endProof: item.failure.endProof } : {}),
                        ...(Number.isInteger(item.failure?.exitCode) ? { exitCode: item.failure.exitCode } : {}) } }]));
        }
        if (record.preview.action === "delete" && record.state === "completed" && !record.pendingNodes.length && !record.retirementPendingNodes?.length
            && !record.pendingBackendFinalizations?.length) {
            // Keep only the consumed request identity. No deleted-file inventory, path
            // cache or restore/audit payload survives completion of permanent deletion.
            record.preview.rows = [];
            record.targets = {};
            record.nodeChecks = {};
            record.preview.scope.nodes = [];
            record.preview.scope.candidates = [];
            record.preview.scope.references = {};
            delete record.preview.scope.nativeDeclarations;
            delete record.preview.scope.nativeDeclarationIdentities;
            if (record.preview.scope.job)
                delete record.preview.scope.job.manifest;
            record.preview.blockers = [];
            record.preview.scope.blockers = [];
            record.preview.scope.notices = [];
            delete record.preview.scope.associationBlockers;
            delete record.preview.nativeBackendGroups;
            record.preview.digest = "";
            record.preview.expiresAt = 0;
            if (record.executionFailures && Object.keys(record.executionFailures).length) {
                record.executionOutcome = "failed";
                record.error = "目标已确认不存在，但清理执行器报告异常。" + (record.failureLogError
                    || Object.keys(record.executionFailures).some(token => !record.loggedExecutionFailures?.[token])
                    ? "失败记录未写入操作日志。" : "详细输出如曾记录，仅在当时会话日志中可见。");
            }
            else if (record.failureLogError)
                record.error = "清理执行器失败详情未写入操作日志。";
            else
                delete record.error;
            delete record.executionRequestedAt;
            delete record.executionRequestError;
            delete record.submittedBatches;
            delete record.finalizedBackendTokens;
            if (record.executionFailures)
                record.executionFailures = Object.fromEntries(Object.entries(record.executionFailures).map(([token, item]) => [token,
                    { nodeId: item.nodeId, operationId: item.operationId, failure: { code: String(item.failure?.code || "CLEANUP_FAILED"),
                            ...(item.failure?.notStarted === true ? { notStarted: true } : {}),
                            ...(Number.isInteger(item.failure?.exitCode) ? { exitCode: item.failure.exitCode } : {}) } }]));
            delete record.isolatedDeleteReceipts;
        }
        if (!this.ports.ledgerLease)
            cleanupError("CLEANUP_LEDGER_LOCK_UNAVAILABLE");
        const file = this.file(operation.id);
        await fs.mkdir(path.dirname(file), { recursive: true });
        const lease = await this.ports.ledgerLease(file);
        try {
            await lease.assertHeld();
            let current = null;
            try {
                current = JSON.parse(await fs.readFile(file, "utf8"));
            }
            catch (error) {
                if (error.code !== "ENOENT")
                    throw error;
            }
            const baseline = operation[ledgerBaseline];
            if (current && (!baseline || current.id !== operation.id || baseline.id !== operation.id))
                cleanupError("CLEANUP_LEDGER_CHANGED", "清理记录已变化，请重新查询。");
            if (!current && baseline)
                cleanupError("CLEANUP_LEDGER_CHANGED", "清理记录已变化，请重新查询。");
            if (current && baseline) {
                const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
                const keys = new Set([...Object.keys(baseline), ...Object.keys(current), ...Object.keys(record)]);
                keys.delete("updatedAt");
                // Target indexes, review state and submitted/observed results describe
                // one lifecycle; conflicting concurrent changes must be re-read.
                const coupled = ["preview", "targets", "state", "pendingNodes", "continuedBy", "restoredBy", "submittedBatches",
                    "executionRequestedAt", "executionRequestError", "reviewCancelled", "reviewCancellationError", "autoDeleteGroups", "autoDeleteState", "autoDeleteOperationId",
                    "autoDeleteError", "autoDeleteFenceVersion", "parentCleanupOperations", "executionFailures", "executionOutcome", "executionNotStarted", "isolatedDeleteReceipts",
                    "pendingBackendFinalizations", "finalizedBackendTokens", "retirementPendingNodes"];
                // Each backend token has its own persisted send fence. Two windows can
                // advance different tokens without erasing either unknown outcome.
                const groupChanged = (value) => !same(value.autoDeleteGroups, baseline.autoDeleteGroups);
                const otherCoupled = coupled.filter(key => key !== "autoDeleteGroups" && key !== "autoDeleteFenceVersion");
                let mergedGroups = false;
                if (groupChanged(record) && groupChanged(current)
                    && record.autoDeleteFenceVersion === 1 && current.autoDeleteFenceVersion === 1
                    && !otherCoupled.some(key => !same(record[key], baseline[key]) || !same(current[key], baseline[key]))) {
                    const indexed = (rows) => {
                        const map = new Map();
                        for (const row of rows || []) {
                            if (!row.token || map.has(row.token))
                                cleanupError("CLEANUP_LEDGER_CHANGED");
                            map.set(row.token, row);
                        }
                        return map;
                    };
                    const baseGroups = indexed(baseline.autoDeleteGroups), localGroups = indexed(operation.autoDeleteGroups), currentGroups = indexed(current.autoDeleteGroups);
                    const tokens = new Set([...baseGroups.keys(), ...localGroups.keys(), ...currentGroups.keys()]);
                    const merged = [];
                    for (const token of tokens) {
                        const base = baseGroups.get(token), local = localGroups.get(token), other = currentGroups.get(token);
                        const localChange = !same(local, base), otherChange = !same(other, base);
                        if (localChange && otherChange)
                            cleanupError("CLEANUP_LEDGER_CHANGED", "同一后端清理请求已变化，请重新查询。");
                        const selected = localChange ? local : other;
                        if (selected)
                            merged.push(localChange ? selected : clone(selected));
                    }
                    operation.autoDeleteGroups = merged;
                    record.autoDeleteGroups = clone(merged);
                    mergedGroups = true;
                }
                const checkedCoupled = mergedGroups ? otherCoupled : coupled;
                if (checkedCoupled.some(key => !same(record[key], baseline[key]))
                    && checkedCoupled.some(key => !same(current[key], baseline[key])))
                    cleanupError("CLEANUP_LEDGER_CHANGED", "清理目标或状态已由其他窗口更新，请重新查询。");
                for (const key of keys) {
                    if (mergedGroups && (key === "autoDeleteGroups" || key === "autoDeleteFenceVersion"))
                        continue;
                    const changed = !same(record[key], baseline[key]);
                    const concurrent = !same(current[key], baseline[key]);
                    if (changed && concurrent)
                        cleanupError("CLEANUP_LEDGER_CHANGED", "清理记录已由其他窗口更新，请重新查询。");
                    if (!changed && concurrent) {
                        if (Object.prototype.hasOwnProperty.call(current, key)) {
                            record[key] = clone(current[key]);
                            operation[key] = clone(current[key]);
                        }
                        else {
                            delete record[key];
                            delete operation[key];
                        }
                    }
                }
            }
            await lease.assertHeld();
            await (0, StateStore_1.atomicWriteText)(file, JSON.stringify(record, null, 2), { beforeRename: () => lease.assertHeld() });
            Object.defineProperty(operation, ledgerBaseline, { value: JSON.parse(JSON.stringify(record)), writable: true, configurable: true });
        }
        finally {
            await lease.release();
        }
    }
    async retireFailedAbsentRows(operation, assertCurrent) {
        if (operation.preview.action !== "delete" || operation.preview.scope.authorizationMode !== "confirmed_paths"
            || !operation.executionRequestedAt || operation.state === "completed")
            return;
        const retired = operation.preview.rows.filter(row => row.backendToken && operation.executionFailures?.[row.backendToken]
            && operation.targets[row.id]?.state === "completed" && operation.targets[row.id]?.receipt?.source === "active_query"
            && ["path_absence", "isolation_tree_removed"].includes(operation.targets[row.id]?.receipt?.verifiedBy));
        if (!retired.length)
            return;
        if (operation.preview.scope.nativeDeclarations) {
            if (!this.ports.freezeDeclarationJobs)
                return;
            try {
                const identities = await this.ports.freezeDeclarationJobs(operation, assertCurrent);
                if (!identities) {
                    operation.error = "无法核实原任务身份，已保留本次清理记录。";
                    return;
                }
                operation.preview.scope.nativeDeclarationIdentities = identities;
            }
            catch (error) {
                assertCurrent?.();
                operation.error = "原任务身份查询失败，已保留本次清理记录：" + String(error?.message || error);
                return;
            }
        }
        const ids = new Set(retired.map(row => row.id));
        const remaining = operation.preview.rows.filter(row => !ids.has(row.id));
        for (const row of retired) {
            if (row.backendToken && row.backendDigest && !remaining.some(other => other.backendToken === row.backendToken)) {
                const pending = operation.pendingBackendFinalizations ||= [];
                if (!pending.some(item => item.token === row.backendToken))
                    pending.push({ token: row.backendToken, digest: row.backendDigest, rootIdentity: row.rootIdentity });
            }
            delete operation.targets[row.id];
        }
        operation.preview.rows = remaining;
        const keys = new Set(retired.map(row => row.nodeId + "\0" + row.relativePath));
        operation.preview.scope.candidates = operation.preview.scope.candidates.filter(candidate => !keys.has(candidate.nodeId + "\0" + candidate.relativePath));
        const stillUsed = new Set(remaining.map(row => row.relativePath));
        for (const row of retired)
            if (!stillUsed.has(row.relativePath))
                delete operation.preview.scope.references?.[row.relativePath];
        delete operation.preview.scope.nativeDeclarations;
        if (operation.preview.scope.job)
            delete operation.preview.scope.job.manifest;
        for (const [node, check] of Object.entries(operation.nodeChecks || {})) {
            check.targets = check.targets.filter(target => !ids.has(target.id));
            if (!check.targets.length)
                delete operation.nodeChecks[node];
        }
        operation.error = "部分目标已确认不存在，执行器失败；剩余目标须重新查询和审核。";
    }
    captureExecutorFailure(operation, row, snapshot) {
        if (!row.backendToken || !snapshot?.batchExecutorFailed || typeof snapshot.operationId !== "string" || !snapshot.operationId)
            return;
        if (snapshot.failureLogError)
            operation.failureLogError = true;
        if (!failedFastExecutorStopped(snapshot, row.node))
            return;
        operation.executionOutcome = "failed";
        (operation.executionFailures ||= {})[row.backendToken] = { nodeId: row.node.id, operationId: snapshot.operationId,
            failure: clone(snapshot.batchExecutorFailed) };
    }
    executorFailureMessage(operation) {
        return Object.values(operation.executionFailures || {}).map(item => {
            const failure = item.failure || {};
            const label = failure.notStarted === true ? "清理未启动" : failure.code === "TARGET_CHANGED_AFTER_EXIT" ? "目标在执行器退出后变化" : Number.isInteger(failure.exitCode) && failure.exitCode !== 0 ? "执行器非零退出"
                : failure.code === "REMOTE_RESULT_UNVERIFIED" ? "执行器结果未核实" : "执行器报告失败";
            return `${item.nodeId}：${label} ${String(failure.code || "CLEANUP_EXECUTOR_FAILED")}${Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : ""}；已核实不存在的路径不会重复删除。详细输出如曾记录，仅在当时会话日志中可见。`;
        }).join("；");
    }
    async finalizeCompletedBackends(operation, assertCurrent) {
        while (operation.pendingBackendFinalizations?.length) {
            const item = operation.pendingBackendFinalizations[0];
            let removed = false;
            try {
                assertCurrent?.();
                const result = await this.ports.sftp("files.cleanup.status", { token: item.token, backendDigest: item.digest, finalizeCompleted: true }, assertCurrent);
                assertCurrent?.();
                if (result?.targetChanged === true && result.token === item.token && result.digest === item.digest
                    && result.finalized === true && result.batchExecuting === false && !result.statusQueryError
                    && item.rootIdentity && (0, exports.cleanupDigest)(result.rootIdentity ?? null) === (0, exports.cleanupDigest)(item.rootIdentity)
                    && typeof result.operationId === "string" && result.operationId
                    && result.batchReceipt?.operationId === result.operationId && result.batchReceipt?.action === "delete-fast"
                    && result.batchReceipt?.phase === "completed" && result.batchReceipt?.exitCode === 0) {
                    for (const row of operation.preview.rows.filter(value => value.backendToken === item.token))
                        operation.targets[row.id] = { state: "pending", error: "SOURCE_RECREATED_OR_CHANGED", executorStopped: true };
                    operation.state = "partial";
                    operation.error = "目标在执行器退出后变化；原审核已失效，请重新预览并确认。";
                    operation.pendingBackendFinalizations.shift();
                    removed = true;
                    delete operation.finalizationError;
                    await this.save(operation);
                    return;
                }
                if (result?.token !== item.token || result.digest !== item.digest || result.finalized !== true || result.targetChanged === true || result.batchExecuting !== false || result.statusQueryError
                    || !result.operationId || !((result.batchReceipt?.operationId === result.operationId && result.batchReceipt?.action === "delete-fast"
                    && result.batchReceipt?.phase === "completed") || (result.completionProof?.operationId === result.operationId
                    && result.completionProof?.phase === "inactive" && result.completionProof?.verifiedBy === "active_absence")) || !item.rootIdentity || !result.rootIdentity
                    || (0, exports.cleanupDigest)(result.rootIdentity) !== (0, exports.cleanupDigest)(item.rootIdentity))
                    cleanupError("CLEANUP_FINALIZATION_UNVERIFIED");
                const row = operation.preview.rows.find(value => value.backendToken === item.token);
                if (!row || !(result.notStarted === true || failedFastExecutorStopped(result, row.node)
                    || result.batchReceipt?.operationId === result.operationId && result.batchReceipt?.action === "delete-fast"
                        && result.batchReceipt?.phase === "completed" && result.batchReceipt?.exitCode === 0))
                    cleanupError("CLEANUP_EXECUTOR_OUTCOME_UNKNOWN");
                if (row)
                    this.captureExecutorFailure(operation, row, result);
                if (result.notStarted === true)
                    operation.executionNotStarted = true;
                if (result.failureLogError) {
                    operation.failureLogError = true;
                    operation.error = "清理执行器失败详情未写入操作日志。";
                }
                const failure = this.executorFailureMessage(operation);
                if (failure && !operation.error?.includes(failure))
                    operation.error = [operation.error, failure].filter(Boolean).join("；");
                operation.pendingBackendFinalizations.shift();
                (operation.finalizedBackendTokens ||= []).push(item.token);
                removed = true;
                if (operation.finalizationError && operation.error) {
                    const warning = "清理记录结算未确认：" + operation.finalizationError;
                    operation.error = operation.error.replace("；" + warning, "").replace(warning, "") || undefined;
                }
                delete operation.finalizationError;
                await this.save(operation);
            }
            catch (error) {
                if (removed) {
                    operation.pendingBackendFinalizations.unshift(item);
                    operation.finalizedBackendTokens = operation.finalizedBackendTokens?.filter(token => token !== item.token);
                }
                if (operation.finalizationError && operation.error) {
                    const warning = "清理记录结算未确认：" + operation.finalizationError;
                    operation.error = operation.error.replace("；" + warning, "").replace(warning, "") || undefined;
                }
                operation.finalizationError = String(error?.message || error);
                operation.error = [operation.error, "清理记录结算未确认：" + operation.finalizationError].filter(Boolean).join("；");
                await this.save(operation);
                return;
            }
        }
    }
    async observeParentCleanups(operation, assertCurrent) {
        const remaining = [];
        for (const item of operation.parentCleanupOperations || []) {
            if (item.targets?.length === 0 && item.sourceIsolationTokens?.every(token => operation.autoDeleteGroups?.some(group => group.token === token && group.targetsAbsent === true && group.state === "accepted")))
                continue;
            try {
                const source = operation.preview.rows.find(row => row.node.id === item.nodeId && row.rootIdentity);
                if (!source || !source.rootIdentity)
                    cleanupError("SERVER_IDENTITY_CHANGED");
                assertCurrent?.();
                const result = await this.ports.sftp("files.cleanup.status", { token: item.token, backendDigest: item.digest }, assertCurrent);
                assertCurrent?.();
                if (result?.statusQueryError)
                    cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED", String(result.statusQueryError));
                if (result?.token !== item.token || result.digest !== item.digest || !result.rootIdentity
                    || (0, exports.cleanupDigest)(result.rootIdentity) !== (0, exports.cleanupDigest)(source.rootIdentity) || !((0, exports.cleanupDigest)(result.node) === (0, exports.cleanupDigest)(source.node)
                    || result.isolationParentsCompleted === true && (0, exports.cleanupDigest)(result.node) === (0, exports.cleanupDigest)(completedCleanupNode(source.node))))
                    cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                const failure = result.parentExecutorFailed;
                const stopped = failure && (failure.notStarted === true || Number.isInteger(failure.exitCode)
                    && (source.node.kind === "local" && failure.endProof === "local_managed_exit"
                        || source.node.kind === "remote" && failure.endProof === "remote_window_exit"));
                if (stopped && typeof result.operationId === "string" && result.operationId) {
                    operation.executionOutcome = "failed";
                    (operation.executionFailures ||= {})[item.token] = { nodeId: item.nodeId, operationId: result.operationId, failure: clone(result.parentExecutorFailed) };
                }
                if (result.failureLogError) {
                    operation.failureLogError = true;
                    operation.error = "清理执行器失败详情未写入操作日志。";
                }
                if (result.isolationParentsCompleted === true && result.parentOutcome === "completed" && typeof result.operationId === "string"
                    && result.operationId && result.parentReceipt?.operationId === result.operationId
                    && (!item.operationId || item.operationId === result.operationId)
                    && result.parentReceipt?.action === "prune-isolation-parents" && result.parentReceipt?.phase === "completed"
                    && (stopped || !failure && (result.notStarted === true || result.parentReceipt.exitCode === 0))) {
                    if (!Array.isArray(item.targets))
                        cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED", "原空目录路径未保留，需重新查询。");
                    try {
                        if (await (0, IsolationEmptyParents_1.currentParentsAbsent)(this.ports, { node: source.node, rootIdentity: source.rootIdentity,
                            targets: item.targets, recoverySshBinding: item.recoverySshBinding }, assertCurrent))
                            continue;
                    }
                    catch (error) {
                        if (String(error?.message || error).includes("目标已变化，原审核失效")) {
                            operation.error = "目标已变化，原审核失效，请重新预览。";
                            continue;
                        }
                        throw error;
                    }
                    cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED", "空目录当前状态未核实。");
                }
                if (this.ports.currentNode && (0, exports.cleanupDigest)({ ...await this.ports.currentNode(item.nodeId), error: undefined })
                    !== (0, exports.cleanupDigest)({ ...source.node, error: undefined }))
                    cleanupError("SERVER_IDENTITY_CHANGED");
                remaining.push({ ...item, state: String(result.parentOutcome || (item.state === "waiting" || item.state === "review_required" ? item.state : "unknown")),
                    ...(result.parentScheduleError ? { error: String(result.parentScheduleError) } : {}) });
            }
            catch (error) {
                assertCurrent?.();
                remaining.push({ ...item, state: "unknown", error: String(error?.message || error) });
            }
        }
        operation.parentCleanupOperations = remaining;
        const sources = operation.preview.rows.filter(row => row.disposition === "isolate");
        if (!remaining.length && sources.length && sources.every(row => operation.autoDeleteGroups?.some(group => group.token === row.backendToken && group.nodeId === row.node.id && group.state === "accepted" && group.targetsAbsent))) {
            operation.autoDeleteState = "accepted";
            delete operation.autoDeleteError;
        }
        const actualParents = remaining.filter(item => item.targets?.length);
        if (actualParents.length) {
            operation.autoDeleteState = "unknown";
            operation.autoDeleteError = "空目录仍待处理：" + actualParents.map(item => item.nodeId + "：" + (item.targets || []).map(target => target.absolutePath).join("、")
                + "（" + (item.state === "waiting" ? "未发送，待继续或重新审核" : item.state === "review_required" ? "未发送，请重新审核空目录" : item.state === "executing" || item.state === "accepted" ? "已受理，待查询" : "状态未知，请查询") + "）").join("；");
        }
        const executorFailure = this.executorFailureMessage(operation);
        if (executorFailure && !operation.error?.includes(executorFailure))
            operation.error = [operation.error, executorFailure].filter(Boolean).join("；");
    }
    async observeAutoDeletes(operation, assertCurrent) {
        let pruned = false;
        for (const group of operation.autoDeleteGroups || []) {
            if (group.targetsAbsent || !group.digest || !["accepted", "unknown", "failed"].includes(group.state))
                continue;
            const rows = operation.preview.rows.filter(row => row.node.id === group.nodeId && row.backendToken === group.token);
            const source = rows[0];
            if (!source?.rootIdentity)
                continue;
            try {
                if (source.backendDigest !== group.digest)
                    cleanupError("CLEANUP_INPUT_CHANGED", "后台清理请求身份不一致。");
                assertCurrent?.();
                let snapshot = await this.ports.sftp("files.cleanup.status", { token: group.token, backendDigest: group.digest }, assertCurrent);
                const matches = (value) => value?.token === group.token && value.digest === group.digest && !value.statusQueryError
                    && typeof value.operationId === "string" && value.operationId && (!group.operationId || value.operationId === group.operationId)
                    && (0, exports.cleanupDigest)(value.rootIdentity) === (0, exports.cleanupDigest)(source.rootIdentity) && ((0, exports.cleanupDigest)(value.node) === (0, exports.cleanupDigest)(source.node)
                    || value.isolatedFinalized === true && (0, exports.cleanupDigest)(value.node) === (0, exports.cleanupDigest)(completedCleanupNode(source.node)));
                if (!matches(snapshot))
                    cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                if (this.ports.currentNode && (0, exports.cleanupDigest)({ ...await this.ports.currentNode(group.nodeId), error: undefined })
                    !== (0, exports.cleanupDigest)({ ...source.node, error: undefined }))
                    cleanupError("SERVER_IDENTITY_CHANGED");
                const lifecycle = snapshot.isolatedDelete;
                const maySettle = lifecycle?.phase === "completed" || lifecycle?.phase === "unknown" && lifecycle.executorStopped === true
                    || (snapshot.controlSpec || snapshot.localControlSpec) && ["accepted", "executing", "unknown"].includes(lifecycle?.phase) && Array.isArray(lifecycle.managedEntries);
                if (!snapshot.isolatedFinalized && maySettle) {
                    try {
                        const settled = await this.ports.sftp("files.cleanup.status", { token: group.token, backendDigest: group.digest, settleIsolatedDelete: true }, assertCurrent);
                        if (!matches(settled))
                            cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                        snapshot = settled;
                    }
                    catch (error) {
                        assertCurrent?.();
                        group.error = "后台清理状态未核实：" + String(error?.message || error);
                    }
                }
                const observed = snapshot.isolatedDelete;
                const stoppedFailure = observed?.error && (observed.phase === "failed" && observed.error.notStarted === true
                    || observed.executorStopped === true && Number.isInteger(observed.error.exitCode)
                        && (source.node.kind === "local" && observed.endProof === "local_managed_exit"
                            || source.node.kind === "remote" && observed.endProof === "remote_window_exit"));
                const candidateFailure = snapshot.executorFailure || observed?.executorFailure;
                const candidateStopped = candidateFailure && (candidateFailure.notStarted === true || Number.isInteger(candidateFailure.exitCode)
                    && (source.node.kind === "local" && candidateFailure.endProof === "local_managed_exit"
                        || source.node.kind === "remote" && candidateFailure.endProof === "remote_window_exit"));
                if (candidateFailure && !candidateStopped)
                    cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED", "执行器失败记录缺少真实退出证据。");
                const failure = candidateStopped ? candidateFailure : stoppedFailure ? observed.error : undefined;
                if (failure) {
                    group.state = "failed";
                    group.error = "执行器已失败" + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : "") + "；未确认不存在的目标须重新审核。";
                    operation.executionOutcome = "failed";
                    (operation.executionFailures ||= {})[group.token] = { nodeId: group.nodeId, operationId: snapshot.operationId,
                        failure: { code: String(failure.code || "CLEANUP_FAILED"), ...(failure.notStarted === true ? { notStarted: true } : {}),
                            ...(failure.endProof ? { endProof: failure.endProof } : stoppedFailure ? { endProof: observed.endProof } : {}),
                            ...(Number.isInteger(failure.exitCode) ? { exitCode: failure.exitCode } : {}) } };
                }
                if (snapshot.failureLogError)
                    operation.failureLogError = true;
                if (snapshot.isolatedFinalized === true && snapshot.isolatedDelete?.phase === "completed"
                    && snapshot.isolatedDelete.operationId === snapshot.operationId && snapshot.isolatedDelete.verifiedBy === "active_absence"
                    && (observed.notStarted === true || observed.executorExitCode === 0 || candidateStopped)) {
                    if (source.node.kind === "remote" && !source.node.sshBinding && !source.recoverySshBinding)
                        cleanupError("ORIGINAL_SSH_BINDING_UNVERIFIED", "原 SSH 目标未冻结，不能核实本轮隔离路径。");
                    const targets = group.destinations.map((destination, index) => {
                        const row = rows.find(item => item.destination === destination);
                        if (!row)
                            cleanupError("CLEANUP_INPUT_CHANGED");
                        return { key: String(index), relativePath: destination, type: row.type };
                    });
                    if (!targets.length)
                        cleanupError("CLEANUP_INPUT_CHANGED");
                    const observationId = "isolation-" + (0, node_crypto_1.randomBytes)(12).toString("hex");
                    const current = await this.ports.sftp("files.cleanup.observeBatch", { node: source.node, rootIdentity: source.rootIdentity,
                        observationId, readConcurrency: 1, targets,
                        ...(!source.node.sshBinding && source.recoverySshBinding ? { expectedRecoverySshBinding: source.recoverySshBinding } : {}) }, assertCurrent);
                    if (current?.ok !== true || current.observationId !== observationId || current.capabilities?.batchCleanupObservation !== 1
                        || (0, exports.cleanupDigest)(current.rootIdentity) !== (0, exports.cleanupDigest)(source.rootIdentity) || !Array.isArray(current.observations)
                        || current.observations.length !== targets.length || targets.some(target => {
                        const found = current.observations.filter((item) => item.key === target.key);
                        return found.length !== 1 || found[0].relativePath !== target.relativePath || found[0].type !== target.type
                            || found[0].status !== "gone" || found[0].error || found[0].executorsChecked !== true
                            || !Array.isArray(found[0].executors) || found[0].executors.length
                            || source.node.kind === "local" && found[0].executorScope !== "local_managed_cleanup_and_pending";
                    }))
                        cleanupError("CLEANUP_TARGET_UNVERIFIED", "隔离路径或执行器当前状态未核实，请重新查询。");
                    group.targetsAbsent = true;
                    group.destinations = [];
                    delete group.digest;
                    pruned = true;
                    group.operationId = snapshot.operationId;
                    if (failure) {
                        group.state = "failed";
                        group.error = "目标已确认不存在，但执行器报告异常" + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : "") + "。";
                    }
                    else if (group.state !== "failed" && !operation.executionFailures?.[group.token]) {
                        group.state = "accepted";
                        delete group.error;
                    }
                }
                else if (Array.isArray(snapshot.targets)) {
                    const retired = new Set(rows.filter(row => Number.isInteger(row.backendIndex)
                        && snapshot.targets[row.backendIndex]?.retiredAbsent === true).map(row => row.destination));
                    if (retired.size) {
                        group.destinations = group.destinations.filter(destination => !retired.has(destination));
                        pruned = true;
                    }
                }
            }
            catch (error) {
                assertCurrent?.();
                if (group.state !== "failed")
                    group.state = "unknown";
                group.error = "后台清理状态未核实：" + String(error?.message || error);
            }
        }
        const sources = operation.preview.rows.filter(row => row.disposition === "isolate");
        const allTracked = sources.length > 0 && sources.every(source => operation.autoDeleteGroups?.some(group => group.token === source.backendToken && group.nodeId === source.node.id && (group.targetsAbsent || group.digest === source.backendDigest)));
        if ((operation.autoDeleteGroups || []).some(group => group.state === "failed")) {
            operation.autoDeleteState = allTracked && operation.autoDeleteGroups.every(group => group.state === "failed") ? "failed" : "unknown";
            const failure = this.executorFailureMessage(operation);
            operation.autoDeleteError = ["后台清理有执行器失败。", failure,
                operation.autoDeleteGroups.some(group => group.state === "failed" && group.destinations.length) ? "剩余目标须重新审核。" : "",
                !allTracked || operation.autoDeleteGroups.some(group => !group.targetsAbsent && group.state !== "failed") ? "其他批次仍待核实。" : ""].filter(Boolean).join(" ");
            if (failure && !operation.error?.includes(failure))
                operation.error = [operation.error, failure].filter(Boolean).join("；");
        }
        else if (pruned || operation.autoDeleteGroups?.some(group => group.targetsAbsent)) {
            const allAbsent = sources.length > 0 && sources.every(source => operation.autoDeleteGroups?.some(group => group.token === source.backendToken && group.nodeId === source.node.id && group.targetsAbsent));
            if (allAbsent) {
                operation.autoDeleteState = "accepted";
                delete operation.autoDeleteError;
            }
            else {
                operation.autoDeleteState = "unknown";
                operation.autoDeleteError = "已确认不存在的目标已移出待处理范围，其他批次仍待核实。";
            }
        }
        else if (operation.autoDeleteGroups?.some(group => group.state === "unknown")) {
            operation.autoDeleteState = "unknown";
            operation.autoDeleteError = "后台清理的当前路径或执行器状态未核实，可重新查询。";
        }
        if (operation.autoDeleteFenceVersion === 1) {
            const unsent = sources.filter(source => !operation.autoDeleteGroups?.some(group => group.token === source.backendToken && group.nodeId === source.node.id));
            if (unsent.length) {
                operation.autoDeleteState = "unknown";
                operation.autoDeleteError = [operation.autoDeleteError?.split("未发送、待继续：")[0].replace(/；$/, ""), "未发送、待继续：" + unsent.map(row => row.node.id + "：" + row.destination).join("、")
                        + "。请先查询已受理请求，再选择继续。"].filter(Boolean).join("；");
            }
        }
    }
    async status(id, round, assertCurrent) {
        assertCurrent?.();
        const preceding = this.observing.get(id);
        if (!assertCurrent && preceding && !preceding.guarded)
            return clone(await preceding.promise);
        const observe = async () => {
            if (preceding)
                await preceding.promise.catch(() => undefined);
            assertCurrent?.();
            const ownRound = round === undefined;
            const observationRound = round ?? this.newObservationRound(assertCurrent);
            try {
                const originalText = await fs.readFile(this.file(id), "utf8");
                assertCurrent?.();
                const operation = trackedOperation(JSON.parse(originalText));
                if (operation.executionFailures && Object.keys(operation.executionFailures).length)
                    operation.executionOutcome = "failed";
                const autoPending = operation.autoDeleteGroups?.some((group) => !group.targetsAbsent && group.digest && ["accepted", "unknown", "failed"].includes(group.state));
                if (autoPending && !this.busy.has(id))
                    await this.observeAutoDeletes(operation, assertCurrent);
                if (operation.parentCleanupOperations?.length && !this.busy.has(id)) {
                    await this.observeParentCleanups(operation, assertCurrent);
                    if (await fs.readFile(this.file(id), "utf8") !== originalText)
                        return trackedOperation(JSON.parse(await fs.readFile(this.file(id), "utf8")));
                    await this.save(operation);
                    return operation;
                }
                if (autoPending && !this.busy.has(id)) {
                    if (await fs.readFile(this.file(id), "utf8") !== originalText)
                        return trackedOperation(JSON.parse(await fs.readFile(this.file(id), "utf8")));
                    await this.save(operation);
                    return operation;
                }
                if (operation.state === "completed" && operation.pendingBackendFinalizations?.length && !this.busy.has(id)
                    && !(operation.preview.action === "delete" && operation.preview.rows.some(row => operation.targets[row.id]))) {
                    await this.finalizeCompletedBackends(operation, assertCurrent);
                    return operation;
                }
                const deleteNeedsObservation = operation.preview.action === "delete" && Boolean(operation.executionRequestedAt)
                    && operation.preview.rows.some(row => operation.targets[row.id]);
                const inspectDeletion = operation.preview.action === "delete" && (operation.state !== "completed" || deleteNeedsObservation)
                    && (deleteNeedsObservation || !operation.continuedBy && !operation.restoredBy) && !this.busy.has(id);
                if (!inspectDeletion && (operation.preview.scope.observationMode !== "managed_tmux" || !operation.executionRequestedAt))
                    return operation;
                let observed = inspectDeletion ? await this.observeDeletion(operation, observationRound) : operation;
                if (!inspectDeletion && observed.preview.scope.observationMode === "managed_tmux" && observed.executionRequestedAt)
                    observed = await this.observeManaged(observed, assertCurrent);
                // The execution owns the durable record while it is dispatching batches.
                // Observation remains available, but cannot overwrite its newer writes.
                if (this.busy.has(id)) {
                    if (observed.state === "completed") {
                        observed.state = "partial";
                        observed.error = "清理请求仍在结算，完成状态待再次核实。";
                    }
                    return observed;
                }
                if (observed.state === "completed" && observed.preview.registeredIsolationOperationId && observed.executionRequestedAt
                    && await this.isolatedDeletePending(observed)) {
                    observed.state = "partial";
                    observed.error = "原删除请求的结束状态尚未确认；文件不存在不能证明请求已结束。";
                }
                if (observed.state === "completed" && !observed.indexed) {
                    assertCurrent?.();
                    await this.ports.updateIndexes(observed, observed.preview.action === "restore", assertCurrent);
                    observed.indexed = true;
                }
                // A late old round must never overwrite what a newer round already persisted.
                if (await fs.readFile(this.file(id), "utf8") !== originalText)
                    return trackedOperation(JSON.parse(await fs.readFile(this.file(id), "utf8")));
                await this.retireFailedAbsentRows(observed, assertCurrent);
                if (await fs.readFile(this.file(id), "utf8") !== originalText)
                    return trackedOperation(JSON.parse(await fs.readFile(this.file(id), "utf8")));
                await this.save(observed);
                if (observed.pendingBackendFinalizations?.length)
                    await this.finalizeCompletedBackends(observed, assertCurrent);
                return observed;
            }
            catch (error) {
                if (error.code === "ENOENT")
                    cleanupError("OPERATION_NOT_FOUND");
                throw error;
            }
            finally {
                if (ownRound)
                    observationRound.closed = true;
            }
        };
        const entry = { guarded: Boolean(assertCurrent), promise: undefined };
        entry.promise = observe().finally(() => { if (this.observing.get(id) === entry)
            this.observing.delete(id); });
        this.observing.set(id, entry);
        const result = await entry.promise;
        assertCurrent?.();
        return clone(result);
    }
    async isolatedDeletePending(operation) {
        if (this.ports.pendingIsolationDelete)
            return this.ports.pendingIsolationDelete(operation.preview.registeredIsolationOperationId, operation.id);
        const tokens = [...new Set(operation.preview.rows.filter(row => row.disposition === "delete").map(row => row.backendToken).filter(Boolean))];
        return !tokens.length || tokens.some(token => operation.isolatedDeleteReceipts?.[token]?.state !== "ended");
    }
    newObservationRound(assertCurrent) {
        return (0, ObservationRound_1.createObservationRound)({ sftp: (method, params) => { assertCurrent?.(); return this.ports.sftp(method, params, assertCurrent); }, digest: exports.cleanupDigest, timeoutMs: CLEANUP_QUERY_TIMEOUT_MS });
    }
    /** Build one contract observe target from a frozen row; tokens only travel with their own index. */
    observeTargetOf(row) {
        const target = { key: row.id, relativePath: row.relativePath, type: row.type };
        if (row.backendToken && Number.isInteger(row.backendIndex)) {
            target.backendToken = row.backendToken;
            target.backendIndex = row.backendIndex;
            // r17-D: the frozen backend digest is this project's precise reference to the backend row;
            // it rides along so the backend can restore a cold token ONLY from exact legacy evidence.
            if (typeof row.backendDigest === "string")
                target.backendDigest = row.backendDigest;
        }
        if (row.device !== undefined)
            target.device = row.device;
        if (row.inode !== undefined)
            target.inode = row.inode;
        const isolationName = row.isolationName;
        if (row.type === "directory" && typeof isolationName === "string" && isolationName) {
            const parent = path.posix.dirname(row.relativePath);
            target.isolationRelativePath = (parent === "." ? "" : parent + "/") + isolationName;
        }
        return target;
    }
    /** Map one real SimpleSFTP answer (status present/gone/replaced plus the narrowed token state, 42e48932) to a row verdict. */
    roundVerdict(entry, requestedIsolation, local) {
        if (entry.error)
            return "unknown";
        if (entry.isolationStatus === "present")
            return "residue";
        if (requestedIsolation && entry.status === "present" && entry.isolationChecked !== true)
            return "unknown";
        if (entry.state === "executing" || (entry.executorsChecked === true && Boolean(entry.executors?.length)))
            return "executing";
        // Recovery baseline (pre-batching): a same-path entry recreated under a new identity is still on
        // disk. The narrowed token state must not collapse that into absence; only real absence settles a row.
        if (entry.status === "replaced" && entry.target && entry.target.missing === false)
            return "present";
        if (entry.status === "gone" && (entry.state === "completed" || entry.state === undefined)) {
            if (entry.executorsChecked !== true || !Array.isArray(entry.executors) || entry.executors.length
                || local && entry.executorScope !== "local_managed_cleanup_and_pending"
                || requestedIsolation && (entry.isolationChecked !== true || entry.isolationStatus !== "gone"))
                return "unknown";
            return "absent";
        }
        if (entry.status === "present")
            return "present";
        return "unknown";
    }
    async query(row, method, params, timeoutMs = CLEANUP_QUERY_TIMEOUT_MS, assertCurrent) {
        let timer;
        const read = new AbortController();
        if (this.ports.currentNode && this.nodeIdentity(await this.ports.currentNode(row.node.id)) !== this.nodeIdentity(row.node))
            cleanupError("SERVER_IDENTITY_CHANGED");
        assertCurrent?.();
        try {
            return await Promise.race([this.ports.sftp(method, { ...params, signal: params.signal ? AbortSignal.any([params.signal, read.signal]) : read.signal }, assertCurrent), new Promise((_, reject) => {
                    timer = setTimeout(() => {
                        const error = Object.assign(new Error(row.node.id + "：核实 " + row.absolutePath
                            + " 超时；请重试查询，未重新执行文件操作。"), { apiData: { code: "CLEANUP_QUERY_TIMEOUT", nodeId: row.node.id, path: row.absolutePath, method } });
                        read.abort(error);
                        reject(error);
                    }, timeoutMs);
                })]);
        }
        finally {
            if (timer)
                clearTimeout(timer);
        }
    }
    /** Independent nodes query together; each node has only one read in flight. */
    async queryRows(rows, read) {
        const nodes = new Map();
        for (const row of rows) {
            const group = nodes.get(row.node.id) || [];
            group.push(row);
            nodes.set(row.node.id, group);
        }
        const groups = [...nodes.values()];
        for (let offset = 0; offset < groups.length; offset += 4)
            await Promise.all(groups.slice(offset, offset + 4).map(async (group) => { for (const row of group)
                await read(row); }));
    }
    async inspectPresence(row, timeoutMs = CLEANUP_QUERY_TIMEOUT_MS, observeExecutors = false, assertCurrent) {
        const proof = await this.query(row, "files.cleanup.inspect", { node: row.node,
            target: { relativePath: row.relativePath, type: row.type }, allowMissing: true, manifestOnly: true, presenceOnly: true, observeExecutors }, timeoutMs, assertCurrent);
        if (typeof proof?.target?.missing !== "boolean" && !(proof?.target?.type === row.type && typeof proof?.target?.absolutePath === "string"))
            cleanupError("UNVERIFIED_RESPONSE");
        if (row.rootIdentity && (0, exports.cleanupDigest)(proof.rootIdentity ?? null) !== (0, exports.cleanupDigest)(row.rootIdentity))
            cleanupError("ROOT_IDENTITY_CHANGED");
        return proof;
    }
    /** A persisted deletion is an input to a fresh query, never proof that files still exist. */
    async observeDeletion(operation, round) {
        const rows = operation.preview.rows.filter(row => row.nodeId !== "pluginState" && row.disposition !== "protected");
        const independentlyAbsent = new Set();
        let executing = false, queryFailed = false;
        delete operation.error;
        if (!rows.length)
            return operation;
        if (operation.preview.scope.authorizationMode === "confirmed_paths") {
            // v1.10: one batched read-only observation per (node identity, root, target set), shared in the round.
            const groups = new Map();
            for (const row of rows) {
                const key = this.nodeIdentity(row.node);
                const group = groups.get(key) || { node: row.node, rows: [] };
                group.rows.push(row);
                groups.set(key, group);
            }
            if (this.ports.currentNode)
                for (const group of groups.values()) {
                    try {
                        for (const row of group.rows)
                            if (this.nodeIdentity(await this.ports.currentNode(row.node.id)) !== this.nodeIdentity(row.node)) {
                                group.identityChanged = true;
                                break;
                            }
                    }
                    catch {
                        group.identityChanged = true;
                    }
                }
            const entries = [...groups.values()];
            round.plannedGroups = Math.max(round.plannedGroups, entries.length);
            const batchTokens = operation.executionRequestedAt ? [...new Set(rows.map(row => row.backendToken).filter((token) => Boolean(token)))] : [];
            if (operation.executionRequestedAt && !operation.submittedBatches)
                operation.submittedBatches = Object.fromEntries(batchTokens.map(token => [token, true]));
            const batchStates = new Map(await Promise.all(batchTokens.map(async (token) => {
                const row = rows.find(item => item.backendToken === token);
                try {
                    return [token, await round.sftp("files.cleanup.status", { token, ...(row.backendDigest ? { backendDigest: row.backendDigest } : {}) })];
                }
                catch {
                    return [token, undefined];
                }
            })));
            const outcomes = await Promise.all(entries.map(async (group) => {
                if (group.identityChanged)
                    return undefined;
                const targets = group.rows.map(row => {
                    const target = this.observeTargetOf(row);
                    return target;
                });
                const rootIdentity = group.rows.map(row => row.rootIdentity).find(value => value !== undefined);
                return (0, ObservationRound_1.observeRound)(round, group.node, targets, rootIdentity === undefined ? {} : { rootIdentity });
            }));
            const markUnknown = (row, message, code) => {
                queryFailed = true;
                // A submitted deletion needs both its executor fact and a current filesystem observation.
                const submitted = row.backendToken && operation.submittedBatches?.[row.backendToken];
                if (operation.preview.action !== "delete" && !submitted && operation.targets[row.id]?.state === "completed"
                    && operation.targets[row.id]?.receipt?.verifiedBy)
                    return;
                if (operation.targets[row.id])
                    operation.targets[row.id] = { state: "pending", error: code || message };
                operation.error ||= row.node.id + "：" + message;
            };
            for (let index = 0; index < entries.length; index++) {
                const group = entries[index];
                const outcome = outcomes[index];
                for (const row of group.rows) {
                    let stoppedAndAbsent = false, notStarted = false, reviewInvalidated = false;
                    if (operation.executionRequestedAt && row.backendToken) {
                        const batch = batchStates.get(row.backendToken);
                        if (!batch || typeof batch !== "object" || !("token" in batch) || batch.token !== row.backendToken ||
                            (typeof row.backendDigest === "string" && (!("digest" in batch) || batch.digest !== row.backendDigest)) ||
                            !row.rootIdentity || (0, exports.cleanupDigest)(batch.rootIdentity ?? null) !== (0, exports.cleanupDigest)(row.rootIdentity) ||
                            !("batchExecuting" in batch) || typeof batch.batchExecuting !== "boolean" ||
                            (batch.finalized === true && (!row.rootIdentity || (0, exports.cleanupDigest)(batch.rootIdentity ?? null) !== (0, exports.cleanupDigest)(row.rootIdentity)
                                || typeof batch.operationId !== "string" || !batch.operationId || !((batch.batchReceipt?.operationId === batch.operationId
                                && batch.batchReceipt?.action === "delete-fast" && batch.batchReceipt?.phase === "completed")
                                || (batch.completionProof?.operationId === batch.operationId && batch.completionProof?.phase === "inactive"
                                    && batch.completionProof?.verifiedBy === "active_absence")))) ||
                            ("statusQueryError" in batch && batch.statusQueryError)) {
                            markUnknown(row, "CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                            continue;
                        }
                        this.captureExecutorFailure(operation, row, batch);
                        reviewInvalidated = batch.targetChanged === true || batch.reviewInvalidated === true;
                        notStarted = batch.notStarted === true;
                        if (notStarted)
                            operation.executionNotStarted = true;
                        if (batch.batchExecuting)
                            (operation.submittedBatches ||= {})[row.backendToken] = true;
                        const stopped = failedFastExecutorStopped(batch, row.node);
                        stoppedAndAbsent = stopped
                            && "observations" in batch && Array.isArray(batch.observations)
                            && batch.observations[row.backendIndex]?.state === "completed";
                        const completedReceipt = typeof batch.operationId === "string" && batch.operationId
                            && batch.batchReceipt?.operationId === batch.operationId && batch.batchReceipt?.action === "delete-fast"
                            && batch.batchReceipt?.phase === "completed" && batch.batchReceipt?.exitCode === 0;
                        const submitted = operation.submittedBatches ? Boolean(operation.submittedBatches[row.backendToken]) : Boolean(operation.executionRequestedAt);
                        if (submitted && !batch.batchExecuting && !stopped && !notStarted && !completedReceipt) {
                            queryFailed = true;
                            if (operation.targets[row.id])
                                operation.targets[row.id] = { state: "pending", error: "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN" };
                            operation.error ||= row.node.id + "：CLEANUP_EXECUTOR_OUTCOME_UNKNOWN";
                            continue;
                        }
                        if (batch.batchExecuting || ("batchExecutorFailed" in batch && batch.batchExecutorFailed && !stopped)) {
                            queryFailed = true;
                            if (operation.targets[row.id])
                                operation.targets[row.id] = { state: "pending", error: "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN" };
                            operation.error ||= row.node.id + "：CLEANUP_EXECUTOR_OUTCOME_UNKNOWN";
                            const target = operation.targets[row.id];
                            if (stopped && target && target.state !== "completed")
                                target.executorStopped = true;
                            continue;
                        }
                    }
                    if (!outcome) {
                        markUnknown(row, "SERVER_IDENTITY_CHANGED");
                        continue;
                    }
                    if (outcome.upgrade) {
                        markUnknown(row, ObservationRound_1.BATCH_OBSERVATION_UPGRADE_MESSAGE, ObservationRound_1.BATCH_OBSERVATION_UPGRADE_CODE);
                        continue;
                    }
                    if (outcome.failure) {
                        markUnknown(row, String(outcome.failure.message), outcome.failure.code);
                        continue;
                    }
                    const entry = outcome.byKey.get(row.id);
                    if (!entry || outcome.missingKeys.includes(row.id)) {
                        markUnknown(row, "批量观察缺少该行结果，按未知处理，不宣称不存在。", "OBSERVATION_MISSING");
                        continue;
                    }
                    if (entry.error) {
                        markUnknown(row, String(entry.error.message || entry.error.code || "观察失败"), String(entry.error.code || "OBSERVATION_ERROR"));
                        continue;
                    }
                    const isolationRequested = this.observeTargetOf(row).isolationRelativePath !== undefined;
                    const independentlyGone = stoppedAndAbsent && entry.status === "gone" && entry.executorsChecked === true
                        && Array.isArray(entry.executors) && entry.executors.length === 0
                        && (row.node.kind !== "local" || entry.executorScope === "local_managed_cleanup_and_pending")
                        && (!isolationRequested || entry.isolationChecked === true && entry.isolationStatus === "gone");
                    const verdict = independentlyGone ? "absent" : this.roundVerdict(entry, isolationRequested, row.node.kind === "local");
                    if (verdict === "executing") {
                        executing = true;
                        if (operation.targets[row.id])
                            operation.targets[row.id] = { state: "executing" };
                        continue;
                    }
                    if (verdict === "residue") {
                        markUnknown(row, "隔离名仍存在，按残留处理，未撤销已确认事实。", "ISOLATION_RESIDUE_PRESENT");
                        continue;
                    }
                    if (verdict === "absent") {
                        if (!row.backendToken && row.node.kind === "remote" && !row.node.sshBinding) {
                            markUnknown(row, "原 SSH 目标未冻结，不能用当前别名证明该目标不存在。", "ORIGINAL_SSH_BINDING_UNVERIFIED");
                            continue;
                        }
                        // A running operation must not confirm completion without executor evidence: absence alone cannot
                        // distinguish a finished deletion from a live cleanup window.
                        if (operation.executionRequestedAt && entry.executorsChecked !== true) {
                            markUnknown(row, "CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                            continue;
                        }
                        if (operation.targets[row.id])
                            operation.targets[row.id] = { state: "completed",
                                receipt: { source: "active_query", verifiedBy: entry.isolationStatus === "gone" ? "isolation_tree_removed" : "path_absence", rootIdentity: outcome.rootIdentity,
                                    ...(notStarted ? { notStarted: true } : {}) } };
                        else
                            independentlyAbsent.add(row.id);
                        continue;
                    }
                    // Counter-evidence: the frozen entry itself is still on disk (present), even when the backend state is unknown.
                    const exists = verdict === "present" || (verdict === "unknown" && entry.status === "present");
                    if (exists) {
                        if (operation.executionRequestedAt && entry.executorsChecked !== true) {
                            markUnknown(row, "CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                            continue;
                        }
                        if (operation.targets[row.id])
                            operation.targets[row.id] = { state: "pending",
                                ...(operation.targets[row.id]?.receipt?.verifiedBy || entry.status === "replaced" || reviewInvalidated ? { error: "SOURCE_RECREATED_OR_CHANGED" } : {}) };
                        continue;
                    }
                    markUnknown(row, String(entry.isolationStatus === "unknown" ? "隔离结果未答复，按未知处理。" : "观察状态不明确，按未知处理。"), "ISOLATION_OR_STATE_UNKNOWN");
                }
            }
        }
        else
            await this.queryRows(rows, async (row) => {
                try {
                    let legacyExit;
                    const proof = await this.inspectPresence(row, CLEANUP_QUERY_TIMEOUT_MS, Boolean(operation.executionRequestedAt));
                    if (proof.target.missing === true && (proof.executorsChecked !== true || !Array.isArray(proof.executors)
                        || row.node.kind === "local" && proof.executorScope !== "local_managed_cleanup_and_pending"))
                        cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                    if (operation.executionRequestedAt && (proof.executorsChecked !== true || !Array.isArray(proof.executors)))
                        cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
                    const live = Boolean(proof.executors?.length);
                    executing ||= live;
                    if (operation.preview.action === "delete" && operation.executionRequestedAt && !live) {
                        // The exact legacy operation may still have its own observable
                        // window; absence from a general inventory is not an exit fact.
                        const backend = row.backendToken && operation.preview.scope.observationMode === "managed_tmux"
                            ? await round.sftp("files.cleanup.status", { token: row.backendToken,
                                ...(row.backendDigest ? { backendDigest: row.backendDigest } : {}) }).catch(() => undefined) : undefined;
                        const exit = backend && backend.token === row.backendToken && typeof backend.operationId === "string" && backend.operationId
                            && (!row.backendDigest || backend.digest === row.backendDigest)
                            && row.rootIdentity && (0, exports.cleanupDigest)(backend.rootIdentity ?? null) === (0, exports.cleanupDigest)(row.rootIdentity)
                            ? await this.managedCheck(row).catch(() => undefined) : undefined;
                        if (!exit || exit.executor?.dead !== true || !Number.isInteger(exit.executor.exitCode)
                            || !row.rootIdentity || (0, exports.cleanupDigest)(exit.rootIdentity ?? null) !== (0, exports.cleanupDigest)(row.rootIdentity)) {
                            queryFailed = true;
                            if (operation.targets[row.id])
                                operation.targets[row.id] = { state: "pending", error: "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN" };
                            operation.error ||= row.node.id + "：CLEANUP_EXECUTOR_OUTCOME_UNKNOWN";
                            return;
                        }
                        legacyExit = { operationId: backend.operationId, exitCode: exit.executor.exitCode };
                        if (exit.executor.exitCode !== 0) {
                            operation.executionOutcome = "failed";
                            (operation.executionFailures ||= {})[row.backendToken] = { nodeId: row.node.id,
                                operationId: backend.operationId, failure: { code: "REMOTE_EXECUTOR_FAILED", exitCode: exit.executor.exitCode } };
                        }
                    }
                    if (proof.target.missing === true && !live && operation.targets[row.id])
                        operation.targets[row.id] = { state: "completed",
                            receipt: { source: "active_query", verifiedBy: "path_absence", rootIdentity: proof.rootIdentity,
                                ...(legacyExit ? { executorExit: legacyExit } : {}) } };
                    else if (operation.targets[row.id])
                        operation.targets[row.id] = { state: live ? "executing" : "pending",
                            ...(legacyExit ? { receipt: { executorExit: legacyExit } } : {}),
                            ...(operation.targets[row.id]?.receipt?.verifiedBy === "path_absence" ? { error: "SOURCE_RECREATED_OR_CHANGED" } : {}) };
                }
                catch (error) {
                    queryFailed = true;
                    if (operation.targets[row.id])
                        operation.targets[row.id] = { state: "pending", error: String(error.message || error) };
                    operation.error ||= row.node.id + "：" + String(error.message || error);
                }
            });
        // The reviewed path must be absent; a temporary isolation tree alone cannot settle it.
        const absent = (row) => independentlyAbsent.has(row.id) || operation.targets[row.id]?.state === "completed"
            && operation.targets[row.id]?.receipt?.source === "active_query"
            && ["path_absence", "isolation_tree_removed"].includes(operation.targets[row.id]?.receipt?.verifiedBy);
        const checkedNodes = operation.preview.scope.nodes.filter(node => !operation.preview.rows.some(row => row.node.id === node.id && row.disposition === "unverified" && !independentlyAbsent.has(row.id))
            && rows.some(row => row.node.id === node.id)
            && rows.filter(row => row.node.id === node.id).every(absent)).map(node => node.id);
        operation.pendingNodes = operation.pendingNodes.filter(id => !checkedNodes.includes(id));
        operation.retirementPendingNodes = operation.retirementPendingNodes?.filter(id => !checkedNodes.includes(id));
        if (rows.every(absent) && !operation.pendingNodes.length && !operation.retirementPendingNodes?.length) {
            operation.state = "completed";
            delete operation.error;
        }
        else if (executing)
            operation.state = "running";
        else if (queryFailed || operation.state === "running")
            operation.state = "partial";
        const executorFailure = this.executorFailureMessage(operation);
        if (executorFailure)
            operation.error = [operation.error, executorFailure].filter(Boolean).join("；");
        return operation;
    }
    /** r98 B1：按插件真实协议（cleanup-file-api.js isolateCompletionProof 同形硬门）捕获隔离完成回执。
     * 只接受该 row 自己的后端应答（调用点即 row.backendToken+backendIndex 的单次请求/应答），字段与
     * cleanup-files.py 移动时写下的 completion 逐字对齐：isolationCompletionProtocol===1 硬门，
     * renameCommitted/sourceMissingAtMove/registered/executorsChecked 全真且 executors 为空数组，
     * 且 sourceRelativePath/destinationRelativePath/archiveBatch 与本行绑定一致——任何一项不满足即视为
     * 无回执，不接受跨 row/token/index 借用；永久删除仍独立按本轮确认路径核实。
     * 覆盖五条完成路径：execute 直接完成 {ok,receipt}；alreadyCompleted 重入 {ok,alreadyCompleted,receipt}；
     * check 完成 {ok,state:"completed",receipt}；托管观察完成回显（proof.completion 或 receipt.completion）；
     * 丢应答后只读收敛（主动 check 同样回 receipt）。取到即随行冻结（renameCommitted→renamed），已冻结不覆盖。 */
    captureIsolationReceipt(row, response) {
        if (row.isolationReceipt)
            return false;
        for (const value of [response?.receipt, response?.completion, response?.receipt?.completion]) {
            if (!value || typeof value !== "object" || Array.isArray(value))
                continue;
            if (value.isolationCompletionProtocol !== 1 || value.renameCommitted !== true || value.sourceMissingAtMove !== true
                || value.registered !== true || value.executorsChecked !== true
                || !Array.isArray(value.executors) || value.executors.length !== 0)
                continue;
            if (value.sourceRelativePath !== row.relativePath || value.destinationRelativePath !== row.destination)
                continue;
            if (value.archiveBatch !== undefined && value.archiveBatch !== row.archiveBatch)
                continue;
            row.isolationReceipt = { renamed: true, sourceMissingAtMove: true, registered: true };
            return true;
        }
        return false;
    }
    async managedCheck(row, assertCurrent) {
        return this.query(row, "files.cleanup.check", { token: row.backendToken, index: row.backendIndex,
            ...(typeof row.backendDigest === "string" ? { backendDigest: row.backendDigest } : {}) }, CLEANUP_QUERY_TIMEOUT_MS, assertCurrent);
    }
    async observeManaged(operation, assertCurrent) {
        let running = false, unresolved = false;
        delete operation.error;
        if (operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths") {
            // v1.9 fast chain: one batched active query per frozen backend batch. Pending or unknown rows
            // are reported honestly and never re-executed from an observation path.
            const groups = new Map();
            const queryErrors = [];
            for (const row of operation.preview.rows.filter(row => operation.targets[row.id])) {
                if (!row.backendToken) {
                    unresolved = true;
                    continue;
                }
                const group = groups.get(row.backendToken) || [];
                group.push(row);
                groups.set(row.backendToken, group);
            }
            await Promise.all([...groups].map(async ([backendToken, group]) => {
                const location = [group[0]?.node?.id, group[0]?.absolutePath || group[0]?.relativePath || group[0]?.id || "目标"].filter(Boolean).join("：");
                try {
                    assertCurrent?.();
                    const snapshot = await this.ports.sftp("files.cleanup.status", { token: backendToken,
                        ...(typeof group[0]?.backendDigest === "string" ? { backendDigest: group[0].backendDigest } : {}) }, assertCurrent);
                    if (snapshot?.targetChanged === true && snapshot.finalized === true && snapshot.token === backendToken
                        && snapshot.digest === group[0]?.backendDigest && snapshot.batchExecuting === false && !snapshot.statusQueryError
                        && typeof snapshot.operationId === "string" && Boolean(snapshot.operationId)
                        && snapshot.batchReceipt?.operationId === snapshot.operationId && snapshot.batchReceipt?.action === "delete-fast"
                        && snapshot.batchReceipt?.phase === "completed" && snapshot.batchReceipt?.exitCode === 0
                        && group[0]?.rootIdentity && (0, exports.cleanupDigest)(snapshot.rootIdentity ?? null) === (0, exports.cleanupDigest)(group[0].rootIdentity)) {
                        unresolved = true;
                        for (const row of group)
                            operation.targets[row.id] = { state: "pending", error: "SOURCE_RECREATED_OR_CHANGED", executorStopped: true };
                        return;
                    }
                    if (snapshot?.token !== backendToken || typeof group[0]?.backendDigest === "string" && snapshot.digest !== group[0].backendDigest || !Array.isArray(snapshot?.states)
                        || !group[0]?.rootIdentity || (0, exports.cleanupDigest)(snapshot.rootIdentity ?? null) !== (0, exports.cleanupDigest)(group[0].rootIdentity))
                        throw new Error("清理状态身份或目标列表未核实。");
                    if (snapshot.statusQueryError)
                        throw new Error("查询未完成：" + String(snapshot.statusQueryError));
                    this.captureExecutorFailure(operation, group[0], snapshot);
                    if (snapshot.batchExecuting)
                        (operation.submittedBatches ||= {})[backendToken] = true;
                    const stopped = failedFastExecutorStopped(snapshot, group[0].node);
                    const submitted = operation.submittedBatches ? Boolean(operation.submittedBatches[backendToken]) : Boolean(operation.executionRequestedAt);
                    const completedReceipt = typeof snapshot.operationId === "string" && Boolean(snapshot.operationId) && snapshot.batchReceipt?.operationId === snapshot.operationId
                        && snapshot.batchReceipt?.action === "delete-fast" && snapshot.batchReceipt?.phase === "completed" && snapshot.batchReceipt?.exitCode === 0;
                    const finalizedProof = snapshot.finalized === true && typeof snapshot.operationId === "string" && Boolean(snapshot.operationId)
                        && (completedReceipt || (stopped || snapshot.notStarted === true) && snapshot.completionProof?.operationId === snapshot.operationId
                            && snapshot.completionProof?.phase === "inactive" && snapshot.completionProof?.verifiedBy === "active_absence");
                    const submittedUnknown = submitted && !stopped && snapshot.notStarted !== true && !finalizedProof && !completedReceipt;
                    for (const row of group) {
                        const observation = (snapshot?.observations || [])[row.backendIndex] || {};
                        const state = observation.state || (snapshot?.states || [])[row.backendIndex];
                        if (snapshot?.batchExecuting !== false || snapshot.batchExecutorFailed && !stopped || submittedUnknown) {
                            unresolved = true;
                            operation.targets[row.id] = { state: "pending", error: "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN" };
                        }
                        else if (state === "completed" && fastObservationAbsent(observation)) {
                            if (snapshot.notStarted === true)
                                operation.executionNotStarted = true;
                            operation.targets[row.id] = { state: "completed", receipt: { source: "active_query", verifiedBy: observation.isolationStatus === "gone" ? "isolation_tree_removed" : "path_absence", rootIdentity: snapshot?.rootIdentity, ...(snapshot.notStarted === true ? { notStarted: true } : {}) } };
                        }
                        else if (state === "executing") {
                            running = true;
                            operation.targets[row.id] = { state: "executing" };
                        }
                        else {
                            unresolved = true;
                            operation.targets[row.id] = { state: "pending", receipt: operation.targets[row.id]?.receipt,
                                error: observation.isolationStatus === "replaced" || observation.status === "replaced" ? "SOURCE_RECREATED_OR_CHANGED" : snapshot.batchExecutorFailed ? String(snapshot.batchExecutorFailed.code || "CLEANUP_EXECUTOR_FAILED")
                                    : state === "pending" ? undefined : String(observation.code || observation.isolationStatus || "ISOLATION_OR_STATE_UNKNOWN"),
                                ...(stopped ? { executorStopped: true } : {}) };
                        }
                    }
                }
                catch (error) {
                    unresolved = true;
                    group.forEach(row => {
                        operation.targets[row.id] = { state: "pending", receipt: operation.targets[row.id]?.receipt, error: String(error.message || error) };
                    });
                    queryErrors.push(location + "：" + String(error.message || error));
                }
            }));
            if (queryErrors.length)
                operation.error = "清理查询失败，可重新查询：" + queryErrors.join("；");
            if (unresolved && !operation.error)
                operation.error = "部分目标回执未核实（隔离名残留或状态未知）；不会自动重发，可刷新实际状态后由你决定是否继续。"
                    + (operation.executionRequestError ? " 执行请求未确认：" + operation.executionRequestError : "");
            if (operation.executionRequestedAt && operation.submittedBatches) {
                const unsent = operation.preview.rows.filter(row => row.disposition === "delete" && row.backendToken
                    && !operation.submittedBatches[row.backendToken] && operation.targets[row.id]?.state !== "completed");
                if (unsent.length)
                    operation.error = [operation.error, "未发送、待继续：" + unsent.map(row => row.node.id + "：" + row.absolutePath).join("、")
                            + "。请先查询已受理请求，再选择继续。"].filter(Boolean).join("；");
            }
        }
        else
            await this.queryRows(operation.preview.rows.filter(row => operation.targets[row.id]), async (row) => {
                if (operation.preview.action === "delete" && operation.targets[row.id]?.receipt?.verifiedBy === "path_absence")
                    return;
                // 已核实的隔离事实由当时的主动查询回执冻结；后续注册隔离删除或查询波动不回滚完成状态。
                if (operation.preview.action === "isolate" && operation.targets[row.id]?.state === "completed")
                    return;
                try {
                    const proof = await this.managedCheck(row, assertCurrent);
                    if (operation.preview.action === "delete" && proof.state === "completed" && proof.executorFailure) {
                        const backend = row.backendToken ? await this.ports.sftp("files.cleanup.status", { token: row.backendToken,
                            ...(row.backendDigest ? { backendDigest: row.backendDigest } : {}) }, assertCurrent) : undefined;
                        if (!backend || backend.token !== row.backendToken || typeof backend.operationId !== "string" || !backend.operationId
                            || row.backendDigest && backend.digest !== row.backendDigest || !row.rootIdentity
                            || (0, exports.cleanupDigest)(backend.rootIdentity ?? null) !== (0, exports.cleanupDigest)(row.rootIdentity)
                            || backend.observations?.[row.backendIndex]?.state !== "completed"
                            || backend.observations?.[row.backendIndex]?.verifiedBy !== "active_absence"
                            || backend.observations?.[row.backendIndex]?.executor?.exitCode !== proof.executorFailure.exitCode)
                            cleanupError("CLEANUP_EXECUTOR_OUTCOME_UNKNOWN");
                        operation.executionOutcome = "failed";
                        (operation.executionFailures ||= {})[row.backendToken] = { nodeId: row.node.id,
                            operationId: backend.operationId, failure: clone(proof.executorFailure) };
                    }
                    // r98 B1 路径③/④/⑤：观察/刷新时该行已完成——回执同样随其 check 应答（含完成回显）冻结。
                    if (proof.state === "completed") {
                        this.captureIsolationReceipt(row, proof);
                        operation.targets[row.id] = { state: "completed", receipt: { source: "active_query", verifiedBy: proof.verifiedBy, rootIdentity: proof.rootIdentity } };
                    }
                    else if (proof.state === "executing") {
                        running = true;
                        operation.targets[row.id] = { state: "executing" };
                    }
                    else {
                        unresolved = true;
                        operation.targets[row.id] = { state: "pending", receipt: operation.targets[row.id]?.receipt,
                            error: proof.state === "pending" ? undefined : proof.code || "CLEANUP_TARGET_CHANGED", ...(proof.executorStopped === true ? { executorStopped: true } : {}) };
                    }
                }
                catch (error) {
                    unresolved = true;
                    operation.targets[row.id] = { state: "pending", receipt: operation.targets[row.id]?.receipt, error: String(error.message || error) };
                    operation.error = "清理查询失败，可重新查询：" + String(error.message || error);
                }
            });
        if (operation.state !== "paused" || !unresolved && !running && !operation.pendingNodes.length)
            operation.state = running ? "running" : unresolved || operation.pendingNodes.length ? "partial" : "completed";
        const executorFailure = this.executorFailureMessage(operation);
        if (executorFailure)
            operation.error = [operation.error, executorFailure].filter(Boolean).join("；");
        return operation;
    }
    /** Apply one batched fast-verification snapshot onto frozen review rows. Never re-executes anything. */
    applyBatchObservations(operation, group, snapshot) {
        if (group[0])
            this.captureExecutorFailure(operation, group[0], snapshot);
        const stopped = group[0] ? failedFastExecutorStopped(snapshot, group[0].node) : false;
        const completedReceipt = typeof snapshot?.operationId === "string" && snapshot.operationId
            && snapshot.batchReceipt?.operationId === snapshot.operationId && snapshot.batchReceipt?.action === "delete-fast"
            && snapshot.batchReceipt?.phase === "completed" && snapshot.batchReceipt?.exitCode === 0;
        const submitted = group[0]?.backendToken && (operation.submittedBatches
            ? Boolean(operation.submittedBatches[group[0].backendToken]) : Boolean(operation.executionRequestedAt));
        const submittedUnknown = Boolean(submitted
            && snapshot?.batchExecuting === false && !stopped && snapshot.notStarted !== true && !completedReceipt);
        for (const row of group) {
            if (snapshot?.batchExecuting !== false || snapshot.batchExecutorFailed && !stopped || submittedUnknown) {
                operation.targets[row.id] = { state: "pending", error: "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN" };
                continue;
            }
            const observation = (snapshot?.observations || [])[row.backendIndex] || {};
            const state = observation.state || (snapshot?.states || [])[row.backendIndex];
            if (state === "completed" && fastObservationAbsent(observation)) {
                if (snapshot.notStarted === true)
                    operation.executionNotStarted = true;
                operation.targets[row.id] = { state: "completed", receipt: { source: "active_query", verifiedBy: (0, FastDeleteContract_1.fastDeleteVerifiedBy)(observation), rootIdentity: snapshot?.rootIdentity, ...(snapshot.notStarted === true ? { notStarted: true } : {}) } };
            }
            else if (state === "executing")
                operation.targets[row.id] = { state: "executing" };
            else
                operation.targets[row.id] = { state: "pending", receipt: operation.targets[row.id]?.receipt,
                    error: observation.isolationStatus === "replaced" || observation.status === "replaced" ? "SOURCE_RECREATED_OR_CHANGED" : snapshot.batchExecutorFailed ? String(snapshot.batchExecutorFailed.code || "CLEANUP_EXECUTOR_FAILED")
                        : state === "unknown" ? String(observation.code || observation.isolationStatus || "ISOLATION_OR_STATE_UNKNOWN") : undefined,
                    ...(stopped ? { executorStopped: true } : {}) };
        }
    }
    /**
     * v1.9 confirmed-path batched fast deletion: one execute and one batched active query per frozen
     * backend batch. A lost execute response is resolved by active query only; the plugin never
     * replays execute on its own. Independent backends continue while a reviewed backend is active.
     */
    async executeConfirmedFastBatches(operation, dispatch, assertCurrent) {
        const groups = new Map();
        for (const row of operation.preview.rows.filter(row => row.disposition === operation.preview.action && operation.targets[row.id] && row.backendToken)) {
            const group = groups.get(row.backendToken) || [];
            group.push(row);
            groups.set(row.backendToken, group);
        }
        const notes = [];
        let writes = Promise.resolve(), admissions = Promise.resolve();
        const serialize = (previous, task) => previous.catch(() => undefined).then(task);
        const save = () => { const next = serialize(writes, () => this.save(operation)); writes = next; return next; };
        const admit = (task) => { const next = serialize(admissions, task); admissions = next; return next; };
        const byBackend = new Map();
        for (const entry of groups) {
            const key = operation.preview.nativeReview ? operation.preview.nativeBackendGroups?.[entry[0]] : entry[0];
            if (!key) {
                notes.push(entry[0] + "：审核节点分组缺失，未发送删除。");
                continue;
            }
            const members = byBackend.get(key) || [];
            members.push(entry);
            byBackend.set(key, members);
        }
        const executeGroup = async ([backendToken, group]) => {
            assertCurrent?.();
            const pending = () => group.filter(row => operation.targets[row.id]?.state !== "completed");
            if (this.cancelled.has(operation.id)) {
                operation.state = "paused";
                await save();
                return false;
            }
            let snapshot;
            try {
                snapshot = await this.ports.sftp("files.cleanup.status", { token: backendToken,
                    ...(typeof group[0]?.backendDigest === "string" ? { backendDigest: group[0].backendDigest } : {}) }, assertCurrent);
            }
            catch (error) {
                notes.push(backendToken + "：状态查询失败，未发送删除：" + String(error));
                return false;
            }
            if (!snapshot || snapshot.token !== backendToken || typeof group[0]?.backendDigest === "string" && snapshot.digest !== group[0].backendDigest || snapshot.statusQueryError || typeof snapshot.batchExecuting !== "boolean" || !Array.isArray(snapshot.states)
                || !group[0]?.rootIdentity || (0, exports.cleanupDigest)(snapshot.rootIdentity ?? null) !== (0, exports.cleanupDigest)(group[0].rootIdentity)) {
                notes.push(backendToken + "：状态未核实，未发送删除。");
                return false;
            }
            this.applyBatchObservations(operation, group, snapshot);
            if (snapshot.batchExecuting)
                (operation.submittedBatches ||= {})[backendToken] = true;
            await save();
            if (!pending().length)
                return !snapshot.batchExecutorFailed;
            if (this.cancelled.has(operation.id)) {
                operation.state = "paused";
                await save();
                return false;
            }
            if (snapshot.batchExecutorFailed) {
                if (snapshot.batchExecuting && dispatch)
                    await admit(() => dispatch.alreadyRunning(backendToken, snapshot));
                notes.push(backendToken + "：原审核的执行器已失败或状态未核实；请重新查询并审核剩余目标。");
                return false;
            }
            if (!snapshot.batchExecuting && pending().some(row => snapshot.states[row.backendIndex] !== "pending")) {
                notes.push(backendToken + "：目标状态未知，未重复发送删除。");
                return false;
            }
            if (!snapshot.batchExecuting && operation.submittedBatches?.[backendToken]) {
                notes.push(backendToken + "：此前请求的执行状态尚未确认，未重复发送删除。");
                return false;
            }
            if (!snapshot.batchExecuting) {
                try {
                    await this.ports.validateScope?.(this.scopeForCleanupRows(operation.preview.scope, group));
                    assertCurrent?.();
                }
                catch (error) {
                    assertCurrent?.();
                    notes.push(backendToken + "：目标保护范围未核实，未发送删除：" + String(error));
                    return false;
                }
            }
            let sendError = "";
            if (snapshot?.batchExecuting && dispatch)
                await admit(() => dispatch.alreadyRunning(backendToken, snapshot));
            if (!snapshot?.batchExecuting) {
                // 取消只在执行请求发出之前生效；服务器对已接收批次整批串行执行，本端不并发第二个请求。
                group.filter(row => operation.targets[row.id]?.state !== "completed").forEach(row => { operation.targets[row.id] = { state: "executing" }; });
                (operation.submittedBatches ||= {})[backendToken] = true;
                await save();
                const anchor = pending()[0];
                let sent = false, admitted = false;
                try {
                    assertCurrent?.();
                    if (dispatch) {
                        await admit(() => dispatch.before(backendToken, snapshot));
                        admitted = true;
                    }
                    assertCurrent?.();
                    if (this.cancelled.has(operation.id)) {
                        operation.state = "paused";
                        throw new Error("CLEANUP_PAUSED");
                    }
                    sent = true;
                    const result = await this.ports.sftp("files.cleanup.execute", { token: backendToken, digest: anchor.backendDigest, index: anchor.backendIndex }, assertCurrent);
                    if (dispatch)
                        await admit(() => dispatch.acknowledged(backendToken, snapshot, result));
                }
                catch (error) {
                    if (!sent || error?.sftpNotStarted === true || error?.apiData?.notStarted === true) {
                        if (admitted && dispatch)
                            await admit(() => dispatch.notStarted(backendToken, snapshot));
                        delete operation.submittedBatches[backendToken];
                        group.filter(row => operation.targets[row.id]?.state === "executing").forEach(row => { operation.targets[row.id] = { state: "pending" }; });
                        await save();
                    }
                    sendError = String(error?.apiData?.code || error?.code || "") + " " + String(error?.message || error);
                    operation.executionRequestError = sendError.trim();
                }
            }
            // Admission is not completion. A later status request can resolve this batch;
            // it must not hold unrelated batches behind a live or uncertain executor.
            const refreshed = await this.ports.sftp("files.cleanup.status", { token: backendToken }, assertCurrent).catch(() => undefined);
            const matchesSnapshot = (value) => value?.token === backendToken
                && (typeof group[0]?.backendDigest !== "string" || value.digest === group[0].backendDigest)
                && group[0]?.rootIdentity && (0, exports.cleanupDigest)(value.rootIdentity ?? null) === (0, exports.cleanupDigest)(group[0].rootIdentity)
                && Array.isArray(value.states) && (!value.statusQueryError
                || value.statusQueryError === "CLEANUP_START_IN_PROGRESS" && value.batchExecuting === true);
            if (matchesSnapshot(refreshed)) {
                const before = JSON.stringify([operation.targets, operation.state, operation.error]);
                snapshot = refreshed;
                this.applyBatchObservations(operation, group, snapshot);
                if (JSON.stringify([operation.targets, operation.state, operation.error]) !== before)
                    await save();
            }
            else if (refreshed)
                notes.push("清理批次状态身份或查询未核实，未采用该回执。");
            const unresolved = pending();
            if (unresolved.length)
                notes.push("本批 " + unresolved.length + " 个目标回执未核实（隔离名残留、状态未知或服务器仍在处理）；不会自动重发，可刷新实际状态后由你决定是否继续。"
                    + (sendError ? " 执行请求未确认：" + sendError : ""));
            return !unresolved.length && !snapshot?.batchExecutorFailed && !this.cancelled.has(operation.id);
        };
        const outcomes = await Promise.allSettled([...byBackend.values()].map(async (members) => {
            for (let index = 0; index < members.length; index++)
                if (!await executeGroup(members[index])) {
                    if (index + 1 < members.length)
                        notes.push("同一节点的后续目标未发送：" + members.slice(index + 1)
                            .flatMap(([, rows]) => rows.map(row => row.absolutePath)).join("、") + "；请先查询前一请求，再选择继续。");
                    break;
                }
        }));
        for (const outcome of outcomes)
            if (outcome.status === "rejected")
                notes.push("清理批次未完成：" + String(outcome.reason));
        if (notes.length)
            operation.error = notes.join("；");
    }
    async executeManaged(operation, dispatch, assertCurrent) {
        assertCurrent?.();
        if (this.busy.has(operation.id))
            return this.observeManaged(operation, assertCurrent);
        if (operation.preview.confirmations !== (operation.preview.action === "delete" ? 2 : 1))
            cleanupError("CONFIRM_REQUIRED");
        if ((operation.state === "paused" || operation.reviewCancelled) && operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths")
            cleanupError("CONFIRM_REQUIRED", "该删除审核已取消；请重新预览未发送目标并完成两次确认。");
        this.cancelled.delete(operation.id);
        await this.preflightConfirmed(operation.id, assertCurrent);
        assertCurrent?.();
        if (this.busy.has(operation.id))
            return this.observeManaged(operation, assertCurrent);
        this.busy.add(operation.id);
        try {
            if (!dispatch && operation.preview.registeredIsolationOperationId && !this.ports.pendingIsolationDelete) {
                const before = async (token, snapshot) => {
                    const row = operation.preview.rows.find(row => row.disposition === "delete" && row.backendToken === token);
                    if (!row || snapshot?.token !== token || snapshot.digest !== row.backendDigest || typeof snapshot.operationId !== "string" || !snapshot.operationId
                        || (0, exports.cleanupDigest)(snapshot.rootIdentity) !== (0, exports.cleanupDigest)(row.rootIdentity))
                        cleanupError("ISOLATED_OPERATION_IDENTITY_CHANGED");
                    (operation.isolatedDeleteReceipts ||= {})[token] = { operationId: snapshot.operationId, state: "admitted" };
                    await this.save(operation);
                };
                dispatch = { before, alreadyRunning: before, notStarted: async (token) => {
                        delete operation.isolatedDeleteReceipts?.[token];
                        await this.save(operation);
                    }, acknowledged: async (token, snapshot, response) => {
                        const receipt = response?.receipt;
                        if (receipt?.operationId === snapshot.operationId && receipt.action === "delete-fast" && receipt.phase === "completed" && receipt.exitCode === 0) {
                            operation.isolatedDeleteReceipts[token] = { operationId: snapshot.operationId, state: "ended" };
                            await this.save(operation);
                        }
                    } };
            }
            if (operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths" && !operation.submittedBatches) {
                // Older in-flight records did not persist per-batch admission. Their
                // pending state alone cannot prove that an earlier request was unsent.
                operation.submittedBatches = operation.executionRequestedAt
                    ? Object.fromEntries(operation.preview.rows.filter(row => operation.targets[row.id] && row.backendToken)
                        .map(row => [row.backendToken, true])) : {};
            }
            operation.executionRequestedAt ||= new Date().toISOString();
            // Standalone results precede their owning output directory and its manifest.
            const metadata = (row) => ["PLAN 文件", "专用配置"].includes(row.category);
            const rows = operation.preview.rows.filter(row => row.disposition === operation.preview.action && operation.targets[row.id]).sort((a, b) => Number(metadata(a)) - Number(metadata(b)) || Number(a.type === "directory") - Number(b.type === "directory")
                || Number(a.category === "PLAN 文件") - Number(b.category === "PLAN 文件"));
            operation.state = "running";
            await this.save(operation);
            assertCurrent?.();
            if (operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths") {
                // v1.9：确认路径删除按冻结后端批次整批执行，一次执行 + 批量主动查询，绝不逐文件往返。
                await this.executeConfirmedFastBatches(operation, dispatch, assertCurrent);
                if (operation.state === "paused")
                    return operation;
            }
            else
                for (const row of rows) {
                    assertCurrent?.();
                    if (this.cancelled.has(operation.id)) {
                        operation.state = "paused";
                        await this.save(operation);
                        return operation;
                    }
                    let proof = await this.managedCheck(row, assertCurrent);
                    let executionError;
                    // r98 B1 路径③/⑤：执行前核查已见完成（含上次应答丢失后由只读 check 收敛）——回执随 check 应答冻结。
                    if (proof.state === "completed") {
                        this.captureIsolationReceipt(row, proof);
                        operation.targets[row.id] = { state: "completed", receipt: { source: "active_query" } };
                        await this.save(operation);
                        assertCurrent?.();
                        continue;
                    }
                    assertCurrent?.();
                    if (!["pending", "executing"].includes(proof.state))
                        throw new Error("CLEANUP_TARGET_CHANGED：剩余目标须重新预览");
                    if (proof.state === "pending") {
                        operation.targets[row.id] = { state: "executing" };
                        await this.save(operation);
                        if (operation.preview.action === "isolate") {
                            // 隔离是快速重命名事务：错误（如必需输入重叠、目标冲突）必须直接回传，仅排除相关 job；服务器端注册映射保证重试不重复移动。
                            let sendAttempted = false, responseReceived = false;
                            try {
                                assertCurrent?.();
                                sendAttempted = true;
                                const response = await this.ports.sftp("files.cleanup.execute", { token: row.backendToken, digest: row.backendDigest, index: row.backendIndex }, assertCurrent);
                                responseReceived = true;
                                // r87 块4 / r98 B1：0.2.111 完成回执随行冻结——这只是移动阶段的本节点事实，不是删除时的新检查，
                                // 也不描述为"隔离副本已重新读取核验"。r98：按真实协议读取（路径①execute 直接完成 {ok,receipt}、
                                // 路径②alreadyCompleted 重入 {ok,alreadyCompleted,receipt}），硬门+行绑定见 captureIsolationReceipt。
                                this.captureIsolationReceipt(row, response);
                                await this.save(operation);
                            }
                            catch (error) {
                                if (!responseReceived && (!sendAttempted || error?.sftpNotStarted === true))
                                    operation.targets[row.id] = { state: "pending" };
                                await this.save(operation);
                                throw error;
                            }
                        }
                        else {
                            // Do not wait for execute transport completion. The fixed capability makes retries idempotent.
                            assertCurrent?.();
                            void this.ports.sftp("files.cleanup.execute", { token: row.backendToken, digest: row.backendDigest, index: row.backendIndex }, assertCurrent)
                                .catch(error => { executionError = error; operation.executionRequestError = String(error); console.error("清理执行请求失败", error); });
                        }
                    }
                    const started = Date.now();
                    while (true) {
                        assertCurrent?.();
                        proof = await this.managedCheck(row, assertCurrent);
                        // r98 B1 路径③：execute 应答之后由本行自己的 check 应答冻结回执（含托管观察完成回显 proof.completion）。
                        if (proof.state === "completed") {
                            this.captureIsolationReceipt(row, proof);
                            operation.targets[row.id] = { state: "completed", receipt: { source: "active_query", verifiedBy: proof.verifiedBy } };
                            await this.save(operation);
                            if (proof.executor?.exitCode !== undefined && proof.executor.exitCode !== null && proof.executor.exitCode !== 0)
                                throw new Error("目标已清除，但执行器异常退出；已停止后续目标，请审核日志并重新预览剩余项。");
                            break;
                        }
                        if (!["pending", "executing"].includes(proof.state))
                            throw new Error("CLEANUP_TARGET_CHANGED：未重复执行，剩余目标须重新预览");
                        if (executionError && proof.state === "pending")
                            throw new Error("执行请求未确认，未重复发送；请查询原请求：" + String(executionError));
                        if (proof.state === "pending" && Date.now() - started > 5000)
                            throw new Error("未发现对应清理执行器，目标未变；可主动核查后恢复");
                        if (this.cancelled.has(operation.id)) {
                            operation.state = "paused";
                            await this.save(operation);
                            return operation;
                        }
                        await new Promise(resolve => setTimeout(resolve, 500));
                    }
                }
            assertCurrent?.();
            operation = await this.observeManaged(operation, assertCurrent);
            if (operation.state === "completed" && operation.preview.registeredIsolationOperationId && operation.executionRequestedAt
                && await this.isolatedDeletePending(operation)) {
                operation.state = "partial";
                operation.error = "原删除请求的结束状态尚未确认；文件不存在不能证明请求已结束。";
            }
            if (operation.state === "completed" && !operation.indexed) {
                assertCurrent?.();
                await this.ports.updateIndexes(operation, operation.preview.action === "restore", assertCurrent);
                operation.indexed = true;
            }
            await this.save(operation);
            if (operation.state === "completed")
                await this.finalizeCompletedBackends(operation, assertCurrent);
            return clone(operation);
        }
        catch (error) {
            operation.state = "partial";
            operation.error = String(error.message || error);
            await this.save(operation);
            return clone(operation);
        }
        finally {
            this.busy.delete(operation.id);
        }
    }
    async list() {
        const names = await fs.readdir(this.ports.storageRoot).catch((error) => { if (error.code === "ENOENT")
            return []; throw error; });
        const rows = [];
        for (const name of names.filter(name => /^[a-f0-9]{48}\.json$/.test(name))) {
            // History is a local index, not a request to scan every past remote operation.
            const operation = JSON.parse(await fs.readFile(this.file(name.slice(0, -5)), "utf8"));
            if (operation.preview.action === "delete" && operation.state === "completed" && !operation.pendingNodes.length)
                continue;
            rows.push({ id: operation.id, state: operation.state, updatedAt: operation.updatedAt, pendingNodes: [...new Set([...operation.pendingNodes, ...(operation.retirementPendingNodes || [])])],
                planFile: operation.preview.scope.planFile, action: operation.preview.action, job: operation.preview.scope.job,
                continuedBy: operation.continuedBy, restoredBy: operation.restoredBy, nodeChecks: operation.nodeChecks });
        }
        return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    async assertNoPriorUnsettledIsolation(originalId, currentId) {
        const names = await fs.readdir(this.ports.storageRoot).catch((error) => { if (error.code === "ENOENT")
            return []; throw error; });
        for (const name of names.filter(name => /^[a-f0-9]{48}\.json$/.test(name))) {
            if (name === currentId + ".json")
                continue;
            const operation = JSON.parse(await fs.readFile(path.join(this.ports.storageRoot, name), "utf8"));
            if (operation.preview?.registeredIsolationOperationId === originalId && operation.executionRequestedAt) {
                const current = await this.status(operation.id);
                if (current.state === "completed" && !current.pendingBackendFinalizations?.length)
                    continue;
                const rows = current.preview.rows.filter(row => current.targets[row.id]);
                const groups = new Map();
                for (const row of rows)
                    if (row.backendToken)
                        groups.set(row.backendToken, row);
                if (!rows.length || rows.some(row => !row.backendToken))
                    cleanupError("ISOLATED_DELETE_QUERY_REQUIRED", "已有删除请求尚未确认结束，请先重新核实。");
                for (const [token, row] of groups) {
                    if (current.preview.scope.authorizationMode !== "confirmed_paths") {
                        const exits = rows.filter(item => item.backendToken === token).map(item => current.targets[item.id]?.receipt?.executorExit);
                        const identity = current.isolatedDeleteReceipts?.[token]?.operationId;
                        if (exits.length && exits.every(exit => typeof exit?.operationId === "string" && exit.operationId
                            && Number.isInteger(exit.exitCode) && exit.operationId === exits[0].operationId && (!identity || exit.operationId === identity)))
                            continue;
                        cleanupError("ISOLATED_DELETE_QUERY_REQUIRED", "旧删除执行器的退出状态尚未确认，请先重新核实。");
                    }
                    const snapshot = await this.ports.sftp("files.cleanup.status", { token, backendDigest: row.backendDigest });
                    const receipt = snapshot?.batchReceipt;
                    const stopped = failedFastExecutorStopped(snapshot, row.node);
                    const ended = typeof snapshot?.operationId === "string" && snapshot.operationId && (stopped || snapshot.notStarted === true
                        || receipt?.operationId === snapshot.operationId && receipt.action === "delete-fast" && receipt.phase === "completed" && receipt.exitCode === 0
                        || (stopped || snapshot.notStarted === true) && snapshot.finalized === true && snapshot.completionProof?.operationId === snapshot.operationId
                            && snapshot.completionProof?.phase === "inactive" && snapshot.completionProof?.verifiedBy === "active_absence");
                    if (snapshot?.token !== token || snapshot.digest !== row.backendDigest || snapshot.statusQueryError || snapshot.batchExecuting !== false
                        || current.isolatedDeleteReceipts?.[token]?.operationId && current.isolatedDeleteReceipts[token].operationId !== snapshot.operationId
                        || !row.rootIdentity || (0, exports.cleanupDigest)(snapshot.rootIdentity) !== (0, exports.cleanupDigest)(row.rootIdentity) || !ended)
                        cleanupError("ISOLATED_DELETE_QUERY_REQUIRED", "已有删除请求尚未确认结束，请先重新核实。");
                }
            }
        }
    }
    async history(id, round) {
        const rows = [], seen = new Set();
        while (id) {
            if (seen.has(id) || rows.length >= 32)
                cleanupError("INVALID_CONTINUATION_CHAIN");
            seen.add(id);
            const operation = await this.status(id, round);
            rows.push(operation);
            id = operation.preview.continuationOf || "";
        }
        return rows;
    }
    nodeIdentity(node) { return (0, exports.cleanupDigest)({ ...node, error: undefined }); }
    async completedHistory(history, round) {
        const completed = new Map();
        const observationRound = round ?? this.newObservationRound();
        try {
            // r87 块3(题面2)：先收集本轮全部待观察的确认路径删除行（completed/executing），按"节点完整身份+冻结根"
            // 各发一次批量只读观察；随后逐行 roundVerifyEntry 经 observeRound 的 entry-owner 视图命中同一份证据，零新增 RPC。
            // 后端 verify/inspect 消费的内容或目的地证明观察契约表达不全——那些分支保留原接口，本预热不触碰。
            const warmGroups = new Map();
            for (const operation of history)
                if (operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths"
                    && operation.preview.scope.observationMode === "managed_tmux")
                    for (const row of operation.preview.rows) {
                        const state = operation.targets[row.id]?.state;
                        if (state !== "completed" && state !== "executing")
                            continue;
                        const key = this.nodeIdentity(row.node) + ":" + (0, exports.cleanupDigest)(row.rootIdentity ?? null);
                        const warm = warmGroups.get(key);
                        const target = this.observeTargetOf(row);
                        if (warm)
                            warm.targets.push(target);
                        else
                            warmGroups.set(key, { node: row.node, rootIdentity: row.rootIdentity, targets: [target] });
                    }
            if (warmGroups.size) {
                const warmed = [...warmGroups.values()];
                observationRound.plannedGroups = Math.max(observationRound.plannedGroups, warmed.length);
                await Promise.all(warmed.map(group => (0, ObservationRound_1.observeRound)(observationRound, group.node, group.targets, group.rootIdentity === undefined ? {} : { rootIdentity: group.rootIdentity })));
            }
            for (const operation of history)
                for (const row of operation.preview.rows) {
                    const state = operation.targets[row.id]?.state;
                    const fastConfirmed = operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths"
                        && operation.preview.scope.observationMode === "managed_tmux" && state !== undefined;
                    if (fastConfirmed) {
                        // v1.10: completion evidence comes from this round's batched observation, never a per-row verify.
                        if (operation.targets[row.id]?.receipt?.source === "active_query" && state !== "completed")
                            cleanupError("SOURCE_RECREATED_OR_CHANGED");
                        if (state === "completed" || state === "executing") {
                            const entry = await this.roundVerifyEntry(observationRound, row);
                            const verdict = this.roundVerdict(entry, this.observeTargetOf(row).isolationRelativePath !== undefined, row.node.kind === "local");
                            if (state === "completed") {
                                if (verdict === "absent")
                                    completed.set(row.id, { ...row, disposition: "completed" });
                                else if (verdict === "present")
                                    cleanupError("SOURCE_RECREATED_OR_CHANGED");
                                else
                                    cleanupError("DELETE_RECEIPT_UNCERTAIN");
                            }
                            else if (verdict === "absent")
                                completed.set(row.id, { ...row, disposition: "completed" });
                            else if (verdict === "executing" || verdict === "present") { /* still running or pending: not completed yet */ }
                            else
                                cleanupError("DELETE_RECEIPT_UNCERTAIN");
                        }
                        continue;
                    }
                    if (operation.preview.scope.observationMode === "managed_tmux" && operation.targets[row.id]?.receipt?.source === "active_query" && state !== "completed") {
                        await this.ports.sftp("files.cleanup.verify", { token: row.backendToken, index: row.backendIndex });
                        cleanupError("SOURCE_RECREATED_OR_CHANGED");
                    }
                    if (state === "completed") {
                        await this.ports.sftp("files.cleanup.verify", { token: row.backendToken, index: row.backendIndex });
                        completed.set(row.id, { ...row, disposition: "completed" });
                    }
                    else if (state === "executing") {
                        const proof = await this.ports.sftp("files.cleanup.check", { token: row.backendToken, index: row.backendIndex });
                        if (proof.state === "completed") {
                            // r98 B1 路径⑤：丢应答后的只读收敛——check 应答携带完成回执时同样随行冻结并持久化，
                            // 之后授权/后台删除读到的仍是同一份冻结事实。
                            if (this.captureIsolationReceipt(row, proof))
                                await this.save(operation);
                            completed.set(row.id, { ...row, disposition: "completed" });
                        }
                        else if (proof.state !== "pending")
                            cleanupError("DELETE_RECEIPT_UNCERTAIN");
                    }
                    else if (row.disposition === "absent" && operation.indexed) {
                        const proof = await this.ports.sftp("files.cleanup.inspect", { node: row.node,
                            target: { relativePath: row.relativePath, type: row.type }, allowMissing: true });
                        if (!proof.target.missing)
                            cleanupError("SOURCE_RECREATED_OR_CHANGED");
                        completed.set(row.id, { ...row, disposition: "completed" });
                    }
                }
            return [...completed.values()];
        }
        finally {
            if (!round)
                observationRound.closed = true;
        }
    }
    archivedMetadata(rows) {
        return Object.fromEntries(rows.filter(row => row.node.kind === "local" && ["PLAN 文件", "专用配置"].includes(row.category)
            && row.fingerprint).map(row => [row.relativePath, row.destination]));
    }
    removedMetadata(history, completed) {
        if (history[0]?.preview.action !== "delete")
            return;
        const scope = history[0].preview.scope;
        const hashes = Object.fromEntries(completed.filter(row => row.node.kind === "local" && ["PLAN 文件", "专用配置"].includes(row.category)
            && row.expectedSha256).map(row => [row.relativePath, row.expectedSha256]));
        return { planKey: scope.planKey, planHash: scope.planHash, planFile: scope.planFile, runIds: scope.runIds, hashes, references: scope.references || {} };
    }
    async continuePreview(id, params = {}, onProgress) {
        const round = this.newObservationRound();
        try {
            const original = await this.status(id, round);
            if (original.continuedBy || original.restoredBy || original.preview.action === "restore" || this.busy.has(id))
                cleanupError("NOT_CONTINUABLE");
            return await this.preview({ planFile: original.preview.scope.planFile, action: original.preview.action,
                verifiedOnly: params.verifiedOnly, continuationOf: id, job: original.preview.scope.job, authorizationMode: original.preview.scope.authorizationMode }, onProgress, round);
        }
        finally {
            round.closed = true;
        }
    }
    /** Reconnection observes receipts and source presence only. It never settles or executes a mutation. */
    async recheckNode(nodeId) {
        const reports = [];
        const round = this.newObservationRound();
        try {
            for (const item of await this.list()) {
                if (item.state === "completed" && !item.pendingNodes.length)
                    continue;
                const operation = await this.status(item.id, round);
                if (operation.continuedBy || operation.restoredBy || operation.preview.action === "restore" || this.busy.has(item.id))
                    continue;
                const rows = operation.preview.rows.filter(row => row.node.id === nodeId
                    && (operation.targets[row.id] && operation.targets[row.id].state !== "completed"
                        || operation.pendingNodes.includes(nodeId) && row.disposition !== "completed"
                        || operation.retirementPendingNodes?.includes(nodeId) && operation.targets[row.id]?.state === "completed"));
                if (!rows.length)
                    continue;
                const report = { operationId: item.id, nodeId, checkedAt: new Date().toISOString(), state: "confirmation_required", targets: [] };
                for (const row of rows) {
                    try {
                        if (this.ports.currentNode && this.nodeIdentity(await this.ports.currentNode(nodeId)) !== this.nodeIdentity(row.node))
                            cleanupError("SERVER_IDENTITY_CHANGED");
                        if (row.disposition === "protected") {
                            report.targets.push({ id: row.id, absolutePath: row.absolutePath, state: "protected" });
                            continue;
                        }
                        const proof = operation.preview.action === "delete"
                            ? operation.preview.scope.authorizationMode === "confirmed_paths"
                                ? await this.roundDeleteObservation(round, row, Boolean(operation.executionRequestedAt))
                                : await this.inspectPresence(row, CLEANUP_QUERY_TIMEOUT_MS, Boolean(operation.executionRequestedAt))
                            : row.backendToken
                                ? await this.ports.sftp("files.cleanup.check", { token: row.backendToken, index: row.backendIndex })
                                : await this.ports.sftp("files.cleanup.inspect", { node: row.node, target: { relativePath: row.relativePath, type: row.type }, allowMissing: true });
                        const state = proof.executors?.length ? "executing" : proof.state || (proof.target.missing ? "absent" : "pending");
                        report.targets.push({ id: row.id, absolutePath: row.absolutePath, state });
                        if (state === "completed" && report.state !== "blocked")
                            report.state = "settlement_required";
                        if (state === "absent_unverified") {
                            report.state = "blocked";
                            report.targets.at(-1).code = "DELETE_RECEIPT_UNCERTAIN";
                        }
                    }
                    catch (error) {
                        report.state = "blocked";
                        report.targets.push({ id: row.id, absolutePath: row.absolutePath, state: "unverified", code: error.apiData?.code || error.code || "NODE_UNREACHABLE" });
                    }
                }
                if (operation.preview.action === "delete" && report.state !== "blocked" && report.targets.length && report.targets.every(row => ["absent", "completed", "executing"].includes(row.state)))
                    continue;
                if (operation.retirementPendingNodes?.includes(nodeId) && report.state !== "blocked")
                    report.state = "confirmation_required";
                const fresh = await this.status(item.id, round);
                if (this.busy.has(item.id) || fresh.continuedBy || fresh.restoredBy)
                    continue;
                (fresh.nodeChecks ||= {})[nodeId] = report;
                await this.save(fresh);
                reports.push(report);
            }
            return reports;
        }
        finally {
            round.closed = true;
        }
    }
    /** Direct confirmed-path recheck evidence comes from this round's batched observation, never a new per-row RPC. */
    async roundDeleteObservation(round, row, executionRequested) {
        const entry = await this.roundVerifyEntry(round, row);
        const verdict = this.roundVerdict(entry, this.observeTargetOf(row).isolationRelativePath !== undefined, row.node.kind === "local");
        if (verdict === "residue" || verdict === "unknown")
            return { target: { missing: false }, state: "absent_unverified" };
        if (verdict === "executing")
            return { executors: entry.executors?.length ? entry.executors : [{ windowId: "observed-executing" }],
                executorsChecked: true, target: { missing: false }, state: "executing" };
        if (verdict === "absent" && executionRequested && entry.executorsChecked !== true)
            cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
        if (verdict === "absent")
            return { executors: [], executorsChecked: true, executorScope: entry.executorScope, target: { missing: true, type: row.type } };
        // A present entry may not claim an idle executor without executor evidence.
        if (executionRequested && entry.executorsChecked !== true)
            cleanupError("CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
        return { executors: entry.executors ?? [], executorsChecked: entry.executorsChecked === true, target: entry.target ?? { missing: false, type: row.type } };
    }
    /** One shared observation entry for a row; failures surface as errors instead of per-row fallback queries. */
    async roundVerifyEntry(round, row) {
        // Carry the row's frozen root identity so this probe shares exactly the same full request identity
        // as the group observation; without it the same target could silently borrow another root's answer.
        const outcome = await (0, ObservationRound_1.observeRound)(round, row.node, [this.observeTargetOf(row)], row.rootIdentity === undefined ? {} : { rootIdentity: row.rootIdentity });
        if (outcome.upgrade)
            cleanupError(ObservationRound_1.BATCH_OBSERVATION_UPGRADE_CODE);
        if (outcome.failure)
            throw Object.assign(new Error(outcome.failure.message), { apiData: { code: outcome.failure.code } });
        const entry = outcome.byKey.get(row.id);
        if (!entry || outcome.missingKeys.includes(row.id) || entry.error)
            cleanupError("DELETE_RECEIPT_UNCERTAIN");
        return entry;
    }
    async preview(params, onProgress, round, assertCurrent) {
        assertCurrent?.();
        // UI observations cannot change the frozen preview or authorize execution.
        const notify = progress => { try {
            onProgress?.(progress);
        }
        catch { } };
        notify({ phase: "discovery", message: params.reuseToken ? "复用本页路径，核对所选处理方式…" : "读取 PLAN 声明及实际产物清单…" });
        for (const [token, preview] of this.previews)
            if (Date.now() > preview.expiresAt)
                this.previews.delete(token);
        if (this.previews.size >= 512)
            cleanupError("CLEANUP_PREVIEW_CAPACITY_EXCEEDED");
        const action = params.action || "move";
        if (!["move", "delete", "isolate"].includes(action))
            cleanupError("INVALID_ACTION");
        if (action === "delete")
            params = { ...params, authorizationMode: "confirmed_paths" };
        if (params.authorizationMode && !["delete", "isolate"].includes(action))
            cleanupError("INVALID_ACTION");
        // 配套引擎的确认路径链只授权永久删除（B cleanup-file-api.js:248：pathOnly && action !== "delete" → INVALID_ACTION）。
        // 隔离与移动只保留本机确认路径语义，出站请求永不带 authorizationMode；永久删除的确认链不变。
        const backendAuthorizationModeFor = (authorized) => action === "delete" ? authorized : undefined;
        const history = params.continuationOf ? await this.history(params.continuationOf, round) : [];
        if (history[0]?.continuedBy || history[0]?.restoredBy || history.some(row => row.preview.action !== action))
            cleanupError("NOT_CONTINUABLE");
        const completed = await this.completedHistory(history, round);
        const token = (0, node_crypto_1.randomBytes)(24).toString("hex");
        let scope;
        if (params.reuseToken) {
            const previous = this.previews.get(params.reuseToken);
            if (!previous || previous.scope.planFile !== params.planFile || previous.continuationOf || params.continuationOf
                || (0, exports.cleanupJobKey)(previous.scope.job) !== (0, exports.cleanupJobKey)(params.job))
                cleanupError("PREVIEW_CHANGED");
            const prior = await fs.readFile(this.file(previous.token), "utf8").then(JSON.parse, (error) => {
                if (error.code === "ENOENT")
                    return undefined;
                throw error;
            });
            if (prior && (prior.executionRequestedAt || prior.continuedBy || prior.restoredBy || this.busy.has(prior.id)
                || Object.values(prior.targets).some(row => row.state !== "pending")))
                cleanupError("PREVIEW_CHANGED", "已开始处理文件，请刷新实际状态。");
            scope = clone(previous.scope);
            if (this.ports.currentNode)
                for (const node of scope.nodes) {
                    if (!node.error && this.nodeIdentity(await this.ports.currentNode(node.id)) !== this.nodeIdentity(node))
                        cleanupError("SERVER_IDENTITY_CHANGED");
                }
            scope.authorizationMode = params.authorizationMode;
            if (scope.authorizationMode === "confirmed_paths") {
                // A previous association review may have marked shared configuration as
                // out of scope. The new review freezes exact user-selected paths instead;
                // classifyCleanupCandidates re-applies the actual machine-state guard.
                for (const row of scope.candidates)
                    if (row.nodeId !== "pluginState" && ["专用配置", "远端配置同步副本"].includes(row.category))
                        delete row.scopeProtectedReason;
            }
            scope.blockers = clone(scope.associationBlockers || scope.blockers);
            if (scope.authorizationMode === "confirmed_paths")
                scope.blockers = scope.blockers.filter(row => ["UNSAFE_DECLARED_PATH", "NODE_UNREACHABLE", "OFFLINE_NODE", "DIRTY_EDITOR_TARGET"].includes(row.code));
            this.previews.delete(previous.token);
            if (prior) {
                prior.continuedBy = token;
                prior.state = "blocked";
                prior.error = "处理方式已变化，原确认失效";
                await this.save(prior);
            }
        }
        else if (params.authorizationMode === "confirmed_paths" && params.exactPaths?.length) {
            // The GET methodOptions maxTargets=500 describes the retired generic chain. The confirmed fast path
            // publishes a 5000-target public cap per request; larger selections become finite batches downstream.
            if (params.exactPaths.length > FastDeleteContract_1.FAST_CONFIRMED_BATCH_CAP * 5 || !this.ports.currentNode)
                cleanupError("INVALID_EXACT_PATHS");
            for (const row of params.exactPaths) {
                if (!["file", "directory"].includes(row.type) || row.nodeId === "pluginState")
                    cleanupError("INVALID_EXACT_PATHS");
                cleanupRelative(row.relativePath);
            }
            scope = await this.ports.collect(cleanupRelative(params.planFile), { archivedFiles: {}, job: params.job, authorizationMode: params.authorizationMode, assertCurrent });
            assertCurrent?.();
            const classified = classifyCleanupCandidates(scope);
            for (const row of params.exactPaths)
                if (!classified.some(candidate => candidate.nodeId === row.nodeId
                    && candidate.relativePath === row.relativePath && candidate.type === row.type && !candidate.protectedReason))
                    cleanupError("OUTSIDE_PLAN_CLEANUP_SCOPE", row.relativePath + "：不属于可清理的独占配置或关联产物");
            scope.candidates = scope.candidates.filter(candidate => candidate.scopeProtectedReason || params.exactPaths.some(row => row.nodeId === candidate.nodeId
                && row.relativePath === candidate.relativePath && row.type === candidate.type));
        }
        else
            scope = await this.ports.collect(cleanupRelative(params.planFile), { archivedFiles: action === "move" ? this.archivedMetadata(completed) : {},
                removedMetadata: this.removedMetadata(history, completed), onProgress: notify, job: params.job, authorizationMode: params.authorizationMode, assertCurrent });
        assertCurrent?.();
        if ((0, exports.cleanupJobKey)(scope.job) !== (0, exports.cleanupJobKey)(params.job)
            || history.length && (0, exports.cleanupJobKey)(scope.job) !== (0, exports.cleanupJobKey)(history[0].preview.scope.job))
            cleanupError("JOB_SCOPE_CHANGED");
        if (history.length && scope.authorizationMode !== "confirmed_paths" && (scope.planKey !== history[0].preview.scope.planKey || scope.planHash !== history[0].preview.scope.planHash))
            cleanupError("PREVIEW_CHANGED");
        for (const original of history[0]?.preview.scope.nodes || []) {
            const current = scope.nodes.find(node => node.id === original.id);
            if (!current || this.nodeIdentity(current) !== this.nodeIdentity(original))
                cleanupError("SERVER_IDENTITY_CHANGED");
        }
        const archiveBatch = scope.job ? history[0]?.preview.rows.find(row => row.archiveBatch)?.archiveBatch || "job-" + token : undefined;
        const result = { token, digest: "", action, scope, rows: [], blockers: clone(scope.blockers).map(blocker => action === "delete" && scope.authorizationMode === "confirmed_paths" && blocker.nodeId && ["OFFLINE_NODE", "NODE_UNREACHABLE"].includes(blocker.code)
                ? { ...blocker, independentBatch: true } : blocker),
            verifiedOnly: params.verifiedOnly === true, expiresAt: Date.now() + 30 * 60 * 1000, confirmations: 0,
            ...(params.continuationOf ? { continuationOf: params.continuationOf } : {}) };
        const candidates = classifyCleanupCandidates(scope).filter(row => !completed.some(done => done.nodeId === row.nodeId && done.relativePath === row.relativePath))
            .map(row => {
            const previous = history.flatMap(operation => operation.preview.rows).find(previous => previous.nodeId === row.nodeId && previous.relativePath === row.relativePath && previous.protectedReason);
            if (previous)
                row.protectedReason ||= previous.protectedReason;
            return row;
        });
        for (const candidate of candidates) {
            const node = scope.nodes.find(row => row.id === candidate.nodeId);
            if (!node) {
                result.blockers.push({ code: "SERVER_IDENTITY_UNVERIFIED", nodeId: candidate.nodeId, detail: candidate.relativePath });
                continue;
            }
            const absolutePath = node.kind === "local" ? path.join(node.root, candidate.relativePath) : path.posix.join(node.root, candidate.relativePath);
            const row = { ...candidate, id: (0, exports.cleanupDigest)([node.id, node.root, candidate.relativePath, candidate.type]), node,
                absolutePath, destination: "clean_dir/" + (archiveBatch ? archiveBatch + "/" : "") + candidate.relativePath, ...(archiveBatch ? { archiveBatch } : {}),
                disposition: candidate.protectedReason ? "protected" : node.error ? "unverified" : action };
            result.rows.push(row);
        }
        if (scope.job)
            result.rows.sort((a, b) => Number(a.type === "directory") - Number(b.type === "directory"));
        // Parent targets absorb exact registered children only; evidence is preserved in the parent review.
        for (const row of result.rows)
            if (row.disposition === action) {
                const child = result.rows.filter(other => other !== row && other.node.id === row.node.id && under(row.relativePath, other.relativePath));
                if (child.some(other => other.disposition === "protected")) {
                    row.disposition = "protected";
                    row.protectedReason = "包含受保护资产";
                }
            }
        for (const row of result.rows)
            if (row.disposition === action && result.rows.some(parent => parent !== row && parent.node.id === row.node.id
                && parent.type === "directory" && parent.disposition === action && under(parent.relativePath, row.relativePath))) {
                row.disposition = "protected";
                row.protectedReason = "由同批精确父目录处理（保留逐项证据）";
            }
        // 隔离目标必须携带 job 自己声明的必需输入，服务器端 requiredInputs 守卫
        // 才会阻止父目录隔离连同 checkpoint/配置；无法安全解析 → 明确暂停该 job，
        // 不静默忽略、不改科研路径、不复制输入。
        if (action === "isolate" && scope.job?.purpose === "replace_outputs") {
            const declaration = (scope.job?.manifest?.declarations || [])[0];
            const unresolved = new Map();
            for (const row of result.rows)
                if (row.disposition === action) {
                    const resolved = isolateRequiredInputPaths(declaration, row.node);
                    if (resolved.error)
                        unresolved.set(row.node.id, resolved.error);
                    else if (resolved.inputs && resolved.inputs.length)
                        row.requiredInputs = resolved.inputs;
                }
            for (const [nodeId, detail] of unresolved)
                result.blockers.push({ code: "ISOLATE_REQUIRED_INPUTS_UNRESOLVED", nodeId, detail });
        }
        const physical = new Map();
        // r87 块4：能力门只认每个后端应答都显式上报 backgroundIsolatedDelete；任何一处缺失都保持旧人工审核链。
        let isolateAutoDeleteSupported = true;
        const backendReads = await Promise.allSettled(scope.nodes.map(async (node) => {
            const rows = result.rows.filter(row => row.node.id === node.id && row.disposition === action);
            if (node.error || !rows.length)
                return undefined;
            // Confirmed fast deletion travels one public preview request per ≤5000-target batch, serially per node;
            // the server chunks engine entry checks internally. Never one request per file.
            // 隔离不得泄露确认路径授权；隔离按引擎非确认链的每请求 500 目标上限分批。
            const backendAuthorizationMode = backendAuthorizationModeFor(scope.authorizationMode);
            const chunks = backendAuthorizationMode === "confirmed_paths" ? (0, FastDeleteContract_1.chunkFastDeleteTargets)(rows)
                : action === "isolate" ? (0, FastDeleteContract_1.chunkFastDeleteTargets)(rows, 500) : [rows];
            notify({ phase: "nodes", message: node.id + "：只读预检 " + rows.length + " 个精确目标" + (chunks.length > 1 ? "（" + chunks.length + " 个有界批次）" : "") + "…", total: scope.nodes.length });
            const reads = [];
            for (const [index, chunk] of chunks.entries()) {
                assertCurrent?.();
                if (chunks.length > 1)
                    notify({ phase: "nodes", message: node.id + "：分批只读预检 " + (index + 1) + "/" + chunks.length + "…", total: scope.nodes.length });
                reads.push(await this.ports.sftp("files.cleanup.preview", { node, action, observationMode: scope.observationMode, authorizationMode: backendAuthorizationMode,
                    targets: chunk.map(row => ({ relativePath: row.relativePath, type: row.type, destination: row.destination,
                        expectedSha256: row.expectedSha256, expectedOwner: row.expectedOwner, archiveBatch: row.archiveBatch, requiredInputs: row.requiredInputs })) }, assertCurrent)
                    .then(value => ({ value }), error => { assertCurrent?.(); return { error }; }));
            }
            return { chunks, reads };
        }));
        assertCurrent?.();
        for (const [index, node] of scope.nodes.entries()) {
            const rows = result.rows.filter(row => row.node.id === node.id && row.disposition === action);
            const progress = { phase: "nodes", completed: index, total: scope.nodes.length };
            notify({ ...progress, message: node.id + "：检查身份、SHA256 与目标冲突（" + rows.length + " 个目标）…" });
            if (node.error) {
                result.blockers.push({ code: "OFFLINE_NODE", nodeId: node.id, detail: node.error,
                    ...(action === "delete" && scope.authorizationMode === "confirmed_paths" ? { independentBatch: true } : {}) });
                notify({ ...progress, completed: index + 1, message: node.id + "：离线，保留未处理信号" });
                continue;
            }
            if (!rows.length) {
                notify({ ...progress, completed: index + 1, message: node.id + "：无可处理的独占目标" });
                continue;
            }
            const recordFailure = (failedRows, failure, independentBatch = false) => {
                let error = failure;
                let code = String(error?.apiData?.code || error?.code || "NODE_PREFLIGHT_FAILED");
                if (scope.authorizationMode === "confirmed_paths" && action === "delete" && (0, FastDeleteContract_1.isFastDeleteUpgradeCode)(code)) {
                    code = "SFTP_FAST_DELETE_UPGRADE_REQUIRED";
                    error = Object.assign(new Error("当前 SimpleSFTP 不支持确认路径的批量快速删除；请更新配套插件后重新预览，未执行任何删除，不会回退旧删除链。"), { apiData: { code } });
                }
                const busy = busyEvidenceFromError(error);
                result.blockers.push({ code, nodeId: node.id, detail: String(error?.message || error || code),
                    ...(busy ? { busy } : {}), ...(independentBatch ? { independentBatch: true } : {}) });
                failedRows.forEach(row => { row.disposition = "unverified"; row.error = code; });
                for (const [key, value] of physical)
                    if (failedRows.includes(value))
                        physical.delete(key);
            };
            try {
                const read = backendReads[index];
                if (read.status === "rejected")
                    throw read.reason;
                const { chunks, reads } = read.value;
                for (const [chunkIndex, chunkRows] of chunks.entries()) {
                    try {
                        const part = reads[chunkIndex];
                        if ("error" in part)
                            throw part.error;
                        const backend = part.value;
                        if (scope.job?.purpose === "replace_outputs" && !(Number(backend.safety?.batchPreviewCapacity) >= 4096))
                            cleanupError("SFTP_BATCH_PREVIEW_UPGRADE_REQUIRED", "需要 SimpleSFTP 0.2.79 的批次预览保留能力");
                        if (action === "isolate" && !(Number(backend.safety?.isolateFast) === 1 && Number(backend.safety?.requiredInputGuard) === 1
                            && Number(backend.safety?.registeredIsolationDeletion) === 1 && Number(backend.safety?.subtreeSingleWriter) === 1))
                            cleanupError("SFTP_ISOLATE_UPGRADE_REQUIRED", "当前 SimpleSFTP 不支持受控快速隔离或注册隔离删除；请更新配套插件后重新预览，未执行任何移动，不会回退旧删除链。");
                        if (action === "isolate" && Number(backend.safety?.backgroundIsolatedDelete) !== 1)
                            isolateAutoDeleteSupported = false;
                        // The confirmed fast chain is proven by its answer itself: missing fast flags or a refusal
                        // (UNKNOWN_ACTION / UPDATE_REQUIRED) is one unified upgrade requirement, never an empty success.
                        if (scope.authorizationMode === "confirmed_paths" && action === "delete")
                            (0, FastDeleteContract_1.assertFastDeletePreviewSafety)(backend.safety, chunkRows.length);
                        if (scope.authorizationMode === "confirmed_paths" && action === "delete" && node.kind === "remote"
                            && (node.sshBinding && (0, exports.cleanupDigest)(backend.node?.sshBinding || null) !== (0, exports.cleanupDigest)(node.sshBinding)
                                || !backend.node?.sshBinding && (!backend.recoverySshBinding || backend.recoverySshBinding.alias !== node.host
                                    || backend.recoverySshBinding.requestedUser !== String(node.user || "")
                                    || backend.recoverySshBinding.requestedPort !== Number(node.port || 22))))
                            cleanupError("SFTP_SSH_BINDING_UPGRADE_REQUIRED", "清理预检未冻结原 SSH 目标；请更新配套插件后重新预览。");
                        chunkRows.forEach((row, chunkOffset) => {
                            const info = backend.targets[chunkOffset];
                            Object.assign(row, { ...info, relativePath: row.relativePath, destination: row.destination,
                                backendToken: backend.token, backendDigest: backend.digest, backendIndex: chunkOffset, rootIdentity: backend.rootIdentity,
                                ...(backend.recoverySshBinding ? { recoverySshBinding: backend.recoverySshBinding } : {}),
                                nativeReviewRequired: backend.humanReviewRequired === true || backend.branchRelated === true
                                    || backend.registryReview?.kind === "branch" || backend.registryReview?.related === true });
                            if (info.handleWarnings?.length) {
                                const detail = row.absolutePath + "：" + info.handleWarnings.length + " 个同用户进程的 /proc 不可读；句柄扫描覆盖可见进程，未证明这些进程访问目标。当前作业/传输与资源锁仍独立检查。";
                                row.evidence.push(detail);
                                (scope.notices ||= []).push({ code: "PROC_VISIBILITY_LIMIT", nodeId: node.id, detail });
                            }
                            if (info.missing) {
                                row.disposition = "absent";
                                return;
                            }
                            const key = (0, exports.cleanupDigest)([backend.rootIdentity, info.device, info.inode]);
                            const previous = physical.get(key);
                            if (previous) {
                                row.disposition = "protected";
                                row.protectedReason = "同一物理目标，已由 " + previous.node.id + " 处理";
                            }
                            else
                                physical.set(key, row);
                            for (const ref of info.references || [])
                                if (!under(row.relativePath, ref.path) && !result.rows.some(other => other.node.id === node.id && other.relativePath === ref.path)) {
                                    result.rows.push({ nodeId: node.id, node, relativePath: ref.path, type: ref.type, category: ref.field === "code_backup_ref" || ref.field === "code_backup_path" ? "代码备份引用" : "配置/checkpoint 外部引用",
                                        owners: [scope.planKey], evidence: ["manifest=" + ref.manifest + " SHA256=" + ref.manifestSha256], dependencies: ["外部共享引用尚未完整证明"],
                                        protectedReason: "缺少该引用的独占所有权证明", disposition: "protected", id: (0, exports.cleanupDigest)([node.id, ref.path]),
                                        absolutePath: node.kind === "local" ? path.join(node.root, ref.path) : path.posix.join(node.root, ref.path), destination: "clean_dir/" + ref.path });
                                }
                        });
                        // A physical alias may share a backend batch with unique targets. Freeze
                        // a new capability containing only the paths the user can approve here.
                        const approved = chunkRows.filter(row => row.disposition === action);
                        if (approved.length && chunkRows.some(row => row.disposition === "protected")) {
                            assertCurrent?.();
                            const exact = await this.ports.sftp("files.cleanup.preview", { node, action, observationMode: scope.observationMode, authorizationMode: backendAuthorizationModeFor(scope.authorizationMode),
                                targets: approved.map(row => ({ relativePath: row.relativePath, type: row.type, destination: row.destination,
                                    expectedSha256: row.expectedSha256, expectedOwner: row.expectedOwner, archiveBatch: row.archiveBatch, requiredInputs: row.requiredInputs })) }, assertCurrent);
                            if (scope.authorizationMode === "confirmed_paths" && action === "delete")
                                (0, FastDeleteContract_1.assertFastDeletePreviewSafety)(exact.safety, approved.length);
                            if (action === "isolate" && Number(exact.safety?.backgroundIsolatedDelete) !== 1)
                                isolateAutoDeleteSupported = false;
                            if ((0, exports.cleanupDigest)(exact.rootIdentity) !== (0, exports.cleanupDigest)(backend.rootIdentity)
                                || exact.targets.length !== approved.length
                                || approved.some((row, position) => exact.targets[position].fingerprint !== row.fingerprint))
                                cleanupError("PREVIEW_CHANGED");
                            approved.forEach((row, position) => Object.assign(row, { backendToken: exact.token, backendDigest: exact.digest, backendIndex: position,
                                nativeReviewRequired: exact.humanReviewRequired === true || exact.branchRelated === true
                                    || exact.registryReview?.kind === "branch" || exact.registryReview?.related === true }));
                        }
                    }
                    catch (error) {
                        assertCurrent?.();
                        recordFailure(chunkRows, error, scope.authorizationMode === "confirmed_paths" && action === "delete");
                    }
                }
            }
            catch (error) {
                assertCurrent?.();
                recordFailure(rows, error);
            }
            finally {
                notify({ ...progress, completed: index + 1, message: node.id + "：节点预检已结束，异常会列入审核表" });
            }
        }
        // 能力缺口是全局升级问题，不能按 job 静默绕开，也不能回退旧删除；直接显式提示升级。
        if (action === "isolate" || (action === "delete" && scope.authorizationMode === "confirmed_paths")) {
            const upgrade = result.blockers.find(row => row.code.startsWith("SFTP_"));
            if (upgrade)
                cleanupError(upgrade.code, upgrade.detail);
        }
        // Shared/unknown targets remain visible, with hashes when read-only inspection is possible.
        const protectedRows = result.rows.filter(row => row.disposition === "protected" && !row.scopeProtectedReason && !row.fingerprint && row.node.root && !row.node.error);
        for (const [index, row] of protectedRows.entries()) {
            const progress = { phase: "protected", completed: index, total: protectedRows.length };
            notify({ ...progress, message: row.node.id + "：只读核对受保护条目，保持原样…" });
            try {
                assertCurrent?.();
                const info = await this.ports.sftp("files.cleanup.inspect", { node: row.node, target: { relativePath: row.relativePath, type: row.type, expectedOwner: row.expectedOwner } }, assertCurrent);
                Object.assign(row, info.target);
            }
            catch {
                assertCurrent?.();
                row.error ||= "受保护目标未读取或不存在；不会处理";
            }
            notify({ ...progress, completed: index + 1, message: "受保护条目核对完成，保持原样" });
        }
        for (const row of result.rows.filter(row => row.disposition === action && row.fingerprint)) {
            const previous = history.flatMap(operation => operation.preview.rows).find(previous => previous.id === row.id && previous.fingerprint);
            if (previous && previous.fingerprint !== row.fingerprint)
                cleanupError("SOURCE_RECREATED_OR_CHANGED");
        }
        result.rows.push(...completed);
        if (action === "isolate" && isolateAutoDeleteSupported && result.rows.some(row => row.disposition === "isolate"))
            result.autoDeleteCapability = 1;
        result.digest = (0, exports.cleanupDigest)({ action, scope, rows: result.rows, verifiedOnly: result.verifiedOnly });
        assertCurrent?.();
        this.previews.set(token, clone(result));
        notify({ phase: "complete", message: "预览检查完成，尚未执行清理" });
        return clone(result);
    }
    assertAllowed(preview) {
        if (preview.blockers.some(row => !(preview.verifiedOnly && ["OFFLINE_NODE", "NODE_UNREACHABLE"].includes(row.code))
            && !(preview.action === "delete" && preview.scope.authorizationMode === "confirmed_paths" && row.independentBatch === true)))
            cleanupError("PREFLIGHT_BLOCKED", JSON.stringify(preview.blockers));
        if (!preview.rows.some(row => row.disposition === preview.action)
            && !(preview.continuationOf && preview.rows.some(row => ["absent", "completed"].includes(row.disposition))))
            cleanupError("NO_VERIFIED_TARGETS");
    }
    async pendingPreview(token, digest) {
        const preview = this.previews.get(token) || (await this.status(token)).preview;
        if (preview.digest !== digest || Date.now() > preview.expiresAt || preview.confirmations !== 0)
            cleanupError("PREVIEW_EXPIRED");
        return clone(preview);
    }
    async confirm(params, assertCurrent) {
        assertCurrent?.();
        let preview = this.previews.get(params.token);
        if (!preview)
            preview = (await this.status(params.token, undefined, assertCurrent)).preview;
        preview = clone(preview);
        assertCurrent?.();
        if (preview.action === "delete" && preview.scope.authorizationMode !== "confirmed_paths")
            cleanupError("PREVIEW_EXPIRED", "旧删除审核不包含本轮精确路径确认，请重新预览。");
        if (Date.now() > preview.expiresAt)
            cleanupError("PREVIEW_EXPIRED");
        const prior = await fs.readFile(this.file(preview.token), "utf8").then(JSON.parse, (error) => {
            if (error.code === "ENOENT")
                return undefined;
            throw error;
        });
        if (prior?.continuedBy || prior?.restoredBy)
            cleanupError("OPERATION_SUPERSEDED");
        this.assertAllowed(preview);
        const exact = preview.rows.filter(row => row.disposition === preview.action).map(row => row.node.id + ":" + row.absolutePath);
        if (params.confirm !== true || params.digest !== preview.digest || (0, exports.cleanupDigest)(params.exactTargets) !== (0, exports.cleanupDigest)(exact)
            || params.phase !== preview.confirmations + 1 || params.phase > (preview.action === "delete" ? 2 : 1))
            cleanupError("CONFIRM_REQUIRED");
        const selectiveReview = preview.action === "delete" && preview.scope.authorizationMode === "confirmed_paths";
        const exclude = (token, reason, rowIds) => {
            for (const row of preview.rows.filter(item => item.backendToken === token && item.disposition === preview.action && (!rowIds || rowIds.includes(item.id)))) {
                row.disposition = "unverified";
                row.error = reason;
                if (!preview.blockers.some(item => item.code === "BATCH_UNVERIFIED" && item.nodeId === row.node.id && item.detail === reason))
                    preview.blockers.push({ code: "BATCH_UNVERIFIED", nodeId: row.node.id, detail: reason, independentBatch: true });
            }
        };
        await this.revalidate(preview, undefined, assertCurrent, selectiveReview ? exclude : undefined, true);
        assertCurrent?.();
        const needsHumanReview = this.needsNativeReview(preview);
        if (needsHumanReview && !this.ports.branchHumanReview)
            cleanupError("HUMAN_REVIEW_REQUIRED", "当前窗口无法打开 SimpleSFTP 原生路径审核，请重新打开后操作。");
        if (needsHumanReview)
            preview.nativeReview = true;
        if (preview.continuationOf) {
            const previous = await this.status(preview.continuationOf, undefined, assertCurrent);
            assertCurrent?.();
            if (previous.continuedBy && previous.continuedBy !== preview.token || previous.restoredBy || this.busy.has(previous.id))
                cleanupError("NOT_CONTINUABLE");
        }
        const backends = new Map(preview.rows.filter(row => row.disposition === preview.action).map(row => [row.backendToken, row]));
        if (needsHumanReview && params.phase !== 1)
            cleanupError("CONFIRM_REQUIRED");
        const requests = [];
        for (const [backendToken, row] of backends) {
            assertCurrent?.();
            let backend;
            try {
                backend = await this.ports.sftp("files.cleanup.status", { token: backendToken, backendDigest: row.backendDigest }, assertCurrent);
            }
            catch (error) {
                assertCurrent?.();
                if (!selectiveReview)
                    throw error;
                exclude(backendToken, String(error?.message || error));
                continue;
            }
            assertCurrent?.();
            if (backend?.token !== backendToken || backend.digest !== row.backendDigest || backend.statusQueryError || !Array.isArray(backend.targets)) {
                if (selectiveReview) {
                    exclude(backendToken, "确认前批量状态未核实");
                    continue;
                }
                cleanupError("CLEANUP_TARGET_CHANGED", "确认前批量状态未核实。");
            }
            if (needsHumanReview)
                requests.push({ token: backendToken, digest: row.backendDigest });
            else
                try {
                    await this.ports.sftp("files.cleanup.confirm", { token: backendToken, digest: row.backendDigest, phase: params.phase,
                        confirm: true, exactTargets: backend.targets.filter((target) => !target.missing).map((target) => target.absolutePath) }, assertCurrent);
                }
                catch (error) {
                    assertCurrent?.();
                    if (!selectiveReview)
                        throw error;
                    exclude(backendToken, String(error?.message || error));
                }
        }
        assertCurrent?.();
        let nativeReviewed = false, operationSaved = false, saveAttempted = false;
        try {
            if (needsHumanReview) {
                if (!requests.length)
                    cleanupError("NO_VERIFIED_TARGETS");
                const rejected = await this.ports.branchHumanReview(requests, assertCurrent, (groups, reviewId) => {
                    preview.nativeBackendGroups = Object.fromEntries(groups.flatMap(group => group.map(token => [token, group[0]])));
                    preview.nativeReviewId = reviewId;
                });
                nativeReviewed = true;
                for (const item of rejected)
                    exclude(item.token, item.reason);
                await this.revalidate(preview, undefined, assertCurrent, exclude);
                assertCurrent?.();
                if (!preview.rows.some(row => row.disposition === preview.action))
                    cleanupError("NO_VERIFIED_TARGETS");
            }
            if (selectiveReview && !preview.rows.some(row => row.disposition === preview.action))
                cleanupError("NO_VERIFIED_TARGETS");
            preview.confirmations = needsHumanReview ? 2 : params.phase;
            const operation = { id: preview.token, preview: clone(preview), state: "ready", targets: Object.fromEntries(preview.rows.filter(row => row.disposition === preview.action).map(row => [row.id, { state: "pending" }])),
                pendingNodes: [...new Set(preview.blockers.map(row => row.nodeId).filter(Boolean))], updatedAt: "" };
            saveAttempted = true;
            await this.save(operation);
            operationSaved = true;
            assertCurrent?.();
            this.previews.set(preview.token, clone(preview));
            if (preview.continuationOf) {
                const previous = await this.status(preview.continuationOf, undefined, assertCurrent);
                previous.continuedBy = operation.id;
                await this.save(previous);
            }
            return clone(operation);
        }
        catch (error) {
            if (!nativeReviewed)
                throw error;
            let detail = String(error?.message || error);
            try {
                let cancelledLocally = false;
                if (saveAttempted)
                    try {
                        const cancelled = await this.cancel(preview.token);
                        cancelledLocally = true;
                        if (cancelled.reviewCancellationError)
                            throw new Error(cancelled.reviewCancellationError);
                    }
                    catch (cancelError) {
                        if (operationSaved || cancelError?.code !== "ENOENT")
                            detail += "；本机审核停止状态未核实：" + String(cancelError?.message || cancelError);
                        cancelledLocally = false;
                    }
                if (!cancelledLocally) {
                    const request = requests.find(item => preview.nativeBackendGroups?.[item.token]);
                    if (!request || !preview.nativeReviewId || !this.ports.cancelNativeReview)
                        throw new Error("原审核身份缺失");
                    const result = await this.ports.cancelNativeReview({ ...request, reviewId: preview.nativeReviewId });
                    if (result?.ok !== true || result.token !== request.token || result.reviewId !== preview.nativeReviewId
                        || !["invalidated", "already_invalidated"].includes(result.state))
                        throw new Error("撤销结果未核实");
                }
            }
            catch (cancelError) {
                detail += "；原生审核撤销未确认：" + String(cancelError?.message || cancelError);
            }
            preview.confirmations = 0;
            delete preview.nativeReviewId;
            delete preview.nativeBackendGroups;
            throw Object.assign(new Error(detail), { code: error?.code, apiCode: error?.apiCode, apiData: error?.apiData, sftpNotStarted: error?.sftpNotStarted });
        }
    }
    scopeForCleanupRows(scope, rows) {
        return { ...scope, candidates: rows };
    }
    needsNativeReview(preview) {
        return preview.action === "delete" && preview.scope.authorizationMode === "confirmed_paths";
    }
    async rebuildConfirmedBatch(preview, remaining, assertCurrent) {
        const frozen = await this.ports.sftp("files.cleanup.status", { token: remaining[0].backendToken, backendDigest: remaining[0].backendDigest }, assertCurrent);
        assertCurrent?.();
        if (frozen?.token !== remaining[0].backendToken || frozen.digest !== remaining[0].backendDigest || frozen.statusQueryError
            || (0, exports.cleanupDigest)(frozen.rootIdentity) !== (0, exports.cleanupDigest)(remaining[0].rootIdentity) || !frozen.node
            || frozen.node.kind === "remote" && !frozen.node.sshBinding && !frozen.recoverySshBinding)
            cleanupError("CLEANUP_TARGET_CHANGED");
        const exact = await this.ports.sftp("files.cleanup.preview", { node: frozen.node, action: preview.action,
            observationMode: preview.scope.observationMode, authorizationMode: "confirmed_paths",
            ...(frozen.recoverySshBinding ? { expectedRecoverySshBinding: frozen.recoverySshBinding } : {}),
            targets: remaining.map(row => ({ relativePath: row.relativePath, type: row.type, destination: row.destination,
                expectedSha256: row.expectedSha256, expectedOwner: row.expectedOwner, archiveBatch: row.archiveBatch, requiredInputs: row.requiredInputs })) }, assertCurrent);
        assertCurrent?.();
        (0, FastDeleteContract_1.assertFastDeletePreviewSafety)(exact.safety, remaining.length);
        if ((0, exports.cleanupDigest)(exact.rootIdentity) !== (0, exports.cleanupDigest)(remaining[0].rootIdentity) || !Array.isArray(exact.targets)
            || (0, exports.cleanupDigest)(exact.node) !== (0, exports.cleanupDigest)(frozen.node)
            || (0, exports.cleanupDigest)(exact.recoverySshBinding || null) !== (0, exports.cleanupDigest)(frozen.recoverySshBinding || null)
            || exact.targets.length !== remaining.length || remaining.some((row, i) => exact.targets[i].missing
            || exact.targets[i].fingerprint !== row.fingerprint || exact.targets[i].absolutePath !== row.absolutePath
            || exact.targets[i].type !== row.type))
            cleanupError("PREVIEW_CHANGED");
        remaining.forEach((row, i) => Object.assign(row, { backendToken: exact.token, backendDigest: exact.digest, backendIndex: i,
            nativeReviewRequired: exact.humanReviewRequired === true || exact.branchRelated === true
                || exact.registryReview?.kind === "branch" || exact.registryReview?.related === true }));
    }
    async revalidate(preview, operation, assertCurrent, rejectBatch, allowRebuild = false) {
        assertCurrent?.();
        if (preview.action === "restore") {
            await this.ports.restoreGate(preview, operation);
            return;
        }
        const independentExecution = Boolean(operation && preview.action === "delete" && preview.scope.authorizationMode === "confirmed_paths"
            && preview.scope.observationMode === "managed_tmux");
        if (preview.registeredIsolationOperationId)
            await this.ports.validateIsolationReview?.(preview.registeredIsolationOperationId);
        else if (!operation?.executionRequestedAt && !independentExecution && !(!operation && rejectBatch)
            && !(this.needsNativeReview(preview) && operation && preview.scope.observationMode === "managed_tmux"))
            await this.ports.validateScope?.(preview.scope);
        if (preview.scope.authorizationMode === "confirmed_paths") {
            // The user authorizes these frozen paths, not a historical PLAN/task revision.
            // One batched active query per frozen backend batch re-checks every entry identity;
            // this never degrades into one remote call per file and never re-authorizes a new selection.
            const groups = new Map();
            for (const row of preview.rows.filter(row => ["delete", "isolate"].includes(row.disposition) && row.backendToken)) {
                const group = groups.get(row.backendToken) || [];
                group.push(row);
                groups.set(row.backendToken, group);
            }
            for (const [backendToken, group] of groups) {
                if (!operation && rejectBatch) {
                    try {
                        await this.ports.validateScope?.(this.scopeForCleanupRows(preview.scope, group));
                        assertCurrent?.();
                    }
                    catch (error) {
                        assertCurrent?.();
                        if (!allowRebuild || preview.confirmations !== 0 || group.length < 2) {
                            rejectBatch(backendToken, String(error?.message || error));
                            continue;
                        }
                        const rejected = [];
                        for (const row of group) {
                            try {
                                await this.ports.validateScope?.(this.scopeForCleanupRows(preview.scope, [row]));
                                assertCurrent?.();
                            }
                            catch (itemError) {
                                assertCurrent?.();
                                rejected.push({ row, reason: String(itemError?.message || itemError) });
                            }
                        }
                        const remaining = group.filter(row => !rejected.some(item => item.row === row));
                        if (!rejected.length || !remaining.length) {
                            rejectBatch(backendToken, String(error?.message || error));
                            continue;
                        }
                        try {
                            await this.rebuildConfirmedBatch(preview, remaining, assertCurrent);
                            for (const item of rejected)
                                rejectBatch(backendToken, item.reason, [item.row.id]);
                        }
                        catch (rebuildError) {
                            assertCurrent?.();
                            rejectBatch(backendToken, String(rebuildError?.message || rebuildError));
                        }
                        continue;
                    }
                }
                let snapshot;
                try {
                    assertCurrent?.();
                    snapshot = await this.ports.sftp("files.cleanup.status", { token: backendToken, backendDigest: group[0].backendDigest }, assertCurrent);
                }
                catch (error) {
                    assertCurrent?.();
                    if (rejectBatch) {
                        rejectBatch(backendToken, String(error?.message || error));
                        continue;
                    }
                    // Once reviewed, each branch backend independently checks its own
                    // frozen target before admission. A disconnected peer must not stop it.
                    if (independentExecution)
                        continue;
                    cleanupError("CLEANUP_TARGET_CHANGED", "确认前批量核查未完成：" + String(error?.message || error));
                }
                assertCurrent?.();
                if (snapshot?.token !== backendToken || snapshot.digest !== group[0].backendDigest || snapshot.statusQueryError || !Array.isArray(snapshot.states)) {
                    if (rejectBatch) {
                        rejectBatch(backendToken, "确认前批量状态未核实");
                        continue;
                    }
                    if (independentExecution)
                        continue;
                    cleanupError("CLEANUP_TARGET_CHANGED", "确认前批量状态未核实。");
                }
                const changed = [];
                for (const row of group) {
                    const observation = (snapshot?.observations || [])[row.backendIndex] || {};
                    const state = observation.state || (snapshot?.states || [])[row.backendIndex];
                    if (!(operation ? ["pending", "executing", "completed"] : ["pending"]).includes(state)) {
                        if (rejectBatch) {
                            changed.push(row);
                            continue;
                        }
                        if (independentExecution)
                            continue;
                        cleanupError("CLEANUP_TARGET_CHANGED", row.absolutePath + "：文件已变化，请重新核对路径");
                    }
                }
                if (changed.length && rejectBatch) {
                    const remaining = group.filter(row => !changed.includes(row));
                    if (!allowRebuild || preview.confirmations !== 0 || !remaining.length) {
                        rejectBatch(backendToken, changed[0].absolutePath + "：文件已变化，请重新核对路径");
                        continue;
                    }
                    try {
                        await this.rebuildConfirmedBatch(preview, remaining, assertCurrent);
                        for (const row of changed)
                            rejectBatch(backendToken, row.absolutePath + "：文件已变化，请重新核对路径", [row.id]);
                    }
                    catch (error) {
                        assertCurrent?.();
                        rejectBatch(backendToken, String(error?.message || error));
                    }
                }
            }
            return;
        }
        const prior = preview.continuationOf ? await this.history(preview.continuationOf) : [];
        const completed = await this.completedHistory(prior);
        const archivedFiles = { ...(preview.action === "move" ? this.archivedMetadata(completed) : {}), ...Object.fromEntries(preview.rows.filter(row => row.node.kind === "local" && ["PLAN 文件", "专用配置"].includes(row.category)
                && operation?.targets[row.id]?.state === "completed" && preview.action === "move").map(row => [row.relativePath, row.destination])) };
        const ownCompleted = operation && preview.scope.observationMode === "managed_tmux"
            ? preview.rows.filter(row => operation.targets[row.id]?.state === "completed") : [];
        const fresh = await this.ports.collect(preview.scope.planFile, { archivedFiles, removedMetadata: this.removedMetadata(operation ? [operation, ...prior] : prior, [...completed, ...ownCompleted]), job: preview.scope.job,
            nativeDeclarations: preview.scope.nativeDeclarations, assertCurrent });
        assertCurrent?.();
        if (fresh.revision !== preview.scope.revision || fresh.planHash !== preview.scope.planHash)
            cleanupError("PREVIEW_CHANGED");
        const allowedOffline = new Set(preview.verifiedOnly ? preview.blockers.filter(row => ["OFFLINE_NODE", "NODE_UNREACHABLE"].includes(row.code)).map(row => row.nodeId) : []);
        if (fresh.blockers.some(row => !allowedOffline.has(row.nodeId)))
            cleanupError("ACTIVE_OR_UNVERIFIED_NODE", JSON.stringify(fresh.blockers));
        for (const row of preview.rows.filter(row => row.disposition === "protected" && row.fingerprint && !row.node.error)) {
            if (operation && preview.rows.some(parent => operation.targets[parent.id]?.state === "completed"
                && (parent.node.id === row.node.id && under(parent.relativePath, row.relativePath)
                    || parent.inode === row.inode && parent.device === row.device && (0, exports.cleanupDigest)(parent.rootIdentity) === (0, exports.cleanupDigest)(row.rootIdentity))))
                continue;
            assertCurrent?.();
            const current = await this.ports.sftp("files.cleanup.inspect", { node: row.node, target: { relativePath: row.relativePath, type: row.type, expectedOwner: row.expectedOwner } }, assertCurrent);
            if (current.target.fingerprint !== row.fingerprint)
                cleanupError("DEPENDENCY_CHANGED");
        }
    }
    /**
     * r87 块3(题面1)：执行前复查按"节点完整身份+冻结安全根+动作"分组，一次既有 targets[] 批量预览替代逐行请求。
     * 逐目标比对 missing/fingerprint/rootIdentity：缺项、重复、错位、根变化一律 PREVIEW_CHANGED——绝不以数组长度推断成功；
     * 每个目标仍携带自己的 destination/expectedOwner/archiveBatch，失败文案与原逐行分支逐字一致。
     */
    async assertReconfirmedTargets(preview, rows, mode, assertCurrent) {
        if (!rows.length)
            return;
        const groups = new Map();
        for (const row of rows) {
            const key = this.nodeIdentity(row.node);
            const group = groups.get(key);
            if (group)
                group.push(row);
            else
                groups.set(key, [row]);
        }
        for (const group of groups.values()) {
            assertCurrent?.();
            const check = await this.ports.sftp("files.cleanup.preview", { node: group[0].node, action: preview.action,
                targets: group.map(row => ({ relativePath: row.relativePath, destination: row.destination, type: row.type, archiveBatch: row.archiveBatch, expectedOwner: row.expectedOwner })) }, assertCurrent);
            assertCurrent?.();
            const results = check?.targets;
            // 缺项/超长/错位一律拒绝；后端若回显 relativePath 还须逐位一致（重复与错位在这里挡住，不靠位置约定赌）。
            if (!Array.isArray(results) || results.length !== group.length)
                cleanupError("PREVIEW_CHANGED", "PREVIEW_CHANGED：复查回包缺项或错位，未执行任何变更");
            for (const [position, row] of group.entries()) {
                const info = results[position];
                if (!info || (typeof info.relativePath === "string" && info.relativePath !== row.relativePath))
                    cleanupError("PREVIEW_CHANGED", "PREVIEW_CHANGED：" + row.absolutePath + "：复查结果与目标不匹配，未执行任何变更");
                if (mode === "absent") {
                    if (!info.missing || (0, exports.cleanupDigest)(check.rootIdentity) !== (0, exports.cleanupDigest)(row.rootIdentity))
                        cleanupError("PREVIEW_CHANGED");
                }
                else if (info.fingerprint !== row.fingerprint || (0, exports.cleanupDigest)(check.rootIdentity) !== (0, exports.cleanupDigest)(row.rootIdentity))
                    cleanupError("PREVIEW_CHANGED", "PREVIEW_CHANGED：" + row.absolutePath + "：目标内容或安全根已变化，请重新核对路径");
            }
        }
    }
    async execute(id, dispatch, assertCurrent) {
        assertCurrent?.();
        const current = await this.status(id, undefined, assertCurrent);
        assertCurrent?.();
        if (current.state === "completed")
            return current;
        if (current.preview.scope.observationMode === "managed_tmux")
            return this.executeManaged(current, dispatch, assertCurrent);
        if (this.busy.has(id))
            cleanupError("OPERATION_BUSY");
        // r87 块3(题面5)：两次 status(id) 之间本端无任何写入，合并为一次纯状态读取；
        // 循环内的 status 暂停闸门保留自己的新鲜观察轮——每次轮询新建一轮，旧轮不得穿过 mutation 复用。
        const operation = current, preview = operation.preview;
        if (operation.continuedBy || operation.restoredBy)
            cleanupError("OPERATION_SUPERSEDED");
        if (preview.confirmations !== (preview.action === "delete" ? 2 : 1))
            cleanupError("CONFIRM_REQUIRED");
        if (operation.state === "completed")
            return operation;
        this.busy.add(id);
        this.cancelled.delete(id);
        try {
            // A moved PLAN/config can disappear before its response reaches us. Settle
            // that frozen receipt first; this endpoint cannot launch another move.
            for (const row of preview.rows.filter(row => operation.targets[row.id]?.state === "executing")) {
                assertCurrent?.();
                const response = await this.ports.sftp("files.cleanup.settle", { token: row.backendToken, digest: row.backendDigest, index: row.backendIndex }, assertCurrent);
                if (!["completed", "pending"].includes(response.state))
                    cleanupError("RECEIPT_UNVERIFIED");
                operation.targets[row.id] = response.state === "completed" ? { state: "completed", receipt: response.receipt } : { state: "pending" };
                await this.save(operation);
            }
            for (const row of preview.rows.filter(row => operation.targets[row.id]?.state === "completed")) {
                assertCurrent?.();
                await this.ports.sftp("files.cleanup.verify", { token: row.backendToken, index: row.backendIndex }, assertCurrent);
            }
            if (preview.continuationOf || Object.values(operation.targets).some(target => target.state !== "completed"))
                await this.revalidate(preview, operation, assertCurrent);
            assertCurrent?.();
            await this.assertReconfirmedTargets(preview, preview.rows.filter(row => row.disposition === "absent"), "absent", assertCurrent);
            // Recheck every unprocessed node before any mutation; successful targets are never resent.
            await this.assertReconfirmedTargets(preview, preview.rows.filter(row => operation.targets[row.id]?.state === "pending"), "fingerprint", assertCurrent);
            if (preview.continuationOf)
                for (const previous of await this.history(preview.continuationOf)) {
                    for (const row of previous.preview.rows.filter(row => previous.targets[row.id]?.state === "executing"
                        && preview.rows.some(done => done.id === row.id && done.disposition === "completed"))) {
                        assertCurrent?.();
                        const response = await this.ports.sftp("files.cleanup.settle", { token: row.backendToken, digest: row.backendDigest, index: row.backendIndex }, assertCurrent);
                        if (response.state !== "completed")
                            cleanupError("RECEIPT_UNVERIFIED");
                        previous.targets[row.id] = { state: "completed", receipt: response.receipt };
                        await this.save(previous);
                    }
                }
            operation.executionRequestedAt ||= new Date().toISOString();
            operation.state = "running";
            delete operation.error;
            await this.save(operation);
            for (const row of preview.rows.filter(row => row.disposition === preview.action && operation.targets[row.id])) {
                assertCurrent?.();
                const state = operation.targets[row.id];
                if (state.state === "completed")
                    continue;
                if (this.cancelled.has(id) || (await this.status(id, undefined, assertCurrent)).state === "paused") {
                    operation.state = "paused";
                    await this.save(operation);
                    return operation;
                }
                state.state = "executing";
                await this.save(operation);
                try {
                    assertCurrent?.();
                }
                catch (error) {
                    state.state = "pending";
                    await this.save(operation);
                    throw error;
                }
                let response;
                try {
                    response = await this.ports.sftp("files.cleanup.execute", { token: row.backendToken, digest: row.backendDigest, index: row.backendIndex }, assertCurrent);
                }
                catch (error) {
                    if (error?.sftpNotStarted === true) {
                        state.state = "pending";
                        await this.save(operation);
                    }
                    throw error;
                }
                if (["accepted", "requested", "executing"].includes(response?.state)) {
                    operation.state = "running";
                    await this.save(operation);
                    return clone(operation);
                }
                state.state = "completed";
                state.receipt = response.receipt;
                delete state.error;
                await this.save(operation);
            }
            operation.state = operation.pendingNodes.length ? "partial" : "completed";
            if (!operation.indexed) {
                assertCurrent?.();
                await this.ports.updateIndexes(operation, preview.action === "restore", assertCurrent);
                operation.indexed = true;
            }
            await this.save(operation);
            return clone(operation);
        }
        catch (error) {
            operation.state = "blocked";
            operation.error = String(error.message || error);
            await this.save(operation);
            throw Object.assign(error, { apiData: { ...error.apiData, operationId: id, state: operation.state } });
        }
        finally {
            this.busy.delete(id);
        }
    }
    /** Batch replacement checks every confirmed operation before its first deletion. */
    async setStateRetirement(id, nodes, error) {
        const operation = await this.status(id);
        if (operation.preview.action === "delete" && operation.state === "completed")
            return;
        if (operation.preview.action !== "delete" || operation.preview.scope.job?.purpose !== "replace_outputs"
            || operation.pendingNodes.length || Object.values(operation.targets).some(row => row.state !== "completed")
            || nodes.some(id => !operation.preview.scope.nodes.some(node => node.id === id && node.kind === "remote")))
            cleanupError("INVALID_STATE_RETIREMENT_PHASE");
        operation.retirementPendingNodes = [...new Set(nodes)];
        operation.state = nodes.length ? "partial" : "completed";
        if (error)
            operation.error = error;
        else
            delete operation.error;
        await this.save(operation);
    }
    async preflightConfirmed(id, assertCurrent) {
        assertCurrent?.();
        const operation = await this.status(id, undefined, assertCurrent);
        assertCurrent?.();
        if (operation.preview.confirmations !== (operation.preview.action === "delete" ? 2 : 1))
            cleanupError("CONFIRM_REQUIRED");
        if (operation.state === "completed")
            return;
        if (operation.continuedBy || operation.restoredBy || this.busy.has(id))
            cleanupError("OPERATION_SUPERSEDED");
        await this.revalidate(operation.preview, operation, assertCurrent);
    }
    async cancel(id) {
        this.cancelled.add(id);
        const operation = trackedOperation(JSON.parse(await fs.readFile(this.file(id), "utf8")));
        if (operation.id !== id)
            cleanupError("INVALID_OPERATION_ID");
        const previousReviewCancellationError = operation.reviewCancellationError;
        const cancelReview = operation.preview.action === "delete" && operation.preview.scope.authorizationMode === "confirmed_paths"
            || Boolean(operation.parentCleanupOperations?.length || operation.autoDeleteGroups?.length || operation.autoDeleteOperationId);
        if (operation.state !== "completed")
            operation.state = "paused";
        if (cancelReview) {
            operation.reviewCancelled = true;
            operation.reviewCancellationError = "本机已停止续交；服务端审核撤销未确认。";
        }
        await this.save(operation);
        if (!cancelReview)
            return operation;
        const requests = new Map();
        if (operation.preview.action === "delete")
            for (const row of operation.preview.rows.filter(row => row.disposition === "delete" && row.backendToken && row.backendDigest))
                requests.set(row.backendToken, { token: row.backendToken, digest: row.backendDigest, reviewId: operation.preview.nativeReviewId });
        for (const parent of operation.parentCleanupOperations || [])
            requests.set(parent.token, { token: parent.token, digest: parent.digest, reviewId: parent.nativeReviewId });
        const failures = [];
        const reviews = new Map();
        for (const request of requests.values()) {
            if (!request.reviewId) {
                failures.push(request.token + "：原审核身份缺失");
                continue;
            }
            const group = reviews.get(request.reviewId) || [];
            group.push(request);
            reviews.set(request.reviewId, group);
        }
        await Promise.all([...reviews.values()].map(async (group) => {
            let reason = "原审核身份未核实";
            for (const request of group)
                try {
                    const result = await this.ports.sftp("files.cleanup.cancelReview", request);
                    if (result?.ok !== true || result.token !== request.token || result.reviewId !== request.reviewId
                        || !["invalidated", "already_invalidated"].includes(result.state))
                        throw new Error("撤销结果未核实");
                    return;
                }
                catch (error) {
                    reason = String(error?.message || error);
                    if (error?.apiData?.code !== "HUMAN_REVIEW_IDENTITY_UNVERIFIED")
                        break;
                }
            failures.push(group.map(row => row.token).join("、") + "：" + reason);
        }));
        if (!requests.size || failures.length) {
            operation.reviewCancellationError = "本机已停止续交；服务端审核撤销未确认：" + (failures.join("；") || "原审核身份缺失");
            operation.error = operation.reviewCancellationError;
        }
        else {
            if (previousReviewCancellationError && operation.error === previousReviewCancellationError)
                delete operation.error;
            delete operation.reviewCancellationError;
        }
        await this.save(operation);
        return operation;
    }
    async restorePreview(id) {
        // r87 块3(题面4)：纯读链显式共享同一个观察轮（status→history→completedHistory），不再各自起轮。
        const sharedRound = this.newObservationRound();
        try {
            const original = await this.status(id, sharedRound);
            if (original.preview.action !== "move" || original.restoredBy || original.continuedBy)
                cleanupError("NOT_RESTORABLE");
            // Dependencies and live activity remain gates; original PLAN may be absent after a successful move.
            const preview = clone(original.preview);
            preview.token = (0, node_crypto_1.randomBytes)(24).toString("hex");
            preview.action = "restore";
            delete preview.continuationOf;
            preview.originalOperationId = id;
            preview.confirmations = 0;
            preview.expiresAt = Date.now() + 30 * 60 * 1000;
            preview.blockers = [];
            preview.rows = [];
            for (const row of (await this.completedHistory(await this.history(id, sharedRound), sharedRound)).filter(row => row.fingerprint)) {
                const backend = await this.ports.sftp("files.cleanup.preview", { node: row.node, action: "restore", observationMode: preview.scope.observationMode,
                    targets: [{ relativePath: row.destination, type: row.type, destination: row.relativePath, archiveBatch: row.archiveBatch }] });
                if (backend.targets[0].contentFingerprint !== row.contentFingerprint || backend.targets[0].inode !== row.inode)
                    cleanupError("CONTENT_CHANGED");
                preview.rows.push({ ...row, ...backend.targets[0], relativePath: row.destination, destination: row.relativePath, disposition: "restore",
                    backendToken: backend.token, backendDigest: backend.digest, backendIndex: 0, rootIdentity: backend.rootIdentity });
            }
            if (!preview.rows.length)
                cleanupError("NO_VERIFIED_TARGETS");
            preview.digest = (0, exports.cleanupDigest)(preview.rows);
            this.previews.set(preview.token, clone(preview));
            return preview;
        }
        finally {
            sharedRound.closed = true;
        }
    }
    /** 隔离完成后主动核实原输出路径已可新建（只读查询，不产生写入）；失败只排除相关 job。
     * r87 块3(题面6)：同一节点的全部原路径在同一观察轮里一次批量核实；观察只证明"源路径可用/不存在"，
     * 隔离目的地身份与回执核验仍由既有链路负责，本合并既不替代也不削弱。
     * r90（413 兼容）：批量只读观察是后端具备能力时的等价优化——某节点批量未成功（能力升级/回包不符/
     * 缺项/行错误/传输异常）时，该节点逐行回退 413 原 inspectPresence 复核链，判定与文案逐字保持；
     * 任何后端下核验次数只增不减，绝不因合并减少一次必要检查。 */
    async assertIsolatedSourcesAbsent(preview, assertCurrent) {
        assertCurrent?.();
        const rows = preview.rows.filter(row => row.disposition === "isolate");
        if (!rows.length)
            return;
        const round = this.newObservationRound(assertCurrent);
        try {
            const groups = new Map();
            for (const row of rows) {
                const key = this.nodeIdentity(row.node);
                const group = groups.get(key);
                if (group)
                    group.push(row);
                else
                    groups.set(key, [row]);
            }
            const entries = [...groups.values()];
            round.plannedGroups = Math.max(round.plannedGroups, entries.length);
            const outcomes = await Promise.all(entries.map(group => (0, ObservationRound_1.observeRound)(round, group[0].node, group.map(row => ({ key: row.id, relativePath: row.relativePath, type: row.type }))).catch(() => undefined)));
            assertCurrent?.();
            for (const [index, group] of entries.entries()) {
                const outcome = outcomes[index];
                const decided = outcome !== undefined && !outcome.upgrade && !outcome.failure
                    && group.every(row => !outcome.missingKeys.includes(row.id) && outcome.byKey.get(row.id) !== undefined && !outcome.byKey.get(row.id).error);
                if (!outcome || !decided) {
                    for (const row of group) {
                        let proof;
                        try {
                            proof = await this.inspectPresence(row, CLEANUP_QUERY_TIMEOUT_MS, true, assertCurrent);
                        }
                        catch (error) {
                            assertCurrent?.();
                            cleanupError("SOURCE_PATH_UNVERIFIED", row.absolutePath + "：隔离后无法主动核实原路径，未准入该 job：" + String(error.message || error));
                        }
                        if (proof?.executorsChecked !== true || !Array.isArray(proof.executors) || proof.executors.length
                            || row.node.kind === "local" && proof.executorScope !== "local_managed_cleanup_and_pending")
                            cleanupError("SOURCE_PATH_UNVERIFIED", row.absolutePath + "：清理执行器状态未知，未准入该 job。");
                        if (proof?.target?.missing !== true)
                            cleanupError("SOURCE_PATH_UNAVAILABLE", row.absolutePath + "：隔离后原路径仍被占用，未准入该 job，未提交任务。");
                    }
                    continue;
                }
                for (const row of group) {
                    const entry = outcome.byKey.get(row.id);
                    if (!entry)
                        cleanupError("SOURCE_PATH_UNVERIFIED", row.absolutePath + "：隔离后无法主动核实原路径，未准入该 job：批量观察缺少该行结果。");
                    if (entry.executorsChecked !== true || !Array.isArray(entry.executors) || entry.executors.length
                        || row.node.kind === "local" && entry.executorScope !== "local_managed_cleanup_and_pending" || entry.state === "unknown")
                        cleanupError("SOURCE_PATH_UNVERIFIED", row.absolutePath + "：清理执行器状态未知，未准入该 job。");
                    if (!entry || entry.status !== "gone" && entry.status !== "replaced")
                        cleanupError("SOURCE_PATH_UNAVAILABLE", row.absolutePath + "：隔离后原路径仍被占用，未准入该 job，未提交任务。");
                    if (entry && entry.status === "replaced" && entry.target && entry.target.missing !== true)
                        cleanupError("SOURCE_PATH_UNAVAILABLE", row.absolutePath + "：隔离后原路径仍被占用，未准入该 job，未提交任务。");
                }
            }
        }
        finally {
            round.closed = true;
        }
    }
    /** 提交人工审核后的隔离路径后台清理。
     * SE 提交 token、冻结摘要及每目标精确路径绑定；插件在发送前核实本轮审核和目标身份。
     * 该入口提交阶段永不抛回派发链：传输异常只落真实状态（unknown≠失败重发），accepted 绝不写成 completed，
     * 已有结论（accepted/failed/unknown）不重发请求，避免制造重复删除执行者。
     * r98 B2：单 token 语义按 (backendToken,backendDigest,节点) 分组逐组提交，各组结论独立落盘，
     * 聚合措辞如实（部分受理=unknown，绝不写"已全部提交"）。 */
    async prepareEmptyParentCleanup(preview, forReplacement = true, assertCurrent, onNodeError) { return (0, IsolationEmptyParents_1.previewEmptyParents)(this.ports, preview, forReplacement, assertCurrent, onNodeError); }
    async reviewEmptyParentCleanup(previews, assertCurrent) {
        if (!this.ports.branchHumanReview)
            cleanupError("HUMAN_REVIEW_REQUIRED", "当前窗口无法打开 SimpleSFTP 原生路径审核，请重新打开后操作。");
        const rejected = await this.ports.branchHumanReview(previews.map(row => ({ token: row.token, digest: row.digest })), assertCurrent, (groups, reviewId) => {
            for (const group of groups)
                for (const token of group) {
                    const row = previews.find(item => item.token === token);
                    if (row) {
                        row.nativeBackendGroup = group[0];
                        row.nativeReviewId = reviewId;
                    }
                }
        });
        const rejectedTokens = new Set(rejected.map(row => row.token));
        for (const row of previews)
            if (!rejectedTokens.has(row.token)) {
                if (!row.nativeBackendGroup)
                    cleanupError("CONFIRM_REQUIRED", "空目录审核的节点分组缺失。");
                row.confirmations = 2;
            }
        return { native: true, rejected };
    }
    async cancelEmptyParentReview(previews) {
        const row = previews.find(item => item.nativeReviewId && item.nativeBackendGroup);
        if (!row || !this.ports.cancelNativeReview)
            cleanupError("HUMAN_REVIEW_IDENTITY_UNVERIFIED", "原审核身份缺失，撤销未确认。");
        const result = await this.ports.cancelNativeReview({ token: row.token, digest: row.digest, reviewId: row.nativeReviewId });
        if (result?.ok !== true || result.token !== row.token || result.reviewId !== row.nativeReviewId
            || !["invalidated", "already_invalidated"].includes(result.state))
            cleanupError("HUMAN_REVIEW_IDENTITY_UNVERIFIED", "原审核撤销未确认。");
    }
    async confirmEmptyParentCleanup(previews, phase, assertCurrent) { return (0, IsolationEmptyParents_1.confirmEmptyParents)(this.ports, previews, phase, assertCurrent); }
    async executeEmptyParentCleanup(previews, assertCurrent) { return (0, IsolationEmptyParents_1.executeEmptyParents)(this.ports, previews, assertCurrent); }
    async observeEmptyParentCleanup(preview, assertCurrent) { return (0, IsolationEmptyParents_1.observeEmptyParent)(this.ports, preview, assertCurrent); }
    async continueReviewedParents(operation, assertCurrent) {
        const parents = operation.parentCleanupOperations || [];
        const backends = new Map();
        for (const item of parents) {
            const key = item.nativeBackendGroup || item.token, group = backends.get(key) || [];
            group.push(item);
            backends.set(key, group);
        }
        let writes = Promise.resolve();
        const save = () => { const next = writes.catch(() => undefined).then(() => this.save(operation)); writes = next; return next; };
        await Promise.all([...backends.values()].map(async (group) => {
            if (group.some(item => item.state !== "waiting"))
                return;
            for (const item of group) {
                assertCurrent?.();
                if (item.state !== "waiting" || !item.nativeBackendGroup || !item.sourceIsolationTokens?.length || !item.targets?.length || !item.operationId)
                    break;
                if (!group.every(parent => parent.sourceIsolationTokens?.length && parent.sourceIsolationTokens.every(token => operation.autoDeleteGroups?.some(source => source.token === token && source.targetsAbsent === true && source.state === "accepted"))))
                    break;
                const source = operation.preview.rows.find(row => row.node.id === item.nodeId && row.rootIdentity);
                if (!source || this.ports.currentNode && (0, exports.cleanupDigest)({ ...await this.ports.currentNode(item.nodeId), error: undefined })
                    !== (0, exports.cleanupDigest)({ ...source.node, error: undefined }))
                    break;
                let status;
                try {
                    status = await this.ports.sftp("files.cleanup.status", { token: item.token, backendDigest: item.digest }, assertCurrent);
                }
                catch {
                    assertCurrent?.();
                    break;
                }
                if (status?.token !== item.token || status.digest !== item.digest || status.operationId !== item.operationId || status.statusQueryError
                    || (0, exports.cleanupDigest)(status.rootIdentity) !== (0, exports.cleanupDigest)(source.rootIdentity) || (0, exports.cleanupDigest)(status.node) !== (0, exports.cleanupDigest)(source.node)
                    || status.parentOutcome || status.isolationParentsCompleted || status.parentExecutorFailed)
                    break;
                item.state = "submitting";
                await save();
                if (this.cancelled.has(operation.id)) {
                    item.state = "review_required";
                    await save();
                    break;
                }
                try {
                    const result = await this.ports.sftp("files.cleanup.execute", { token: item.token, digest: item.digest, index: 0 }, assertCurrent);
                    const accepted = result?.state === "accepted" && result.token === item.token && result.operationId === item.operationId;
                    const returned = result?.state === "completed" && result.receipt?.operationId === item.operationId
                        && result.receipt.action === "prune-isolation-parents" && result.receipt.phase === "completed" && result.receipt.exitCode === 0;
                    if (!accepted && !returned)
                        throw new Error("空目录请求状态未核实，请查询原请求。");
                    item.state = "accepted";
                    delete item.error;
                }
                catch (error) {
                    const notStarted = error?.sftpNotStarted === true || error?.apiData?.notStarted === true;
                    item.state = notStarted && /HUMAN_REVIEW_REQUIRED|PREVIEW_EXPIRED|PREVIEW_CHANGED|CONFIRM_REQUIRED/.test(String(error?.apiData?.code || error?.code || error?.message || ""))
                        ? "review_required" : notStarted ? "waiting" : "unknown";
                    item.error = String(error?.message || error);
                }
                await save();
                // The executor may still be running. The next same-backend member needs a later explicit continuation.
                break;
            }
        }));
    }
    async autoDeleteIsolated(id, parents, assertCurrent) {
        assertCurrent?.();
        const operation = await this.status(id, undefined, assertCurrent);
        assertCurrent?.();
        if (operation.preview.action !== "isolate")
            cleanupError("NOT_ISOLATED_OPERATION");
        if (!parents && operation.parentCleanupOperations?.length)
            parents = operation.parentCleanupOperations.flatMap(item => {
                const source = operation.preview.rows.find(row => row.node.id === item.nodeId && row.rootIdentity);
                if (!source || !item.operationId || !item.targets || !item.sourceIsolationTokens)
                    return [];
                return [{ token: item.token, digest: item.digest, operationId: item.operationId, node: source.node, rootIdentity: source.rootIdentity,
                        sourceIsolationTokens: item.sourceIsolationTokens, nativeBackendGroup: item.nativeBackendGroup, nativeReviewId: item.nativeReviewId,
                        recoverySshBinding: item.recoverySshBinding, confirmations: 2, confirmationPaths: [], confirmationTargets: [], targets: item.targets }];
            });
        const sources = operation.preview.rows.filter(row => row.disposition === "isolate");
        if (!sources.length)
            cleanupError("ISOLATE_AUTODELETE_NOT_AUTHORIZED", "没有可审核的隔离目标。");
        if (operation.reviewCancelled)
            cleanupError("CONFIRM_REQUIRED", "原审核已取消，请重新审核剩余目标。");
        // r98 B2：插件端 files.cleanup.isolatedMaintenanceDelete 是单 token 语义，并拒绝重复 index 与绑定不匹配
        // （cleanup-file-api.js :1095+）——多节点（各自 index 从 0 起）或同节点 >500 分块共用一个请求必然
        // TARGET_BINDINGS_MISMATCH。故按真实 (backendToken, backendDigest, 节点) 分组，每组只带自己的目标逐组提交。
        const groups = new Map();
        for (const row of sources) {
            if (!row.backendToken || !Number.isInteger(row.backendIndex))
                cleanupError("ISOLATE_AUTODELETE_NOT_AUTHORIZED", "隔离令牌缺少后端绑定，无法提交后台清理。");
            const key = row.backendToken + "|" + (row.backendDigest || "") + "|" + row.node.id;
            const bucket = groups.get(key);
            if (bucket)
                bucket.push(row);
            else
                groups.set(key, [row]);
        }
        for (const group of groups.values()) {
            const existing = (operation.autoDeleteGroups || []).find(row => row.token === group[0].backendToken);
            if (existing && (existing.nodeId !== group[0].node.id || !existing.targetsAbsent && existing.digest !== group[0].backendDigest))
                cleanupError("CLEANUP_INPUT_CHANGED", "已有清理请求的目标身份不一致，请查询原请求。");
        }
        const allRecorded = [...groups.values()].every(group => (operation.autoDeleteGroups || []).some(row => row.token === group[0].backendToken && row.nodeId === group[0].node.id
            && (row.targetsAbsent === true || row.digest === group[0].backendDigest)));
        if (operation.autoDeleteFenceVersion !== 1 && (operation.autoDeleteState || operation.autoDeleteOperationId || operation.autoDeleteGroups?.length))
            return { state: allRecorded ? operation.autoDeleteState || "unknown" : "unknown", ...(operation.autoDeleteOperationId ? { operationId: operation.autoDeleteOperationId } : {}),
                message: operation.autoDeleteError || "旧后台清理请求的提交范围未知，请先查询原请求。" };
        if (!operation.autoDeleteState && operation.autoDeleteOperationId && !(operation.autoDeleteGroups || []).length)
            return { state: "unknown", operationId: operation.autoDeleteOperationId, message: "原后台清理请求状态未知，请先查询。" };
        if (parents?.length && !operation.parentCleanupOperations?.length) {
            operation.parentCleanupOperations = parents.map(parent => ({ token: parent.token,
                digest: parent.digest, nodeId: parent.node.id, operationId: parent.operationId, targets: clone(parent.targets),
                sourceIsolationTokens: clone(parent.sourceIsolationTokens), nativeBackendGroup: parent.nativeBackendGroup, nativeReviewId: parent.nativeReviewId, state: "waiting",
                ...(parent.recoverySshBinding ? { recoverySshBinding: clone(parent.recoverySshBinding) } : {}) }));
            await this.save(operation);
        }
        if (allRecorded && operation.parentCleanupOperations?.some(item => item.targets?.length)) {
            await this.continueReviewedParents(operation, assertCurrent);
            const remaining = operation.parentCleanupOperations.map(item => item.nodeId + "：" + (item.targets || []).map(target => target.absolutePath).join("、")
                + "（" + (item.state === "waiting" ? "未发送，待继续或重新审核" : item.state === "review_required" ? "未发送，请重新审核空目录" : item.state === "accepted" || item.state === "executing" ? "已受理，待查询" : "状态未知，请查询")
                + (item.error ? "：" + item.error : "") + "）").join("；");
            operation.autoDeleteError = "空目录尚未全部处理：" + remaining;
            await this.save(operation);
            return { state: "unknown", ...(operation.autoDeleteOperationId ? { operationId: operation.autoDeleteOperationId } : {}), message: operation.autoDeleteError };
        }
        if (operation.autoDeleteState && (!(operation.autoDeleteGroups || []).length || allRecorded))
            return { state: operation.autoDeleteState, ...(operation.autoDeleteOperationId ? { operationId: operation.autoDeleteOperationId } : {}),
                ...(operation.autoDeleteError ? { message: operation.autoDeleteError } : {}) };
        // 断点续交：已有任意组结论就不再对"已记录（accepted/failed/unknown 都一样）"的组重发——防重复删除执行者；
        // 只为从未提交过的组补首次提交。聚合结论已落盘时直接按聚合视图原样返回。
        const prior = new Map((operation.autoDeleteGroups || []).map(row => [row.token + "|" + (row.digest || "") + "|" + row.nodeId, row]));
        const results = [];
        const backendGroups = new Map();
        for (const entry of groups) {
            const anchor = entry[1][0];
            const parent = parents?.find(row => row.confirmations === 2 && this.nodeIdentity(row.node) === this.nodeIdentity(anchor.node)
                && row.sourceIsolationTokens.includes(anchor.backendToken));
            const backend = parent?.nativeBackendGroup || parent?.token || entry[0];
            const members = backendGroups.get(backend) || [];
            members.push(entry);
            backendGroups.set(backend, members);
        }
        let writes = Promise.resolve();
        const save = () => { const next = writes.catch(() => undefined).then(() => this.save(operation)); writes = next; return next; };
        const runGroup = async ([key, group]) => {
            const latest = (operation.autoDeleteGroups || []).find(row => row.token === group[0].backendToken);
            if (latest && (latest.nodeId !== group[0].node.id || !latest.targetsAbsent && latest.digest !== group[0].backendDigest))
                cleanupError("CLEANUP_INPUT_CHANGED", "已有清理请求的目标身份不一致，请查询原请求。");
            const recorded = latest || prior.get(key);
            if (recorded)
                return recorded;
            const anchor = group[0];
            try {
                assertCurrent?.();
            }
            catch (error) {
                throw Error("项目或连接已变化；已有 " + (operation.autoDeleteGroups || []).filter(row => row.state === "accepted").length + " 组后台清理已受理，其他组请查询实际提交状态。" + String(error?.message || error));
            }
            const parent = parents?.find(row => row.confirmations === 2 && this.nodeIdentity(row.node) === this.nodeIdentity(anchor.node)
                && row.sourceIsolationTokens.includes(anchor.backendToken));
            if (!parent) {
                const refusal = { nodeId: anchor.node.id, token: anchor.backendToken,
                    ...(anchor.backendDigest ? { digest: anchor.backendDigest } : {}), state: "failed", destinations: group.map(row => row.destination),
                    error: "该节点没有匹配的两次路径确认，未发送清理。" };
                operation.autoDeleteFenceVersion = 1;
                operation.autoDeleteGroups = [...(operation.autoDeleteGroups || []), refusal];
                await save();
                return refusal;
            }
            // Persist the submission fence before crossing the API boundary. A crash
            // after send must leave this exact group unknown rather than resend it.
            const intent = {
                nodeId: anchor.node.id, token: anchor.backendToken, ...(anchor.backendDigest ? { digest: anchor.backendDigest } : {}),
                state: "unknown", destinations: group.map(row => row.destination), error: "提交结果待核实。"
            };
            operation.autoDeleteFenceVersion = 1;
            operation.autoDeleteGroups = [...(operation.autoDeleteGroups || []), intent];
            await save();
            if (this.cancelled.has(operation.id)) {
                intent.state = "failed";
                intent.error = "审核已取消，未发送清理。";
                await save();
                return intent;
            }
            let state;
            let operationId;
            let reason;
            let targetsAbsent = false;
            try {
                const response = await this.ports.sftp("files.cleanup.isolatedMaintenanceDelete", { token: anchor.backendToken, digest: anchor.backendDigest,
                    parentCleanupToken: parent.token,
                    targets: group.map(row => ({ index: row.backendIndex, relativePath: row.relativePath, destination: row.destination })) }, assertCurrent);
                state = response?.state === "accepted" || response?.state === "already_accepted" ? "accepted" : response?.state === "failed" ? "failed" : "unknown";
                if (typeof response?.operationId === "string")
                    operationId = response.operationId;
                if (state === "failed" && response?.targetsAbsent === true && operationId && response?.executorFailure) {
                    const failure = response.executorFailure;
                    targetsAbsent = true;
                    operation.executionOutcome = "failed";
                    (operation.executionFailures ||= {})[anchor.backendToken] = { nodeId: anchor.node.id, operationId,
                        failure: { code: String(failure.code || "CLEANUP_FAILED"),
                            ...(failure.notStarted === true ? { notStarted: true } : {}),
                            ...(Number.isInteger(failure.exitCode) ? { exitCode: failure.exitCode } : {}) } };
                    if (response.failureLogError)
                        operation.failureLogError = true;
                    reason = "目标已确认不存在，但执行器报告异常" + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : "") + "。";
                }
                // 附带项（读侧兜底，单列待核）：插件端失败原因可能在 reason 或 message——先 reason 回退 message，不改任何判定与措辞强度。
                if (state !== "accepted" && !reason)
                    reason = String(response?.reason || response?.message || "后台清理请求未成功返回，隔离与已派发任务不受影响。");
            }
            catch (error) {
                if (error?.sftpNotStarted === true) {
                    // This backend did not start. Keep its refusal as a fence so the old
                    // review cannot silently retry it; independent reviewed groups continue.
                    state = "failed";
                    reason = "请求在发送前停止：" + String(error?.apiData?.reason || error?.message || error);
                }
                else {
                    // A lost answer stays unknown and is never automatically resent.
                    state = "unknown";
                    reason = String(error?.apiData?.reason || error?.message || error);
                }
            }
            const outcome = { nodeId: anchor.node.id, token: anchor.backendToken, ...(!targetsAbsent && anchor.backendDigest ? { digest: anchor.backendDigest } : {}),
                state, ...(operationId ? { operationId } : {}), ...(reason ? { error: reason } : {}),
                ...(targetsAbsent ? { targetsAbsent: true } : {}), destinations: targetsAbsent ? [] : group.map(row => row.destination) };
            operation.autoDeleteGroups = operation.autoDeleteGroups.map(row => row === intent ? outcome : row);
            await save();
            return outcome;
        };
        const waitForGroup = async (group, result) => {
            if (result.targetsAbsent === true)
                return result.state === "accepted";
            if (result.state !== "accepted" || !result.operationId)
                return false;
            const anchor = group[0];
            assertCurrent?.();
            let snapshot;
            try {
                snapshot = await this.ports.sftp("files.cleanup.status", { token: result.token, backendDigest: result.digest, settleIsolatedDelete: true }, assertCurrent);
            }
            catch {
                assertCurrent?.();
                return false;
            }
            if (snapshot?.token !== result.token || snapshot.digest !== result.digest || snapshot.operationId !== result.operationId
                || !anchor.rootIdentity || (0, exports.cleanupDigest)(snapshot.rootIdentity) !== (0, exports.cleanupDigest)(anchor.rootIdentity)
                || !((0, exports.cleanupDigest)(snapshot.node) === (0, exports.cleanupDigest)(anchor.node)
                    || snapshot.isolatedFinalized === true && (0, exports.cleanupDigest)(snapshot.node) === (0, exports.cleanupDigest)(completedCleanupNode(anchor.node)))
                || snapshot.statusQueryError && snapshot.settlementPending !== true)
                return false;
            if (snapshot.isolatedFinalized === true && snapshot.isolatedDelete?.phase === "completed"
                && snapshot.isolatedDelete.operationId === result.operationId && snapshot.isolatedDelete.verifiedBy === "active_absence") {
                const isolated = clone(operation);
                isolated.autoDeleteGroups = [clone(result)];
                await this.observeAutoDeletes(isolated, assertCurrent);
                if (!isolated.autoDeleteGroups[0].digest)
                    delete result.digest;
                if (!isolated.autoDeleteGroups[0].error)
                    delete result.error;
                Object.assign(result, isolated.autoDeleteGroups[0]);
                if (isolated.executionFailures?.[result.token]) {
                    (operation.executionFailures ||= {})[result.token] = isolated.executionFailures[result.token];
                    operation.executionOutcome = "failed";
                }
                if (isolated.failureLogError)
                    operation.failureLogError = true;
                await save();
                return result.targetsAbsent === true && result.state === "accepted";
            }
            return false;
        };
        const outcomes = await Promise.allSettled([...backendGroups.values()].map(async (members) => {
            for (let i = 0; i < members.length; i++) {
                const result = await runGroup(members[i]);
                results.push(result);
                if (i + 1 < members.length && !await waitForGroup(members[i][1], result))
                    break;
            }
        }));
        const rejected = outcomes.find((outcome) => outcome.status === "rejected");
        if (rejected)
            throw rejected.reason;
        const ordered = [...groups.values()].map(group => operation.autoDeleteGroups?.find(row => row.token === group[0].backendToken)).filter((row) => Boolean(row));
        results.splice(0, results.length, ...ordered);
        const acceptedCount = results.filter(row => row.state === "accepted").length;
        // 聚合语义只三档：全部受理才是 accepted；全部明确失败才是 failed；其余（部分受理/含未知）一律 unknown——
        // 部分受理绝不写"已全部提交"，有失败或未知绝不写"已提交"。
        const allSubmitted = results.length === groups.size;
        const state = allSubmitted && acceptedCount === results.length ? "accepted"
            : allSubmitted && acceptedCount === 0 && results.every(row => row.state === "failed") ? "failed" : "unknown";
        operation.autoDeleteGroups = results;
        operation.autoDeleteState = state;
        operation.autoDeleteOperationId = (results.find(row => row.state === "accepted" && row.operationId) || results.find(row => row.operationId))?.operationId;
        operation.autoDeleteError = state === "accepted" ? undefined
            : "共 " + groups.size + " 个后端批次，" + acceptedCount + " 组已受理；未受理或未发送批次："
                + results.filter(row => row.state !== "accepted").map(row => row.nodeId + "：" + row.destinations.join("、")
                    + "（" + (row.targetsAbsent ? "目标已不存在，执行器失败" : row.state === "failed" ? "未受理" : "结果未知") + (row.error ? "：" + row.error : "") + "）").join("；")
                + (!allSubmitted ? "；未发送、待继续：" + [...groups.values()].filter(group => !results.some(row => row.token === group[0].backendToken))
                    .flatMap(group => group.map(row => row.node.id + "：" + row.destination)).join("、") + "。请先查询已受理请求，再选择继续。" : "")
                + "；未确认不存在的副本可稍后人工复核，隔离与已派发任务不受影响。";
        const admittedParents = parents?.filter(parent => results.some(result => (result.state === "accepted" || result.targetsAbsent === true)
            && result.nodeId === parent.node.id && parent.sourceIsolationTokens.includes(result.token))) || [];
        if (admittedParents.length) {
            const previousParents = operation.parentCleanupOperations || [];
            operation.parentCleanupOperations = [...previousParents, ...admittedParents.filter(parent => !previousParents.some(item => item.token === parent.token)).map(parent => ({ token: parent.token, digest: parent.digest, nodeId: parent.node.id, operationId: parent.operationId,
                    targets: clone(parent.targets), sourceIsolationTokens: clone(parent.sourceIsolationTokens),
                    nativeBackendGroup: parent.nativeBackendGroup, nativeReviewId: parent.nativeReviewId, state: "waiting", ...(parent.recoverySshBinding ? { recoverySshBinding: clone(parent.recoverySshBinding) } : {}) }))];
            const paths = operation.parentCleanupOperations.flatMap(parent => (parent.targets || []).map(target => parent.nodeId + "：" + target.absolutePath));
            if (paths.length) {
                const note = "隔离副本对应空目录仍需查询并由用户继续处理：" + paths.join("、") + "。";
                operation.autoDeleteError = [operation.autoDeleteError, note].filter(Boolean).join("；");
                operation.autoDeleteState = "unknown";
            }
        }
        await this.save(operation);
        return { state: operation.autoDeleteState || state, ...(operation.autoDeleteOperationId ? { operationId: operation.autoDeleteOperationId } : {}),
            ...(operation.autoDeleteError ? { message: operation.autoDeleteError } : {}) };
    }
    /** 隔离目标的永久删除预览：主动核实冻结目的路径，仍走 confirmed_paths 双确认。 */
    async isolatedDeletePreview(id, verifiedOnly = false) {
        await this.ports.validateIsolationReview?.(id);
        if (this.ports.validateNewIsolationReview)
            await this.ports.validateNewIsolationReview(id);
        else
            await this.assertNoPriorUnsettledIsolation(id, "");
        const original = await this.status(id);
        if (original.preview.action !== "isolate")
            cleanupError("NOT_ISOLATED_OPERATION");
        if (this.busy.has(id))
            cleanupError("OPERATION_BUSY");
        const sources = original.preview.rows.filter(row => row.disposition === "isolate");
        if (!sources.length)
            cleanupError("NO_VERIFIED_TARGETS");
        const token = (0, node_crypto_1.randomBytes)(24).toString("hex");
        const preview = { token, digest: "", action: "delete", scope: clone(original.preview.scope), rows: [],
            registeredIsolationOperationId: id, blockers: [], verifiedOnly, expiresAt: Date.now() + 30 * 60 * 1000, confirmations: 0 };
        preview.scope.authorizationMode = "confirmed_paths";
        preview.scope.observationMode = "managed_tmux";
        for (const source of sources) {
            const row = { ...clone(source), id: (0, exports.cleanupDigest)([source.node.id, source.node.root, source.destination, source.type, id]),
                relativePath: source.destination, destination: source.destination, disposition: "delete", archiveBatch: undefined,
                backendToken: undefined, backendDigest: undefined, backendIndex: undefined, rootIdentity: undefined, fingerprint: undefined, contentFingerprint: undefined,
                evidence: [...source.evidence, "隔离批次 " + (source.archiveBatch || "") + "，原路径 " + source.relativePath],
                protectedReason: undefined, error: undefined,
                absolutePath: source.node.kind === "local" ? path.join(source.node.root, source.destination) : path.posix.join(source.node.root, source.destination) };
            try {
                if (this.ports.currentNode) {
                    const current = await this.ports.currentNode(source.node.id);
                    if ((0, exports.cleanupDigest)({ ...current, error: undefined }) !== (0, exports.cleanupDigest)({ ...source.node, error: undefined }))
                        cleanupError("SERVER_IDENTITY_CHANGED");
                }
                const active = await this.ports.sftp("files.cleanup.inspect", { node: source.node,
                    target: { relativePath: source.destination, type: source.type }, allowMissing: true, presenceOnly: true, observeExecutors: true,
                    ...(!source.node.sshBinding && source.recoverySshBinding ? { expectedRecoverySshBinding: source.recoverySshBinding } : {}) });
                if (active?.ok !== true || active.executorsChecked !== true || !Array.isArray(active.executors) || active.executors.length
                    || source.node.kind === "local" && active.executorScope !== "local_managed_cleanup_and_pending")
                    cleanupError("ISOLATED_EXECUTOR_UNVERIFIED", "隔离目标的执行器仍在运行或状态未知，请先重新核实。");
                if (!source.rootIdentity || !active.rootIdentity || (0, exports.cleanupDigest)(source.rootIdentity) !== (0, exports.cleanupDigest)(active.rootIdentity))
                    cleanupError("ISOLATED_ROOT_IDENTITY_CHANGED");
                const backend = await this.ports.sftp("files.cleanup.preview", { node: source.node, action: "delete", observationMode: "managed_tmux",
                    authorizationMode: "confirmed_paths",
                    ...(!source.node.sshBinding && source.recoverySshBinding ? { expectedRecoverySshBinding: source.recoverySshBinding } : {}),
                    targets: [{ relativePath: source.destination, destination: source.destination, type: source.type }] });
                if (Number(backend.safety?.registeredIsolationDeletion) !== 1 || Number(backend.safety?.subtreeSingleWriter) !== 1)
                    cleanupError("SFTP_ISOLATE_DELETE_UPGRADE_REQUIRED", "当前 SimpleSFTP 不支持注册隔离目标的受管永久删除；请更新配套插件后重试，未执行任何删除。");
                (0, FastDeleteContract_1.assertFastDeletePreviewSafety)(backend.safety, 1);
                if (!source.rootIdentity || !backend.rootIdentity || (0, exports.cleanupDigest)(source.rootIdentity) !== (0, exports.cleanupDigest)(backend.rootIdentity))
                    cleanupError("ISOLATED_ROOT_IDENTITY_CHANGED", "隔离操作的物理根身份已变化或无法核实；未准入删除。");
                const responseNode = backend.node;
                if (!responseNode || responseNode.id !== source.node.id || responseNode.kind !== source.node.kind || responseNode.root !== source.node.root
                    || source.node.kind === "remote" && (responseNode.host !== source.node.host
                        || source.node.sshBinding && (0, exports.cleanupDigest)(responseNode.sshBinding) !== (0, exports.cleanupDigest)(source.node.sshBinding)
                        || source.recoverySshBinding && (0, exports.cleanupDigest)(responseNode.sshBinding || backend.recoverySshBinding) !== (0, exports.cleanupDigest)(source.recoverySshBinding))
                    || !backend.token || !backend.digest
                    || !Array.isArray(backend.targets) || backend.targets.length !== 1)
                    cleanupError("PREVIEW_CHANGED", "隔离删除预览的节点或目标未核实。");
                const info = backend.targets[0];
                const expectedPath = source.node.kind === "local" ? path.resolve(source.node.root, source.destination) : path.posix.join(source.node.root, source.destination);
                const actualPath = typeof info?.absolutePath === "string" && source.node.kind === "local" ? path.resolve(info.absolutePath) : info?.absolutePath;
                if (info?.type !== source.type || typeof actualPath !== "string"
                    || (source.node.kind === "local" && process.platform === "win32" ? actualPath.toLowerCase() !== expectedPath.toLowerCase() : actualPath !== expectedPath))
                    cleanupError("PREVIEW_CHANGED", "隔离删除预览的路径或类型已变化。");
                if (info.missing)
                    row.disposition = "absent";
                else
                    Object.assign(row, { node: responseNode, fingerprint: info.fingerprint, size: info.size, backendToken: backend.token, backendDigest: backend.digest,
                        backendIndex: 0, rootIdentity: backend.rootIdentity,
                        ...(backend.recoverySshBinding ? { recoverySshBinding: backend.recoverySshBinding } : {}),
                        nativeReviewRequired: backend.humanReviewRequired === true || backend.branchRelated === true });
            }
            catch (error) {
                const code = error.apiData?.code || error.code || "NODE_PREFLIGHT_FAILED";
                if (verifiedOnly && ["NODE_UNREACHABLE", "OFFLINE_NODE"].includes(code)) {
                    preview.blockers.push({ code, nodeId: source.node.id, detail: source.destination });
                    continue;
                }
                if (code.startsWith("SFTP_"))
                    cleanupError(code, String(error.message || code));
                preview.blockers.push({ code, nodeId: source.node.id, detail: String(error.message || code) });
                row.disposition = "unverified";
                row.error = code;
            }
            preview.rows.push(row);
        }
        if (!preview.rows.some(row => row.disposition === "delete")) {
            const blocker = preview.blockers[0];
            cleanupError(blocker?.code || "NO_VERIFIED_TARGETS", blocker?.detail);
        }
        preview.digest = (0, exports.cleanupDigest)({ action: preview.action, scope: preview.scope, rows: preview.rows, verifiedOnly });
        this.previews.set(token, clone(preview));
        return clone(preview);
    }
}
exports.PlanCleanup = PlanCleanup;
