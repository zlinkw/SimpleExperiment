const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const { readPlanMatrix } = require('../../src/mcp/query/Plans.ts');
const { selectResearchJobs } = require('../../src/features/ResearchRunSelection.ts');
const queue = require('../../src/features/DistributedPlanQueue.ts');
const rounds = require('../../src/features/ResearchRounds.ts');
const paths = require('../../src/features/ProjectStatePaths.ts');
const { mcpInvocation } = require('../../src/mcp/Invocation.ts');
const { verifyResearchCodeBinding } = require('../../src/features/ResearchCodeBinding.ts');
const { runGitCommand } = require('../../src/project/GitIdentityProbe.ts');

test('selected PLAN rows reach the actual queue with original commands and separate outputs', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-run-b64-'));
  const planFile = path.join(root, 'plan.yaml');
  fs.writeFileSync(planFile, 'command: python train.py --seed {matrix.seed} --weights weights/{matrix.weight}.pt\nmatrix:\n  seed: [0, 1]\n  weight: [w0, w1]\n', 'utf8');
  const git = (...args) => { const result = runGitCommand(root, args); assert.equal(result.code, 0, result.stderr); return result.stdout.trim(); };
  git('init'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
  git('add', 'plan.yaml'); git('commit', '-m', 'base');
  const base = git('rev-parse', 'HEAD');
  git('switch', '-c', 'a'); fs.writeFileSync(path.join(root, 'a.txt'), 'A1', 'utf8'); git('add', 'a.txt'); git('commit', '-m', 'A1');
  const a1 = git('rev-parse', 'HEAD');
  git('switch', '-c', 'b', base); fs.writeFileSync(path.join(root, 'b.txt'), 'B1', 'utf8'); git('add', 'b.txt'); git('commit', '-m', 'B1');
  const b1 = git('rev-parse', 'HEAD');
  git('switch', 'a'); git('merge', '--no-ff', 'b', '-m', 'combined');
  const combined = git('rev-parse', 'HEAD');
  const binding = { branchRoot: root, commit: combined, baselineCommit: base, sources: [{ nodeId: 'A', commit: a1 }, { nodeId: 'B', commit: b1 }] };
  verifyResearchCodeBinding(root, { sources: ['A', 'B'] }, binding);
  const matrix = readPlanMatrix(planFile, true);
  const node = { selections: [0, 3].map(index => ({ planFile: 'plan.yaml', index,
    parameters: matrix.preview.combinations[index], identity: matrix.identities[index] })) };
  const produced = require('node:child_process').spawnSync('python', ['-X', 'utf8', path.join(__dirname, 'researchRunB64.fixture.py'), root],
    { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(produced.status, 0, produced.stderr);
  const jobs = JSON.parse(produced.stdout);
  const selected = selectResearchJobs(node, 'plan.yaml', planFile, { jobs, existing: [], execution_mode: 'declared' });
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let declaration;
  (function visit(item) { if (ts.isMethodDeclaration(item) && item.name.getText(ast) === 'enqueueDistributedPlan') declaration = item.getText(ast); ts.forEachChild(item, visit); })(ast);
  assert.ok(declaration);
  const code = ts.transpileModule(`class Subject { ${declaration} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let leaseChecks = 0;
  const enqueue = new Function('WorkflowBinding', 'workspaceRoot', 'planValidationFromResult', 'operationResultPlanFile',
    'makeOpId', 'DistributedPlanQueue', 'DistributedSchedulingPolicy', 'cleanupStablePlanId', 'fs', 'path', 'submissionLeaseContext',
    `${code}; return Subject.prototype.enqueueDistributedPlan;`)(
    { bindWorkflowWorkspace: () => ({}), assertWorkflowWorkspace: () => {} }, () => root, value => value.validation,
    body => body.planFile, () => 'flow', queue, { schedulingMode: value => value }, () => 'stable',
    { readFile: async () => 'plan_id: example' }, path, { getStore: () => ({ lease: { assertHeld: async () => { leaseChecks++; } } }) });
  let saved = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: 'source.yaml', revision: 'source-rev', codeFingerprint: 'source-code',
    jobs: [{ index: 0, case: 'source', command: 'python source.py', workingDirectory: '.', outputs: [], outputDir: 'work/source' }] }, 'source-flow');
  saved.plans[0].jobs[0].status = 'running';
  const host = { taskLifecycleProtocol: 2, workerActionTargets: () => [{ id: 'worker' }],
    submissionWorkerProbes: async () => ({ worker: { capabilities: { endpoints: { declaredCommand: 1, declaredJobPaths: true,
      formalJobIdentityEnv: 1, taskShellEnvironment: 1, taskManualShell: 1, projectManagedValidation: 1 } } } }),
    lastCodeSyncState: { fingerprint: 'code' }, loadDistributedQueue: async () => saved,
    assertPlanSubmissionWorkers: async () => {}, queueGitProvenance: value => value,
    saveDistributedQueue: async (_root, value) => { saved = value; }, commitIsolatedEnqueueLocal: async () => {}, postState: () => {} };
  assert.equal((await enqueue.call(host, { planFile: 'plan.yaml', planRevision: 'rev', researchSelectedLocal: true,
    gitProvenance: { localCommit: combined, branch: 'a', dirty: false } }, { validation: selected }, true)).enqueued, true);
  assert.ok(leaseChecks > 0);
  assert.equal(saved.plans[0].jobs[0].status, 'running');
  assert.equal(saved.plans[1].fullPlanJobCount, 4);
  assert.equal(saved.plans[1].planJobCount, 2);
  assert.equal(queue.distributedPlanRecoveryMissingCount(saved.plans[1]), 0);
  assert.deepEqual(saved.plans[1].jobs.map(job => [job.index, job.seed, job.command, job.outputDir]),
    [[0, 0, 'python train.py --seed 0 --weights weights/w0.pt', 'work/0-w0'], [3, 1, 'python train.py --seed 1 --weights weights/w1.pt', 'work/1-w1']]);
  let dispatchDeclaration;
  (function visit(item) { if (ts.isMethodDeclaration(item) && item.name.getText(ast) === 'sendDistributedJob') dispatchDeclaration = item.getText(ast); ts.forEachChild(item, visit); })(ast);
  assert.ok(dispatchDeclaration);
  const dispatchCode = ts.transpileModule(`class Subject { ${dispatchDeclaration} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const dispatch = new Function('workspaceRoot', 'DistributedPlanQueue', 'GpuQuotaScheduling', 'vscode', 'AgentTmuxPolicy_1',
    'durableCodeProofRequestFields', 'DistributedSchedulingPolicy', `${dispatchCode}; return Subject.prototype.sendDistributedJob;`)(
    () => root, queue, { quotaSettings: () => ({}) }, { workspace: { getConfiguration: () => ({}) } },
    { normalizeRemoteTmuxSessionPrefix: value => value }, () => ({ codeSyncProofId: 'proof' }), { schedulingMode: value => value });
  const sent = [], endpoints = { declaredCommand: 1, transferAdmission: 1, declaredJobPaths: true, formalJobIdentityEnv: 1, taskShellEnvironment: 1, taskManualShell: 1,
    projectManagedValidation: 1, gpuQuotaScheduling: 1, gpuMemoryBudgetScheduling: 1 };
  const dispatchHost = { captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, distributedQueueGeneration: 1,
    client: { postWorkerAction: async (_worker, _action, request) => { sent.push(request); } }, unifiedDomainState: () => ({ active: false }), taskLifecycleProtocol: 2,
    submissionWorkerProbes: async () => ({ worker: { capabilities: { agentVersion: '1', runtimeVersion: '1', pluginVersion: '1', endpoints, actionEndpoints: { 'register-code-sync-proof': true } } } }),
    lastWorkerProbes: { worker: { capabilities: { actionEndpoints: { 'register-code-sync-proof': true } } } },
    lastCodeSyncState: { workerVersions: { worker: { fingerprint: 'code', files: [], codeSyncProofId: 'a'.repeat(64), codeSyncProofRuntimeGeneration: '1|1|1' } } },
    workerActionTargets: () => [{ id: 'worker', condaEnv: 'research' }], enabledWorkerConfigs: () => [{ id: 'worker' }],
    schedulerSettings: () => ({}), ensureDispatchHandoffForSendLocal: () => false, assertDispatchHandoffSendAllowedLocal() {},
    markDispatchHandoffTransmissionLocal() {}, observeDispatchHandoffTransportLocal() {}, assertArtifactSyncPathsIdle() {},
    withRemoteActionResource: async (_worker, _action, _request, fn) => fn(), assertPendingTransfersOutsideTaskPaths: async () => {},
    lastWorkerTaskSnapshots: new Map([[`${root}\u0000worker`, { capabilities: { taskLifecycle: 2 } }]]),
    planCleanupHosts: new Map([[root, { conflictingPath: () => undefined }]]) };
  for (const job of saved.plans[1].jobs) await dispatch.call(dispatchHost, saved.plans[1], job, 'worker', '0', `cmd-${job.index}`);
  assert.deepEqual(sent.map(row => [row.command, row.outputDir]), [
    ['python train.py --seed 0 --weights weights/w0.pt', 'work/0-w0'],
    ['python train.py --seed 1 --weights weights/w1.pt', 'work/1-w1']
  ]);
  fs.writeFileSync(path.join(root, 'a.txt'), 'A2', 'utf8'); git('add', 'a.txt'); git('commit', '-m', 'A2');
  assert.equal(saved.plans[1].jobs[0].command, 'python train.py --seed 0 --weights weights/w0.pt');
  assert.equal(saved.plans[1].gitProvenance.localCommit, combined);
  assert.doesNotThrow(() => verifyResearchCodeBinding(root, { sources: ['A', 'B'] }, binding));
  assert.throws(() => selectResearchJobs(node, 'plan.yaml', planFile, { jobs: jobs.map(job => job.index === 3 ? { ...job, matrix: { seed: 1, weight: 'w0' } } : job), existing: [] }), /参数/);
});

test('SDK request uses the same node service and stable identity prevents redispatch', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { ProjectMcpOperations } = require('../../src/mcp/ProjectOperations.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { AUTHORIZATION_KEY, createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-service-b64-'));
  const project = queue.canonicalProjectId(root), file = paths.projectStateFile(root, 'simple-experiment', 'research-rounds', 'rounds.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(path.join(root, 'plan.yaml'), 'command: train\nmatrix:\n  seed: [0, 1]\n', 'utf8');
  let state = await rounds.changeResearchRounds(file, project, { revision: 0, action: 'createRound', name: 'round' }, () => {});
  const roundId = state.rounds[0].id;
  state = await rounds.changeResearchRounds(file, project, { revision: state.revision, action: 'createNode', roundId,
    kind: 'baseline', name: 'base', baselineVersion: { root, commit: 'a'.repeat(40), branch: 'master', dirty: false } }, () => {});
  const baselineId = state.rounds[0].nodes[0].id;
  state = await rounds.changeResearchRounds(file, project, { revision: state.revision, action: 'createNode', roundId, kind: 'innovation', baselineId, name: 'A' }, () => {});
  const nodeId = state.rounds[0].nodes[1].id;
  state = await rounds.changeResearchRounds(file, project, { revision: state.revision, action: 'selectRows', roundId, nodeId, planFile: 'plan.yaml', indices: [0] }, () => {});
  await rounds.changeResearchRounds(file, project, { revision: state.revision, action: 'bindCode', roundId, nodeId,
    binding: { branchRoot: root, commit: 'b'.repeat(40), baselineCommit: 'a'.repeat(40), sources: [] } }, () => {});
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let declaration, handler;
  (function visit(item) {
    if (ts.isMethodDeclaration(item) && item.name.getText(ast) === 'submitResearchNodeRun') declaration = item.getText(ast);
    if (ts.isPropertyAssignment(item) && item.name.getText(ast) === '"research.run"') handler = item.initializer.getText(ast);
    ts.forEachChild(item, visit);
  })(ast);
  assert.ok(declaration); assert.ok(handler);
  const code = ts.transpileModule(`class Subject { ${declaration} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const method = new Function('fsNode', 'path', 'DistributedPlanQueue', 'projectStateFile', 'readResearchRounds', 'changeResearchRounds',
    'readGitIdentityProbe', 'readResearchExecutionIdentity', 'canonicalComparablePath', 'safeResultOutputPath', 'verifyResearchCodeBinding', 'assertSameResearchRepository', 'mcpInvocation', 'stringField',
    'makeOpId', 'ensureProjectManagedDirectory', 'isDeepStrictEqual', 'UiCommandCancelled', 'errorMessage', 'hasVerifiedCompletion', 'hasTrustedTerminalProof',
    `${code}; return Subject.prototype.submitResearchNodeRun;`)(fs, path, queue, paths.projectStateFile, rounds.readResearchRounds, rounds.changeResearchRounds,
    () => ({ headCommit: 'b'.repeat(40), branch: 'main', commonDir: root, dirty: false, error: '' }),
    () => ({ headCommit: 'b'.repeat(40), branch: 'main', commonDir: root, dirty: false, error: '' }), value => value.toLowerCase(),
    async (base, relative) => path.join(base, relative), () => {}, () => {}, mcpInvocation, (value, key) => String(value[key] || ''),
    (() => { let id = 0; return () => `op-${++id}`; })(), async () => {}, require('node:util').isDeepStrictEqual, class UiCommandCancelled extends Error {}, String,
    require('../../src/features/VerifiedCompletion.ts').hasVerifiedCompletion, require('../../src/features/VerifiedCompletion.ts').hasTrustedTerminalProof);
  let dispatches = 0, mode = 'normal', queued = [];
  const host = { captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true,
    branchProjectService: () => ({ verifyAll: () => ({ ancestors: [{ record: { id: 'ancestor', gitRoot: root } }],
      branches: [{ record: { id: 'branch', ancestorId: 'ancestor', workspaceRoot: root } }] }), registeredRootId: () => 'branch' }),
    assertBranchDispatchRoot: value => value, branchPlanLocalPreview: async () => ({ plan: { revision: 'rev' } }),
    withPluginStateFileLease: async (_root, _file, _kind, _label, fn) => fn(),
    branchQueueSnapshotFor: async () => ({ state: 'ok', queue: { plans: queued } }),
    submitBranchPlanRunFromUi: async message => {
      dispatches++;
      if (mode !== 'normal') {
        const current = rounds.readResearchRounds(file, project);
        await rounds.changeResearchRounds(file, project, { revision: current.revision, action: 'selectRows', roundId, nodeId, planFile: 'plan.yaml', indices: [1] }, () => {});
        if (mode === 'accepted') queued.push({ id: message.researchRun.workflowId, status: 'pending' });
        throw new Error('simulated submission error');
      }
      const plan = { id: message.researchRun.workflowId, projectId: project, jobs: [{ index: 0, lifecycleProtocol: 2, status: 'completed', command: 'train',
        commandId: 'command-' + dispatches, workerId: 'worker', outputDir: 'work/' + dispatches, outputs: [] }] };
      plan.jobs[0].verifiedCompletion = { schemaVersion: 1, identity: require('../../src/features/VerifiedCompletion.ts').completionIdentity(plan, plan.jobs[0]), verifiedAt: new Date().toISOString(), exitCode: 0 };
      queued.push(plan);
      return { ok: true, status: 'queued', workflowId: message.researchRun.workflowId };
    },
    recordActionError() {} };
  host.submitResearchNodeRun = method;
  const handlerCode = ts.transpileModule('function make(){return ' + handler + ';} make;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const handle = require('node:vm').runInNewContext(handlerCode).call(host);
  const grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: key => key === AUTHORIZATION_KEY ? grant : undefined }, methods: () => ({ 'research.run': handle, 'mcp.operation': () => {} }) });
  const records = {}, listeners = new Set();
  const operations = new ProjectMcpOperations({ root: () => root, gateway: () => gateway, records: () => records,
    changed: () => { for (const listener of listeners) listener(); } });
  const server = createProjectMcpServer('fixture', async (name, params) => name === 'mcp.catalog' ? PROJECT_TOOLS : operations.call(params.tool, params.arguments, { signal: new AbortController().signal }));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    async function request(args) {
      const receipt = await client.callTool({ name: 'research_run', arguments: args });
      assert.notEqual(receipt.isError, true, JSON.stringify(receipt));
      const id = receipt.structuredContent.operationId;
      await new Promise(resolve => {
        const check = () => { if (records[id]?.status !== 'running') { listeners.delete(check); resolve(); } };
        listeners.add(check); check();
      });
      const result = await client.callTool({ name: 'operation_get', arguments: { operationId: id } });
      assert.ok(result.structuredContent?.result, JSON.stringify(result));
      return result.structuredContent.result;
    }
    const args = { roundId, nodeId, branchRoot: root, planFile: 'plan.yaml', requestId: 'request-1', confirm: true };
    const first = await request(args);
    assert.equal(first.status, 'queued');
    const second = await request(args);
    assert.equal(second.reused, true);
    assert.equal(dispatches, 1);
    const proof = queued[0].jobs[0].verifiedCompletion;
    delete queued[0].jobs[0].verifiedCompletion;
    const unknown = await request({ ...args, requestId: 'request-unknown' });
    assert.match(unknown.error, /未结束或未核实/); assert.equal(dispatches, 1);
    queued[0].jobs[0].verifiedCompletion = proof;
    mode = 'failed';
    const failed = await request({ ...args, requestId: 'request-2' });
    assert.equal(failed.ok, false);
    let current = rounds.readResearchRounds(file, project);
    assert.equal(current.rounds[0].nodes[1].runs.find(run => run.id === 'request-2').status, 'failed');
    const historical = await request({ ...args, requestId: 'request-1' });
    assert.equal(historical.reused, true);
    current = await rounds.changeResearchRounds(file, project, { revision: current.revision, action: 'selectRows', roundId, nodeId, planFile: 'plan.yaml', indices: [0] }, () => {});
    mode = 'accepted';
    const accepted = await request({ ...args, requestId: 'request-3' });
    assert.equal(accepted.ok, false);
    current = rounds.readResearchRounds(file, project);
    assert.equal(current.rounds[0].nodes[1].runs.find(run => run.id === 'request-3').status, 'queued');
  } finally { await client.close(); await server.close(); }
});

test('node log binds the exact branch task and rejects a project change before output', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let declaration;
  (function visit(item) { if (ts.isMethodDeclaration(item) && item.name.getText(ast) === 'readResearchNodeLog') declaration = item.getText(ast); ts.forEachChild(item, visit); })(ast);
  assert.ok(declaration);
  const selection = require('../_helpers/legacyMethod')(source, 'researchRunQueueSelection(');
  const code = ts.transpileModule(`class Subject { ${selection} ${declaration} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-log-b64-'));
  let generation = 1, requests = 0, switchDuringTask = false;
  const job = { index: 3, workerId: 'worker', commandId: 'cmd-3', outputDir: 'work/3' };
  const run = { id: 'run', branchRoot: root, workflowId: 'flow', planFile: 'plan.yaml', planRevision: 'rev', indices: [3] };
  const plan = { id: 'flow', projectId: 'project', planFile: run.planFile, revision: 'rev', jobs: [job,
    { ...job, index: 4, commandId: 'other', outputDir: 'work/4' }] };
  let confirmations = 0, onConfirm;
  const client = { getLiveOutput: async (key, _since, worker) => { requests++; assert.equal(key, 'cmd-3'); assert.equal(worker, 'worker'); return { runKey: key, text: 'tail', startByte: 8, offset: 12, fileSize: 12 }; }, disconnect: async () => {} };
  const host = { captureProjectContext: () => ({ root, generation }), projectContextIsCurrent: owner => owner.generation === generation,
    assertBranchDispatchRoot: value => value, branchQueueSnapshotFor: async () => ({ state: 'ok', queue: { plans: [structuredClone(plan)] } }),
    branchExecutionContext: () => ({ setup: {}, client, assertCurrent() {} }), schedulerSettings: () => ({}),
    workerActionTargets: () => [{ id: 'worker' }] };
  const method = new Function('fsNode', 'path', 'DistributedPlanQueue', 'readResearchRounds', 'projectStateFile', 'mcpInvocation',
    'registeredBranchConfiguration', 'PulledTaskControl', 'vscode', 'UiCommandCancelled', `${code}; return Subject.prototype;`)(
    fs, path, queue, () => ({ rounds: [{ id: 'round', nodes: [{ id: 'node', runs: [run] }] }] }),
    () => 'unused', mcpInvocation, async () => ({}), { queryTask: async () => { if (switchDuringTask) generation++; } },
    { window: { showInformationMessage: async () => { confirmations++; onConfirm?.(); return '确认读取'; } } }, class UiCommandCancelled extends Error {});
  host.researchRunQueueSelection = method.researchRunQueueSelection;
  const params = { roundId: 'round', nodeId: 'node', runId: 'run', jobIndex: 3 };
  const read = input => method.readResearchNodeLog.call(host, input);
  await assert.rejects(read({ ...params, jobIndex: 4 }), /准确任务/);
  plan.revision = 'stale';
  await assert.rejects(read(params), /不匹配/);
  plan.revision = 'rev';
  plan.planFile = 'other.yaml';
  await assert.rejects(read(params), /不匹配/);
  plan.planFile = run.planFile;
  assert.equal(confirmations, 0);
  onConfirm = () => { job.outputDir = 'changed'; };
  await assert.rejects(read(params), /身份或分支配置已变化/);
  onConfirm = undefined;
  job.outputDir = 'work/3';
  assert.equal(requests, 0);
  const result = await read(params);
  assert.deepEqual([result.workerId, result.commandId, result.text, result.startByte, result.offset], ['worker', 'cmd-3', 'tail', 8, 12]);
  switchDuringTask = true;
  await assert.rejects(read(params), /项目已切换/);
  assert.equal(requests, 1);
});

test('row selection reads the bound branch PLAN including a command without matrix', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-owner-b64-'));
  const branch = fs.mkdtempSync(path.join(os.tmpdir(), 'research-branch-b64-'));
  fs.writeFileSync(path.join(root, 'same.yaml'), 'command: train\nmatrix:\n  seed: [9]\n', 'utf8');
  fs.writeFileSync(path.join(branch, 'same.yaml'), 'command: train\nmatrix:\n  seed: [0, 1]\n', 'utf8');
  fs.writeFileSync(path.join(branch, 'branch-only.yaml'), 'command: train\n', 'utf8');
  const project = queue.canonicalProjectId(root), file = paths.projectStateFile(root, 'simple-experiment', 'research-rounds', 'rounds.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let state = await rounds.changeResearchRounds(file, project, { revision: 0, action: 'createRound', name: 'round' }, () => {});
  const roundId = state.rounds[0].id;
  state = await rounds.changeResearchRounds(file, project, { revision: state.revision, action: 'createNode', roundId, kind: 'baseline', name: 'base',
    baselineVersion: { root, commit: 'a'.repeat(40), branch: 'master', dirty: false } }, () => {});
  const nodeId = state.rounds[0].nodes[0].id;
  state = await rounds.changeResearchRounds(file, project, { revision: state.revision, action: 'selectRows', roundId, nodeId, planFile: 'same.yaml', indices: [0] }, () => {}, branch);
  assert.equal(state.rounds[0].nodes[0].selections[0].parameters.seed, 0);
  state = await rounds.changeResearchRounds(file, project, { revision: state.revision, action: 'selectRows', roundId, nodeId, planFile: 'branch-only.yaml', indices: [0] }, () => {}, branch);
  assert.deepEqual(state.rounds[0].nodes[0].selections[1].parameters, {});
});

test('actual branch submission passes only selected scheduler jobs to the existing queue boundary', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-submit-b64-'));
  const planPath = path.join(root, 'plan.yaml');
  fs.writeFileSync(planPath, 'command: python train.py --seed {matrix.seed} --weights weights/{matrix.weight}.pt\nmatrix:\n  seed: [0, 1]\n  weight: [w0, w1]\n', 'utf8');
  const produced = require('node:child_process').spawnSync('python', ['-X', 'utf8', path.join(__dirname, 'researchRunB64.fixture.py'), root],
    { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(produced.status, 0, produced.stderr);
  const jobs = JSON.parse(produced.stdout), matrix = readPlanMatrix(planPath, true);
  const node = { selections: [0, 3].map(index => ({ planFile: 'plan.yaml', index, parameters: matrix.preview.combinations[index], identity: matrix.identities[index] })) };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let declaration;
  (function visit(item) { if (ts.isMethodDeclaration(item) && item.name.getText(ast) === 'submitBranchPlanRunFromUi') declaration = item.getText(ast); ts.forEachChild(item, visit); })(ast);
  assert.ok(declaration);
  const code = ts.transpileModule(`class Subject { ${declaration} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let operations = {}, captured;
  const binding = { alias: 'worker', user: 'user', hostname: 'host', port: 22, authentication: [] };
  const manifest = { 'plan.yaml': { size: fs.statSync(planPath).size, sha256: 'rev' } };
  const branch = { root, targets: [{ id: 'worker' }], client: { disconnect: async () => {} }, sshBindings: {}, lastCodeSyncState: { fingerprint: 'synced' },
    scheduler: {}, topology: { valid: true, modeLabel: 'workers' }, connectionSnapshot: 'same', assertCurrent() {}, assertScopeCurrent: async () => {} };
  const preview = { planDir: '.', plan: { planFile: 'plan.yaml', revision: 'rev', text: 'PLAN', command: 'train' }, workers: [{ id: 'worker', host: 'host', port: 22, user: 'user', projectRoot: '/project' }],
    sshBindings: { worker: binding }, scheduler: {}, topology: branch.topology, connectionSnapshot: 'same', entrypoint: { ok: true, checked: true } };
  const scope = { workspace: root, planFile: 'plan.yaml', options: {} };
  const host = { assertBranchDispatchRoot: value => value, branchProjectService: () => ({ registeredRootId: () => 'reg' }),
    branchPlanLocalPreview: async () => preview, openBranchExecutionScope: async () => branch,
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, client: {},
    branchCodeSyncTargets: () => [{ id: 'worker', host: 'host', port: 22, user: 'user', remotePath: '/project' }],
    updateBranchLocalOperation: async (_branch, id, update) => { operations[id] = update(operations[id]); branch.localOperations = operations; },
    actionBody: () => ({ ...scope }), stampPlanRevision: body => { body.planRevision = 'rev'; },
    ensureCodeReadyForRun: async () => {}, runPlanPreflight: async () => ({ validation: { jobs, existing: [] } }),
    assertPlanSubmissionWorkers: async () => {}, confirmDistributedPlanExistingOutputs: async () => {},
    currentBranchPlanSummary: async () => preview.plan,
    buildDistributedJobCodeManifest: async () => manifest,
    enqueueDistributedPlan: async (body, validated) => { captured = { body, jobs: validated.validation.jobs }; return { enqueued: true }; },
    activateManagedBranchPlan() {}, startBranchQueueRound() {}, refreshBranchRuns: async () => {}, recordActionError() {} };
  const vscode = { window: { showQuickPick: async () => undefined, showInformationMessage: async title => title === '确认实际选中的参数行' ? '确认入队' : '继续', showWarningMessage: async () => '确认提交' } };
  const submit = new Function('path', 'stringField', 'registeredBranchPlanDir', 'readLocalPlans', 'vscode', 'UiCommandCancelled',
    'WorkflowBinding', 'makeOpId', 'mcpInvocation', 'readProjectLocalOperationsState', 'SshTransportIdentity_1', 'selectResearchJobs', 'planValidationFromResult', 'errorMessage', 'fingerprintFromManifest', 'PlanCodeScopeHost',
    `${code}; return Subject.prototype.submitBranchPlanRunFromUi;`)(path, (item, key) => String(item[key] || ''), async () => '.', async () => [preview.plan], vscode,
    class UiCommandCancelled extends Error {}, { probeWorkspace: () => ({}), assertPlanSeedContract() {} }, () => 'op', { getStore: () => undefined, exit: callback => callback() },
    async () => operations, { assertOpenSshBinding: async () => {} }, selectResearchJobs, result => result.validation, String, () => 'synced', require('../../src/extension/PlanCodeScopeHost.ts'));
  const result = await submit.call(host, { branchRoot: root, planFile: 'plan.yaml', researchRun: { branchRoot: root, planRevision: 'rev', planPath, node,
    operationId: 'op', workflowId: 'flow', commit: 'a'.repeat(40), branch: 'main', assertCurrent() {} } });
  assert.equal(result.status, 'queued');
  assert.deepEqual(captured.jobs.map(job => [job.index, job.matrix.seed, job.command, job.output_dir]), [
    [0, 0, 'python train.py --seed 0 --weights weights/w0.pt', 'work/0-w0'],
    [3, 1, 'python train.py --seed 1 --weights weights/w1.pt', 'work/1-w1']
  ]);
  assert.equal(captured.body.submissionWorkflowId, 'flow');
  assert.deepEqual(captured.body.executionSource.manifest, manifest);
  assert.equal(captured.body.executionSource.digest, require('../../src/extension/PlanCodeScopeHost.ts').planExecutionSourceDigest(manifest));
  operations = {}; captured = undefined; branch.lastCodeSyncState.fingerprint = 'changed';
  await assert.rejects(submit.call(host, { branchRoot: root, planFile: 'plan.yaml', researchRun: { branchRoot: root, planRevision: 'rev', planPath, node,
    operationId: 'op', workflowId: 'flow', commit: 'a'.repeat(40), branch: 'main', assertCurrent() {} } }), /源码与已同步版本/);
  assert.equal(captured, undefined, 'changed source never reaches the queue');
});
