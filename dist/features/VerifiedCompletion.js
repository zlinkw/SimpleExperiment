"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.completionIdentity = completionIdentity;
exports.hasVerifiedCompletion = hasVerifiedCompletion;
exports.verifiedCompletionProjection = verifiedCompletionProjection;
exports.projectVerifiedTaskOperations = projectVerifiedTaskOperations;
exports.trustedTerminalProofFor = trustedTerminalProofFor;
exports.hasTrustedTerminalProof = hasTrustedTerminalProof;
exports.newerLiveExecution = newerLiveExecution;
exports.nextVerifiedCompletion = nextVerifiedCompletion;
const TaskLifecycle_1 = require("./TaskLifecycle");
function completionIdentity(plan, job) {
    const identity = [plan.projectId, plan.id, job.index, job.workerId, job.commandId, job.outputDir, job.collectionResultCsv || ""];
    if (job.command)
        identity.push(job.command, job.outputs);
    return JSON.stringify(identity);
}
function hasVerifiedCompletion(plan, job) {
    const proof = job.verifiedCompletion;
    return Boolean(job.lifecycleProtocol === 2 && typeof job.command === "string" && job.command.trim()
        && !job.unavailable && !job.retainExistingOutputs && job.commandId && plan.projectId && job.workerId && job.outputDir
        && proof?.schemaVersion === 1 && proof.exitCode === 0 && Number.isFinite(Date.parse(proof.verifiedAt))
        && proof.identity === completionIdentity(plan, job));
}
function verifiedCompletionProjection(plan, job) {
    if (!hasVerifiedCompletion(plan, job))
        return {};
    return { status: "completed", executionState: "exited", resultState: "complete", completionState: "verified",
        exitCode: 0, statusQueryError: undefined, error: undefined, blockReason: undefined, runtimeDiagnostics: undefined };
}
/** Project only a uniquely matched, verified task onto its stale acceptance event. */
function projectVerifiedTaskOperations(operations, queue, projectId) {
    if (!projectId || !Array.isArray(queue?.plans))
        return operations;
    const verified = new Map();
    for (const plan of queue.plans) {
        if (plan.projectId !== projectId || !Array.isArray(plan.jobs))
            continue;
        for (const job of plan.jobs) {
            if (!hasVerifiedCompletion(plan, job))
                continue;
            const rows = verified.get(job.commandId) || [];
            rows.push({ plan, job });
            verified.set(job.commandId, rows);
        }
    }
    return Object.fromEntries(Object.entries(operations).map(([id, row]) => {
        if (!row || row.action !== "start-worker-task" || row.type !== "operation_progress"
            || !["queued", "running", "accepted"].includes(row.status) || row.operationId && row.operationId !== id
            || row.commandId !== id || row.projectId !== projectId)
            return [id, row];
        const candidates = verified.get(id) || [];
        if (candidates.length !== 1)
            return [id, row];
        const matches = candidates.filter(({ plan, job }) => row.workflowId === plan.id
            && row.workerId === job.workerId && row.experimentIndex === job.index && row.outputDir === job.outputDir
            && row.command === job.command && JSON.stringify(row.outputs) === JSON.stringify(job.outputs));
        if (matches.length !== 1)
            return [id, row];
        return [id, { ...row, status: "completed", type: "operation_completed", exitCode: 0,
                completionState: "verified", finishedAt: matches[0].job.verifiedCompletion.verifiedAt,
                message: "任务执行和声明产物已确认完成。" }];
    }));
}
function trustedTerminalProofFor(plan, job, outcome, now, exactPane = false) {
    return { schemaVersion: 1, identity: completionIdentity(plan, job), provenAt: new Date(now).toISOString(), outcome, ...(exactPane ? { exactPane: true } : {}) };
}
function hasTrustedTerminalProof(plan, job) {
    const proof = job.trustedTerminalProof;
    return Boolean(proof?.schemaVersion === 1 && ["completed", "failed", "cancelled"].includes(proof.outcome)
        && (!job.command || proof.outcome === "cancelled" || proof.exactPane === true)
        && Number.isFinite(Date.parse(proof.provenAt)) && job.commandId && plan.projectId && job.workerId
        && proof.identity === completionIdentity(plan, job));
}
function newerLiveExecution(observation, state, provenAt, declared = false) {
    return Boolean(!observation.queryError && !observation.executionQueryError
        && (!declared || observation.executionContract === "declared-command-v1" && observation.observedManagedWindow === true)
        && Date.parse(String(observation.evidence?.execution?.networkStartedAt || "")) > Date.parse(provenAt)
        && observation.tmux?.dead === false && /^@\d+$/.test(observation.tmux.windowId || "")
        && /^%\d+$/.test(observation.tmux.paneId || "") && ["queued", "starting", "running"].includes(state.execution));
}
function nextVerifiedCompletion(plan, job, observation, state, now) {
    if (job.lifecycleProtocol !== 2 || typeof job.command !== "string" || !job.command.trim())
        return undefined;
    const exact = !observation.queryError;
    const confirmed = hasVerifiedCompletion(plan, job);
    if (confirmed && newerLiveExecution(observation, state, job.verifiedCompletion.verifiedAt, Boolean(job.command)))
        return undefined;
    const newer = (lane) => !confirmed || Date.parse(String(observation.evidence?.[lane]?.networkStartedAt || "")) > Date.parse(job.verifiedCompletion.verifiedAt);
    const executionIssue = exact && newer("execution") && !observation.executionQueryError && observation.executionContract === "declared-command-v1"
        && observation.observedManagedWindow === true && (0, TaskLifecycle_1.exactExitedPane)(observation.tmux) && state.execution === "failed";
    const artifactIssue = exact && newer("artifacts") && !observation.resultQueryError && (observation.artifactIssue
        || observation.result && (typeof observation.result.runId === "string" && Boolean(observation.result.runId) && observation.result.runId !== job.commandId || observation.result.identityMatches === false
            || observation.result.runId === job.commandId && (observation.result.status === "failed"
                || observation.result.present === false || observation.result.artifactsComplete === false)));
    if (executionIssue || artifactIssue)
        return undefined;
    if (confirmed)
        return job.verifiedCompletion;
    const currentExitConfirmed = !observation.executionQueryError && observation.executionContract === "declared-command-v1"
        && observation.observedManagedWindow === true && (0, TaskLifecycle_1.exactExitedPane)(observation.tmux) && observation.tmux?.exitCode === 0
        && (!hasTrustedTerminalProof(plan, job) || job.trustedTerminalProof.outcome === "completed"
            || Date.parse(String(observation.evidence?.execution?.networkStartedAt || "")) > Date.parse(job.trustedTerminalProof.provenAt));
    const executionConfirmed = observation.executionContract === "declared-command-v1" && (currentExitConfirmed
        || hasTrustedTerminalProof(plan, job) && job.trustedTerminalProof.outcome === "completed" && job.trustedTerminalProof.exactPane === true
            && Date.parse(String(observation.evidence?.artifacts?.networkStartedAt || "")) >= Date.parse(job.trustedTerminalProof.provenAt)
            && !newerLiveExecution(observation, state, job.trustedTerminalProof.provenAt, true));
    if (exact && !observation.resultQueryError && executionConfirmed && state.result === "complete")
        return { schemaVersion: 1, identity: completionIdentity(plan, job), verifiedAt: new Date(now).toISOString(), exitCode: 0 };
    return undefined;
}
