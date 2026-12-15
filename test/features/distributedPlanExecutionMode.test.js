const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const Queue = require('../../dist/features/DistributedPlanQueue');
const PlanExecutionMode = require('../../dist/features/PlanExecutionMode');
const PlanBuilder = require('../../dist/features/PlanBuilder');
const Policy = require('../../dist/features/DistributedSchedulingPolicy');
const ts = require('typescript');
const source = fs.readFileSync(require.resolve('../../dist/extension/legacy'), 'utf8');
const sourceAst = ts.createSourceFile('legacy.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mode-project-'));
function method(start, end, scope = {}) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from);
  const members=[];
  function visit(node){
    if(ts.isMethodDeclaration(node)&&node.getStart(sourceAst)>=from&&node.getStart(sourceAst)<to) members.push(node.getText(sourceAst));
    else ts.forEachChild(node,visit);
  }
  visit(sourceAst);assert.ok(members.length,'extract actual complete production methods');
  return vm.runInNewContext('({' + members.join(',\n') + '})', {
    ...require('../_helpers/nativeHostScope'),
    PlanExecutionMode, DistributedPlanQueue: Queue, PlanBuilder_1: PlanBuilder,
    PlanCodeScopeHost: require("../../dist/extension/PlanCodeScopeHost"),
    GpuQuotaScheduling: require("../../dist/features/GpuQuotaScheduling"), AgentTmuxPolicy_1:require("../../dist/tunnel/AgentTmuxPolicy"),
    WorkflowBinding: require('../../dist/features/WorkflowWorkspaceBinding'),
    PlanCleanupEvidence_1: require('../../dist/features/PlanCleanupEvidence'), ProjectStatePaths_1: { ...require('../../dist/features/ProjectStatePaths'), ensureProjectSnapshotMigrated: async () => 'present' }, path,
    submissionLeaseContext: new (require('node:async_hooks').AsyncLocalStorage)(),
    SyncResolution_1: require('../../dist/features/SyncResolution'),
    fs: { readFile: async () => 'plan_id: stable-mode-plan\n' },
    workspaceRoot: () => root, makeOpId: () => 'distributed-plan-mode',
    operationResultPlanFile: body => body.planFile, planValidationFromResult: result => result.validation,
    DistributedSchedulingPolicy: { schedulingMode: value => value || 'local_idle' },
    durableCodeProofRequestFields: () => ({}), safeWorkspacePlanPath: (_, file) => file,
    planDirSafe: () => 'experiments/plans', ...scope,
  });
}
function modeJob(mode = 'train') {
  return { index: 0, case: 'case', seed: 42, outputDir: 'work/job',
    command: 'python run.py --mode ' + mode, workingDirectory: '.', outputs: ['work/job'] };
}
function host(queue = Queue.emptyDistributedQueue()) {
  const owner = { queue, distributedQueueGeneration: 0, context: { globalStorageUri: { fsPath: 'C:/storage' } },
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true,
    sent:[],lastWorkerTaskSnapshots:new Map([[root+'\u0000worker',{capabilities:{taskLifecycle:2}}]]),
    lastCodeSyncState: { fingerprint: 'code', workerVersions: { worker: {
      fingerprint: 'code', files: ['run.py'], codeSyncProofId: 'a'.repeat(64), codeSyncProofRuntimeGeneration: 'a|r|p',
    } } },
    lastWorkerProbes: { worker: { status: 'ok', capabilities: { agentVersion: 'a', endpoints: {
      taskLifecycle: 2, declaredCommand: 1, transferAdmission: 1, taskManualShell: 1, declaredJobPaths: true,
      formalJobIdentityEnv: 1, taskShellEnvironment: 1, projectManagedValidation: 1, gpuQuotaScheduling: 1,
      gpuMemoryBudgetScheduling: 1 }, actionEndpoints: { 'register-code-sync-proof': true } } } },
    bindDeclaredBranchSource() {}, ensureDispatchHandoffForSendLocal() {}, assertDispatchHandoffSendAllowedLocal() {},
    markDispatchHandoffTransmissionLocal() {}, observeDispatchHandoffTransportLocal() {},
    assertPendingTransfersOutsideTaskPaths() {}, assertArtifactSyncPathsIdle() {},
    workerActionTargets: () => [{ id: 'worker', condaEnv: 'env' }], enabledWorkerConfigs: () => [],
    schedulerSettings: () => ({}), loadDistributedQueue: async () => owner.queue,
    saveDistributedQueue: async (_, value) => { owner.queue = value; }, postState() {},
    withRemoteActionResource: (_, __, ___, work) => work(),
    client: { postWorkerAction: async (_, __, request) => {owner.sent.push(request);return request;} },
  };
  owner.commitIsolatedEnqueueLocal = method('async commitIsolatedEnqueueLocal(', 'async promoteIsolatedDispatchLocal(').commitIsolatedEnqueueLocal;
  // 块C：真实 enqueue 落盘窄溯源；纯法身提取（同 commitIsolatedEnqueueLocal 口径），无副作用。
  Object.assign(owner, method('stripGitUrlCredentials(', 'async confirmPlanBatchRunSubmission('));
  owner.unifiedDomainState = () => ({ active: false, blocked: "" }); // 块B：夹具根未登记 → 既有单机发送路径
  return owner;
}
for (const mode of ['train', 'test', 'train_test']) test('validated mode survives persistence, native dispatch and reviewed requeue: ' + mode, async () => {
  const owner = host();
  const enqueue = method('async enqueueDistributedPlan(', 'detachStaleDistributedTick(');
  const declared = modeJob(mode);
  await enqueue.enqueueDistributedPlan.call(owner, { planFile: 'experiments/plans/mode.yaml', planRevision: 'rev' },
    { validation: { jobs: [{ index: 0, name: 'case', command: declared.command, working_dir: declared.workingDirectory,
      outputs: declared.outputs, output_dir: declared.outputDir, result_csv: 'tmp/result/job.csv' }] } }, true);
  owner.queue = JSON.parse(JSON.stringify(owner.queue));
  let plan = owner.queue.plans[0], job = plan.jobs[0];
  assert.equal(job.command, declared.command);
  assert.equal(job.lifecycleProtocol, 2);
  assert.equal(plan.stablePlanId, 'stable-mode-plan');
  assert.equal(plan.overwriteExisting, false, 'formal dispatch never forwards a delete/overwrite flag');
  const send = method('async sendDistributedJob(', 'async tickDistributedQueueCore(').sendDistributedJob;
  const ack = await send.call(owner, plan, job, 'worker', '0', 'command');
  assert.equal(ack.status,'unknown');assert.equal(ack.lifecycleProtocol,2);
  const request=owner.sent[0];assert.ok(request);
  assert.equal(request.command, declared.command);
  assert.equal(request.workingDirectory, declared.workingDirectory);
  assert.deepEqual(request.outputs, declared.outputs);
  assert.equal(request.mode, undefined);
  assert.equal(request.executionMode, undefined);
  assert.equal(request.options.mode, undefined);
  Object.assign(job, { commandId: request.commandId, workerId: 'worker' });
  job.status = 'failed';
  job.cleanup={state:'deleted',operationId:'reviewed-delete',pendingNodes:[],completedTargets:['worker:/fixture/work/job']};
  job.outputRetiredAt=new Date().toISOString();
  owner.queue=Queue.retryVerifiedJob(owner.queue,plan.id,0,'reviewed-command');
  const requeued=owner.queue.plans[0].jobs[0];
  assert.equal(owner.queue.plans[0].id,plan.id);assert.equal(requeued.index,job.index);
  assert.equal(requeued.command, declared.command);
  assert.equal(requeued.attempt, 0);
  assert.equal(requeued.outputDir, job.outputDir);
  assert.equal(requeued.history.at(-1).commandId, 'command');
  assert.equal((await send.call(owner,owner.queue.plans[0],requeued,'worker','0','reviewed-command')).status,'unknown');
  assert.equal(owner.sent[1].command, declared.command);
  assert.equal(owner.sent[1].commandId, 'reviewed-command');
  assert.equal(owner.sent.length, 2);
  const task = { ...request, commandId: 'command', runKey: 'command', workerId: 'worker', status: 'running',
    observation:{executionContract:"declared-command-v1",observedManagedWindow:true,lifecycleProtocol:2,commandId:'command',projectId:request.projectId,workerId:'worker',tmux:{dead:false,phase:'running',windowId:'@1',paneId:'%1'}} };
  const now = Date.now(), at = new Date(now).toISOString();
  const restored = Queue.mergeDurableWorkerSnapshots(Queue.emptyDistributedQueue(), [{ workerId: 'worker',
    generatedAt: at, fetchedAt: at, capabilities: { taskLifecycle:2,durablePlanQueue: true, schemaVersion: 1 }, tasks: [{...task,observation:{...task.observation,observedAt:at}}] }], request.projectId, now);
  assert.equal(restored.plans[0].jobs[0].command, declared.command);
  assert.equal(restored.plans[0].jobs[0].commandId, 'command');
  assert.equal(restored.plans[0].jobs[0].status, 'running');
});
test('final send refuses missing declared, GPU and configured card protocols before any transport', async () => {
  const owner = host(), endpoints = owner.lastWorkerProbes.worker.capabilities.endpoints;
  owner.taskLifecycleProtocol = 2;
  owner.submissionWorkerProbes = async () => owner.lastWorkerProbes;
  const send = method('async sendDistributedJob(', 'async tickDistributedQueueCore(').sendDistributedJob;
  const attempt = (code, extra = {}) => assert.rejects(send.call(owner, {resultPathPolicy:'declared'},
    {...modeJob(), lifecycleProtocol:2, ...extra}, 'worker', '0', 'command'), error =>
      error.dispatchNotSent === true && error.message.includes(code));
  for (const [key, value] of Object.entries(endpoints)) {
    delete endpoints[key];
    await attempt(key === 'gpuQuotaScheduling' ? 'GPU_QUOTA_PROTOCOL_REQUIRED' : 'WORKER_PROTOCOL_INCOMPATIBLE');
    endpoints[key] = value;
  }
  await attempt('MULTI_GPU_PROTOCOL_REQUIRED', {gpuIds:['0','1']});
  owner.enabledWorkerConfigs = () => [{id:'worker',gpuCardOverrides:{0:{gpuJobsPerCard:2}},gpuMaxConcurrentCards:0}];
  await attempt('GPU_CARD_QUOTA_PROTOCOL_REQUIRED');
  endpoints.gpuCardQuotaScheduling = 1;
  await attempt('GPU_CARD_LIMIT_PROTOCOL_REQUIRED');
  assert.deepEqual(owner.sent, []);
});

test('missing declaration never reaches Worker; changed PLAN cannot restore an old mode', async () => {
  const owner = host();
  const send = method('async sendDistributedJob(', 'async tickDistributedQueueCore(').sendDistributedJob;
  owner.client.postWorkerAction = () => { throw new Error('must not dispatch'); };
  await assert.rejects(send.call(owner, {resultPathPolicy:'declared'}, {lifecycleProtocol:2,outputDir:'work/job'}, 'worker', '0', 'command'), /HISTORICAL_TASK_UNSUPPORTED/);
  const text = 'mode: train\r\n';
  const revision = crypto.createHash('sha256').update(text).digest('hex');
  assert.equal(PlanExecutionMode.modeFromMatchingPlan(revision, text, 'train'), 'train');
  assert.equal(PlanExecutionMode.modeFromMatchingPlan(revision, 'mode: test\n', 'test'), undefined);
});
test('loading legacy queues never infers mode or restarts active receipts from a PLAN', async () => {
  const text = 'suite: mode\nmode: train\nbase_config: configs/base.yaml\nseeds: [42]\ncases:\n  - case: case\n';
  const revision = crypto.createHash('sha256').update(text).digest('hex');
  const queue = Queue.enqueuePlan(Queue.emptyDistributedQueue(), { planFile: 'experiments/plans/mode.yaml', revision,
    codeFingerprint: 'code', jobs: [modeJob()] }, 'run');
  delete queue.plans[0].resultPathPolicy;
  delete queue.plans[0].jobs[0].lifecycleProtocol;
  delete queue.plans[0].jobs[0].command;
  Object.assign(queue.plans[0].jobs[0], {attempt:1,outputDir:'work/job/attempts/run'});
  Object.assign(queue.plans[0].jobs[0], { status: 'running', workerId: 'worker', commandId: 'active', actualExecutionMode: 'train_test' });
  const original = JSON.stringify(queue), owner = host(queue);
  const load = method('async loadDistributedQueue(', 'async withQueueWriteResource(', {
    fs: { readFile: async file => file.endsWith('.json') ? original : text },
  }).loadDistributedQueue;
  const restored = await load.call(owner, root);
  assert.equal(restored.plans[0].executionMode, undefined);
  assert.equal(restored.plans[0].jobs[0].actualExecutionMode, 'train_test');
  assert.deepEqual(JSON.parse(JSON.stringify(restored.plans[0].jobs)), JSON.parse(original).plans[0].jobs);
  assert.equal(original, JSON.stringify(queue));
  // A changed PLAN must fence only new work, retaining the original running receipt.
  const missing = method('async loadDistributedQueue(', 'async withQueueWriteResource(', {
    fs: { readFile: async file => file.endsWith('.json') ? original : text.replace('mode: train', 'mode: test') },
  }).loadDistributedQueue;
  const unverified = await missing.call(host(queue), root);
  assert.equal(unverified.plans[0].executionMode, undefined);
  assert.equal(unverified.plans[0].jobs[0].commandId, 'active');
  assert.equal(unverified.plans[0].jobs[0].status, 'running');
  unverified.plans[0].schedulingMode = 'server_prequeue';
  unverified.plans[0].jobs.push({ index: 1, case: 'case', seed: 43, attempt: 1, status: 'pending', outputDir: 'work/other' });
  assert.equal(Queue.allocateAvailable(unverified, [{ workerId: 'other', idleGpuIds: ['0'], online: true, codeFingerprint: 'code' }]).dispatches.length, 0);
  assert.equal(Policy.allocateServerPrequeue(unverified, [{ workerId: 'other', online: true, codeFingerprint: 'code', weight: 1 }]).dispatches.length, 0);
  assert.equal(Queue.pinnedRetryPlanAllowed(unverified.plans[0]), false);
  assert.equal(Queue.hostedRetryCandidates(unverified.plans[0]).length, 0);
  const invalidText = text.replace('mode: train', 'mode: invalid');
  const invalidQueue = JSON.parse(original);
  invalidQueue.plans[0].revision = crypto.createHash('sha256').update(invalidText).digest('hex');
  const invalidLoad = method('async loadDistributedQueue(', 'async withQueueWriteResource(', {
    fs: { readFile: async file => file.endsWith('.json') ? JSON.stringify(invalidQueue) : invalidText },
  }).loadDistributedQueue;
  const invalid = await invalidLoad.call(host(invalidQueue), root);
  assert.equal(invalid.plans[0].executionMode, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(invalid.plans[0].jobs)), invalidQueue.plans[0].jobs);
});
test('formal resource failure keeps validated train mode and blocks rerun over failed output', () => {
  const now = Date.now(), at = new Date(now).toISOString(), projectId = 'project';
  let queue = Queue.enqueuePlan(Queue.emptyDistributedQueue(), { projectId, planFile: 'plans/train.yaml', revision: 'rev',
    executionMode: 'train', codeFingerprint: 'code', jobs: [modeJob()] }, 'run', at);
  const job = queue.plans[0].jobs[0]; Object.assign(job, { status: 'failed', workerId: 'worker', commandId: 'old', runKey: 'old',
    error: 'CUDA out of memory', finishedAt: at, trustedTerminalStatus: 'failed' });
  const task = { projectId, planFile: 'plans/train.yaml', planRevision: 'rev', codeFingerprint: 'code', workflowId: 'run',
    experimentIndex: 0, case: 'case', seed: 42, attempt: 0, resultPathPolicy:'declared',globalJobId:'run:0', outputDir: job.outputDir, commandId: 'old', runKey: 'old',
    workerId: 'worker', planJobCount: 1, status: 'failed', finishedAt: at, error: job.error };
  const snapshot = n => [{ workerId: 'worker', generatedAt: new Date(n).toISOString(), fetchedAt: new Date(n).toISOString(),
    capabilities: { durablePlanQueue: true, schemaVersion: 1 }, tasks: [task] }];
  queue = Queue.scheduleAutomaticJobRetries(queue, snapshot(now), projectId, { now, makeAttemptId: () => 'auto-attempt' });
  queue = Queue.scheduleAutomaticJobRetries(queue, snapshot(now + 30000), projectId, { now: now + 30000, makeAttemptId: () => 'auto-attempt' });
  assert.equal(queue.plans[0].executionMode, 'train'); assert.equal(queue.plans[0].jobs[0].attempt, 0);
  assert.equal(queue.plans[0].jobs[0].command, modeJob().command);
  assert.equal(queue.plans[0].jobs[0].automaticRetry,undefined,'native jobs never create automatic attempts or implicit cleanup');
  assert.equal(queue.plans[0].jobs[0].status,'failed');
  assert.equal(queue.plans[0].jobs[0].commandId,"old","failed protocol-2 command must not be replayed");
  const reassigned = Queue.allocateAvailable(queue, [{ workerId: 'other', idleGpuIds: ['0'], online: true, codeFingerprint: 'code' }]);
  assert.equal(reassigned.dispatches.length, 0); assert.equal(reassigned.queue.plans[0].executionMode, 'train');
});
test('historical training recovery receipts and changed proof identities cannot resurrect a completed job', () => {
  const now = Date.now(), at = new Date(now).toISOString(), projectId = 'project';
  const queue = Queue.enqueuePlan(Queue.emptyDistributedQueue(), { projectId, planFile: 'plans/train.yaml', revision: 'rev',
    executionMode: 'train', codeFingerprint: 'code', jobs: [modeJob()] }, 'run', at);
  delete queue.plans[0].resultPathPolicy;
  Object.assign(queue.plans[0].jobs[0],{attempt:1,outputDir:'work/job/attempts/run'});
  const plan = queue.plans[0], job = plan.jobs[0];
  Object.assign(job, { status: 'failed', trustedTerminalStatus: 'failed', workerId: 'worker', commandId: 'command', runKey: 'command' });
  const task = { projectId, planFile: plan.planFile, planRevision: 'rev', codeFingerprint: 'code', workflowId: 'run',
    experimentIndex: 0, case: 'case', seed: 42, attempt: 1, outputDir: job.outputDir, commandId: 'command', runKey: 'command',
    workerId: 'worker', planJobCount: 1, enqueuedAt: at, status: 'completed', executionMode: 'train', mode: 'train', finishedAt: at, error: '',
    originalExecution: { status: 'failed', exitCode: 1, mode: 'train_test', error: 'Validation-only tuning cannot access test patients' },
    trainingRecovery: { kind: 'validation_adapter_checkpoint', projectId, planFile: plan.planFile, planRevision: 'rev', codeFingerprint: 'code',
      workflowId: 'run', experimentIndex: 0, case: 'case', seed: 42, attempt: 1, outputDir: job.outputDir, commandId: 'command',
      workerId: 'worker', confirmedAt: at, metricSplit: 'val', checkpointPath: job.outputDir + '/best_model.pth',
      sha256: Object.fromEntries(['best_model.pth', 'config.yaml', 'config_snapshot.yaml', 'metrics_summary.csv', 'artifact_manifest.json',
        'checkpoint_manifest.json'].map(name => [job.outputDir + '/' + name, 'a'.repeat(64)])) } };
  const merge = receipt => Queue.mergeDurableWorkerSnapshots(queue, [{ workerId: 'worker', generatedAt: at, fetchedAt: at,
    capabilities: { taskLifecycle: 2, durablePlanQueue: true, schemaVersion: 1 }, tasks: [receipt] }], projectId, now);
  const recovered = merge(task).plans[0].jobs[0];
  assert.notEqual(recovered.status, 'completed');assert.notEqual(recovered.trustedTerminalStatus,'completed');
  assert.equal(recovered.commandId,'command');assert.equal(recovered.attempt,1);assert.equal(recovered.outputDir,job.outputDir);
  for (const changed of [{ seed: 44 }, { outputDir: 'other/attempt' }, { confirmedAt: undefined }, { metricSplit: 'test' }])
    assert.notEqual(merge({ ...task, trainingRecovery: { ...task.trainingRecovery, ...changed } }).plans[0].jobs[0].status, 'completed');
  assert.equal(queue.plans[0].jobs[0].status, 'failed');
});
test('legacy recovery reports cannot replace stored failure evidence even after a lost Host receipt', () => {
  const now = Date.now(), at = new Date(now).toISOString(), projectId = 'project';
  const queue = Queue.enqueuePlan(Queue.emptyDistributedQueue(), { projectId, planFile: 'plans/train.yaml', revision: 'rev',
    executionMode: 'train', codeFingerprint: 'code', jobs: [modeJob()] }, 'run', at);
  delete queue.plans[0].resultPathPolicy;
  delete queue.plans[0].jobs[0].lifecycleProtocol;
  Object.assign(queue.plans[0].jobs[0],{attempt:1,outputDir:'work/job/attempts/run'});
  const plan = queue.plans[0], job = plan.jobs[0];
  Object.assign(job, { status: 'failed', trustedTerminalStatus: 'failed', workerId: 'worker', commandId: 'command', runKey: 'command' });
  Object.assign(job, { actualExecutionMode: 'train_test', exitCode: 1 });
  const task = { projectId, planFile: plan.planFile, planRevision: 'rev', codeFingerprint: 'code', workflowId: 'run',
    experimentIndex: 0, case: 'case', seed: 42, attempt: 1, outputDir: job.outputDir, commandId: 'command', runKey: 'command',
    workerId: 'worker', planJobCount: 1, enqueuedAt: at, status: 'completed', executionMode: 'train', mode: 'train', finishedAt: at, error: '',
    originalExecution: { status: 'failed', exitCode: 1, mode: 'train_test', error: 'Validation-only tuning cannot access test patients' },
    trainingRecovery: { kind: 'validation_adapter_checkpoint', projectId, planFile: plan.planFile, planRevision: 'rev', codeFingerprint: 'code',
      workflowId: 'run', experimentIndex: 0, case: 'case', seed: 42, attempt: 1, outputDir: job.outputDir, commandId: 'command',
      workerId: 'worker', confirmedAt: at, metricSplit: 'val', checkpointPath: job.outputDir + '/best_model.pth',
      sha256: Object.fromEntries(['best_model.pth', 'config.yaml', 'config_snapshot.yaml', 'metrics_summary.csv', 'artifact_manifest.json',
        'checkpoint_manifest.json'].map(name => [job.outputDir + '/' + name, 'a'.repeat(64)])) } };
  const merge = receipt => Queue.mergeDurableWorkerSnapshots(queue, [{ workerId: 'worker', generatedAt: at, fetchedAt: at,
    capabilities: { durablePlanQueue: true, schemaVersion: 1 }, tasks: [receipt] }], projectId, now);
  const recovered = merge(task).plans[0].jobs[0];
  assert.equal(recovered.status, 'failed');
  assert.equal(recovered.trustedTerminalStatus, 'failed');
  assert.equal(recovered.actualExecutionMode, 'train_test');
  assert.equal(recovered.exitCode, 1);
  assert.equal(recovered.trainingRecovery, undefined);
  assert.equal(recovered.commandId,'command');assert.equal(recovered.attempt,1);assert.equal(recovered.outputDir,job.outputDir);
  for (const changed of [{ seed: 44 }, { outputDir: 'other/attempt' }, { confirmedAt: undefined }, { metricSplit: 'test' }])
    assert.notEqual(merge({ ...task, trainingRecovery: { ...task.trainingRecovery, ...changed } }).plans[0].jobs[0].status, 'completed');
  assert.equal(queue.plans[0].jobs[0].status, 'failed');
});
test('historical retries are rejected before confirmation, dispatch or queue mutation', async () => {
  const legacyMethod = require('../_helpers/legacyMethod');
  const methods = ['retryDistributedJobFromUi', 'retryExactTaskFromUi'].map(name => legacyMethod(source, name + '('));
  const retry = vm.runInNewContext('({' + methods.join(',\n') + '})', {
    Invocation_1: require('../../dist/mcp/Invocation'), workspaceRoot: () => root,
    vscode: { window: { showWarningMessage: () => assert.fail('unexpected confirmation') } },
  });
  for (const [scenario, reason] of [
    ['changed-command', /原任务身份或终态未核实/], ['old-protocol', /TASK_FORMAT_UNSUPPORTED/],
    ['missing-command', /TASK_FORMAT_UNSUPPORTED/], ['historical-path', /HISTORICAL_ATTEMPT_READ_ONLY/],
  ]) {
    const queue = Queue.enqueuePlan(Queue.emptyDistributedQueue(), { projectId: 'project', planFile: 'plans/train.yaml',
      revision: 'rev', codeFingerprint: 'code', jobs: [modeJob()] }, 'run');
    const plan = queue.plans[0], job = plan.jobs[0];
    delete plan.resultPathPolicy;
    if (scenario === 'old-protocol') delete job.lifecycleProtocol;
    if (scenario === 'missing-command') delete job.command;
    Object.assign(job, { attempt: 1, outputDir: 'work/job/attempts/run', status: 'failed',
      workerId: 'worker', commandId: 'command', runKey: 'command', actualExecutionMode: 'train_test' });
    const before = JSON.stringify(queue), owner = host(queue);
    owner.saveDistributedQueue = async () => assert.fail('unexpected queue write');
    Object.assign(owner, retry);
    await assert.rejects(owner.retryDistributedJobFromUi({ planId: 'run', jobIndex: 0,
      runtimeAnomalyRerun: scenario === 'historical-path',
      commandId: scenario === 'changed-command' ? 'other' : 'command' }), reason);
    assert.equal(owner.sent.length, 0);
    assert.equal(JSON.stringify(queue), before);
  }
});
test('isolated Worker modes and reviewed training recovery reject unsafe evidence', () => {
  const proc = spawnSync('python', ['-B', '-X', 'utf8', path.join(__dirname, 'distributedPlanExecutionMode.fixture.py')],
    { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  assert.deepEqual(JSON.parse(proc.stdout), { modes: ['train', 'test', 'train_test'], recovery: 'verified', rejected: 14 });
});
