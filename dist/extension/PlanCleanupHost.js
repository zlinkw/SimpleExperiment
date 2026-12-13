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
exports.PlanCleanupHost = void 0;
exports.acquireCleanupLedgerLease = acquireCleanupLedgerLease;
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const nativeVscode = __importStar(require("vscode"));
const ConfirmationWindow_1 = require("../mcp/ConfirmationWindow");
const vscode = (0, ConfirmationWindow_1.withChatConfirmation)(nativeVscode);
const HostOperationLease_1 = require("../core/HostOperationLease");
const PlanCleanup_1 = require("../features/PlanCleanup");
const PlanCleanupEvidence_1 = require("../features/PlanCleanupEvidence");
const DistributedPlanQueue_1 = require("../features/DistributedPlanQueue");
const PlanOutputReplacement_1 = require("../features/PlanOutputReplacement");
const PlanArtifactSync_1 = require("../features/PlanArtifactSync");
const ProjectStatePaths_1 = require("../features/ProjectStatePaths");
const PlanCleanupPanel_1 = require("./PlanCleanupPanel");
const ProjectRootMap_1 = require("../features/ProjectRootMap");
const ManifestCleanup_1 = require("../features/ManifestCleanup");
// 2026-10-23 行数门禁返修：以下四个模块是逐行原样提取的独立职责（守卫绑定/应答安全/独立审核/逐目标核验），
// 语义与错误码保持原样，本类的公开方法与行为不变。
const PlanCleanupNodeGuards_1 = require("./PlanCleanupNodeGuards");
const PlanCleanupSftpGuard_1 = require("./PlanCleanupSftpGuard");
const PlanCleanupIsolatedReviews_1 = require("./PlanCleanupIsolatedReviews");
const PlanCleanupTargetVerification_1 = require("./PlanCleanupTargetVerification");
const PlanCleanupEmptyParents_1 = require("./PlanCleanupEmptyParents");
const cleanupLedgerManagers = new Map();
async function acquireCleanupLedgerLease(host, root, file) {
    if (!host.hostOperationLease)
        (0, PlanCleanup_1.cleanupError)("CLEANUP_LEDGER_LOCK_UNAVAILABLE");
    const physicalRoot = await fs.realpath(root);
    const parent = await fs.realpath(path.dirname(file));
    const physicalFile = path.join(parent, path.basename(file));
    const keyPath = (value) => process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
    const container = path.join(parent, ".ledger-leases");
    try {
        await fs.mkdir(container, { mode: 0o700 });
    }
    catch (error) {
        if (error?.code !== "EEXIST")
            throw error;
    }
    const info = await fs.lstat(container);
    if (!info.isDirectory() || info.isSymbolicLink() || keyPath(await fs.realpath(container)) !== keyPath(container))
        (0, PlanCleanup_1.cleanupError)("CLEANUP_LEDGER_LOCK_UNAVAILABLE", "清理账本租约目录身份未核实。");
    const leasePath = path.join(container, process.platform === "win32" ? path.basename(physicalFile).toLowerCase() : path.basename(physicalFile));
    const key = keyPath(leasePath);
    let manager = cleanupLedgerManagers.get(key);
    if (!manager) {
        manager = new HostOperationLease_1.HostOperationLeaseManager({ leasePath, windowId: host.hostOperationLease.windowId });
        cleanupLedgerManagers.set(key, manager);
    }
    try {
        return await manager.acquire({ pluginId: "simple-local.simple-experiment", workspaceUri: "file://" + physicalRoot,
            hostProjectPath: physicalRoot, actionType: "plan-cleanup-ledger-write", strictLedger: true,
            resources: [{ server: "cleanup-ledger", project: physicalRoot, target: physicalFile, targetType: "file" }] });
    }
    catch (error) {
        if (error?.code === "RESOURCE_CONFLICT")
            (0, PlanCleanup_1.cleanupError)("CLEANUP_LEDGER_BUSY", "该清理记录正在更新，请重新查询。");
        throw error;
    }
}
async function json(file, fallback) {
    const text = await fs.readFile(file, "utf8").catch((error) => { if (error.code === "ENOENT")
        return ""; throw error; });
    return text ? JSON.parse(text) : fallback;
}
/** r17-A: read the project-location snapshot after a one-time race-safe migration copy; a
 * corrupt LEGACY file keeps its original corrupt-state error instead of an empty fallback. */
async function jsonWithMigration(projectRoot, legacyFile, targetFile, fallback) {
    const migration = await (0, ProjectStatePaths_1.ensureProjectSnapshotMigrated)(projectRoot, legacyFile, targetFile);
    if (migration === "invalid-legacy")
        return json(legacyFile, fallback);
    return json(targetFile, fallback);
}
/** Host adapter deliberately reads original ledgers, without refreshing/migrating project files. */
class PlanCleanupHost {
    host;
    root;
    branch;
    service;
    get usesBranchHumanReview() { return true; }
    runningOperations = new Set();
    activePaths = new Map();
    retainUnfinishedPaths(id, operation) {
        const active = this.activePaths.get(id);
        if (!active || !operation.preview?.rows || !operation.targets)
            return;
        const unfinished = new Set(operation.preview.rows
            .filter(row => ["delete", "move", "isolate", "restore"].includes(row.disposition) && operation.targets[row.id]?.state !== "completed" && operation.targets[row.id]?.executorStopped !== true)
            .flatMap(row => [row.relativePath, row.destination].filter(Boolean).map(path => JSON.stringify([row.node.id, path]))));
        this.activePaths.set(id, active.filter(target => unfinished.has(JSON.stringify([target.node.id, target.path]))));
    }
    async status(id) {
        const operation = await this.service.status(id);
        if (!this.runningOperations.has(id) && (operation.state === "completed" || !operation.executionRequestedAt
            && !Object.values(operation.targets).some(target => target.state === "executing")))
            this.activePaths.delete(id);
        else if (!this.runningOperations.has(id))
            this.retainUnfinishedPaths(id, operation);
        return operation;
    }
    conflictingPath(paths, nodeId, exceptOperationId) {
        const node = nodeId ? this.currentNode(nodeId) : undefined;
        const identity = (item) => JSON.stringify([item.kind, String(item.host || "").toLowerCase(), item.kind === "local" ? 0 : Number(item.port || 22)]);
        const normal = (value, local) => {
            const result = value.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "") || ".";
            return local && process.platform === "win32" ? result.toLowerCase() : result;
        };
        for (const [operationId, targets] of this.activePaths)
            for (const target of targets) {
                if (operationId === exceptOperationId)
                    continue;
                if (node && identity(node) !== identity(target.node))
                    continue;
                const local = target.node.kind === "local";
                const absolute = (item, value) => normal((local ? path.resolve(item.root, value) : path.posix.resolve(item.root, value)), local);
                const existing = node ? absolute(target.node, target.path) : normal(target.path, local);
                for (const candidate of paths.filter(Boolean).map(value => node ? absolute(node, value) : normal(value, local)))
                    if (candidate === "." || existing === "." || candidate === existing || candidate.startsWith(existing + "/") || existing.startsWith(candidate + "/"))
                        return target.node.id + ":" + target.path;
            }
        return undefined;
    }
    start(id) {
        if (this.runningOperations.has(id))
            (0, PlanCleanup_1.cleanupError)("OPERATION_BUSY");
        return this.execute(id);
    }
    async startBackground(id) {
        await this.ensureOperationRecordsMigrated();
        this.assertWorkspace();
        const operation = await this.service.confirmedOperation(id);
        this.assertWorkspace();
        if (operation.state === "completed")
            return operation;
        if (this.runningOperations.has(id))
            (0, PlanCleanup_1.cleanupError)("OPERATION_BUSY");
        const paths = operation.preview.rows.filter(row => ["delete", "move", "isolate", "restore"].includes(row.disposition))
            .flatMap(row => [row.relativePath, row.destination].filter(Boolean).map(path => ({ node: row.node, path })));
        for (const target of paths) {
            const conflict = this.conflictingPath([target.path], target.node.id, id);
            if (conflict)
                (0, PlanCleanup_1.cleanupError)("CLEANUP_TARGET_BUSY", "路径正在处理：" + conflict);
        }
        this.activePaths.set(id, paths);
        let work;
        try {
            work = this.start(id);
        }
        catch (error) {
            this.activePaths.delete(id);
            throw error;
        }
        void work.catch((error) => {
            this.host.recordActionError({ command: "planCleanup", message: id + "：" + String(error.message || error) });
            this.host.postState();
        });
        return { id, state: "accepted", message: "请求已受理，实际结果请查询清理状态。" };
    }
    constructor(host, root, branch) {
        this.host = host;
        this.root = root;
        this.branch = branch;
        // r17-A: operation records live in the CONSUMED project (per projectRoot); legacy globalStorage
        // location is used only by read-with-migration helpers, never written again.
        this.service = new PlanCleanup_1.PlanCleanup({ storageRoot: path.join((0, ProjectStatePaths_1.projectStateDir)(root, "simple-experiment"), "plan-cleanup", (0, PlanCleanup_1.cleanupDigest)(root)),
            ledgerLease: file => acquireCleanupLedgerLease(host, root, file),
            collect: (file, options) => this.collect(file, Boolean(options?.removedMetadata), options?.archivedFiles, options?.removedMetadata, options?.onProgress, options?.job, options?.nativeDeclarations, options?.authorizationMode, options?.assertCurrent),
            sftp: async (method, params, assertCurrent) => (0, PlanCleanupSftpGuard_1.guardCleanupSftpCall)(host, root, method, params, assertCurrent, branch),
            reportExecutionFailure: (operationId, nodeId, backendOperationId, failure) => {
                try {
                    const channel = host.ensureOperationLogChannel();
                    const { executorOutput, ...detail } = failure && typeof failure === "object" ? failure : { value: failure };
                    channel.appendLine(`[${new Date().toISOString()}] 清理 ${operationId} · ${nodeId} · 后端 ${backendOperationId}：${JSON.stringify(detail)}`);
                    if (typeof executorOutput === "string")
                        channel.append(executorOutput);
                }
                catch (error) {
                    void vscode.window.showErrorMessage(`清理执行器失败记录写入操作日志失败：${String(error?.message || error)}；请查看开发者控制台。`);
                    throw error;
                }
            },
            forceBranchHumanReview: true,
            branchHumanReview: async (requests, assertCurrent, onGroups) => {
                this.assertWorkspace();
                if (branch && typeof branch.cleanupRecheck !== "function")
                    (0, PlanCleanup_1.cleanupError)("BRANCH_CONFIRMATION_SCOPE_REQUIRED", "分支清理缺少本轮授权范围，请重新审核。");
                if (branch)
                    await branch.cleanupRecheck();
                branch?.assertCurrent();
                assertCurrent?.();
                const controller = new AbortController();
                const checkReview = () => { controller.signal.throwIfAborted(); this.assertWorkspace(); branch?.assertCurrent(); assertCurrent?.(); };
                const subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => {
                    try {
                        checkReview();
                    }
                    catch {
                        controller.abort(new Error("WORKSPACE_CHANGED"));
                    }
                });
                let identity;
                let awaiting = true;
                const remember = (value) => {
                    if (!/^[a-f0-9]{32}$/.test(String(value?.reviewId || "")) || !Array.isArray(value?.backendGroups))
                        return;
                    const token = value.backendGroups.find((group) => Array.isArray(group) && group.some((item) => requests.some(request => request.token === item)))
                        ?.find((item) => requests.some(request => request.token === item));
                    const request = requests.find(item => item.token === token);
                    if (request)
                        identity = { ...request, reviewId: value.reviewId };
                };
                try {
                    const callerSignal = assertCurrent?.signal;
                    const signal = callerSignal ? AbortSignal.any([controller.signal, callerSignal]) : controller.signal;
                    const result = await host.simpleSftpApiCall("files.branchCleanup.review", { signal, requests: requests.map(item => ({ ...item, consumerRoot: root })) }, 0, undefined, undefined, checkReview, branch, undefined, true, remember);
                    awaiting = false;
                    remember(result);
                    if (branch)
                        await branch.cleanupRecheck();
                    checkReview();
                    const rejected = result?.rejected;
                    if (result?.ok !== true || !Array.isArray(rejected) || rejected.some((item) => !item || typeof item.reason !== "string"
                        || !requests.some(request => request.token === item.token)) || new Set(rejected.map((item) => item.token)).size !== rejected.length
                        || result.reviewed !== requests.length - rejected.length)
                        (0, PlanCleanup_1.cleanupError)("CONFIRM_REQUIRED", "分支路径审核未完成。");
                    if (onGroups) {
                        const groups = result.backendGroups;
                        const approved = requests.filter(request => !rejected.some((item) => item.token === request.token)).map(request => request.token);
                        if (!Array.isArray(groups) || groups.some((group) => !Array.isArray(group) || !group.length
                            || group.some((token) => typeof token !== "string" || !approved.includes(token)))
                            || groups.flat().length !== approved.length || new Set(groups.flat()).size !== approved.length)
                            (0, PlanCleanup_1.cleanupError)("CONFIRM_REQUIRED", "分支路径审核的节点分组无效。");
                        if (typeof result.reviewId !== "string" || !/^[a-f0-9]{32}$/.test(result.reviewId))
                            (0, PlanCleanup_1.cleanupError)("CONFIRM_REQUIRED", "原生审核身份未核实，撤销未确认。");
                        onGroups(groups, result.reviewId);
                    }
                    return rejected;
                }
                catch (error) {
                    let detail = String(error?.message || error);
                    if (identity)
                        try {
                            const result = await host.simpleSftpApiCall("files.cleanup.cancelReview", { ...identity, consumerRoot: root }, 0);
                            if (result?.ok !== true || result.token !== identity.token || result.reviewId !== identity.reviewId
                                || !["invalidated", "already_invalidated"].includes(result.state))
                                throw new Error("撤销结果未核实");
                        }
                        catch (cancelError) {
                            detail += "；原生审核撤销未确认：" + String(cancelError?.message || cancelError);
                        }
                    else if (awaiting && error?.sftpNotStarted !== true)
                        detail += "；原生审核回执未知，撤销未确认。";
                    throw Object.assign(new Error(detail), { code: error?.code, apiCode: error?.apiCode, apiData: error?.apiData, sftpNotStarted: error?.sftpNotStarted });
                }
                finally {
                    subscription.dispose();
                }
            },
            cancelNativeReview: async (request) => host.simpleSftpApiCall("files.cleanup.cancelReview", { ...request, consumerRoot: root }, 0),
            restoreGate: (preview, operation) => this.restoreGate(preview, operation),
            currentNode: async (id) => this.currentNode(id),
            validateScope: async (scope) => {
                this.assertWorkspace();
                if (scope.candidates.some(row => row.category === "PLAN 文件" && !row.scopeProtectedReason))
                    (0, PlanCleanup_1.cleanupError)("PLAN_CLEANUP_SCOPE_CHANGED", "旧审核包含 PLAN 文件，请重新审核；本次不会处理 PLAN 或共享配置。");
                for (const row of scope.candidates.filter(row => !row.scopeProtectedReason && row.nodeId !== "pluginState")) {
                    const node = scope.nodes.find(node => node.id === row.nodeId);
                    const guard = this.machineStateForNode(node);
                    if (guard.unknown || (0, ProjectRootMap_1.isUnderMachineStatePrefixes)(row.relativePath, guard.prefixes, true))
                        (0, PlanCleanup_1.cleanupError)("MACHINE_STATE_PATH_PROTECTED", row.relativePath);
                }
                // Confirmed paths bind the physical targets, not their PLAN ownership or references.
                if (scope.authorizationMode === "confirmed_paths")
                    return;
                const configs = scope.candidates.filter(row => !row.scopeProtectedReason && ["专用配置", "远端配置同步副本"].includes(row.category));
                if (!configs.length)
                    return;
                const fresh = await (0, PlanCleanupEvidence_1.collectPlanCleanupEvidence)({ root: this.root, planFile: scope.planFile, queue: (0, DistributedPlanQueue_1.emptyDistributedQueue)(),
                    ledger: (0, PlanArtifactSync_1.emptyPlanSyncLedger)(), nodes: scope.nodes, snapshots: [], activityMode: "managed_tmux" });
                for (const config of configs) {
                    const proof = fresh.candidates.find(row => row.nodeId === "local" && row.relativePath === config.relativePath && row.category === "专用配置");
                    if (!proof || proof.protectedReason || proof.dependencies.length || proof.owners.some(owner => owner !== fresh.planKey)
                        || proof.expectedSha256 !== config.expectedSha256)
                        (0, PlanCleanup_1.cleanupError)("CONFIG_SCOPE_CHANGED", config.relativePath + "：配置已变化或已被其他 PLAN 引用，请重新审核");
                }
            },
            // The service can be entered directly (e.g. isolatedDeletePreview) without ever passing
            // an executing host entry, so this read-only validation must still surface legacy
            // operation records: migrate-then-read, byte-exact, legacy files never modified.
            validateIsolationReview: async (id) => { await this.ensureOperationRecordsMigrated(); await this.assertIsolatedReview(id); },
            validateNewIsolationReview: async (id) => {
                const pending = await this.host.isolatedDeleteState(this.root, "get", { originalId: id });
                if (pending && !pending.settled)
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED", "原删除请求 " + pending.reviewId + " 尚未确认结束，请先重新核实。");
                if (!pending)
                    await this.service.assertNoPriorUnsettledIsolation(id, "");
            },
            pendingIsolationDelete: async (originalId, reviewId) => {
                const pending = await this.host.isolatedDeleteState(this.root, "get", { originalId });
                return !pending || !pending.settled || pending.reviewId !== reviewId;
            },
            updateIndexes: (operation, restore, assertCurrent) => this.updateIndexes(operation, restore, assertCurrent),
            freezeDeclarationJobs: (operation, assertCurrent) => this.freezeDeclarationJobs(operation, assertCurrent) });
    }
    assertWorkspace() {
        if (this.branch) {
            this.branch.assertCurrent();
            return;
        }
        const current = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (current !== this.root)
            (0, PlanCleanup_1.cleanupError)("WORKSPACE_CHANGED");
    }
    currentNode(id) {
        this.assertWorkspace();
        if (id === "local")
            return { id, kind: "local", root: this.root };
        const worker = ((this.branch?.setup || this.host.setupConfig).workerTunnels || []).find((row) => row.id === id);
        const target = worker && worker.enabled !== false && (this.branch
            ? this.host.branchCodeSyncTargets(this.branch).find((row) => row.id === id)
            : this.host.workerCodeSyncTarget(worker));
        if (!target)
            (0, PlanCleanup_1.cleanupError)("SERVER_IDENTITY_UNVERIFIED");
        return { id, kind: "remote", host: target.host, user: target.user, port: target.port, root: target.remotePath,
            ...(target.sshBinding ? { sshBinding: target.sshBinding } : {}) };
    }
    /** Retired compatibility hook. File review is explicitly requested, never triggered by a connection. */
    observeConnections(_endpoints) {
        return Promise.resolve();
    }
    /**
     * 返修（2026-10-21）P0：单 job「删除并重新排队」的逐目标不存在核验。
     * 缺失的声明目录不会进候选（ManifestCleanup 只报告存在的产物）——「候选缺失」不等于「已删除」。
     * 本方法是唯一被允许的 absence 证据来源：对原预览冻结的物理节点集合 × 完整声明路径逐一
     * files.cleanup.inspect（只读），节点身份必须先与当前配置一致（endpoint/安全根漂移即 error）；
     * 后端必须回 target.missing===true 才算 absent；任何异常/含糊应答都是 error，绝不推断不存在。
     * 它不产生删除候选、不改变审核范围，也不替代预览。
     */
    async verifyDeclaredTargets(params) {
        return (0, PlanCleanupTargetVerification_1.verifyDeclaredTargetsOnNodes)({ host: this.host, branch: this.branch, assertWorkspace: () => this.assertWorkspace(), currentNode: id => this.currentNode(id) }, params);
    }
    async inspectPendingOutputTargets(job, assertCurrent, signal) {
        assertCurrent?.();
        const nodes = this.managedNodes();
        const declared = [{ relativePath: (0, PlanCleanup_1.cleanupRelative)(job.outputDir), type: "directory" },
            ...(job.collectionResultCsv ? [{ relativePath: (0, PlanCleanup_1.cleanupRelative)(job.collectionResultCsv), type: "file" }] : [])];
        // An absent output directory already covers its descendants. Other declared outputs may be files or directories.
        const untypedOutputs = new Set();
        for (const value of job.outputs || []) {
            const relativePath = (0, PlanCleanup_1.cleanupRelative)(value);
            if (job.outputDir.startsWith(relativePath + "/"))
                return { state: "unknown", detail: "声明输出包含任务输出目录，未恢复排队。" };
            if (!relativePath.startsWith(job.outputDir + "/") && relativePath !== job.outputDir && relativePath !== job.collectionResultCsv)
                untypedOutputs.add(relativePath);
        }
        for (const relativePath of untypedOutputs)
            declared.push({ relativePath, type: "file" });
        if (!nodes.some(node => node.kind === "remote"))
            return { state: "unknown", detail: "没有可核实的已启用 Worker。" };
        const overlap = (value) => typeof value === "string" && declared.some(row => value === row.relativePath || value.startsWith(row.relativePath + "/") || row.relativePath.startsWith(value + "/"));
        const observations = await Promise.all(nodes.filter(node => node.kind === "remote").map(async (node) => {
            assertCurrent?.();
            if (node.error || typeof this.host.readWorkerTaskSnapshot !== "function")
                throw Error(node.error || "缺少本轮原生窗口观察入口。");
            const observation = await (this.branch ? this.host.branchSubmissionSnapshot(this.branch, node.id, [], this.branch.signal)
                : this.host.readWorkerTaskSnapshot(node.id, { fresh: true, inventoryOnly: true, declarations: [], signal, assertCurrent }));
            assertCurrent?.();
            return observation;
        }));
        if (observations.some(snapshot => !snapshot || snapshot.error || snapshot.pending || snapshot.capabilities?.taskLifecycle !== 2 || snapshot.queryComplete !== true || snapshot.controlIncomplete || snapshot.queryErrors?.length))
            return { state: "unknown", detail: "Worker 原生窗口或清理执行状态未核实，将自动重查。" };
        if (observations.some(snapshot => (snapshot.cleanupExecutors || []).some((row) => overlap(row.relativePath) || overlap(row.destination))
            || (snapshot.tasks || []).some((task) => [task.outputDir, task.collectionResultCsv, ...(task.outputs || [])].some(overlap)
                && task.observation?.tmux?.dead !== true && task.dead !== true
                && (task.observation?.tmux?.dead === false || task.dead === false || !["completed", "failed", "cancelled"].includes(String(task.status))))))
            return { state: "unknown", detail: "当前精确输出路径仍有关联运行窗口或清理执行器；等待其退出后自动核实。" };
        const result = await (0, PlanCleanupTargetVerification_1.verifyDeclaredTargetsOnNodes)({ host: this.host, branch: this.branch, untypedOutputs, assertWorkspace: () => { this.assertWorkspace(); assertCurrent?.(); }, currentNode: id => this.currentNode(id) }, { declared, nodes });
        assertCurrent?.();
        if (result.blockers.length || result.verdicts.length !== declared.length * nodes.length || result.verdicts.some(row => row.state === "error"))
            return { state: "unknown", detail: [...result.blockers.map(row => row.detail), ...result.verdicts.filter(row => row.state === "error").map(row => row.error)].filter(Boolean).join("；") || "精确路径观察不完整。" };
        return { state: result.verdicts.every(row => row.state === "absent") ? "absent" : "present" };
    }
    async replacementGroups(queue, file, declarations, projectId, stablePlanId) {
        this.assertWorkspace();
        if (this.branch || this.host.taskLifecycleProtocol === 2)
            return declarations.map(row => [{
                    workflowId: "manifest-" + (0, PlanCleanup_1.cleanupDigest)([file, row.output_dir]), index: Number(row.index),
                    commandId: "manifest-" + (0, PlanCleanup_1.cleanupDigest)([file, row.output_dir, row.result_csv]), purpose: "replace_outputs",
                    manifest: { declarations: [row], replacement: true }
                }]);
        const workers = [...new Set((queue.clearedJobs || []).filter(entry => entry.projectId === projectId && entry.resultPathPolicy === "declared"
                && declarations.some(job => job.output_dir === entry.outputDir && job.case === entry.case && Number(job.seed) === entry.seed))
                .map(entry => entry.workerId))];
        const snapshots = await Promise.all(workers.map(async (workerId) => {
            const retiredCommandIds = (queue.clearedJobs || []).filter(entry => entry.workerId === workerId && entry.planFile === file).map(entry => entry.commandId);
            try {
                return { ...await this.host.client.getWorkerTasks(workerId, { signal: AbortSignal.timeout(5000), retiredCommandIds }), workerId, fetchedAt: new Date().toISOString() };
            }
            catch {
                return { workerId, error: "历史 job 当前任务证据不可达" };
            }
        }));
        this.assertWorkspace();
        return (0, PlanOutputReplacement_1.replacementJobGroups)((0, PlanOutputReplacement_1.replacementEvidenceQueue)(queue, snapshots, projectId), file, declarations, projectId, stablePlanId);
    }
    async collect(file, allowMissing = false, archivedFiles, removedMetadata, onProgress, job, nativeDeclarations, authorizationMode, assertCurrent) {
        assertCurrent?.();
        if (this.branch || this.host.taskLifecycleProtocol === 2 || authorizationMode === "confirmed_paths")
            return this.collectManaged(file, allowMissing, archivedFiles, removedMetadata, onProgress, job, nativeDeclarations, authorizationMode, assertCurrent);
        this.assertWorkspace();
        const storage = this.host.context.globalStorageUri.fsPath;
        const queue = await jsonWithMigration(this.root, (0, DistributedPlanQueue_1.legacyDistributedQueuePath)(storage, this.root), (0, DistributedPlanQueue_1.distributedQueuePath)(storage, this.root), (0, DistributedPlanQueue_1.emptyDistributedQueue)());
        const ledger = await jsonWithMigration(this.root, (0, PlanArtifactSync_1.legacyPlanSyncLedgerStoragePath)(storage, this.root), (0, PlanArtifactSync_1.planSyncLedgerStoragePath)(storage, this.root), (0, PlanArtifactSync_1.emptyPlanSyncLedger)());
        const registry = await json(path.join(this.root, "simple_cluster/results/project_table_registry.json"), undefined);
        assertCurrent?.();
        const targets = (0, PlanCleanupNodeGuards_1.collectNodeTargets)(this.host);
        const nodes = (0, PlanCleanupNodeGuards_1.nodesForTargets)(this.root, targets);
        const remoteNodes = nodes.filter(node => node.kind === "remote");
        let checkedNodes = 0;
        onProgress?.({ phase: "tasks", message: "并行读取各节点当前任务与传输状态…", completed: 0, total: remoteNodes.length });
        const client = this.host.client;
        const snapshots = await Promise.all(remoteNodes.map(async (node) => {
            if (node.error) {
                onProgress?.({ phase: "tasks", message: node.id + "：身份未核实，保留", completed: ++checkedNodes, total: remoteNodes.length });
                return { workerId: node.id, error: node.error };
            }
            try {
                assertCurrent?.();
                return { ...await client.getWorkerTasks(node.id, { signal: AbortSignal.timeout(5000), retiredCommandIds: job ? [job.commandId] : [] }), workerId: node.id, fetchedAt: new Date().toISOString() };
            }
            catch {
                return { workerId: node.id, error: "节点当前任务证据不可达" };
            }
            finally {
                onProgress?.({ phase: "tasks", message: node.id + "：任务状态检查已返回", completed: ++checkedNodes, total: remoteNodes.length });
            }
        }));
        assertCurrent?.();
        this.assertWorkspace();
        // Panel/journal rows are history, not evidence that code is still executing.
        // Use current Agent action registries and live cross-window resource leases.
        // Excluding our async call's lease lineage prevents runPlan's replacement
        // review from blocking itself; sibling/concurrent calls remain visible.
        const operations = snapshots.flatMap(snapshot => snapshot.error ? [] : (snapshot.activeOperations || [])
            .map((operation) => ({ ...operation, nodeId: snapshot.workerId })));
        const leases = await this.host.hostOperationLease?.inspect({ excludeCurrent: true });
        for (const lease of leases?.records || []) {
            for (const node of nodes) {
                const server = node.kind === "local" ? "local" : String(node.host).toLowerCase() + ":" + node.port;
                const spelling = (value) => node.kind === "local" ? value.replace(/\\/g, "/").toLowerCase() : value;
                const paths = (lease.resources || []).filter((resource) => String(resource.server).toLowerCase() === server
                    && spelling(resource.project) === spelling(node.root)).map((resource) => ({ targetPath: resource.target || resource.project }));
                if (paths.length)
                    operations.push({ nodeId: node.id, operationId: lease.leaseId, commandId: lease.leaseId, status: "running", targets: paths });
            }
        }
        onProgress?.({ phase: "references", message: "核对 PLAN/attempt 所有权、共享引用与受保护资产…" });
        const evidenceQueue = job?.purpose === "replace_outputs" ? (0, PlanOutputReplacement_1.replacementEvidenceQueue)(queue, snapshots, (0, DistributedPlanQueue_1.canonicalProjectId)(this.root)) : queue;
        const scope = await (0, PlanCleanupEvidence_1.collectPlanCleanupEvidence)({ root: this.root, planFile: file, queue: evidenceQueue, ledger, registry,
            resultDir: this.host.resultCsvDirectory || "experiments/results", nodes, snapshots: snapshots.map(PlanOutputReplacement_1.cleanupTaskEvidence), operations, allowMissing, archivedFiles, removedMetadata, job });
        (0, PlanCleanupNodeGuards_1.bindMachineStateByNode)(this.host, nodes, targets, scope);
        if (job?.purpose === "replace_outputs") {
            const owner = evidenceQueue.plans.find((plan) => plan.id === job.workflowId)?.jobs.find((row) => row.commandId === job.commandId);
            const snapshot = snapshots.find(row => row.workerId === owner?.workerId);
            if (!snapshot?.error && snapshot?.capabilities?.controlStateRetirement !== 1)
                scope.blockers.push({ code: "STATE_RETIREMENT_CAPABILITY_REQUIRED", nodeId: owner?.workerId,
                    detail: "原 Worker 尚不支持旧状态回收；更新 Agent 后再预览。未删除产物，不影响单独停止任务。" });
        }
        if (!job) {
            const stateRoot = (0, ProjectStatePaths_1.projectStateDir)(this.root, "simple-experiment");
            scope.nodes.push({ id: "pluginState", kind: "local", root: stateRoot });
            for (const indexFile of [(0, DistributedPlanQueue_1.distributedQueuePath)(storage, this.root), (0, PlanArtifactSync_1.planSyncLedgerStoragePath)(storage, this.root)]) {
                scope.candidates.push({ nodeId: "pluginState", relativePath: path.relative(stateRoot, indexFile).replace(/\\/g, "/"), type: "file",
                    category: "插件缓存/任务索引", owners: [scope.planKey], evidence: ["当前项目的持久化登记与清理生命周期标记"],
                    dependencies: ["同项目其他 PLAN 与历史恢复证据"], protectedReason: "共享索引保留，完成后仅追加生命周期标记" });
            }
        }
        for (const document of vscode.workspace.textDocuments.filter(document => document.isDirty && document.uri.scheme === "file")) {
            const relative = path.relative(this.root, document.uri.fsPath).replace(/\\/g, "/");
            if (scope.candidates.some(row => row.nodeId === "local" && (row.relativePath === relative || relative.startsWith(row.relativePath + "/"))))
                scope.blockers.push({ code: "DIRTY_EDITOR_TARGET", detail: document.uri.fsPath });
        }
        scope.revision = (0, PlanCleanup_1.cleanupDigest)([scope.revision, scope.nodes, scope.candidates.filter(row => row.nodeId === "pluginState")]);
        return scope;
    }
    managedNodes() { return (0, PlanCleanupNodeGuards_1.managedNodes)(this.host, this.root, id => this.currentNode(id), this.branch); }
    async collectManaged(file, allowMissing, archivedFiles, removedMetadata, onProgress, job, nativeDeclarations, authorizationMode, assertCurrent) {
        assertCurrent?.();
        this.assertWorkspace();
        await this.ensureOperationRecordsMigrated();
        const storage = this.host.context.globalStorageUri.fsPath;
        const queue = await jsonWithMigration(this.root, (0, DistributedPlanQueue_1.legacyDistributedQueuePath)(storage, this.root), (0, DistributedPlanQueue_1.distributedQueuePath)(storage, this.root), (0, DistributedPlanQueue_1.emptyDistributedQueue)());
        const ledger = await jsonWithMigration(this.root, (0, PlanArtifactSync_1.legacyPlanSyncLedgerStoragePath)(storage, this.root), (0, PlanArtifactSync_1.planSyncLedgerStoragePath)(storage, this.root), (0, PlanArtifactSync_1.emptyPlanSyncLedger)());
        const registry = await json(path.join(this.root, "simple_cluster/results/project_table_registry.json"), undefined);
        assertCurrent?.();
        const nodes = this.managedNodes();
        let declarations = nativeDeclarations || job?.manifest?.declarations;
        if (job && !declarations) {
            const plan = queue.plans.find((row) => row.id === job.workflowId);
            const entry = plan?.jobs.find((row) => row.index === job.index && row.commandId === job.commandId);
            const retired = queue.clearedJobs?.find((row) => row.workflowId === job.workflowId && row.commandId === job.commandId && row.experimentIndex === job.index);
            const source = entry || retired;
            if (!source)
                (0, PlanCleanup_1.cleanupError)("JOB_DECLARATIONS_UNVERIFIED");
            declarations = [{ index: job.index, case: source.case, seed: source.seed, output_dir: source.outputDir, result_csv: source.collectionResultCsv, outputs: source.outputs }];
        }
        onProgress?.({ phase: "manifests", message: "读取声明目录内的产物清单…" });
        const discovered = await (0, ManifestCleanup_1.discoverManifestCandidates)(this.host, this.root, file, nodes, queue, declarations, authorizationMode === "confirmed_paths", onProgress, assertCurrent, this.branch);
        assertCurrent?.();
        this.assertWorkspace();
        // Retain the original config/reference graph, without importing cached task activity.
        const scope = await (0, PlanCleanupEvidence_1.collectPlanCleanupEvidence)({ root: this.root, planFile: file, queue: (0, DistributedPlanQueue_1.emptyDistributedQueue)(), ledger,
            registry, resultDir: this.branch ? this.branch.resultCsvDirectory : this.host.resultCsvDirectory || "experiments/results", nodes: nodes.map(node => ({ ...node })), snapshots: [], operations: [],
            allowMissing: allowMissing || authorizationMode === "confirmed_paths", archivedFiles, removedMetadata, activityMode: "managed_tmux" });
        const configuration = scope.candidates.filter(row => ["PLAN 文件", "专用配置"].includes(row.category))
            .map(row => [row.relativePath, row.expectedSha256, row.dependencies, row.protectedReason]);
        const currentNodes = new Set(nodes.map(node => node.id));
        scope.notices ||= [];
        scope.notices.push(...scope.blockers.filter(row => row.nodeId && !currentNodes.has(row.nodeId)));
        scope.blockers = scope.blockers.filter(row => !row.nodeId || currentNodes.has(row.nodeId));
        scope.nodes = [...nodes];
        scope.candidates = scope.candidates.filter(row => currentNodes.has(row.nodeId));
        if (job)
            scope.candidates = [];
        else
            scope.candidates = scope.candidates.filter(row => ["PLAN 文件", "专用配置", "远端配置同步副本"].includes(row.category));
        for (const candidate of scope.candidates) {
            if (candidate.category === "PLAN 文件")
                candidate.scopeProtectedReason = "保留 PLAN；仅清理独占配置与关联产物";
            else if (authorizationMode !== "confirmed_paths" && (candidate.protectedReason || candidate.dependencies.length || candidate.owners.some(owner => owner !== scope.planKey)))
                candidate.scopeProtectedReason = candidate.protectedReason || "共享配置，保留";
        }
        const preserved = new Map(scope.candidates.map(row => [row.nodeId + ":" + row.relativePath, row]));
        for (const candidate of discovered.candidates) {
            const key = candidate.nodeId + ":" + candidate.relativePath, existing = preserved.get(key);
            if (existing) {
                existing.evidence.push(...candidate.evidence);
                continue;
            }
            candidate.owners = candidate.owners.length ? [scope.planKey] : [];
            for (const [reference, owners] of Object.entries(scope.references || {}))
                if (owners.some(owner => owner !== scope.planKey) && (reference === candidate.relativePath || reference.startsWith(candidate.relativePath + "/")))
                    candidate.dependencies.push("其他 PLAN 引用：" + reference);
            scope.candidates.push(candidate);
            preserved.set(key, candidate);
        }
        scope.blockers.push(...discovered.blockers);
        scope.notices.push(...discovered.notices);
        scope.associationBlockers = [...scope.blockers];
        if (authorizationMode === "confirmed_paths") {
            scope.authorizationMode = authorizationMode;
            const pathErrors = new Set(["UNSAFE_DECLARED_PATH", "NODE_UNREACHABLE", "OFFLINE_NODE"]);
            scope.notices.push(...scope.blockers.filter(row => !pathErrors.has(row.code)));
            scope.blockers = scope.blockers.filter(row => pathErrors.has(row.code));
        }
        scope.machineStateByNode = Object.fromEntries(nodes.map(node => [String(node.id), this.machineStateForNode(node)]));
        scope.runIds = queue.plans.filter((plan) => plan.planFile === file).map((plan) => plan.id);
        scope.observationMode = "managed_tmux";
        scope.nativeDeclarations = discovered.declarations;
        if (job)
            scope.job = { ...job, manifest: { declarations: discovered.declarations, replacement: true } };
        for (const document of vscode.workspace.textDocuments.filter(document => document.isDirty && document.uri.scheme === "file")) {
            const relative = path.relative(this.root, document.uri.fsPath).replace(/\\/g, "/");
            if (scope.candidates.some(row => !row.scopeProtectedReason && row.nodeId === "local" && (row.relativePath === relative || relative.startsWith(row.relativePath + "/")))) {
                const blocker = { code: "DIRTY_EDITOR_TARGET", detail: document.uri.fsPath };
                scope.blockers.push(blocker);
                scope.associationBlockers.push(blocker);
            }
        }
        scope.revision = (0, PlanCleanup_1.cleanupDigest)([file, scope.planHash, configuration, discovered.declarations,
            nodes.map(({ error, ...node }) => node)]);
        return scope;
    }
    machineStateForNode(node) { return (0, PlanCleanupNodeGuards_1.machineStateForNode)(this.host, node, this.branch); }
    async restoreGate(preview, operation) {
        const archivedFiles = Object.fromEntries(preview.rows.filter(row => row.node.kind === "local" && ["PLAN 文件", "专用配置"].includes(row.category)
            && operation?.targets[row.id]?.state !== "completed")
            .map(row => [row.destination, row.relativePath]));
        const fresh = await this.collect(preview.scope.planFile, true, archivedFiles, undefined, undefined, preview.scope.job, preview.scope.nativeDeclarations);
        if (fresh.blockers.length)
            (0, PlanCleanup_1.cleanupError)("RESTORE_PREFLIGHT_BLOCKED", JSON.stringify(fresh.blockers));
        for (const row of preview.rows) {
            const node = fresh.nodes.find(node => node.id === row.node.id);
            if (!node || (0, PlanCleanup_1.cleanupDigest)({ ...node, error: undefined }) !== (0, PlanCleanup_1.cleanupDigest)({ ...row.node, error: undefined }))
                (0, PlanCleanup_1.cleanupError)("SERVER_IDENTITY_CHANGED");
            const original = row.destination;
            const guard = this.machineStateForNode(node);
            if (guard.unknown || (0, ProjectRootMap_1.isUnderMachineStatePrefixes)(original, guard.prefixes, true))
                (0, PlanCleanup_1.cleanupError)("MACHINE_STATE_PATH_PROTECTED", original);
            if ((fresh.references?.[original] || []).some(owner => owner !== preview.scope.planKey))
                (0, PlanCleanup_1.cleanupError)("SHARED_DEPENDENCY");
            if (fresh.candidates.some(candidate => candidate.relativePath === original && candidate.nodeId === node.id && candidate.dependencies.length))
                (0, PlanCleanup_1.cleanupError)("SHARED_DEPENDENCY");
        }
    }
    /** One-time, per-host byte-exact copy of whitelisted legacy operation records into the
     * project location; legacy files are never modified or deleted. Failures re-throw and may
     * be retried by the next entry. */
    recordsMigration;
    ensureOperationRecordsMigrated() {
        // One fixed persisted completion fact per (projectRoot, records directory): once imported,
        // a fresh host/window never re-imports — released or retired records cannot be resurrected
        // from the untouched legacy directory.
        if (!this.recordsMigration)
            this.recordsMigration = (0, ProjectStatePaths_1.ensureProjectDirectorySnapshotsMigrated)(this.root, path.join(this.host.context.globalStorageUri.fsPath, "plan-cleanup", (0, PlanCleanup_1.cleanupDigest)(this.root)), path.join((0, ProjectStatePaths_1.projectStateDir)(this.root, "simple-experiment"), "plan-cleanup", (0, PlanCleanup_1.cleanupDigest)(this.root)), /^[a-f0-9]{48}\.json$/, (0, ProjectStatePaths_1.projectStateFile)(this.root, "simple-experiment", "migrations", "plan-cleanup-" + (0, PlanCleanup_1.cleanupDigest)(this.root) + ".done.json")).catch((error) => { this.recordsMigration = undefined; throw error; });
        return this.recordsMigration;
    }
    async freezeDeclarationJobs(operation, assertCurrent) {
        this.assertWorkspace();
        assertCurrent?.();
        const snapshot = await this.host.branchQueueSnapshotFor(this.root);
        this.assertWorkspace();
        assertCurrent?.();
        if (snapshot.state === "missing")
            return [];
        if (snapshot.state !== "ok" || !snapshot.queue)
            return undefined;
        const queue = snapshot.queue;
        const scope = operation.preview.scope, ids = new Set(scope.runIds), declarations = scope.nativeDeclarations || [];
        const result = [];
        for (const plan of queue.plans)
            if (plan.planFile === scope.planFile && (ids.has(plan.id) || scope.job?.workflowId === plan.id)) {
                for (const job of plan.jobs)
                    if (declarations.some(row => row.output_dir === job.outputDir && row.result_csv === job.collectionResultCsv)) {
                        if (!Number.isInteger(job.index) || typeof job.commandId !== "string" || !job.commandId)
                            return undefined;
                        result.push({ planId: plan.id, index: job.index, commandId: job.commandId });
                    }
            }
        return result;
    }
    async updateIndexes(operation, restore, assertCurrent) {
        assertCurrent?.();
        this.assertWorkspace();
        await this.ensureOperationRecordsMigrated();
        assertCurrent?.();
        // An old registered isolation tree has no authority to retire, clear or rewrite the new PLAN/job.
        if (operation.preview.registeredIsolationOperationId)
            return;
        const originalId = operation.preview.originalOperationId || operation.id;
        const restoreChain = restore ? await this.service.history(originalId) : [];
        const restoreIds = new Set(restoreChain.map(row => row.id));
        const queue = this.branch ? await this.host.loadBranchQueueForMutation(this.branch) : await this.host.loadDistributedQueue(this.root);
        assertCurrent?.();
        const ids = new Set(operation.preview.scope.runIds);
        const selection = operation.preview.scope.job;
        const completedTargets = operation.preview.action === "delete" ? [] : operation.preview.rows
            .filter(row => operation.targets[row.id]?.state === "completed").map(row => row.node.id + ":" + row.absolutePath);
        const deletedRows = (operation.preview.rows || []).filter(row => row.nodeId !== "pluginState" && row.disposition !== "protected");
        const absentDeletion = operation.preview.action === "delete" && deletedRows.length > 0 && deletedRows.every(row => operation.targets[row.id]?.state === "completed" && operation.targets[row.id]?.receipt?.verifiedBy === "path_absence");
        if (operation.preview.scope.observationMode === "managed_tmux") {
            const declarations = operation.preview.scope.nativeDeclarations || [];
            const identities = operation.preview.scope.nativeDeclarationIdentities || [];
            const matches = (planId, record) => declarations.some(row => row.output_dir === record.outputDir
                && row.result_csv === record.collectionResultCsv) || identities.some(row => row.planId === planId
                && row.index === record.index && row.commandId === record.commandId);
            for (const plan of queue.plans)
                if (plan.planFile === operation.preview.scope.planFile && (ids.has(plan.id) || selection?.workflowId === plan.id)) {
                    for (const record of plan.jobs.filter((record) => matches(plan.id, record))) {
                        if (restore) {
                            if (restoreIds.has(record.cleanup?.operationId)) {
                                delete record.cleanup;
                                delete record.outputRetiredAt;
                            }
                        }
                        else {
                            record.cleanup = { operationId: operation.id, state: operation.pendingNodes.length ? "partial" : operation.preview.action === "delete" ? "deleted" : "archived",
                                completedTargets, pendingNodes: operation.pendingNodes };
                            record.outputRetiredAt = new Date().toISOString();
                        }
                    }
                }
            // Local lifecycle markers are audit only. No Worker acknowledgement or retired status file is required.
        }
        else if (selection) {
            const plan = queue.plans.find((plan) => plan.id === selection.workflowId);
            const job = plan?.jobs.find((job) => job.index === selection.index && job.commandId === selection.commandId
                && (selection.purpose === "replace_outputs" ? ["failed", "completed"].includes(job.status) : job.status === "failed"));
            const record = job || (0, PlanOutputReplacement_1.replacementLifecycleJob)(queue, selection);
            if (!record && !absentDeletion)
                (0, PlanCleanup_1.cleanupError)("JOB_SCOPE_CHANGED");
            if (record && restore) {
                if (restoreIds.has(record.cleanup?.operationId)) {
                    delete record.cleanup;
                    delete record.outputRetiredAt;
                }
            }
            else if (record) {
                const retiringState = !absentDeletion && selection.purpose === "replace_outputs" && operation.preview.action === "delete";
                const ownerWorker = job?.workerId || queue.clearedJobs?.find((row) => row.commandId === selection.commandId && row.workflowId === selection.workflowId)?.workerId;
                record.cleanup = { operationId: operation.id, state: operation.pendingNodes.length || retiringState ? "partial" : operation.preview.action === "delete" ? "deleted" : "archived",
                    completedTargets,
                    pendingNodes: retiringState ? [...new Set([...operation.pendingNodes, ...[ownerWorker].filter(Boolean)])] : operation.pendingNodes };
                if (retiringState && !operation.pendingNodes.length && Object.values(operation.targets).every(row => row.state === "completed")) {
                    operation.retirementPendingNodes = [ownerWorker].filter(Boolean);
                    operation.state = "partial";
                }
            }
        }
        else {
            for (const plan of queue.plans)
                if (ids.has(plan.id)) {
                    if (restore) {
                        if (restoreIds.has(plan.cleanup?.operationId))
                            delete plan.cleanup;
                    }
                    else
                        plan.cleanup = { operationId: operation.id, state: operation.pendingNodes.length ? "partial" : operation.preview.action === "delete" ? "deleted" : "archived",
                            completedTargets, pendingNodes: operation.pendingNodes };
                }
        }
        const isCurrent = () => { try {
            assertCurrent?.();
            this.assertWorkspace();
            return !this.branch;
        }
        catch {
            return false;
        } };
        assertCurrent?.();
        await this.host.saveDistributedQueue(this.root, queue, this.branch || assertCurrent ? { recallAssertCurrent: () => { this.assertWorkspace(); assertCurrent?.(); }, projectContextCurrent: isCurrent } : undefined);
        assertCurrent?.();
        if (!selection)
            await this.host.updatePlanSyncLedger(this.root, (ledger) => {
                for (const entry of Object.values(ledger.entries))
                    if (ids.has(entry.runId)) {
                        if (restore) {
                            if (restoreIds.has(entry.cleanupOperationId))
                                delete entry.cleanupOperationId;
                        }
                        else
                            entry.cleanupOperationId = operation.id;
                    }
                return ledger;
            });
        if (restore) {
            for (const original of restoreChain) {
                await this.service.markRestored(original, operation.id);
            }
        }
        assertCurrent?.();
        if (!this.branch) {
            this.host.localPlanMetadataUpdatedAt = 0;
            this.host.postState();
        }
    }
    async execute(id, assertCurrent) {
        assertCurrent?.();
        if (this.runningOperations.has(id))
            (0, PlanCleanup_1.cleanupError)("OPERATION_BUSY");
        this.runningOperations.add(id);
        let issued = false, uncertain = false;
        const recordResult = (result) => {
            uncertain = result.state === "running" || Object.values(result.targets || {}).some(target => target.state === "executing")
                || Boolean(result.executionRequestedAt && result.state !== "completed");
            if (uncertain)
                this.retainUnfinishedPaths(id, result);
            return result;
        };
        try {
            await this.ensureOperationRecordsMigrated();
            assertCurrent?.();
            const registered = await this.service.registeredIsolationSource(id);
            assertCurrent?.();
            const initial = await this.service.status(id, undefined, assertCurrent);
            assertCurrent?.();
            if (this.branch && (initial.preview.action !== "delete" || initial.preview.scope.authorizationMode !== "confirmed_paths"))
                (0, PlanCleanup_1.cleanupError)("BRANCH_ROOT_EXECUTION_NOT_READY", "分支操作须使用已确认的永久删除路径；未发送清理请求。");
            const paths = initial.preview.rows.filter(row => ["delete", "move", "isolate", "restore"].includes(row.disposition))
                .flatMap(row => [row.relativePath, row.destination].filter(Boolean).map(path => ({ node: row.node, path })));
            for (const target of paths) {
                const conflict = this.conflictingPath([target.path], target.node.id, id);
                if (conflict)
                    (0, PlanCleanup_1.cleanupError)("CLEANUP_TARGET_BUSY", "路径正在处理：" + conflict);
            }
            this.activePaths.set(id, paths);
            if (initial.preview.action !== "delete")
                this.host.assertArtifactSyncPathsIdle?.(this.root, paths.map(target => target.path));
            const independent = initial.preview.registeredIsolationOperationId;
            if (independent !== registered)
                (0, PlanCleanup_1.cleanupError)("ISOLATED_OPERATION_IDENTITY_CHANGED");
            if (independent) {
                await this.assertIsolatedReview(independent);
                const existing = await this.host.isolatedDeleteState(this.root, "get", { originalId: independent });
                if (existing && !existing.settled)
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED", "原删除请求尚未确认结束，请先重新核实。");
                if (initial.state === "completed") {
                    await this.verifyIsolatedAbsence(independent);
                    await this.isolatedReviewEvent(independent, "completed", id);
                    return initial;
                }
                if (initial.state === "paused")
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_RECONFIRM_REQUIRED", "该审核已取消；请重新预览并两次确认，不沿用旧授权执行。");
                const unsent = initial.preview.rows.filter(row => row.disposition === "delete" && row.backendToken
                    && !initial.submittedBatches?.[row.backendToken] && initial.targets[row.id]?.state !== "completed");
                if (initial.executionRequestedAt && (!existing?.settled || existing.reviewId !== id || !initial.submittedBatches
                    || !unsent.length || initial.preview.rows.some(row => row.disposition === "delete" && row.backendToken
                    && initial.submittedBatches?.[row.backendToken] && initial.targets[row.id]?.state !== "completed")))
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED", "已发送的请求尚未确认结束，或没有可继续的未发送目标；请先查询，必要时重新审核。");
                await this.isolatedReviewEvent(independent, "executing", id);
                const entry = { originalId: independent, reviewId: id, settled: false, open: true, uncertain: false,
                    targets: (initial.executionRequestedAt ? unsent : initial.preview.rows.filter(row => row.disposition === "delete")).map(row => ({ node: row.node, path: row.relativePath, type: row.type,
                        backendToken: row.backendToken, backendDigest: row.backendDigest, rootIdentity: row.rootIdentity })),
                    groups: [...new Set((initial.executionRequestedAt ? unsent : initial.preview.rows.filter(row => row.disposition === "delete")).map(row => row.backendToken))].map(token => ({ token, state: "unsent" })) };
                await this.host.isolatedDeleteState(this.root, "reserve", entry, (prior) => {
                    if (initial.executionRequestedAt && (!prior?.settled || prior.reviewId !== id))
                        (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED");
                    return prior ? undefined : this.service.assertNoPriorUnsettledIsolation(independent, id);
                });
                let checkedDispatch = false;
                const unboundRunning = new Set();
                const admit = async (token, snapshot, existing = false) => {
                    checkedDispatch = true;
                    this.assertWorkspace();
                    const row = initial.preview.rows.find(row => row.disposition === "delete" && row.backendToken === token);
                    if (!row || snapshot?.token !== token || snapshot.digest !== row.backendDigest || typeof snapshot.operationId !== "string" || !snapshot.operationId
                        || (0, PlanCleanup_1.cleanupDigest)(snapshot.rootIdentity) !== (0, PlanCleanup_1.cleanupDigest)(row.rootIdentity))
                        (0, PlanCleanup_1.cleanupError)("ISOLATED_OPERATION_IDENTITY_CHANGED");
                    for (const target of initial.preview.rows.filter(row => row.disposition === "delete" && row.backendToken === token)) {
                        if ((0, PlanCleanup_1.cleanupDigest)({ ...this.currentNode(target.node.id), error: undefined }) !== (0, PlanCleanup_1.cleanupDigest)({ ...target.node, error: undefined }))
                            (0, PlanCleanup_1.cleanupError)("SERVER_IDENTITY_CHANGED");
                    }
                    await this.host.isolatedDeleteState(this.root, "admit", { ...entry, token, operationId: snapshot.operationId });
                    if (existing)
                        unboundRunning.delete(token);
                    try {
                        this.assertWorkspace();
                        for (const target of initial.preview.rows.filter(row => row.disposition === "delete" && row.backendToken === token)) {
                            if ((0, PlanCleanup_1.cleanupDigest)({ ...this.currentNode(target.node.id), error: undefined }) !== (0, PlanCleanup_1.cleanupDigest)({ ...target.node, error: undefined }))
                                (0, PlanCleanup_1.cleanupError)("SERVER_IDENTITY_CHANGED");
                        }
                    }
                    catch (error) {
                        if (!existing)
                            await this.host.isolatedDeleteState(this.root, "unadmit", { ...entry, token, operationId: snapshot.operationId });
                        throw error;
                    }
                };
                try {
                    issued = true;
                    let result = recordResult(await this.service.execute(id, { before: admit, alreadyRunning: async (token, snapshot) => {
                            unboundRunning.add(token);
                            await admit(token, snapshot, true);
                            unboundRunning.delete(token);
                        },
                        notStarted: async (token, snapshot) => {
                            await this.host.isolatedDeleteState(this.root, "unadmit", { ...entry, token, operationId: snapshot.operationId });
                        },
                        acknowledged: async (token, snapshot, response) => {
                            const receipt = response?.receipt;
                            if (receipt?.operationId === snapshot.operationId && receipt.action === "delete-fast" && receipt.phase === "completed" && receipt.exitCode === 0)
                                await this.host.isolatedDeleteState(this.root, "ack", { ...entry, token, operationId: snapshot.operationId });
                        } }));
                    await this.host.isolatedDeleteState(this.root, "close", { ...entry, uncertain: unboundRunning.size > 0 || !checkedDispatch && Boolean(result.executionRequestedAt) });
                    const current = await this.host.isolatedDeleteState(this.root, "get", entry);
                    if (!current.uncertain && !current.groups.some(group => group.state === "admitted")) {
                        await this.host.isolatedDeleteState(this.root, "settle", entry);
                        result = await this.service.status(id);
                    }
                    if (result.state === "completed")
                        await this.verifyIsolatedAbsence(independent);
                    await this.isolatedReviewEvent(independent, result.state === "completed" ? "completed" : result.state === "paused" ? "cancelled"
                        : /BUSY/.test(result.error || "") ? "busy" : result.state === "blocked" ? "failed" : "unknown", id, result.error);
                    return result;
                }
                catch (error) {
                    let current = await this.host.isolatedDeleteState(this.root, "get", entry);
                    if (current && !current.settled) {
                        await this.host.isolatedDeleteState(this.root, "close", { ...entry, uncertain: unboundRunning.size > 0 || !checkedDispatch && Boolean(initial.executionRequestedAt) });
                        current = await this.host.isolatedDeleteState(this.root, "get", entry);
                        if (!current.uncertain && !current.groups.some(group => group.state === "admitted"))
                            await this.host.isolatedDeleteState(this.root, "settle", entry);
                    }
                    await this.isolatedReviewEvent(independent, /BUSY/.test(String(error?.apiData?.code || error.message)) ? "busy" : "failed", id, String(error.message || error)).catch(() => undefined);
                    throw error;
                }
            }
            assertCurrent?.();
            const operation = await this.service.status(id, undefined, assertCurrent);
            assertCurrent?.();
            if (operation.state === "completed")
                return operation;
            if (operation.preview.scope.observationMode === "managed_tmux") {
                issued = true;
                return recordResult(await this.service.execute(id, undefined, assertCurrent));
            }
            if (operation.preview.scope.job?.purpose === "replace_outputs") {
                await this.service.preflightConfirmed(id, assertCurrent);
                const selection = operation.preview.scope.job;
                const queue = this.branch ? await this.host.loadBranchQueueForMutation(this.branch) : await this.host.loadDistributedQueue(this.root);
                assertCurrent?.();
                const job = (0, PlanOutputReplacement_1.replacementLifecycleJob)(queue, selection);
                if (!job)
                    (0, PlanCleanup_1.cleanupError)("JOB_SCOPE_CHANGED");
                const priorIds = new Set((await this.service.history(id)).map(row => row.id));
                assertCurrent?.();
                if (job.cleanup?.state === "partial" && !priorIds.has(job.cleanup.operationId))
                    (0, PlanCleanup_1.cleanupError)("OUTPUT_REPLACEMENT_PENDING");
                job.outputRetiredAt ||= new Date().toISOString();
                job.cleanup = { operationId: id, state: "partial", completedTargets: [], pendingNodes: operation.preview.scope.nodes.map(node => node.id) };
                const isCurrent = () => { try {
                    assertCurrent?.();
                    this.assertWorkspace();
                    return !this.branch;
                }
                catch {
                    return false;
                } };
                await this.host.saveDistributedQueue(this.root, queue, this.branch || assertCurrent ? { recallAssertCurrent: () => { this.assertWorkspace(); assertCurrent?.(); }, projectContextCurrent: isCurrent } : undefined);
                assertCurrent?.();
            }
            issued = true;
            const result = recordResult(await this.service.execute(id, undefined, assertCurrent));
            if (operation.preview.action === "delete")
                return await this.service.status(id);
            return result;
        }
        catch (error) {
            if (issued && error?.sftpNotStarted !== true)
                uncertain = true;
            throw error;
        }
        finally {
            if (!uncertain)
                this.activePaths.delete(id);
            this.runningOperations.delete(id);
        }
    }
    isolatedReviewContext() {
        return { host: this.host, branch: this.branch, vscode, root: this.root, service: this.service,
            assertWorkspace: () => this.assertWorkspace(), currentNode: id => this.currentNode(id), open: (file, operationId, job, isolatedOperationId) => this.open(file, operationId, job, isolatedOperationId) };
    }
    async assertIsolatedReview(id) { return (0, PlanCleanupIsolatedReviews_1.assertIsolatedReviewBinding)(this.isolatedReviewContext(), id); }
    async recheckIsolatedDelete(originalId) {
        this.assertWorkspace();
        const pending = await this.host.isolatedDeleteState(this.root, "get", { originalId });
        if (!pending || pending.settled)
            return;
        if (pending.open || pending.uncertain)
            (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED", "原请求发起者尚未确认结束，请稍后重新核实。");
        for (const group of pending.groups.filter(group => group.state === "admitted")) {
            const target = pending.targets.find(target => target.backendToken === group.token);
            if (!target)
                (0, PlanCleanup_1.cleanupError)("ISOLATED_OPERATION_IDENTITY_CHANGED");
            if ((0, PlanCleanup_1.cleanupDigest)({ ...this.currentNode(target.node.id), error: undefined }) !== (0, PlanCleanup_1.cleanupDigest)({ ...target.node, error: undefined }))
                (0, PlanCleanup_1.cleanupError)("SERVER_IDENTITY_CHANGED");
            const status = await (0, PlanCleanupSftpGuard_1.guardCleanupSftpCall)(this.host, this.root, "files.cleanup.status", { token: target.backendToken, backendDigest: target.backendDigest }, undefined, this.branch);
            this.assertWorkspace();
            if ((0, PlanCleanup_1.cleanupDigest)({ ...this.currentNode(target.node.id), error: undefined }) !== (0, PlanCleanup_1.cleanupDigest)({ ...target.node, error: undefined }))
                (0, PlanCleanup_1.cleanupError)("SERVER_IDENTITY_CHANGED");
            const completed = status?.batchReceipt?.operationId === group.operationId && status.batchReceipt?.action === "delete-fast"
                && status.batchReceipt?.phase === "completed" && status.batchReceipt?.exitCode === 0;
            const failed = (0, PlanCleanup_1.failedFastExecutorStopped)(status, target.node);
            if (status?.token !== target.backendToken || status.digest !== target.backendDigest || status.operationId !== group.operationId || status.batchExecuting !== false
                || status.statusQueryError || !(completed || failed)
                || (0, PlanCleanup_1.cleanupDigest)(status.rootIdentity) !== (0, PlanCleanup_1.cleanupDigest)(target.rootIdentity))
                (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED", "原删除请求尚无结束回执，请继续保留并稍后重新核实。");
            if (failed) {
                if (!pending.reviewId)
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED", "原失败记录身份缺失，无法核实。");
                const observed = await this.service.status(pending.reviewId);
                if (!observed.executionFailures?.[group.token] || observed.executionFailures[group.token].operationId !== group.operationId)
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_DELETE_QUERY_REQUIRED", "执行器失败尚未记录，请稍后重新核实。");
            }
            await this.host.isolatedDeleteState(this.root, "ack", { ...pending, token: group.token, operationId: group.operationId });
        }
        await this.host.isolatedDeleteState(this.root, "settle", pending);
    }
    async isolatedReviewEvent(originalId, kind, reviewId, detail) {
        try {
            await (0, PlanCleanupIsolatedReviews_1.recordIsolatedReviewEventFor)(this.isolatedReviewContext(), originalId, kind, reviewId, detail);
        }
        catch (error) {
            void vscode.window.showWarningMessage("隔离审核登记未更新：" + String(error?.message || error));
        }
    }
    async verifyIsolatedAbsence(originalId) { return (0, PlanCleanupIsolatedReviews_1.verifyIsolatedTargetsAbsence)(this.isolatedReviewContext(), originalId); }
    /** 后台清理仅提交已完成人工审核的精确隔离路径；未知结果保留原请求供重查。 */
    async autoDeleteIsolated(id, parents, assertCurrent) {
        assertCurrent?.();
        await this.ensureOperationRecordsMigrated();
        assertCurrent?.();
        return this.service.autoDeleteIsolated(id, parents, assertCurrent);
    }
    pendingEmptyParentReview;
    emptyParentReviewBusy = false;
    // r17-B anchor rule: every reader of the old operation-record location takes the migration
    // first — a fresh window opening the isolated-review bridge must still find (byte-import)
    // a legacy-only record instead of answering OPERATION_NOT_FOUND.
    async openIsolatedBatchReviews() {
        await this.ensureOperationRecordsMigrated();
        this.assertWorkspace();
        const choice = await vscode.window.showQuickPick([
            { label: "审核隔离产物", value: "artifacts" },
            { label: "审核已删除产物留下的空目录", value: "empty" },
            { label: "核查暂存槽隔离副本", value: "staged" }
        ], { title: "选择永久删除审核范围", placeHolder: "下一页核对完整路径；永久删除仍需两次确认" });
        if (choice?.value === "empty") {
            this.assertWorkspace();
            const owner = this.host.captureProjectContext();
            const assertCurrent = () => {
                owner.signal?.throwIfAborted();
                if (!this.host.projectContextIsCurrent(owner))
                    (0, PlanCleanup_1.cleanupError)("WORKSPACE_CHANGED");
                this.assertWorkspace();
            };
            assertCurrent.signal = owner.signal;
            assertCurrent();
            if (this.emptyParentReviewBusy)
                (0, PlanCleanup_1.cleanupError)("OPERATION_BUSY", "空目录审核正在处理，请先查询该请求。");
            this.emptyParentReviewBusy = true;
            try {
                return await (0, PlanCleanupEmptyParents_1.reviewEmptyIsolationParents)({ askRunConfirmation: (payload) => this.host.askRunConfirmation(payload),
                    notifyWarn: (text) => vscode.window.showWarningMessage(text), notifyInfo: (text) => vscode.window.showInformationMessage(text),
                    pendingReview: () => this.pendingEmptyParentReview, setPendingReview: (value) => { this.pendingEmptyParentReview = value; }
                }, this.service, assertCurrent);
            }
            finally {
                this.emptyParentReviewBusy = false;
            }
        }
        if (choice?.value === "artifacts")
            return (0, PlanCleanupIsolatedReviews_1.openIsolatedBatchReviewFlow)(this.isolatedReviewContext());
        if (choice?.value === "staged") {
            const entries = (await this.host.isolatedDeleteState(this.root, "list", {})).filter((row) => row.kind === "staged-slot" && !row.settled);
            this.assertWorkspace();
            const selected = await vscode.window.showQuickPick(entries.map(row => ({ label: row.targets[0].node.id,
                description: row.targets[0].path, detail: row.groups[0].state === "admitted" ? "原删除请求待核查" : "原隔离请求待核查或审核", entry: row })), { title: "暂存槽隔离副本", placeHolder: "选择原请求，核查结果或审核完整路径" });
            if (selected) {
                this.assertWorkspace();
                return this.host.reviewStagedSlotDeletion(this.root, selected.entry, undefined, true);
            }
        }
        return { status: "cancelled", message: "已取消隔离审核。" };
    }
    open(file, operationId, job, isolatedOperationId) { return (0, PlanCleanupPanel_1.openPlanCleanupPanel)(this, file, operationId, job, isolatedOperationId); }
    openJob(file, job) { return this.open(file, undefined, job); }
}
exports.PlanCleanupHost = PlanCleanupHost;
