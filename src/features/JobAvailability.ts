import * as Queue from "./DistributedPlanQueue";
import { mcpInvocation } from "../mcp/Invocation";

/** Local-only decision. It neither stops Worker processes nor touches their artifacts. */
export async function changeJobAvailabilityFromUi(host: any, message: any,
  askReason: () => Promise<string | undefined>, confirm: (detail: string, restore: boolean) => Promise<boolean>, signal?: AbortSignal) {
  const context = host.captureProjectContext(), client = host.client, invocation = mcpInvocation.getStore();
  let observedWorker: string | undefined;
  const assertCurrent = () => {
    signal?.throwIfAborted(); context.signal?.throwIfAborted(); invocation?.permission("experiment");
    if (observedWorker) invocation?.authorizeWorker?.(observedWorker, "experiment");
    if (!host.projectContextIsCurrent(context) || host.client !== client) throw Error("项目已切换，未修改 job。");
  };
  const current = () => { try { assertCurrent(); return true; } catch { return false; } };
  assertCurrent();
  const queue: Queue.DistributedQueue = await host.loadDistributedQueue(context.root);
  assertCurrent();
  const plan = queue.plans.find(row => row.id === String(message.planId || ""));
  const job = plan?.jobs.find(row => row.index === Number(message.jobIndex));
  if (!plan || !job || !Queue.sameDistributedPlanFile(plan.planFile, String(message.planFile || ""))
    || plan.projectId !== Queue.canonicalProjectId(context.root) || host.distributedPlanStopEpoch
    || job.attempt !== Number(message.attempt) || String(job.commandId || "") !== String(message.commandId || ""))
    throw new Error("目标 job 已变化，请刷新后重试。");
  const identity = Queue.jobAvailabilityIdentity(plan, job), restore = message.command === "restoreJobAvailability";
  let receipt: Record<string, unknown> | undefined;
  const fetchTerminal = async () => {
    if (!job.workerId && !job.commandId) return undefined;
    const workerId = job.workerId;
    if (!workerId || !job.commandId) throw new Error("原任务 Worker 或 command 身份缺失，未查询或修改 job。");
    observedWorker = workerId;
    assertCurrent();
    const snapshot = await client.getWorkerTasks(workerId);
    assertCurrent();
    const matches = (snapshot?.tasks || []).filter((row: any) => String(row.commandId || "") === job.commandId);
    if (matches.length !== 1) throw new Error("原 Worker 的结束回执缺失或重复，未修改 job。");
    return matches[0];
  };
  if (!restore) {
    receipt = await fetchTerminal();
    Queue.markJobUnavailable(queue, plan.id, job.index, identity, "待填写原因", new Date().toISOString(), receipt);
  } else if (!Queue.jobIsUnavailable(plan, job)) throw new Error("job 当前未标记不可用。");
  assertCurrent();
  const reason = restore ? "" : await askReason();
  assertCurrent();
  if (!restore && !reason?.trim()) return { status: "cancelled", message: "已取消标记，job 未修改。" };
  const seed = job.seed == null ? "" : ` · seed ${job.seed}`;
  const detail = `${plan.planFile}\n运行 ${plan.id} · job ${job.index} · ${job.case}${seed} · attempt ${job.attempt}\n`
    + `Worker ${job.workerId || "未派发"}\n目录 ${job.outputDir}\n`
    + (restore ? "撤销后恢复原状态；未派发 job 将重新排队，失败 job 需手动召回。"
      : `原因：${reason!.trim()}\n仅排除这个 job，停止其自动重试，不计入成功，不补齐正式汇总；保留原日志和结果。`);
  const confirmed = await confirm(detail, restore); assertCurrent();
  if (!confirmed) return { status: "cancelled", message: "已取消操作，job 未修改。" };
  if (!restore) receipt = await fetchTerminal();
  assertCurrent();
  const generation = host.distributedQueueGeneration = (host.distributedQueueGeneration || 0) + 1;
  host.distributedTickAbort?.abort();
  host.detachStaleDistributedTick(host.distributedQueueTickPromise);
  await host.saveDistributedQueue(context.root, undefined, { queueGeneration: generation, projectContextCurrent: current,
    recallAssertCurrent: assertCurrent, mutateLatest: (latest: Queue.DistributedQueue) => {
    const latestJob = latest.plans.find(row => row.id === plan.id)?.jobs.find(row => row.index === job.index);
    assertCurrent();
    if (host.distributedPlanStopEpoch || latestJob?.status !== job.status)
      throw new Error("项目或 job 状态已变化，未修改。");
    return restore ? Queue.restoreJobAvailability(latest, plan.id, job.index, identity)
      : Queue.markJobUnavailable(latest, plan.id, job.index, identity, reason!, new Date().toISOString(), receipt);
  } });
  if (!current()) return { status: "partial", message: "原项目的 job 状态已保存；项目或授权已变化，请返回原项目核查。" };
  host.postState();
  if (restore && !invocation) void host.tickDistributedQueue().catch((error: Error) => host.recordActionError({ command: "distributedPlanQueue", message: error.message }));
  return { status: "completed", message: restore ? "已撤销不可用标记并恢复原状态。" : "已标记此 job 不可用；保留日志和结果，其他 job 不受影响。" };
}
