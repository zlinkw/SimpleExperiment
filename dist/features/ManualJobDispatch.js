"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dispatchManualJobs = dispatchManualJobs;
exports.dispatchReadyManualJobs = dispatchReadyManualJobs;
const DistributedPlanQueue_1 = require("./DistributedPlanQueue");
const UnifiedDispatchAdmission_1 = require("../project/UnifiedDispatchAdmission");
const VerifiedCompletion_1 = require("./VerifiedCompletion");
const node_crypto_1 = require("node:crypto");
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
    if (ports.online(request.workerId) && !ports.supports(request.workerId))
        throw new Error("目标 Worker 尚不支持手动派发，请更新其 Agent/Scheduler。");
    if (!ports.online(request.workerId) && ports.allowAutomaticFallback === false)
        throw new Error("目标服务器未连接；保留原任务，未改派其他服务器。");
    if (automatic && !ports.online(request.workerId))
        throw new Error("目标服务器未连接，请重连后选择此服务器自动派发。");
    if (!ports.online(request.workerId) && selected.every(job => job.status === "pending" && !job.commandId)) {
        for (const job of selected) {
            job.manualDispatch = undefined;
            job.automaticWorkerId = undefined;
            job.manualDispatchNotice = "目标服务器未连接，已回到自动派发队列。";
        }
        await ports.save(queue);
        return { status: "submitted", fallbackToAutomatic: true, indices };
    }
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
    if (ports.observeOriginal) {
        for (const job of selected)
            await ports.observeOriginal(plan, job);
        queue = await ports.load();
        const refreshed = currentSelection(queue);
        plan = refreshed.plan;
        selected.splice(0, selected.length, ...refreshed.jobs);
    }
    const reservationId = (0, node_crypto_1.randomUUID)();
    for (const job of selected)
        job.manualDispatch = { workerId: request.workerId, gpuId,
            ...(automatic ? { gpuSelection: "automatic" } : {}), stage: "preparing", batchId: reservationId };
    let committed = false;
    const stopped = new Set();
    try {
        await ports.save(queue); // Reserve before sync/stop: automatic allocation must skip this batch.
        if (ports.online(request.workerId))
            await ports.prepare(plan);
        queue = await ports.load();
        const prepared = currentSelection(queue, reservationId);
        for (const job of prepared.jobs)
            if (job.commandId && job.workerId) {
                ports.assertCurrent();
                await ports.stop(prepared.plan, job);
                stopped.add(job.index);
                job.status = "cancelled";
                job.executionState = "missing";
            }
        ports.assertCurrent();
        await ports.save(queue);
        const reviewed = await ports.review(prepared.plan, prepared.jobs);
        if (reviewed === false)
            return { status: "cancelled", message: "文件审核已取消，未启动本批任务。" };
        // r82：三态消费——数组=接受子集；对象={accepted, blocked}成对；其余（true）=全部接受。
        // blocked 条目是隔离准入排除（本轮不派发），不得借用 retainExistingOutputs 的"用户保留"语义。
        const blockedDecisions = new Map();
        if (reviewed && !Array.isArray(reviewed) && typeof reviewed === "object")
            for (const row of reviewed.blocked || [])
                if (Number.isInteger(Number(row?.index)))
                    blockedDecisions.set(Number(row.index), row);
        const accepted = Array.isArray(reviewed) ? selected.filter(job => reviewed.includes(job.index))
            : reviewed && typeof reviewed === "object" && !Array.isArray(reviewed)
                ? selected.filter(job => (reviewed.accepted || []).includes(job.index)) : selected;
        const online = ports.online(request.workerId);
        if (!online && ports.allowAutomaticFallback === false)
            throw new Error("已确认的目标服务器已断开；未改派其他服务器。");
        if (online) {
            if (!ports.supports(request.workerId))
                throw new Error("目标 Worker 尚不支持手动派发，请更新其 Agent/Scheduler。");
        }
        ports.assertCurrent();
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
                        automaticWorkerId: automatic ? request.workerId : undefined,
                        outputIsolationBlocked: { reason: String(decision.reason || "隔离结果未核实"),
                            stage: decision.stage === "preview" || decision.stage === "execute" || decision.stage === "verify" ? decision.stage : "execute",
                            ...(decision.code ? { code: String(decision.code) } : {}), ...(decision.operationId ? { operationId: String(decision.operationId) } : {}),
                            ...(Array.isArray(decision.codes) ? { codes: decision.codes.map(String) } : {}), ...(typeof decision.busyOnly === "boolean" ? { busyOnly: decision.busyOnly } : {}),
                            declarationKey: job.outputDir, observedAt: new Date().toISOString() } });
                    job.blockReason = (0, DistributedPlanQueue_1.outputIsolationNotice)(job);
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
                    manualDispatchNotice: automatic ? "已在所选服务器自动选卡队列中等待，沿用显存预算与并行上限。" : online ? undefined : "目标服务器未连接，已回到自动派发队列。",
                    checkpointTestOnly: undefined, localQueueOnly: true, blockReason: automatic ? "等待所选服务器的可用显卡与显存预算。" : online ? undefined : "目标服务器未连接，已回到自动派发队列。",
                    manualDispatch: !automatic && online ? { workerId: request.workerId, gpuId, stage: "ready" } : undefined });
            }
            return latest;
        };
        if (ports.commitReview)
            await ports.commitReview(commitReview);
        else
            await ports.save(commitReview(await ports.load()));
        committed = true;
        const blocked = selected.filter(job => !accepted.includes(job) && blockedDecisions.has(job.index)).length;
        if (!accepted.length)
            return { status: blocked ? "blocked" : "completed", blocked, retained: selected.length - blocked,
                indices: [], message: blocked ? "产物隔离尚未核实，保留等待；本批未派发。" : "已保留已有产物；本批未派发。" };
        // A later disconnect before sending can still fall back. Once marked sent it can only be queried.
        await ports.tick();
        return { status: "submitted", fallbackToAutomatic: !online, indices: accepted.map(job => job.index) };
    }
    finally {
        if (!committed) {
            const release = (latest) => {
                let changed = false;
                for (const p of latest.plans)
                    if (p.id === plan.id)
                        for (const job of p.jobs)
                            if (identities.get(job.index) === (job.commandId || "") && job.manualDispatch?.stage === "preparing" && job.manualDispatch.batchId === reservationId) {
                                job.manualDispatch = undefined;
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
async function dispatchReadyManualJobs(ports) {
    const queue = await ports.load();
    for (const plan of queue.plans)
        for (const job of plan.jobs) {
            // r82：ready 清扫先核最新持久队列里的隔离阻断——阻断 job 留在 ready 状态等待重新审核，
            // 绝不发送、不清标记、不产生新副作用（现场缺口：手动 ready 路径此前无隔离概念）。
            if (job.lifecycleProtocol !== 2 || typeof job.command !== "string" || !job.command.trim()
                || job.manualDispatch?.stage !== "ready" || job.commandId || job.status !== "pending" || job.outputIsolationBlocked
                || (ports.allowedJob && !ports.allowedJob(plan, job)))
                continue;
            ports.assertCurrent();
            const placement = job.manualDispatch;
            if (!ports.online(placement.workerId)) {
                if (ports.allowAutomaticFallback === false) {
                    job.manualDispatchNotice = job.blockReason = "已确认的目标服务器未连接；保留选择，等待重连。";
                    await ports.save(queue);
                    continue;
                }
                job.manualDispatch = undefined;
                job.manualDispatchNotice = job.blockReason = "目标服务器未连接，已回到自动派发队列。";
                await ports.save(queue);
                continue;
            }
            if (!ports.supports(placement.workerId)) {
                job.manualDispatchNotice = job.blockReason = "请更新目标 Worker 的 Agent/Scheduler 后继续手动派发。";
                await ports.save(queue);
                continue;
            }
            // 申请身份先落 const（返回契约 string）：保存可能原地剥回 job 对象，回执过滤必须持有原申请ID。
            const placedCommandId = job.nextCommandId || ports.newCommandId();
            Object.assign(job, { workerId: placement.workerId, gpuId: placement.gpuId, ...(placement.gpuIds ? { gpuIds: [...placement.gpuIds] } : {}), commandId: placedCommandId,
                status: "dispatching", ...(job.lifecycleProtocol === 2 ? { startIntent: { commandId: placedCommandId, workerId: placement.workerId, gpuId: placement.gpuId, ...(placement.gpuIds ? { gpuIds: [...placement.gpuIds] } : {}) } } : {}),
                manualDispatch: { ...placement, stage: "sent" } });
            job.runKey = job.commandId;
            job.nextCommandId = undefined;
            // Persist exact identity before the one and only POST — in the managed domain this same save
            // is the unified consent point; a denied intent is rewound to stage=ready by the save itself.
            const admission = await ports.save(queue, { dispatchAdmission: true });
            if ((0, UnifiedDispatchAdmission_1.dispatchAdmissionDenied)(admission, plan.id, job.index, placedCommandId))
                continue;
            try {
                await ports.send(plan, job);
            }
            catch (error) {
                if (error?.dispatchNotSent === true && ports.releaseUnsent) {
                    await ports.releaseUnsent(plan, job, error);
                    return; // The latest queue was updated under its lease; never save this stale snapshot over it.
                }
                job.blockReason = "派发请求状态待查询：" + String(error.message || error);
            }
            await ports.save(queue);
        }
}
