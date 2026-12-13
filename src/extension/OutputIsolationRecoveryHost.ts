import { cleanupDigest } from "../features/PlanCleanup";
import { canonicalProjectId, sameDistributedPlanFile } from "../features/DistributedPlanQueue";
import { interruptedIsolationReview, isolationIdentity, pendingIsolationJob, refreshOutputIsolation } from "../features/OutputIsolationRecovery";
import { mcpInvocation } from "../mcp/Invocation";

const flights = new WeakMap<object, Map<string, Promise<unknown>>>();
const reviews = new WeakMap<object, Set<string>>();
const reviewKey = (root: string, plan: any, job: any) => JSON.stringify([root,plan.id,job.index]);
export class OutputIsolationRecoveryHost {
  constructor(private readonly h: any, private readonly root: string, private readonly signal?: AbortSignal) {}
  private ports() {
    const h = this.h, context = h.captureProjectContext(), client = h.client, stopEpoch = h.distributedPlanStopEpoch, invocation = mcpInvocation.getStore();
    let published = false;
    const targets = () => cleanupDigest(h.workerCodeSyncTargets().map((w: any) => [w.id,w.host,w.user,w.port,w.remotePath]));
    const binding = targets();
    const assertCurrent = () => {
      try {
        this.signal?.throwIfAborted(); context.signal?.throwIfAborted();
        invocation?.permission("experiment"); invocation?.permission("sync");
        if (context.root !== this.root || !h.projectContextIsCurrent(context) || h.client !== client || stopEpoch !== h.distributedPlanStopEpoch || targets() !== binding)
          throw Error("项目、服务器或停止意图已变化，本轮未恢复排队。");
      } catch (error) {
        if (published) throw Error("原项目的隔离审核状态已保存；项目或授权已变化，请返回原项目核查。", { cause: error });
        throw error;
      }
    };
    const current = () => { try { assertCurrent(); return true; } catch { return false; } };
    return {
      load: async () => {
        const queue = await h.loadDistributedQueue(this.root);
        return { ...queue, plans: queue.plans.filter((p: any) => p.projectId === canonicalProjectId(this.root)) };
      }, assertCurrent, canRecover:(plan: any,job: any)=>!reviews.get(h)?.has(reviewKey(this.root,plan,job)),
      save: async (mutate: any, reviewedIsolationJob?: { planId: string; index: number }) => {
        let changed = false;
        await h.saveDistributedQueue(this.root, undefined, { controlMutation: true, reviewedIsolationJob, projectContextCurrent: current,
          recallAssertCurrent: assertCurrent, mutateLatest: (queue: any) => { assertCurrent(); const result = mutate(queue); changed = result !== queue; return result; } });
        published ||= changed; assertCurrent();
        h.postState();
      },
      busy: async () => {
        assertCurrent();
        const value = await h.simpleSftpApiCall("transfers.list", {}, 0, undefined, undefined, assertCurrent); assertCurrent();
        const busy = value?.busy;
        if (value?.ok !== true || !value.instanceId || busy?.schemaVersion !== 1 || typeof busy.busy !== "boolean")
          return { state: "unknown" as const, detail: "配套插件未返回本轮传输状态，将自动重查。" };
        return { state: busy.busy ? "busy" as const : "idle" as const };
      },
      inspect: async (_plan: any, job: any) => {
        const signals = [this.signal, context.signal].filter(Boolean) as AbortSignal[];
        const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
        const result = await h.planCleanupHost().inspectPendingOutputTargets(job, invocation ? assertCurrent : undefined, signal); assertCurrent();
        return result;
      },
    };
  }
  refresh(selection?: { planId: string; index: number }) { return refreshOutputIsolation(this.ports(), selection); }
  async fromUi(message: any) {
    const h = this.h, ports = this.ports(); ports.assertCurrent();
    const queue = await ports.load(); ports.assertCurrent();
    const plan = queue.plans.find((p: any) => p.id === String(message.planId));
    const job = plan?.jobs.find((j: any) => j.index === Number(message.jobIndex));
    if (!plan || !job || !sameDistributedPlanFile(plan.planFile, String(message.planFile))
      || message._api && (message.attempt !== undefined && job.attempt !== message.attempt || message.commandId !== undefined && String(job.commandId || "") !== String(message.commandId)))
      throw Error("所选 job 已变化或已启动，请刷新后重试。");
    if (message.isolationObservedAt !== undefined && message.isolationObservedAt !== (job.outputIsolationBlocked?.observedAt || "")
      || message.isolationDeclarationKey !== undefined && message.isolationDeclarationKey !== job.outputIsolationBlocked?.declarationKey
      || message.isolationBatchId !== undefined && message.isolationBatchId !== (job.manualDispatch?.batchId || ""))
      return {status:"changed"};
    // Re-reading the queue must not retarget a click at a replacement job with the same index.
    const planId = plan.id, index = job.index, identity = isolationIdentity(plan,job);
    if (interruptedIsolationReview(plan,job)) {
      const assertIdle = () => {
        ports.assertCurrent();
        if (h.manualDispatchInFlight?.size || h.manualDispatchReviewKeys?.size || reviews.get(h)?.has(reviewKey(this.root,plan,job)))
          throw Error("产物审核正在处理，请先完成或取消当前审核。");
      };
      assertIdle();
      const reservation = JSON.stringify(job.manualDispatch);
      await ports.save((latest: any) => {
        assertIdle();
        const p = latest.plans.find((p: any) => p.id === planId), j = p?.jobs.find((j: any) => j.index === index);
        if (!p || !j || !interruptedIsolationReview(p,j) || isolationIdentity(p,j) !== identity || JSON.stringify(j.manualDispatch) !== reservation)
          throw Error("任务或中断审核预约已变化，未恢复旧审核。");
        j.manualDispatch = undefined;
        return {...latest};
      });
    } else if (!pendingIsolationJob(plan,job)) throw Error("所选 job 已变化或已启动，请刷新后重试。");
    const result = await refreshOutputIsolation(ports, {planId,index,identity});
    ports.assertCurrent();
    if (result.some(row => row.state === "resumed")) { if (!mcpInvocation.getStore()) h.requestDistributedQueueRefresh(); return {status:"queued"}; }
    const readSelection = async () => {
      const latest = await ports.load();
      ports.assertCurrent();
      const p = latest.plans.find((row: any) => row.id === planId), j = p?.jobs.find((row: any) => row.index === index);
      if (p && j && pendingIsolationJob(p,j) && isolationIdentity(p,j) === identity) return {plan:p,job:j};
    };
    const selection = await readSelection();
    if (!selection) return {status:"changed"};
    const {plan:currentPlan,job:current} = selection;
    if (current.outputIsolationBlocked?.recovery?.state === "waiting_transfer" || current.outputIsolationBlocked?.recovery?.state === "unknown")
      return {status:"blocked",message:current.blockReason};
    // Explicit button action enters the existing exact-path confirmation flow.
    // Background refresh never enters this flow or reuses old confirmations.
    let active = reviews.get(h); if (!active) { active = new Set(); reviews.set(h,active); }
    const key = reviewKey(this.root,currentPlan,current);
    if (active.has(key)) throw Error("这个 job 正在审核，请完成当前审核。");
    active.add(key);
    try {
      const { ManualDispatchHost } = require("./ManualDispatchHost");
      const { cleanup, outputRetiredAt } = current;
      const review = await new ManualDispatchHost(h,this.root).review(currentPlan,[current],!!mcpInvocation.getStore(),async () => {
        if (!await readSelection()) throw Error("隔离审核目标已变化，请刷新后重试。");
      });
      ports.assertCurrent();
      if (review === false) return {status:"cancelled"};
      if (!review.accepted?.includes(current.index)) return {status:"blocked"};
      let applied = false;
      await ports.save((saved: any) => {
        const plan = saved.plans.find((p: any) => p.id === planId);
        const job = plan?.jobs.find((j: any) => j.index === index);
        if (!job || !pendingIsolationJob(plan,job) || isolationIdentity(plan,job) !== identity) return saved;
        // The isolation hold marks all matching paths as retired. This queued job has not run yet:
        // keep its pre-review markers and never copy back old artifact data or alter earlier jobs.
        Object.assign(job, { cleanup, outputRetiredAt,
          outputIsolationBlocked: undefined, gpuMemoryWaitReason: undefined, gpuMemoryReservation: undefined,
          blockReason: undefined, localQueueOnly: true });
        applied = true;
        return { ...saved };
      }, { planId, index });
      if (!applied) return {status:"changed"};
      ports.assertCurrent();
      if (!mcpInvocation.getStore()) h.requestDistributedQueueRefresh();
      return {status:"queued"};
    } finally { active.delete(key); }
  }
}

export function queueOutputIsolationRecovery(h: any, root: string): Promise<unknown> {
  let roots = flights.get(h); if (!roots) { roots = new Map(); flights.set(h,roots); }
  const active = roots.get(root); if (active) return active;
  const task = new OutputIsolationRecoveryHost(h,root).refresh().then(rows => {
    if (rows.some(row => row.state === "resumed")) h.requestDistributedQueueRefresh();
  }).finally(() => { if (roots!.get(root) === task) roots!.delete(root); });
  roots.set(root,task); return task;
}
