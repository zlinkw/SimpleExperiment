"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.manualDispatchKey = manualDispatchKey;
exports.manualDispatchSummary = manualDispatchSummary;
exports.manualReviewSummary = manualReviewSummary;
exports.dispatchManualJobs = dispatchManualJobs;
exports.dispatchReadyManualJobs = dispatchReadyManualJobs;
const DistributedPlanQueue_1 = require("./DistributedPlanQueue");
const UnifiedDispatchAdmission_1 = require("../project/UnifiedDispatchAdmission");
const VerifiedCompletion_1 = require("./VerifiedCompletion");
const node_crypto_1 = require("node:crypto");
function manualDispatchKey(plan, job) {
    const placement = job.manualDispatch;
    return JSON.stringify([plan.id, plan.projectId, plan.planFile, plan.revision, plan.codeFingerprint,
        job.index, job.attempt, job.case, job.seed, job.command, job.workingDirectory, job.outputDir, job.outputs,
        job.collectionResultCsv, job.checkpointSource, job.environment, job.requestedGpuId, job.automaticWorkerId, job.nextCommandId,
        placement.batchId, placement.origin, placement.workerId, placement.gpuId, placement.gpuIds, placement.allowAutomaticFallback]);
}
function manualDispatchSummary(batch) {
    const counts = { unprocessed: 0, waiting: 0, automatic: 0, unsent: 0, requested: 0, unknown: 0 };
    for (const outcome of batch.values())
        counts[outcome]++;
    return [`本机已保存 ${batch.size} 个派发意图`,
        counts.waiting && `本机等待配额准入 ${counts.waiting} 个`,
        counts.automatic && `目标服务器未连接，已回到本机自动派发队列 ${counts.automatic} 个`,
        counts.unsent && `本轮未发送 ${counts.unsent} 个`,
        counts.requested && `已发起发送 ${counts.requested} 个，服务器接收待核实`,
        counts.unknown && `发送结果未知 ${counts.unknown} 个，请查询原任务`,
        counts.unprocessed && `本轮未处理 ${counts.unprocessed} 个，请核查队列`].filter(Boolean).join("；");
}
function manualReviewSummary(blocked, retained) {
    return (blocked ? `；隔离受阻 ${blocked} 个` : "") + (retained ? `；保留已有产物 ${retained} 个` : "");
}
function recordIsolationBlock(job, decision) {
    job.outputIsolationBlocked = { reason: String(decision.reason || "隔离结果未核实"),
        stage: decision.stage === "preview" || decision.stage === "verify" ? decision.stage : "execute",
        ...(decision.code ? { code: String(decision.code) } : {}), ...(decision.operationId ? { operationId: String(decision.operationId) } : {}),
        ...(Array.isArray(decision.codes) ? { codes: decision.codes.map(String) } : {}), ...(typeof decision.busyOnly === "boolean" ? { busyOnly: decision.busyOnly } : {}),
        declarationKey: job.outputDir, observedAt: new Date().toISOString() };
    job.blockReason = (0, DistributedPlanQueue_1.outputIsolationNotice)(job);
}
/** One placement intent; transport responses never prove acceptance or permit a second launch. */
async function dispatchManualJobs(ports, request) {
    ports.assertCurrent();
    const indices = [...new Set(request.indices)];
    const automatic = request.gpuSelection === "automatic";
    const gpuId = String(request.gpuId ?? "").trim();
    if (request.gpuSelection && !["automatic", "specific"].includes(request.gpuSelection)
        || automatic && gpuId)
        throw new Error("自动选卡不能同时指定 GPU。");
    if (!indices.length || indices.some(index => !Number.isInteger(index) || index < 0) || !request.workerId || !automatic && !gpuId)
        throw new Error("请选择任务、服务器和 GPU。");
    let queue = await ports.load();
    const foundPlan = queue.plans.find(row => row.id === request.workflowId);
    if (!foundPlan || foundPlan.resultPathPolicy !== "declared")
        throw new Error("当前正式 PLAN 不存在；历史任务只供查看。");
    let plan = foundPlan;
    const jobs = indices.map(index => plan.jobs.find(row => row.index === index));
    if (jobs.some(job => !job))
        throw new Error("所选任务不存在，请刷新后重试。");
    const selected = jobs;
    if (request.expectedDeclaration !== undefined && (selected.length !== 1 || JSON.stringify([selected[0].command,
        selected[0].workingDirectory, selected[0].outputs, selected[0].outputDir]) !== request.expectedDeclaration))
        throw new Error("任务命令或声明已变化，未派发。");
    if (selected.some(job => request.expectedNextCommands?.[job.index] !== undefined
        && request.expectedNextCommands[job.index] !== job.nextCommandId))
        throw new Error("任务预留命令身份已变化，未派发。");
    if (selected.some(job => job.lifecycleProtocol !== 2 || typeof job.command !== "string" || !job.command.trim()))
        throw new Error("旧任务格式不支持派发；请使用声明命令的新 PLAN。原记录保留。");
    if (selected.some(job => job.status === "completed"))
        throw new Error("请选择尚未完成的任务；已完成任务请使用重跑入口。");
    if (ports.allowedJob && selected.some(job => !ports.allowedJob(plan, job)))
        throw new Error("所选任务不属于本轮已确认范围。");
    const identities = new Map(selected.map(job => [job.index, job.commandId || ""]));
    const binding = (job) => JSON.stringify([job.index, job.commandId, job.workerId, job.case, job.seed, job.outputDir, job.collectionResultCsv,
        job.command, job.workingDirectory, job.outputs, job.environment, job.requestedGpuId, job.automaticWorkerId, job.nextCommandId]);
    const bindings = new Map(selected.map(job => [job.index, binding(job)]));
    const currentSelection = (latest, reservationId) => {
        ports.assertCurrent();
        const current = latest.plans.find(row => row.id === plan.id);
        if (!current || current.revision !== plan.revision || current.projectId !== plan.projectId || current.codeFingerprint !== plan.codeFingerprint)
            throw new Error("PLAN 已变化，未派发。");
        const jobs = selected.map(original => current.jobs.find(job => job.index === original.index));
        for (const job of jobs) {
            if (!job || job.lifecycleProtocol !== 2 || typeof job.command !== "string" || !job.command.trim() || binding(job) !== bindings.get(job.index))
                throw new Error("任务身份或声明已变化，未派发。");
            if (reservationId && (job.manualDispatch?.stage !== "preparing" || job.manualDispatch.batchId !== reservationId))
                throw new Error("派发预约已变化，未改写其他批次。");
            if (job.status === "completed" || (0, VerifiedCompletion_1.hasVerifiedCompletion)(current, job))
                throw new Error("所选任务已确认完成，保留完成事实；请使用重跑入口，未派发。");
            if (job.stopIntent || job.recallRequested)
                throw new Error("所选任务已有停止或召回意图，保留原意图；未继续派发。");
        }
        return { plan: current, jobs: jobs };
    };
    currentSelection(queue);
    for (const job of selected) {
        if (request.expectedCommands && request.expectedCommands[job.index] !== (job.commandId || ""))
            throw new Error("任务已变化，请刷新后重新选择；未重复派发。");
        const uncertain = job.status === "dispatching" || job.status === "unknown" && job.commandId && !["missing", "failed", "exited"].includes(job.executionState || "");
        if (uncertain && !request.stopRunning)
            throw new Error("原请求接收情况尚未核实；请使用“停止后派发”，先核实原任务已撤出再派发。");
        const originalExpected = Boolean(job.commandId) || ["dispatching", "queued", "running"].includes(job.status)
            || job.status === "unknown" && job.localQueueOnly !== true;
        if (originalExpected && (!job.commandId || !job.workerId))
            throw new Error("原任务的请求或服务器身份缺失，无法核实精确停止；未另行派发。");
        if (["running", "queued"].includes(job.status) && !request.stopRunning)
            throw new Error("请使用“停止后派发”撤出原任务。");
    }
    // A regular UI action can leave unbound work in the automatic queue. An
    // exact placement stays bound across review, quota waits and host reloads.
    const fixedTarget = ports.allowAutomaticFallback === false || automatic
        || selected.some(job => job.manualDispatch?.stage === "preparing" && job.manualDispatch.allowAutomaticFallback === false);
    if (!ports.online(request.workerId)) {
        if (fixedTarget || selected.some(job => job.manualDispatch || job.automaticWorkerId))
            throw new Error("目标服务器未连接；保留原任务，未改派其他服务器。");
        if (selected.every(job => job.status === "pending" && !job.commandId)) {
            for (const job of selected)
                job.manualDispatchNotice = "目标服务器未连接，已回到自动派发队列。";
            await ports.save(queue);
            return { status: "submitted", fallbackToAutomatic: true, indices, message: "目标服务器未连接，已回到本机自动派发队列。" };
        }
    }
    else if (!ports.supports(request.workerId))
        throw new Error("目标 Worker 尚不支持手动派发，请更新其 Agent/Scheduler。");
    if (ports.observeOriginal) {
        for (const job of selected)
            await ports.observeOriginal(plan, job);
        queue = await ports.load();
        const refreshed = currentSelection(queue);
        plan = refreshed.plan;
        selected.splice(0, selected.length, ...refreshed.jobs);
    }
    const reservationId = (0, node_crypto_1.randomUUID)();
    const previousPlacements = new Map(selected.map(job => [job.index, job.manualDispatch]));
    const restriction = fixedTarget ? { allowAutomaticFallback: false } : {};
    for (const job of selected)
        job.manualDispatch = { workerId: request.workerId, gpuId,
            ...(automatic ? { gpuSelection: "automatic" } : {}), ...restriction, stage: "preparing", batchId: reservationId };
    let committed = false;
    const stopped = new Set();
    const blockedDecisions = new Map();
    try {
        await ports.save(queue); // Reserve before sync/stop: automatic allocation must skip this batch.
        if (ports.online(request.workerId))
            await ports.prepare(plan);
        else if (fixedTarget)
            throw new Error("已确认的目标服务器已断开；未改派其他服务器。");
        queue = await ports.load();
        const prepared = currentSelection(queue, reservationId);
        for (const job of prepared.jobs)
            if (job.commandId && job.workerId) {
                if (fixedTarget && !ports.online(request.workerId))
                    throw new Error("已确认的目标服务器已断开；未继续停止原任务。");
                ports.assertCurrent();
                await ports.stop(prepared.plan, job);
                stopped.add(job.index);
                job.status = "cancelled";
                job.executionState = "missing";
            }
        ports.assertCurrent();
        await ports.save(queue);
        if (fixedTarget && !ports.online(request.workerId))
            throw new Error("已确认的目标服务器已断开；未继续审核。");
        const reviewed = await ports.review(prepared.plan, prepared.jobs);
        if (reviewed === false)
            return { status: "cancelled", message: "文件审核已取消，未启动本批任务。" };
        // r82：三态消费——数组=接受子集；对象={accepted, blocked}成对；其余（true）=全部接受。
        // blocked 条目是隔离准入排除（本轮不派发），不得借用 retainExistingOutputs 的"用户保留"语义。
        if (reviewed && !Array.isArray(reviewed) && typeof reviewed === "object")
            for (const row of reviewed.blocked || [])
                if (Number.isInteger(Number(row?.index)))
                    blockedDecisions.set(Number(row.index), row);
        const approved = reviewed === true ? indices : Array.isArray(reviewed) ? reviewed : reviewed.accepted || [];
        const accepted = selected.filter(job => !blockedDecisions.has(job.index) && approved.includes(job.index));
        const blockedIndices = indices.filter(index => blockedDecisions.has(index));
        const retainedIndices = indices.filter(index => !blockedDecisions.has(index) && !approved.includes(index));
        const reviewResult = { workflowId: plan.id, indices: accepted.map(job => job.index), blockedIndices, retainedIndices,
            blocked: blockedIndices.length, retained: retainedIndices.length };
        const online = ports.online(request.workerId);
        if (!online && fixedTarget)
            throw new Error("已确认的目标服务器已断开；未改派其他服务器。");
        if (online) {
            if (!ports.supports(request.workerId))
                throw new Error("目标 Worker 尚不支持手动派发，请更新其 Agent/Scheduler。");
        }
        ports.assertCurrent();
        const batch = new Map();
        const commitReview = (latest) => {
            const current = currentSelection(latest, reservationId).plan;
            for (const original of selected.filter(job => !accepted.includes(job))) {
                const job = current.jobs.find(row => row.index === original.index);
                if (!job)
                    continue;
                const decision = blockedDecisions.get(original.index);
                if (decision) {
                    // Only the successful exact stop above permits retiring the old execution.
                    // Keep its ownership/log history; a blocked replacement has no launch identity.
                    if (job.commandId && stopped.has(job.index)) {
                        job.history = [...(job.history || []), { attempt: job.attempt || 0, status: "cancelled", commandId: job.commandId,
                                workerId: job.workerId, outputDir: job.outputDir, logPath: job.logPath || original.logPath, finishedAt: job.finishedAt,
                                stopReason: "manual-dispatch-isolation" }];
                        Object.assign(job, { status: "pending", localQueueOnly: true, commandId: undefined, nextCommandId: undefined,
                            workerId: undefined, gpuId: undefined, gpuIds: undefined, runKey: undefined, startIntent: undefined, dispatchConsent: undefined,
                            dispatchAdmissionTrace: undefined, dispatchAcknowledgedAt: undefined, lastDispatchAttemptAt: undefined,
                            nativeStartProof: undefined, trustedTerminalProof: undefined, trustedTerminalStatus: undefined,
                            executionState: undefined, resultState: undefined, completionState: undefined, runtimeDiagnostics: undefined,
                            exitCode: undefined, statusQueryError: undefined, verificationQueryError: undefined, lastObservedAt: undefined,
                            tmuxWindowId: undefined, tmuxPane: undefined, tmuxSession: undefined, logPath: undefined, historyLogIdentity: undefined,
                            finishedAt: undefined, error: undefined, automaticRetry: undefined, gpuMemoryReservation: undefined,
                            trainingRecovery: undefined, originalExecution: undefined, artifacts: undefined, artifactError: undefined,
                            artifactRetryAfter: undefined, artifactStageBlock: undefined, latestArtifactSync: undefined,
                            mirroredWorkerIds: undefined, fragmentWorkerIds: undefined });
                    }
                    // 隔离未完成/核验未知：job 保持可见 pending、清掉手动派发身份（不得占用派发身份），
                    // 打 job 级阻断标记+如实原因——它是"待重新审核"，不是"用户保留/沿用完成"。
                    Object.assign(job, { manualDispatch: undefined, manualDispatchNotice: undefined, retainExistingOutputs: undefined,
                        automaticWorkerId: automatic ? request.workerId : undefined });
                    recordIsolationBlock(job, decision);
                    continue;
                }
                Object.assign(job, { manualDispatch: undefined, retainExistingOutputs: true, status: "cancelled", manualDispatchNotice: "保留已有完成产物，本次未派发。" });
            }
            for (const original of accepted) {
                const job = current.jobs.find(row => row.index === original.index);
                if (!job || (job.commandId || "") !== identities.get(job.index))
                    throw new Error("任务已变化，未派发。");
                job.history = [...(job.history || []), ...(job.commandId ? [{ attempt: 0, status: job.status, commandId: job.commandId,
                            workerId: job.workerId, outputDir: job.outputDir, logPath: job.logPath,
                            stopReason: "manual-dispatch" }] : [])];
                Object.assign(job, { nextCommandId: request.expectedNextCommands?.[job.index] || ports.newCommandId(), commandId: undefined, workerId: undefined, gpuId: undefined, gpuIds: undefined, researchPlacement: undefined,
                    runKey: undefined, status: "pending", lifecycleProtocol: 2, actualExecutionMode: current.executionMode,
                    executionState: undefined, resultState: undefined, finishedAt: undefined, error: undefined,
                    runtimeDiagnostics: undefined, completionState: undefined, exitCode: undefined,
                    stopIntent: undefined, automaticRetry: undefined, recallRequested: undefined, reassignmentPending: undefined,
                    unavailable: undefined, cleanup: undefined, outputRetiredAt: undefined, trainingRecovery: undefined, retainExistingOutputs: undefined,
                    // r82：走到这里=用户经既有审核路径、精确声明未变（上方身份核对）且本轮隔离完成核验通过，
                    // 随同一次 save 事务性解除阻断标记——除此之外任何路径（投影/合并/重排/重试）都不得清标。
                    outputIsolationBlocked: undefined,
                    trustedTerminalStatus: undefined, trustedTerminalProof: undefined, nativeStartProof: undefined, verifiedCompletion: undefined,
                    admissionRejection: undefined, formalConflictEvidence: undefined, originalExecution: undefined,
                    statusQueryError: undefined, lastObservedAt: undefined, tmuxWindowId: undefined, tmuxPane: undefined, tmuxSession: undefined,
                    logPath: undefined, historyLogIdentity: undefined,
                    socketPath: undefined, recallSocketPath: undefined, recallOperationId: undefined, recallWorkerBinding: undefined,
                    artifacts: undefined, artifactError: undefined, artifactRetryAfter: undefined, artifactStageBlock: undefined, latestArtifactSync: undefined, mirroredWorkerIds: undefined, fragmentWorkerIds: undefined,
                    automaticWorkerId: automatic ? request.workerId : undefined,
                    gpuMemoryReservation: undefined, gpuMemoryWaitReason: undefined, reassignmentWorkerId: undefined,
                    manualDispatchNotice: automatic ? DistributedPlanQueue_1.AUTOMATIC_GPU_WAIT_NOTICE : online ? undefined : "目标服务器未连接，已回到自动派发队列。",
                    checkpointTestOnly: undefined, localQueueOnly: true, blockReason: automatic ? "等待所选服务器的可用显卡与显存预算。" : online ? undefined : "目标服务器未连接，已回到自动派发队列。",
                    manualDispatch: !automatic && online ? { workerId: request.workerId, gpuId, stage: "ready", batchId: reservationId, ...restriction } : undefined });
                if (job.manualDispatch)
                    batch.set(manualDispatchKey(current, job), "unprocessed");
            }
            return latest;
        };
        if (ports.commitReview)
            await ports.commitReview(commitReview);
        else
            await ports.save(commitReview(await ports.load()));
        committed = true;
        const { blocked, retained } = reviewResult;
        if (!accepted.length)
            return { status: blocked ? "blocked" : "completed", ...reviewResult,
                message: (blocked ? "产物隔离尚未核实，保留等待；本批未派发" : "已保留已有产物；本批未派发") + manualReviewSummary(blocked, retained) + "。" };
        // Only unbound UI requests can fall back before sending.
        await ports.tick(batch);
        return { status: "submitted", fallbackToAutomatic: !online || [...batch.values()].includes("automatic"), ...reviewResult,
            message: (batch.size ? manualDispatchSummary(batch) : online ? "本机已保存派发意图，等待所选服务器自动选卡" : "目标服务器未连接，已回到本机自动派发队列") + manualReviewSummary(blocked, retained) };
    }
    finally {
        if (!committed) {
            const release = (latest) => {
                let changed = false;
                for (const p of latest.plans)
                    if (p.id === plan.id)
                        for (const job of p.jobs)
                            if (identities.get(job.index) === (job.commandId || "") && job.manualDispatch?.stage === "preparing" && job.manualDispatch.batchId === reservationId) {
                                const unchanged = p.projectId === plan.projectId && p.revision === plan.revision && p.codeFingerprint === plan.codeFingerprint
                                    && binding(job) === bindings.get(job.index);
                                job.manualDispatch = !stopped.has(job.index) && unchanged ? previousPlacements.get(job.index) : undefined;
                                // A restored reservation must still respect an isolation failure observed during this review.
                                const decision = blockedDecisions.get(job.index);
                                if (unchanged && decision && !job.outputIsolationBlocked)
                                    recordIsolationBlock(job, decision);
                                changed = true;
                            }
                return changed ? { ...latest } : latest;
            };
            if (ports.commitReview)
                await ports.commitReview(release, true);
            else
                await ports.save(release(await ports.load()));
        }
    }
}
async function dispatchReadyManualJobs(ports, batch) {
    if (batch && !batch.size)
        return;
    const queue = await ports.load();
    for (const plan of queue.plans)
        for (const job of plan.jobs) {
            // r82：ready 清扫先核最新持久队列里的隔离阻断——阻断 job 留在 ready 状态等待重新审核，
            // 绝不发送、不清标记、不产生新副作用（现场缺口：手动 ready 路径此前无隔离概念）。
            if (job.lifecycleProtocol !== 2 || typeof job.command !== "string" || !job.command.trim()
                || job.manualDispatch?.stage !== "ready" || job.commandId || job.status !== "pending" || job.outputIsolationBlocked)
                continue;
            const key = batch ? manualDispatchKey(plan, job) : "";
            if ((batch && batch.get(key) !== "unprocessed") || job.stopIntent || job.recallRequested || job.unavailable || job.retainExistingOutputs)
                continue;
            if (ports.allowedJob && !ports.allowedJob(plan, job))
                continue;
            ports.assertCurrent();
            const placement = job.manualDispatch;
            if (!ports.online(placement.workerId)) {
                if (placement.allowAutomaticFallback === false || ports.allowAutomaticFallback === false) {
                    batch?.set(key, "unsent");
                    job.manualDispatchNotice = job.blockReason = "已确认的目标服务器未连接；保留选择，等待重连。";
                    await ports.save(queue);
                    continue;
                }
                batch?.set(key, "automatic");
                job.manualDispatch = undefined;
                job.manualDispatchNotice = job.blockReason = "目标服务器未连接，已回到自动派发队列。";
                await ports.save(queue);
                continue;
            }
            if (!ports.supports(placement.workerId)) {
                batch?.set(key, "unsent");
                job.manualDispatchNotice = job.blockReason = "请更新目标 Worker 的 Agent/Scheduler 后继续手动派发。";
                await ports.save(queue);
                continue;
            }
            // 申请身份先落 const（返回契约 string）：保存可能原地剥回 job 对象，回执过滤必须持有原申请ID。
            const placedCommandId = job.nextCommandId || ports.newCommandId();
            Object.assign(job, { workerId: placement.workerId, gpuId: placement.gpuId, ...(placement.gpuIds ? { gpuIds: [...placement.gpuIds] } : {}), commandId: placedCommandId,
                status: "dispatching", ...(job.lifecycleProtocol === 2 ? { startIntent: { commandId: placedCommandId, workerId: placement.workerId, gpuId: placement.gpuId, ...(placement.gpuIds ? { gpuIds: [...placement.gpuIds] } : {}) } } : {}),
                manualDispatch: { ...placement, stage: "sent" }, manualDispatchNotice: undefined, blockReason: undefined });
            job.runKey = job.commandId;
            job.nextCommandId = undefined;
            // Persist exact identity before the one and only POST — in the managed domain this same save
            // is the unified consent point; a denied intent is rewound to stage=ready by the save itself.
            const admission = await ports.save(queue, { dispatchAdmission: true });
            if ((0, UnifiedDispatchAdmission_1.dispatchAdmissionDenied)(admission, plan.id, job.index, placedCommandId)) {
                // A denied reapplication can restore an already active identity instead of a ready job.
                batch?.set(key, !job.commandId && job.nextCommandId === placedCommandId ? "waiting" : "unprocessed");
                continue;
            }
            // Admission already persisted the intent. Never overwrite a concurrent
            // observation with this pre-transport queue, including on a lost reply.
            try {
                await ports.send(plan, job);
                batch?.set(key, "requested");
            }
            catch (error) {
                if (error?.dispatchNotSent === true && ports.releaseUnsent) {
                    await ports.releaseUnsent(plan, job, error);
                    batch?.set(key, "unsent");
                    return; // The latest queue was updated under its lease; never save this stale snapshot over it.
                }
                batch?.set(key, "unknown");
                ports.reportUnknownSend(placedCommandId, "派发请求状态待查询：" + placedCommandId + " · " + String(error?.message || error));
            }
        }
}
