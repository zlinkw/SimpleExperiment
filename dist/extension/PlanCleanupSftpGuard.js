"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bindBranchCleanupPreview = bindBranchCleanupPreview;
exports.guardCleanupSftpCall = guardCleanupSftpCall;
// SimpleSFTP 清理协议应答安全守卫（2026-10-23 行数门禁返修：从 PlanCleanupHost 构造函数
// sftp 闭包逐行原样提取；每条应答门禁、升级错误与零确认零执行语义保持原样）。
const PlanCleanup_1 = require("../features/PlanCleanup");
const FastDeleteContract_1 = require("../features/FastDeleteContract");
const SshTransportIdentity_1 = require("../tunnel/SshTransportIdentity");
const node_util_1 = require("node:util");
async function bindDiscoveredRemoteControl(host, consumerRoot, params, result, assertCurrent) {
    const roots = result.registryReview?.allowedStateRoots, protectedPaths = result.registryReview?.requiredProtectedPaths;
    if (result.registryReview?.kind !== "branch" || !Array.isArray(roots) || roots.length !== 1 || !Array.isArray(protectedPaths))
        (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
    const binding = params.node.sshBinding || result.recoverySshBinding;
    if (!binding)
        (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
    await (0, SshTransportIdentity_1.assertOpenSshBinding)(binding);
    assertCurrent?.();
    const bound = await host.simpleSftpApiCall("files.branchRoot.bindControl", { token: result.token, digest: result.digest, consumerRoot,
        control: { targets: [params.node.root], focusTarget: params.node.root, stateRoot: roots[0], protectedPaths } }, 0, undefined, undefined, assertCurrent);
    await (0, SshTransportIdentity_1.assertOpenSshBinding)(binding);
    assertCurrent?.();
    if (bound?.ok !== true || bound.token !== result.token || typeof bound.digest !== "string"
        || !(0, node_util_1.isDeepStrictEqual)(bound.node?.sshBinding, binding))
        (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
    const { recoverySshBinding: _recovery, ...resultView } = result;
    return { ...resultView, node: bound.node, digest: bound.digest, safety: bound.safety };
}
async function bindBranchCleanupPreview(host, consumerRoot, params, result, branch, assertCurrent) {
    if (!branch || params.node?.kind !== "remote" || !params.node.sshBinding || !result.targets?.some((row) => !row.missing))
        return result;
    branch.assertCurrent();
    await (0, SshTransportIdentity_1.assertOpenSshBinding)(params.node.sshBinding);
    assertCurrent?.();
    const worker = branch.setup.workerTunnels.find((row) => row.id === params.node.id && row.enabled !== false);
    if (!worker)
        (0, PlanCleanup_1.cleanupError)("SERVER_IDENTITY_UNVERIFIED");
    const dirs = host.agentRuntimeDirs(worker.agentProjectDir, worker.agentInstallDir, worker.projectWorkDir, branch.root, branch.setup);
    const protectedPaths = [...new Set([dirs.installDir, worker.agentStateDir, worker.workerStateDir, worker.condaEnv]
            .filter((value) => typeof value === "string" && value.startsWith("/")))];
    const configuredStateRoot = worker.workerStateDir || worker.agentStateDir || "";
    if (typeof configuredStateRoot !== "string" || configuredStateRoot && (!configuredStateRoot.startsWith("/") || !configuredStateRoot.replace(/\/+$/, "")))
        (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED", "受管状态目录配置无效，请修正后重新预览。");
    const stateRoot = configuredStateRoot.replace(/\/+$/, "");
    const protectedTargets = result.targets.filter((row) => !row.missing).map((row) => row.absolutePath);
    const preliminary = await host.simpleSftpApiCall("files.branchRoot.controlRoot", { node: params.node, targets: [params.node.root],
        focusTarget: params.node.root, stateRoot, protectedPaths, protectedTargets }, 0, undefined, undefined, assertCurrent, branch);
    if (!preliminary?.root || !preliminary?.bootId)
        (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
    const targets = [params.node.root];
    const bound = await host.simpleSftpApiCall("files.branchRoot.bindControl", { token: result.token, digest: result.digest,
        consumerRoot, control: { targets, focusTarget: params.node.root, stateRoot, protectedPaths } }, 0, undefined, undefined, assertCurrent, branch);
    branch.assertCurrent();
    await (0, SshTransportIdentity_1.assertOpenSshBinding)(params.node.sshBinding);
    assertCurrent?.();
    if (bound?.ok !== true || bound.token !== result.token || typeof bound.digest !== "string"
        || bound.control?.bootId !== preliminary.bootId)
        (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
    if (params.action === "delete" && params.authorizationMode === "confirmed_paths")
        (branch.confirmedCleanupTokens ||= new Set()).add(result.token);
    return { ...result, digest: bound.digest, safety: bound.safety };
}
/** r17-D consumerRoot: 每个 files.cleanup.* 请求都携带本主机的冻结消费项目绝对 root（令牌台账的
 * 归属就写在这个项目内）。remote 的 node.root 绝不参与归属；调用方传入的同名字段一律被冻结 root
 * 覆盖——服务端只认这份原主会话上下文携带的身份，缺它后端会明确拒绝而不是猜 cwd。 */
async function guardCleanupSftpCall(host, consumerRoot, method, params, assertCurrent, branch, onReviewResponse, cleanupObservation) {
    if (branch && method === "files.cleanup.execute" && !branch.confirmedCleanupTokens?.has(params.token))
        (0, PlanCleanup_1.cleanupError)("BRANCH_ROOT_EXECUTION_NOT_READY", "分支移走或恢复尚未开放；未发送清理请求。");
    let branchWindowBinding = false;
    if (typeof method === "string" && method.startsWith("files.cleanup.")) {
        if (!consumerRoot)
            (0, PlanCleanup_1.cleanupError)("WORKSPACE_CHANGED", "消费项目根未冻结，未发送任何清理请求。");
        params = { ...params, consumerRoot };
        if (branch && method === "files.cleanup.preview" && (params.authorizationMode === "confirmed_paths" || ["isolate", "move", "restore"].includes(params.action)) && params.node?.kind === "local")
            params.branchRelated = true;
    }
    if (branch && ["files.cleanup.confirm", "files.cleanup.execute"].includes(method)) {
        const recheck = branch.confirmedCleanupTokens?.has(params.token)
            ? branch.cleanupRecheck : branch.submissionRecheck;
        if (typeof recheck !== "function")
            (0, PlanCleanup_1.cleanupError)("BRANCH_CONFIRMATION_SCOPE_REQUIRED", "分支清理缺少本轮授权范围，请重新审核。");
        await recheck();
    }
    // A branch opened in its own window has no branch execution context. Freeze
    // its configured SSH alias before even the read-only cleanup preview.
    if (!branch && method === "files.cleanup.preview" && ["delete", "move", "restore", "isolate"].includes(params.action)
        && (params.action !== "delete" || params.authorizationMode === "confirmed_paths") && params.node?.kind === "remote") {
        let service, registrationId;
        try {
            service = host.branchProjectService();
            registrationId = service.registeredRootId(consumerRoot);
        }
        catch { /* SimpleSFTP classifies an unreadable registry as unknown for human review. */ }
        if (registrationId && service.registeredBranch(registrationId)) {
            const node = params.node;
            const binding = node.sshBinding || await (0, SshTransportIdentity_1.resolveOpenSshBinding)({ host: node.host, user: node.user, port: node.port });
            await (0, SshTransportIdentity_1.assertOpenSshBinding)(binding);
            assertCurrent?.();
            if (service.registeredRootId(consumerRoot) !== registrationId || !service.registeredBranch(registrationId))
                (0, PlanCleanup_1.cleanupError)("WORKSPACE_CHANGED");
            params = { ...params, node: { ...node, user: binding.user, port: binding.port, sshBinding: binding } };
            branchWindowBinding = true;
        }
    }
    let result;
    let reviewIdentity;
    const remember = (value) => {
        onReviewResponse?.(value);
        if (method !== "files.branchCleanup.review" || !/^[a-f0-9]{32}$/.test(String(value?.reviewId || "")) || !Array.isArray(value?.backendGroups))
            return;
        const token = value.backendGroups.flat().find((item) => params.requests?.some((request) => request.token === item));
        const request = params.requests?.find((item) => item.token === token);
        if (request && typeof request.digest === "string")
            reviewIdentity = { token, digest: request.digest, consumerRoot, reviewId: value.reviewId };
    };
    try {
        result = await host.simpleSftpApiCall(method, params, 0, undefined, cleanupObservation, assertCurrent, branch, undefined, true, remember);
    }
    catch (error) {
        // 旧引擎以 UNKNOWN_ACTION / UPDATE_REQUIRED 拒绝确认快速链时：统一"需要更新"错误，零确认零执行。
        if (method === "files.cleanup.preview" && params.authorizationMode === "confirmed_paths" && params.action === "delete"
            && (0, FastDeleteContract_1.isFastDeleteUpgradeCode)(error?.apiData?.code ?? error?.code))
            (0, FastDeleteContract_1.fastDeleteUpgradeError)();
        if (method === "files.branchCleanup.review" && !onReviewResponse) {
            let detail = String(error?.message || error);
            if (reviewIdentity)
                try {
                    const revoked = await host.simpleSftpApiCall("files.cleanup.cancelReview", reviewIdentity, 0);
                    if (revoked?.ok !== true || revoked.token !== reviewIdentity.token || revoked.reviewId !== reviewIdentity.reviewId
                        || !["invalidated", "already_invalidated"].includes(revoked.state))
                        throw new Error("撤销结果未核实");
                }
                catch (cancelError) {
                    detail += "；原生审核撤销未确认：" + String(cancelError?.message || cancelError);
                }
            else if (error?.sftpNotStarted !== true)
                detail += "；原生审核回执未知，撤销未确认。";
            throw Object.assign(new Error(detail), { code: error?.code, apiCode: error?.apiCode, apiData: error?.apiData, sftpNotStarted: error?.sftpNotStarted });
        }
        throw error;
    }
    if (branchWindowBinding && result.registryReview?.kind !== "branch")
        (0, PlanCleanup_1.cleanupError)("BRANCH_REGISTRATION_UNVERIFIED", "所选节点与当前分支的关联未核实，请重新预览。");
    if (method === "files.cleanup.isolationParentsPreview" && result?.eligible === true && typeof result.token === "string"
        && (branch || result.registryReview?.kind === "branch" || result.registryReview?.related === true)) {
        if (branch)
            (branch.confirmedCleanupTokens ||= new Set()).add(result.token);
        if (result.node?.kind === "local") {
            const bound = await host.simpleSftpApiCall("files.branchRoot.bindLocalControl", { token: result.token, digest: result.digest, consumerRoot }, 0, undefined, undefined, assertCurrent, branch);
            if (bound?.ok !== true || bound.token !== result.token || typeof bound.digest !== "string")
                (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
            return { ...result, digest: bound.digest, safety: bound.safety };
        }
        if (!branch) {
            if (result.node?.sshBinding && result.controlSpec) {
                await (0, SshTransportIdentity_1.assertOpenSshBinding)(result.node.sshBinding);
                assertCurrent?.();
                return result;
            }
            return bindDiscoveredRemoteControl(host, consumerRoot, { node: result.node }, result, assertCurrent);
        }
        const binding = result.node?.sshBinding || result.recoverySshBinding;
        if (!binding)
            (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
        const boundNode = { ...result.node, user: binding.user, port: binding.port, sshBinding: binding };
        const synthetic = { ...result, node: boundNode, targets: (result.confirmationPaths || []).map((absolutePath) => ({ absolutePath, missing: false })) };
        const bound = await bindBranchCleanupPreview(host, consumerRoot, { node: boundNode, action: "delete", authorizationMode: "confirmed_paths" }, synthetic, branch, assertCurrent);
        return { ...result, node: bound.node, digest: bound.digest, safety: bound.safety };
    }
    if (method === "files.cleanup.preview" && params.authorizationMode === "confirmed_paths" && params.action === "delete") {
        // v1.9：确认路径快速链以其应答的快标志块为唯一契约；旧通用链门禁（managedObservation、
        // Git 祖先预检、归档批次、正式 job 属主）属于已退役链路，快速路径不再套用。
        (0, FastDeleteContract_1.assertFastDeletePreviewSafety)(result?.safety, Array.isArray(params.targets) ? params.targets.length : 0);
        (branch && (branch.confirmedCleanupTokens ||= new Set()))?.add(result.token);
        if ((branch || result.registryReview?.kind === "branch" || result.registryReview?.related === true)
            && params.node?.kind === "local" && result.targets?.some((row) => !row.missing)) {
            const bound = await host.simpleSftpApiCall("files.branchRoot.bindLocalControl", { token: result.token, digest: result.digest, consumerRoot }, 0, undefined, undefined, assertCurrent, branch);
            if (bound?.ok !== true || bound.token !== result.token || typeof bound.digest !== "string")
                (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
            return { ...result, digest: bound.digest, safety: bound.safety };
        }
        if (!branch && params.node?.kind === "remote" && (params.node.sshBinding || result.recoverySshBinding)
            && (result.registryReview?.kind === "branch" || result.registryReview?.related === true)
            && result.targets?.some((row) => !row.missing)) {
            return bindDiscoveredRemoteControl(host, consumerRoot, params, result, assertCurrent);
        }
        return bindBranchCleanupPreview(host, consumerRoot, params, result, branch, assertCurrent);
    }
    if (method === "files.cleanup.preview" && params.observationMode === "managed_tmux" && result.safety?.managedObservation !== 1)
        (0, PlanCleanup_1.cleanupError)("SFTP_MANAGED_OBSERVATION_REQUIRED", "请更新配套 SimpleSFTP；尚未执行清理。");
    if (method === "files.cleanup.preview" && (result.safety?.gitRepositoryAncestors !== true || result.safety?.readOnlyReceiptCheck !== true))
        (0, PlanCleanup_1.cleanupError)("SFTP_SAFE_CLEANUP_UPGRADE_REQUIRED", "当前 SimpleSFTP 缺少 Git 祖先仓库预检或只读回执核查；请更新配套插件后重新预览。");
    if (method === "files.cleanup.preview" && params.targets?.some((target) => target.expectedOwner?.resultPathPolicy === "declared") && result.safety?.formalJobOwner !== true)
        (0, PlanCleanup_1.cleanupError)("SFTP_FORMAL_OWNER_UPGRADE_REQUIRED", "需要支持正式 job 身份核验的 SimpleSFTP，尚未执行任何清理。");
    if (method === "files.cleanup.preview" && params.targets?.some((target) => target.archiveBatch) && result.safety?.immutableArchiveBatch !== true)
        (0, PlanCleanup_1.cleanupError)("SFTP_ARCHIVE_BATCH_UPGRADE_REQUIRED", "需要支持预先确定的归档批次布局的 SimpleSFTP，尚未执行任何清理。");
    if (method === "files.cleanup.preview" && params.targets?.some((target) => target.expectedOwner?.expectedState === "completed")
        && !(Number(result.safety?.batchPreviewCapacity) >= 4096))
        (0, PlanCleanup_1.cleanupError)("SFTP_BATCH_PREVIEW_UPGRADE_REQUIRED", "需要 SimpleSFTP 0.2.79 的批次预览保留能力，未执行清理。");
    if (method === "files.cleanup.preview" && ["isolate", "move", "restore"].includes(params.action) && params.node?.kind === "local"
        && (branch || result.registryReview?.kind === "branch" || result.registryReview?.related === true)
        && result.targets?.some((row) => !row.missing)) {
        const bound = await host.simpleSftpApiCall("files.branchRoot.bindLocalControl", { token: result.token, digest: result.digest, consumerRoot }, 0, undefined, undefined, assertCurrent, branch);
        if (bound?.ok !== true || bound.token !== result.token || typeof bound.digest !== "string")
            (0, PlanCleanup_1.cleanupError)("CONTROL_ROOT_UNVERIFIED");
        return { ...result, digest: bound.digest, safety: bound.safety };
    }
    if (!branch && method === "files.cleanup.preview" && ["isolate", "move", "restore"].includes(params.action)
        && params.node?.kind === "remote" && (params.node.sshBinding || result.recoverySshBinding)
        && (result.registryReview?.kind === "branch" || result.registryReview?.related === true)
        && result.targets?.some((row) => !row.missing)) {
        return bindDiscoveredRemoteControl(host, consumerRoot, params, result, assertCurrent);
    }
    if (branch && method === "files.cleanup.preview" && ["isolate", "move", "restore"].includes(params.action))
        return bindBranchCleanupPreview(host, consumerRoot, params, result, branch, assertCurrent);
    return result;
}
