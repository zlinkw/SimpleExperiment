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
exports.pendingWorkerCodeSyncBinding = pendingWorkerCodeSyncBinding;
exports.pendingWorkerCodeSyncProof = pendingWorkerCodeSyncProof;
exports.beginWorkerCodeSyncProof = beginWorkerCodeSyncProof;
exports.finishWorkerCodeSyncProof = finishWorkerCodeSyncProof;
const node_crypto_1 = require("node:crypto");
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const ProjectStatePaths_1 = require("./ProjectStatePaths");
const StateStore_1 = require("../state/StateStore");
const hex = /^[a-f0-9]{64}$/;
const operation = /^code-sync-proof-[A-Za-z0-9._:-]{1,104}$/;
const same = (a, b) => a.workerId === b.workerId && a.projectId === b.projectId && a.routeDigest === b.routeDigest
    && a.manifestDigest === b.manifestDigest && a.scopeSignature === b.scopeSignature
    && (a.expectedFiles === undefined || b.expectedFiles === undefined || a.expectedFiles === b.expectedFiles);
function validBinding(v) {
    return typeof v?.workerId === "string" && !!v.workerId && v.workerId.length <= 160
        && typeof v.projectId === "string" && !!v.projectId && v.projectId.length <= 4096
        && (v.expectedFiles === undefined || Number.isSafeInteger(v.expectedFiles) && v.expectedFiles > 0)
        && [v.routeDigest, v.manifestDigest, v.scopeSignature].every(s => typeof s === "string" && hex.test(s));
}
function receiptPath(root, workerId) {
    const workerKey = (0, node_crypto_1.createHash)("sha256").update(workerId).digest("hex");
    return (0, ProjectStatePaths_1.projectStateFile)(root, "simple-experiment", "code-sync-proof-intents", workerKey + ".json");
}
async function readReceipt(file, workerId) {
    let info;
    try {
        info = await fs.lstat(file);
    }
    catch (error) {
        if (error?.code === "ENOENT")
            return undefined;
        throw error;
    }
    if (!info.isFile() || info.isSymbolicLink() || info.nlink > 1 || info.size > 16384)
        throw new Error("代码同步登记记录身份未核实；未发送新请求。");
    const parent = path.dirname(file);
    if (path.normalize(await fs.realpath(file)) !== path.join(await fs.realpath(parent), path.basename(file)))
        throw new Error("代码同步登记记录路径已变化；未发送新请求。");
    const handle = await fs.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    let row;
    try {
        const opened = await handle.stat();
        if (!opened.isFile() || opened.nlink > 1 || opened.size > 16384 || opened.dev !== info.dev || opened.ino !== info.ino)
            throw new Error("代码同步登记记录读取期间已变化；未发送新请求。");
        const bytes = Buffer.alloc(opened.size + 1);
        const result = await handle.read(bytes, 0, bytes.length, 0);
        if (result.bytesRead !== opened.size)
            throw new Error("代码同步登记记录长度变化；未发送新请求。");
        row = JSON.parse(bytes.subarray(0, result.bytesRead).toString("utf8"));
    }
    finally {
        await handle.close();
    }
    if (!validBinding(row) || row.schemaVersion !== 1 || row.workerId !== workerId
        || typeof row.operationId !== "string" || !operation.test(row.operationId)
        || !["possible-send", "terminal"].includes(row.stage))
        throw new Error("代码同步登记记录不完整；未发送新请求。");
    return row;
}
function checkPending(row, binding) {
    if (!row || row.stage !== "possible-send")
        return undefined;
    if (!same(row, binding))
        throw new Error("CODE_SYNC_PROOF_PENDING_CONFLICT: 原操作 " + row.operationId + " 的 Worker、代码或路径绑定已变化；未覆盖或发送新登记。");
    return row;
}
/** Checking the original target is read-only. Missing records are never
 * inferred after a failed read or malformed binding. */
async function pendingWorkerCodeSyncBinding(root, binding) {
    if (!validBinding(binding))
        throw new Error("代码同步登记绑定无效；未发送新请求。");
    const file = receiptPath(root, binding.workerId);
    const parent = path.dirname(file);
    try {
        const actual = await fs.realpath(parent);
        const expected = path.join(await fs.realpath(root), path.relative(root, parent));
        if (path.normalize(actual) !== path.normalize(expected))
            throw new Error("代码同步登记目录路径已变化；未发送新请求。");
    }
    catch (error) {
        if (error?.code === "ENOENT")
            return undefined;
        throw error;
    }
    const row = await readReceipt(file, binding.workerId);
    if (row?.stage !== "possible-send")
        return undefined;
    if (row.projectId !== binding.projectId || row.routeDigest !== binding.routeDigest)
        throw new Error("CODE_SYNC_PROOF_PENDING_CONFLICT: 原操作 " + row.operationId + " 的项目或 Worker 路径已变化；未查询或重发。");
    return row;
}
async function pendingWorkerCodeSyncProof(root, binding) {
    return checkPending(await pendingWorkerCodeSyncBinding(root, binding), binding)?.operationId;
}
/** Claim-before-POST. A crash between local publication and the POST remains
 * outcome unknown; a later window must only ask about the original Worker ID. */
async function beginWorkerCodeSyncProof(root, binding, proposedId, assertCurrent) {
    if (!validBinding(binding) || !operation.test(proposedId))
        throw new Error("代码同步登记绑定无效；未发送新请求。");
    const file = receiptPath(root, binding.workerId);
    await (0, ProjectStatePaths_1.ensureProjectManagedDirectory)(root, path.dirname(file));
    return (0, ProjectStatePaths_1.withProjectStateMigrationLease)(root, file, "code-sync-proof-intent", "记录原代码同步登记身份", async () => {
        assertCurrent();
        const existing = checkPending(await readReceipt(file, binding.workerId), binding);
        if (existing)
            return { operationId: existing.operationId, send: false };
        const receipt = { schemaVersion: 1, ...binding, operationId: proposedId, stage: "possible-send" };
        await (0, StateStore_1.atomicWriteText)(file, JSON.stringify(receipt) + "\n", { beforeRename: async () => assertCurrent() });
        return { operationId: proposedId, send: true };
    });
}
/** Only the freshly verified terminal response can retire this exact intent.
 * Quietly leaving an older completion alone cannot clear a newer claim. */
async function finishWorkerCodeSyncProof(root, binding, operationId, assertCurrent) {
    if (!validBinding(binding) || !operation.test(operationId))
        throw new Error("代码同步登记终态绑定无效；保留原请求。");
    const file = receiptPath(root, binding.workerId);
    await (0, ProjectStatePaths_1.ensureProjectManagedDirectory)(root, path.dirname(file));
    await (0, ProjectStatePaths_1.withProjectStateMigrationLease)(root, file, "code-sync-proof-intent", "登记代码同步的确证终态", async () => {
        assertCurrent();
        const row = await readReceipt(file, binding.workerId);
        if (!row || row.operationId !== operationId || !same(row, binding) || row.stage === "terminal")
            return;
        await (0, StateStore_1.atomicWriteText)(file, JSON.stringify({ ...row, stage: "terminal" }) + "\n", { beforeRename: async () => assertCurrent() });
    });
}
