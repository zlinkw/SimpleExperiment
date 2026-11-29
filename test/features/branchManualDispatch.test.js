const test = require('node:test');
const assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const queue = require('../../src/features/DistributedPlanQueue.ts');
const scope = require('../../src/extension/PlanCodeScopeHost.ts');
const { PlanRunHost } = require('../../src/extension/PlanRunHost.ts');
const { BranchManualDispatchHost } = require('../../src/extension/BranchManualDispatchHost.ts');

test('confirmed branch selection sends only the selected job to its chosen GPU', async t => {
  t.mock.method(scope, 'verifyWorkerPlanSource', async () => ({ digest: 'source', manifest: {} }));
  t.mock.method(scope, 'verifyLocalPlanSource', async () => {});
  t.mock.method(PlanRunHost.prototype, 'replace', async (_plan, body) => { body.assignedExperimentIndices = [1]; });
  let state = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'plans/a.yaml', revision: 'rev', codeFingerprint: 'code',
    projectId: 'branch-project', jobs: [{ index: 0, case: 'a', seed: 1, outputDir: 'work/a', command: 'run a', workingDirectory: '.', outputs: [] },
      { index: 1, case: 'b', seed: 1, outputDir: 'work/b', command: 'run b', workingDirectory: '.', outputs: [] }] }, 'run');
  const plan = state.plans[0], job = plan.jobs.find(item => item.index === 1);
  const sent = [], grants = [];
  const branch = { root: '/branch', targets: [{ id: 'w' }], sshBindings: { w: { hostname: 'w' } },
    workerProbes: { w: { status: 'ok', capabilities: { endpoints: { manualDispatch: 1, planCodeScope: 1 } } } }, startRound() {},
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
  assert.deepEqual(sent, [[1, 'w', '2']]);
  assert.deepEqual(grants[0].indices, [1]);
  assert.equal(state.plans[0].jobs.find(item => item.index === 0).status, 'pending');
  assert.equal(state.plans[0].jobs.find(item => item.index === 0).commandId, undefined);
});
