const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { assertResearchWeightTaskSnapshot } = require('../../src/features/ResearchLocationVersions.ts');
test('weight sync freezes the node run and forwards only its selected path and indices', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-weight-sync-b66-'));
  const run = { id: 'run', branchRoot: root, workflowId: 'flow', indices: [1, 3], commit: 'a'.repeat(40) };
  const state = { rounds: [{ id: 'round', nodes: [{ id: 'node', runs: [run], weights: [{ path: 'work_dirs/model.pt', runId: 'run' }] }] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'syncResearchNodeWeight') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Subject = vm.runInNewContext(code, { fsNode: fs, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state });
  const host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.syncBranchJobArtifactsFromUi = async input => { assert.equal(input.branchRoot, root); assert.equal(input.workflowId, 'flow'); assert.equal(input.exactPath, 'work_dirs/model.pt'); assert.deepEqual(Array.from(input.allowedIndices), [1, 3]); input.assertNodeCurrent(); return { ok: true, synced: 1, excluded: 0, errors: [] }; };
  const request = { roundId: 'round', nodeId: 'node', runId: 'run', path: 'work_dirs/model.pt', confirm: true };
  const result = await host.syncResearchNodeWeight(request); assert.equal(result.direction, 'worker-to-workers'); assert.equal(result.path, request.path);
  await assert.rejects(host.syncResearchNodeWeight({ ...request, runId: 'other' }), /绑定该节点运行/);
});

test('manual weight copies verify selected targets and preserve a busy target', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-manual-weight-b66-')), commit = 'a'.repeat(40), digest = 'b'.repeat(64), old = 'c'.repeat(64), relative = 'work_dirs/model.pt';
  const state = { rounds: [{ id: 'r', nodes: [{ id: 'n', name: 'N', kind: 'baseline', baselineVersion: { root, commit }, weights: [{ path: relative }], runs: [] }] }] };
  const targets = ['w1', 'w2'].map(id => ({ id, host: id, user: 'u', port: 22, remotePath: '/project', role: 'worker' }));
  const files = { w1: { size: 1, sha256: old }, w2: null }, writes = [];
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'syncResearchWeightCopies') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let approved = false;
  const sandbox = { fsNode: fs, path, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), safeSyncPath: value => value, mcpInvocation: { getStore: () => undefined },
    scopeInventoryPathAllowed: () => true, collectSelectedLocalScopeFiles: async () => ({ [relative]: { size: 1, sha256: digest } }),
    assertResearchWeightTaskSnapshot, SshTransportIdentity_1: { resolveOpenSshBinding: async target => ({ alias: target.host, hostname: target.host, user: 'u', port: 22 }), assertOpenSshBinding: async () => {} },
    loadSyncHolds: async () => ({}), isLocalCodeOwnedPath: () => false, ConfigurationSettings_1: { explicitConfigurationValue: () => undefined }, syncScopeStagingIdentity: () => ({}), sftpUploadSucceeded: result => result.ok === true,
    vscode: { Uri: { file: value => value }, workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }) }, window: { showWarningMessage: async (_title, _options, action) => approved ? action : undefined } }, UiCommandCancelled: class extends Error {}, errorMessage: error => error.message };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true; host.context = { globalStorageUri: { fsPath: root } };
  host.observeResearchNodeLocations = async () => ({ localWeights: { [relative]: { size: 1, sha256: digest } }, workers: targets.map(row => ({ ...row, status: 'observed', weights: [{ path: relative, state: files[row.id] ? 'different' : 'missing', actual: files[row.id] }] })) });
  host.workerCodeSyncTargets = () => targets; host.assertTaskTransferAdmissionCapabilities = async () => {};
  host.prepareCodeSyncRootGuards = async rows => ({ guards: new Map(rows.map(row => [row, { unknown: false, prefixes: [] }])), assertBindingsCurrent: () => {} });
  host.localMachineStateGuard = () => ({ unknown: false, prefixes: [] }); host.localScopeHashCacheFile = () => undefined; host.sftpServerOptions = target => target;
  host.simpleSftpCapability = async () => ({ methodOptions: { 'sync.projectInventory': { projectBoundTarget: 1, resolvedSshBinding: 1, contentIdentity: 1 }, 'upload.workspace': { projectBoundTarget: 1, resolvedSshBinding: 1 }, 'sync.serverToServerFpsync': { projectBoundTarget: 1, resolvedSshBinding: 1, expectedSourceHashes: 1 } } });
  host.verifiedSftpProjectInventory = async request => ({ files: files[request.source.id] ? { [relative]: files[request.source.id] } : {} });
  host.readWorkerTaskSnapshot = async id => ({ queryComplete: true, executionOnly: true, capabilities: { taskLifecycle: 2 }, socketPath: '/tmp/agent.sock', inventoryRoot: '/project', legacyUnscoped: [], foreignActivePaths: [], tasks: id === 'w2' ? [{ outputDir: 'work_dirs', observation: { tmux: { dead: false } } }] : [] });
  host.artifactAdmissionResources = id => [{ server: id, project: '/project', target: '/project/' + relative }]; host.hostOperationLease = { run: async (_identity, work) => work() };
  host.assertArtifactSyncPathsIdle = () => {}; host.simpleSftpApiCall = async (_method, request, _timeout, _progress, _cleanup, _current, _branch, beforeSend) => { await beforeSend(); const id = request.targetId || request.destination.id; writes.push(id); files[id] = { size: 1, sha256: digest }; return { ok: true }; };
  const args = { roundId: 'r', nodeId: 'n', path: relative, sourceId: 'local', serverIds: ['w1', 'w2'], confirm: true };
  await assert.rejects(host.syncResearchWeightCopies(args), /取消/); assert.deepEqual(writes, []);
  approved = true; const result = await host.syncResearchWeightCopies(args);
  assert.equal(result.ok, false); assert.equal(result.synced, 1); assert.deepEqual(writes, ['w1']); assert.match(result.errors[0], /运行任务/); assert.equal(files.w2, null);
  host.readWorkerTaskSnapshot = async () => ({ queryComplete: true, executionOnly: true, capabilities: { taskLifecycle: 2 }, socketPath: '/tmp/agent.sock', inventoryRoot: '/project', legacyUnscoped: [], foreignActivePaths: [], tasks: [] });
  const copied = await host.syncResearchWeightCopies({ ...args, sourceId: 'w1', serverIds: ['w2'] });
  assert.equal(copied.ok, true); assert.equal(copied.direction, 'worker-to-workers'); assert.deepEqual(writes, ['w1', 'w2']);
  state.rounds[0].nodes.push({ id: 'other', weights: [{ path: relative }] }); files.w2 = { size: 1, sha256: old };
  await assert.rejects(host.syncResearchWeightCopies({ ...args, sourceId: 'w1', serverIds: ['w2'] }), /共享|其他节点/); assert.deepEqual(writes, ['w1', 'w2']);
});

test('manual weight snapshot rejects unknown and overlapping task windows', () => {
  const base = { queryComplete: true, executionOnly: true, capabilities: { taskLifecycle: 2 }, socketPath: '/tmp/sock', inventoryRoot: '/p', legacyUnscoped: [], foreignActivePaths: [], tasks: [] };
  assert.doesNotThrow(() => assertResearchWeightTaskSnapshot(base, 'work_dirs/w.pt'));
  assert.throws(() => assertResearchWeightTaskSnapshot({ ...base, queryComplete: false }, 'work_dirs/w.pt'), /未核实/);
  assert.throws(() => assertResearchWeightTaskSnapshot({ ...base, tasks: [{ outputDir: 'work_dirs', observation: { tmux: { dead: false } } }] }, 'work_dirs/w.pt'), /运行任务/);
});

test('ordinary branch artifacts retain their scope while node weight sync narrows the same real entry', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-artifact-entry-b66-')), job = { index: 2, workerId: 'a', commandId: 'cmd', outputDir: 'work_dirs/run', outputs: ['work_dirs/run/w.pt'], lifecycleProtocol: 2, status: 'completed' };
  const plan = { id: 'flow', projectId: root, planFile: 'p.yaml', executionMode: 'declared' }, picked = { plan, job };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'syncBranchJobArtifactsFromUi') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const runs = [], branch = { sshBindings: { a: {} }, assertCurrent() {}, verifySshBindings: async () => {}, client: { disconnect: async () => {} } };
  const sandbox = { stringField: (object, name) => object[name], mcpInvocation: { getStore: () => undefined }, newestJobOutputs: () => [picked],
    DistributedPlanQueue: { canonicalProjectId: value => value }, hasVerifiedCompletion: () => true,
    configuredMirrorScope: () => ({ paths: ['work_dirs'], excluded: [] }), registeredBranchConfiguration: async () => ({}),
    jobArtifactScopes: (_job, paths) => paths, safeSyncPath: value => value, path,
    vscode: { window: { showQuickPick: async choices => choices[0], showWarningMessage: async (_title, _options, action) => action } }, UiCommandCancelled: class extends Error {},
    CompletedJobSyncHost: class { constructor(_host, _root, _current, currentBranch) { this.branch = currentBranch; } async run(paths, options) { await this.branch.artifactScopeRecheck(); runs.push({ paths, options }); return { synced: 1, excluded: 0, errors: [] }; } } };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.assertBranchDispatchRoot = value => value; host.captureProjectContext = () => ({ root });
  host.projectContextIsCurrent = () => true; host.openBranchExecutionScope = async () => branch; host.bindBranchSshRound = async () => {};
  host.branchCodeSyncTargets = () => [{ id: 'a', remotePath: '/p' }, { id: 'b', remotePath: '/p' }]; host.loadBranchQueueForMutation = async () => ({});
  await host.syncBranchJobArtifactsFromUi({ branchRoot: root });
  await host.syncBranchJobArtifactsFromUi({ branchRoot: root, workflowId: 'flow', allowedIndices: [2], exactPath: 'work_dirs/run/w.pt', assertNodeCurrent() {} });
  assert.deepEqual(Array.from(runs[0].paths), ['work_dirs']); assert.deepEqual(Array.from(runs[1].paths), ['work_dirs/run/w.pt']);
  assert.equal(runs[1].options.jobs[0].commandId, 'cmd');
  await assert.rejects(host.syncBranchJobArtifactsFromUi({ branchRoot: root, workflowId: 'other', allowedIndices: [2], exactPath: 'work_dirs/run/w.pt' }), /没有来源/);
});
