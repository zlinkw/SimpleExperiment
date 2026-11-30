import { optionalApi, emit } from "./Support";
import { loadExperiments } from "./Experiments";

export async function resourceAvailable(): Promise<number> {
  const [snapshot, experiments] = await Promise.all([optionalApi("gpu.list"), loadExperiments()]);
  const busy = new Set<string>(), assigned = new Map<string, Set<string>>();
  for (const row of experiments.filter(row => row.status === "running" && row.worker_id)) {
    const gpu = String(row.gpu?.id ?? "").trim();
    if (!gpu) busy.add(row.worker_id);
    else {
      const devices = assigned.get(row.worker_id) || new Set<string>();
      devices.add(gpu); assigned.set(row.worker_id, devices);
    }
  }
  emit(availableResources(snapshot, busy, assigned));
  return 0;
}

function availableResources(snapshot: unknown, busyWorkers: Set<string>, assigned: Map<string, Set<string>> = new Map()): Array<Record<string, unknown>> {
  const source = asRecord(snapshot);
  const root = asRecord(source.gpu || snapshot);
  const rows: Array<Record<string, unknown>> = [];
  for (const [serverId, value] of Object.entries(root)) {
    if (["source", "gpuHistory"].includes(serverId)) continue;
    const server = asRecord(value);
    const unavailable = source.source === "offline_import" || server.staleFromCache === true
      || ["stale", "offline", "unknown", "error", "conflict", "degraded"].includes(String(server.status || "").toLowerCase());
    const devices = gpuRecords(value);
    const identities = (gpu: Record<string, unknown>) => [gpu.index, gpu.gpu_index, gpu.id, gpu.uuid, gpu.gpuUuid]
      .filter(item => item !== undefined && item !== null && String(item) !== "").map(String);
    const observedIds = new Set(devices.flatMap(identities));
    for (const gpu of devices) {
      const id = String(gpu.index ?? gpu.gpu_index ?? gpu.id ?? "");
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
      } else if (utilization !== null) {
        available = utilization < 5 && (processes === null || processes === 0) ? "true" : "false";
        reason = utilization < 5 ? "utilization_below_5" : "utilization_in_use";
      } else if (processes === 0 && !workerBusy) {
        available = "true"; reason = "no_process";
      }
      rows.push({ server: String(gpu.workerId || serverId), gpu: id, available, reason, utilization: utilization === null ? "" : utilization });
    }
  }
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
