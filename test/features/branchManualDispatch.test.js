const test = require('node:test');
const assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const queue = require('../../src/features/DistributedPlanQueue.ts');
const scope = require('../../src/extension/PlanCodeScopeHost.ts');
const { PlanRunHost } = require('../../src/extension/PlanRunHost.ts');
const { BranchManualDispatchHost } = require('../../src/extension/BranchManualDispatchHost.ts');

for (const bound of [false,true]) test('confirmed branch selection sends only the selected job to its chosen GPU, HEAD binding=' + bound, async t => {
  const verify = t.mock.method(scope, 'verifyWorkerPlanSource', async () => ({ digest: 'source', manifest: {} }));
  const local = t.mock.method(scope, 'verifyLocalPlanSource', async () => {});
  let reviewed;
  t.mock.method(PlanRunHost.prototype, 'replace', async (_plan, body, validation) => {
    reviewed = validation;
    body.assignedExperimentIndices = [1];
  });
  let state = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    projectId: 'branch-project', jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'run a', workingDirectory: '.', outputs: [] },
      { index: 1, case: 'b', seed: 1, outputDir: 'work/b', command: 'run b', workingDirectory: '.', outputs: [] }] }, 'run');
  const plan = state.plans[0], job = plan.jobs.find(item => item.index === 1);
  plan.resultPathPolicy = 'declared';
  if (bound) {
    plan.gitProvenance = {localCommit:'a'.repeat(40)};
    plan.executionSource = {digest:'code',manifest:{'plans/a.yaml':{},'plans/other.yaml':{}}};
  }
  job.outputs = ['work/b/model.pt', 'published/job1.json'];
  const sent = [], grants = [];
  Object.assign(plan.jobs[0], { nextCommandId: 'earlier', manualDispatch: { workerId: 'w', gpuId: '2', stage: 'ready' } });
  const prior = structuredClone(plan.jobs[0]);
  const branch = { root: '/branch', lastCodeSyncState: {fingerprint:'code'}, targets: [{ id: 'w' }], sshBindings: { w: { hostname: 'w' } },
    workerProbes: { w: { status: 'ok', capabilities: { endpoints: { manualDispatch: 1, planCodeScope: 1 } } } },
    startRound() { assert.fail('manual job must not start a branch-wide scheduling round'); },
    client: { getGpu: async () => ({ w: [{ index: '2' }] }) }, assertCurrent: () => {}, assertScopeCurrent: async () => {},
    verifySshBindings: async () => {}, releaseManualLease: () => {}, reacquireManualLease: async () => {} };
  const h = { loadBranchQueueForMutation: async () => state,
    saveBranchQueue: async (_branch, value, options = {}) => { if (value) state = value; if (options.mutateLatest) state = options.mutateLatest(state); return {}; },
    submissionWorkerProbes: async () => ({ w: { status: 'ok', capabilities: { endpoints: { manualDispatch: 1, planCodeScope: 1 } } } }),
    assertExecutionWorkersReady: () => {}, ensureCodeReadyForRun: async () => {}, branchExecutionSnapshot: async () => ({}),
    assertPlanSubmissionWorkers: async () => {}, activateManagedBranchJobs: (_root, id, indices, _bindings, permission) => grants.push({ id, indices, permission }),
    startBranchQueueRound: () => {}, sendDistributedJob: async (_plan, current, worker, gpu) => { sent.push([current.index, worker, gpu]); } };
  const result = await new BranchManualDispatchHost(h, branch, plan, job, () => {}).dispatch('w', '2', 'specific');
  assert.equal(result.status, 'submitted');
  assert.equal(verify.mock.callCount(),bound ? 0 : 1);
  assert.equal(local.mock.callCount(),bound ? 0 : 1);
  assert.equal(reviewed.result_path_policy, 'declared');
  assert.deepEqual(reviewed.jobs.map(row => [row.index, row.command, row.working_dir, row.output_dir, row.outputs]),
    [[1, 'run b', '.', 'work/b', ['work/b/model.pt', 'published/job1.json']]]);
  assert.match(result.message, /已发起发送 1 个，服务器接收待核实/);
  assert.deepEqual(sent, [[1, 'w', '2']]);
  assert.deepEqual(grants[0].indices, [1]);
  assert.equal(state.plans[0].jobs.find(item => item.index === 0).status, 'pending');
  assert.equal(state.plans[0].jobs.find(item => item.index === 0).commandId, undefined);
  assert.deepEqual(state.plans[0].jobs[0], prior);
});
