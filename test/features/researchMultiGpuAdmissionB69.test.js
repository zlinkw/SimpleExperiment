const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const admission = require('../../src/project/UnifiedDispatchAdmission.ts');
const { quotaSettings } = require('../../src/features/GpuQuotaScheduling.ts');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const { isDeepStrictEqual } = require('node:util');
const rows = [0, 1, 2].map(index => ({ index: String(index), memoryTotalMb: 40960, memoryUsedMb: 0 }));
const settings = quotaSettings({ gpuJobsPerCard: 2 }, { gpuQuotaConfigured: true, gpuJobsPerCard: 2 }, rows);
const base = { attempt: 0, workerId: 'w', gpuId: '0', manual: true };
const run = (intents, occupancy = new Map(), exclusive = new Map()) => admission.admitDispatchIntents({ intents, occupancy, exclusive,
  serverOf: () => 'same', settingsForServer: () => ({ settings, rows }), blockers: [] });
test('group occupies every card exclusively, and a blocked group leaves other cards available', () => {
  const group = { ...base, planId: 'a', jobIndex: 0, commandId: 'a', gpuIds: ['0', '1'] };
  const other = { ...base, planId: 'b', jobIndex: 0, commandId: 'b', gpuId: '2' };
  const first = run([group, other], new Map([['same', new Map([['1', 1]])]]));
  assert.deepEqual(first.approved.map(x => x.commandId), ['b']);
  assert.deepEqual(first.denied.map(x => x.commandId), ['a']);
  const second = run([group, { ...other, gpuId: '1' }, { ...other, planId: 'c', commandId: 'c' }]);
  assert.deepEqual(second.approved.map(x => x.commandId), ['a', 'c']);
  assert.deepEqual(second.denied.map(x => x.commandId), ['b']);
});
test('persisted group reservations block another project despite a two-job card quota', () => {
  const job = { ...base, command: 'train', lifecycleProtocol: 2, status: 'dispatching', commandId: 'old', gpuIds: ['0', '1'] };
  const state = admission.computeServerOccupancy([{ label: 'p', queue: { plans: [{ id: 'p', jobs: [job] }] } }], () => 'same');
  const result = run([{ ...base, planId: 'b', jobIndex: 0, commandId: 'new', gpuId: '1' }], state.occupancy, state.exclusive);
  assert.equal(result.denied.length, 1);
  assert.equal(admission.consentPersistedOnDisk(job, 'old', 'w', '0'), false);
});
test('the real send boundary rejects old multi-card capability before posting', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(ast) === 'sendDistributedJob') method = node.getText(ast); ts.forEachChild(node, visit); })(ast);
  const Host = vm.runInNewContext(ts.transpileModule(`class Host { ${method} };Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    { isDeepStrictEqual, DistributedPlanQueue: { canonicalProjectId: () => 'p' } });
  const p = new Host(), posted = [];
  p.client = { postWorkerAction: (...args) => posted.push(args) };
  p.captureProjectContext = () => ({ root: 'fixture' }); p.projectContextIsCurrent = () => true;
  p.ensureDispatchHandoffForSendLocal = () => false; p.unifiedDomainState = () => ({ active: false });
  p.workerActionTargets = () => [{ id: 'w' }]; p.enabledWorkerConfigs = () => [{ id: 'w' }]; p.schedulerSettings = () => ({});
  p.lastWorkerProbes = { w: { capabilities: { endpoints: { declaredCommand: 1, transferAdmission: 1, declaredJobPaths: true,
    formalJobIdentityEnv: 1, taskShellEnvironment: 1, projectManagedValidation: 1, gpuQuotaScheduling: 1, gpuMemoryBudgetScheduling: 1 } } } };
  await assert.rejects(p.sendDistributedJob({ resultPathPolicy: 'declared' }, { lifecycleProtocol: 2, command: 'train', outputDir: 'out', gpuIds: ['0', '1'] }, 'w', '0', 'c'), /MULTI_GPU_PROTOCOL_REQUIRED/);
  assert.deepEqual(posted, []);
  const branch = { root: 'fixture', client: p.client, assertCurrent() {}, dispatchAssertCurrent() {}, assertPlanPermission() {} };
  p.submissionWorkerProbes = async () => p.lastWorkerProbes;
  p.lastWorkerProbes.w.capabilities.endpoints.taskLifecycle = 2;
  p.lastWorkerProbes.w.capabilities.endpoints.multiGpuGroup = 1;
  p.loadDistributedQueue = async () => ({});
  p.loadBranchQueueForMutation = async () => ({ plans: [{ id: 'plan', projectId: 'p', jobs: [{ index: 0, attempt: 0, commandId: 'c', workerId: 'w',
    gpuId: '0', gpuIds: ['0', '2'], lifecycleProtocol: 2, status: 'unknown', startIntent: { commandId: 'c', workerId: 'w', gpuId: '0', gpuIds: ['0', '2'] } }] }] });
  await assert.rejects(p.sendDistributedJob({ id: 'plan', projectId: 'p', resultPathPolicy: 'declared' },
    { index: 0, attempt: 0, lifecycleProtocol: 2, command: 'train', outputDir: 'out', gpuIds: ['0', '1'] }, 'w', '0', 'c', undefined, branch), /身份或停止意图已变化/);
  assert.deepEqual(posted, []);
});
