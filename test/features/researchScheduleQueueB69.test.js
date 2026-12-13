const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const queue = require('../../src/features/DistributedPlanQueue.ts'), { dispatchReadyManualJobs } = require('../../src/features/ManualJobDispatch.ts');

async function queueHandoff(group) {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let declaration;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(ast) === 'enqueueDistributedPlan') declaration = node.getText(ast); ts.forEachChild(node, visit); })(ast);
  const code = ts.transpileModule(`class Host { ${declaration} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const root = path.resolve('fixture-branch'), saved = { value: queue.emptyDistributedQueue() }, sent = [];
  const enqueue = new Function('WorkflowBinding', 'workspaceRoot', 'planValidationFromResult', 'operationResultPlanFile', 'makeOpId', 'DistributedPlanQueue', 'DistributedSchedulingPolicy', 'cleanupStablePlanId', 'fs', 'path', 'canonicalComparablePath', 'submissionLeaseContext',
    `${code}; return Host.prototype.enqueueDistributedPlan;`)({}, () => root, value => value.validation, body => body.planFile, () => 'flow', queue,
    { schedulingMode: value => value }, () => 'stable', { readFile: async () => 'plan_id: x' }, path, value => value, new (require('node:async_hooks').AsyncLocalStorage)());
  const branch = { root, targets: [{ id: 'w' }], assertCurrent() {}, assertScopeCurrent: async () => {}, submissionAssertCurrent() {}, lastCodeSyncState: { fingerprint: 'code' } };
  const endpoints = { taskLifecycle: 2, declaredCommand: 1, declaredJobPaths: true, formalJobIdentityEnv: 1, taskShellEnvironment: 1, taskManualShell: 1, projectManagedValidation: 1 };
  const host = { submissionWorkerProbes: async () => ({ w: { capabilities: { endpoints } } }), loadBranchQueueForMutation: async () => saved.value,
    currentBranchPlanSummary: async () => ({ revision: 'rev' }), localDistributedCodeFingerprint: async () => 'code', queueGitProvenance: value => value,
    saveDistributedQueue: async (_root, value) => { saved.value = value; }, commitIsolatedEnqueueLocal: async () => {}, assertPlanSubmissionWorkers: async () => {} };
  const body = { workspace: root, planFile: 'plan.yaml', planRevision: 'rev', researchSelectedLocal: true, submissionWorkflowId: 'wf',
    researchPlacementLocal: [{ workerId: 'w', gpuId: '0', gpuUuid: 'GPU-0' }, ...(group ? [{ workerId: 'w', gpuId: '1', gpuUuid: 'GPU-1' }] : [])], researchPlacementMetadata: { roundId: 'r', nodeId: 'a', parameters: { seed: 0 }, minMemoryMb: 500, gpuUuids: group ? ['GPU-0', 'GPU-1'] : ['GPU-0'] } };
  const validation = { result_path_policy: 'declared', existing: [], jobs: [{ index: 0, name: 'case', command: 'train --seed 0', working_dir: '.', output_dir: 'out/0', outputs: [], matrix: { seed: 0 } }] };
  const result = await enqueue.call(host, body, { validation }, true, '', 0, '', undefined, branch); assert.equal(result.enqueued, true);
  const plan = saved.value.plans[0], job = plan.jobs[0]; assert.equal(job.manualDispatch.gpuId, '0'); assert.equal(job.researchPlacement.parameters.seed, 0);
  const ports = { load: async () => saved.value, save: async value => { saved.value = value; }, assertCurrent() {}, allowedJob: () => true,
    online: () => true, supports: () => true, newCommandId: () => 'cmd', send: async (_plan, task) => { sent.push([task.commandId, task.workerId, task.gpuId, task.gpuIds]); } };
  await dispatchReadyManualJobs(ports); await dispatchReadyManualJobs(ports);
  assert.deepEqual(sent, [['cmd', 'w', '0', group ? ['0', '1'] : undefined]]); assert.equal(job.manualDispatch.stage, 'sent');
}
test('reviewed single GPU reaches the normal one-send handoff', () => queueHandoff(false));
test('reviewed GPU group reaches the same one-send handoff intact', () => queueHandoff(true));

function scheduleFixture() {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const method = require('../_helpers/legacyMethod');
  const methods = ['researchSchedule', 'researchRunQueueSelection'].map(name => method(source, name + '('));
  const code = ts.transpileModule(`class Host { ${methods.join('\n')} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const root = path.resolve('fixture-branch'), projectId = queue.canonicalProjectId(root);
  const run = { id: 'request', branchRoot: root, planFile: 'plan.yaml', planRevision: 'v1', indices: [8],
    workflowId: 'selected', operationId: 'op', status: 'queued' };
  const item = { id: 'item', nodeId: 'node', planFile: run.planFile, index: 8, requestId: run.id, state: 'queued' };
  const state = { rounds: [{ id: 'round', schedule: { budget: 1, seed: 42, items: [item] },
    nodes: [{ id: 'node', selections: [], runs: [run] }] }] };
  const job = { index: 8, workerId: 'w', commandId: 'current', outputDir: 'out/8' };
  const plan = { id: run.workflowId, projectId, revision: run.planRevision, planFile: run.planFile,
    jobs: [{ ...job, index: 2, commandId: 'unrelated-sibling' }, job] };
  const plans = [plan, { ...plan, id: 'other-workflow' }];
  const task = { projectId, workerId: 'w', commandId: job.commandId, workflowId: plan.id, experimentIndex: 8,
    outputDir: job.outputDir, planFile: plan.planFile, planRevision: plan.revision, executionState: 'running' };
  const snapshots = [{ workerId: 'w', queryComplete: true, fetchedAt: '2026-12-01T00:00:00Z',
    tasks: [task, { ...task, commandId: 'unrelated-sibling', experimentIndex: 2 },
      { ...task, projectId: 'other-project', command: 'unrelated-command' }], gpuSample: { detail: 'unrelated-gpu-data' } },
    { workerId: 'w2', error: 'offline', tasks: [{ ...task, workerId: 'w2', command: 'unrelated-worker' }] }];
  const binding = { w: { user: 'u', hostname: 'fixture', port: 22 } };
  const Host = require('node:vm').runInNewContext(code, {
    fsNode: { realpathSync: value => value }, DistributedPlanQueue: queue, projectStateFile: () => 'rounds',
    readResearchRounds: () => state, ResearchScheduling: require('../../src/features/ResearchScheduling.ts'),
    ...require('../../src/features/TaskInspection.ts'), isDeepStrictEqual: require('node:util').isDeepStrictEqual,
    errorMessage: error => error.message, mcpInvocation: { getStore: () => undefined },
    vscode: { window: { showInformationMessage: async () => '确认查询' } },
  });
  const host = Object.assign(new Host(), {
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true,
    branchPlanLocalPreview: async () => ({ sshBindings: binding, connectionSnapshot: 'connection', workers: [{ id: 'w', projectRoot: '/fixture' }] }),
    openBranchExecutionScope: async () => ({ sshBindings: binding, connectionSnapshot: 'connection',
      verifySshBindings: async () => {}, client: { disconnect: async () => {} } }),
    branchCodeSyncTargets: () => [], bindBranchSshRound: async () => {}, enabledWorkerConfigs: () => [],
    readBranchSchedulingObservations: async () => ({ snapshots }), branchQueueSnapshotFor: async () => ({ state: 'ok', queue: { plans } }),
    submitResearchNodeRun: async () => assert.fail('status must never submit'),
  });
  return { plans, plan, task, run, item, snapshots, query: () => host.researchSchedule({ action: 'status', roundId: 'round' }) };
}

test('schedule status returns only the requested sparse jobs and Worker completeness summaries', async () => {
  const { query, snapshots, plan } = scheduleFixture();
  const result = JSON.parse(JSON.stringify(await query()));
  const observed = result.nodes[0].runs[0];
  assert.equal(result.results[0].status, 'queued');
  for (const row of [result.results[0], observed]) assert.deepEqual(row.queue.jobs.map(job => job.index), [8]);
  assert.equal(observed.observation, 'partial');
  assert.deepEqual(observed.tasks.map(task => task.commandId), ['current']);
  assert.deepEqual(result.observations[0].snapshots, [
    { workerId: 'w', queryComplete: true, fetchedAt: snapshots[0].fetchedAt },
    { workerId: 'w2', queryComplete: false, error: 'offline' },
  ]);
  assert.doesNotMatch(JSON.stringify(result), /unrelated-|other-workflow/);
  assert.equal(snapshots[0].tasks.length, 3);
  assert.equal(plan.jobs.length, 2);
});

test('schedule refuses mismatched PLAN, revision, project and ambiguous or missing queue identities', async () => {
  const fixture = scheduleFixture();
  for (const change of [
    ({ plan }) => { plan.revision = 'v2'; },
    ({ plan }) => { plan.planFile = 'other.yaml'; },
    ({ plan }) => { plan.projectId = 'other-project'; },
    ({ plan }) => { plan.jobs.pop(); },
    ({ plan }) => { plan.jobs.push({ ...plan.jobs[1] }); },
    ({ plans }) => { plans.push({ ...plans[0] }); },
  ]) {
    const original = structuredClone(fixture.plans);
    change(fixture);
    const result = await fixture.query();
    for (const row of [result.results[0], result.nodes[0].runs[0]]) {
      assert.equal(row.status || row.observation, 'unknown');
      assert.equal(row.queue, undefined);
      assert.ok(row.error);
    }
    assert.equal(result.nodes[0].runs[0].tasks.length, 0);
    fixture.plans.splice(0, fixture.plans.length, ...original);
    fixture.plan = fixture.plans[0];
  }
  fixture.item.index = 2;
  const result = await fixture.query();
  assert.equal(result.results[0].status, 'unknown');
  assert.equal(result.results[0].queue, undefined);
});

test('schedule task observations reject conflicting revisions and ambiguous Worker responses', async () => {
  const { query, task, snapshots } = scheduleFixture();
  for (const conflict of [{ planRevision: 'v2' }, { workflowId: 'another' }, { experimentIndex: 2 }, { outputDir: 'out/2' }]) {
    snapshots[0].tasks[0] = { ...task, ...conflict };
    assert.equal((await query()).nodes[0].runs[0].tasks.length, 0);
  }
  snapshots[0].tasks = [task, { ...task }];
  assert.equal((await query()).nodes[0].runs[0].tasks.length, 0);
});
