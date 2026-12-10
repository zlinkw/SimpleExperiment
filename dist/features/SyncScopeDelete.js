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
exports.endedCleanup = endedCleanup;
exports.frozenScopeConsumerRoot = frozenScopeConsumerRoot;
exports.matchesLocalCleanupEntry = matchesLocalCleanupEntry;
exports.needsNativeCleanupReview = needsNativeCleanupReview;
exports.reviewedBackendQueue = reviewedBackendQueue;
exports.reviewBranchCleanupBatches = reviewBranchCleanupBatches;
exports.previewConfirmedScopeDeletion = previewConfirmedScopeDeletion;
exports.observeMissingScopeRows = observeMissingScopeRows;
exports.completeConfirmedScopeDeletion = completeConfirmedScopeDeletion;
exports.deleteConfirmedScopeCopy = deleteConfirmedScopeCopy;
const FastDeleteContract_1 = require("./FastDeleteContract");
const path = __importStar(require("node:path"));
const node_util_1 = require("node:util");
const node_crypto_1 = require("node:crypto");
function stoppedCleanup(snapshot, node) {
    const failure = snapshot?.batchExecutorFailed;
    return snapshot?.batchExecuting === false && !!failure && (failure.notStarted === true
        || Number.isInteger(failure.exitCode) && (node.kind === 'local' && failure.endProof === 'local_managed_exit'
            || node.kind === 'remote' && failure.endProof === 'remote_window_exit'));
}
function endedCleanup(snapshot, node) {
    const receipt = snapshot?.batchReceipt;
    return snapshot?.batchExecuting === false && (snapshot.batchExecutorFailed ? stoppedCleanup(snapshot, node)
        : snapshot.notStarted === true || receipt?.operationId === snapshot.operationId && receipt?.action === 'delete-fast'
            && receipt?.phase === 'completed' && receipt?.exitCode === 0);
}
function observedCleanupAbsent(observation) {
    return observation?.isolationStatus === 'gone' ? observation.status === 'gone'
        : observation?.isolationStatus === undefined && observation?.status === 'gone';
}
/**
 * r18-A: SimpleSFTP binds every files.cleanup.* token to the LOCAL consuming project's absolute
 * root (its authorization ledger lives inside that project). Missing → the backend refuses with
 * CONSUMER_ROOT_INVALID before checking any target; wrong → this project's cleanup authorization
 * would be written into another project. The scope tree, scope sync and Plan output retention all
 * know their own project root, so callers hand it in explicitly and an invalid value stops the
 * flow before a single cleanup request leaves this machine.
 */
function frozenScopeConsumerRoot(value) {
    const root = typeof value === 'string' ? value.trim() : '';
    if (!/^(?:[a-zA-Z]:[\\/]|\/)/.test(root) || /[\u0000\r\n]/.test(root))
        throw new Error('删除未发起：缺少本机消费项目的绝对路径，未发送任何清理请求。');
    return root;
}
/** Unified closed failure: an endpoint without the fast chain never silently falls back. */
async function callUpgradeAware(rpc, method, params) {
    try {
        return await rpc(method, params);
    }
    catch (error) {
        if (method === 'files.cleanup.preview' && (0, FastDeleteContract_1.isFastDeleteUpgradeCode)(error?.apiData?.code ?? error?.code))
            (0, FastDeleteContract_1.fastDeleteUpgradeError)();
        throw error;
    }
}
/** Compare Python's cleanup snapshot with the Node stat used by the local Git preview. */
function matchesLocalCleanupEntry(snapshot, local, platform = process.platform) {
    const device = String(snapshot.device ?? ''), inode = String(snapshot.inode ?? '');
    if (!/^\d+$/.test(device) || !/^\d+$/.test(inode) || inode !== local.inode)
        return false;
    // libuv exposes VolumeSerialNumber.LowPart; Python exposes the full Windows serial.
    // Only this cross-runtime comparison uses the low part. The backend keeps and
    // rechecks its full device/inode/content snapshot through both deletion reviews.
    return platform === 'win32' ? (BigInt(device) & BigInt('0xffffffff')).toString() === local.device : device === local.device;
}
/** The native review supplies both human confirmations for every present deletion target. */
function needsNativeCleanupReview(batches) {
    return batches.some(batch => batch.rows.some(row => !row.missing));
}
/** A failed or uncertain member stops only its reviewed backend. */
function reviewedBackendQueue(groups) {
    const pending = new Map(), stopped = new Set();
    return (token, run, onStopped) => {
        const backend = groups.get(token);
        if (!backend)
            return Promise.reject(new Error('审核节点分组缺失，请重新预览。'));
        const result = (pending.get(backend) || Promise.resolve()).then(async () => {
            if (stopped.has(backend)) {
                onStopped();
                return false;
            }
            try {
                const completed = await run();
                if (!completed)
                    stopped.add(backend);
                return completed;
            }
            catch (error) {
                stopped.add(backend);
                throw error;
            }
        });
        pending.set(backend, result.then(() => undefined, () => undefined));
        return result;
    };
}
/** One local human review covers every frozen node in the requested batch. */
async function reviewBranchCleanupBatches(rpc, batches, references = [], onAliasProofs, onRejected, onBackendGroups, onReviewIdentity) {
    const present = batches.filter(batch => batch.rows.some(row => !row.missing));
    if (!present.length && !references.length)
        return true;
    const result = await rpc('files.branchCleanup.review', { requests: present.map(batch => ({ token: batch.token,
            digest: batch.digest, consumerRoot: frozenScopeConsumerRoot(batch.consumerRoot) })), references });
    if (result?.cancelled === true)
        return false;
    try {
        const rejected = result?.rejected || [];
        if (!Array.isArray(rejected) || rejected.some(item => !item || typeof item.token !== 'string' || typeof item.reason !== 'string'
            || !present.some(batch => batch.token === item.token)) || new Set(rejected.map(item => item.token)).size !== rejected.length)
            throw new Error('真人路径审核结果无效。');
        if (rejected.length && !onRejected)
            throw new Error('部分节点已变化，请重新预览。');
        if (result?.ok !== true || result.reviewed !== present.length - rejected.length || !(0, node_util_1.isDeepStrictEqual)(result.references || [], references))
            throw new Error('真人路径和引用审核未完成，请重新预览。');
        onRejected?.(rejected);
        if (onBackendGroups) {
            const groups = result.backendGroups;
            const approved = present.filter(batch => !rejected.some(item => item.token === batch.token)).map(batch => batch.token);
            if (!Array.isArray(groups) || groups.some(group => !Array.isArray(group) || !group.length
                || group.some(token => typeof token !== 'string' || !approved.includes(token)))
                || groups.flat().length !== approved.length || new Set(groups.flat()).size !== approved.length)
                throw new Error('真人路径审核的节点分组无效，请重新预览。');
            onBackendGroups(groups);
        }
        if (onAliasProofs) {
            const proofs = result.aliasProofs;
            if (!Array.isArray(proofs) || proofs.some(proof => !proof || !present.some(batch => batch.token === proof.token)
                || !Array.isArray(proof.aliases) || proof.aliases.some((item) => !item || typeof item.workerId !== 'string'
                || typeof item.host !== 'string' || typeof item.reviewedSame !== 'boolean' || !['same_directory', 'unknown'].includes(item.state)
                || ((item.reviewedSame || item.state === 'same_directory') && (typeof item.user !== 'string' || !item.user
                    || typeof item.hostname !== 'string' || !item.hostname || !Number.isInteger(item.port) || item.port < 1 || item.port > 65535))))
                || new Set(proofs.map(proof => proof.token)).size !== proofs.length)
                throw new Error('节点别名审核结果无效。');
            onAliasProofs(proofs);
        }
        const first = Array.isArray(result.backendGroups) ? result.backendGroups.flat().map((token) => present.find(batch => batch.token === token)).find(Boolean) : undefined;
        if (first && onReviewIdentity) {
            if (!/^[a-f0-9]{32}$/.test(String(result.reviewId || '')))
                throw new Error('原生审核身份未核实，撤销未确认。');
            onReviewIdentity({ token: first.token, digest: first.digest, consumerRoot: frozenScopeConsumerRoot(first.consumerRoot), reviewId: result.reviewId });
        }
        return true;
    }
    catch (error) {
        let detail = String(error?.message || error);
        const token = Array.isArray(result?.backendGroups) ? result.backendGroups.flat().find((value) => present.some(batch => batch.token === value)) : undefined;
        const batch = present.find(item => item.token === token);
        if (batch && /^[a-f0-9]{32}$/.test(String(result?.reviewId || '')))
            try {
                const revoked = await rpc('files.cleanup.cancelReview', { token: batch.token, digest: batch.digest,
                    consumerRoot: frozenScopeConsumerRoot(batch.consumerRoot), reviewId: result.reviewId });
                if (revoked?.ok !== true || revoked.token !== batch.token || revoked.reviewId !== result.reviewId
                    || !['invalidated', 'already_invalidated'].includes(revoked.state))
                    throw new Error('撤销结果未核实');
            }
            catch (cancelError) {
                detail += '；原生审核撤销未确认：' + String(cancelError?.message || cancelError);
            }
        else if (present.length)
            detail += '；原生审核身份未核实，撤销未确认。';
        throw Object.assign(new Error(detail), { code: error?.code, apiCode: error?.apiCode, apiData: error?.apiData, sftpNotStarted: error?.sftpNotStarted });
    }
}
/**
 * v1.9 read-only batched pre-check for the overwrite-cleanup confirmation page.
 * One public preview per ≤5000-target batch (never per file); the returned rows carry the
 * exact target identities the page must display before any user confirmation.
 */
async function previewConfirmedScopeDeletion(rpc, node, entries, consumerRootInput, report = () => { }, options = {}) {
    const batches = [];
    const rawRoot = String(node?.root || '');
    const root = rawRoot === '/' ? rawRoot : rawRoot.replace(/\/$/, '');
    const consumerRoot = frozenScopeConsumerRoot(consumerRootInput);
    for (const chunk of (0, FastDeleteContract_1.chunkFastDeleteTargets)(entries)) {
        report(`只读批量预检 ${chunk.length} 条路径`);
        const method = options.branchRootReadOnly ? 'files.branchRoot.inspect' : options.branchWorktreeBinding ? 'files.branchRoot.inspectWorktree' : 'files.cleanup.preview';
        let preview = await callUpgradeAware(rpc, method, { node, action: 'delete', authorizationMode: 'confirmed_paths',
            observationMode: 'managed_tmux', consumerRoot, ...(options.branchRootReadOnly ? { branchRootReadOnly: true } : {}),
            ...(options.branchWorktreeBinding ? { branchWorktreeBinding: options.branchWorktreeBinding } : {}),
            targets: chunk.map(entry => ({ relativePath: entry.relativePath, type: entry.directory ? 'directory' : 'file',
                ...(/^clean_dir\/job-[a-f0-9]{48}\//.test(entry.relativePath) ? { destination: entry.relativePath } : {}) })) });
        if (node.kind === 'local' && (options.branchRootReadOnly || options.branchWorktreeBinding)
            && preview?.targets?.some((target) => !target.missing)) {
            const bound = await rpc('files.branchRoot.bindLocalControl', { token: preview.token, digest: preview.digest, consumerRoot });
            if (bound?.ok !== true || bound.token !== preview.token || typeof bound.digest !== 'string')
                throw new Error('本机独立控制根未核实，请重新预览。');
            preview = { ...preview, digest: bound.digest };
        }
        if (options.branchRootReadOnly) {
            if (preview?.branchRootReadOnly !== true || preview?.safety?.branchRootReadOnly !== 1
                || preview?.safety?.contentHash !== 1 || preview?.safety?.descendantFingerprint !== 1 || preview?.safety?.entryIdentityBind !== 1
                || node.sshBinding && (preview?.safety?.resolvedSshBinding !== 1 || !(0, node_util_1.isDeepStrictEqual)(preview?.node?.sshBinding, node.sshBinding)))
                throw new Error('分支目录只读快照能力未核实，请更新配套 SimpleSFTP 后重新预览。');
        }
        else
            (0, FastDeleteContract_1.assertFastDeletePreviewSafety)(preview?.safety, chunk.length);
        if (!preview?.token || !preview?.digest || !preview.rootIdentity || !Array.isArray(preview.targets) || preview.targets.length !== chunk.length)
            throw new Error('批量删除预检未核实：服务器返回的目标数量不正确，未执行任何删除。');
        if (preview.targets.some((target) => target.snapshotMode !== undefined && (target.snapshotMode !== 'stream-v1'
            || target.type !== 'directory' || !Number.isSafeInteger(target.snapshotCount) || target.snapshotCount <= 50000
            || target.snapshotCount > 2000000 || preview.safety?.streamedContentSnapshot !== 1)))
            throw new Error('流式目录快照能力或目标数量未核实，请更新配套插件后重新预览。');
        {
            const observedRoot = preview.rootIdentity.path;
            const sameRoot = typeof observedRoot === 'string' && (node.kind === 'local' ? path.isAbsolute(observedRoot) : path.posix.isAbsolute(observedRoot)) && (node.kind === 'local'
                ? process.platform === 'win32' ? path.resolve(observedRoot).toLowerCase() === path.resolve(root).toLowerCase()
                    : path.resolve(observedRoot) === path.resolve(root)
                : observedRoot === root);
            if (!sameRoot || options.branchRootReadOnly && (!/^\d+$/.test(String(preview.rootIdentity.device ?? '')) || !/^\d+$/.test(String(preview.rootIdentity.inode ?? ''))))
                throw new Error('删除安全根身份未核实，请重新预览。');
        }
        const rows = chunk.map((entry, index) => {
            const info = preview.targets[index] || {};
            const type = entry.directory ? 'directory' : 'file';
            const absolutePath = node.kind === 'local' ? path.resolve(root, ...entry.relativePath.split('/')) : path.posix.join(root, entry.relativePath);
            const localPath = typeof info.absolutePath === 'string' && path.isAbsolute(info.absolutePath) ? path.resolve(info.absolutePath) : '';
            const samePath = node.kind === 'local'
                ? process.platform === 'win32' ? localPath.toLowerCase() === absolutePath.toLowerCase() : localPath === absolutePath
                : info.absolutePath === absolutePath;
            if (!samePath || info.type !== type)
                throw new Error('批量删除预检未核实：' + entry.relativePath + ' 的路径或类型已变化，请重新核对，未执行任何删除。');
            if (info.missing === true)
                return { ...entry, type, absolutePath, missing: true };
            if (options.branchWorktreeBinding && (!info.branchWorktreeIdentity
                || !(0, node_util_1.isDeepStrictEqual)(info.branchWorktreeIdentity, { commonDir: options.branchWorktreeBinding.commonDir,
                    workspace: options.branchWorktreeBinding.workspace, metadata: info.absolutePath })))
                throw new Error('worktree 元数据与分支目录的双向绑定未核实，请重新预览。');
            if (options.branchRootReadOnly && (!/^\d+$/.test(String(info.device ?? '')) || !/^\d+$/.test(String(info.inode ?? ''))
                || !/^[a-f0-9]{64}$/.test(String(info.fingerprint || ''))))
                throw new Error('分支目录内容快照或入口身份未核实，请重新预览。');
            return { ...entry, type, absolutePath, missing: false, device: info.device, inode: info.inode,
                isolationName: info.isolationName, isolationAbsolutePath: info.isolationAbsolutePath,
                ...(typeof info.branchGitPresent === 'boolean' ? { branchGitPresent: info.branchGitPresent } : {}),
                ...(typeof info.branchGitDirty === 'boolean' ? { branchGitDirty: info.branchGitDirty } : {}),
                ...(typeof info.branchGitStatus === 'string' ? { branchGitStatus: info.branchGitStatus } : {}),
                ...(typeof info.branchGitError === 'string' ? { branchGitError: info.branchGitError } : {}),
                ...(typeof info.branchGitDir === 'string' ? { branchGitDir: info.branchGitDir } : {}),
                ...(typeof info.branchGitCommonDir === 'string' ? { branchGitCommonDir: info.branchGitCommonDir } : {}) };
        });
        if (!preview.node || preview.node.kind !== node.kind || preview.node.id !== node.id || preview.node.root !== node.root
            || node.kind === 'remote' && (preview.node.host !== node.host || node.sshBinding && !(0, node_util_1.isDeepStrictEqual)(preview.node.sshBinding, node.sshBinding)))
            throw new Error('删除预检的节点身份不一致。');
        if (node.kind === 'remote' && !preview.node.sshBinding && (!preview.recoverySshBinding
            || preview.recoverySshBinding.alias !== node.host || preview.recoverySshBinding.requestedUser !== String(node.user || '')
            || preview.recoverySshBinding.requestedPort !== Number(node.port || 22)))
            throw new Error('删除预检没有冻结原 SSH 目标，未发送删除请求。');
        batches.push({ token: preview.token, digest: preview.digest, node: preview.node, rootIdentity: preview.rootIdentity, consumerRoot, rows,
            ...(preview.recoverySshBinding ? { recoverySshBinding: preview.recoverySshBinding } : {}),
            nativeReviewRequired: preview.humanReviewRequired === true || preview.branchRelated === true });
    }
    return batches;
}
/** Actively verify absent rows and their executors before omitting them from review. */
async function observeMissingScopeRows(rpc, batch) {
    const consumerRoot = frozenScopeConsumerRoot(batch.consumerRoot);
    if (!batch.rootIdentity || typeof batch.rootIdentity !== 'object')
        throw new Error('删除未发起：缺少冻结的目标根身份。');
    const missing = batch.rows.filter(row => row.missing);
    const results = new Map(missing.map(row => [row.relativePath, { relativePath: row.relativePath, directory: row.directory, state: 'failed' }]));
    if (missing.length) {
        const observationId = 'scope-' + (0, node_crypto_1.randomBytes)(12).toString('hex');
        try {
            const observed = await rpc('files.cleanup.observeBatch', { node: batch.node, consumerRoot, rootIdentity: batch.rootIdentity, observationId, readConcurrency: 1,
                ...(batch.recoverySshBinding ? { expectedRecoverySshBinding: batch.recoverySshBinding } : {}),
                targets: missing.map((row, index) => ({ key: String(index), relativePath: row.relativePath, type: row.type })) });
            if (observed?.ok !== true || observed.observationId !== observationId || observed.capabilities?.batchCleanupObservation !== 1
                || !(0, node_util_1.isDeepStrictEqual)(observed.rootIdentity, batch.rootIdentity) || !Array.isArray(observed.observations))
                throw new Error('缺失目标的查询身份未核实');
            const answers = new Map();
            const duplicates = new Set();
            for (const item of observed.observations) {
                if (typeof item?.key !== 'string')
                    continue;
                if (answers.has(item.key))
                    duplicates.add(item.key);
                else
                    answers.set(item.key, item);
            }
            for (const [index, row] of missing.entries()) {
                const key = String(index), item = answers.get(key);
                if (!duplicates.has(key) && item && item.relativePath === row.relativePath && item.type === row.type && item.status === 'gone'
                    && item.executorsChecked === true && Array.isArray(item.executors) && item.executors.length === 0
                    && (batch.node.kind !== 'local' || item.executorScope === 'local_managed_cleanup_and_pending') && !item.error)
                    results.get(row.relativePath).state = 'completed';
                else {
                    const result = results.get(row.relativePath);
                    if (!duplicates.has(key) && item && item.relativePath === row.relativePath && item.type === row.type
                        && ['present', 'replaced'].includes(item.status) && item.executorsChecked === true && Array.isArray(item.executors)
                        && !item.executors.length && (batch.node.kind !== 'local' || item.executorScope === 'local_managed_cleanup_and_pending') && !item.error)
                        result.observedPresent = true;
                    result.error = '原先不存在的路径现已出现或状态未知，请重新查询；未发送删除';
                }
            }
        }
        catch (error) {
            for (const row of missing)
                results.get(row.relativePath).error = '缺失目标重新查询失败：' + (error instanceof Error ? error.message : String(error));
        }
    }
    return [...results.values()];
}
/** Confirm and execute one frozen batch, then resolve it by active observation without replay. */
async function completeConfirmedScopeDeletion(rpc, batch, report = () => { }, timing = {}) {
    const consumerRoot = frozenScopeConsumerRoot(batch.consumerRoot);
    if (!batch.rootIdentity || typeof batch.rootIdentity !== 'object')
        throw new Error('删除未发起：缺少冻结的目标根身份。');
    const indexes = new Map(batch.rows.map((row, index) => [row, index]));
    const results = new Map(batch.rows.map(row => [row.relativePath, { relativePath: row.relativePath, directory: row.directory, state: 'failed' }]));
    const present = batch.rows.filter(row => !row.missing);
    const missing = batch.rows.filter(row => row.missing);
    for (const outcome of await observeMissingScopeRows(rpc, batch))
        results.set(outcome.relativePath, outcome);
    if (!present.length)
        return [...results.values()];
    if (!timing.observeOnly && missing.some(row => results.get(row.relativePath).state !== 'completed')) {
        for (const row of present)
            results.get(row.relativePath).error = '同批缺失路径已变化或未核实；未发送删除，请重新预览。';
        return [...results.values()];
    }
    const request = { token: batch.token, digest: batch.digest, consumerRoot };
    if (!timing.observeOnly && !timing.humanReviewed)
        throw new Error('永久删除须先完成 SimpleSFTP 的两页路径审核。');
    present.forEach(row => results.get(row.relativePath).state = 'failed');
    let sendError = '';
    try {
        if (!timing.observeOnly)
            await rpc('files.cleanup.execute', { ...request, index: indexes.get(present[0]) });
    }
    catch (error) {
        sendError = error instanceof Error ? error.message : String(error);
        if (error?.sftpNotStarted === true || error?.apiData?.notStarted === true) {
            for (const row of present) {
                const result = results.get(row.relativePath);
                result.error = sendError;
                result.notStarted = true;
            }
            return [...results.values()];
        }
    }
    // The execute response is only transport evidence; one batched active query per round resolves every entry.
    do {
        const snapshot = await rpc('files.cleanup.status', { token: batch.token, consumerRoot })
            .catch(error => ({ statusQueryError: error instanceof Error ? error.message : String(error) }));
        let resolved = 0;
        // Another window may have actively verified and finalized this same request
        // while this caller was waiting. The compact final record has no states array.
        if (snapshot?.token === batch.token && snapshot.digest === batch.digest && snapshot.finalized === true
            && snapshot.batchExecuting === false && !snapshot.statusQueryError
            && (0, node_util_1.isDeepStrictEqual)(snapshot.rootIdentity, batch.rootIdentity) && typeof snapshot.operationId === 'string' && snapshot.operationId
            && endedCleanup(snapshot, batch.node)
            && (snapshot.batchReceipt?.operationId === snapshot.operationId && snapshot.batchReceipt?.action === 'delete-fast' && snapshot.batchReceipt?.phase === 'completed'
                || snapshot.completionProof?.operationId === snapshot.operationId && snapshot.completionProof?.phase === 'inactive'
                    && snapshot.completionProof?.verifiedBy === 'active_absence')) {
            // The compact receipt proves the old executor ended, not that the path
            // has stayed absent since then. Query each frozen path in this round.
            const current = new Map((await observeMissingScopeRows(rpc, { ...batch,
                rows: present.map(row => ({ ...row, missing: true })) })).map(result => [result.relativePath, result]));
            for (const row of present) {
                const result = results.get(row.relativePath);
                const observed = current.get(row.relativePath);
                if (snapshot.targetChanged === true && snapshot.batchReceipt?.exitCode === 0 && (observed?.state === 'completed' || observed?.observedPresent)) {
                    result.state = 'failed';
                    result.error = '目标已变化，原审核失效，请重新预览。';
                    result.executorEnded = true;
                    result.executorExitCode = 0;
                    result.backendOperationId = snapshot.operationId;
                    if (observed?.state === 'completed')
                        result.verifiedAbsent = true;
                    else
                        result.observedPresent = true;
                    continue;
                }
                if (observed?.state !== 'completed') {
                    result.state = observed?.observedPresent ? 'failed' : 'unknown';
                    result.error = observed?.error?.replace('原先不存在的路径现已出现或状态未知', '当前路径已出现或状态未知')
                        || '当前路径状态未核实，请重新查询。';
                    if (observed?.observedPresent && !snapshot.batchExecutorFailed && snapshot.batchReceipt?.exitCode === 0) {
                        result.observedPresent = true;
                        result.executorEnded = true;
                        result.executorExitCode = 0;
                        result.backendOperationId = snapshot.operationId;
                    }
                    continue;
                }
                if (snapshot.batchExecutorFailed) {
                    const failure = snapshot.batchExecutorFailed;
                    result.state = 'failed';
                    result.verifiedAbsent = true;
                    result.executorFailure = failure;
                    result.backendOperationId = snapshot.operationId;
                    if (snapshot.failureLogError)
                        result.failureLogError = true;
                    result.error = '目标已确认不存在，但执行器报告异常：' + String(failure.message || failure.code || '执行失败')
                        + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : '')
                        + (failure.executorOutputError ? '；执行器原始输出查询失败：' + String(failure.executorOutputError.message || failure.executorOutputError.code) : '')
                        + (snapshot.failureLogError ? '；清理执行器原始失败记录未写入操作日志。' : '');
                }
                else {
                    result.state = 'completed';
                    if (snapshot.notStarted === true)
                        result.notStarted = true;
                    delete result.error;
                }
            }
            return [...results.values()];
        }
        if (snapshot && snapshot.token === batch.token && snapshot.digest === batch.digest && (0, node_util_1.isDeepStrictEqual)(snapshot.rootIdentity, batch.rootIdentity)
            && !snapshot.statusQueryError && Array.isArray(snapshot.states)) {
            const failure = snapshot.batchExecutorFailed;
            const stopped = stoppedCleanup(snapshot, batch.node);
            for (const row of present) {
                const index = indexes.get(row);
                const observation = (snapshot.observations || [])[index] || {};
                const state = observation.state || (snapshot.states || [])[index];
                if (state === 'completed' && observedCleanupAbsent(observation) && endedCleanup(snapshot, batch.node) && (!failure || stopped)) {
                    const result = results.get(row.relativePath);
                    if (snapshot.batchExecutorFailed && observation.status === 'gone' && snapshot.operationId) {
                        resolved++;
                        const failure = snapshot.batchExecutorFailed;
                        result.state = 'failed';
                        result.verifiedAbsent = true;
                        result.executorFailure = failure;
                        result.backendOperationId = snapshot.operationId;
                        if (snapshot.failureLogError)
                            result.failureLogError = true;
                        result.error = '目标已确认不存在，但执行器报告异常：' + String(failure.message || failure.code || '执行失败')
                            + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : '')
                            + (failure.executorOutputError ? '；执行器原始输出查询失败：' + String(failure.executorOutputError.message || failure.executorOutputError.code) : '');
                    }
                    else if (snapshot.batchExecutorFailed) {
                        result.state = 'failed';
                        result.error = '执行器报告异常，目标是否不存在尚未核实；请查询原请求。';
                    }
                    else {
                        resolved++;
                        result.state = 'completed';
                        delete result.error;
                    }
                }
                else if (state === 'completed')
                    results.get(row.relativePath).error = '执行器尚未明确结束，目标状态待核实';
                else if (observation.isolationStatus === 'replaced' || observation.status === 'replaced'
                    || snapshot.reviewInvalidated === true && observation.status === 'present') {
                    const result = results.get(row.relativePath);
                    result.error = '目标已变化，原审核失效，请重新预览。';
                    if (!snapshot.batchExecutorFailed && snapshot.batchReceipt?.exitCode === 0 && endedCleanup(snapshot, batch.node)
                        && (observation.isolationStatus === undefined || observation.isolationStatus === 'gone')) {
                        result.state = 'failed';
                        result.observedPresent = true;
                        result.executorEnded = true;
                        result.executorExitCode = 0;
                        result.backendOperationId = snapshot.operationId;
                    }
                }
                else if (state === 'unknown')
                    results.get(row.relativePath).error = '隔离名残留或状态未核实：' + String(observation.isolationStatus || observation.code || 'unknown');
                else if (state)
                    results.get(row.relativePath).error = '回执未核实：' + String(state);
            }
            if (resolved === present.length) {
                try {
                    const final = await rpc('files.cleanup.status', { token: batch.token, backendDigest: batch.digest, consumerRoot, finalizeCompleted: true });
                    if (final?.token !== batch.token || final.digest !== batch.digest || final.finalized !== true || final.batchExecuting !== false || final.statusQueryError || final.targetChanged === true
                        || typeof final.operationId !== 'string' || !final.operationId || !(0, node_util_1.isDeepStrictEqual)(final.rootIdentity, batch.rootIdentity)
                        || !endedCleanup(final, batch.node)
                        || !((final.batchReceipt?.operationId === final.operationId && final.batchReceipt?.action === 'delete-fast' && final.batchReceipt?.phase === 'completed')
                            || (final.completionProof?.operationId === final.operationId && final.completionProof?.phase === 'inactive'
                                && final.completionProof?.verifiedBy === 'active_absence')))
                        throw new Error('清理记录身份或终态未核实');
                    if (snapshot.batchExecutorFailed || final.batchExecutorFailed) {
                        const failure = snapshot.batchExecutorFailed || final.batchExecutorFailed;
                        for (const row of present) {
                            const result = results.get(row.relativePath);
                            result.state = 'failed';
                            result.verifiedAbsent = true;
                            result.executorFailure = failure;
                            result.backendOperationId = final.operationId;
                            if (snapshot.failureLogError || final.failureLogError)
                                result.failureLogError = true;
                            result.error = '目标已确认不存在，但执行器报告异常：' + String(failure.message || failure.code || '执行失败')
                                + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : '')
                                + (failure.executorOutputError ? '；执行器原始输出查询失败：' + String(failure.executorOutputError.message || failure.executorOutputError.code) : '')
                                + (final.failureLogError ? '；' + (final.failureLogError === true ? '清理执行器原始失败记录未写入操作日志。' : String(final.failureLogError)) : '');
                        }
                    }
                    else if (final.notStarted === true)
                        for (const row of present)
                            results.get(row.relativePath).notStarted = true;
                }
                catch (error) {
                    for (const row of present) {
                        const result = results.get(row.relativePath);
                        result.state = 'unknown';
                        result.error = '先前观察目标不存在，但清理记录收敛未确认；请查询原请求和当前路径，不要重复删除：' + (error instanceof Error ? error.message : String(error));
                    }
                }
                return [...results.values()];
            }
            if (stopped) {
                const failure = snapshot.batchExecutorFailed;
                for (const row of present)
                    if (results.get(row.relativePath).state !== 'completed' && !results.get(row.relativePath).verifiedAbsent)
                        results.get(row.relativePath).error = '执行器已退出：' + String(failure.message || failure.code || '执行失败')
                            + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : '');
                return [...results.values()];
            }
            if (snapshot.batchExecuting)
                report('批量删除仍在服务器处理中；请稍后查询原请求，不会重复发送');
            break;
        }
        else {
            const reason = snapshot?.statusQueryError ? String(snapshot.statusQueryError) : snapshot ? '清理状态身份不匹配或响应不完整' : '清理状态查询失败';
            for (const row of present)
                if (results.get(row.relativePath).state !== 'completed')
                    results.get(row.relativePath).error = reason;
            break;
        }
    } while (false);
    for (const row of present) {
        const result = results.get(row.relativePath);
        if (result.state !== 'completed' && !result.executorEnded) {
            result.state = 'unknown';
            result.error = (result.error || '回执未核实') + (sendError ? '；执行请求回执丢失：' + sendError : '') + '；不会自动重发，请刷新实际状态后由你决定是否继续';
        }
    }
    return [...results.values()];
}
/** Review the exact path and resolve the background request by active observation. */
async function deleteConfirmedScopeCopy(rpc, node, relativePath, directory, consumerRootInput, report = () => { }, timing = {}) {
    const consumerRoot = frozenScopeConsumerRoot(consumerRootInput);
    const call = async (method, params) => {
        for (let attempt = 0;; attempt++) {
            report(`正在执行 ${method}：${relativePath}`);
            try {
                return await rpc(method, params);
            }
            catch (error) {
                const detail = error?.message || String(error);
                // Only retire and repeat a read whose evidence was invalidated. Never replay
                // previews, confirmations, execute/check requests, or a changed connection.
                const invalidated = method === 'files.cleanup.inspect' && /\bFILE_INDEX_INVALIDATED_DURING_READ\b/.test(detail);
                if (!invalidated || attempt >= 2)
                    throw Object.assign(new Error(`${method}：${detail}${invalidated ? '；三次实时读取期间状态持续变化，本轮尚未核实，不会自动重复删除。' : ''}`), { apiCode: error?.apiCode, apiData: error?.apiData, sftpNotStarted: error?.sftpNotStarted });
                report(`文件状态同时发生变化，正在重新读取并核实 ${relativePath}（${attempt + 2}/3）`);
                await (timing.wait || (() => new Promise(resolve => setTimeout(resolve, 250))))();
            }
        }
    };
    const target = { relativePath, type: directory ? 'directory' : 'file' };
    const expectedPath = node.kind === 'local' ? path.resolve(node.root, ...relativePath.split('/')) : path.posix.resolve(node.root, relativePath);
    const samePath = (left, right) => typeof left === 'string' && (node.kind === 'local'
        ? path.isAbsolute(left) && (process.platform === 'win32' ? path.resolve(left).toLowerCase() === right.toLowerCase() : path.resolve(left) === right)
        : left === right);
    const validPresence = (result) => result?.ok === true && result.executorsChecked === true && Array.isArray(result.executors)
        && (node.kind !== 'local' || result.executorScope === 'local_managed_cleanup_and_pending')
        && samePath(result.rootIdentity?.path, node.kind === 'local' ? path.resolve(node.root) : path.posix.resolve(node.root))
        && samePath(result.target?.absolutePath, expectedPath) && result.target?.type === target.type;
    const refreshDeletedTarget = async () => {
        const observed = await call('files.cleanup.inspect', { node, target, presenceOnly: true, allowMissing: true, observeExecutors: true, consumerRoot });
        if (!validPresence(observed) || observed.executors.length || observed.target?.missing !== true)
            throw new Error('删除后的文件状态未核实：目标仍存在、已重新创建或查询未完成；请刷新，不会自动重复删除。');
    };
    const presence = await call('files.cleanup.inspect', { node, target, presenceOnly: true, allowMissing: true, observeExecutors: true, consumerRoot });
    if (!validPresence(presence))
        throw new Error('删除查询失败：未取得实际文件和清理窗口状态。');
    if (presence.executors.length)
        throw new Error('对应清理窗口仍在处理；请刷新文件列表，不重复删除。');
    if (presence.target?.missing === true)
        return;
    const batches = await previewConfirmedScopeDeletion(call, node, [{ relativePath, directory }], consumerRoot, report);
    const batch = batches[0];
    if (batch.rows[0].missing) {
        const result = await observeMissingScopeRows(call, batch);
        if (result[0]?.state !== 'completed')
            throw new Error(result[0]?.error || '删除目标状态未核实。');
        await refreshDeletedTarget();
        return;
    }
    if (!await reviewBranchCleanupBatches(call, batches))
        throw new Error('永久删除审核已取消，未发送删除。');
    const outcomes = await completeConfirmedScopeDeletion(call, batch, report, { ...timing, humanReviewed: true });
    if (outcomes[0]?.state !== 'completed')
        throw new Error(outcomes[0]?.error || '删除结果未核实，请查询原请求。');
    await refreshDeletedTarget();
}
