"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultAuthorityMergePolicy = void 0;
exports.mergeAuthorityRealtimeStates = mergeAuthorityRealtimeStates;
exports.enrichSchedulerRows = enrichSchedulerRows;
exports.workerTelemetryCannotOverrideTerminal = workerTelemetryCannotOverrideTerminal;
const RealtimeEventReducer_1 = require("./RealtimeEventReducer");
exports.defaultAuthorityMergePolicy = {
    gpu: "worker_direct",
    workerHealth: "worker_direct",
    workerTasks: "worker_direct_enrichment",
    scheduler: "worker_direct",
    experimentTraces: "worker_direct",
    operations: "worker_direct",
    fileTransfers: "worker_direct",
    files: "worker_direct",
    results: "worker_direct",
    logs: "selected_worker",
};
const terminalStatuses = new Set(["completed", "failed", "deleted", "archived", "stopped"]);
function mergeAuthorityRealtimeStates(entries, options = {}) {
    const staleSeconds = options.staleWorkerTelemetrySeconds ?? 180;
    const nowMs = Date.parse(options.now || new Date().toISOString());
    const protectedKeys = protectedLogKeys(options);
    const workerEntries = [];
    const merged = (0, RealtimeEventReducer_1.createRealtimeState)();
    const warnings = [];
    for (const entry of entries.filter(row => row.endpoint.role === "worker")) {
        workerEntries.push(entry);
        merged.lastSeq = Math.max(merged.lastSeq, entry.state.lastSeq);
        merged.lastHeartbeatAt = latestTimestamp(merged.lastHeartbeatAt, entry.state.lastHeartbeatAt);
        if (newerResultSummaryDirty(entry.state, merged)) {
            merged.resultSummaryDirtySeq = entry.state.resultSummaryDirtySeq;
            merged.resultSummaryDirtyAt = entry.state.resultSummaryDirtyAt;
            merged.resultSummaryDirtyType = entry.state.resultSummaryDirtyType;
            merged.resultSummaryDirtyKey = entry.state.resultSummaryDirtyKey;
            merged.resultSummaryDirtyPlanFile = entry.state.resultSummaryDirtyPlanFile;
        }
    }
    const workerTasks = [];
    for (const entry of workerEntries) {
        const fresh = isFresh(entry.state.lastHeartbeatAt, nowMs, staleSeconds);
        if (fresh)
            Object.assign(merged.gpu, markGpuSource(remapWorkerGpu(entry.state.gpu, entry.endpoint.id), entry.endpoint.id, true));
        else if (Object.keys(entry.state.gpu).length)
            warnings.push(`Worker ${entry.endpoint.id} 状态已过期，请主动刷新。`);
        for (const row of Object.values(entry.state.workerTasks || {}).flat()) {
            workerTasks.push(normalizeWorkerTask(row, entry.endpoint.id));
        }
        Object.assign(merged.workerHealth ||= {}, entry.state.workerHealth || {});
        Object.assign(merged.gpuSampleMeta ||= {}, entry.state.gpuSampleMeta || {});
        merged.logs = mergeLogs(merged.logs, entry.state.logs, protectedKeys);
        if (entry.state.diagnostics)
            mergeEndpointDiagnostics(merged, entry.endpoint.id, entry.state.diagnostics);
        merged.schedulerStates = mergeRows(merged.schedulerStates, entry.state.schedulerStates.map(row => ({ ...row, workerId: entry.endpoint.id })));
        merged.experimentTraces = mergeRows(merged.experimentTraces, entry.state.experimentTraces.map(row => ({ ...row, workerId: entry.endpoint.id })));
        for (const [key, row] of Object.entries(entry.state.operations))
            merged.operations[entry.endpoint.id + ":" + key] = { ...row, workerId: entry.endpoint.id };
        for (const [key, row] of Object.entries(entry.state.fileTransfers))
            merged.fileTransfers[entry.endpoint.id + ":" + key] = { ...row, workerId: entry.endpoint.id };
        warnings.push(...entry.state.warnings.map((warning) => `${entry.endpoint.id}: ${warning}`));
    }
    const workerTasksByRunKey = indexWorkerTasks(workerTasks);
    merged.schedulerStates = enrichSchedulerRows(merged.schedulerStates, workerTasks, warnings, workerTasksByRunKey);
    merged.experimentTraces = enrichTraceRows(merged.experimentTraces, workerTasksByRunKey);
    merged.workerTasks = groupWorkerTasks(workerTasks);
    merged.warnings = warnings.slice(-50);
    merged.lastKnownGood = {
        gpu: merged.gpu,
        schedulerStates: merged.schedulerStates,
        experimentTraces: merged.experimentTraces,
        diagnostics: merged.diagnostics,
    };
    return (0, RealtimeEventReducer_1.compactRealtimeState)(merged, { protectedLogKeys: protectedKeys });
}
function enrichSchedulerRows(rows, workerTasks, warnings = [], byRunKey = indexWorkerTasks(workerTasks)) {
    return (rows || []).map((row) => {
        const item = { ...row };
        const runKey = String(item.runKey || item.run_key || "");
        const task = byRunKey.get(runKey);
        if (!task)
            return item;
        const status = String(item.status || item.state || item.runStatus || "").toLowerCase();
        const warning = liveStatusWarning(status, task.localStatus);
        if (warning)
            warnings.push(`${runKey}: ${warning}`);
        return Object.assign(item, {
            workerLiveStatus: task.localStatus,
            workerPid: task.pid,
            workerGpuIds: task.gpuIds,
            workerLastSeenAt: task.lastSeenAt,
            workerTelemetryWarning: warning,
        });
    });
}
function workerTelemetryCannotOverrideTerminal(hubRow, workerTask) {
    const row = hubRow;
    const status = String(row.status || row.state || "").toLowerCase();
    if (!terminalStatuses.has(status))
        return { ...row, workerLiveStatus: workerTask.localStatus };
    return {
        ...row,
        workerLiveStatus: workerTask.localStatus,
        workerTelemetryWarning: liveStatusWarning(status, workerTask.localStatus),
    };
}
function enrichTraceRows(rows, byRunKey) {
    return (rows || []).map((row) => {
        const item = { ...row };
        const runKey = String(item.runKey || item.run_key || item.id || "");
        const task = byRunKey.get(runKey);
        return task ? Object.assign(item, { localPid: task.pid, gpuIds: task.gpuIds || item.gpuIds, liveStatus: task.localStatus, lastSeenAt: task.lastSeenAt }) : item;
    });
}
function indexWorkerTasks(tasks) {
    const byRunKey = new Map();
    for (const task of tasks)
        if (task.runKey)
            byRunKey.set(task.runKey, task);
    return byRunKey;
}
function liveStatusWarning(hubStatus, workerStatus) {
    if (terminalStatuses.has(hubStatus) && workerStatus === "pid_alive")
        return "Scheduler completed, but Worker still detects a process; run self-check.";
    if ((hubStatus === "running" || hubStatus === "testing") && workerStatus === "process_gone")
        return "Scheduler running, but Worker does not detect the process.";
    return undefined;
}
function normalizeWorkerTask(value, fallbackWorkerId) {
    const item = value;
    return {
        schemaVersion: 1,
        workerId: String(item.workerId || item.worker_id || fallbackWorkerId),
        runKey: stringValue(item.runKey || item.run_key),
        experimentId: stringValue(item.experimentId || item.experiment_id),
        localStatus: normalizeLocalStatus(item.localStatus || item.local_status),
        pid: numberValue(item.pid),
        gpuIds: Array.isArray(item.gpuIds) ? item.gpuIds.map(String) : Array.isArray(item.gpu_ids) ? item.gpu_ids.map(String) : undefined,
        gpuProcessInfo: Array.isArray(item.gpuProcessInfo) ? item.gpuProcessInfo : undefined,
        logPath: stringValue(item.logPath || item.log_path),
        logOffset: numberValue(item.logOffset || item.log_offset),
        lastSeenAt: stringValue(item.lastSeenAt || item.last_seen_at) || new Date(0).toISOString(),
    };
}
function normalizeLocalStatus(value) {
    const text = String(value || "unknown");
    return text === "pid_alive" || text === "process_gone" || text === "gpu_process_alive" || text === "log_updating" ? text : "unknown";
}
function groupWorkerTasks(tasks) {
    const out = {};
    for (const task of tasks)
        (out[task.workerId] ||= []).push(task);
    return out;
}
function remapWorkerGpu(gpu, workerId) {
    if (Array.isArray(gpu))
        return { [workerId]: gpu };
    const out = {};
    for (const [key, rows] of Object.entries(gpu || {})) {
        out[key === "hub" ? workerId : key] = Array.isArray(rows) ? rows : [];
    }
    return out;
}
function markGpuSource(gpu, source, direct) {
    const out = {};
    for (const [serverId, rows] of Object.entries(gpu || {})) {
        out[serverId] = (rows || []).map((row) => row && typeof row === "object" ? { ...row, telemetrySource: source, workerDirect: direct } : row);
    }
    return out;
}
function mergeRows(previous, incoming) {
    const map = new Map();
    for (const row of previous || [])
        map.set(rowKey(row), row);
    for (const row of incoming || []) {
        const key = rowKey(row);
        map.set(key, { ...(map.get(key) || {}), ...row });
    }
    return [...map.values()];
}
function mergeLogs(base, incoming, protectedKeys = []) {
    if (!protectedKeys.length)
        return (0, RealtimeEventReducer_1.compactRealtimeLogs)({ ...base, ...incoming });
    const selectedIncoming = Object.fromEntries(protectedKeys.filter((key) => incoming[key]).map((key) => [key, incoming[key]]));
    return (0, RealtimeEventReducer_1.compactRealtimeLogs)({ ...base, ...selectedIncoming }, undefined, undefined, protectedKeys);
}
function mergeEndpointDiagnostics(state, endpointId, diagnostics) {
    const merged = state.diagnostics && typeof state.diagnostics === "object" ? state.diagnostics : {};
    merged[endpointId] = diagnostics;
    state.diagnostics = merged;
}
function protectedLogKeys(options) {
    return [...new Set([options.selectedLogRunKey, ...(options.protectedLogKeys || [])].map((value) => String(value || "").trim()).filter(Boolean))];
}
function rowKey(row) {
    const item = row;
    return String(item.workerId || "") + ":" + String(item.runKey || item.run_key || item.experimentId || item.experiment_id || item.id || item.key || JSON.stringify(row));
}
function latestTimestamp(current, incoming) {
    if (!incoming)
        return current;
    return !current || incoming > current ? incoming : current;
}
function isFresh(timestamp, nowMs, staleSeconds) {
    if (!timestamp)
        return false;
    const then = Date.parse(timestamp);
    return Number.isFinite(then) && nowMs >= then && nowMs - then <= staleSeconds * 1000;
}
function newerResultSummaryDirty(incoming, current) {
    if (!incoming.resultSummaryDirtyKey && !incoming.resultSummaryDirtySeq)
        return false;
    if (incoming.resultSummaryDirtyKey && incoming.resultSummaryDirtyKey === current.resultSummaryDirtyKey)
        return false;
    const incomingAt = Date.parse(incoming.resultSummaryDirtyAt || "");
    const currentAt = Date.parse(current.resultSummaryDirtyAt || "");
    if (Number.isFinite(incomingAt) && Number.isFinite(currentAt))
        return incomingAt >= currentAt;
    if (Number.isFinite(incomingAt))
        return true;
    return (incoming.resultSummaryDirtySeq || 0) > (current.resultSummaryDirtySeq || 0);
}
function stringValue(value) {
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
function numberValue(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
}
