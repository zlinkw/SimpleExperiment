const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { researchWeightReferences } = require('../../src/features/ResearchRetirement.ts');
const SyncResolution = require('../../src/features/SyncResolution.ts');

test('node cleanup uses reviewed exact copies, preserves unselected locations and never resends an unknown request', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-clean-b67-')), file = 'work_dirs/a.pt', commit = 'a'.repeat(40);
  const round = { id: 'r', nodes: [{ id: 'n', name: 'A', kind: 'baseline', baselineId: 'n', sources: [], baselineVersion: { root, commit }, weights: [{ path: file }] },
    { id: 'c', name: 'A+B', kind: 'combination', baselineId: 'n', sources: ['n'], weights: [] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'retireResearchWeightCopies') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let review = false, previewFailure = '', executionFailure = ''; const sent = [], holds = {}, records = new Map(), targets = ['w1', 'w2'].map(id => ({ id, host: id, user: 'u', port: 22, remotePath: '/work' }));
  const sandbox = { fsNode: fs, path, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => ({ rounds: [round] }),
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), mcpInvocation: { getStore: () => undefined }, researchWeightReferences,
    scopeInventoryPathAllowed: () => true, errorMessage: error => error.message, UiCommandCancelled: class extends Error {},
    SshTransportIdentity_1: { resolveOpenSshBinding: async target => ({ alias: target.host, hostname: target.host, user: target.user, port: target.port }) },
    SyncResolution, isLocalCodeOwnedPath: () => false, ConfigurationSettings_1: { explicitConfigurationValue: () => undefined },
    vscode: { Uri: { file: value => value }, workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }) }, window: { showInformationMessage: async text => { assert.match(text, /work_dirs/); } } },
    guardCleanupSftpCall: async () => ({}),
    previewConfirmedScopeDeletion: async (_rpc, node, paths) => { if (node.id === previewFailure) throw Error('PARENT_CD_FAILED'); return [{ token: node.id, node, rows: [{ relativePath: paths[0].relativePath, type: 'file', absolutePath: node.root + '/' + file, missing: false }] }]; },
    needsNativeCleanupReview: () => true,
    reviewBranchCleanupBatches: async (_rpc, batches, _refs, aliases, _reject, groups) => { if (!review) return false; aliases([]); groups(batches.map(batch => [batch.token])); return true; },
    observeMissingScopeRows: async () => [{ state: 'completed' }] };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject();
  host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true; host.client = {};
  host.context = { globalState: { keys: () => [...records.keys()], get: key => records.get(key) } };
  host.scopeCleanupRecordPrefix = () => 'cleanup:'; host.workerCodeSyncTargets = () => targets; host.enabledWorkerConfigs = () => targets;
  host.localMachineStateGuard = () => ({ unknown: false, prefixes: [] }); host.targetRootGuard = () => ({ unknown: false, prefixes: [] }); host.sftpServerOptions = target => target;
  host.observeResearchNodeLocations = async () => ({ localWeights: { [file]: { size: 3, sha256: 'b'.repeat(64) } }, workers: targets.map(row => ({ ...row, weights: [{ path: file, actual: { size: 3, sha256: 'b'.repeat(64) } }] })) });
  host.updateSyncScopeHolds = async (_root, change) => { change(holds); };
  host.revokeScopeReviewOnError = async (_identity, error) => { throw error; };
  host.completeTrackedScopeCleanup = async (_root, rpc, batch) => { sent.push(batch.node.id); await rpc('files.cleanup.execute', {}); return [batch.node.id === executionFailure ? { state: 'unknown', error: 'TARGET_CHANGED' } : { state: 'completed' }]; };
  host.inspectScopeCleanupRecords = async (_root, keys) => { assert.deepEqual(Array.from(keys), ['cleanup:old']); };
  const args = { roundId: 'r', nodeId: 'n', path: file, locations: ['local', 'w1'], confirm: true };
  await assert.rejects(host.retireResearchWeightCopies(args), /取消/); assert.deepEqual(sent, []); assert.equal(holds[file], undefined);
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts'), { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const { ProjectMcpOperations } = require('../../src/mcp/ProjectOperations.ts');
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => createProjectAuthorization(root) },
    methods: () => ({ 'mcp.operation': () => ({}), 'research.retire.weights': input => host.retireResearchWeightCopies(input) }) });
  const operationRecords = {};
  const operations = new ProjectMcpOperations({ root: () => root, gateway: () => gateway, records: () => operationRecords, changed() {} });
  const server = createProjectMcpServer('fixture', async (method, value) => method === 'mcp.catalog' ? PROJECT_TOOLS : operations.call(value.tool, value.arguments));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b); await client.listTools();
    const receipt = await client.callTool({ name: 'research_retire_weights', arguments: args });
    assert.equal(receipt.structuredContent.status, 'running'); await new Promise(resolve => setImmediate(resolve));
    const result = (await client.callTool({ name: 'operation_get', arguments: receipt.structuredContent.nextArguments })).structuredContent;
    assert.equal(result.status, 'failed'); assert.deepEqual(sent, []);
  } finally { await client.close(); await server.close(); }
  review = true; const result = await host.retireResearchWeightCopies(args);
  assert.equal(result.ok, true); assert.deepEqual(sent, ['local', 'w1']); assert.equal(result.references.sharedInRound, true); assert.ok(!sent.includes('w2'));
  assert.equal(SyncResolution.isSyncHeld(file, holds, 'w1'), true); assert.equal(SyncResolution.isSyncHeld(file, holds, 'w2'), false);
  previewFailure = 'w2'; const preflight = await host.retireResearchWeightCopies({ ...args, locations: ['local', 'w2'] });
  assert.equal(preflight.state, 'failed'); assert.deepEqual(sent, ['local', 'w1']); assert.match(preflight.errors.join(), /PARENT_CD_FAILED/); previewFailure = '';
  executionFailure = 'w1'; const partial = await host.retireResearchWeightCopies({ ...args, locations: ['local', 'w1', 'w2'] });
  assert.deepEqual(Array.from(partial.unknown), ['w1']); assert.deepEqual(Array.from(partial.unexecuted), ['w2']); assert.ok(!sent.includes('w2'));
  assert.equal(SyncResolution.isSyncHeld(file, holds, 'w2'), false);
  records.set('cleanup:old', { state: 'unknown', endpoint: 'w1', kind: 'remote', requestedRoot: '/work', paths: [file] });
  await assert.rejects(host.retireResearchWeightCopies(args), /未重复发送/); assert.deepEqual(sent, ['local', 'w1', 'local', 'w1']);
});
