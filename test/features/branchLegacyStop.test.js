const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
const provider = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
const method = provider.members.find(node => node.name?.getText(ast) === 'stopRegisteredBranchTask');

test('automatic branch artifact sync keeps the branch root and selected scope', async () => {
  const selected = { paths: ['work_dirs'], excluded: ['work_dirs/private'] }, calls = [];
  const sourceMethod = provider.members.find(node => node.name?.getText(ast) === 'syncCompletedPlanArtifacts');
  const environment = { configuredMirrorScope: value => value, registeredBranchConfiguration: async () => selected,
    CompletedJobSyncHost: class { constructor(host, root, current, branch) { calls.push({ host, root, current, branch }); }
      async run(paths, options) { calls.push({ paths, options }); return { synced: 1, errors: [] }; } }, UiCommandCancelled: Error };
  const script = ts.transpileModule(`class Host { ${sourceMethod.getText(ast)} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(script, environment), host = new Host();
  host.workerCodeSyncTargets = () => assert.fail('must not use the active project');
  host.branchCodeSyncTargets = () => [{ id: 'branch-worker', host: 'branch-alias' }];
  const branch = { root: 'branch-root', assertScopeCurrent: async () => {}, assertCurrent() {}, dispatchAssertCurrent() {} };
  await host.syncCompletedPlanArtifacts({ root: 'branch-root' }, branch);
  assert.equal(calls[0].root, 'branch-root'); assert.equal(calls[0].branch, branch); assert.equal(calls[0].current(), true);
  assert.deepEqual(calls[1].paths, selected.paths); assert.deepEqual(calls[1].options.excluded, selected.excluded);
  await branch.artifactScopeRecheck();
});

test('branch preflight observes the Worker selected during validation', async () => {
  const methods = ['distributedPlanEligible', 'runPlanPreflight'].map(name =>
    provider.members.find(node => node.name?.getText(ast) === name).getText(ast));
  const environment = { remoteActionPendingStatus: status => status === 'accepted', resultStatus: row => row.status,
    remoteOperationDurationMs: () => undefined, planValidationFromResult: row => row.validation,
    planCheckAccepted: row => row.ok === true, isUiCommandCancelled: () => false, isUiCommandRemotePending: () => false,
    errorMessage: error => error.message, actionErrorSuggestion: () => '' };
  const script = ts.transpileModule(`class Host { ${methods.join('\n')} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(script, environment), host = new Host();
  const branch = { topology: { mode: 'worker_pool' }, setup: {} };
  host.unifiedDispatchReadiness = async () => [];
  host.taskLifecycleProtocol = 1;
  host.assertActionAuthorityCurrent = () => {};
  host.planSchedulerWorkerId = body => body.schedulerOwnerWorkerId;
  host.enabledWorkerConfigs = () => [];
  host.cachedPlanValidation = () => undefined;
  host.postPlanSchedulerAction = async (_action, body, authority) => {
    assert.equal(authority.branch, branch); body.schedulerOwnerWorkerId = 'chosen-worker'; return { status: 'accepted' };
  };
  host.waitForOperationTerminalResult = async (_action, _receipt, _title, _timeout, workerId, authority) => {
    assert.equal(workerId, 'chosen-worker'); assert.equal(authority.branch, branch);
    return { status: 'completed', ok: true, validation: { jobs: [{ index: 0 }] } };
  };
  const result = await host.runPlanPreflight({ planFile: 'plans/a.yaml' }, 'branch', { branch, previewResources: false });
  assert.equal(result.distributedPreview.totalJobs, 1);
});

test('offline branch execution uses its own saved connection and environment', () => {
  const sourceMethod = provider.members.find(node => node.name?.getText(ast) === 'branchExecutionContext');
  const saved = { tunnel: { token: 'branch-token', localPort: 3100, remotePort: 4100 },
    setup: { condaEnv: 'branch-env', workerTunnels: [{ id: 'branch-worker' }] } };
  const environment = { workspaceRoot: () => 'main', samePath: (a, b) => a === b,
    keys: { tunnelConfig: 'tunnel', setupConfig: 'setup' },
    readOwnedProjectConnectionValue: (_context, root, key) => { assert.equal(root, 'branch'); return saved[key]; },
    peekProjectConnectionValue: () => assert.fail('must not read active profile'),
    readProjectConnectionValue: () => assert.fail('must not read shared profile'),
    WorkflowBinding: { probeWorkspace: () => ({ id: 'branch' }) },
    TunnelGateway_1: { defaultTunnelGatewayConfig: {}, normalizeTunnelGatewayConfig: value => value,
      requestBudgetConfigFromTunnel: () => ({}) },
    XshellTunnelSetup_1: { defaultXshellTunnelSetupConfig: {}, normalizeXshellSetupConfig: value => value },
    MultiEndpointRealtimeClient_1: { MultiEndpointRealtimeClient: class {} }, RequestBudget_1: { RequestBudget: class {} } };
  const script = ts.transpileModule(`class Host { ${sourceMethod.getText(ast)} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(script, environment), host = new Host();
  host.assertBranchDispatchRoot = root => root;
  host.branchProjectService = () => ({ registeredRootId: () => 'registration' });
  host.loadTunnelConfig = host.loadSetupConfig = () => assert.fail('must not load global settings');
  host.realtimeEndpoints = (_setup, _tunnel, _root, probes, hubProbe) => {
    assert.equal(Object.keys(probes).length, 0); assert.equal(hubProbe, null); return [];
  };
  const branch = host.branchExecutionContext('branch');
  assert.equal(branch.tunnel.token, 'branch-token');
  assert.equal(branch.setup.condaEnv, 'branch-env');
  assert.equal(branch.setup.localForwardPort, 3100);
  assert.equal(branch.setup.workerTunnels[0].id, 'branch-worker');
  branch.assertCurrent();
  saved.setup.condaEnv = 'changed';
  assert.throws(() => branch.assertCurrent(), /设置已变化/);
});

test('branch cleanup execution stays closed during branch execution work', async () => {
  const text = fs.readFileSync('src/extension/PlanCleanupSftpGuard.ts', 'utf8');
  const tree = ts.createSourceFile('guard.ts', text, ts.ScriptTarget.Latest, true);
  const guard = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'guardCleanupSftpCall');
  const script = ts.transpileModule(guard.getText(tree).replace(/^export\s+/, '') + '\nguardCleanupSftpCall',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const check = vm.runInNewContext(script, { cleanupError: code => { throw Error(code); } });
  let sent = false;
  await assert.rejects(check({ simpleSftpApiCall: () => { sent = true; } }, 'branch', 'files.cleanup.execute', {}, undefined, {}),
    /BRANCH_ROOT_EXECUTION_NOT_READY/);
  assert.equal(sent, false);
});

test('legacy branch stop keeps the old queue unchanged and retains unknown outcomes', async () => {
  const legacy = { workerId: 'worker', commandId: 'original', status: 'unknown' };
  const plan = { id: 'plan', jobs: [legacy] };
  const original = JSON.stringify(plan);
  let queue = { plans: [plan] }, post = 0, fail = false, disconnected = 0;
  const operations = {};
  const branch = { root: 'branch', connectionSnapshot: 'binding', assertCurrent() {}, client: {
    disconnect: async () => { disconnected++; },
    getWorkerTasks: async () => ({}), postWorkerAction: async () => { post++; },
  } };
  const environment = { DistributedPlanQueue: { canonicalProjectId: () => 'project' },
    mcpInvocation: { getStore: () => undefined }, makeOpId: () => `op-${Object.keys(operations).length}`,
    errorMessage: error => error.message, SshTransportIdentity_1: { assertOpenSshBinding: async () => {} },
    PulledTaskControl: { stopPulledTask: async (client, selectedPlan, job) => {
      assert.equal(selectedPlan.projectId, 'project'); assert.equal(job.commandId, 'original');
      await client.postWorkerAction('worker', 'stop-worker-task', {});
      if (fail) throw Error('observation unavailable');
      return { status: 'completed' };
    } } };
  const script = ts.transpileModule(`class Host { ${method.getText(ast)} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(script, environment), host = new Host();
  host.branchExecutionContext = () => branch;
  host.branchQueueSnapshotFor = async () => ({ state: 'ok', queue });
  host.updateBranchLocalOperation = async (_branch, id, update) => { operations[id] = update(operations[id]); };
  host.recordActionError = () => assert.fail('record should succeed');
  host.saveDistributedQueue = () => assert.fail('legacy queue must not be written');
  const params = { confirm: true, workflowId: 'plan', workerId: 'worker', commandId: 'original' };
  fail = true;
  await assert.rejects(host.stopRegisteredBranchTask('branch', params, 'binding', {}), /observation unavailable/);
  assert.equal(operations['op-0'].status, 'unknown');
  assert.equal(JSON.stringify(plan), original);
  fail = false;
  await host.stopRegisteredBranchTask('branch', params, 'binding', {});
  assert.equal(operations['op-1'].status, 'succeeded');
  assert.equal(JSON.stringify(plan), original);
  assert.equal(post, 2); assert.equal(disconnected, 2);
  queue = { plans: [] };
  await assert.rejects(host.stopRegisteredBranchTask('branch', params, 'binding', {}), /TASK_EXACT_IDENTITY_REQUIRED/);
  assert.equal(post, 2);
  let reads = 0;
  host.branchQueueSnapshotFor = async () => ({ state: 'ok', queue: ++reads === 1 ? { plans: [plan] } : { plans: [] } });
  await assert.rejects(host.stopRegisteredBranchTask('branch', params, 'binding', {}), /TASK_EXACT_IDENTITY_REQUIRED/);
  assert.equal(post, 2); assert.equal(operations['op-2'].status, 'unknown');
});

test('unresolved branch artifact destination cannot use its previously approved binding', async () => {
  const methods = ['branchCodeSyncTargets', 'bindBranchSshRound'].map(name =>
    provider.members.find(node => node.name?.getText(ast) === name).getText(ast));
  const checked = [];
  const binding = id => ({ alias: id, hostname: `${id}.example`, user: 'user', port: 22 });
  const environment = { errorMessage: error => error.message,
    SshTransportIdentity_1: { resolveOpenSshBinding: async target => {
      if (target.id === 'bad') throw Error('unavailable');
      return binding(target.id);
    }, assertOpenSshBinding: async value => { checked.push(value.alias); } } };
  const script = ts.transpileModule(`class Host { ${methods.join('\n')} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(script, environment), host = new Host();
  const targets = [{ id: 'good', host: 'good' }, { id: 'bad', host: 'bad' }];
  host.workerCodeSyncTargets = () => targets;
  const branch = { root: 'branch', setup: {}, targets, assertCurrent() {} };
  await host.bindBranchSshRound(branch, true, { good: binding('good'), bad: binding('bad') });
  assert.equal(branch.unresolvedArtifactTargets.bad, 'unavailable');
  const actual = host.branchCodeSyncTargets(branch);
  assert.equal(actual[0].sshBinding.hostname, 'good.example');
  assert.equal(actual[1].sshBinding, undefined);
  await branch.verifySshBindings();
  assert.deepEqual(checked, ['good']);
});
