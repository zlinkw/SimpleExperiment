"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyPlanSyncLedger = void 0;
exports.addPlanTransferIntent = addPlanTransferIntent;
exports.finishPlanTransferIntent = finishPlanTransferIntent;
exports.planSyncLedgerStoragePath = planSyncLedgerStoragePath;
exports.legacyPlanSyncLedgerStoragePath = legacyPlanSyncLedgerStoragePath;
exports.projectMirrorStateStoragePath = projectMirrorStateStoragePath;
exports.latestPlanSyncEntry = latestPlanSyncEntry;
exports.migratePlanSyncLedger = migratePlanSyncLedger;
exports.safePlanArtifactPath = safePlanArtifactPath;
exports.planArtifactPaths = planArtifactPaths;
exports.planArtifactDirectories = planArtifactDirectories;
exports.planSyncKey = planSyncKey;
exports.queuePlanSync = queuePlanSync;
exports.markPlanSyncComplete = markPlanSyncComplete;
exports.pendingPlanSyncs = pendingPlanSyncs;
const crypto = __importStar(require("node:crypto"));
const path = __importStar(require("node:path"));
const ProjectStatePaths_1 = require("./ProjectStatePaths");
const emptyPlanSyncLedger = () => ({ schemaVersion: 2, entries: {} });
exports.emptyPlanSyncLedger = emptyPlanSyncLedger;
function sameTransferIntent(a, b) {
    const { executorSettledAt: _a, ...left } = a, { executorSettledAt: _b, ...right } = b;
    return JSON.stringify(left) === JSON.stringify(right);
}
function addPlanTransferIntent(state, intent) {
    if (state.pendingTransfers !== undefined && !Array.isArray(state.pendingTransfers))
        throw new Error("传输意图记录无效，未发送产物。");
    const pending = state.pendingTransfers || [];
    const matching = pending.filter(value => value.operationId === intent.operationId && value.operationInstanceId === intent.operationInstanceId);
    if (matching.length > 1)
        throw new Error("传输意图身份重复，未发送产物。");
    const same = matching[0];
    if (same) {
        if (!sameTransferIntent(same, intent))
            throw new Error("传输意图身份已变化。");
        return;
    }
    const overlaps = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
    if (pending.some(value => !Array.isArray(value.paths) || !value.paths.length || value.paths.some(file => typeof file !== "string" || !file
        || intent.paths.some(next => overlaps(file, next)))))
        throw new Error("目标有未结算传输，未发送产物。");
    state.pendingTransfers = [...pending, intent];
}
/** Caller must hold the ledger lease and establish either success or explicit not-started. */
function finishPlanTransferIntent(state, intent, success) {
    const pending = state.pendingTransfers;
    if (!Array.isArray(pending) || pending.filter(value => sameTransferIntent(value, intent)).length !== 1
        || pending.filter(value => value.operationId === intent.operationId && value.operationInstanceId === intent.operationInstanceId).length !== 1)
        throw new Error("原传输意图已变化，结果保持未知。");
    if (success)
        state.syncedPaths = [...new Set([...(state.syncedPaths || []), ...intent.paths])];
    state.pendingTransfers = pending.filter(value => !sameTransferIntent(value, intent));
    if (!state.pendingTransfers.length)
        delete state.pendingTransfers;
}
function projectStorageId(projectRoot) {
    const resolved = path.resolve(projectRoot);
    return crypto.createHash("sha256").update(process.platform === "win32" ? resolved.toLowerCase() : resolved).digest("hex");
}
/** r17-A: ledger + mirror state live inside the CONSUMED project (per projectRoot).
 * storageRoot keeps only the known legacy locations for one-time migration reads. */
function planSyncLedgerStoragePath(storageRoot, projectRoot) {
    return (0, ProjectStatePaths_1.projectStateFile)(projectRoot, "simple-experiment", "plan-sync-ledgers", `${projectStorageId(projectRoot)}.json`);
}
function legacyPlanSyncLedgerStoragePath(storageRoot, projectRoot) {
    return path.join(storageRoot, "plan-sync-ledgers", `${projectStorageId(projectRoot)}.json`);
}
function projectMirrorStateStoragePath(storageRoot, projectRoot) {
    return (0, ProjectStatePaths_1.projectStateFile)(projectRoot, "simple-experiment", "plan-sync-ledgers", `${projectStorageId(projectRoot)}.mirror.json`);
}
function canonicalPlan(value) { return String(value || "").replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase(); }
function latestPlanSyncEntry(ledger, planFile) {
    let latest;
    for (const entry of Object.values(ledger.entries || {})) {
        if (canonicalPlan(entry.planFile) !== canonicalPlan(planFile))
            continue;
        if (entry.runId !== "historic" || !latest)
            latest = entry;
    }
    return latest;
}
function migratePlanSyncLedger(value) {
    if (!value || !value.entries || typeof value.entries !== "object" || Array.isArray(value.entries))
        throw new Error("Plan 同步记录格式无效。");
    if (value.schemaVersion === 2)
        return value;
    if (value.schemaVersion !== 1)
        throw new Error("Plan 同步记录版本不受支持。");
    return { schemaVersion: 2, entries: Object.fromEntries(Object.entries(value.entries).map(([key, raw]) => {
            const entry = raw;
            return [key, { ...entry, destinations: Object.fromEntries(Object.keys(entry.destinations || {}).map((id) => [id, { status: "pending" }])) }];
        })) };
}
function safePlanArtifactPath(value) {
    const normalized = String(value || "").trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
    if (!normalized || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized) || /[{}*?\[\]]/.test(normalized))
        return undefined;
    if (normalized.split("/").some((part) => !part || part === "." || part === ".."))
        return undefined;
    return normalized;
}
function planArtifactPaths(plan, summary, sourceWorkerId) {
    const paths = new Set();
    const add = (value) => { const safe = safePlanArtifactPath(value); if (safe)
        paths.add(safe); };
    for (const signal of Array.isArray(plan?.outputSignals) ? plan.outputSignals : []) {
        const match = /^结果目录\s*[:：]\s*(.+)$/.exec(String(signal));
        if (match)
            add(match[1]);
    }
    for (const candidate of Array.isArray(plan?.outputCandidates) ? plan.outputCandidates : []) {
        const safe = safePlanArtifactPath(candidate);
        if (safe?.includes("/"))
            paths.add(safe);
    }
    for (const table of Array.isArray(summary?.workerResultTables) ? summary.workerResultTables : []) {
        if (String(table?.workerId || "").toLowerCase() !== sourceWorkerId.toLowerCase())
            continue;
        for (const key of ["rawResultCsvPath", "aggregateCsvPath", "projectAggregateCsvPath", "finalCsvPath", "projectFinalCsvPath"])
            add(table?.[key]);
    }
    const directories = planArtifactDirectories(plan);
    return [...paths].filter((value) => !directories.some((directory) => value !== directory && value.startsWith(`${directory}/`))).sort();
}
function planArtifactDirectories(plan) {
    return (Array.isArray(plan?.outputSignals) ? plan.outputSignals : []).flatMap((signal) => {
        const match = /^结果目录\s*[:：]\s*(.+)$/.exec(String(signal));
        const safe = match ? safePlanArtifactPath(match[1]) : undefined;
        return safe ? [safe] : [];
    });
}
function planSyncKey(planFile, revision, sourceWorkerId, runId = "historic") {
    return [planFile.replace(/\\/g, "/"), revision, sourceWorkerId.toLowerCase(), runId].join("|");
}
function queuePlanSync(ledger, planFile, revision, sourceWorkerId, artifactPaths, destinationWorkerIds, directoryPaths = [], runId = "historic") {
    const key = planSyncKey(planFile, revision, sourceWorkerId, runId);
    const previous = ledger.entries[key];
    const latestPrior = Object.entries(ledger.entries).filter(([otherKey, entry]) => otherKey !== key && canonicalPlan(entry.planFile) === canonicalPlan(planFile) && entry.runId !== "historic").at(-1)?.[1];
    const stalePaths = previous?.stalePaths || (latestPrior ? [...new Map([
            ...(latestPrior.stalePaths || []),
            ...latestPrior.artifactPaths.filter((oldPath) => !artifactPaths.includes(oldPath) && !/\.log$/i.test(oldPath))
                .map((oldPath) => ({ path: oldPath, directory: latestPrior.directoryPaths.includes(oldPath) })),
        ].filter((item) => !/\.log$/i.test(item.path) && !artifactPaths.some((next) => next === item.path || item.path.startsWith(`${next}/`)))
            .map((item) => [item.path, item])).values()] : []);
    const newArtifacts = artifactPaths.some((path) => !previous?.artifactPaths.includes(path));
    const destinations = Object.fromEntries(Object.entries(previous?.destinations || {}).map(([id, value]) => [id, newArtifacts ? { ...value, status: "pending" } : value]));
    for (const id of destinationWorkerIds) {
        if (id.toLowerCase() !== sourceWorkerId.toLowerCase() && !destinations[id])
            destinations[id] = { status: "pending", transferIntentProtocol: 1 };
    }
    return { schemaVersion: 2, entries: { ...ledger.entries, [key]: {
                ...(previous?.cleanupOperationId ? { cleanupOperationId: previous.cleanupOperationId } : {}),
                planFile,
                revision,
                runId,
                sourceWorkerId,
                artifactPaths: [...new Set([...(previous?.artifactPaths || []), ...artifactPaths])].sort(),
                directoryPaths: [...new Set([...(previous?.directoryPaths || []), ...directoryPaths])].sort(),
                stalePaths,
                destinations,
            } } };
}
function markPlanSyncComplete(ledger, key, destinationWorkerId, syncedAt) {
    const entry = ledger.entries[key];
    if (!entry || !entry.destinations[destinationWorkerId])
        throw new Error("待同步记录不存在。");
    const destinations = { ...entry.destinations, [destinationWorkerId]: { ...entry.destinations[destinationWorkerId], status: "synced", syncedAt } };
    const next = { ...entry, destinations };
    if (Object.values(destinations).every(destination => destination.status === "synced"
        && (destination.pendingTransfers === undefined || Array.isArray(destination.pendingTransfers) && !destination.pendingTransfers.length)
        && !destination.cleanupReview?.batches.some(batch => !["completed", "failed"].includes(batch.state))))
        delete next.stalePaths;
    return { schemaVersion: 2, entries: { ...ledger.entries, [key]: next } };
}
function pendingPlanSyncs(ledger) {
    const entries = Object.entries(ledger.entries);
    const latestRun = new Map();
    for (const [key, entry] of entries) {
        const scope = canonicalPlan(entry.planFile);
        if (entry.runId !== "historic")
            latestRun.set(scope, key);
    }
    return entries.filter(([key, entry]) => {
        if (entry.cleanupOperationId)
            return false;
        const winner = latestRun.get(canonicalPlan(entry.planFile));
        return winner ? key === winner : entry.runId === "historic";
    }).flatMap(([key, entry]) => Object.entries(entry.destinations)
        .filter(([, value]) => value.status === "pending")
        .map(([destinationWorkerId]) => ({ key, entry, destinationWorkerId })));
}
