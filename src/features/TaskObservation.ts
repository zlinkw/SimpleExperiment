import { TaskInspectionRow, taskInspectionKind, activeExecution } from "./TaskInspection";

export interface TaskObservation {
  projectId: string;
  queriedAt: string;
  queriedWorkerIds: string[];
  queryComplete: boolean;
  jobLifecycle: TaskInspectionRow[];
}

function identity(row: TaskInspectionRow): string | undefined {
  if (!row.workerId || !row.workflowId || !row.commandId || !Number.isSafeInteger(row.index) || row.index < 0 || row.source === "history") return undefined;
  return JSON.stringify([row.workerId, row.workflowId, row.commandId, row.index]);
}

function observedState(row: TaskInspectionRow): string | undefined {
  if (row.recoveryConflict || row.source === "history") return undefined;
  const kind = taskInspectionKind(row);
  if (kind === "completed" || kind === "failed" || kind === "cancelled") return kind;
  return activeExecution(row);
}

/** Compare two explicit observations; incomplete rounds cannot establish disappearance. */
export function compareTaskObservations(previous: TaskObservation, current: TaskObservation) {
  const previousWorkers = [...previous.queriedWorkerIds].sort(), currentWorkers = [...current.queriedWorkerIds].sort();
  if (!previous.projectId || previous.projectId !== current.projectId || JSON.stringify(previousWorkers) !== JSON.stringify(currentWorkers))
    throw new Error("观察项目或 Worker 范围不同，不能比较。");
  const collect = (rows: TaskInspectionRow[]) => {
    const result = new Map<string, TaskInspectionRow>();
    for (const row of rows) {
      const key = identity(row);
      if (!key) continue;
      if (result.has(key)) throw new Error("同一观察中任务身份不唯一。");
      result.set(key, row);
    }
    return result;
  };
  const before = collect(previous.jobLifecycle), after = collect(current.jobLifecycle);
  const changes: Array<{ kind: string; task: TaskInspectionRow; previousState?: string; currentState?: string }> = [];
  for (const [key, row] of after) {
    const earlier = before.get(key), state = observedState(row);
    if (!earlier) { if (previous.queryComplete && state) changes.push({ kind: "first_seen", task: row, currentState: state }); continue; }
    const old = observedState(earlier);
    if (old && state && old !== state) changes.push({ kind: "state_changed", task: row, previousState: old, currentState: state });
  }
  if (current.queryComplete) for (const [key, row] of before) if (!after.has(key)) {
    const state = observedState(row);
    if (state) changes.push({ kind: "no_longer_visible", task: row, previousState: state });
  }
  return { projectId: current.projectId, workerIds: currentWorkers, previousAt: previous.queriedAt, currentAt: current.queriedAt,
    previousComplete: previous.queryComplete, currentComplete: current.queryComplete, changes };
}

/** Group only fresh, identity-bound failure observations, never inferred log text. */
export function groupTaskFailures(rows: TaskInspectionRow[]) {
  const groups = new Map<string, { exitCode?: number; diagnosticCode?: string; members: Array<Record<string, unknown>> }>();
  for (const row of rows) {
    if (!identity(row) || taskInspectionKind(row) !== "failed") continue;
    const code = (row as TaskInspectionRow & { structuredError?: { code?: unknown } }).structuredError?.code;
    const diagnosticCode = typeof code === "string" && code ? code : undefined;
    const exitCode = Number.isInteger(row.observedExitCode) ? row.observedExitCode : undefined;
    const key = JSON.stringify([exitCode ?? null, diagnosticCode ?? null]);
    const group = groups.get(key) || { exitCode, diagnosticCode, members: [] };
    const execution = row.executionEvidence as { currentObservedAt?: string; currentSource?: string } | undefined;
    group.members.push({ workerId: row.workerId, workflowId: row.workflowId, commandId: row.commandId, index: row.index,
      observedAt: execution?.currentObservedAt, source: execution?.currentSource, logReference: { tool: "log_read", arguments: { workerId: row.workerId, runKey: row.commandId } } });
    groups.set(key, group);
  }
  return [...groups.values()].map(group => ({ ...group, count: group.members.length }));
}
