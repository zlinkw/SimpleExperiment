import { optionalApi, emit } from "./Support";
import { loadExperimentsWithCompleteness } from "./Experiments";

export async function resourceAvailable(options: { workerId?: string; refresh?: boolean; minFreeMb?: number; sortFree?: boolean; minCards?: number; minFreeGiB?: number; includeTaskQueries?: boolean } = {}): Promise<number> {
  if (options.minCards !== undefined && (!Number.isSafeInteger(options.minCards) || options.minCards < 1)) throw new Error("minCards must be a positive integer");
  if (options.minFreeGiB !== undefined && (!Number.isFinite(options.minFreeGiB) || options.minFreeGiB < 0)) throw new Error("minFreeGiB must be non-negative");
  const [snapshot, observation] = await Promise.all([optionalApi("gpu.list", { ...(options.workerId ? { workerId: options.workerId } : {}), ...(options.refresh ? { refresh: true } : {}) }), loadExperimentsWithCompleteness(options.workerId, false)]);
  const busy = new Set<string>(), assigned = new Map<string, Set<string>>();
  for (const row of observation.rows.filter(row => row.status === "running" && row.worker_id)) {
    const ids = Array.isArray(row.raw?.gpuIds) && row.raw.gpuIds.length ? row.raw.gpuIds : [row.gpu?.id];
    const devices = assigned.get(row.worker_id) || new Set<string>();
    for (const id of ids) {
      const gpu = String(id ?? "").trim();
      if (gpu) devices.add(gpu);
      else busy.add(row.worker_id);
    }
    assigned.set(row.worker_id, devices);
  }
  const minimum = options.minFreeGiB === undefined ? options.minFreeMb : Math.max(options.minFreeMb ?? 0, options.minFreeGiB * 1024);
  const rows = availableResources(snapshot, busy, assigned, { ...options, minFreeMb: minimum, incompleteWorkers: new Set(observation.incompleteWorkers), incompleteAll: observation.incompleteAll });
  if (options.minCards === undefined && options.minFreeGiB === undefined) emit(rows);
  else {
    const groups = new Map<string, { cards: Array<Record<string, unknown>>; observations: Array<Record<string, unknown>> }>();
    for (const row of rows) {
      const key = String(row.server), group = groups.get(key) || { cards: [], observations: [] };
      if (row.available === "true" && typeof row.memoryFreeMb === "number" && row.sampledAt && row.source === "Worker telemetry" && !row.message) group.cards.push(row);
      group.observations.push(row);
      groups.set(key, group);
    }
    emit([...groups].map(([workerId, group]) => ({ workerId, minCards: options.minCards ?? 1, minFreeMb: minimum ?? 0,
      unit: "MiB", reservation: false, matches: group.cards.length >= (options.minCards ?? 1), ...group })));
  }
  return 0;
}

function availableResources(snapshot: unknown, busyWorkers: Set<string>, assigned: Map<string, Set<string>> = new Map(), options: { workerId?: string; minFreeMb?: number; sortFree?: boolean; includeTaskQueries?: boolean; incompleteWorkers?: Set<string>; incompleteAll?: boolean } = {}): Array<Record<string, unknown>> {
  const source = asRecord(snapshot);
  const root = asRecord(source.gpu || snapshot);
  const rows: Array<Record<string, unknown>> = [];
  for (const [serverId, value] of Object.entries(root)) {
    if (["source", "gpuHistory"].includes(serverId)) continue;
    if (options.workerId && options.workerId !== serverId) continue;
    const server = asRecord(value);
    const unavailable = source.source === "offline_import" || server.staleFromCache === true
      || ["stale", "offline", "unknown", "error", "conflict", "degraded"].includes(String(server.status || "").toLowerCase());
    const devices = gpuRecords(value);
    let matched = 0;
    const identities = (gpu: Record<string, unknown>) => [gpu.index, gpu.gpu_index, gpu.id, gpu.uuid, gpu.gpuUuid]
      .filter(item => item !== undefined && item !== null && String(item) !== "").map(String);
    const observedIds = new Set(devices.flatMap(identities));
    for (const gpu of devices) {
      const id = String(gpu.index ?? gpu.gpu_index ?? gpu.id ?? "");
      const total = finiteNumber(gpu.memoryTotalMb ?? gpu.memory_total_mb ?? gpu.memoryTotal ?? gpu.total);
      const used = finiteNumber(gpu.memoryUsedMb ?? gpu.memory_used_mb ?? gpu.memoryUsed ?? gpu.used);
      const free = total !== null && used !== null ? total - used : null;
      if (options.minFreeMb !== undefined && (free === null || free < options.minFreeMb)) continue;
      matched++;
      const utilization = finiteNumber(gpu.utilizationPercent ?? gpu.utilization ?? gpu.gpuUtilPercent);
      const processes = Array.isArray(gpu.processes) ? gpu.processes.length : finiteNumber(gpu.processCount);
      const workerBusy = busyWorkers.has(serverId) || busyWorkers.has(String(gpu.workerId || ""));
      const workerIds = [serverId, String(gpu.workerId || "")];
      const gpuBusy = workerIds.some(worker => identities(gpu).some(key => assigned.get(worker)?.has(key)));
      const unmatchedAssignment = workerIds.some(worker => [...(assigned.get(worker) || [])].some(key => !observedIds.has(key)));
      let available = "unknown", reason = "utilization_unknown";
      if (unavailable || gpu.staleFromCache === true) {
        reason = "telemetry_unavailable";
      } else if (processes !== null && processes > 0) {
        available = "false"; reason = "process_present";
      } else if (gpuBusy) {
        available = "false"; reason = "task_assigned";
      } else if (workerBusy || unmatchedAssignment) {
        reason = "task_gpu_unknown";
      } else if (options.incompleteAll || options.incompleteWorkers?.has(serverId) || options.incompleteWorkers?.has(String(gpu.workerId || ""))) {
        reason = "task_observation_incomplete";
      } else if (utilization !== null) {
        available = utilization < 5 && (processes === null || processes === 0) ? "true" : "false";
        reason = utilization < 5 ? "utilization_below_5" : "utilization_in_use";
      } else if (processes === 0 && !workerBusy) {
        available = "true"; reason = "no_process";
      }
      const tasks = (Array.isArray(gpu.processes) ? gpu.processes : []).map(asRecord)
        .filter(process => process.submittedByThisClient === true && process.submittedJobCommandId)
        .map(process => String(process.submittedJobCommandId));
      rows.push({ server: String(gpu.workerId || serverId), gpu: id, available, reason, utilization: utilization === null ? "" : utilization,
        memoryTotalMb: total, memoryUsedMb: used, memoryFreeMb: free, unit: "MB", tasks,
        ...(options.includeTaskQueries ? { taskQueries: tasks.map(commandId => ({ tool: "task_list", arguments: { workerId: String(gpu.workerId || serverId), commandId } })) } : {}),
        sampledAt: server.updatedAt || server.generatedAt || null, source: server.source || source.source || null, message: server.message || server.error || "" });
    }
    if ((options.workerId || options.minFreeMb !== undefined) && !matched)
      rows.push({ server: serverId, gpu: "", available: "unknown", reason: server.message || server.error ? "telemetry_error" : unavailable ? "telemetry_unavailable" : devices.length ? "no_matching_gpus" : "no_telemetry", message: server.message || server.error || "" });
  }
  if (options.workerId && !rows.length) rows.push({ server: options.workerId, gpu: "", available: "unknown", reason: "no_telemetry" });
  if (options.sortFree) rows.sort((a, b) => (typeof b.memoryFreeMb === "number" ? b.memoryFreeMb : -Infinity) - (typeof a.memoryFreeMb === "number" ? a.memoryFreeMb : -Infinity));
  return rows;
}
function gpuRecords(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.map(asRecord);
  const record = asRecord(value);
  if (Array.isArray(record.gpus)) return record.gpus.map(asRecord);
  if (record.index !== undefined || record.gpu_index !== undefined || record.utilizationPercent !== undefined) return [record];
  return [];
}
function finiteNumber(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : (typeof value === "string" && value.trim() ? Number(value) : NaN);
  return Number.isFinite(numeric) ? numeric : null;
}
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
