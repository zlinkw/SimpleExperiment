const { test } = require("node:test");
const assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const queue = require("../../src/features/DistributedPlanQueue.ts");
const { dispatchReadyManualJobs } = require("../../src/features/ManualJobDispatch.ts");

test("a managed branch dispatches only plans confirmed in this host session", () => {
  const plan = name => ({ planFile: `plans/${name}.yaml`, revision: `rev-${name}`, codeFingerprint: "code",
    jobs: [{ index: 0, case: name, seed: 1, outputDir: `work/${name}`, command: 'python run.py', workingDirectory: '.', outputs: [] }] });
  let input = queue.enqueuePlan(queue.emptyDistributedQueue(), plan("old"), "old-run");
  input = queue.enqueuePlan(input, plan("new"), "new-run");
  const workers = [{ workerId: "worker", idleGpuIds: ["0", "1"], declaredJobPaths: true, online: true }];
  const result = queue.allocateAvailable(input, workers, { allowedPlanIds: new Set(["new-run"]) });
  assert.deepEqual(result.dispatches.map(row => row.planId), ["new-run"]);
  assert.equal(result.queue.plans.find(row => row.id === "old-run").jobs[0].status, "pending");
  assert.equal(result.queue.plans.find(row => row.id === "old-run").jobs[0].commandId, undefined);
});

test("manual ready dispatch respects the same exact job scope", async () => {
  const state = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'python run.py', workingDirectory: '.', outputs: [] }, { index: 1, case: 'b', seed: 1, outputDir: 'work/b', command: 'python run.py', workingDirectory: '.', outputs: [] }] }, 'run');
  for (const job of state.plans[0].jobs) { job.lifecycleProtocol = 2; job.manualDispatch = { stage: 'ready', workerId: 'worker', gpuId: '0' }; }
  const sent = [];
  await dispatchReadyManualJobs({ load: async () => state, save: async () => ({}), assertCurrent: () => {},
    allowedJob: (_plan, job) => job.index === 1, online: () => true, supports: () => true,
    newCommandId: () => 'command-1', send: async (_plan, job) => { sent.push(job.index); } });
  assert.deepEqual(sent, [1]);
  assert.equal(state.plans[0].jobs[1].startIntent.commandId, 'command-1');
  assert.equal(state.plans[0].jobs[0].manualDispatch.stage, 'ready');
  assert.equal(state.plans[0].jobs[0].commandId, undefined);
});

test("a disconnected approved Worker does not turn a manual selection into global automatic dispatch", async () => {
  const state = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'python run.py', workingDirectory: '.', outputs: [] }] }, 'run');
  const job = state.plans[0].jobs[0];
  job.manualDispatch = { stage: 'ready', workerId: 'worker', gpuId: '0' };
  await dispatchReadyManualJobs({ load: async () => state, save: async () => ({}), assertCurrent: () => {},
    allowAutomaticFallback: false, online: () => false, supports: () => true, send: async () => assert.fail('must not send') });
  assert.equal(job.manualDispatch.stage, 'ready');
  assert.equal(job.manualDispatch.workerId, 'worker');
  assert.equal(job.commandId, undefined);
});

test("revoked job authorization stops ready dispatch before queue mutation or send", async () => {
  const state = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'python run.py', workingDirectory: '.', outputs: [] }] }, 'run');
  const job = state.plans[0].jobs[0];
  job.manualDispatch = { stage: 'ready', workerId: 'worker', gpuId: '0' };
  await assert.rejects(dispatchReadyManualJobs({ load: async () => state, save: async () => assert.fail('must not save'),
    assertCurrent: () => {}, allowedJob: () => { throw new Error('revoked'); }, online: () => true, supports: () => true,
    send: async () => assert.fail('must not send') }), /revoked/);
  assert.equal(job.commandId, undefined);
});

test("terminal jobs do not require a new dispatch authorization", async () => {
  const state = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'python run.py', workingDirectory: '.', outputs: [] }] }, 'run');
  state.plans[0].jobs[0].status = 'completed';
  const allowedJob = () => { throw new Error('terminal job is not a dispatch candidate'); };
  await dispatchReadyManualJobs({ load: async () => state, assertCurrent: () => {}, allowedJob,
    save: async () => assert.fail('must not save'), send: async () => assert.fail('must not send') });
  const result = queue.allocateAvailable(state, [{ workerId: 'worker', idleGpuIds: ['0'], online: true, declaredJobPaths: true }],
    { allowedPlanIds: new Set(['run']), allowedJob });
  assert.deepEqual(result.dispatches, []);
});

test("a proven unsent manual request restores only its selected placement", async () => {
  const state = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'python run.py', workingDirectory: '.', outputs: [] }] }, 'run');
  const job = state.plans[0].jobs[0];
  job.lifecycleProtocol = 2;
  job.manualDispatch = { stage: 'ready', workerId: 'worker', gpuId: '0' };
  let latest = state, saves = 0;
  await dispatchReadyManualJobs({ load: async () => state, save: async () => { saves++; return {}; }, assertCurrent: () => {},
    online: () => true, supports: () => true, newCommandId: () => 'not-sent',
    send: async () => { throw Object.assign(new Error('local fence'), { dispatchNotSent: true }); },
    releaseUnsent: async (plan, attempted, error) => { latest = queue.resetUnsentDispatch(state, plan.id, attempted.index, attempted.commandId, error.message); } });
  assert.equal(saves, 1);
  assert.equal(latest.plans[0].jobs[0].manualDispatch.stage, 'ready');
  assert.equal(latest.plans[0].jobs[0].manualDispatch.workerId, 'worker');
  assert.equal(latest.plans[0].jobs[0].commandId, undefined);
});

test("a job-scoped branch selection leaves other jobs in the same PLAN pending", () => {
  const input = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'python run.py', workingDirectory: '.', outputs: [] }, { index: 1, case: 'b', seed: 1, outputDir: 'work/b', command: 'python run.py', workingDirectory: '.', outputs: [] }] }, 'run');
  const workers = [{ workerId: 'worker', idleGpuIds: ['0', '1'], declaredJobPaths: true, online: true }];
  const result = queue.allocateAvailable(input, workers, { allowedPlanIds: new Set(['run']), allowedJob: (plan, job) => plan.id === 'run' && job.index === 1 });
  assert.deepEqual(result.dispatches.map(row => row.jobIndex), [1]);
  assert.equal(result.queue.plans[0].jobs.find(job => job.index === 0).status, 'pending');
});
