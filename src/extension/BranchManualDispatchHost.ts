import { randomUUID } from "node:crypto";
import { dispatchManualJobs, dispatchReadyManualJobs, ManualDispatchPorts } from "../features/ManualJobDispatch";
import { queryTask, stopPulledTask } from "../features/PulledTaskControl";
import { verifyLocalPlanSource, verifyWorkerPlanSource } from "./PlanCodeScopeHost";
import { PlanRunHost } from "./PlanRunHost";

/** One confirmed branch job, with a separate client and queue. */
export class BranchManualDispatchHost {
  constructor(private readonly h: any, private readonly branch: any, private readonly plan: any,
    private readonly job: any, private readonly permission: () => void) {}

  async dispatch(workerId: string, gpuId: string, gpuSelection: "automatic" | "specific") {
    const h = this.h, branch = this.branch, plan = this.plan, original = this.job;
    const selected = JSON.stringify([plan.projectId, plan.planFile, plan.revision, plan.codeFingerprint,
      original.index, original.command, original.workingDirectory, original.outputDir, original.outputs,
      original.collectionResultCsv, original.environment, original.requestedGpuId]);
    let active = true;
    const allowedJob = (currentPlan: any, job: any) => {
      if (currentPlan.id !== plan.id || job.index !== original.index) return false;
      this.permission();
      if (JSON.stringify([currentPlan.projectId, currentPlan.planFile, currentPlan.revision, currentPlan.codeFingerprint,
        job.index, job.command, job.workingDirectory, job.outputDir, job.outputs,
        job.collectionResultCsv, job.environment, job.requestedGpuId]) !== selected)
        throw new Error("分支任务声明已变化，请重新确认。");
      return true;
    };
    const assertCurrent = () => {
      if (!active || branch.signal?.aborted) throw new Error("分支任务操作已结束。");
      branch.assertCurrent(); this.permission();
    };
    const recheck = async () => { assertCurrent(); await branch.assertScopeCurrent(); await branch.verifySshBindings(); assertCurrent(); };
    const guarded = (currentPlan: any, job: any) => ({
      postWorkerAction: async (...args: any[]) => { await recheck(); if (!allowedJob(currentPlan, job)) throw new Error("任务范围已变化。"); return branch.client.postWorkerAction(...args); },
      getWorkerTasks: (...args: any[]) => { assertCurrent(); return branch.client.getWorkerTasks(...args); },
    });
    const observeOriginal = async (currentPlan: any, job: any) => {
      await recheck(); if (!allowedJob(currentPlan, job)) throw new Error("任务范围已变化。");
      const observed = await queryTask(guarded(currentPlan, job), currentPlan, job, 8000, { executionOnly: true }); await recheck();
      if (!["failed", "exited"].includes(observed.state.execution) && !(observed.task.observation.cancelled === true && !observed.task.observation.tmux))
        throw new Error("原任务终态未核实，未重新派发。");
    };
    branch.dispatchAssertCurrent = assertCurrent;
    branch.assertPlanPermission = (id: string) => { assertCurrent(); if (id !== plan.id) throw new Error("分支计划不属于本次授权。"); };
    branch.allowedJob = allowedJob;
    branch.submissionAssertCurrent = assertCurrent;
    branch.submissionRecheck = recheck;
    branch.cleanupRecheck = async () => { assertCurrent(); };
    const ports: ManualDispatchPorts = {
      load: () => h.loadBranchQueueForMutation(branch),
      save: async (value, options) => { await recheck(); return h.saveBranchQueue(branch, value, options); },
      commitReview: async (mutate, release = false) => {
        await recheck();
        await h.saveBranchQueue(branch, undefined, { controlMutation: true, mutateLatest: mutate });
        if (!release) await recheck();
      },
      assertCurrent, allowedJob, allowAutomaticFallback: false,
      online: id => branch.workerProbes?.[id]?.status === "ok",
      supports: id => branch.workerProbes?.[id]?.capabilities?.endpoints?.manualDispatch === 1,
      newCommandId: () => randomUUID().replace(/-/g, ""),
      ...(branch.retryExact ? { observeOriginal } : {}),
      prepare: async currentPlan => {
        await recheck();
        branch.workerProbes = await h.submissionWorkerProbes(branch.targets, branch);
        h.assertExecutionWorkersReady(branch.targets, branch.workerProbes, true);
        if (gpuSelection === "specific") {
          const gpu = await branch.client.getGpu({ userInitiated: true });
          await recheck();
          const rows = Array.isArray(gpu[workerId]) ? gpu[workerId] : [];
          if (!rows.some((row: any) => String(row.index ?? row.gpu_id ?? row.gpuId ?? row.id) === gpuId))
            throw new Error("确认的目标 GPU 不可见，未停止原任务或审核产物。");
        }
        await h.ensureCodeReadyForRun(undefined, [], () => {}, undefined, branch);
        await recheck();
        const boundBranch = currentPlan.gitProvenance?.localCommit && currentPlan.executionSource && original.command?.trim();
        if (!boundBranch && branch.workerProbes?.[workerId]?.capabilities?.endpoints?.planCodeScope === 1) {
          const source = await verifyWorkerPlanSource(h, workerId, currentPlan, branch.signal, branch);
          currentPlan.executionSource = source;
          await verifyLocalPlanSource(branch.root, source, h.projectFileObservationIndex?.(undefined, branch));
        } else if (!currentPlan.codeFingerprint || branch.lastCodeSyncState?.fingerprint !== currentPlan.codeFingerprint) {
          throw new Error("分支任务的同步代码版本与入队时不一致，未派发。");
        }
        await recheck();
        await Promise.all(branch.targets.map((target: any) => h.branchExecutionSnapshot(branch, target.id, branch.signal)));
        await recheck();
      },
      stop: async (currentPlan, job) => {
        await recheck(); if (!allowedJob(currentPlan, job)) throw new Error("任务范围已变化。");
        if (branch.retryExact) await observeOriginal(currentPlan, job);
        await stopPulledTask(guarded(currentPlan, job), currentPlan, job, randomUUID().replace(/-/g, ""));
        await recheck();
      },
      review: async (currentPlan, jobs) => {
        const body: any = { planFile: currentPlan.planFile, planRevision: currentPlan.revision, options: {},
          distributedSkipJobIndices: [], workerSubmissionSnapshots: [], runReplacement: {} };
        body.runConfirmationWaitLocal = async (work: () => Promise<string>) => {
          branch.releaseManualLease();
          try { return await work(); }
          finally { await branch.reacquireManualLease(); await recheck(); }
        };
        const validation = { execution_mode: currentPlan.executionMode, result_path_policy: currentPlan.resultPathPolicy,
          jobs: jobs.map(job => ({ index: job.index, case: job.case, seed: job.seed, command: job.command,
            working_dir: job.workingDirectory, output_dir: job.outputDir, outputs: job.outputs, result_csv: job.collectionResultCsv })) };
        await recheck();
        await h.assertPlanSubmissionWorkers(body, { validation }, assertCurrent, branch.signal, branch);
        try {
          await new PlanRunHost(h, branch.root).replace(currentPlan, body, validation, assertCurrent, branch);
          await recheck();
          return { accepted: body.assignedExperimentIndices || [], blocked: body.runReplacement?.blocked || [] };
        } catch (error: any) {
          if (error.apiData?.code === "REPLACEMENT_CANCELLED") return false;
          throw error;
        }
      },
      send: (currentPlan, job) => { assertCurrent(); if (!allowedJob(currentPlan, job)) throw new Error("任务范围已变化。");
        return h.sendDistributedJob(currentPlan, job, job.workerId, job.gpuId, job.commandId, undefined, branch); },
      releaseUnsent: (currentPlan, job, error) => h.releaseUnsentDistributedJob(branch.root, currentPlan, job, error, branch),
      reportUnknownSend: (commandId, message) => { assertCurrent(); h.recordActionError({ command: "distributedSubmissionTransport", commandId, message }); },
      tick: async batch => {
        await recheck();
        const scopedPermission: any = (p: any, j: any) => {
          if (!allowedJob(p, j)) throw new Error("任务范围已变化。");
          const placement = j.manualDispatch;
          if (gpuSelection === "automatic" ? j.automaticWorkerId !== workerId && j.workerId !== workerId
            : !(placement?.workerId === workerId && placement?.gpuId === gpuId)
              && !(j.workerId === workerId && String(j.gpuId) === gpuId))
            throw new Error("任务目标已变化，请重新确认。");
        };
        scopedPermission.assertInvocation = () => this.permission();
        h.activateManagedBranchJobs(branch.root, plan.id, [original.index], branch.sshBindings, scopedPermission);
        await dispatchReadyManualJobs(ports, batch);
      },
    };
    try {
      await recheck();
      return await dispatchManualJobs(ports, { workflowId: plan.id, indices: [original.index], workerId, gpuId,
        gpuSelection, expectedCommands: { [original.index]: original.commandId || "" },
        ...(original.nextCommandId ? { expectedNextCommands: { [original.index]: original.nextCommandId } } : {}), stopRunning: true });
    } finally { active = false; }
  }
}
