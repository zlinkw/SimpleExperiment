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
exports.mcpOperations = mcpOperations;
exports.chatConfirmations = chatConfirmations;
exports.mcpGateway = mcpGateway;
exports.manageAiAuthorization = manageAiAuthorization;
exports.registerMcpFromPanel = registerMcpFromPanel;
const nativeVscode = __importStar(require("vscode"));
const WorkerProjectPaths_1 = require("../tunnel/WorkerProjectPaths");
const ConfirmationWindow_1 = require("../mcp/ConfirmationWindow");
const ChatConfirmations_1 = require("../mcp/ChatConfirmations");
const vscode = (0, ConfirmationWindow_1.withChatConfirmation)(nativeVscode);
const path = __importStar(require("node:path"));
const fs = __importStar(require("node:fs/promises"));
const ProjectGateway_1 = require("../mcp/ProjectGateway");
const ProjectOperations_1 = require("../mcp/ProjectOperations");
const SftpCleanupReview_1 = require("./SftpCleanupReview");
const ProjectAuthorization_1 = require("../mcp/ProjectAuthorization");
const Invocation_1 = require("../mcp/Invocation");
const node_util_1 = require("node:util");
const SshTransportIdentity_1 = require("../tunnel/SshTransportIdentity");
const McpRegistration_1 = require("../features/McpRegistration");
const SyncScopeDelete_1 = require("../features/SyncScopeDelete");
function currentWorkers(host, includeDisabled = false, configurationOnly = false) {
    host.refreshSharedConnectionSettings();
    // Configuration tools can repair a path that cannot describe a remote transfer root.
    // Keep the local-only edit bound to the existing Worker identity, without granting a remote target.
    const targets = configurationOnly ? host.enabledWorkerConfigs().map((worker) => worker.agentProjectDir && !(0, WorkerProjectPaths_1.workerProjectPathIssue)(worker)
        ? host.workerCodeSyncTarget(worker)
        : { id: worker.id, host: worker.workerHost || worker.hubHost || worker.transferHost || "",
            port: worker.workerSshPort || worker.hubSshPort || 22, user: worker.workerUser || worker.hubUser || "", remotePath: "" })
        : host.workerCodeSyncTargets();
    const enabled = targets.map((worker) => ({ id: worker.id, host: worker.host,
        port: worker.port, user: worker.user, projectRoot: worker.remotePath }));
    if (!includeDisabled)
        return enabled;
    const disabled = host.setupConfig.workerTunnels.filter((worker) => worker.enabled === false).map((worker) => ({
        ...worker, host: worker.workerHost || worker.hubHost || worker.transferHost || "", port: worker.workerSshPort || worker.hubSshPort || 22,
        user: worker.workerUser || worker.hubUser || "", projectRoot: worker.agentProjectDir || "",
    }));
    return [...enabled, ...disabled];
}
function mcpOperations(host) {
    return host.projectMcpOperations ||= new ProjectOperations_1.ProjectMcpOperations({
        root: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "", gateway: () => mcpGateway(host),
        records: () => host.localOperations, changed: () => { host.markLocalOperationsDirty(); host.postState(); },
        flushReceipts: async () => {
            // A write already finishing may have captured a snapshot before this receipt.
            const context = host.captureProjectContext();
            if (host.localOperationsPersistPromise)
                await host.localOperationsPersistPromise;
            if (!host.projectContextIsCurrent(context))
                throw Error("MCP_WORKSPACE_CHANGED");
            await host.persistProjectLocalOperationsState();
            if (!host.projectContextIsCurrent(context))
                throw Error("MCP_WORKSPACE_CHANGED");
        }, confirmations: chatConfirmations(host),
    });
}
function chatConfirmations(host) {
    if (host.chatConfirmations)
        return host.chatConfirmations;
    const broker = new ChatConfirmations_1.ChatConfirmations({
        root: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "",
        get: () => !!vscode.workspace.workspaceFolders?.[0]?.uri.fsPath && host.context.workspaceState.get(ChatConfirmations_1.CHAT_CONFIRMATION_KEY)?.workspace === vscode.workspace.workspaceFolders[0].uri.fsPath,
        set: enabled => host.context.workspaceState.update(ChatConfirmations_1.CHAT_CONFIRMATION_KEY, enabled ? { workspace: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath } : undefined), changed: () => host.postState(),
    });
    host.context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => broker.cancelPending("MCP_WORKSPACE_CHANGED")));
    host.context.subscriptions.push({ dispose: () => broker.cancelPending("MCP_HOST_CLOSED") });
    host.chatConfirmations = broker;
    return broker;
}
function chatConfirmationMethods(host) {
    const broker = chatConfirmations(host);
    return {
        "mcp.confirmations.status": () => broker.status(),
        "mcp.confirmations.enable": () => broker.enable(),
        "mcp.confirmations.disable": async () => { await broker.setEnabled(false); return broker.status(); },
        "mcp.confirmations.respond": () => { throw Error("MCP_CLIENT_HUMAN_CONFIRMATION_REQUIRED"); },
        "mcp.cleanup.review": async (args) => {
            if (!(0, ChatConfirmations_1.chatConfirmationActive)() || !broker.enabled())
                throw Error("MCP_CHAT_CONFIRMATION_DISABLED");
            const cleanup = host.planCleanupHost(), owner = host.captureProjectContext();
            const assertCurrent = () => { (0, ChatConfirmations_1.assertChatConfirmationCurrent)(); owner.signal?.throwIfAborted(); if (!host.projectContextIsCurrent(owner))
                throw Error("MCP_WORKSPACE_CHANGED"); };
            Object.defineProperty(assertCurrent, "signal", { value: owner.signal });
            const preview = await cleanup.service.pendingPreview(args.token, args.digest);
            assertCurrent();
            if (preview.action !== "delete") {
                const reply = await (0, ChatConfirmations_1.requestChatConfirmation)({ kind: "paths", title: `确认 ${preview.action} 精确路径`,
                    exactTargets: preview.rows.map((row) => ({ node: row.node, path: row.absolutePath, type: row.type, destination: row.destination, disposition: row.disposition })) });
                if (reply?.decision !== "confirm")
                    return { cancelled: true };
            }
            else if (!cleanup.service.needsNativeReview(preview))
                throw Error("HUMAN_REVIEW_REQUIRED");
            assertCurrent();
            return cleanup.service.confirm({ token: preview.token, digest: preview.digest, phase: 1, confirm: true,
                exactTargets: preview.rows.filter((row) => row.disposition === preview.action).map((row) => row.node.id + ":" + row.absolutePath) }, assertCurrent);
        },
        "mcp.authorization.manage": async (args) => {
            if (!broker.enabled())
                throw Error("MCP_CHAT_CONFIRMATION_DISABLED");
            const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "";
            const reply = await (0, ChatConfirmations_1.requestChatConfirmation)({ kind: "authorization", title: args.action === "grant" ? "授权当前项目的 AI 写操作" : "撤销当前项目的 AI 写操作授权",
                detail: `${root}\n权限：实验、同步、Agent、配置、结果。永久删除仍需要两次精确确认。`, action: args.action });
            if (reply?.decision === "confirm") {
                if (!broker.enabled() || root !== vscode.workspace.workspaceFolders?.[0]?.uri.fsPath)
                    throw Error("MCP_AUTHORIZATION_CONTEXT_CHANGED");
                await host.context.workspaceState.update(ProjectAuthorization_1.AUTHORIZATION_KEY, args.action === "grant" ? (0, ProjectAuthorization_1.createProjectAuthorization)(root) : undefined);
            }
            return { workspace: root, authorization: host.context.workspaceState.get(ProjectAuthorization_1.AUTHORIZATION_KEY) || null, cancelled: reply?.decision !== "confirm" };
        },
    };
}
function mcpGateway(host) {
    const scopedFileCall = async (method, args, assertReview) => {
        assertReview?.();
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "";
        const worker = args.workerId && currentWorkers(host).find(row => row.id === args.workerId);
        let node = args.location === "local" ? { id: "local", kind: "local", root }
            : worker ? { id: worker.id, kind: "remote", root: worker.projectRoot, host: worker.host, port: worker.port, user: worker.user } : undefined;
        let frozenRecovery;
        if (!node)
            throw Error("MCP_FILE_NODE_REQUIRED");
        const { location, workerId, ...params } = args;
        if (method === "files.cleanup.observeBatch" && Array.isArray(params.targets) && params.targets.some(target => target?.key === undefined)) {
            const supplied = new Set(params.targets.map(target => target?.key));
            let nextKey = 0;
            params.targets = params.targets.map(target => {
                if (!target || target.key !== undefined)
                    return target;
                while (supplied.has(String(nextKey)))
                    nextKey++;
                return { ...target, key: String(nextKey++) };
            });
        }
        if (method === "files.cleanup.preview" && params.action === "delete" && worker) {
            let registeredBranch = false;
            try {
                const service = host.branchProjectService();
                const registrationId = service.registeredRootId(root);
                registeredBranch = Boolean(registrationId && service.registeredBranch(registrationId));
            }
            catch {
                registeredBranch = true;
            } // Unknown association still freezes the selected SSH endpoint.
            if (registeredBranch) {
                const binding = await (0, SshTransportIdentity_1.resolveOpenSshBinding)({ host: worker.host, user: worker.user, port: worker.port });
                if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "")
                    || !(0, node_util_1.isDeepStrictEqual)(worker, currentWorkers(host).find(row => row.id === worker.id)))
                    throw Error("MCP_WORKER_TARGET_CHANGED");
                node = { ...node, user: binding.user, port: binding.port, sshBinding: binding };
            }
        }
        if (params.token) {
            const existing = await host.simpleSftpApiCall("files.cleanup.status", { token: params.token, consumerRoot: root });
            assertReview?.();
            if (worker && existing.node?.sshBinding) {
                const binding = existing.node.sshBinding;
                if (binding.alias !== worker.host || String(binding.requestedUser || "") !== String(worker.user || "")
                    || Number(binding.requestedPort) !== Number(worker.port || 22))
                    throw Error("MCP_WORKER_TARGET_CHANGED");
                await (0, SshTransportIdentity_1.assertOpenSshBinding)(binding);
                node = { ...node, user: binding.user, port: binding.port, sshBinding: binding };
            }
            if (worker && existing.recoverySshBinding && !existing.node?.sshBinding) {
                const binding = existing.recoverySshBinding;
                if (binding.alias !== worker.host || String(binding.requestedUser || "") !== String(worker.user || "")
                    || Number(binding.requestedPort) !== Number(worker.port || 22))
                    throw Error("MCP_WORKER_TARGET_CHANGED");
                await (0, SshTransportIdentity_1.assertOpenSshBinding)(binding);
                frozenRecovery = binding;
            }
            if (["id", "kind", "root", "host", "port", "user"].some(key => String(existing.node?.[key] ?? "") !== String(node[key] ?? "")))
                throw Error("MCP_FILE_NODE_CHANGED");
        }
        if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ""))
            throw Error("MCP_WORKSPACE_CHANGED");
        if (worker && !(0, node_util_1.isDeepStrictEqual)(worker, currentWorkers(host).find(row => row.id === worker.id)))
            throw Error("MCP_WORKER_TARGET_CHANGED");
        if (["files.cleanup.execute", "files.cleanup.settle"].includes(method))
            Invocation_1.mcpInvocation.getStore()?.permission("sync");
        assertReview?.();
        let result = await host.simpleSftpApiCall(method, { ...params, node, consumerRoot: root,
            ...(method === "files.cleanup.observeBatch" && params.readConcurrency === undefined ? { readConcurrency: 1 } : {}),
            ...(method === "files.cleanup.observeBatch" && frozenRecovery ? { expectedRecoverySshBinding: frozenRecovery } : {}),
            ...(method === "files.cleanup.preview" && params.action === "delete" ? { authorizationMode: "confirmed_paths" } : {}) });
        assertReview?.();
        if (method === "files.cleanup.preview" && params.action === "delete" && node.kind === "local"
            && (result?.registryReview?.kind === "branch" || result?.registryReview?.related === true)
            && result.targets?.some((target) => !target.missing)) {
            const bound = await host.simpleSftpApiCall("files.branchRoot.bindLocalControl", { token: result.token, digest: result.digest, consumerRoot: root });
            if (bound?.ok !== true || bound.token !== result.token || typeof bound.digest !== "string")
                throw Error("CONTROL_ROOT_UNVERIFIED");
            if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ""))
                throw Error("MCP_WORKSPACE_CHANGED");
            result = { ...result, digest: bound.digest, safety: bound.safety };
        }
        if (method === "files.cleanup.preview" && params.action === "delete" && worker
            && (result?.registryReview?.kind === "branch" || result?.registryReview?.related === true)
            && result.targets?.some((target) => !target.missing)) {
            const binding = node.sshBinding || result.recoverySshBinding;
            if (!binding)
                throw Error("SSH_BINDING_UNVERIFIED");
            await (0, SshTransportIdentity_1.assertOpenSshBinding)(binding);
            if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "")
                || !(0, node_util_1.isDeepStrictEqual)(worker, currentWorkers(host).find(row => row.id === worker.id)))
                throw Error("MCP_WORKER_TARGET_CHANGED");
            const roots = result?.registryReview?.allowedStateRoots;
            if (result?.registryReview?.kind !== "branch" || !Array.isArray(roots) || roots.length !== 1
                || !Array.isArray(result.registryReview.requiredProtectedPaths))
                throw Error("CONTROL_ROOT_UNVERIFIED");
            const bound = await host.simpleSftpApiCall("files.branchRoot.bindControl", { token: result.token, digest: result.digest,
                consumerRoot: root, control: { targets: [node.root], focusTarget: node.root, stateRoot: roots[0],
                    protectedPaths: result.registryReview.requiredProtectedPaths } });
            if (bound?.ok !== true || bound.token !== result.token || typeof bound.digest !== "string"
                || !(0, node_util_1.isDeepStrictEqual)(bound.node?.sshBinding, binding))
                throw Error("CONTROL_ROOT_UNVERIFIED");
            if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "")
                || !(0, node_util_1.isDeepStrictEqual)(worker, currentWorkers(host).find(row => row.id === worker.id)))
                throw Error("MCP_WORKER_TARGET_CHANGED");
            node = bound.node;
            const { recoverySshBinding: _recovery, ...resultView } = result;
            result = { ...resultView, node, digest: bound.digest, safety: bound.safety };
        }
        if (method === "files.cleanup.status" && result?.action === "delete" && result.authorizationMode === "confirmed_paths"
            && result.batchExecuting === false && !result.statusQueryError && Array.isArray(result.targets)
            && ["id", "kind", "root", "host", "port", "user"].every(key => String(result.node?.[key] ?? "") === String(node[key] ?? ""))
            && result.targets.some((target) => !target.missing || target.retiredAbsent === true)
            && result.targets.every((target, i) => target.missing || result.observations?.[i]?.state === "completed")) {
            try {
                assertReview?.();
                if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ""))
                    throw Error("MCP_WORKSPACE_CHANGED");
                if (worker && !(0, node_util_1.isDeepStrictEqual)(worker, currentWorkers(host).find(row => row.id === worker.id)))
                    throw Error("MCP_WORKER_TARGET_CHANGED");
                const final = await host.simpleSftpApiCall("files.cleanup.status", { token: result.token, backendDigest: result.digest,
                    consumerRoot: root, finalizeCompleted: true });
                if (final?.targetChanged === true && final.token === result.token && final.digest === result.digest
                    && typeof final.operationId === "string" && final.operationId && final.operationId === result.operationId
                    && result.rootIdentity && (0, node_util_1.isDeepStrictEqual)(final.rootIdentity, result.rootIdentity)
                    && ((0, node_util_1.isDeepStrictEqual)(final.node, result.node) || (0, node_util_1.isDeepStrictEqual)(final.node, (({ sshBinding: _binding, ...identity }) => identity)(result.node)))
                    && final.finalized === true && final.batchExecuting === false && !final.statusQueryError
                    && final.batchReceipt?.operationId === final.operationId && final.batchReceipt?.action === "delete-fast"
                    && final.batchReceipt?.phase === "completed" && final.batchReceipt?.exitCode === 0) {
                    result.targetChanged = true;
                    result.observations = (result.observations || []).map((observation) => ({ ...observation, state: "unknown", code: "SOURCE_RECREATED_OR_CHANGED" }));
                    result.states = result.targets.map(() => "unknown");
                    throw Error("SOURCE_RECREATED_OR_CHANGED");
                }
                if (final?.token !== result.token || final.digest !== result.digest || final.finalized !== true || final.targetChanged === true || final.batchExecuting !== false || final.statusQueryError
                    || !(0, SyncScopeDelete_1.endedCleanup)(final, result.node)
                    || typeof final.operationId !== "string" || !final.operationId || final.operationId !== result.operationId
                    || !((final.batchReceipt?.operationId === final.operationId && final.batchReceipt?.action === "delete-fast" && final.batchReceipt?.phase === "completed")
                        || (final.completionProof?.operationId === final.operationId && final.completionProof?.phase === "inactive"
                            && final.completionProof?.verifiedBy === "active_absence")) || !result.rootIdentity || !(0, node_util_1.isDeepStrictEqual)(final.rootIdentity, result.rootIdentity)
                    || !((0, node_util_1.isDeepStrictEqual)(final.node, result.node) || (0, node_util_1.isDeepStrictEqual)(final.node, (({ sshBinding: _binding, ...identity }) => identity)(result.node))))
                    throw Error("CLEANUP_FINALIZATION_UNVERIFIED");
                result = { ...final, ...(result.batchExecutorFailed ? { batchExecutorFailed: result.batchExecutorFailed } : {}),
                    ...(result.failureLogError || final.failureLogError ? { failureLogError: result.failureLogError || "清理执行器原始失败记录未写入操作日志。" } : {}) };
            }
            catch (error) {
                result.finalizationError = String(error?.message || error);
                result.observations = (result.observations || []).map((observation) => ({ ...observation, state: "unknown",
                    code: result.targetChanged ? "SOURCE_RECREATED_OR_CHANGED" : "CLEANUP_FINALIZATION_UNVERIFIED" }));
                result.states = result.targets.map(() => "unknown");
            }
        }
        if (method === "files.cleanup.status" && result?.statusQueryError) {
            if (Array.isArray(result.observations))
                result.observations = result.observations.map((observation) => ({ ...observation, state: "unknown", code: "CLEANUP_STATUS_UNVERIFIED" }));
            if (Array.isArray(result.states))
                result.states = result.states.map(() => "unknown");
        }
        if (method === "files.cleanup.status" && result?.batchExecutorFailed && result.token && result.operationId) {
            const key = String(result.token) + ":" + String(result.operationId);
            const logged = host.mcpCleanupFailureLogs ||= new Set();
            let logError = "";
            if (!logged.has(key)) {
                logError = host.reportScopeCleanupFailure(result.token, result.node?.id || result.node?.kind || "节点", result.operationId, result.batchExecutorFailed);
                if (!logError)
                    logged.add(key);
            }
            const failure = result.batchExecutorFailed;
            const settled = result.batchExecuting === false && (failure.notStarted === true || Number.isInteger(failure.exitCode)
                && (result.node?.kind === "local" && failure.endProof === "local_managed_exit"
                    || result.node?.kind === "remote" && failure.endProof === "remote_window_exit"));
            result = { ...result, executionOutcome: settled ? "failed" : "unknown", ...(logError ? { executionFailureLogError: logError } : {}) };
        }
        if (method === "files.cleanup.status" && (result?.executorFailure || result?.parentExecutorFailed
            || result?.isolatedDelete?.executorFailure || result?.isolatedDelete?.error)) {
            const failure = result.executorFailure || result.parentExecutorFailed || result.isolatedDelete?.executorFailure || result.isolatedDelete?.error;
            const endProof = failure.endProof || result.isolatedDelete?.endProof;
            const stopped = failure.notStarted === true || Number.isInteger(failure.exitCode)
                && (result.node?.kind === "local" && endProof === "local_managed_exit"
                    || result.node?.kind === "remote" && endProof === "remote_window_exit");
            result = { ...result, executionOutcome: stopped ? "failed" : "unknown" };
        }
        if (result?.failureLogError === true)
            result = { ...result, failureLogError: "清理执行器原始失败记录未写入操作日志。" };
        if (result?.node?.sshBinding) {
            const { sshBinding: _binding, ...nodeView } = result.node;
            result = { ...result, node: nodeView };
        }
        if (result?.recoverySshBinding) {
            const { recoverySshBinding: _binding, ...view } = result;
            result = view;
        }
        if (result?.controlSpec)
            result = { ...result, controlSpec: { bound: true } };
        if (result?.localControlSpec)
            result = { ...result, localControlSpec: { bound: true } };
        assertReview?.();
        return result;
    };
    return new ProjectGateway_1.ProjectGateway({ root: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "",
        captureQueryContext: () => {
            const owner = host.captureProjectContext();
            return { signal: owner.signal, assertCurrent: () => {
                    owner.signal.throwIfAborted();
                    if (!host.projectContextIsCurrent(owner))
                        throw Error("MCP_WORKSPACE_CHANGED");
                } };
        },
        workers: (includeDisabled, configurationOnly) => currentWorkers(host, includeDisabled, configurationOnly), store: host.context.workspaceState,
        methods: () => ({ ...host.createLocalApiMethods(), ...chatConfirmationMethods(host), ...host.experimentCodex?.methods }),
        reviewFiles: async (args) => {
            const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "";
            const owner = host.captureProjectContext();
            const worker = args.workerId ? currentWorkers(host).find(row => row.id === args.workerId) : undefined;
            const assertCurrent = () => {
                owner.signal?.throwIfAborted();
                if (!host.projectContextIsCurrent(owner))
                    throw Error("MCP_WORKSPACE_CHANGED");
                if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ""))
                    throw Error("MCP_WORKSPACE_CHANGED");
                if (worker && !(0, node_util_1.isDeepStrictEqual)(worker, currentWorkers(host).find(row => row.id === worker.id)))
                    throw Error("MCP_WORKER_TARGET_CHANGED");
            };
            const preview = await scopedFileCall("files.cleanup.status", args, assertCurrent);
            assertCurrent();
            if (preview?.finalized || preview?.isolatedFinalized || !Array.isArray(preview?.targets))
                throw Error("CLEANUP_ALREADY_FINALIZED");
            if (preview.retiredAfterFailure || preview.batchExecutorFailed)
                throw Error("原执行器已失败，请重新预览剩余目标并确认。");
            if (preview.action === "delete" && preview.confirmations === 0 && preview.batchExecuting === false
                && preview.targets.length && preview.targets.every((target) => target.missing === true)) {
                if (!Array.isArray(preview.states) || preview.states.some((state) => state !== "absent"))
                    throw Error("CLEANUP_ABSENCE_UNVERIFIED");
                const targets = preview.targets.map((target, index) => ({ key: String(index), relativePath: target.relativePath, type: target.type }));
                const observationId = `mcp-absent-${Date.now()}`;
                const observed = await scopedFileCall("files.cleanup.observeBatch", { ...args, targets, rootIdentity: preview.rootIdentity,
                    observationId, readConcurrency: 1 }, assertCurrent);
                if (observed?.ok !== true || observed.observationId !== observationId || observed.capabilities?.batchCleanupObservation !== 1
                    || !(0, node_util_1.isDeepStrictEqual)(observed.rootIdentity, preview.rootIdentity)
                    || !Array.isArray(observed.observations) || observed.observations.length !== targets.length
                    || observed.observations.some((item, index) => item.key !== targets[index].key
                        || item.relativePath !== targets[index].relativePath || item.type !== targets[index].type || item.status !== "gone" || item.error
                        || item.executorsChecked !== true || !Array.isArray(item.executors) || item.executors.length
                        || preview.node?.kind === "local" && item.executorScope !== "local_managed_cleanup_and_pending"))
                    throw Error("CLEANUP_ABSENCE_UNVERIFIED");
                const current = await scopedFileCall("files.cleanup.status", args, assertCurrent);
                if (current?.digest !== preview.digest || current.confirmations !== 0 || current.batchExecuting !== false
                    || current.batchExecutorFailed || !Array.isArray(current.states) || current.states.some((state) => state !== "absent"))
                    throw Error("CLEANUP_ABSENCE_UNVERIFIED");
                assertCurrent();
                return { requiresUserAction: false, state: "absent", token: preview.token, digest: preview.digest };
            }
            if (preview.action === "delete") {
                const abort = new AbortController();
                const subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => {
                    try {
                        assertCurrent();
                    }
                    catch (error) {
                        abort.abort(error);
                    }
                });
                let reviewId, awaiting = false;
                const remember = (result) => {
                    if (typeof result?.reviewId === "string" && /^[a-f0-9]{32}$/.test(result.reviewId))
                        reviewId = result.reviewId;
                };
                try {
                    assertCurrent();
                    awaiting = true;
                    const result = await host.simpleSftpApiCall("files.branchCleanup.review", { signal: abort.signal,
                        requests: [{ token: preview.token, digest: preview.digest, consumerRoot: root }] }, 0, undefined, undefined, assertCurrent, undefined, undefined, true, remember);
                    awaiting = false;
                    remember(result);
                    if (result?.ok === true && !reviewId)
                        throw Error("原生审核身份未核实，撤销未确认。");
                    abort.signal.throwIfAborted();
                    assertCurrent();
                    if (result?.cancelled === true)
                        return { cancelled: true, token: preview.token, digest: preview.digest };
                    if (result?.ok !== true || result.reviewed !== 1 || !Array.isArray(result.rejected) || result.rejected.length)
                        throw Error("CLEANUP_REVIEW_UNVERIFIED");
                    return { requiresUserAction: false, token: preview.token, digest: preview.digest, requiredConfirmations: 2, nextTool: "file_cleanup_status" };
                }
                catch (error) {
                    let message = String(error?.message || error);
                    if (reviewId) {
                        try {
                            const result = await host.simpleSftpApiCall("files.cleanup.cancelReview", { token: preview.token, digest: preview.digest, consumerRoot: root, reviewId }, 0);
                            if (result?.ok !== true || result.token !== preview.token || result.reviewId !== reviewId
                                || !["invalidated", "already_invalidated"].includes(result.state))
                                throw Error("撤销结果未核实");
                        }
                        catch (cancelError) {
                            message += "；原生审核撤销未确认：" + String(cancelError?.message || cancelError);
                        }
                    }
                    else if (awaiting && error?.sftpNotStarted !== true)
                        message += "；原生审核回执未知，撤销未确认。";
                    throw Error(message);
                }
                finally {
                    subscription.dispose();
                }
            }
            assertCurrent();
            if ((0, ChatConfirmations_1.chatConfirmationActive)()) {
                const reply = await (0, ChatConfirmations_1.requestChatConfirmation)({ kind: "paths", title: `确认 ${preview.action} 精确路径`,
                    exactTargets: preview.targets.map((target) => ({ node: preview.node, path: target.absolutePath,
                        destination: (0, SftpCleanupReview_1.sftpReviewDestination)(preview.node, target.destination), type: target.type, missing: !!target.missing })) });
                if (reply?.decision !== "confirm")
                    return { cancelled: true, token: preview.token, digest: preview.digest };
                assertCurrent();
                (0, ChatConfirmations_1.assertChatConfirmationCurrent)();
                await scopedFileCall("files.cleanup.confirm", { ...args, token: preview.token, digest: preview.digest, phase: 1, confirm: true,
                    exactTargets: preview.targets.filter((target) => !target.missing).map((target) => target.absolutePath) }, assertCurrent);
                return { requiresUserAction: false, token: preview.token, digest: preview.digest, requiredConfirmations: 1, nextTool: "file_cleanup_status" };
            }
            (0, SftpCleanupReview_1.openSftpCleanupReview)(root, preview, (method, params) => scopedFileCall(method, { ...args, ...params }, assertCurrent));
            return { requiresUserAction: true, token: preview.token, digest: preview.digest, requiredConfirmations: preview.action === "delete" ? 2 : 1, nextTool: "file_cleanup_status" };
        },
        approve: async (tool, args) => {
            const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
            const result = await vscode.window.showWarningMessage(tool.description, { modal: true, detail: `${root}\n${JSON.stringify(args, null, 2)}` }, "确认执行");
            if (root !== vscode.workspace.workspaceFolders?.[0]?.uri.fsPath)
                throw Error("MCP_WORKSPACE_CHANGED");
            return result === "确认执行";
        },
        sftp: {
            methods: async () => (await host.readSimpleSftpCapabilities()).methods,
            uploadFilesCreateOnly: async () => (await host.simpleSftpCapability("upload.files")).methodOptions?.["upload.files"]?.createOnly === 1,
            call: async (method, args) => {
                if (method.startsWith("files.cleanup."))
                    return scopedFileCall(method, args);
                const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "";
                const owner = host.captureProjectContext(), client = host.client;
                const { workerId, sourceWorkerId, destinationWorkerId, ...params } = args;
                const scopedInventory = method === "sync.projectInventory" && Array.isArray(params.paths) && params.paths.length > 0
                    && params.paths.every((value) => typeof value === "string" && !value.startsWith("/") && !value.includes("\\")
                        && value.split("/").every(part => part && part !== "." && part !== ".."));
                if (method === "sync.projectInventory" && params.includeHashes === true && !scopedInventory)
                    throw Error("MCP_HASH_PATHS_REQUIRED: 请指定要核验内容的项目内路径。");
                if (method === "sync.downloadPaths" && (!params.paths.length || params.paths.some((value) => {
                    const raw = value.trim().replace(/\\/g, "/");
                    const normalized = path.posix.normalize(raw).replace(/\/+$/, "");
                    return !raw || raw.startsWith("/") || /^[A-Za-z]:/.test(raw) || normalized === "." || normalized === "" || normalized === ".." || normalized.startsWith("../");
                })))
                    throw Error("MCP_PROJECT_PATH_REQUIRED: 请指定项目内相对文件或子目录，不能选择项目根或越界路径。");
                const target = (id) => {
                    const row = host.workerCodeSyncTargets().find((worker) => worker.id === id);
                    if (!row)
                        throw Error("MCP_WORKER_UNKNOWN: " + id);
                    return host.sftpServerOptions(row);
                };
                const boundTargets = [workerId, sourceWorkerId, destinationWorkerId].filter(Boolean)
                    .map((id) => ({ id, options: structuredClone(target(id)) }));
                let assertRuntimeInventory;
                const assertIdentity = () => {
                    owner.signal?.throwIfAborted();
                    if (!host.projectContextIsCurrent(owner) || host.client !== client || root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ""))
                        throw Error("MCP_WORKSPACE_CHANGED");
                    for (const item of boundTargets)
                        if (!(0, node_util_1.isDeepStrictEqual)(item.options, target(item.id)))
                            throw Error("MCP_WORKER_TARGET_CHANGED");
                    assertRuntimeInventory?.();
                };
                const assertCurrent = () => {
                    assertIdentity();
                    if (Invocation_1.mcpInvocation.getStore())
                        Invocation_1.mcpInvocation.getStore()?.permission("sync");
                };
                const request = { ...params, localPath: root, localBase: root,
                    ...(method === "sync.projectInventory" ? { scopePaths: params.paths, metadataOnly: params.includeHashes !== true } : {}),
                    ...(scopedInventory ? { inventoryPurpose: "declared-artifacts" } : {}),
                    ...(method === "sync.serverToServerFpsync" ? { relativePaths: params.paths } : {}),
                    ...(method === "sync.serverToServer" ? { directory: true } : {}),
                    ...(method === "sync.downloadMappedPaths" ? { memoryOnly: true, kind: "files" } : {}),
                    ...(workerId ? { server: target(workerId), source: target(workerId) } : {}),
                    ...(sourceWorkerId ? { source: target(sourceWorkerId), destination: target(destinationWorkerId) } : {}),
                    ...(params.confirm === true ? { pathConfirmed: true } : {}) };
                if (method === "upload.files") {
                    if (request.createOnly === true) {
                        const file = Array.isArray(params.files) && params.files.length === 1 ? params.files[0] : undefined;
                        if (typeof file !== "string" || !file.trim() || path.isAbsolute(file) || /^[A-Za-z]:/.test(file))
                            throw Error("SFTP_CREATE_ONLY_SINGLE_FILE_REQUIRED: 防覆盖上传只支持一个项目内相对文件路径。");
                        assertCurrent();
                        const capability = await host.simpleSftpCapability(method);
                        assertCurrent();
                        if (capability?.methodOptions?.[method]?.createOnly !== 1)
                            throw Error("SFTP_CREATE_ONLY_UPLOAD_UNAVAILABLE: 当前 SimpleSFTP 实例不支持防覆盖上传，未转交。");
                    }
                    const canonicalRoot = await fs.realpath(root);
                    request.files = await Promise.all(params.files.map(async (file) => {
                        const localPath = path.resolve(root, file);
                        const relative = path.relative(root, localPath);
                        if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative))
                            throw Error("MCP_PROJECT_FILE_REQUIRED");
                        const physical = path.relative(canonicalRoot, await fs.realpath(localPath));
                        if (physical === ".." || physical.startsWith(".." + path.sep) || path.isAbsolute(physical))
                            throw Error("MCP_PROJECT_FILE_REQUIRED");
                        return { localPath, remoteName: relative.split(path.sep).join("/") };
                    }));
                }
                if (method === "upload.workspace") {
                    request.manifest = await host.buildDistributedJobCodeManifest(root, false);
                    request.pruneManagedFiles = false;
                    request.transientManifest = true;
                }
                if (method === "handoff.markReady")
                    request.upload = true;
                if (["sync.fromRemote", "downloadScope.configure"].includes(method)) {
                    if (method === "sync.fromRemote")
                        request.requireSavedScope = true;
                    assertCurrent();
                    const saved = await host.simpleSftpApiCall("downloadScope.read", { localPath: root, server: request.server, required: method === "sync.fromRemote" }, 0, undefined, undefined, assertCurrent);
                    assertCurrent();
                    if (saved?.ok !== true || !saved.scope)
                        throw Error("无法读取所选 Worker 已保存的下载范围。");
                    request.expectedDownloadScope = saved.scope;
                }
                if (scopedInventory) {
                    const capability = await host.simpleSftpCapability(method);
                    if (capability?.methodOptions?.[method]?.declaredEnvAndTbLock !== 1)
                        throw Error("配套 SimpleSFTP 不支持普通文件精确清单，请更新并重载后重试。");
                    if (!(0, node_util_1.isDeepStrictEqual)(request.source, target(workerId)))
                        throw Error("MCP_WORKER_TARGET_CHANGED");
                }
                if (method === "sync.downloadMappedPaths") {
                    const capability = await host.simpleSftpCapability(method);
                    if (capability?.methodOptions?.[method]?.memoryGeneralFiles !== 1)
                        throw Error("配套 SimpleSFTP 不支持普通文件内存读取，请更新并重载后重试。");
                    Invocation_1.mcpInvocation.getStore()?.permission("sync");
                }
                if (method === "remote.listDirs") {
                    const remoteRoot = target(workerId).remotePath;
                    const remotePath = path.posix.resolve(remoteRoot, params.relativePath || ".");
                    if (remotePath !== remoteRoot && !remotePath.startsWith(remoteRoot.replace(/\/$/, "") + "/"))
                        throw Error("MCP_PROJECT_DIRECTORY_REQUIRED");
                    Object.assign(request, { remotePath, server: { ...request.server, remotePath } });
                }
                if (root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ""))
                    throw Error("MCP_WORKSPACE_CHANGED");
                if (["upload.files", "upload.workspace", "handoff.markReady", "sync.fromRemote", "sync.serverToServerFpsync", "sync.serverToServer", "sync.serverToServerBatch", "remote.listDirs"].includes(method))
                    Invocation_1.mcpInvocation.getStore()?.permission("sync");
                if (method === "upload.workspace" && !Object.keys(request.manifest).length)
                    return { ok: true, skipped: true, files: [], message: "当前代码同步范围没有文件。" };
                let transferReview;
                if (["transfers.cancel", "transfers.reconcile"].includes(method)) {
                    assertCurrent();
                    const state = await host.simpleSftpApiCall("transfers.list", {}, 0, undefined, undefined, assertCurrent);
                    assertCurrent();
                    transferReview = [...(state.operations || []), ...(state.settledOperations || [])]
                        .find((row) => row.operationId === params.operationId && row.operationInstanceId === params.operationInstanceId);
                    const originRoot = transferReview?.origin?.localPath || transferReview?.origin?.consumerRoot;
                    if (!transferReview)
                        return { ok: true, operationId: params.operationId, status: "notFound", settled: false, reason: "缺少原始传输身份" };
                    if (!originRoot)
                        return { ok: true, operationId: params.operationId, status: "outcomeUnknown", settled: false, reason: "原传输项目身份未知" };
                    if (path.resolve(originRoot).toLowerCase() !== path.resolve(root).toLowerCase())
                        return { ok: true, operationId: params.operationId, status: "identityMismatch", settled: false, reason: "原传输不属于当前项目" };
                    {
                        const origin = transferReview.origin || {};
                        const endpoints = Array.isArray(origin.targets) ? origin.targets : origin.host ? [origin] : [];
                        const workers = host.workerCodeSyncTargets().map((row) => ({ id: row.id, options: host.sftpServerOptions(row) }));
                        if (!endpoints.length || endpoints.some((endpoint) => typeof endpoint.username !== "string"))
                            return { ok: true, operationId: params.operationId, status: "outcomeUnknown", settled: false, reason: "原 Worker 或 SSH 用户身份未知" };
                        for (const endpoint of endpoints) {
                            const sameServer = (options) => options.host === endpoint.host
                                && Number(options.port || 22) === Number(endpoint.port || 22) && options.remotePath === endpoint.remotePath
                                && String(options.username ?? options.user ?? "") === endpoint.username;
                            const matches = workers.filter(({ id, options }) => (!endpoint.id || endpoint.id === id) && sameServer(options));
                            // Runtime inventory uses the configured Agent directory and SSH alias.
                            // It is eligible only for observation of the original read, never cancellation.
                            if (!matches.length && method === "transfers.reconcile" && origin.method === "sync.projectInventory"
                                && endpoints.length === 1 && endpoint.id) {
                                const enabled = workers.filter((item) => item.id === endpoint.id);
                                const runtime = () => host.agentRuntimeUploadTargets().filter((item) => item.id === endpoint.id && item.remotePath === endpoint.remotePath && item.projectWorkDir === enabled[0].options.remotePath);
                                const candidates = enabled.length === 1 ? runtime() : [];
                                if (candidates.length === 1) {
                                    const frozen = structuredClone(host.agentLifecycleObservationTarget(candidates[0], "inspect"));
                                    if (!frozen)
                                        throw Error("MCP_WORKER_TARGET_CHANGED");
                                    assertRuntimeInventory = () => {
                                        const current = runtime();
                                        if (current.length !== 1 || !(0, node_util_1.isDeepStrictEqual)(frozen, host.agentLifecycleObservationTarget(current[0], "inspect")))
                                            throw Error("MCP_WORKER_TARGET_CHANGED");
                                    };
                                    const server = await host.agentLifecycleServer(candidates[0]);
                                    assertCurrent();
                                    if (sameServer(server))
                                        matches.push(enabled[0]);
                                }
                            }
                            if (matches.length !== 1)
                                return { ok: true, operationId: params.operationId, status: matches.length ? "outcomeUnknown" : "identityMismatch", settled: false, reason: "原 Worker 或连接无法唯一核实，未查询原传输" };
                            const worker = matches[0];
                            if (!boundTargets.some((item) => item.id === worker.id))
                                boundTargets.push({ id: worker.id, options: structuredClone(worker.options) });
                        }
                    }
                }
                if (["upload.files", "upload.workspace", "handoff.markReady", "sync.fromRemote", "sync.downloadPaths", "sync.serverToServerFpsync", "sync.serverToServer", "sync.serverToServerBatch", "downloadScope.configure", "transfers.cancel"].includes(method)) {
                    assertCurrent();
                    const targets = boundTargets.map(({ id, options }) => ({ id, host: options.host, port: options.port,
                        username: options.username, remotePath: options.remotePath }));
                    const selection = method === "transfers.cancel" ? { operationId: transferReview.operationId,
                        operationInstanceId: transferReview.operationInstanceId, status: transferReview.status,
                        origin: { method: transferReview.origin?.method, host: transferReview.origin?.host,
                            port: transferReview.origin?.port, remotePath: transferReview.origin?.remotePath } } : method === "upload.workspace" ? Object.keys(request.manifest) :
                        method === "upload.files" ? (request.createOnly === true ? { files: params.files, createOnly: true } : params.files) :
                            method === "handoff.markReady" ? "当前工作区内未被忽略的文件" : method === "sync.fromRemote" ? request.expectedDownloadScope :
                                method === "downloadScope.configure" ? { paths: params.paths ?? request.expectedDownloadScope.paths,
                                    extensions: params.extensions ?? request.expectedDownloadScope.extensions,
                                    maxFileSizeMB: params.maxFileSizeMB ?? request.expectedDownloadScope.maxFileSizeMB } :
                                    params.paths || params.relativePaths || params.entries || params.relativePath || params.path || params;
                    const accepted = await vscode.window.showWarningMessage("确认 SimpleSFTP 操作", { modal: true,
                        detail: JSON.stringify({ project: root, operation: method, targets, selection }, null, 2) }, "确认执行");
                    assertCurrent();
                    if (accepted !== "确认执行")
                        throw Error("MCP_USER_APPROVAL_REQUIRED: 用户取消传输确认。");
                    request.confirm = true;
                    request.pathConfirmed = true;
                }
                if (["transfers.reconcile", "transfers.cancel"].includes(method))
                    request.consumerRoot = root;
                const projectRead = ["sync.projectTree", "sync.projectTreeState", "sync.projectInventory", "sync.projectFileStats", "sync.planLogPaths", "remote.listDirs"].includes(method);
                if (projectRead)
                    assertIdentity();
                const result = await host.simpleSftpApiCall(method, request, 0, undefined, undefined, ["upload.files", "upload.workspace", "handoff.markReady", "sync.fromRemote", "sync.downloadPaths", "sync.serverToServerFpsync", "sync.serverToServer", "sync.serverToServerBatch", "downloadScope.configure", "transfers.reconcile", "transfers.cancel"].includes(method) ? assertCurrent : undefined);
                if (projectRead)
                    assertIdentity();
                if (method !== "transfers.list")
                    return result;
                if (!host.projectContextIsCurrent(owner) || host.client !== client || root !== (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ""))
                    throw Error("MCP_WORKSPACE_CHANGED");
                const belongs = (value) => {
                    const candidate = value?.origin?.localPath || value?.origin?.consumerRoot || value?.localPath;
                    return typeof candidate === "string" && !!candidate && path.resolve(candidate).toLowerCase() === path.resolve(root).toLowerCase();
                };
                const operations = (result.operations || []).filter(belongs);
                const settledOperations = (result.settledOperations || []).filter(belongs);
                // Active controllers belong to the responding host. A historical receipt
                // from another instance cannot establish their project.
                const activeProjects = new Map();
                for (const row of result.operations || []) {
                    if (row.operationId && row.operationInstanceId && row.operationInstanceId === result.instanceId)
                        activeProjects.set(row.operationId, belongs(row));
                }
                const transfers = (result.transfers || []).filter((row) => (!row.operationInstanceId || row.operationInstanceId === result.instanceId)
                    && (activeProjects.get(row.operationId) ?? belongs(row)));
                const { busy: _otherProjects, pendingScopes: _scopes, ...rest } = result;
                return { ...rest, transfers, operations, settledOperations };
            },
        } });
}
/** Native authorization remains available alongside the explicitly enabled chat channel. */
async function manageAiAuthorization(host) {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!root)
        throw Error("请先打开要授权的项目。");
    const choice = await vscode.window.showQuickPick([
        { label: "授权当前项目", value: "grant" }, { label: "撤销当前项目授权", value: "revoke" },
        { label: chatConfirmations(host).enabled() ? "关闭当前项目聊天代理确认" : "启用当前项目聊天代理确认", value: "chat" },
    ], { title: "AI 项目持续授权", placeHolder: root, ignoreFocusOut: true });
    if (!choice)
        return;
    if (root !== vscode.workspace.workspaceFolders?.[0]?.uri.fsPath)
        throw Error("MCP_WORKSPACE_CHANGED");
    if (choice.value === "chat") {
        await chatConfirmations(host).setEnabled(!chatConfirmations(host).enabled());
        return;
    }
    if (choice.value === "revoke") {
        await host.context.workspaceState.update(ProjectAuthorization_1.AUTHORIZATION_KEY, undefined);
        void vscode.window.showInformationMessage("已撤销当前项目的 AI 写操作授权。");
        return;
    }
    await host.context.workspaceState.update(ProjectAuthorization_1.AUTHORIZATION_KEY, (0, ProjectAuthorization_1.createProjectAuthorization)(root));
    void vscode.window.showInformationMessage("AI 项目授权已保存，可通过同一命令撤销。永久删除与覆盖清理继续使用路径审核页。");
}
/** Local panel action: client registration and project authorization remain separate. */
async function registerMcpFromPanel(host) {
    const owner = host.captureProjectContext();
    if (!owner.root)
        throw new Error("请先打开项目。");
    const choice = await vscode.window.showQuickPick([
        { label: "Codex", value: "codex" }, { label: "Claude Code", value: "claude" },
        { label: "Google Antigravity", value: "antigravity" },
    ], { placeHolder: "选择注册当前项目的 AI 客户端" });
    if (!choice)
        return false;
    const result = await (0, McpRegistration_1.registerProjectMcp)(choice.value, owner.root, { assertCurrent: () => { if (!host.projectContextIsCurrent(owner))
            throw new Error("项目已切换；请检查客户端配置后再操作。"); } });
    if (choice.value === "codex" && host.projectContextIsCurrent(owner))
        host.experimentCodex?.registered(owner, result);
    const detail = result.status === "conflict" ? `${result.scope}配置中的 ${result.name} 被同名配置遮蔽，请检查 ${result.file}；未添加。` : result.status === "exists" ? `${result.name} 已存在（${result.scope}${result.enabled ? "" : "，已停用"}${result.pending ? "，可能需要在客户端批准" : ""}，${result.file}），未重复添加。` : `${result.name} 已写入${result.scope}配置${result.file ? `：${result.file}` : ""}。请在客户端刷新或重新连接 MCP。`;
    void vscode.window.showInformationMessage(`${choice.label}：${detail} 项目 AI 授权需在面板另行管理。`);
    return true;
}
