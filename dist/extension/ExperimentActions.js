"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.receiveExperimentStatus = receiveExperimentStatus;
exports.experimentAction = experimentAction;
const node_crypto_1 = require("node:crypto");
const DistributedPlanQueue_1 = require("../features/DistributedPlanQueue");
const receipts = new WeakMap();
function receiveExperimentStatus(host, clientActionId, status, command, message, extra) {
    const slot = receipts.get(host)?.get(clientActionId);
    if (!slot || slot.command !== command)
        return false;
    if (status !== "running" && !slot.status) {
        slot.status = status;
        slot.message = String(message || "");
        const candidate = extra?.transferTarget;
        if (command === "reassignWorkerTask" && status === "submitted" && typeof candidate?.workerId === "string" &&
            candidate.workerId.trim() && typeof candidate.commandId === "string" && candidate.commandId.trim())
            slot.transferTarget = { workerId: candidate.workerId, commandId: candidate.commandId };
    }
    return true;
}
async function experimentAction(host, message, vscode, post) {
    const requestId = message?.requestId;
    const result = (text, error = false) => ({ type: "experimentActionResult", requestId, message: text, ...(error ? { error: true } : {}) });
    let reply;
    try {
        const owner = host.captureProjectContext(), client = host.client;
        const assertCurrent = () => {
            if (!owner.root || message.root !== owner.root || message.projectGeneration !== owner.generation ||
                owner.signal?.aborted || host.client !== client || !host.projectContextIsCurrent(owner))
                throw Error("项目或连接已变化，请在原项目核对任务。");
        };
        assertCurrent();
        const { action, target } = message;
        if (!["check", "stop", "transfer", "retry"].includes(action) || !target ||
            ![target.workerId, target.commandId, target.planFile, target.workflowId, target.projectId].every(x => typeof x === "string" && x.trim() === x && x) ||
            target.projectId !== (0, DistributedPlanQueue_1.canonicalProjectId)(owner.root) || !Number.isSafeInteger(target.index) || target.index < 0)
            throw Error("项目或任务身份不完整，未执行。");
        const { workerId, workflowId, commandId, planFile, projectId, index } = target;
        if (action === "check") {
            const state = await host.createLocalApiMethods()["tasks.list"]({
                workerId, workflowId, commandId, jobIndex: index, includeEvidence: true, requireComplete: true,
            }, undefined, { signal: owner.signal });
            assertCurrent();
            const rows = state.jobLifecycle.filter((row) => row.projectId === projectId && row.workerId === workerId &&
                row.workflowId === workflowId && row.commandId === commandId && row.index === index && row.planFile === planFile);
            if (state.projectId !== projectId || rows.length !== 1 || state.queueState === "stale")
                throw Error("未取得唯一的当前任务记录，请核对原任务。");
            const row = rows[0];
            if (row.queryError || row.statusQueryError)
                throw Error(row.queryError || row.statusQueryError);
            reply = result([workerId, commandId, "任务 " + (row.status || "未知"), "执行 " + (row.executionState || "未知"),
                "产物 " + (row.resultState || "未知"), state.queriedAt].filter(Boolean).join(" · "));
        }
        else {
            const currentJob = async () => {
                const queue = await host.loadDistributedQueue(owner.root);
                assertCurrent();
                const plans = queue.plans.filter((p) => p.id === workflowId);
                const jobs = plans[0]?.jobs.filter((job) => job.index === index);
                const job = jobs?.[0];
                if (host.distributedQueueStorageDiagnostics?.status === "stale" || plans.length !== 1 || plans[0].projectId !== projectId ||
                    plans[0].planFile !== planFile || jobs?.length !== 1 || job.commandId !== commandId || job.workerId !== workerId ||
                    job.lifecycleProtocol !== 2)
                    throw Error("任务身份已变化或仅允许只读核对。");
                if (action === "stop" && ["stopped", "completed", "cancelled", "failed"].includes(job.status))
                    throw Error("任务已结束，请核对原回执。");
                return job;
            };
            const job = await currentJob();
            if (action === "stop") {
                const detail = [owner.root, planFile, "工作流 " + workflowId, "任务 " + index, "Worker " + workerId,
                    "命令 " + commandId, "保留任务记录、日志和产物。"].join("\n");
                const decision = await vscode.window.showWarningMessage("停止这一个任务？", { modal: true, detail }, "停止任务");
                if (decision !== "停止任务")
                    return post(result("已取消停止任务。"));
                assertCurrent();
                await currentJob();
            }
            assertCurrent();
            if (action === "transfer" && !["pending", "queued"].includes(job.status))
                throw Error("仅允许转移排队或未开始任务。");
            if (action === "retry" && !["stopped", "cancelled", "failed"].includes(job.status) &&
                !(job.status === "unknown" && job.executionState === "missing" && !job.statusQueryError))
                throw Error("当前状态不可重试，请先核对任务。");
            // Use the original command path for worker selection, target rechecks and all native confirmations.
            const command = action === "stop" ? "stopExperiment" : action === "retry" ? "retryDistributedJob" : "reassignWorkerTask";
            const clientActionId = "editor-" + (0, node_crypto_1.randomUUID)();
            const slots = receipts.get(host) || new Map();
            receipts.set(host, slots);
            const receipt = { command };
            slots.set(clientActionId, receipt);
            try {
                await host.handleMessage({ command, clientActionId, planId: workflowId, planFile, workerId, commandId, jobIndex: index,
                    ...(action === "transfer" ? { experimentIndex: index, runKey: commandId, taskStatus: job.status } : {}) });
                assertCurrent();
                const { status, message: text, transferTarget } = receipt;
                if (!status)
                    throw Error("未收到最终操作回执，请查原请求，勿重复提交。");
                const fallback = status === "completed" ? (action === "stop" ? "已确认停止原任务。" : "操作已返回，请核对任务状态。")
                    : status === "submitted" ? "请求已提交，执行状态以查询为准。"
                        : status === "cancelled" ? "操作已取消。" : status === "unknown" ? "操作结果待核对，请勿重复提交。" : "操作失败。";
                reply = { ...result(text && text !== status ? text : fallback, !["completed", "submitted", "cancelled"].includes(status)), status, ...(transferTarget ? { transferTarget } : {}) };
            }
            finally {
                slots.delete(clientActionId);
            }
        }
    }
    catch (error) {
        reply = result(error.message || String(error), true);
    }
    return post(reply);
}
