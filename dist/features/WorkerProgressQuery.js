"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mergeProgressSnapshot = void 0;
exports.executionProgressSnapshot = executionProgressSnapshot;
exports.completeProgressSnapshot = completeProgressSnapshot;
exports.queryWorkerProgress = queryWorkerProgress;
exports.progressEvidenceReport = progressEvidenceReport;
const TaskLifecycle_1 = require("./TaskLifecycle");
const WorkerProgressEvidence_1 = require("./WorkerProgressEvidence");
const WorkerProgressDiagnostics_1 = require("./WorkerProgressDiagnostics");
var WorkerProgressEvidence_2 = require("./WorkerProgressEvidence");
Object.defineProperty(exports, "mergeProgressSnapshot", { enumerable: true, get: function () { return WorkerProgressEvidence_2.mergeProgressSnapshot; } });
const progressCursors = new WeakMap();
function executionProgressSnapshot(live, previous, startedAt) {
    const timing = (0, WorkerProgressEvidence_1.observationTiming)(live, startedAt);
    const key = (task) => task.projectId + ":" + task.commandId;
    const rows = new Map((live.tasks || []).map((task) => [key(task), task]));
    for (const task of previous?.tasks || [])
        if (!rows.has(key(task)))
            rows.set(key(task), { ...task,
                observation: { lifecycleProtocol: 2, commandId: task.commandId, projectId: task.projectId, workerId: task.workerId,
                    observedAt: live.generatedAt } });
    const incoming = { ...live, fetchedAt: timing.receivedAt, tasks: [...rows.values()].map((task) => ({ ...task,
            observation: { ...task.observation, evidence: { execution: timing } } })) };
    return (0, WorkerProgressEvidence_1.mergeProgressSnapshot)(previous, incoming);
}
function completeProgressSnapshot(value, startedAt) {
    const timing = (0, WorkerProgressEvidence_1.observationTiming)(value, startedAt);
    return { ...value, localQueryTiming: timing, tasks: (value.tasks || []).map((task) => ({ ...task,
            ...(task.observation ? { observation: { ...task.observation, evidence: { execution: timing, artifacts: timing,
                        ...(task.observation.runtimeDiagnostics ? { logs: timing } : {}) } } } : {}) })) };
}
/** Current-round observations only. One slow result cannot discard its siblings. */
async function queryWorkerProgress(client, workerId, queries, execution, options = {}) {
    const key = (task) => task.projectId + ":" + task.commandId;
    const selected = new Map();
    const requested = new Map(queries.filter(task => task.workerId === workerId).map(task => [key(task), task]));
    for (const task of [...queries, ...(execution.tasks || [])])
        if (task.commandId && task.projectId && task.workerId === workerId && task.outputDir
            && !options.excludeVerified?.has(key(task))) {
            const prior = selected.get(key(task));
            selected.set(key(task), { ...prior, ...task,
                ...(prior?.workingDirectory !== undefined ? { workingDirectory: prior.workingDirectory } : {}) });
        }
    // Low traffic follows live panes until exit; manual rounds retain full details.
    if (options.terminalOnly)
        for (const task of execution.tasks || [])
            if (task.observation?.tmux?.dead === false)
                selected.delete(key(task));
    const genericTasks = new Set([...selected.values(), ...(execution.tasks || [])]
        .filter((task) => task.observation?.executionContract === "declared-command-v1" || typeof task.command === "string" && task.command.trim()).map(key));
    if (options.automatic)
        for (const task of execution.tasks || [])
            if (genericTasks.has(key(task)) && task.observation?.tmux?.dead === false)
                selected.delete(key(task));
    const rows = new Map((execution.tasks || []).map((task) => [key(task), task]));
    for (const [id, query] of selected)
        if (!rows.has(id))
            rows.set(id, { ...query, observation: {
                    lifecycleProtocol: 2, commandId: query.commandId, projectId: query.projectId, workerId,
                    observedAt: execution.generatedAt, evidence: { execution: (0, WorkerProgressEvidence_1.observationTiming)(execution, execution.progressRequestStartedAt || execution.fetchedAt || new Date().toISOString()) }
                } });
    const selection = [...selected.values()], checked = new Set(), errors = new Map();
    const artifactAttempts = new Map();
    let cursors = progressCursors.get(client);
    if (!cursors) {
        cursors = new Map();
        progressCursors.set(client, cursors);
    }
    const scope = workerId + ":" + [...new Set(selection.map(task => task.projectId))].sort().join(",");
    const start = (cursors.get(scope) || 0) % Math.max(1, selection.length);
    const entries = [...selection.slice(start), ...selection.slice(0, start)];
    if (cursors.size > 64)
        cursors.delete(cursors.keys().next().value);
    const cleanup = new Map((execution.cleanupExecutors || []).map((item) => [JSON.stringify(item), item]));
    let index = 0, closed = false, controlComplete = execution.executionOnly !== true && Array.isArray(execution.cleanupExecutors), capabilities = execution.capabilities;
    const snapshot = (reason) => {
        const partial = !entries.length && !genericTasks.size || checked.size !== entries.length || errors.size > 0;
        const { executionOnly: _, resultQueryError: previousResultError, ...base } = execution;
        return { ...base, workerId, fetchedAt: execution.fetchedAt || new Date().toISOString(), capabilities,
            ...(partial ? { executionOnly: true,
                ...(!entries.length && options.terminalOnly ? { backgroundDetailsDeferred: true }
                    : { resultQueryError: reason || [...errors.values()].join("; ") || "部分产物仍在核实" }) } : {}),
            ...(!controlComplete ? { controlIncomplete: true } : {}),
            tasks: [...rows.values()], cleanupExecutors: [...cleanup.values()] };
    };
    const publish = () => { if (!closed)
        options.onSnapshot?.(snapshot()); };
    const fail = (query, message, startedAt) => {
        const id = key(query), prior = rows.get(id) || query;
        errors.set(id, message);
        rows.set(id, { ...prior, observation: { ...(prior.observation || {}), resultQueryError: message,
                evidence: { ...prior.observation?.evidence, artifacts: { requestedAt: startedAt, receivedAt: new Date().toISOString(), failed: true } } } });
    };
    const lane = async () => {
        while (!closed && !options.signal?.aborted && index < entries.length) {
            let count = 1;
            if (!genericTasks.has(key(entries[index])))
                while (count < 4 && index + count < entries.length && !genericTasks.has(key(entries[index + count])))
                    count++;
            const batch = entries.slice(index, index + count);
            index += batch.length;
            cursors.set(scope, (start + index) % entries.length);
            const startedAt = new Date().toISOString();
            for (const query of batch)
                artifactAttempts.set(key(query), startedAt);
            try {
                options.assertCurrent?.();
                // A shared pane inventory has no row for a closed window. The Scheduler
                // returns its cancellation fence only for a query with the original ID.
                const id = key(batch[0]), query = requested.get(id), prior = rows.get(id);
                if (query && genericTasks.has(id) && execution.executionOnly === true && execution.queryComplete === true
                    && !execution.error && !prior.observation?.tmux && prior.observation?.cancelled !== true) {
                    let exact;
                    try {
                        exact = await client.getWorkerTasks(workerId, { signal: options.signal, executionOnly: true, queries: [query] });
                    }
                    catch (error) {
                        // A failed fence read must not suppress independent artifact observations.
                        exact = { error: error instanceof Error ? error.message : String(error) };
                    }
                    options.assertCurrent?.();
                    if (closed || options.signal?.aborted)
                        return;
                    const row = exact.tasks?.find((item) => key(item) === id && item.workerId === workerId && (0, TaskLifecycle_1.observationMatches)(item.observation || {}, query));
                    const obs = row?.observation;
                    if (exact.error || exact.executionOnly !== true || exact.queryComplete !== true || exact.capabilities?.taskLifecycle !== 2
                        || !row || row.outputDir !== query.outputDir || query.socketPath && exact.socketPath !== query.socketPath
                        || obs.queryError || obs.executionQueryError || obs.cancelQueryError) {
                        const message = exact.error || obs?.queryError || obs?.executionQueryError || obs?.cancelQueryError || "未核实原任务的执行窗口和取消状态";
                        rows.set(id, { ...prior, observation: { ...prior.observation, executionQueryError: message } });
                        errors.set(id, message);
                    }
                    else
                        rows.set(id, { ...prior, ...row, observation: { ...obs, evidence: { execution: (0, WorkerProgressEvidence_1.observationTiming)(exact, startedAt) } } });
                }
                const value = await client.getWorkerTasks(workerId, { signal: options.signal,
                    selectedOnly: true, observationOnly: true, queries: batch.map(WorkerProgressDiagnostics_1.progressQuery) });
                options.assertCurrent?.();
                if (closed || options.signal?.aborted)
                    return;
                if (value?.error || value?.queryComplete !== true || value?.capabilities?.taskLifecycle !== 2
                    || value?.resultsOnly !== true && !Array.isArray(value?.cleanupExecutors))
                    throw new Error(value?.error || "所选任务的产物查询未完成");
                capabilities = { ...capabilities, ...value.capabilities };
                for (const item of value.cleanupExecutors || [])
                    cleanup.set(JSON.stringify(item), item);
                if (value.resultsOnly !== true && Array.isArray(value.cleanupExecutors))
                    controlComplete = true;
                for (const query of batch) {
                    const id = key(query);
                    const task = value?.tasks?.find((task) => key(task) === id && task.workerId === workerId);
                    if (genericTasks.has(id) && value?.capabilities?.declaredOutputObservation !== 1) {
                        fail(query, "Worker 未提供声明产物核实能力", startedAt);
                        continue;
                    }
                    if (!task || task.observation?.queryError) {
                        fail(query, task?.observation?.queryError || "所选任务的产物查询未完成", startedAt);
                        continue;
                    }
                    if (value.resultsOnly === true) {
                        const prior = rows.get(id) || query;
                        if (prior.workingDirectory !== undefined && (typeof prior.workingDirectory !== "string"
                            || query.workingDirectory !== undefined && prior.workingDirectory !== query.workingDirectory)) {
                            rows.set(id, { ...prior, observation: { ...prior.observation, resultQueryError: "任务工作目录与声明不符" } });
                            errors.set(id, "任务工作目录与声明不符");
                            continue;
                        }
                        if (task.workingDirectory !== undefined && (typeof task.workingDirectory !== "string"
                            || prior.workingDirectory !== undefined && task.workingDirectory !== prior.workingDirectory
                            || query.workingDirectory !== undefined && task.workingDirectory !== query.workingDirectory)) {
                            rows.set(id, { ...task, observation: { ...task.observation, executionQueryError: "任务工作目录与执行观察不符" } });
                            errors.set(id, "任务工作目录与执行观察不符");
                            continue;
                        }
                        const observation = { ...task.observation, executionContract: prior.observation?.executionContract
                                || (typeof query.command === "string" && query.command.trim() ? "declared-command-v1" : undefined),
                            tmux: prior.observation?.tmux, executionQueryError: prior.observation?.executionQueryError,
                            cancelled: prior.observation?.cancelled, schedulerPhase: prior.observation?.schedulerPhase,
                            observedManagedWindow: prior.observation?.observedManagedWindow,
                            runtimeDiagnostics: value.metadataOnly ? prior.observation?.runtimeDiagnostics : task.observation?.runtimeDiagnostics,
                            evidence: { ...prior.observation?.evidence, artifacts: (0, WorkerProgressEvidence_1.observationTiming)(value, startedAt) } };
                        if (observation.tmux && !observation.tmux.dead && observation.runtimeDiagnostics) {
                            observation.runtimeDiagnostics = { ...observation.runtimeDiagnostics, scanComplete: false,
                                state: observation.runtimeDiagnostics.count ? "anomalous" : "scanning" };
                        }
                        const state = (0, TaskLifecycle_1.taskLifecycle)(observation);
                        rows.set(id, { ...prior, ...task, observation, status: state.status, executionState: state.execution,
                            resultState: state.result, completionState: state.completionState, runtimeDiagnostics: state.runtimeDiagnostics,
                            exitCode: state.exitCode, successful: state.status === "completed" && state.completionState === "verified" });
                    }
                    else
                        rows.set(id, { ...task, observation: { ...task.observation,
                                evidence: { execution: (0, WorkerProgressEvidence_1.observationTiming)(value, startedAt), artifacts: (0, WorkerProgressEvidence_1.observationTiming)(value, startedAt),
                                    ...(task.observation?.runtimeDiagnostics ? { logs: (0, WorkerProgressEvidence_1.observationTiming)(value, startedAt) } : {}) } } });
                    checked.add(id);
                }
            }
            catch (error) {
                options.assertCurrent?.();
                if (closed || options.signal?.aborted)
                    return;
                const message = error instanceof Error ? error.message : String(error);
                for (const query of batch)
                    fail(query, message, startedAt);
            }
            publish();
        }
    };
    const read = async () => {
        await Promise.all(Array.from({ length: Math.min(4, entries.length) }, lane));
        if (closed || options.signal?.aborted)
            return;
    };
    let abort;
    const interrupted = new Promise(resolve => {
        abort = resolve;
        options.signal?.addEventListener("abort", abort, { once: true });
        if (options.signal?.aborted)
            resolve();
    });
    try {
        await Promise.race([read(), interrupted]);
        if (options.signal?.aborted && options.signal.reason?.code !== "TASK_QUERY_TIMEOUT")
            throw options.signal.reason;
        if (options.signal?.aborted)
            for (const query of entries)
                if (!checked.has(key(query)))
                    fail(query, String(options.signal.reason?.message || "产物查询未完成"), artifactAttempts.get(key(query)) || execution.progressRequestStartedAt || execution.fetchedAt || new Date().toISOString());
        const result = snapshot(options.signal?.aborted ? String(options.signal.reason?.message || "部分产物查询超时") : undefined);
        options.onSnapshot?.(result);
        return result;
    }
    finally {
        closed = true;
        if (abort)
            options.signal?.removeEventListener("abort", abort);
    }
}
/** Bounded, memory-only timing evidence; excludes tokens, paths and log text. */
function progressEvidenceReport(snapshots, now, maxAgeMs) {
    return snapshots.flatMap(snapshot => (snapshot.tasks || []).slice(0, 128).map((task) => ({
        workerId: snapshot.workerId, projectId: task.projectId, commandId: task.commandId,
        requestedAt: snapshot.progressRequestStartedAt, publishedAt: snapshot.publishedAt,
        remoteObservedAt: task.observation?.observedAt, fetchedAt: snapshot.fetchedAt,
        evaluatedAt: new Date(now).toISOString(), maxAgeMs,
        evidence: Object.fromEntries(["execution", "artifacts", "logs"].map(lane => {
            const timing = task.observation?.evidence?.[lane];
            const ageMs = now - Date.parse(timing?.failed ? "" : timing?.networkStartedAt || snapshot.fetchedAt || "");
            return [lane, { ...timing, available: Boolean(timing && !timing.failed), source: timing?.failed ? "query_failed" : timing ? "local_network_observation" : "legacy_snapshot",
                    ageMs: Number.isFinite(ageMs) ? ageMs : null,
                    expired: !timing && Boolean(task.observation?.evidence) || !Number.isFinite(ageMs) || ageMs > maxAgeMs || ageMs < -30000 }];
        })),
    }))).slice(0, 256);
}
