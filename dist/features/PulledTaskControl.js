"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.taskQuery = taskQuery;
exports.queryTask = queryTask;
exports.stopPulledTask = stopPulledTask;
exports.observeQueuedRecall = observeQueuedRecall;
exports.recallQueuedTask = recallQueuedTask;
exports.returnPulledJobToLocal = returnPulledJobToLocal;
const TaskLifecycle_1 = require("./TaskLifecycle");
const node_crypto_1 = require("node:crypto");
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
/** The POST outcome is never a completion gate. Only a subsequent observation settles intent. */
async function stopPulledTask(client, plan, job, operationId) {
    let boundJob = job;
    if (!taskQuery(plan, job).socketPath) {
        const observed = await queryTask(client, plan, job, 8000, { executionOnly: true });
        const socketPath = observed.task.observation?.tmux?.socketPath || observed.snapshot.socketPath;
        if (!observed.task.observation?.tmux || typeof socketPath !== "string" || !socketPath.startsWith("/"))
            throw new Error("TASK_SOCKET_IDENTITY_UNKNOWN：未确认原任务窗口所属的 tmux 服务。");
        boundJob = { ...job, socketPath };
    }
    const request = { ...taskQuery(plan, boundJob), lifecycleProtocol: 2, schemaVersion: 1,
        targetCommandId: job.commandId, opId: operationId, operationId, stopBoundary: "local_command" };
    let transportError;
    void Promise.resolve().then(() => client.postWorkerAction(job.workerId, "stop-worker-task", request))
        .catch(error => { transportError = error; });
    const deadline = Date.now() + 8500;
    do {
        const { task } = await queryTask(client, plan, boundJob, 8000, { executionOnly: true });
        if (task.observation.cancelled === true && !task.observation.tmux) {
            return { status: "completed", source: "pull", stoppedTasks: [{ ...taskQuery(plan, boundJob),
                        commandId: job.commandId, stopBoundary: "local_command", paneClosed: true, cacheRetired: true }], stoppedPids: [] };
        }
        await new Promise(resolve => setTimeout(resolve, 200));
    } while (Date.now() < deadline);
    throw new Error("停止尚未核实；保留原 commandId，可主动刷新。" + (transportError instanceof Error ? transportError.message : ""));
}
/** Existing recall requests are observed without sending another cancellation. */
async function observeQueuedRecall(client, plan, job) {
    const operationId = String(job.recallOperationId || "");
    if (!operationId || !job.recallSocketPath)
        return false;
    const { task } = await queryTask(client, plan, job, 8000, { executionOnly: true, recallOperationId: operationId });
    const proof = task.observation.queuedRecall;
    return task.observation.cancelled === true && !task.observation.tmux && proof?.phase === "completed"
        && proof.operationId === operationId && proof.commandId === job.commandId && proof.workerId === job.workerId
        && proof.projectId === plan.projectId && proof.workflowId === plan.id && proof.experimentIndex === job.index;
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
    await client.postWorkerAction(job.workerId, "stop-worker-task", request);
    assertCurrent();
    return observeQueuedRecall(client, plan, { ...boundJob, recallRequested: true, recallOperationId: operationId, recallSocketPath: socketPath });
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
