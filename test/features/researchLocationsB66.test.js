const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { compareResearchInventory } = require('../../src/features/ResearchLocationVersions.ts');
const rounds = require('../../src/features/ResearchRounds.ts');

test('content comparisons distinguish absent, remote-only, different and unverified files', () => {
  const file = value => ({ size: 1, sha256: value.repeat(64) });
  const rows = compareResearchInventory({ same: file('a'), changed: file('a'), missing: file('a') },
    { same: file('a'), changed: file('b'), remote: file('c'), broken: { size: 1, sha256: '' } }, { unknown: 'unreadable' }, ['absent']);
  assert.deepEqual(Object.fromEntries(rows.map(row => [row.path, row.state])), { absent: 'absent', broken: 'unknown', changed: 'different', missing: 'missing', remote: 'remote-only', same: 'same', unknown: 'unknown' });
});

test('weight references are node state and reject unsafe paths and foreign runs', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-weight-b66-')), file = path.join(root, 'state.json');
  let state = rounds.readResearchRounds(file, root);
  const change = request => rounds.changeResearchRounds(file, root, { ...request, revision: state.revision }, () => {});
  state = await change({ action: 'createRound', name: 'R' }); const roundId = state.rounds[0].id;
  state = await change({ action: 'createNode', roundId, kind: 'baseline', name: 'B', baselineVersion: { root, commit: 'a'.repeat(40), branch: 'main', dirty: false } });
  const nodeId = state.rounds[0].nodes[0].id;
  await assert.rejects(change({ action: 'editNode', roundId, nodeId, weights: [{ path: '../outside' }] }), /权重须/);
  await assert.rejects(change({ action: 'editNode', roundId, nodeId, weights: [{ path: 'work_dirs/w.pt', runId: 'other' }] }), /权重须/);
  state = await change({ action: 'editNode', roundId, nodeId, weights: [{ path: 'work_dirs/w.pt' }] });
  assert.deepEqual(rounds.readResearchRounds(file, root).rounds[0].nodes[0].weights, [{ path: 'work_dirs/w.pt' }]);
});

test('host observes current files independently and never reuses an unavailable Worker result', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-locations-b66-')), commit = 'a'.repeat(40), one = '1'.repeat(64), two = '2'.repeat(64);
  const state = { rounds: [{ id: 'r', nodes: [{ id: 'n', kind: 'baseline', name: 'N', baselineVersion: { root, commit }, weights: [{ path: 'work_dirs/w.pt' }] }] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'observeResearchNodeLocations') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const targets = ['w1', 'w2'].map(id => ({ id, host: id, port: 22, user: 'u', remotePath: '/p' }));
  const identity = { branch: 'main', headCommit: commit, dirty: false, error: '', remotes: [] };
  const sandbox = { fsNode: fs, path, Buffer, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), readResearchExecutionIdentity: () => identity, mcpInvocation: { getStore: () => undefined },
    collectSelectedLocalScopeFiles: async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); }, scopeInventoryPathAllowed: () => true,
    SshTransportIdentity_1: { resolveOpenSshBinding: async target => ({ alias: target.host, user: 'u', hostname: target.host, port: 22 }) },
    compareResearchInventory, researchWeightReferences: require('../../src/features/ResearchRetirement.ts').researchWeightReferences, vscode: { window: { showInformationMessage: async (_label, _options, action) => action } }, UiCommandCancelled: class extends Error {}, errorMessage: error => error.message };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.buildDistributedJobCodeManifest = async () => ({ 'a.py': { size: 1, sha256: one } });
  host.localMachineStateGuard = () => ({ unknown: false, prefixes: [] }); host.localScopeHashCacheFile = () => undefined; host.workerCodeSyncTargets = () => targets; host.enabledWorkerConfigs = () => targets;
  host.targetRootGuard = () => ({ unknown: false, prefixes: [] }); host.sftpServerOptions = target => target;
  host.simpleSftpCapability = async () => ({ features: { projectInventoryStdinScopes: true } });
  host.verifiedSftpProjectInventory = async request => { if (request.source.id === 'w2') throw new Error('offline'); return { files: request.scopePaths.includes('a.py') ? { 'a.py': { size: 1, sha256: two } } : { 'work_dirs/w.pt': { size: 1, sha256: two } }, unverifiedFiles: {} }; };
  const result = await host.observeResearchNodeLocations({ roundId: 'r', nodeId: 'n' });
  assert.equal(result.expectedCommit, commit); assert.equal(result.workers[0].code[0].state, 'different');
  assert.equal(result.workers[0].weights[0].state, 'remote-only'); assert.equal(result.workers[1].status, 'unknown'); assert.match(result.workers[1].error, /offline/);
});

test('node publication invokes the existing code upload with the selected pending Worker and handoff options', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-code-publish-b66-')), commit = 'a'.repeat(40), target = { id: 'w1', host: 'w1', user: 'u', port: 22, remotePath: '/p' };
  const state = { rounds: [{ id: 'r', nodes: [{ id: 'n', kind: 'baseline', baselineVersion: { root, commit } }] }] }, writes = []; let approved = false;
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'publishResearchNodeCode') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const sandbox = { fsNode: fs, canonicalComparablePath: value => path.resolve(value).toLowerCase(), mcpInvocation: { getStore: () => undefined },
    readResearchExecutionIdentity: () => ({ headCommit: commit, dirty: false, error: '' }), readResearchRounds: () => state, projectStateFile: () => 'state',
    DistributedPlanQueue: { canonicalProjectId: value => value }, errorMessage: error => error.message, UiCommandCancelled: class extends Error {},
    vscode: { window: { showWarningMessage: async (_title, _options, action) => approved ? action : undefined } } };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.observeResearchNodeLocations = async () => ({ expectedCommit: commit, actual: { root }, localMatches: true,
    workers: [{ id: 'w1', status: 'observed', code: [{ state: 'different' }] }, { id: 'w2', status: 'observed', code: [{ state: 'same' }] }] });
  host.prepareSftpTargets = async () => {}; host.workerCodeSyncTargets = () => [target];
  host.syncCodeTargets = async (targets, scope, options) => { options.assertCurrent(); assert.equal(scope, 'workers'); assert.equal(options.hashCompare, true); assert.equal(options.allowLockedWorkerSkip, true); writes.push(...targets.map(row => row.id)); return targets; };
  const args = { roundId: 'r', nodeId: 'n', serverIds: ['w1', 'w2'], confirm: true };
  await assert.rejects(host.publishResearchNodeCode(args), /取消/); assert.deepEqual(writes, []);
  approved = true; const result = await host.publishResearchNodeCode(args);
  assert.deepEqual(writes, ['w1']); assert.deepEqual(Array.from(result.synced), ['w1']); assert.deepEqual(Array.from(result.skipped), ['w2']);
});
