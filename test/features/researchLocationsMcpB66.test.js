const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
function projectRpc(root, gateway, catalog) {
  const { ProjectMcpOperations } = require('../../src/mcp/ProjectOperations.ts'), records = {};
  const operations = new ProjectMcpOperations({ root: () => root, gateway: () => gateway, records: () => records, changed() {} });
  return async (method, value) => method === 'mcp.catalog' ? catalog : operations.call(value.tool, value.arguments);
}
async function complete(client, name, args) {
  const receipt = await client.callTool({ name, arguments: args });
  assert.equal(receipt.structuredContent.status, 'running');
  await new Promise(resolve => setImmediate(resolve));
  return (await client.callTool({ name: 'operation_get', arguments: receipt.structuredContent.nextArguments })).structuredContent;
}
test('MCP observes the same Host node state and validates the returned schema', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts'), { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-mcp-locations-b66-')), commit = 'a'.repeat(40);
  const state = { rounds: [{ id: 'round', nodes: [{ id: 'node', kind: 'baseline', baselineVersion: { root, commit }, weights: [] }] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'observeResearchNodeLocations') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const sandbox = { fsNode: fs, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), readResearchExecutionIdentity: () => ({ headCommit: commit, dirty: false, error: '', remotes: [] }), mcpInvocation: { getStore: () => undefined } };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.buildDistributedJobCodeManifest = async () => ({}); host.workerCodeSyncTargets = () => []; host.enabledWorkerConfigs = () => [];
  const args = { roundId: 'round', nodeId: 'node' }, direct = await host.observeResearchNodeLocations(args), grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => grant }, methods: () => ({ 'mcp.operation': () => ({}), 'research.locations.observe': input => host.observeResearchNodeLocations(input) }) });
  const server = createProjectMcpServer('fixture', projectRpc(root, gateway, PROJECT_TOOLS));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b); const tools = (await client.listTools()).tools;
    const result = await complete(client, 'research_locations', args); assert.equal(result.status, 'succeeded', JSON.stringify(result));
    assert.equal(result.result.expectedCommit, direct.expectedCommit); assert.equal(result.result.nodeId, direct.nodeId);
    assert.equal(new AjvJsonSchemaValidator().getValidator(tools.find(row => row.name === 'operation_get').outputSchema)(result).valid, true);
  } finally { await client.close(); await server.close(); }
});

test('MCP publishes through the panel Host and cancellation leaves the ref unchanged', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts'), { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-mcp-publish-b66-')), old = 'a'.repeat(40), commit = 'b'.repeat(40), ref = 'refs/heads/feature';
  const state = { rounds: [{ id: 'r', nodes: [{ id: 'n', kind: 'baseline', baselineVersion: { root, commit } }] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'publishResearchNodeGithub') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let head = old, approved = false, writes = 0;
  const runGitCommand = (_root, args) => {
    if (args[0] === 'remote') return { ok: true, stdout: 'https://github.com/example/repo.git\n' };
    if (args[0] === 'ls-remote') return { ok: true, stdout: head + '\t' + ref + '\n' };
    if (args[0] === 'push') { writes++; head = commit; }
    return { ok: true, stdout: '' };
  };
  const sandbox = { fsNode: fs, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), mcpInvocation: { getStore: () => undefined }, runGitCommand,
    readResearchExecutionIdentity: () => ({ headCommit: commit, dirty: false, error: '', remotes: [{ name: 'origin', url: 'https://github.com/example/repo.git' }] }),
    BranchPullRequest: { normalizeGithubTarget: () => ({ repoSelector: 'example/repo' }) },
    vscode: { window: { showWarningMessage: async (_label, _options, action) => approved ? action : undefined } }, UiCommandCancelled: class extends Error {} };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.branchPrRepoLease = () => async (_key, action) => action();
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => createProjectAuthorization(root) }, methods: () => ({ 'mcp.operation': () => ({}), 'research.locations.github': input => host.publishResearchNodeGithub(input) }) });
  const server = createProjectMcpServer('fixture', projectRpc(root, gateway, PROJECT_TOOLS));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair(), args = { roundId: 'r', nodeId: 'n', githubRef: ref, confirm: true };
  try {
    await server.connect(a); await client.connect(b);
    await client.listTools(); const cancelled = await complete(client, 'research_locations_github', args);
    assert.equal(cancelled.status, 'failed'); assert.equal(writes, 0); assert.equal(head, old);
    approved = true; const result = await complete(client, 'research_locations_github', args);
    assert.equal(result.status, 'succeeded', JSON.stringify(result)); assert.equal(result.result.commit, commit); assert.equal(writes, 1); assert.equal(head, commit);
  } finally { await client.close(); await server.close(); }
});

test('MCP routes selected unbound weight and Worker targets through the shared Host', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts'), { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-mcp-weight-b66-'));
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'syncResearchNodeWeight') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const Subject = vm.runInNewContext(ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {});
  const host = new Subject(); let received;
  host.syncResearchWeightCopies = async input => { received = input; return { ok: true, direction: 'local-to-workers', roundId: input.roundId, nodeId: input.nodeId, path: input.path, sourceId: input.sourceId, synced: 1, excluded: 0, syncedWorkers: ['w'], skippedWorkers: [], errors: [] }; };
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => createProjectAuthorization(root) }, methods: () => ({ 'mcp.operation': () => ({}), 'research.locations.weightSync': input => host.syncResearchNodeWeight(input) }) });
  const server = createProjectMcpServer('fixture', projectRpc(root, gateway, PROJECT_TOOLS));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  const args = { roundId: 'r', nodeId: 'n', path: 'work_dirs/w.pt', sourceId: 'local', serverIds: ['w'], confirm: true };
  try {
    await server.connect(a); await client.connect(b); await client.listTools(); const result = await complete(client, 'research_weight_sync', args);
    assert.equal(result.status, 'succeeded', JSON.stringify(result)); assert.equal(received.sourceId, 'local'); assert.deepEqual(received.serverIds, ['w']);
    assert.equal(result.result.synced, 1); assert.deepEqual(result.result.syncedWorkers, ['w']);
  } finally { await client.close(); await server.close(); }
});
