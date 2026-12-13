const { test } = require("node:test");
require('../_helpers/registerTsRequire');
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");
const queueSourcePath = path.join(__dirname, "../../src/features/DistributedPlanQueue.ts");
const compiledQueue = ts.transpileModule(fs.readFileSync(queueSourcePath, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const queueModule = new Module(queueSourcePath, module);
queueModule.filename = queueSourcePath;
queueModule.paths = Module._nodeModulePaths(path.dirname(queueSourcePath));
queueModule._compile(compiledQueue, queueSourcePath);
const queue = queueModule.exports;
const enqueue = (state, plan, id, ...rest) => queue.enqueuePlan(state, { ...plan, jobs: plan.jobs.map(job => ({ command: 'echo ok', workingDirectory: '.', outputs: [], ...job })) }, id, ...rest);

test('an exact successful exit stays observable across reload until the declared artifacts are verified', () => {
  const now = Date.now();
  const job = { index: 0, workerId: 'worker-a', commandId: 'command-a', lifecycleProtocol: 2, command: 'python train.py',
    resultPathPolicy: 'declared', outputDir: 'work/a', outputs: ['work/a/model.pt'], status: 'completed' };
  const plan = { id: 'run-a', projectId: 'project-a', resultPathPolicy: 'declared', jobs: [job] };
  const { trustedTerminalProofFor } = require('../../src/features/VerifiedCompletion.ts');
  job.trustedTerminalProof = trustedTerminalProofFor(plan, job, 'completed', now, true);
  const saved = JSON.parse(queue.serializeDistributedQueue({ schemaVersion: 1, plans: [plan], deferred: [] }));
  const restored = queue.restoreFormalJobQueue(saved);
  const unavailable = queue.mergeDurableWorkerSnapshots(restored, [], plan.projectId, now);
  for (const current of [saved, restored, unavailable]) {
    const observed = current.plans[0].jobs[0];
    assert.equal(observed.status, 'unknown');
    assert.equal(observed.executionState, 'exited');
    assert.equal(observed.exitCode, 0);
    assert.equal(observed.completionState, 'unverified');
    assert.deepEqual(observed.trustedTerminalProof, job.trustedTerminalProof);
  }
});

function clearedRunFixture() {
  const now = Date.now();
  const projectId = queue.canonicalProjectId("D:/project");
  const tasks = [0, 1].map(index => ({ projectId, workflowId: "run-clear", planFile: "plans/aoept.yaml",
    planRevision: "revision", codeFingerprint: "code", experimentIndex: index, case: "bus", seed: 42 + index,
    attempt: 0, workerId: "worker-a", commandId: `command-${index}`, runKey: `command-${index}`,
    command: 'echo ok', workingDirectory: '.', outputs: [], resultPathPolicy: 'declared', globalJobId: `run-clear:${index}`,
    outputDir: `work/aoept/${index}`, planJobCount: 2,
    enqueuedAt: new Date(now - 10000).toISOString(), status: index ? "cancelled" : "failed" }));
  const snapshot = (rows = tasks) => ({ workerId: "worker-a", capabilities: { taskLifecycle: 2 },
    fetchedAt: new Date(now).toISOString(), generatedAt: new Date(now).toISOString(), tasks: rows.map(task => ({ ...task, seed: undefined,
      observation: { lifecycleProtocol: 2, projectId: task.projectId, workerId: task.workerId, commandId: task.commandId,
        executionContract: 'declared-command-v1', observedManagedWindow: true, observedAt: new Date(now).toISOString(),
        evidence: { execution: { networkStartedAt: new Date(now).toISOString(), receivedAt: new Date(now).toISOString() } },
        tmux: { windowId: '@1', paneId: '%1', dead: !['running', 'queued'].includes(task.status),
          ...(!['running', 'queued'].includes(task.status) ? { exitCode: 1 } : {}), phase: 'running' } } })) });
  const input = queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(), [snapshot()], projectId, now);
  const clear = (value, indices = [0, 1]) => queue.removeConfirmedDistributedPlan(value, "plans/aoept.yaml", {
    projectId, jobKeys: new Set(value.plans.flatMap(plan => plan.jobs.filter(job => indices.includes(job.index))
      .map(job => queue.distributedJobControlKey(plan, job)))), deferredIds: new Set() });
  return { now, projectId, tasks, snapshot, input, clear };
}

test("confirmed clear survives repeated remote recovery and JSON restart without changing server audit", () => {
  const f = clearedRunFixture();
  f.input.plans[0].jobs[0].seed = 42; // The current Worker projection does not return seed.
  const before = JSON.stringify(f.tasks);
  let cleared = JSON.parse(JSON.stringify(f.clear(f.input)));
  for (let index = 0; index < 3; index++) {
    cleared = queue.mergeDurableWorkerSnapshots(cleared, [f.snapshot()], f.projectId, f.now);
    assert.equal(cleared.plans.length, 0, "terminal remote receipts must not recreate a cleared run");
    cleared = JSON.parse(JSON.stringify(cleared));
  }
  assert.equal(JSON.stringify(f.tasks), before);
  assert.deepEqual(f.clear(cleared), cleared, "repeated clear must retain the same durable markers");
  const staleCopy = { ...cleared, plans: f.input.plans };
  assert.equal(queue.mergeDurableWorkerSnapshots(staleCopy, [f.snapshot()], f.projectId, f.now).plans.length, 0,
    "a stale local projection must obey the same confirmed clear markers");
});

test("partial clear keeps unconfirmed jobs visible and accounts for confirmed indices", () => {
  const f = clearedRunFixture();
  f.tasks[1].status = "running";
  const partial = f.clear(queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(), [f.snapshot()], f.projectId, f.now), [0]);
  const restored = queue.mergeDurableWorkerSnapshots(JSON.parse(JSON.stringify(partial)), [f.snapshot()], f.projectId, f.now);
  assert.deepEqual(restored.plans[0].jobs.map(job => job.index), [1]);
  assert.equal(restored.plans[0].jobs[0].status, "running");
  assert.equal(restored.plans[0].recoveryMissingCount, 0);
  assert.equal(queue.distributedPlanRecoveryMissingCount(restored.plans[0], new Set([1])), 0);
});

test("clearing a current job keeps its prior provenance while old snapshots cannot recreate it", () => {
  const f = clearedRunFixture();
  const input = structuredClone(f.input);
  input.plans[0].jobs[0].history = [{ attempt: 1, status: 'cancelled', commandId: 'old', workerId: 'worker-a', outputDir: 'work/old' }];
  const cleared = f.clear(input);
  assert.ok(cleared.clearedJobs.some(item => item.commandId === 'old' && item.outputDir === 'work/old'));
  const legacy = { workerId: 'worker-a', capabilities: { durablePlanQueue: true, schemaVersion: 1 },
    generatedAt: new Date(f.now).toISOString(), fetchedAt: new Date(f.now).toISOString(), tasks: [{ ...f.tasks[0], attempt: 1, commandId: 'old' }] };
  const recovered = queue.mergeDurableWorkerSnapshots(JSON.parse(JSON.stringify(cleared)), [legacy], f.projectId, f.now);
  assert.equal(recovered.plans.length, 0);
  assert.deepEqual(recovered.clearedJobs, JSON.parse(JSON.stringify(cleared.clearedJobs)));
});

test("clear markers never suppress active receipts, new attempts, reruns or a different identity", () => {
  const f = clearedRunFixture();
  const cleared = f.clear(f.input);
  const changes = [{ status: "running" }, { status: "queued" },
    { commandId: "other", runKey: "other" }, { outputDir: "work/other" }, { workflowId: "run-new" },
    { planFile: "other/aoept.yaml" }, { planRevision: "new-revision" }, { codeFingerprint: "new-code" },
    { case: "pad" }, { experimentIndex: 2, planJobCount: 3 }, { workerId: "worker-b" }, { projectId: "other-project" }];
  for (const change of changes) {
    const task = { ...f.tasks[0], ...change };
    task.globalJobId = `${task.workflowId}:${task.experimentIndex}`;
    const snapshot = { ...f.snapshot([task]), workerId: task.workerId };
    const recovered = queue.mergeDurableWorkerSnapshots(JSON.parse(JSON.stringify(cleared)), [snapshot], task.projectId, f.now);
    assert.equal(recovered.plans.length, 1, JSON.stringify(change));
  }
});

function plan(name, fingerprint = "code-a") {
  return { planFile: `experiments/plans/comparison/${name}.yaml`, revision: `rev-${name}`, codeFingerprint: fingerprint,
    jobs: ["bus", "pad"].flatMap((caseName, c) => [42, 43, 44].map((seed, s) => ({ index: c * 3 + s, case: caseName, seed, command: 'echo ok', workingDirectory: '.', outputs: [], collectionResultCsv: `tmp/result/${name}/${caseName}_${seed}.csv`, outputDir: `work_dirs/${name}/${caseName}_${seed}` }))) };
}

test("enqueuePlan 不可变身份契约：同 id 下 planFile/revision/指纹/mode/job 声明任一不同＝冲突；全等＝纯 no-op", () => {
  // R3 候选按 plan.id 键控的底层依据：同 id 一律全字段核，任何版本/声明差异都不允许静默复用旧轮次。
  const base = enqueue(queue.emptyDistributedQueue(), { ...plan("a"), executionMode: "train_test" }, "run-a");
  const sameExcept = over => ({ ...plan("a"), executionMode: "train_test", ...over });
  assert.throws(() => enqueue(base, sameExcept({ revision: "rev-a2" }), "run-a"), /FORMAL_JOB_IDENTITY_CONFLICT/, "revision 不同");
  assert.throws(() => enqueue(base, sameExcept({ codeFingerprint: "code-x" }), "run-a"), /FORMAL_JOB_IDENTITY_CONFLICT/, "代码指纹不同");
  assert.throws(() => enqueue(base, sameExcept({ planFile: "experiments/plans/comparison/a-renamed.yaml" }), "run-a"), /FORMAL_JOB_IDENTITY_CONFLICT/, "planFile 不同");
  assert.throws(() => enqueue(base, sameExcept({ executionMode: "test" }), "run-a"), /FORMAL_JOB_IDENTITY_CONFLICT/, "executionMode 不同");
  const fewer = sameExcept({}); fewer.jobs = fewer.jobs.slice(0, 5);
  assert.throws(() => enqueue(base, fewer, "run-a"), /FORMAL_JOB_IDENTITY_CONFLICT/, "job 数量不同");
  const moved = JSON.parse(JSON.stringify(sameExcept({}))); moved.jobs[0].outputDir = "work_dirs/a/bus_999";
  assert.throws(() => enqueue(base, moved, "run-a"), /FORMAL_JOB_IDENTITY_CONFLICT/, "同数量但 job 声明（outputDir）不同");
  assert.equal(enqueue(base, sameExcept({}), "run-a"), base, "全字段相等重入＝纯 no-op（恢复/重放不改版本字段）");
});

test("one Worker takes a Plan when it has enough idle GPU slots", () => {
  const input = enqueue(queue.emptyDistributedQueue(), plan("a"), "run-a");
  const result = queue.allocateAvailable(input, [{ workerId: "nwpu2", idleGpuIds: ["0", "1", "2", "3", "4", "5"], declaredJobPaths: true, online: true }, { workerId: "nwpu3", idleGpuIds: ["0"], declaredJobPaths: true, online: true }]);
  assert.equal(result.dispatches.length, 6);
  assert.deepEqual(new Set(result.dispatches.map((row) => row.workerId)), new Set(["nwpu2"]));
});

test("Case first, then seed spill; next Plan uses remaining slots without waiting for completion", () => {
  let input = enqueue(queue.emptyDistributedQueue(), plan("a"), "run-a");
  input = enqueue(input, plan("b"), "run-b");
  const first = queue.allocateAvailable(input, [
    { workerId: "nwpu2", idleGpuIds: ["0", "1", "2"], declaredJobPaths: true, online: true },
    { workerId: "nwpu3", idleGpuIds: ["0", "1"], declaredJobPaths: true, online: true },
    { workerId: "nwpu5", idleGpuIds: ["0", "1"], declaredJobPaths: true, online: true },
  ]);
  assert.deepEqual(first.dispatches.slice(0, 3).map((row) => row.workerId), ["nwpu2", "nwpu2", "nwpu2"]);
  assert.equal(first.dispatches.filter((row) => row.planId === "run-a").length, 6);
  assert.equal(first.dispatches.filter((row) => row.planId === "run-b").length, 1);
});

test("different code revision waits; uncertain job cannot be reassigned", () => {
  let input = enqueue(queue.emptyDistributedQueue(), plan("a"), "run-a");
  input = enqueue(input, plan("b", "code-b"), "run-b");
  const first = queue.allocateAvailable(input, [{ workerId: "nwpu2", idleGpuIds: ["0", "1", "2", "3", "4", "5", "6"], declaredJobPaths: true, online: true }]);
  assert.equal(first.dispatches.length, 6);
  const record = first.dispatches[0];
  const uncertain = queue.setJobState(first.queue, record.planId, record.jobIndex, "unknown", record.commandId);
  assert.equal(queue.allocateAvailable(uncertain, [{ workerId: "nwpu3", idleGpuIds: ["0"], declaredJobPaths: true, online: true }]).dispatches.length, 0);
});

test("verified manual recovery uses a new command with the stable declared output and retains the prior receipt", () => {
  const input = enqueue(queue.emptyDistributedQueue(), { ...plan("a"), jobs: [{
    index: 0, case: "bus", seed: 42, collectionResultCsv: "work_dirs/a/bus/seed_42.csv", outputDir: "work_dirs/a/bus/seed_42",
  }] }, "run-a");
  const first = queue.allocateAvailable(input, [{ workerId: "nwpu2", idleGpuIds: ["0"], declaredJobPaths: true, online: true }]);
  const failed = queue.setJobState(first.queue, "run-a", 0, "failed", first.dispatches[0].commandId);
  const recovered = queue.retryVerifiedJob(failed, "run-a", 0, "run-retry-1234");
  const job = recovered.plans[0].jobs[0];
  assert.equal(job.attempt, 0);
  assert.equal(job.status, "pending");
  assert.equal(job.outputDir, "work_dirs/a/bus/seed_42");
  assert.equal(job.nextCommandId, "run-retry-1234");
  assert.equal(job.history[0].outputDir, "work_dirs/a/bus/seed_42");
});

test("a request blocked locally returns to the queue without losing its job", () => {
  const input = enqueue(queue.emptyDistributedQueue(), plan("a"), "run-a");
  const first = queue.allocateAvailable(input, [{ workerId: "nwpu2", idleGpuIds: ["0"], declaredJobPaths: true, online: true }]);
  const blocked = first.dispatches[0];
  const reset = queue.resetUnsentDispatch(first.queue, blocked.planId, blocked.jobIndex, blocked.commandId);
  const job = reset.plans[0].jobs[0];
  assert.equal(job.status, "pending");
  assert.equal(job.commandId, undefined);
  assert.equal(queue.allocateAvailable(reset, [{ workerId: "nwpu3", idleGpuIds: ["1"], declaredJobPaths: true, online: true }]).dispatches.length, 1);
});

test("an explicit idle GPU admission rejection releases only the matching reservation", () => {
  const input = enqueue(queue.emptyDistributedQueue(), { ...plan("busy"), jobs: [
    { index: 0, case: "bus", seed: 42, collectionResultCsv: "work_dirs/busy/bus.csv", outputDir: "work_dirs/busy/bus" },
  ] }, "run-busy");
  const allocation = queue.allocateAvailable(input, [{ workerId: "nwpu5", idleGpuIds: ["2"], declaredJobPaths: true, online: true }]);
  const dispatch = allocation.dispatches[0];
  const planRow = allocation.queue.plans[0];
  const job = planRow.jobs[0];
  const rejected = { durableAccepted: false, admissionRejected: true, status: "pending", reason: "gpu_busy",
    commandId: dispatch.commandId, workerId: dispatch.workerId, gpuId: dispatch.gpuId, workflowId: planRow.id,
    planFile: planRow.planFile, planRevision: planRow.revision, case: job.case, seed: job.seed,
    attempt: job.attempt, outputDir: job.outputDir, resultPathPolicy: job.resultPathPolicy, globalJobId: job.globalJobId, collectionResultCsv: job.collectionResultCsv, planJobCount: planRow.planJobCount };
  const reset = queue.resetBusyRejectedDispatch(allocation.queue, dispatch, rejected);
  assert.equal(reset.plans[0].jobs[0].status, "pending");
  assert.equal(reset.plans[0].jobs[0].workerId, undefined);
  assert.equal(reset.plans[0].jobs[0].commandId, undefined);
  assert.deepEqual(queue.resetBusyRejectedDispatch(allocation.queue, dispatch, { ...rejected, durableAccepted: true }), allocation.queue);
  assert.deepEqual(queue.resetBusyRejectedDispatch(allocation.queue, dispatch, { ...rejected, gpuId: "0" }), allocation.queue);
});

test("queued reassignment requires an exact atomic release proof and changes command without changing declared paths", () => {
  const input = enqueue(queue.emptyDistributedQueue(), { ...plan("release"), projectId: "project-release", jobs: [
    { index: 0, case: "bus", seed: 42, collectionResultCsv: "work_dirs/release/bus.csv", outputDir: "work_dirs/release/bus" },
  ] }, "run-release");
  const allocation = queue.allocateAvailable(input, [{ workerId: "nwpu5", idleGpuIds: ["2"], declaredJobPaths: true, online: true }]);
  const dispatch = allocation.dispatches[0];
  let accepted = queue.setJobState(allocation.queue, "run-release", 0, "queued", dispatch.commandId);
  accepted.plans[0].jobs[0].reassignmentPending = true;
  const planRow = accepted.plans[0];
  const job = planRow.jobs[0];
  job.runKey = job.commandId;
  const release = { durableReleased: true, durableAccepted: true, neverStarted: true, neverStartedEvidence: "durable_queued_row",
    status: "cancelled", stopReason: "requeue",
    commandId: job.commandId, targetCommandId: job.commandId, workerId: job.workerId, gpuId: job.gpuId,
    workflowId: planRow.id, projectId: planRow.projectId, planRevision: planRow.revision, codeFingerprint: planRow.codeFingerprint,
    planJobCount: planRow.planJobCount, planFile: planRow.planFile, experimentIndex: job.index, case: job.case,
    seed: job.seed, attempt: job.attempt, resultPathPolicy: job.resultPathPolicy, globalJobId: job.globalJobId, collectionResultCsv: job.collectionResultCsv, outputDir: job.outputDir, runKey: job.runKey, finishedAt: "2026-09-29T12:00:00.000Z" };
  const migrated = queue.releaseQueuedForReassignment(accepted, planRow.id, job.index, release, "run-next");
  const next = migrated.plans[0].jobs[0];
  assert.equal(next.status, "pending");
  assert.equal(next.attempt, 0);
  assert.equal(next.nextCommandId, "run-next");
  assert.equal(next.workerId, undefined);
  assert.equal(next.commandId, undefined);
  assert.equal(next.outputDir, "work_dirs/release/bus");
  assert.equal(next.history[0].status, "cancelled");
  assert.equal(next.history[0].stopReason, "requeue");
  assert.equal(next.history[0].finishedAt, release.finishedAt);
  assert.equal(next.history[0].commandId, job.commandId);
  for (const invalid of [{ ...release, durableReleased: false }, { ...release, stopReason: "scheduler_aborted" }, { ...release, globalJobId: "another-workflow:0" }]) {
    assert.throws(() => queue.releaseQueuedForReassignment(accepted, planRow.id, job.index, invalid, "run-next"));
  }
  assert.throws(() => queue.releaseQueuedForReassignment(accepted, planRow.id, job.index, { ...release, planJobCount: 99 }, "run-next"));
  assert.throws(() => queue.releaseQueuedForReassignment(allocation.queue, planRow.id, job.index, release, "run-next"));
  const generic=structuredClone(accepted), genericJob=generic.plans[0].jobs[0];
  delete genericJob.seed;delete genericJob.collectionResultCsv;
  const genericProof={...release};delete genericProof.seed;delete genericProof.collectionResultCsv;
  const genericNext=queue.releaseQueuedForReassignment(generic,planRow.id,genericJob.index,genericProof,'run-next');
  assert.equal(genericNext.plans[0].jobs[0].nextCommandId,'run-next');
  assert.equal(genericNext.plans[0].jobs[0].outputDir,genericJob.outputDir);
  assert.equal(genericNext.plans[0].jobs[0].history[0].commandId,genericJob.commandId);
  for(const invalid of [{...genericProof,globalJobId:'wrong'}, {...genericProof,outputDir:'work/other'},
    {...genericProof,neverStarted:false}, {...genericProof,neverStartedEvidence:undefined}, {...genericProof,legacyReleased:true},
    {...genericProof,outputs:['unexpected']}, {...genericProof,command:null}, {...genericProof,workingDirectory:'other'}, {...genericProof,workingDirectory:null}])
    assert.throws(()=>queue.releaseQueuedForReassignment(generic,planRow.id,genericJob.index,invalid,'run-next'));
  assert.equal(queue.releaseQueuedForReassignment(generic,planRow.id,genericJob.index,{...genericProof,workingDirectory:genericJob.workingDirectory},'run-next').plans[0].jobs[0].nextCommandId,'run-next');
});

test("idle GPU evidence fails closed for missing process, memory, utilization, or server rows", () => {
  const valid = { index: "0", utilizationPercent: 1, memoryUsedMb: 50, processCount: 0 };
  const complete = queue.freshIdleGpuEvidence({ nwpu3: [valid], nwpu5: [valid] }, ["nwpu3", "nwpu5"], 5, 200);
  assert.equal(complete.complete, true);
  assert.deepEqual(complete.idleGpuIdsByWorker.get("nwpu3"), ["0"]);
  assert.equal(queue.freshIdleGpuEvidence({ nwpu3: [valid] }, ["nwpu3", "nwpu5"], 5, 200).complete, false);
  assert.equal(queue.freshIdleGpuEvidence({ nwpu3: [{ ...valid, processCount: 1 }] }, ["nwpu3"], 5, 200)
    .idleGpuIdsByWorker.get("nwpu3").length, 0);
  assert.equal(queue.freshIdleGpuEvidence({ nwpu3: [{ ...valid, processes: [{ pid: 99 }] }] }, ["nwpu3"], 5, 200)
    .idleGpuIdsByWorker.get("nwpu3").length, 0);
  assert.equal(queue.freshIdleGpuEvidence({ nwpu3: [{ index: "0", utilizationPercent: 1, memoryUsedMb: 50 }] }, ["nwpu3"], 5, 200).complete, false);
  assert.equal(queue.freshIdleGpuEvidence({ nwpu3: [{ ...valid, utilizationPercent: "" }] }, ["nwpu3"], 5, 200).complete, false);
  assert.equal(queue.freshIdleGpuEvidence({ nwpu3: [{ ...valid, processCount: -1 }] }, ["nwpu3"], 5, 200).complete, false);
});

test("crash before send retries the same pinned command only after fresh owner evidence", () => {
  const input = enqueue(queue.emptyDistributedQueue(), { ...plan("crash"), jobs: [
    { index: 0, case: "bus", seed: 42, collectionResultCsv: "tmp/result/crash.csv", outputDir: "work_dirs/crash/bus" },
  ] }, "run-crash");
  const allocated = queue.allocateAvailable(input, [{ workerId: "nwpu3", idleGpuIds: ["0"], declaredJobPaths: true, online: true }]);
  const dispatch = allocated.dispatches[0];
  const now = Date.now();
  const snapshot = { workerId: dispatch.workerId, capabilities: { durablePlanQueue: true, idleGpuAdmission: true, schemaVersion: 1 },
    generatedAt: new Date(now).toISOString(), fetchedAt: new Date(now).toISOString(), tasks: [] };
  assert.deepEqual(queue.retryPinnedDispatch(allocated.queue, dispatch.planId, dispatch.jobIndex, snapshot, [dispatch.gpuId], now), dispatch);
  assert.equal(queue.retryPinnedDispatch(allocated.queue, dispatch.planId, dispatch.jobIndex, snapshot, [], now), undefined);
  const job = allocated.queue.plans[0].jobs[0];
  const acceptedTask = { ...job, workflowId: allocated.queue.plans[0].id, planFile: allocated.queue.plans[0].planFile,
    planRevision: allocated.queue.plans[0].revision, codeFingerprint: allocated.queue.plans[0].codeFingerprint,
    projectId: allocated.queue.plans[0].projectId, planJobCount: allocated.queue.plans[0].planJobCount,
    experimentIndex: job.index, workerId: job.workerId, runKey: job.runKey, status: "queued" };
  assert.equal(queue.retryPinnedDispatch(allocated.queue, dispatch.planId, dispatch.jobIndex,
    { ...snapshot, tasks: [acceptedTask] }, [dispatch.gpuId], now), undefined);
  assert.equal(queue.retryPinnedDispatch(allocated.queue, dispatch.planId, dispatch.jobIndex,
    { ...snapshot, fetchedAt: new Date(now - 181_000).toISOString() }, [dispatch.gpuId], now), undefined);
});

test("fresh idle GPU slots skip a saturated earlier Worker and never reserve busy cards", () => {
  const input = enqueue(queue.emptyDistributedQueue(), { ...plan("late-bind"), jobs: [
    { index: 0, case: "bus", seed: 42, collectionResultCsv: "work_dirs/late-bind/bus/seed42.csv", outputDir: "work_dirs/late-bind/bus/seed42" },
    { index: 1, case: "bus", seed: 43, collectionResultCsv: "work_dirs/late-bind/bus/seed43.csv", outputDir: "work_dirs/late-bind/bus/seed43" },
  ] }, "run-late-bind");
  const result = queue.allocateAvailable(input, [
    { workerId: "nwpu5", idleGpuIds: [], declaredJobPaths: true, online: true, capacity: 8, codeFingerprint: "code-a" },
    { workerId: "nwpu3", idleGpuIds: ["0", "2"], declaredJobPaths: true, online: true, capacity: 1, codeFingerprint: "code-a" },
  ]);
  assert.deepEqual(result.dispatches.map(({ workerId, gpuId }) => [workerId, gpuId]), [["nwpu3", "0"]]);
  assert.equal(result.queue.plans[0].jobs[1].status, "pending");
  assert.equal(result.queue.plans[0].jobs[1].workerId, undefined);
});

test("local preflight previews the same slots without modifying the persisted queue", () => {
  const input = enqueue(queue.emptyDistributedQueue(), plan("a"), "run-a");
  const workers = [{ workerId: "nwpu2", idleGpuIds: ["0", "1", "2", "3", "4", "5", "6"], declaredJobPaths: true, online: true }];
  const preview = queue.previewAvailable(input, plan("b"), workers);
  const submitted = enqueue(input, plan("b"), "run-b");
  const actual = queue.allocateAvailable(submitted, workers).dispatches.filter((row) => row.planId === "run-b");
  assert.equal(preview.dispatchableCount, actual.length);
  assert.deepEqual(preview.assignments, actual.map(({ jobIndex, workerId, gpuId }) => ({ jobIndex, workerId, gpuId })));
  assert.equal(input.plans.length, 1);
});

test("an older pending fingerprint does not starve a newer Plan once Workers only have the newer code", () => {
  const older = { ...plan("ebmc", "a84a822d"), jobs: [{ index: 0, case: "bus", seed: 1, outputDir: "work_dirs/ebmc/bus_1" }] };
  const newer = { ...plan("edrl", "ec594411"), jobs: [{ index: 0, case: "pad", seed: 2, outputDir: "work_dirs/edrl/pad_2" }] };
  const input = enqueue(enqueue(queue.emptyDistributedQueue(), older, "old-pending"), newer, "new-pending");
  const workers = [
    { workerId: "nwpu3", idleGpuIds: ["0", "1", "2", "3"], declaredJobPaths: true, online: true, codeFingerprint: "ec594411" },
    { workerId: "nwpu5", idleGpuIds: ["0", "1"], declaredJobPaths: true, online: true, codeFingerprint: "ec594411" },
  ];
  const result = queue.allocateAvailable(input, workers);
  assert.deepEqual(result.dispatches.map((row) => row.planId), ["new-pending"]);
  const oldJob = result.queue.plans.find((row) => row.id === "old-pending").jobs[0];
  const newJob = result.queue.plans.find((row) => row.id === "new-pending").jobs[0];
  assert.equal(oldJob.status, "pending");
  assert.equal(oldJob.commandId, undefined);
  assert.match(oldJob.blockReason, /代码指纹不匹配/);
  assert.match(oldJob.blockReason, /重新提交/);
  assert.equal(newJob.status, "dispatching");
  assert.equal(newJob.workerId, "nwpu3");
  assert.equal(queue.fingerprintStillMounted(input, "a84a822d", ["ec594411"]), false);
  assert.equal(queue.fingerprintStillMounted(input, "a84a822d", ["a84a822d"]), true);
});

test("a fingerprint with no idle GPU does not lock out another fingerprint that has free slots", () => {
  const busy = { ...plan("old", "code-old"), jobs: [{ index: 0, case: "bus", seed: 1, outputDir: "work_dirs/old/bus_1" }] };
  const ready = { ...plan("new", "code-new"), jobs: [{ index: 0, case: "pad", seed: 2, outputDir: "work_dirs/new/pad_2" }] };
  const input = enqueue(enqueue(queue.emptyDistributedQueue(), busy, "busy-version"), ready, "ready-version");
  const result = queue.allocateAvailable(input, [
    { workerId: "nwpu3", idleGpuIds: [], declaredJobPaths: true, online: true, codeFingerprint: "code-old" },
    { workerId: "nwpu5", idleGpuIds: ["0", "1"], declaredJobPaths: true, online: true, codeFingerprint: "code-new" },
  ]);
  assert.deepEqual(result.dispatches.map((row) => row.planId), ["ready-version"]);
  assert.equal(result.queue.plans.find((row) => row.id === "busy-version").jobs[0].status, "pending");
  assert.equal(result.queue.plans.find((row) => row.id === "busy-version").jobs[0].blockReason, undefined);
});

test("different verified Workers dispatch different versions while an older Plan is still running", () => {
  const active = { ...plan("live", "code-live"), jobs: [{ index: 0, case: "bus", seed: 1, outputDir: "work_dirs/live/bus_1" }] };
  const next = { ...plan("next", "code-next"), jobs: [{ index: 0, case: "pad", seed: 2, outputDir: "work_dirs/next/pad_2" }] };
  let input = enqueue(enqueue(queue.emptyDistributedQueue(), active, "live-plan"), next, "next-plan");
  input = queue.allocateAvailable(input, [{ workerId: "worker-old", idleGpuIds: ["0"], declaredJobPaths: true, online: true, codeFingerprint: "code-live" }]).queue;
  input.plans[0].jobs[0].status = "running";
  const held = queue.allocateAvailable(input, [
    { workerId: "worker-old", idleGpuIds: ["1"], declaredJobPaths: true, online: true, codeFingerprint: "code-live" },
    { workerId: "worker-new", idleGpuIds: ["0"], declaredJobPaths: true, online: true, codeFingerprint: "code-next" },
  ]);
  const waiting = held.queue.plans.find((row) => row.id === "next-plan").jobs[0];
  assert.equal(held.dispatches.length, 1);
  assert.equal(waiting.status, "dispatching");
  assert.equal(waiting.workerId, "worker-new");
  assert.equal(waiting.blockReason, undefined);
  assert.equal(held.queue.plans[0].jobs[0].status, "running");
  assert.equal(input.plans[1].jobs[0].status, "pending");
});

test("a Worker stays protected by current window/query evidence and releases after a fresh exit observation", () => {
  const old = plan("old", "old-code"), fresh = plan("fresh", "new-code");
  for (const status of ["dispatching", "queued", "running", "unknown"]) {
    const input = enqueue(enqueue(queue.emptyDistributedQueue(), old, "old"), fresh, "new");
    Object.assign(input.plans[0].jobs[0], { status, workerId: "worker-a", gpuId: "0", commandId: "old-command" });
    Object.assign(input.plans[0].jobs[0], { executionState: status === 'dispatching' ? undefined : status, statusQueryError: status === 'unknown' ? 'offline' : undefined });
    const worker = { workerId: "worker-a", declaredJobPaths: true, online: true, codeFingerprint: "new-code", idleGpuIds: ["1", "2", "3", "4", "5", "6"] };
    assert.equal(queue.workerCodeVersionAvailable(input, "worker-a", "new-code"), false);
    assert.equal(queue.allocateAvailable(input, [worker]).dispatches.length, 0);
    input.plans[0].jobs[0].status = "completed";
    input.plans[0].jobs[0].executionState = "exited";delete input.plans[0].jobs[0].statusQueryError;
    const next = queue.allocateAvailable(input, [worker]);
    assert.equal(next.dispatches.length, fresh.jobs.length);
    assert.ok(next.dispatches.every(row => row.planId === "new"));
  }
});

test("stop clear preserves old deferred records and unconfirmed sibling jobs", () => {
  let input = enqueue(queue.emptyDistributedQueue(), plan("ebmc"), "run-ebmc");
  input = enqueue(input, plan("keep"), "run-keep");
  input = { ...input, deferred: [{ id: "defer-ebmc", planFile: input.plans[0].planFile, revision: "rev-ebmc", codeFingerprint: "code-a", body: {}, enqueuedAt: "t", status: "blocked" }, { id: "defer-keep", planFile: input.plans[1].planFile, revision: "rev-keep", codeFingerprint: "code-a", body: {}, enqueuedAt: "t", status: "pending" }] };
  const original = structuredClone(input), otherPlan = structuredClone(input.plans[1]);
  const targets = queue.distributedStopTargets(input, "experiments/plans/comparison/ebmc.yaml");
  assert.equal(targets.filter((row) => row.kind === "job").length, 6);
  assert.equal(targets.filter((row) => row.kind === "deferred").length, 0);
  assert.equal(targets.some((row) => row.tmuxSession || row.tmuxTarget), false);
  const confirmed = new Set(input.plans[0].jobs.filter(job => job.index !== 0).map(job => queue.distributedJobControlKey(input.plans[0], job)));
  const next = queue.removeConfirmedDistributedPlan(input, "experiments/plans/comparison/ebmc.yaml", { jobKeys: confirmed, deferredIds: new Set() });
  assert.deepEqual(next.plans.find((row) => row.id === "run-ebmc").jobs.map((job) => job.index), [0]);
  assert.deepEqual(next.plans.find((row) => row.id === "run-keep"), otherPlan);
  assert.deepEqual(next.deferred, original.deferred);
  assert.deepEqual(input, original);
});

test("stop identity binds the current project, Worker and command", () => {
  const projectId=queue.canonicalProjectId('D:/project');
  const input = enqueue(queue.emptyDistributedQueue(), { ...plan("a"), projectId, jobs: [{ index: 0, case: "bus", seed: 42, collectionResultCsv: "work_dirs/a/bus.csv", outputDir: "work_dirs/a/bus" }] }, "run-a");
  const allocated = queue.allocateAvailable(input, [{ workerId: "worker-a", idleGpuIds: ["0"], declaredJobPaths: true, online: true }]);
  const current = allocated.queue.plans[0];
  const job = current.jobs[0];
  const identity = { projectId, resultPathPolicy: job.resultPathPolicy, globalJobId: job.globalJobId, collectionResultCsv: job.collectionResultCsv, planJobCount: current.planJobCount, commandId: job.commandId, workflowId: current.id, planRevision: current.revision, planFile: current.planFile, case: job.case, seed: job.seed, attempt: job.attempt, outputDir: job.outputDir, workerId: job.workerId, gpuId: job.gpuId };
  assert.equal(queue.stopIdentityMatchesJob(current, job, identity), true);
  assert.equal(queue.stopIdentityMatchesJob(current, job, { ...identity, commandId: "" }), false);
  assert.equal(queue.stopIdentityMatchesJob(current, job, { ...identity, workflowId: "other-plan" }), true);
  assert.equal(queue.stopIdentityMatchesJob(current, job, { ...identity, workingDirectory: "other" }), true);
  assert.equal(queue.stopIdentityMatchesJob(current, job, { ...identity, projectId: "other-project" }), false);
  assert.equal(queue.stopIdentityMatchesJob(current, job, { ...identity, workerId: "other-worker" }), false);
  assert.equal(queue.stopIdentityMatchesJob(current, job, { ...identity, projectId: "" }), false);
  assert.equal(queue.stopIdentityMatchesJob(current, job, { workerId: job.workerId }), false);
});

test("reconnection accepts only the exact persisted Plan, job, attempt and Worker", () => {
  const input = enqueue(queue.emptyDistributedQueue(), { ...plan("a"), jobs: [{
    index: 0, case: "bus", seed: 42, collectionResultCsv: "work_dirs/a/bus.csv", outputDir: "work_dirs/a/bus",
  }] }, "run-a");
  const allocated = queue.allocateAvailable(input, [{ workerId: "worker-a", idleGpuIds: ["0"], declaredJobPaths: true, online: true }]);
  const current = allocated.queue.plans[0];
  const job = current.jobs[0];
  const remote = { resultPathPolicy: job.resultPathPolicy, globalJobId: job.globalJobId, collectionResultCsv: job.collectionResultCsv, planJobCount: current.planJobCount, planFile: current.planFile, commandId: job.commandId, workflowId: current.id, planRevision: current.revision,
    case: job.case, seed: job.seed, attempt: job.attempt, outputDir: job.outputDir,
    workerId: job.workerId, gpuId: job.gpuId, status: "running" };
  assert.equal(queue.remoteTaskMatchesJob(current, job, remote), true);
  for (const [field, value] of [["globalJobId", "other:0"], ["collectionResultCsv", "tmp/result/other.csv"], ["case", "pad"], ["workerId", "worker-b"],
    ["planRevision", "old"], ["outputDir", "other"], ["command", "wrong"], ["command", null], ["workingDirectory", "other"], ["workingDirectory", null], ["outputs", ["wrong"]], ["outputs", null], ["collectionResultCsv", null]]) {
    assert.equal(queue.remoteTaskMatchesJob(current, job, { ...remote, [field]: value }), false, field);
  }
  const generic={...job,seed:undefined,collectionResultCsv:undefined};
  const genericRemote={...remote,seed:undefined,collectionResultCsv:undefined,command:job.command,outputs:job.outputs};
  assert.equal(queue.remoteTaskMatchesJob(current,generic,genericRemote),true);
  assert.equal(queue.remoteTaskMatchesJob(current,generic,{...genericRemote,workingDirectory:job.workingDirectory}),true);
});

test("cold recovery uses fresh full-identity server rows and preserves the expected job count", () => {
  const now = Date.now();
  const projectId = queue.canonicalProjectId("C:/research/project");
  const snapshot = { workerId: "worker-a", capabilities: { durablePlanQueue: true, schemaVersion: 1 },
    generatedAt: new Date(now).toISOString(), fetchedAt: new Date(now).toISOString(), tasks: [
      { projectId, workflowId: "workflow-a", planFile: "experiments/plans/a.yaml", planRevision: "rev-a",
        codeFingerprint: "code-a", planJobCount: 3, enqueuedAt: new Date(now).toISOString(), experimentIndex: 0,
        case: "case-a", seed: 7, attempt: 1, outputDir: "runs/a/0", runKey: "command-a",
        commandId: "command-a", workerId: "worker-a", status: "queued" },
    ] };
  assert.deepEqual(queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(), [snapshot], projectId, now).plans, []);
  const native = structuredClone(snapshot);
  native.capabilities = { taskLifecycle: 2 };
  Object.assign(native.tasks[0], { command: 'echo ok', workingDirectory: '.', outputs: [], attempt: 0,
    resultPathPolicy: 'declared', globalJobId: 'workflow-a:0', observation: { lifecycleProtocol: 2,
      commandId: 'command-a', projectId, workerId: 'worker-a', observedAt: new Date(now).toISOString(),
      executionContract: 'declared-command-v1', observedManagedWindow: true,
      tmux: { windowId: '@1', paneId: '%1', dead: false, phase: 'running' } } });
  const recovered = queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(), [native], projectId, now);
  assert.equal(recovered.plans.length, 1);
  assert.equal(recovered.plans[0].planJobCount, 3);
  assert.equal(recovered.plans[0].remoteAcceptedJobCount, 1);
  assert.equal(recovered.plans[0].recoveryMissingCount, 2);
  assert.equal(recovered.plans[0].jobs.length, 1);
  assert.equal(recovered.plans[0].jobs[0].gpuId, undefined);
  assert.equal(queue.remoteTaskMatchesJob(recovered.plans[0], recovered.plans[0].jobs[0], native.tasks[0]), true);
  const sparse = structuredClone(native);
  Object.assign(sparse.tasks[0], { experimentIndex: 7, globalJobId: 'workflow-a:7' });
  const sparseRecovery = queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(), [sparse], projectId, now);
  assert.equal(sparseRecovery.plans[0].jobs[0].index, 7, 'selected jobs retain their original PLAN indices');
  assert.equal(sparseRecovery.plans[0].recoveryMissingCount, 2);
  const staleEvidence = structuredClone(native);
  staleEvidence.tasks[0].observation.evidence = { execution: { networkStartedAt: new Date(now - 181000).toISOString(), receivedAt: new Date(now).toISOString() } };
  assert.deepEqual(queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(), [staleEvidence], projectId, now).plans, [],
    'a fresh aggregate cannot revive an expired execution observation');
});

test("old log records stay intact and a current task retains its own log path", () => {
  const now = Date.now();
  const projectId = queue.canonicalProjectId("C:/research/project");
  const plan = { id: "run-a", projectId, planFile: "experiments/plans/a.yaml", revision: "rev-a", codeFingerprint: "code-a",
    enqueuedAt: new Date(now).toISOString(), planJobCount: 1, jobs: [{ index: 0, case: "case-a", seed: 7, attempt: 1,
      outputDir: "runs/a/attempts/run-a/job-0", status: "completed", workerId: "worker-a", commandId: "command-a",
      logPath: "tmp/tmux_logs/gpu-0.log" }] };
  const task = { projectId, workflowId: plan.id, planFile: plan.planFile, planRevision: plan.revision, codeFingerprint: plan.codeFingerprint,
    planJobCount: 1, enqueuedAt: plan.enqueuedAt, experimentIndex: 0, case: "case-a", seed: 7, attempt: 1,
    outputDir: plan.jobs[0].outputDir, runKey: "command-a", commandId: "command-a", workerId: "worker-a", status: "completed",
    logPath: "tmp/tmux_logs/gpu-0.log" };
  const snapshot = { workerId: "worker-a", capabilities: { durablePlanQueue: true, schemaVersion: 1 },
    generatedAt: new Date(now).toISOString(), fetchedAt: new Date(now).toISOString(), tasks: [task] };
  const result = queue.mergeDurableWorkerSnapshots({ schemaVersion: 1, plans: [plan], deferred: [] }, [snapshot], projectId, now);
  assert.deepEqual(result.plans[0], plan);
  const current = clearedRunFixture();
  const input = structuredClone(current.input);
  input.plans[0].jobs[0].logPath = 'work/aoept/0/stdout.log';
  const row = { ...current.tasks[0], logPath: 'tmp/tmux_logs/gpu-0.log' };
  const projected = queue.mergeDurableWorkerSnapshots(input, [current.snapshot([row])], current.projectId, current.now);
  assert.equal(projected.plans[0].jobs[0].logPath, 'work/aoept/0/stdout.log');
  assert.equal(projected.plans[0].jobs[0].commandId, 'command-0');
  assert.equal(input.plans[0].jobs[0].logPath, 'work/aoept/0/stdout.log');
  const actual = queue.mergeDurableWorkerSnapshots(current.input, [current.snapshot([{ ...row, logPath: 'work/aoept/0/custom.log' }])], current.projectId, current.now);
  assert.equal(actual.plans[0].jobs[0].logPath, 'work/aoept/0/custom.log');
});

test("a partial fresh snapshot does not discard six persisted terminal receipts or revive a completed Plan", () => {
  const now = Date.now(), projectId = queue.canonicalProjectId("C:/research/project");
  const { completionIdentity, trustedTerminalProofFor } = require('../../src/features/VerifiedCompletion.ts');
  for (const status of ["completed", "failed", "cancelled"]) {
    const jobs = Array.from({ length: 6 }, (_, index) => ({ index, case: "case-a", seed: 42 + index, attempt: 1,
      outputDir: `runs/a/attempts/run-a/job-${index}`, commandId: `command-${index}`, workerId: index < 3 ? "worker-a" : "worker-b",
      status, trustedTerminalStatus: status }));
    const plan = { id: "run-a", projectId, planFile: "experiments/plans/a.yaml", revision: "rev-a", codeFingerprint: "code-a",
      enqueuedAt: new Date(now).toISOString(), planJobCount: 6, recoveryMissingCount: 3, jobs };
    const tasks = jobs.slice(0, 3).map(job => ({ ...job, projectId, workflowId: plan.id, planFile: plan.planFile,
      planRevision: plan.revision, codeFingerprint: plan.codeFingerprint, planJobCount: 6, enqueuedAt: plan.enqueuedAt,
      experimentIndex: job.index, runKey: job.commandId }));
    const input = { schemaVersion: 1, plans: [plan], deferred: [] };
    const before = JSON.stringify(input);
    const old = queue.mergeDurableWorkerSnapshots(input, [{ workerId: "worker-a",
      capabilities: { durablePlanQueue: true, schemaVersion: 1 }, generatedAt: new Date(now).toISOString(),
      fetchedAt: new Date(now).toISOString(), tasks }], projectId, now);
    assert.equal(JSON.stringify(old), before, 'old task records remain unchanged');
    const nativePlan = { ...plan, resultPathPolicy: 'declared', jobs: jobs.map(job => ({ ...job, attempt: 0,
      outputDir: `runs/a/${job.index}`, lifecycleProtocol: 2, command: 'echo ok', workingDirectory: '.', outputs: [],
      resultPathPolicy: 'declared', globalJobId: `${plan.id}:${job.index}`, runKey: job.commandId })) };
    for (const job of nativePlan.jobs) {
      delete job.trustedTerminalStatus;
      job.trustedTerminalProof = trustedTerminalProofFor(nativePlan, job, status, now - 1000, status !== 'cancelled');
      if (status === 'completed') job.verifiedCompletion = { schemaVersion: 1, identity: completionIdentity(nativePlan, job), verifiedAt: new Date(now - 1000).toISOString(), exitCode: 0 };
    }
    const currentTasks = nativePlan.jobs.slice(0, 3).map(job => ({ ...job, projectId, workflowId: nativePlan.id,
      planFile: nativePlan.planFile, planRevision: nativePlan.revision, codeFingerprint: nativePlan.codeFingerprint,
      planJobCount: 6, experimentIndex: job.index, observation: { lifecycleProtocol: 2, commandId: job.commandId,
        projectId, workerId: job.workerId, observedAt: new Date(now).toISOString(), executionContract: 'declared-command-v1',
        observedManagedWindow: true, tmux: { windowId: '@1', paneId: '%1', dead: true, exitCode: status === 'completed' ? 0 : 1 },
        ...(status === 'cancelled' ? { cancelled: true } : {}) } }));
    const current = { schemaVersion: 1, plans: [nativePlan], deferred: [] }, currentBefore = JSON.stringify(current);
    const result = queue.mergeDurableWorkerSnapshots(current, [{ workerId: 'worker-a', capabilities: { taskLifecycle: 2 },
      generatedAt: new Date(now).toISOString(), fetchedAt: new Date(now).toISOString(), tasks: currentTasks }], projectId, now);
    assert.equal(result.plans[0].remoteAcceptedJobCount, 3, "fresh remote evidence still reports the true subset");
    assert.equal(result.plans[0].recoveryMissingCount, 0, "the other exact terminal receipts remain accounted for locally");
    assert.equal(result.plans[0].jobs.length, 6);
    assert.ok(result.plans[0].jobs.every(job => job.status === status), `${status}: ${result.plans[0].jobs.map(job => `${job.index}=${job.status}`).join(', ')}`);
    assert.equal(JSON.stringify(input), before, "old input must not be mutated");
    assert.equal(JSON.stringify(current), currentBefore, "current input must not be mutated");
    if (status === 'completed') assert.ok(result.plans[0].jobs.every(job => job.verifiedCompletion));
    if (status === 'cancelled') {
      const live=structuredClone(currentTasks[0]),at=new Date(now+1000).toISOString();
      delete live.observation.cancelled;
      live.observation.tmux={windowId:'@1',paneId:'%1',dead:false,phase:'running'};
      live.observation.evidence={execution:{networkStartedAt:at,receivedAt:at}};
      const refreshed=queue.mergeDurableWorkerSnapshots(result,[{workerId:'worker-a',capabilities:{taskLifecycle:2},
        generatedAt:at,fetchedAt:at,tasks:[live]}],projectId,now+1000);
      assert.equal(refreshed.plans[0].jobs[0].status,'running');
      assert.equal(refreshed.plans[0].jobs[0].trustedTerminalProof,undefined);
      assert.equal(refreshed.plans[0].jobs[3].status,'cancelled');
    }
  }
});

test("cold recovery ignores old agents, stale snapshots, and another project", () => {
  const now = Date.now();
  const projectId = queue.canonicalProjectId("C:/research/project");
  const task = { projectId, workflowId: "workflow-a", planFile: "a.yaml", planRevision: "rev-a", codeFingerprint: "code-a",
    planJobCount: 1, enqueuedAt: new Date(now).toISOString(), experimentIndex: 0, case: "case-a", seed: 7,
    attempt: 1, outputDir: "runs/a", runKey: "command-a", commandId: "command-a", workerId: "worker-a", status: "queued" };
  const base = { workerId: "worker-a", generatedAt: new Date(now).toISOString(), fetchedAt: new Date(now).toISOString(), tasks: [task] };
  const recovered = queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(), [
    { ...base, capabilities: undefined },
    { ...base, capabilities: { durablePlanQueue: true, schemaVersion: 1 }, generatedAt: new Date(now - 181_000).toISOString() },
    { ...base, capabilities: { durablePlanQueue: true, schemaVersion: 1 }, tasks: [{ ...task, projectId: `${projectId}-other` }] },
  ], projectId, now);
  assert.deepEqual(recovered.plans, []);
});

test("old snapshots do not replace a current pending job or rewrite saved history", () => {
  const now = Date.now();
  const projectId = queue.canonicalProjectId("C:/research/project");
  const input = {schemaVersion:1,plans:[{id:'workflow-a',projectId,planJobCount:1,enqueuedAt:new Date(now).toISOString(),
    planFile:'experiments/plans/a.yaml',revision:'rev-a',codeFingerprint:'code-a',resultPathPolicy:'declared',jobs:[
      {index:0,command:'echo ok',lifecycleProtocol:2,outputDir:'runs/a/new',attempt:0,status:'pending',
        history:[{commandId:'saved-old',outputDir:'runs/a/old',status:'cancelled'}]}]}]};
  const original = structuredClone(input);
  const old = { projectId, workflowId: "workflow-a", planFile: "experiments/plans/a.yaml", planRevision: "rev-a",
    codeFingerprint: "code-a", planJobCount: 1, enqueuedAt: new Date(now).toISOString(), experimentIndex: 0,
    case: "case-a", seed: 7, attempt: 1, outputDir: "runs/a/attempts/run-old", runKey: "command-old",
    commandId: "command-old", workerId: "worker-a", status: "cancelled", stopReason: "requeue", finishedAt: new Date(now).toISOString() };
  const recovered = queue.mergeDurableWorkerSnapshots(input, [{ workerId: "worker-a",
    capabilities: { durablePlanQueue: true, schemaVersion: 1 }, generatedAt: new Date(now).toISOString(),
    fetchedAt: new Date(now).toISOString(), tasks: [old] }], projectId, now);
  const job = recovered.plans[0].jobs[0];
  assert.equal(job.status, "pending");
  assert.equal(job.workerId, undefined);
  assert.deepEqual(job.history, original.plans[0].jobs[0].history);
  assert.deepEqual(input, original);
});

test("a delayed old queued row cannot rewrite saved history or fence a new plan", () => {
  const now = Date.now();
  const projectId = queue.canonicalProjectId("C:/research/project");
  // Historical persisted bytes are readable, but never pass through the new formal enqueue API.
  const input = {schemaVersion:1,plans:[{id:'workflow-a',projectId,planJobCount:1,enqueuedAt:new Date(now).toISOString(),
    planFile:'experiments/plans/a.yaml',revision:'rev-a',codeFingerprint:'code-a',jobs:[
      {index:0,case:'case-a',seed:7,outputDir:'runs/a/attempts/run-new',attempt:2,status:'pending'}]}]};
  input.plans[0].jobs[0].history = [{ attempt: 1, status: "cancelled", workerId: "worker-a", commandId: "command-old",
    outputDir: "runs/a/attempts/run-old", stopReason: "requeue" }];
  const old = { projectId, workflowId: "workflow-a", planFile: "experiments/plans/a.yaml", planRevision: "rev-a",
    codeFingerprint: "code-a", planJobCount: 1, enqueuedAt: new Date(now).toISOString(), experimentIndex: 0,
    case: "case-a", seed: 7, attempt: 1, outputDir: "runs/a/attempts/run-old", runKey: "command-old",
    commandId: "command-old", workerId: "worker-a", status: "queued" };
  const recovered = queue.mergeDurableWorkerSnapshots(input, [{ workerId: "worker-a",
    capabilities: { durablePlanQueue: true, schemaVersion: 1 }, generatedAt: new Date(now).toISOString(),
    fetchedAt: new Date(now).toISOString(), tasks: [old] }], projectId, now);
  assert.deepEqual(recovered, input);
});

test("contradictory fresh server copies make the job unknown instead of selecting a winner", () => {
  const f = clearedRunFixture();
  const a = { ...f.tasks[0], status: 'running' };
  const b = { ...a, workerId: 'worker-b', commandId: 'other-command', runKey: 'other-command' };
  const recovered = queue.mergeDurableWorkerSnapshots(queue.emptyDistributedQueue(),
    [f.snapshot([a]), { ...f.snapshot([b]), workerId: 'worker-b' }], f.projectId, f.now);
  assert.equal(recovered.plans[0].jobs[0].status, "unknown");
  assert.equal(recovered.plans[0].jobs[0].recoveryConflict, true);
  assert.ok(recovered.plans[0].jobs[0].blockReason);
  assert.equal(queue.allocateAvailable(recovered, [{ workerId: 'worker-a', idleGpuIds: ['0'], online: true, declaredJobPaths: true }]).dispatches.length, 0);
  const partial = queue.mergeDurableWorkerSnapshots(recovered, [f.snapshot([a])], f.projectId, f.now);
  assert.equal(partial.plans[0].jobs[0].status, 'unknown');
  assert.equal(partial.plans[0].jobs[0].recoveryConflict, true, 'one responding Worker cannot settle a conflicting identity');
});

test("块C2 队列窄溯源：enqueue 原样透传、序列化持久、缺失不伪造；收敛函数剥凭证且 dirty 三态如实", () => {
  // 生产法身提取（同一 legacy 类，纯函数）。
  const legacySource = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const parsed = ts.createSourceFile("legacy.ts", legacySource, ts.ScriptTarget.Latest, true);
  const members = [];
  const collect = node => { if (ts.isMethodDeclaration(node) && ["queueGitProvenance", "stripGitUrlCredentials"].includes(node.name.getText(parsed))) members.push(node.getText(parsed)); ts.forEachChild(node, collect); };
  collect(parsed);
  assert.equal(members.length, 2, "两个溯源法身必须都在生产类中");
  const narrowed = new Function(`return {${members.join(",")}};`)();
  const recordedAt = "2026-10-25T00:00:00.000Z";
  assert.equal(narrowed.queueGitProvenance(undefined), undefined, "未记录=缺省，绝不编造");
  assert.equal(narrowed.queueGitProvenance({ originUrl: "https://x" }), undefined, "无时间/分支/提交身份不成立");
  const stripped = narrowed.queueGitProvenance({ recordedAt, planFile: "plans/a.yaml", branch: "feature/x",
    localCommit: "a".repeat(40), originUrl: "https://token:secr3t@github.com/o/r.git" });
  assert.equal(stripped.originUrl, "https://github.com/o/r.git", "队列文件绝不含 URL 凭证");
  assert.equal(stripped.schemaVersion, 1);
  assert.equal(stripped.dirty, undefined, "探针未给结论时不写 dirty");
  assert.equal(narrowed.queueGitProvenance({ recordedAt, branch: "b", localCommit: "c", dirty: true }).dirty, true);
  assert.equal(narrowed.queueGitProvenance({ recordedAt, branch: "b", localCommit: "c", dirty: false }).dirty, false, "确证干净与未知必须可区分");
  assert.equal(narrowed.queueGitProvenance({ recordedAt, branch: "b", localCommit: "c", dirty: null }).dirty, undefined, "null 未知洗为缺省，不冒充 false");
  assert.equal(narrowed.stripGitUrlCredentials(""), "");
  assert.equal(narrowed.stripGitUrlCredentials("git@github.com:o/r.git"), "git@github.com:o/r.git", "scp 风格无凭证形态原样");
  // 队列透传：plan.gitProvenance 进 plan、序列化往返保留、缺失即无此键。
  const projectId = queue.canonicalProjectId("C:/research/provenance");
  const provenance = narrowed.queueGitProvenance({ recordedAt, planFile: "plans/a.yaml", branch: "feature/x", localCommit: "a".repeat(40), dirty: false });
  const enqueued = enqueue(queue.emptyDistributedQueue(), { projectId, executionMode: "train", planFile: "plans/a.yaml", revision: "r",
    codeFingerprint: "f", gitProvenance: provenance, jobs: [{ index: 0, case: "a", seed: 1, outputDir: "work/0" }] }, "plan-prov");
  assert.deepEqual(enqueued.plans[0].gitProvenance, provenance);
  const restored = queue.restoreFormalJobQueue(JSON.parse(queue.serializeDistributedQueue(enqueued)));
  assert.deepEqual(restored.plans[0].gitProvenance, provenance, "溯源是持久事实，跨落盘/重读不丢");
  const plain = enqueue(queue.emptyDistributedQueue(), { projectId, executionMode: "train", planFile: "plans/b.yaml", revision: "r",
    codeFingerprint: "f", jobs: [{ index: 0, case: "a", seed: 1, outputDir: "work/1" }] }, "plan-plain");
  assert.equal(Object.hasOwn(plain.plans[0], "gitProvenance"), false, "未记录时不出现该键");
});
