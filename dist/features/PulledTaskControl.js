"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.taskQuery = taskQuery;
exports.queryTask = queryTask;
exports.stopPulledTask = stopPulledTask;
exports.observeQueuedRecall = observeQueuedRecall;
exports.recallQueuedTask = recallQueuedTask;
exports.queuedRecallDeclaration = queuedRecallDeclaration;
exports.settleQueuedRecall = settleQueuedRecall;
exports.returnPulledJobToLocal = returnPulledJobToLocal;
const TaskLifecycle_1 = require("./TaskLifecycle");
const node_crypto_1 = require("node:crypto");
const VerifiedCompletion_1 = require("./VerifiedCompletion");
function taskQuery(plan, job) {
    const socketPath = job.recallRequested && job.recallSocketPath || job.observation?.tmux?.socketPath || job.tmux?.socketPath || job.socketPath;
    return { lifecycleProtocol: 2, commandId: job.commandId, projectId: plan.projectId, workerId: job.workerId,
        ...(typeof socketPath === "string" && socketPath ? { socketPath } : {}),
        workflowId: plan.id, planFile: plan.planFile, planRevision: plan.revision, codeFingerprint: plan.codeFingerprint,
        globalJobId: job.globalJobId, experimentIndex: job.index, case: job.case, seed: job.seed, resultPathPolicy: "declared",
        runKey: job.commandId, planJobCount: plan.planJobCount || plan.jobs.length, enqueuedAt: plan.enqueuedAt,
        outputDir: job.outputDir, command: job.command, workingDirectory: job.workingDirectory, outputs: job.outputs, collectionResultCsv: job.collectionResultCsv, executionMode: plan.executionMode,
        mode: job.actualExecutionMode || plan.executionMode,
        checkpointTestOnly: job.actualExecutionMode === "test" && plan.executionMode === "train_test" };
}
async function queryTask(client, plan, job, timeoutMs = 8000, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error((options.executionOnly ? "停止核实查询超时" : "任务状态查询超时")
        + `（Worker ${job.workerId}，commandId ${job.commandId}）`)), timeoutMs);
    try {
        const request = { signal: controller.signal, queries: [{ ...taskQuery(plan, job),
                    ...(options.executionOnly && !job.outputDir ? { executionControlOnly: true } : {}),
                    ...(options.recallOperationId ? { recallOperationId: options.recallOperationId } : {}) }], ...(options.executionOnly ? { executionOnly: true } : { selectedOnly: true }) };
        const read = Promise.resolve().then(() => client.getWorkerTasks(job.workerId, request)).catch(error => {
            // 0.5.348 supports only an unselected execution inventory. This explicit
            // rejection may fall back to a read, never repeat the stop POST.
            if (options.executionOnly && String(error.message || error).includes("EXECUTION_INVENTORY_SELECTION_INVALID"))
                return client.getWorkerTasks(job.workerId, { signal: controller.signal, queries: request.queries });
            throw error;
        });
        const snapshot = await Promise.race([read,
            new Promise((_, reject) => controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true }))]);
        if (snapshot?.capabilities?.taskLifecycle !== 2)
            throw new Error("TASK_LIFECYCLE_PROTOCOL_REQUIRED：请更新 Worker Agent/Scheduler；未派发任务");
        if (snapshot.queryComplete !== true || snapshot.error)
            throw new Error(String(snapshot.error || "Worker 实时任务查询未完成；未确认任务已停止"));
        if (request.queries[0].socketPath && snapshot.socketPath !== request.queries[0].socketPath)
            throw new Error("TASK_SOCKET_IDENTITY_UNKNOWN：无法核实原任务的 tmux 服务。");
        const task = (snapshot.tasks || []).find((row) => (0, TaskLifecycle_1.observationMatches)(row.observation || {}, {
            commandId: job.commandId, projectId: plan.projectId, workerId: job.workerId
        }));
        if (!task)
            throw new Error("任务查询未返回所选 commandId 的证据");
        if (task.observation.queryError)
            throw new Error(task.observation.queryError);
        return { task, state: (0, TaskLifecycle_1.taskLifecycle)(task.observation), snapshot };
    }
    finally {
        clearTimeout(timer);
    }
}
// A lost start receipt may leave no pane from which to recover the socket.
// For an unbound selector the Worker reads the cancellation fence only when
// the all-socket inventory resolved a single controller endpoint.
function canFenceMissingStart(plan, job, snapshot, task) {
    const { stopIntent: stop, startIntent: start } = job;
    const obs = task.observation;
    const pendingStart = stop?.state === "pending" && stop.retainTask === true
        && stop.commandId === job.commandId && stop.workerId === job.workerId
        && start?.commandId === job.commandId && start.workerId === job.workerId;
    const confirmedStop = job.stopReason === "user" && job.trustedTerminalProof?.outcome === "cancelled"
        && (0, VerifiedCompletion_1.hasTrustedTerminalProof)(plan, job) && obs.cancelled === true;
    return job.lifecycleProtocol === 2 && (pendingStart || confirmedStop)
        && snapshot.executionOnly === true && snapshot.queryScope === "all-sockets" && snapshot.tasks.length === 1
        && task.executionState === "missing" && obs.tmux === null && obs.executionContract === "declared-command-v1"
        && !obs.executionQueryError && !obs.cancelQueryError && typeof obs.cancelled === "boolean"
        && task.workflowId === plan.id && task.experimentIndex === job.index && task.outputDir === job.outputDir
        && task.command === job.command;
}
/** The POST outcome is never a completion gate. Only a subsequent observation settles intent. */
async function stopPulledTask(client, plan, job, operationId) {
    let boundJob = job;
    let fenced = false;
    if (!taskQuery(plan, job).socketPath) {
        const observed = await queryTask(client, plan, job, 8000, { executionOnly: true });
        const socketPath = observed.task.observation?.tmux?.socketPath || observed.snapshot.socketPath;
        if (typeof socketPath !== "string" || !socketPath.startsWith("/")
            || (!observed.task.observation.tmux && !canFenceMissingStart(plan, job, observed.snapshot, observed.task)))
            throw new Error("TASK_SOCKET_IDENTITY_UNKNOWN：未确认原任务窗口所属的 tmux 服务。");
        fenced = !observed.task.observation.tmux && observed.task.observation.cancelled === true;
        boundJob = { ...job, socketPath };
    }
    const request = { ...taskQuery(plan, boundJob), lifecycleProtocol: 2, schemaVersion: 1,
        targetCommandId: job.commandId, opId: operationId, operationId, stopBoundary: "local_command" };
    let transportError;
    if (!fenced)
        void Promise.resolve().then(() => client.postWorkerAction(job.workerId, "stop-worker-task", request))
            .catch(error => { transportError = error; });
    const deadline = Date.now() + 8500;
    let observationError;
    do {
        try {
            const { task } = await queryTask(client, plan, boundJob, 8000, { executionOnly: true });
            if (task.observation.cancelled === true && !task.observation.tmux
                && !task.observation.executionQueryError && !task.observation.cancelQueryError) {
                return { status: "completed", source: "pull", ...(transportError instanceof Error ? { stopRequestError: transportError.message } : {}),
                    ...(observationError instanceof Error ? { priorObservationError: observationError.message } : {}),
                    stoppedTasks: [{ ...taskQuery(plan, boundJob), commandId: job.commandId, stopBoundary: "local_command", paneClosed: true, cacheRetired: true }], stoppedPids: [] };
            }
        }
        catch (error) {
            // A concurrent Scheduler can hold the shared nonblocking observation lock.
            // Continue the existing observation loop only for that specific transient;
            // the stop POST above is never repeated, and all other failures stay visible.
            if (!/\[Errno 11\]|Resource temporarily unavailable/i.test(String(error instanceof Error ? error.message : error)))
                throw error;
            observationError = error;
        }
        await new Promise(resolve => setTimeout(resolve, 200));
    } while (Date.now() < deadline);
    throw new Error("停止尚未核实；保留原 commandId，可主动刷新。" + (transportError instanceof Error ? transportError.message : "")
        + (observationError instanceof Error ? "；观察错误：" + observationError.message : ""));
}
/** Existing recall requests are observed without sending another cancellation. */
async function observeQueuedRecall(client, plan, job, assertCurrent) {
    const operationId = String(job.recallOperationId || "");
    if (!operationId || !job.recallSocketPath)
        return false;
    assertCurrent?.();
    const { task } = await queryTask(client, plan, job, 8000, { executionOnly: true, recallOperationId: operationId });
    assertCurrent?.();
    const proof = task.observation.queuedRecall;
    if (task.observation.cancelled === true && !task.observation.tmux && proof?.phase === "completed"
        && proof.operationId === operationId && proof.commandId === job.commandId && proof.workerId === job.workerId
        && proof.projectId === plan.projectId && proof.workflowId === plan.id && proof.experimentIndex === job.index)
        return true;
    // An explicit recheck can explain the old failure, but only exact task proof above can release the intent.
    // Background observations deliberately do not query the receipt or raise a terminal-failure notification.
    if (assertCurrent && typeof client.getWorkerOperation === "function") {
        let receipt;
        try {
            receipt = await client.getWorkerOperation(job.workerId, operationId);
        }
        catch { /* A missing or unreadable receipt is still unknown. */ }
        assertCurrent();
        const event = receipt?.latestEvent, payload = event?.payload;
        if (receipt?.terminal === true && receipt.status === "failed" && receipt.latestType === "operation_failed"
            && receipt.operationId === operationId && receipt.opId === operationId
            && event?.type === "operation_failed" && event.operationId === operationId && event.workerId === job.workerId
            && payload?.action === "stop-worker-task" && payload.opId === operationId && payload.status === "failed")
            throw new Error("QUEUED_RECALL_ORIGINAL_FAILED：原召回已失败；原任务记录和召回意图保留，未重发。");
    }
    return false;
}
/** Request the Scheduler's atomic queued-only operation; never fall back to ordinary stop. */
async function recallQueuedTask(client, plan, job, operationId, beforeSend, assertCurrent) {
    const { task, state, snapshot } = await queryTask(client, plan, job, 8000, { executionOnly: true });
    const socketPath = task.observation?.tmux?.socketPath || snapshot.socketPath;
    if (!task.observation?.tmux || typeof socketPath !== "string" || !socketPath.startsWith("/"))
        throw new Error("TASK_SOCKET_IDENTITY_UNKNOWN：未确认排队窗口所属的 tmux 服务。");
    const boundJob = { ...job, socketPath };
    if (snapshot.capabilities?.queuedRecallExact !== 1)
        throw new Error("QUEUED_RECALL_UNSUPPORTED：Worker 未声明精确排队召回能力。");
    if (state.execution !== "queued")
        throw new Error("任务已不在排队状态；未发送召回。");
    assertCurrent();
    await beforeSend(socketPath);
    assertCurrent();
    const request = { ...taskQuery(plan, boundJob), lifecycleProtocol: 2, schemaVersion: 1, queuedRecallOnly: true,
        targetCommandId: job.commandId, opId: operationId, operationId, stopBoundary: "local_command" };
    const intent = { ...boundJob, recallRequested: true, recallOperationId: operationId, recallSocketPath: socketPath };
    try {
        await client.postWorkerAction(job.workerId, "stop-worker-task", request);
    }
    catch (error) {
        // A transfer can lose the POST response while the original Worker has already recorded its receipt.
        if (client.recallSubmitted === true && await observeQueuedRecall(client, plan, intent, assertCurrent))
            return true;
        throw error;
    }
    assertCurrent();
    return observeQueuedRecall(client, plan, intent, client.recallSubmitted === true ? assertCurrent : undefined);
}
function queuedRecallDeclaration(plan, job) {
    return JSON.stringify([plan.projectId, plan.id, plan.planFile, plan.revision, plan.codeFingerprint, plan.executionMode,
        job.lifecycleProtocol, job.index, job.globalJobId, job.case, job.seed, job.attempt ?? 0, job.command,
        job.workingDirectory, job.outputs, job.outputDir, job.collectionResultCsv, job.environment, job.automaticWorkerId]);
}
/** Called under the queue write lease only after observing the exact remote recall. */
function settleQueuedRecall(queue, plan, intent, live) {
    const plans = queue.plans.filter((row) => row.id === plan.id);
    const jobs = plans[0]?.jobs.filter((row) => row.index === intent.index);
    const current = jobs?.[0];
    const observed = live?.plans.find((row) => row.id === plan.id && row.projectId === plan.projectId)?.jobs
        .find((row) => row.index === intent.index && row.commandId === intent.commandId && row.workerId === intent.workerId);
    const blocked = (job) => job.stopIntent || job.completionState === "verified" || ["running", "completed", "failed", "cancelled"].includes(job.status);
    if (plans.length !== 1 || jobs.length !== 1 || queuedRecallDeclaration(plans[0], current) !== queuedRecallDeclaration(plan, intent)
        || !intent.commandId || !intent.workerId || !intent.recallOperationId || !intent.recallWorkerBinding || !intent.recallSocketPath
        || blocked(current) || observed && blocked(observed))
        throw new Error("召回期间任务身份或状态已变化，保留原记录。");
    const matches = (operationId, workerBinding, socketPath) => operationId === intent.recallOperationId && workerBinding === intent.recallWorkerBinding && socketPath === intent.recallSocketPath;
    if (current.status === "pending") {
        // Another observer committed first. A pending row alone cannot identify that reservation.
        const last = current.history?.[current.history.length - 1], recall = last?.queuedRecall;
        if (current.localQueueOnly === true && !current.workerId && !current.commandId && !current.startIntent && !current.manualDispatch
            && !current.recallRequested && !current.recallOperationId && !current.recallWorkerBinding && !current.recallSocketPath
            && last?.stopReason === "requeue" && last.commandId === intent.commandId && last.workerId === intent.workerId
            && last.outputDir === intent.outputDir && recall && matches(recall.operationId, recall.workerBinding, recall.socketPath)
            && typeof current.nextCommandId === "string" && /^[0-9a-f]{32}$/.test(current.nextCommandId)
            && current.nextCommandId !== intent.commandId && current.nextCommandId === recall.nextCommandId)
            return { queue, nextCommandId: current.nextCommandId };
        throw new Error("本机待派任务与原召回请求不匹配，请重新核实。");
    }
    if (current.workerId !== intent.workerId || current.commandId !== intent.commandId || current.nextCommandId !== intent.nextCommandId
        || current.recallRequested !== true || !matches(current.recallOperationId, current.recallWorkerBinding, current.recallSocketPath))
        throw new Error("召回意图或任务身份已变化，请重新核实。");
    const result = returnPulledJobToLocal(queue, plan.id, intent.index, intent.commandId);
    const pending = result.plans.find((row) => row.id === plan.id).jobs.find((row) => row.index === intent.index);
    const history = pending.history[pending.history.length - 1];
    if (observed?.logPath && !history.logPath)
        history.logPath = observed.logPath;
    history.queuedRecall = { operationId: intent.recallOperationId, workerBinding: intent.recallWorkerBinding,
        socketPath: intent.recallSocketPath, nextCommandId: pending.nextCommandId };
    return { queue: result, nextCommandId: pending.nextCommandId };
}
function returnPulledJobToLocal(queue, planId, index, commandId) {
    const current = queue.plans.find((plan) => plan.id === planId)?.jobs.find((job) => job.index === index);
    if (!commandId || current?.commandId !== commandId)
        throw new Error("任务身份已变化；未重新派发。");
    if (current.lifecycleProtocol !== 2 || typeof current.command !== "string" || !current.command.trim())
        throw new Error("旧任务缺少协议 2 声明命令，不支持重新派发。");
    // Explicit cancellation/requeue starts a new execution. Reusing the stable
    // original allocation hash would hit the Scheduler's original cancel fence.
    const nextCommandId = (0, node_crypto_1.randomUUID)().replace(/-/g, "");
    return { ...queue, plans: queue.plans.map((plan) => plan.id !== planId ? plan : { ...plan,
            jobs: plan.jobs.map((job) => job.index !== index ? job : { ...job, lifecycleProtocol: 2, status: "pending",
                commandId: undefined, nextCommandId, startIntent: undefined, runKey: undefined, workerId: undefined, gpuId: undefined, manualDispatch: undefined, localQueueOnly: true,
                recallRequested: undefined, recallOperationId: undefined, recallWorkerBinding: undefined, recallSocketPath: undefined, reassignmentPending: undefined, stopIntent: undefined,
                executionState: undefined, resultState: undefined, statusQueryError: undefined, lastObservedAt: undefined,
                runtimeDiagnostics: undefined, completionState: undefined, exitCode: undefined,
                verifiedCompletion: undefined, trustedTerminalProof: undefined, latestArtifactSync: undefined, mirroredWorkerIds: undefined,
                tmuxPane: undefined, tmuxWindowId: undefined, tmuxSession: undefined, socketPath: undefined, logPath: undefined, historyLogIdentity: undefined,
                finishedAt: undefined, actualExecutionMode: undefined, admissionRejection: undefined, dispatchAcknowledgedAt: undefined, lastDispatchAttemptAt: undefined,
                error: undefined, blockReason: undefined, trustedTerminalStatus: undefined,
                history: [...(job.history || []), { commandId, status: job.status, outputDir: job.outputDir, stopReason: "requeue",
                        workerId: job.workerId, logPath: job.logPath, historyLogIdentity: job.historyLogIdentity }] }) }) };
}
