"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compactOperationsForWebview = compactOperationsForWebview;
// Only the webview projection is bounded; runtime evidence and persisted history stay intact.
const cache = new WeakMap();
const identityKeys = new Set(["operationId", "opId", "id", "type", "action", "status", "state", "planFile", "planRevision", "workerId", "schedulerOwnerWorkerId", "resultOwnerWorkerId", "runKey", "runId", "workflowId", "experimentId", "archiveKey", "tmuxSession", "tmuxTarget", "tmuxPane", "pid", "startedAt", "createdAt", "enqueuedAt", "updatedAt", "finishedAt", "localSubmissionProgress", "reconcileEvidenceActive"]);
function compactOperationsForWebview(input) {
    if (cache.has(input))
        return cache.get(input);
    const output = {};
    for (const [id, value] of Object.entries(input)) {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            output[id] = value;
            continue;
        }
        let characters = 8192;
        let nodes = 128;
        let omitted = false;
        const seen = new WeakSet();
        const compact = (item, depth) => {
            if (--nodes < 0) {
                omitted = true;
                return undefined;
            }
            if (typeof item === "string") {
                const limit = Math.max(0, Math.min(depth === 0 ? 4096 : 1024, characters));
                characters -= Math.min(item.length, limit);
                if (item.length > limit) {
                    omitted = true;
                    return limit ? item.slice(-limit) : "";
                }
                return item;
            }
            if (!item || typeof item !== "object")
                return item;
            if (depth >= 4 || seen.has(item)) {
                omitted = true;
                return undefined;
            }
            seen.add(item);
            if (Array.isArray(item)) {
                if (item.length > 4)
                    omitted = true;
                return item.slice(-4).map((row) => compact(row, depth + 1)).filter((row) => row !== undefined);
            }
            const result = {};
            const entries = Object.entries(item).sort(([a], [b]) => Number(identityKeys.has(b)) - Number(identityKeys.has(a)));
            if (entries.length > 24)
                omitted = true;
            for (const [key, row] of entries.slice(0, 24)) {
                const next = compact(row, depth + 1);
                if (next !== undefined)
                    result[key] = next;
            }
            return result;
        };
        const row = {};
        for (const [key, item] of Object.entries(value)) {
            // Preview actions need the exact paths projected by the host, not diagnostic tails.
            if (key === "inspectionFileCount")
                continue;
            if (key === "inspectionFiles") {
                if (!Array.isArray(item)) {
                    omitted = true;
                    continue;
                }
                const paths = [];
                let count = 0;
                for (const path of item) {
                    if (typeof path !== "string" || !path.trim())
                        continue;
                    if (paths.length < 3)
                        paths.push(path);
                    count++;
                }
                if (paths.length !== item.length)
                    omitted = true;
                row.inspectionFiles = paths;
                row.inspectionFileCount = count;
                continue;
            }
            // A conflicting Worker can be anywhere in the selection, including before the diagnostic tail.
            if (key === "selectedWorkerIds") {
                if (!Array.isArray(item)) {
                    omitted = true;
                    continue;
                }
                const ids = item.filter(id => typeof id === "string" && id.trim() && id.trim() !== "-");
                if (ids.length !== item.length)
                    omitted = true;
                row[key] = ids;
                continue;
            }
            if (key === "selectedWorkerId") {
                if (typeof item === "string")
                    row[key] = item;
                else
                    omitted = true;
                continue;
            }
            const next = identityKeys.has(key) && (item === null || typeof item !== "object") ? item : compact(item, 0);
            if (next !== undefined)
                row[key] = next;
        }
        // Keep workflow binding even if optional logs exhaust the nested payload budget.
        const source = value;
        const payload = source.payload;
        const latestEvent = source.latestEvent;
        const intent = source.stopIntent;
        if (intent?.state === "pending")
            row.stopIntent = { ...row.stopIntent, state: intent.state, commandId: intent.commandId, workerId: intent.workerId };
        if (source.schedulerFinished === true || source.scheduler_finished === true)
            row.schedulerFinished = true;
        if (payload?.submissionAccepted === true || latestEvent?.payload?.submissionAccepted === true)
            row.submissionAccepted = true;
        if (payload?.schedulerStarted === true || latestEvent?.payload?.schedulerStarted === true)
            row.schedulerStarted = true;
        const workflowId = source.workflowId || payload?.workflowId || latestEvent?.payload?.workflowId;
        if (typeof workflowId === "string" && workflowId)
            row.workflowId = workflowId;
        if (omitted)
            row.webviewDetailsOmitted = true;
        output[id] = row;
    }
    cache.set(input, output);
    return output;
}
