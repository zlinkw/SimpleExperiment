const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const queue = require('../../src/features/DistributedPlanQueue.ts'), { dispatchReadyManualJobs } = require('../../src/features/ManualJobDispatch.ts');

async function queueHandoff(group) {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let declaration;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(ast) === 'enqueueDistributedPlan') declaration = node.getText(ast); ts.forEachChild(node, visit); })(ast);
  const code = ts.transpileModule(`class Host { ${declaration} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const root = path.resolve('fixture-branch'), saved = { value: queue.emptyDistributedQueue() }, sent = [];
  const enqueue = new Function('WorkflowBinding', 'workspaceRoot', 'planValidationFromResult', 'operationResultPlanFile', 'makeOpId', 'DistributedPlanQueue', 'DistributedSchedulingPolicy', 'cleanupStablePlanId', 'fs', 'path', 'canonicalComparablePath',
    `${code}; return Host.prototype.enqueueDistributedPlan;`)({}, () => root, value => value.validation, body => body.planFile, () => 'flow', queue,
    { schedulingMode: value => value }, () => 'stable', { readFile: async () => 'plan_id: x' }, path, value => value);
  const branch = { root, targets: [{ id: 'w' }], assertCurrent() {}, assertScopeCurrent: async () => {}, submissionAssertCurrent() {}, lastCodeSyncState: { fingerprint: 'code' } };
  const endpoints = { taskLifecycle: 2, declaredCommand: 1, declaredJobPaths: true, formalJobIdentityEnv: 1, taskShellEnvironment: 1, projectManagedValidation: 1 };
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
