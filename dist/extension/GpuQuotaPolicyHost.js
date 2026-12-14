"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.syncGpuQuotaPolicies = syncGpuQuotaPolicies;
exports.gpuQuotaPolicyStatus = gpuQuotaPolicyStatus;
const GpuQuotaScheduling_1 = require("../features/GpuQuotaScheduling");
const node_crypto_1 = require("node:crypto");
/** Current scheduling configuration only; never starts, recalls or recreates a job. */
async function syncGpuQuotaPolicies(h, root, branch) {
    const entries = (branch || h).gpuQuotaPolicyWrites ||= new Map();
    const probes = branch ? branch.workerProbes : h.lastWorkerProbes;
    const client = branch ? branch.client : h.client;
    const targets = branch ? branch.targets : h.workerActionTargets();
    const failures = {};
    if (branch && branch.root !== root)
        throw Error("分支 GPU 配额项目身份不匹配。");
    if (branch && !branch.gpu)
        throw Error("分支 GPU 状态尚未查询，未更新配额。");
    const assertBranchPermission = () => {
        if (!branch)
            return;
        branch.assertQuotaPermission?.();
        for (const planId of branch.allowedPlanIds || []) {
            try {
                branch.assertPlanPermission(planId);
                return;
            }
            catch { /* Try another active plan. */ }
        }
        throw Error("分支任务授权已失效，未更新 GPU 配额。");
    };
    await Promise.all(targets.map(async (worker) => {
        if (probes?.[worker.id]?.capabilities?.endpoints?.gpuQuotaScheduling !== 1)
            return;
        const configured = h.enabledWorkerConfigs(branch?.setup).find((row) => row.id === worker.id);
        const policy = (0, GpuQuotaScheduling_1.quotaSettings)(branch ? branch.scheduler : h.schedulerSettings(), configured, (branch ? branch.gpu : h.lastRealtimeState?.gpu)?.[worker.id] || []);
        if (policy.gpuCardOverrides && probes?.[worker.id]?.capabilities?.endpoints?.gpuCardQuotaScheduling !== 1)
            return;
        if (policy.gpuMaxConcurrentCards !== undefined && probes?.[worker.id]?.capabilities?.endpoints?.gpuCardLimitScheduling !== 1)
            return;
        const key = JSON.stringify([root, worker.id, worker.project_dir]);
        const signature = JSON.stringify(policy);
        const prior = entries.get(key);
        const sameConnection = prior && (branch ? prior.connectionSnapshot === branch.connectionSnapshot : prior.client === client);
        if (sameConnection && prior.signature === signature && (prior.promise || Date.now() < prior.retryAt)) {
            await prior.promise;
            if (prior.error)
                failures[worker.id] = prior.error;
            return;
        }
        const entry = { client, connectionSnapshot: branch?.connectionSnapshot, signature, done: false, retryAt: Date.now() + 30000, promise: undefined };
        entries.set(key, entry);
        const context = branch ? undefined : h.captureProjectContext?.();
        entry.promise = Promise.resolve(prior?.promise).catch(() => { }).then(async () => {
            if (branch) {
                await branch.assertScopeCurrent();
                await branch.verifySshBindings();
                branch.dispatchAssertCurrent();
                assertBranchPermission();
            }
            if (entries.get(key) !== entry || (!branch && h.client !== entry.client) || context && !h.projectContextIsCurrent(context))
                return false;
            entry.sent = true;
            const response = await entry.client.postWorkerAction(worker.id, "configure-gpu-quota", { opId: (0, node_crypto_1.randomUUID)(), workerId: worker.id, ...policy });
            if (response?.ok === false)
                throw new Error(String(response.error || "GPU quota update rejected"));
            return response?.ok === true ? true : undefined;
        })
            .then((sent) => { entry.done = sent; }, (error) => { entry.error = String(error.message || error); })
            .finally(() => { entry.promise = undefined; });
        await entry.promise;
        if (entry.error)
            failures[worker.id] = entry.error;
    }));
    while (entries.size > 128)
        entries.delete(entries.keys().next().value);
    if (branch)
        return failures;
}
/** Project the existing write records only for this project's current policy and client. */
function gpuQuotaPolicyStatus(h, root) {
    const entries = h.gpuQuotaPolicyWrites || new Map();
    return Object.fromEntries(h.workerActionTargets().map((worker) => {
        const configured = h.enabledWorkerConfigs().find((row) => row.id === worker.id);
        const policy = (0, GpuQuotaScheduling_1.quotaSettings)(h.schedulerSettings(), configured, h.lastRealtimeState?.gpu?.[worker.id] || []);
        const entry = entries.get(JSON.stringify([root, worker.id, worker.project_dir]));
        if (!entry || entry.client !== h.client || entry.signature !== JSON.stringify(policy))
            return [worker.id, { status: "not_sent" }];
        if (entry.promise)
            return [worker.id, { status: entry.sent ? "unconfirmed" : "not_sent" }];
        // A new project's scheduler is created on first dispatch. Keep the original
        // diagnostic and retry schedule until the controller actually acknowledges.
        if (entry.error && /TMUX_QUERY_FAILED: can't find session: [^\s:]+-sch-[0-9a-f]{16}$/.test(entry.error.trim()))
            return [worker.id, { status: "waiting_scheduler", error: entry.error }];
        if (entry.error)
            return [worker.id, { status: "failed", error: entry.error }];
        return [worker.id, { status: entry.done ? "received" : entry.sent ? "unconfirmed" : "not_sent" }];
    }));
}
