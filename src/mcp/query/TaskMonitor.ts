import { callApi } from "./Support";
import { logWindow } from "../../features/LogInspection";
import { taskInspectionKind, activeExecution } from "../../features/TaskInspection";

const record = (value: unknown): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** One explicit project task; each observation retains its own source and error. */
export async function monitorTask(commandId: string, workerId: string, lines: number) {
  if (!workerId || !commandId || !Number.isSafeInteger(lines) || lines < 0) throw new Error("请提供 Worker、任务标识和非负日志行数。");
  let task: any, projectId = "", queriedAt = "", taskError = "";
  try {
    const result = record(await callApi("tasks.list", { workerId, commandId, includeEvidence: true }));
    const rows = (Array.isArray(result.jobLifecycle) ? result.jobLifecycle : []).filter(row => row.workerId === workerId && row.commandId === commandId);
    if (rows.length !== 1) throw new Error("当前项目中无法唯一确认该任务。");
    task = rows[0]; projectId = String(result.projectId || ""); queriedAt = String(result.queriedAt || "");
    if (!projectId || task.projectId !== projectId) throw new Error("任务项目身份未核实。");
  } catch (error) { task = undefined; taskError = message(error); }
  const status = task ? { source: "tasks.list", observedAt: task.executionEvidence?.currentObservedAt || null, queriedAt, task }
    : { source: "tasks.list", error: taskError };
  if (!task) return { id: commandId, status: "unknown", taskObservation: status,
    gpuObservation: { error: "任务身份未核实，未查询关联显卡。" }, logObservation: { error: "任务身份未核实，未读取日志。" } };
  let gpuObservation: unknown, logObservation: unknown;
  try {
    const snapshot = record(await callApi("gpu.list", { workerId })), root = record(snapshot.gpu || snapshot), server = record(root[workerId]);
    const devices = Array.isArray(root[workerId]) ? root[workerId] : Array.isArray(server.gpus) ? server.gpus : [];
    const old = snapshot.source === "offline_import" || server.staleFromCache === true || ["stale", "offline", "unknown", "error", "conflict", "degraded"].includes(String(server.status || "").toLowerCase());
    const sampleKnown = server.source === "Worker telemetry" && Boolean(server.updatedAt || server.generatedAt);
    const cards = devices.map(record).flatMap(gpu => {
      const processes = (Array.isArray(gpu.processes) ? gpu.processes : []).filter((process: any) => process.submittedByThisClient === true && process.submittedJobCommandId === commandId);
      return processes.length ? [{ ...gpu, processes, stale: old || gpu.staleFromCache === true, sampleKnown }] : [];
    });
    const currentCards = cards.filter(card => !card.stale);
    gpuObservation = { source: server.source || snapshot.source || null, sampledAt: server.updatedAt || server.generatedAt || null,
      state: server.error || server.message ? "error" : old || cards.length > 0 && !currentCards.length ? "stale" : devices.length ? !sampleKnown ? "unknown_sample" : currentCards.length ? "matched" : "no_matching_process" : "no_telemetry",
      ...(server.error || server.message ? { error: String(server.error || server.message) } : {}), cards };
  } catch (error) { gpuObservation = { error: message(error) }; }
  if (lines === 0) logObservation = { source: "worker_tail", state: "not_requested", reason: "lines=0" };
  else try {
    const output = record(await callApi("live.output", { workerId, runKey: commandId }));
    if (output.runKey !== commandId || !Array.isArray(output.logs) || output.logs.some((item: any) => item.key !== commandId || typeof item.text !== "string"))
      throw new Error("Worker 未返回可核实的任务日志。");
    const text = output.logs.map((item: any) => item.text).join("");
    logObservation = { source: "worker_tail", queriedAt: new Date().toISOString(), sourceObservedAt: null, workerId, runKey: commandId, startByte: output.startByte, endByte: output.offset,
      fileIdentity: output.fileIdentity, fileSize: output.fileSize, recent: logWindow(text, lines) };
  } catch (error) { logObservation = { source: "worker_tail", error: message(error) }; }
  const kind = taskInspectionKind(task);
  const currentStatus = kind === "completed" || kind === "failed" || kind === "cancelled" ? kind
    : task.executionObservedState === "exited" ? "exited_unverified" : activeExecution(task) || "unknown";
  return { id: commandId, status: currentStatus || "unknown", taskObservation: status, gpuObservation, logObservation };
}
