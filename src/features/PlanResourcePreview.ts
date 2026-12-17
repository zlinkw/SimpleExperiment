import { DistributedQueue, previewAvailable, QueuedJob, QueuedPlan, WorkerSlots } from "./DistributedPlanQueue";

export type PreviewWorker = { id: string; known: boolean; reason?: string; slots: WorkerSlots };

/** Estimate placements from the expanded PLAN and current local observations; this never admits a job. */
export function previewPlanResources(queue: DistributedQueue, plan: Omit<QueuedPlan, "id" | "enqueuedAt" | "jobs"> & { jobs: QueuedJob[] },
  workers: PreviewWorker[], selectedIndices?: number[]) {
  const indices = selectedIndices === undefined ? undefined : new Set(selectedIndices);
  if (indices && (indices.size !== selectedIndices!.length || [...indices].some(index => !Number.isInteger(index) || !plan.jobs.some(job => job.index === index))))
    throw new Error("预演任务索引无效或不属于当前 PLAN。");
  const jobs = plan.jobs.filter(job => !indices || indices.has(job.index));
  if (new Set(jobs.map(job => job.index)).size !== jobs.length) throw new Error("PLAN 任务索引不唯一，无法预演。");
  const result = previewAvailable(queue, { ...plan, jobs }, workers.filter(worker => worker.known).map(worker => worker.slots), true);
  const assigned = new Set(result.assignments.map(row => row.jobIndex));
  const unknownIndices: number[] = [], queuedIndices: number[] = [];
  for (const job of jobs) {
    if (assigned.has(job.index)) continue;
    const relevant = job.automaticWorkerId ? workers.filter(worker => worker.id === job.automaticWorkerId) : workers;
    if (!relevant.length || relevant.some(worker => !worker.known)) unknownIndices.push(job.index);
    else queuedIndices.push(job.index);
  }
  const incompleteWorkers = workers.filter(worker => !worker.known).map(worker => ({ workerId: worker.id, reason: worker.reason || "状态未知" }));
  const missingTargets = [...new Set(jobs.map(job => job.automaticWorkerId).filter((id): id is string => !!id && !workers.some(worker => worker.id === id)))];
  return { totalJobs: jobs.length, dispatchableCount: result.assignments.length, queuedCount: queuedIndices.length,
    unknownCount: unknownIndices.length, complete: unknownIndices.length === 0, admissionEvidence: "estimate_only" as const,
    assignments: result.assignments, queuedIndices, unknownIndices, outputReviewIndices: result.outputReviewIndices,
    incompleteWorkers: [...incompleteWorkers, ...missingTargets.map(workerId => ({ workerId, reason: "目标 Worker 未启用或不存在" }))] };
}
