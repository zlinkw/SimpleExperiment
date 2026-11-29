import { quotaSettings } from "../features/GpuQuotaScheduling";

/** Current scheduling configuration only; never starts, recalls or recreates a job. */
export async function syncGpuQuotaPolicies(h: any, root: string, branch?: any) {
  const entries: Map<string, any> = (branch || h).gpuQuotaPolicyWrites ||= new Map();
  const probes = branch ? branch.workerProbes : h.lastWorkerProbes;
  const client = branch ? branch.client : h.client;
  const targets = branch ? branch.targets : h.workerActionTargets();
  const failures: Record<string, string> = {};
  if (branch && branch.root !== root) throw Error("分支 GPU 配额项目身份不匹配。");
  if (branch && !branch.gpu) throw Error("分支 GPU 状态尚未查询，未更新配额。");
  const assertBranchPermission = () => {
    if (!branch) return;
    branch.assertQuotaPermission?.();
    for (const planId of branch.allowedPlanIds || []) {
      try { branch.assertPlanPermission(planId); return; } catch { /* Try another active plan. */ }
    }
    throw Error("分支任务授权已失效，未更新 GPU 配额。");
  };
  await Promise.all(targets.map(async (worker: any) => {
    if (probes?.[worker.id]?.capabilities?.endpoints?.gpuQuotaScheduling !== 1) return;
    const configured = h.enabledWorkerConfigs(branch?.setup).find((row: any) => row.id === worker.id);
    const policy = quotaSettings(branch ? branch.scheduler : h.schedulerSettings(), configured, (branch ? branch.gpu : h.lastRealtimeState?.gpu)?.[worker.id] || []);
    if (policy.gpuCardOverrides && probes?.[worker.id]?.capabilities?.endpoints?.gpuCardQuotaScheduling !== 1) return;
    if (policy.gpuMaxConcurrentCards !== undefined && probes?.[worker.id]?.capabilities?.endpoints?.gpuCardLimitScheduling !== 1) return;
    const key = JSON.stringify([root, worker.id, worker.project_dir]);
    const signature = JSON.stringify(policy);
    const prior = entries.get(key);
    const sameConnection = prior && (branch ? prior.connectionSnapshot === branch.connectionSnapshot : prior.client === client);
    if (sameConnection && prior.signature === signature && (prior.promise || Date.now() < prior.retryAt)) {
      await prior.promise;
      if (prior.error) failures[worker.id] = prior.error;
      return;
    }
    const entry: any = { client, connectionSnapshot: branch?.connectionSnapshot, signature, done: false, retryAt: Date.now() + 30000, promise: undefined };
    entries.set(key, entry);
    const context = branch ? undefined : h.captureProjectContext?.();
    entry.promise = Promise.resolve(prior?.promise).catch(() => {}).then(async () => {
      if (branch) { await branch.assertScopeCurrent(); await branch.verifySshBindings(); branch.dispatchAssertCurrent(); assertBranchPermission(); }
      if (entries.get(key) !== entry || (!branch && h.client !== entry.client) || context && !h.projectContextIsCurrent(context)) return;
      return entry.client.postWorkerAction(worker.id, "configure-gpu-quota", { workerId: worker.id, ...policy });
    })
      .then(() => { entry.done = true; }, (error: any) => { entry.error = String(error.message || error); })
      .finally(() => { entry.promise = undefined; });
    await entry.promise;
    if (entry.error) failures[worker.id] = entry.error;
  }));
  while (entries.size > 128) entries.delete(entries.keys().next().value!);
  if (branch) return failures;
}
