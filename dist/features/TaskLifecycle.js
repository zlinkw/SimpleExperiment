"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exactExitedPane = exactExitedPane;
exports.taskLifecycle = taskLifecycle;
exports.observationMatches = observationMatches;
const RuntimeDiagnostics_1 = require("./RuntimeDiagnostics");
function exactExitedPane(pane) {
    return pane?.dead === true && /^@\d+$/.test(pane.windowId || "") && /^%\d+$/.test(pane.paneId || "") && Number.isInteger(pane.exitCode);
}
function taskLifecycle(value) {
    let execution = "missing", result = value.result === null ? "incomplete" : "unverified";
    if (value.queryError)
        return { execution: "unknown", result: "unverified", status: "unknown", message: value.queryError };
    if (value.executionContract === "declared-command-v1") {
        const pane = value.executionQueryError ? undefined : value.tmux;
        const execution = value.executionQueryError ? "unknown" : !pane ? "missing" : pane.dead
            ? value.observedManagedWindow !== true || !exactExitedPane(pane) ? "unknown" : pane.exitCode === 0 ? "exited" : "failed"
            : ["queued", "bound"].includes(pane.phase || "") ? "queued"
                : ["admitted", "starting"].includes(pane.phase || "") ? "starting" : pane.phase === "running" ? "running" : "unknown";
        const result = value.resultQueryError ? "unverified" : value.artifactIssue ? "incomplete" : value.result
            ? (typeof value.result.runId === "string" && value.result.runId && value.result.runId !== value.commandId) || value.result.identityMatches === false ? "conflict"
                : typeof value.result.runId !== "string" || !value.result.runId ? "unverified"
                    : value.result.present === false || value.result.artifactsComplete === false || value.result.status === "failed" ? "incomplete"
                        : value.result.status === "completed" && value.result.present === true && value.result.verified === true && value.result.identityMatches === true && value.result.artifactsComplete === true ? "complete" : "unverified"
            : "unverified";
        const status = execution === "exited" ? (result === "complete" ? "completed" : "unknown") : execution === "failed" ? "failed"
            : execution === "queued" || execution === "starting" ? "queued" : execution === "running" ? "running"
                : value.cancelled && !pane && !value.executionQueryError ? "cancelled" : "unknown";
        return { execution, result, status, exitCode: execution === "unknown" ? undefined : pane?.exitCode,
            completionState: status === "completed" && result === "complete" ? "verified" : "unverified",
            message: value.executionQueryError || value.resultQueryError || (value.artifactIssue ? "产物核实失败：" + value.artifactIssue : undefined)
                || (execution === "queued" ? pane?.admissionError : undefined) };
    }
    const pane = value.executionQueryError ? undefined : value.tmux;
    if (value.executionQueryError)
        execution = "unknown";
    if (pane) {
        // An absent native exit code is not evidence of failure. The current
        // command's verified manifest still decides whether an ended run completed.
        if (pane.dead)
            execution = Number.isInteger(pane.exitCode) && pane.exitCode !== 0 ? "failed" : "exited";
        else if (["queued", "bound"].includes(pane.phase || ""))
            execution = "queued";
        else if (["admitted", "starting"].includes(pane.phase || ""))
            execution = "starting";
        else if (pane.phase === "running")
            execution = "running";
        else
            execution = "unknown";
    }
    if (value.artifactIssue)
        result = "incomplete";
    else if (value.result) {
        result = (typeof value.result.runId === "string" && value.result.runId && value.result.runId !== value.commandId) || value.result.identityMatches === false ? "conflict"
            : typeof value.result.runId !== "string" || !value.result.runId ? "unverified"
                : value.result.present === false || value.result.artifactsComplete === false ? "incomplete"
                    : value.result.present === true && value.result.verified === true && value.result.identityMatches === true && value.result.artifactsComplete === true ? "complete" : "unverified";
    }
    if (value.resultQueryError)
        result = "unverified";
    const exitCode = pane?.exitCode ?? (value.result?.runId === value.commandId && value.result.identityMatches !== false ? value.result?.exitCode : undefined) ?? pane?.exitCode;
    if ((!pane || pane.dead) && Number.isInteger(exitCode) && !value.resultQueryError && !value.executionQueryError)
        execution = exitCode !== 0 ? "failed" : "exited";
    let status = ["queued", "starting"].includes(execution) ? "queued" : execution === "running" ? "running"
        : execution === "failed" ? "failed" : execution === "unknown" ? "unknown" : exactExitedPane(pane) && pane?.exitCode === 0 ? "completed" : value.cancelled && !pane ? "cancelled"
            : execution === "missing" ? "unknown" : "unknown";
    const message = value.executionQueryError || (execution === "queued" && pane?.admissionError) || (value.resultQueryError ? "产物核实失败：" + value.resultQueryError : execution === "starting" ? "任务窗口已建立，正在启动命令"
        : execution === "unknown" ? "窗口执行阶段尚未核实" : execution === "missing" && result !== "complete" ? "远端未发现该任务；未自动重新派发"
            : result === "conflict" ? "产物清单与本次任务不符"
                : execution === "exited" && result === "incomplete" ? "执行已结束，结果不完整"
                    : execution === "exited" && result !== "complete" ? "执行已结束，产物尚未确认" : undefined);
    const evidence = (0, RuntimeDiagnostics_1.runtimeEvidence)(value.runtimeDiagnostics, value.commandId);
    const completion = status === "completed" && result === "complete" && exactExitedPane(pane) && pane?.exitCode === 0
        && value.result?.status === "completed" ? "verified" : "unverified";
    return { execution, result, status, message, exitCode,
        runtimeDiagnostics: evidence, completionState: completion };
}
/** Only stable control ownership is required for a live observation. */
function observationMatches(value, expected) {
    return value.lifecycleProtocol === 2 && Boolean(expected.commandId && expected.projectId && expected.workerId)
        && value.commandId === expected.commandId && value.projectId === expected.projectId && value.workerId === expected.workerId;
}
