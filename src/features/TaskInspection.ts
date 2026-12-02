export interface TaskInspectionRow {
  workflowId: string; planFile: string; workerId?: string; commandId?: string; index: number; attempt?: number;
  gpuId?: unknown; status: string; queryState: string; queryError?: string; finishedAt?: string; completionTime?: string;
  completionTimeSource?: string; lastObservedAt?: string; waitReason?: string; waitReasonSource?: string;
  resultState?: string; completionState?: string; successful?: boolean; failureObserved?: boolean; recoveryConflict?: boolean;
  case?: string; seed?: string | number; executionState?: string; executionObservedState?: string; observedExitCode?: number; executionEvidence?: unknown; artifactEvidence?: unknown;
  source?: string; historicalStatus?: string; outputDir?: string;
  structuredError?: { code?: unknown };
}
export interface TaskInspectionOptions { workerId?: string; workflowId?: string; commandId?: string; jobIndex?: number; terminal?: string; finishedAfter?: string; finishedBefore?: string; limit?: number; compact?: boolean; plan?: string; case?: string; seed?: string | number; name?: string; activeState?: string; groupWaiting?: boolean; includeHistory?: boolean }
type Plan = { id: string; planFile: string; planJobCount?: number; clearedJobIndices?: number[] };
type Kind = "completed" | "failed" | "cancelled" | "unfinished" | "unknown";
export function activeExecution(row: TaskInspectionRow): "running" | "queued" | undefined {
  if (row.executionObservedState === "running") return "running";
  if (["queued", "starting"].includes(row.executionObservedState || "")) return "queued";
  if (row.queryState === "local_intent" && ["pending", "queued", "dispatching"].includes(row.status)) return "queued";
  return undefined;
}
export function validateTaskInspectionOptions(options: TaskInspectionOptions): void {
  const after = options.finishedAfter ? Date.parse(options.finishedAfter) : undefined;
  const before = options.finishedBefore ? Date.parse(options.finishedBefore) : undefined;
  if (after !== undefined && !Number.isFinite(after) || before !== undefined && !Number.isFinite(before) || after !== undefined && before !== undefined && after > before) throw new Error("完成时间范围无效。");
  if (options.terminal && !["all", "completed", "failed", "cancelled"].includes(options.terminal)) throw new Error("终态筛选无效。");
  if (options.jobIndex !== undefined && (!Number.isSafeInteger(options.jobIndex) || options.jobIndex < 0)) throw new Error("任务索引无效。");
  if (options.activeState && !["running", "queued"].includes(options.activeState)) throw new Error("运行状态筛选无效。");
}
export function taskInspectionKind(row: TaskInspectionRow): Kind {
  if (row.source === "history") return "unknown";
  if (row.recoveryConflict) return "unknown";
  if (row.successful) return "completed";
  if (row.status === "failed" && row.failureObserved) return "failed";
  if (["cancelled", "stopped"].includes(row.status) && ["observed", "local_intent"].includes(row.queryState)) return "cancelled";
  if (["unknown", "not_queried", "unsupported"].includes(row.queryState) || ["unknown", "completed", "failed"].includes(row.status)) return "unknown";
  return "unfinished";
}
/** Compact entries carry only observation facts and the exact identity needed for a detail query. */
export function compactTaskInspection(row: TaskInspectionRow) {
  return { workflowId: row.workflowId, planFile: row.planFile, workerId: row.workerId, commandId: row.commandId, index: row.index,
    gpuId: row.gpuId, status: row.status, queryState: row.queryState, queryError: row.queryError, resultState: row.resultState,
    completionState: row.completionState, successful: row.successful, failureObserved: row.failureObserved, recoveryConflict: row.recoveryConflict,
    completionTime: row.completionTime, completionTimeSource: row.completionTimeSource, lastObservedAt: row.lastObservedAt,
    waitReason: row.waitReason, waitReasonSource: row.waitReasonSource, case: row.case, seed: row.seed, attempt: row.attempt,
    executionState: row.executionState, executionObservedState: row.executionObservedState, observedExitCode: row.observedExitCode, executionEvidence: row.executionEvidence, artifactEvidence: row.artifactEvidence, source: row.source,
    historicalStatus: row.historicalStatus, outputDir: row.outputDir, structuredError: row.structuredError, kind: taskInspectionKind(row) };
}
/** Bind an execution observation only to a unique exact project, Worker, command and compatible job declaration. */
export function indexTaskObservations(snapshots: any[], projectId: string): Map<string, { snapshot: any; task: any }[]> {
  const index = new Map<string, { snapshot: any; task: any }[]>();
  for (const snapshot of snapshots) for (const task of snapshot.tasks || []) {
    if (!snapshot.workerId || task.workerId !== snapshot.workerId || task.projectId !== projectId || !task.commandId) continue;
    const key = JSON.stringify([snapshot.workerId, projectId, task.commandId]);
    const entries = index.get(key) || []; entries.push({ snapshot, task }); index.set(key, entries);
  }
  return index;
}
export function matchingTaskObservation(index: Map<string, { snapshot: any; task: any }[]>, projectId: string, plan: any, job: any) {
  const entries = index.get(JSON.stringify([job.workerId, projectId, job.commandId])) || [];
  if (entries.length !== 1) return undefined;
  const entry = entries[0], task = entry.task;
  for (const [left, right] of [[task.workflowId, plan.id], [task.experimentIndex ?? task.index, job.index], [task.outputDir, job.outputDir], [task.planFile, plan.planFile], [task.globalJobId, job.globalJobId]] as Array<[unknown, unknown]>)
    if (left !== undefined && left !== null && left !== "" && right !== undefined && right !== null && right !== "" && left !== right) return undefined;
  return entry;
}
/** Counts current child indices, not receipt gaps, prior attempts or cleared children. */
export function inspectTasks(rows: TaskInspectionRow[], options: TaskInspectionOptions, plans: Plan[] = [], historyRows: TaskInspectionRow[] = []) {
  validateTaskInspectionOptions(options);
  const after = options.finishedAfter ? Date.parse(options.finishedAfter) : undefined, before = options.finishedBefore ? Date.parse(options.finishedBefore) : undefined;
  const workflowRows = rows.filter(row => !options.workflowId || row.workflowId === options.workflowId);
  const current = new Map<string, TaskInspectionRow[]>();
  for (const row of workflowRows) {
    const key = Number.isSafeInteger(row.index) && row.index >= 0 ? JSON.stringify([row.workflowId, row.index]) : JSON.stringify([row.workflowId, "unattributed", current.size]);
    const existing = current.get(key) || [], attempt = Number.isInteger(row.attempt) ? Number(row.attempt) : 0;
    const latest = existing.length && Number.isInteger(existing[0].attempt) ? Number(existing[0].attempt) : 0;
    if (!existing.length || attempt > latest) current.set(key, [row]); else if (attempt === latest) existing.push(row);
  }
  const unique = Array.from(current.values()).map(entries => {
    const row = entries[0];
    if (!Number.isSafeInteger(row.index) || row.index < 0) return { ...row, status: "unknown", queryState: "unknown", successful: false, failureObserved: false, recoveryConflict: true, completionTime: undefined, completionTimeSource: undefined };
    if (entries.length === 1 || entries.every(item => item.workerId === row.workerId && item.commandId === row.commandId && item.planFile === row.planFile && item.status === row.status && item.queryState === row.queryState)) return row;
    const sameWorker = entries.every(item => item.workerId === row.workerId);
    return { ...row, workerId: sameWorker ? row.workerId : undefined, commandId: undefined, status: "unknown", queryState: "unknown", successful: false, failureObserved: false, recoveryConflict: true, completionTime: undefined, completionTimeSource: undefined, waitReason: undefined };
  });
  const scoped = unique.filter(row => (!options.workerId || row.workerId === options.workerId));
  const groups = new Map<string, { workflowId: string; planFile: string; total: number; completed: number; failed: number; cancelled: number; unfinished: number; unknown: number; missing: number; unfinishedTasks: ReturnType<typeof compactTaskInspection>[] }>();
  function groupFor(id: string, file: string) {
    let group = groups.get(id); if (!group) { group = { workflowId: id, planFile: file, total: 0, completed: 0, failed: 0, cancelled: 0, unfinished: 0, unknown: 0, missing: 0, unfinishedTasks: [] }; groups.set(id, group); } return group;
  }
  if (!options.workerId) for (const plan of plans) if (!options.workflowId || options.workflowId === plan.id) groupFor(plan.id, plan.planFile);
  for (const row of scoped) {
    const group = groupFor(row.workflowId, row.planFile), kind = taskInspectionKind(row); group.total++; group[kind]++;
    if (kind === "unfinished" || kind === "unknown") group.unfinishedTasks.push(compactTaskInspection(row));
  }
  if (!options.workerId) for (const plan of plans) {
    const group = groups.get(plan.id); if (!group) continue;
    const visibleIndices = new Set(scoped.filter(row => row.workflowId === plan.id && Number.isSafeInteger(row.index) && row.index >= 0).map(row => row.index));
    const cleared = new Set((plan.clearedJobIndices || []).filter(index => Number.isSafeInteger(index) && index >= 0 && !visibleIndices.has(index)));
    const unattributed = scoped.filter(row => row.workflowId === plan.id && (!Number.isSafeInteger(row.index) || row.index < 0)).length;
    const expected = Number.isSafeInteger(plan.planJobCount) && Number(plan.planJobCount) >= 0 ? Number(plan.planJobCount) : undefined;
    if (expected !== undefined) { group.missing = Math.max(0, expected - cleared.size - visibleIndices.size - unattributed); group.total += group.missing; group.unknown += group.missing; }
  }
  const searching = options.plan !== undefined || options.case !== undefined || options.seed !== undefined || options.name !== undefined;
  const baseRows = options.compact && !searching && !options.includeHistory ? scoped : workflowRows.filter(row => !options.workerId || row.workerId === options.workerId);
  if (options.includeHistory) baseRows.push(...historyRows.filter(row => (!options.workerId || row.workerId === options.workerId) && (!options.workflowId || row.workflowId === options.workflowId)));
  let selected = baseRows.filter(row => {
    if (options.commandId && row.commandId !== options.commandId || options.jobIndex !== undefined && row.index !== options.jobIndex) return false;
    const includes = (value: unknown, needle: string) => String(value ?? "").toLocaleLowerCase().includes(needle.toLocaleLowerCase());
    if (options.plan && !includes(row.planFile, options.plan) || options.case && !includes(row.case, options.case)
      || options.seed !== undefined && String(row.seed ?? "") !== String(options.seed)
      || options.name && ![row.planFile, row.case, row.commandId, row.workflowId].some(value => includes(value, options.name!))) return false;
    if (options.activeState && activeExecution(row) !== options.activeState) return false;
    const kind = taskInspectionKind(row);
    if (options.terminal === "all" && !["completed", "failed", "cancelled"].includes(kind) || options.terminal && options.terminal !== "all" && kind !== options.terminal) return false;
    if (after !== undefined || before !== undefined) {
      const finished = Date.parse(String(row.completionTime || ""));
      if (!["completed", "failed", "cancelled"].includes(kind) || !Number.isFinite(finished) || after !== undefined && finished < after || before !== undefined && finished > before) return false;
    }
    return true;
  });
  if (options.terminal || after !== undefined || before !== undefined) selected = selected.slice().sort((a, b) => (Date.parse(String(b.completionTime || "")) || 0) - (Date.parse(String(a.completionTime || "")) || 0));
  if (options.limit !== undefined) selected = selected.slice(0, options.limit);
  const waitingGroups = new Map<string, { workerId: string; reason: string | null; source: string | null; members: ReturnType<typeof compactTaskInspection>[] }>();
  if (options.groupWaiting) for (const row of scoped) {
    if (activeExecution(row) !== "queued") continue;
    const workerId = row.workerId || "", reason = row.waitReason || null, source = reason ? row.waitReasonSource || null : null;
    const key = JSON.stringify([workerId, reason, source]), group = waitingGroups.get(key) || { workerId, reason, source, members: [] };
    group.members.push(compactTaskInspection(row)); waitingGroups.set(key, group);
  }
  return { rows: options.compact ? selected.map(compactTaskInspection) : selected, workflowProgress: Array.from(groups.values()).map(group => ({ ...group, scope: options.workerId ? "worker" : "project" })),
    ...(options.groupWaiting ? { waitingGroups: [...waitingGroups.values()].map(group => ({ ...group, count: group.members.length })) } : {}) };
}
