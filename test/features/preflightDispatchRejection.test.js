const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const nativeHostScope = require('../_helpers/nativeHostScope');
const Queue = require('../../src/features/DistributedPlanQueue.ts');
const source = fs.readFileSync(path.join(root, 'src/extension/legacy.ts'), 'utf8');
const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
const cls = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
const methods = ['tickDistributedQueueCore', 'gateStateLocal', 'dispatchTargetKeyLocal', 'dispatchHandoffAllowsWorkerLocal',
  'registerDispatchHandoffsLocal', 'advanceDispatchHandoffLocal', 'commitDispatchHandoffLocal',
  'markDispatchHandoffAwaitingEvidenceLocal', 'endDispatchHandoffLocal'];
const members = methods.map(name => cls.members.find(node => node.name?.getText(ast) === name).getText(ast));
const code = ts.transpileModule('class Provider {' + members.join('\n') + '}; Provider;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const projectId = Queue.canonicalProjectId(root);
let agentReceipt;

test('real Scheduler conflict travels through Agent action, durable audit, snapshot and duplicate admission without GPU work', () => {
  const proc = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-B', '-X', 'utf8',
    path.join(__dirname, 'preflightDispatchRejection.fixture.py'), projectId],
    { cwd: root, encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  const report = JSON.parse(proc.stdout.trim());
  assert.equal(report.ok, true);
  agentReceipt = report.receipt;
});

function snapshot(tasks = []) {
  const at = new Date().toISOString();
  return { workerId: 'worker', queryComplete: true, generatedAt: at, fetchedAt: at,
    capabilities: { taskLifecycle: 2, durablePlanQueue: true, idleGpuAdmission: true, schemaVersion: 1 }, tasks };
}

function rejectionFor(job) {
  return { ...agentReceipt, commandId: job.commandId, runKey: job.commandId, workerId: job.workerId, gpuId: job.gpuId,
    experimentIndex: job.index, case: job.case, seed: job.seed, globalJobId: job.globalJobId,
    outputDir: job.outputDir, collectionResultCsv: job.collectionResultCsv };
}

function gpuSnapshot(busy = false) {
  // Seeds of the same case share a single unmeasured admission per hardware model.
  return { worker: ['NVIDIA A10', 'NVIDIA L4'].map((name, index) => ({
    name, index: String(index), utilizationPercent: busy ? 99 : 0,
    memoryUsedMb: busy ? 20000 : 7, memoryTotalMb: 24576, processes: [],
  })) };
}

function fixture(initial = true) {
  const Provider = vm.runInNewContext(code, { ...nativeHostScope, DistributedPlanQueue: Queue, workspaceRoot: () => root,
    mapLimited: async (rows, _limit, fn) => Promise.all(rows.map(fn)), errorMessage: error => error.message,
    makeOpId: () => 'generated-command', setInterval, clearInterval });
  const p = new Provider();
  Object.assign(p, { taskLifecycleProtocol: 2, distributedQueueGeneration: 0, distributedPlanStopEpoch: 0, distributedLaunchInFlight: new Set(),
    distributedNextFailureDetailAt: Infinity, distributedNextPostprocessAt: Infinity, lastWorkerProbes: { worker: {
      status: 'ok', capabilities: { endpoints: { taskLifecycle: 2, declaredCommand: 1, taskManualShell: 1,
        transferAdmission: 1, gpuQuotaScheduling: 1, declaredJobPaths: true, formalJobIdentityEnv: 1,
        executionShellPreflight: 1, taskShellEnvironment: 1, stagedJobPreflight: 1, projectManagedValidation: 1, gpuMemoryBudgetScheduling: 1 } } } },
    lastCodeSyncState: { workerVersions: { worker: { fingerprint: agentReceipt.codeFingerprint } } } });
  p.isRealtimeMode = () => true;
  p.projectTopologyAssessment = () => ({ mode: 'worker_pool' });
  p.workerCodeSyncTargets = () => [];
  p.workerActionTargets = () => [{ id: 'worker' }];
  p.enabledWorkerConfigs = () => [{ id: 'worker' }];
  p.schedulerSettings = () => ({});
  p.gpuOwnerConfig = () => ({});
  p.recordActionError = () => {};
  p.postState = () => {};
  p.scheduleDistributedPostprocess = () => {};
  p.queuePlanArtifactSyncStatusCheck = () => {};
  p.buildDistributedJobCodeManifest = async () => ({});
  p.readWorkerTaskSnapshotBatch = async () => [snapshot()];
  p.client = { getGpu: async () => gpuSnapshot() };
  let stored = Queue.enqueuePlan(Queue.emptyDistributedQueue(), { projectId, planFile: agentReceipt.planFile,
    revision: agentReceipt.planRevision, codeFingerprint: agentReceipt.codeFingerprint, executionMode: 'train_test',
    resultPathPolicy: 'declared', schedulingMode: 'local_idle', jobs: [42, 43].map((seed, index) => ({ index, case: agentReceipt.case, seed,
      command: 'never-train --seed ' + seed, workingDirectory: '.', outputs: [],
      outputDir: agentReceipt.outputDir.replace('seed42', 'seed' + seed),
      collectionResultCsv: agentReceipt.collectionResultCsv.replace('seed42', 'seed' + seed) })) }, agentReceipt.workflowId);
  if (!initial) stored.plans[0].jobs.forEach((job, index) => Object.assign(job, {
    status: 'unknown', workerId: 'worker', gpuId: String(index), commandId: index ? 'second-command' : agentReceipt.commandId,
    runKey: index ? 'second-command' : agentReceipt.commandId,
  }));
  const receipts = [];
  p.loadDistributedQueue = async () => Queue.restoreFormalJobQueue(JSON.parse(Queue.serializeDistributedQueue(stored)));
  p.saveDistributedQueue = async (_root, value) => { stored = JSON.parse(JSON.stringify(value)); };
  // Exercise the Host's explicit rejection branch separately from a protocol 2 transport acknowledgement.
  p.sendDistributedJob = async (plan, job, workerId, gpuId, commandId) => {
    const receipt = rejectionFor({ ...job, workerId, gpuId, commandId });
    receipts.push(receipt);
    return receipt;
  };
  return { p, stored: () => stored, receipts };
}

test('initial Host dispatch resolves both rejections immediately and never resubmits them on later ticks', async () => {
  const { p, stored, receipts } = fixture();
  await p.tickDistributedQueueCore();
  assert.equal(receipts.length, 2);
  assert.deepEqual(receipts.map(row => row.experimentIndex), [0, 1]);
  assert.deepEqual(receipts.map(row => row.gpuId), ['0', '1']);
  for (const job of stored().plans[0].jobs) {
    assert.equal(job.status, 'failed');
    assert.equal(job.admissionRejection.code, 'FORMAL_JOB_CONFLICT');
    assert.equal(job.trustedTerminalStatus, 'failed');
  }
  assert.equal(Queue.distributedSubmissionDisposition(stored().plans[0]).durableAccepted, false);
  assert.equal(Queue.distributedSubmissionDisposition(stored().plans[0]).rejectedCount, 2);
  const submission = Queue.distributedSubmissionProgress(Queue.distributedSubmissionResult(stored().plans[0]));
  assert.equal(submission.status, 'failed');
  assert.equal(submission.waiting, false);
  for (let i = 0; i < 3; i++) await p.tickDistributedQueueCore();
  assert.equal(receipts.length, 2);
  assert.deepEqual(stored().plans[0].jobs.map(job => job.commandId), receipts.map(row => row.commandId));
});

test('exact late rejections settle legacy unknown commands without replay and survive reload', async () => {
  const { p, stored, receipts } = fixture(false);
  // Persisted old jobs have no declared command. Only their original, correlated response can settle them.
  for (const job of stored().plans[0].jobs) {
    delete job.lifecycleProtocol;
    delete job.command;
    delete job.workingDirectory;
    delete job.outputs;
  }
  await p.tickDistributedQueueCore();
  assert.equal(receipts.length, 0);
  let queue = stored();
  const late = queue.plans[0].jobs.map(rejectionFor);
  assert.deepEqual(late.map(row => row.commandId), [agentReceipt.commandId, 'second-command']);
  for (const row of late) {
    const plan = queue.plans[0], job = plan.jobs[row.experimentIndex];
    assert.equal(job.status, 'unknown');
    queue = Queue.applyPreflightRejectedDispatch(queue, plan, job, row);
    assert.equal(queue.plans[0].jobs[job.index].status, 'failed');
  }
  const reloaded = Queue.restoreFormalJobQueue(JSON.parse(Queue.serializeDistributedQueue(queue)));
  const merged = Queue.mergeDurableWorkerSnapshots(reloaded, [{ workerId: 'worker', generatedAt: new Date().toISOString(),
    fetchedAt: new Date().toISOString(), capabilities: { durablePlanQueue: true, schemaVersion: 1 }, tasks: late }], projectId);
  assert.ok(merged.plans[0].jobs.every(job => job.status === 'failed' && job.admissionRejection));
  assert.equal(merged.plans[0].remoteAcceptedJobCount ?? 0, 0);
  await p.saveDistributedQueue(root, merged);
  await p.tickDistributedQueueCore();
  assert.equal(receipts.length, 0);
  assert.ok(stored().plans[0].jobs.every(job => job.status === 'failed' && job.admissionRejection));
});

test('foreign or incomplete rejection evidence cannot turn uncertain ownership into a failure', () => {
  const { stored } = fixture(false);
  const queue = stored(), plan = queue.plans[0], job = plan.jobs[0];
  assert.equal(Queue.applyPreflightRejectedDispatch(queue, plan, job, agentReceipt).plans[0].jobs[0].status, 'failed');
  for (const change of [{ commandId: 'foreign' }, { workerId: 'foreign' }, { collectionResultCsv: 'tmp/result/other.csv' },
    { command: 'another-command' }, { workingDirectory: 'other' }, { outputs: ['other.csv'] },
    { executionMode: 'train' }, { globalJobId: 'foreign:0' }, { neverStarted: false }, { neverStartedEvidence: undefined },
    { errorCode: undefined }, { finishedAt: undefined }]) {
    const receipt = { ...agentReceipt, ...change };
    assert.equal(Queue.applyPreflightRejectedDispatch(queue, plan, job, receipt), queue);
    const merged = Queue.mergeDurableWorkerSnapshots(queue, [snapshot([receipt])], projectId);
    assert.equal(merged.plans[0].jobs[0].status, 'unknown');
  }
});

test('lost response needs a fresh protocol 2 pane, even when GPUs are busy; audit rows alone never trigger replay', async () => {
  const { p, stored, receipts } = fixture(false);
  const plan = stored().plans[0];
  const ids = [agentReceipt.commandId, 'second-command'];
  await p.tickDistributedQueueCore();
  assert.equal(receipts.length, 0);
  assert.deepEqual(stored().plans[0].jobs.map(job => job.commandId), ids);
  p.readWorkerTaskSnapshotBatch = async () => [snapshot(plan.jobs.map(rejectionFor))];
  p.client.getGpu = async () => gpuSnapshot(true);
  await p.tickDistributedQueueCore();
  assert.ok(stored().plans[0].jobs.every(job => job.status === 'unknown' && !job.admissionRejection));
  assert.equal(stored().plans[0].remoteAcceptedJobCount ?? 0, 0);
  const tasks = plan.jobs.map(job => ({
    commandId: job.commandId, projectId, workerId: job.workerId, gpuId: job.gpuId, runKey: job.runKey,
    workflowId: plan.id, planFile: plan.planFile, planRevision: plan.revision, planJobCount: plan.planJobCount,
    codeFingerprint: plan.codeFingerprint, experimentIndex: job.index, case: job.case, seed: job.seed,
    globalJobId: job.globalJobId, resultPathPolicy: 'declared', outputDir: job.outputDir, collectionResultCsv: job.collectionResultCsv,
    command: job.command, workingDirectory: job.workingDirectory, outputs: job.outputs,
    observation: { lifecycleProtocol: 2, executionContract: 'declared-command-v1', observedManagedWindow: true,
      commandId: job.commandId, projectId, workerId: job.workerId, observedAt: new Date().toISOString(),
      tmux: { windowId: '@' + job.index, paneId: '%' + job.index, phase: 'running', dead: true, exitCode: 1 } },
  }));
  p.readWorkerTaskSnapshotBatch = async () => [snapshot(tasks)];
  await p.tickDistributedQueueCore();
  const recovered = stored().plans[0];
  assert.equal(recovered.remoteAcceptedJobCount, 2);
  assert.equal(recovered.recoveryMissingCount, 0);
  assert.ok(recovered.jobs.every(job => job.status === 'failed' && job.trustedTerminalProof?.exactPane && !job.admissionRejection));
  const reloaded = (await p.loadDistributedQueue()).plans[0];
  assert.ok(reloaded.jobs.every(job => job.status === 'failed'));
  assert.deepEqual(reloaded.jobs.map(job => job.commandId), ids);
  assert.equal(receipts.length, 0);
});

test('protocol 2 acknowledgement and plain HTTP failures stay unknown; exact busy rejection returns to local pending', async () => {
  for (const kind of ['ack', 'http', 'busy']) {
    const { p, stored } = fixture();
    const sent = [];
    p.sendDistributedJob = async (plan, job, workerId, gpuId, commandId) => {
      sent.push(commandId);
      if (kind === 'ack') return { lifecycleProtocol: 2, status: 'unknown', commandId };
      if (kind === 'http') throw Error('Worker Agent HTTP 500: FORMAL_JOB_CONFLICT');
      return { ...rejectionFor({ ...job, commandId, workerId, gpuId }),
        reason: 'gpu_busy', status: 'pending', neverStartedEvidence: undefined };
    };
    await p.tickDistributedQueueCore();
    assert.equal(new Set(sent).size, 2);
    assert.ok(stored().plans[0].jobs.every(job => job.status === (kind === 'busy' ? 'pending' : 'unknown')));
    assert.ok(stored().plans[0].jobs.every(job => !job.admissionRejection));
    if (kind === 'busy') {
      assert.ok(stored().plans[0].jobs.every(job => !job.commandId && !job.workerId && !job.startIntent));
    } else {
      await p.tickDistributedQueueCore();
      assert.equal(sent.length, 2);
      assert.deepEqual(stored().plans[0].jobs.map(job => job.commandId), sent);
    }
  }
});
