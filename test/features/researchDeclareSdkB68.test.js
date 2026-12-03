const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const rounds = require('../../src/features/ResearchRounds.ts');
const paths = require('../../src/features/ProjectStatePaths.ts');
const queue = require('../../src/features/DistributedPlanQueue.ts');
const { mcpInvocation } = require('../../src/mcp/Invocation.ts');

function actualHostMethod(name, host) {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let arrow;
  (function visit(node) {
    if (ts.isPropertyAssignment(node) && node.name.getText(tree) === JSON.stringify(name)) arrow = node.initializer.getText(tree);
    ts.forEachChild(node, visit);
  })(tree);
  assert.ok(arrow);
  const code = ts.transpileModule('function make(){return ' + arrow + ';} make;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code, { fsNode: fs, path, mcpInvocation, DistributedPlanQueue: queue, ...paths, ...rounds,
    safeResultOutputPath: async (root, relative) => path.join(root, relative),
    readGitIdentityProbe: root => ({ toplevel: root, headCommit: 'a'.repeat(40), branch: 'master', dirty: false, error: '' }) }).call(host);
}

test('SDK submits one declaration, reads the same graph and safely retries', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts'), { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { AUTHORIZATION_KEY, createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b68-sdk-'));
  const host = { captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, withPluginStateFileLease: async (_root,_file,_kind,_label,fn) => fn() };
  const methods = { 'research.rounds.read': actualHostMethod('research.rounds.read', host), 'research.rounds.change': actualHostMethod('research.rounds.change', host) };
  const grant = createProjectAuthorization(root), gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: key => key === AUTHORIZATION_KEY ? grant : undefined }, methods: () => methods });
  const server = createProjectMcpServer('fixture', async (method, params) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(params.tool, params.arguments, { signal: new AbortController().signal }));
  const client = new Client({ name: 'fixture', version: '1' }), [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const args = { revision: 0, action: 'declareRound', requestId: 'sdk-request', name: '并行', baseline: { name: '基线' }, nodes: [
      { key: 'AB', name: 'A+B', kind: 'combination', sources: ['A','B'] }, { key: 'AC', name: 'A+C', kind: 'combination', sources: ['A','C'] }, { key: 'A', name: 'A', kind: 'innovation', sources: [] }, { key: 'B', name: 'B', kind: 'innovation', sources: [] }, { key: 'C', name: 'C', kind: 'innovation', sources: [] }] };
    const response = await client.callTool({ name: 'research_rounds_change', arguments: args }); assert.notEqual(response.isError, true, JSON.stringify(response));
    const tools = (await client.listTools()).tools, validate = new AjvJsonSchemaValidator().getValidator(tools.find(t => t.name === 'research_rounds_change').outputSchema);
    assert.equal(validate(response.structuredContent).valid, true);
    const retry = await client.callTool({ name: 'research_rounds_change', arguments: args }); assert.deepEqual(JSON.parse(JSON.stringify(retry.structuredContent)), JSON.parse(JSON.stringify(response.structuredContent)));
    let current = await methods['research.rounds.read'](), stored = current.rounds[0]; assert.equal(stored.nodes.length, 6);
    const [base, ab, ac, innovation, bNode, cNode] = stored.nodes;
    assert.deepEqual(ab.sources, [innovation.id, bNode.id]); assert.deepEqual(ac.sources, [innovation.id, cNode.id]);
    const file = paths.projectStateFile(root, 'simple-experiment', 'research-rounds', 'rounds.json'), project = queue.canonicalProjectId(root);
    current = await rounds.changeResearchRounds(file, project, { action: 'bindCode', revision: current.revision, roundId: stored.id, nodeId: innovation.id, binding: { branchRoot: root, commit: 'b'.repeat(40), baselineCommit: base.baselineVersion.commit, sources: [] } }, () => {});
    current = await rounds.changeResearchRounds(file, project, { action: 'beginRun', revision: current.revision, roundId: stored.id, nodeId: ab.id, run: { id: 'old-run', branchRoot: root, planFile: 'x', commit: 'c'.repeat(40), planRevision: 'r', indices: [0], operationId: 'op', workflowId: 'wf', status: 'preparing' } }, () => {});
    const before = structuredClone(current.rounds[0].nodes);
    const derive = { revision: current.revision, action: 'deriveNode', requestId: 'derive-A2', roundId: stored.id, nodeId: innovation.id, name: 'A2', combinationIds: [ab.id] };
    const derived = await client.callTool({ name: 'research_rounds_change', arguments: derive }); assert.notEqual(derived.isError, true, JSON.stringify(derived));
    const updated = derived.structuredContent.rounds[0], record = updated.derivations[0], a2 = updated.nodes.find(node => node.id === record.nodeId), ab2 = updated.nodes.find(node => node.id === record.combinations[0].newId);
    assert.deepEqual(Array.from(ab2.sources), [a2.id, bNode.id]); assert.deepEqual(Array.from(record.unselected), [ac.id]); assert.equal(record.combinations[0].oldId, ab.id);
    assert.deepEqual(JSON.parse(JSON.stringify(updated.nodes.slice(0, before.length))), JSON.parse(JSON.stringify(before))); assert.equal(updated.nodes.find(node => node.id === ab.id).runs[0].id, 'old-run');
    const again = await client.callTool({ name: 'research_rounds_change', arguments: derive }); assert.deepEqual(JSON.parse(JSON.stringify(again.structuredContent)), JSON.parse(JSON.stringify(derived.structuredContent)));
  } finally { await client.close(); await server.close(); }
});


test('SDK reaches batch Host once, binds AB after same-batch sources and isolates a missing source', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts'), { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b68-batch-sdk-')), sha = 'a'.repeat(40);
  const sourceText = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', sourceText, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'prepareResearchNodes') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Host {' + method + '};Host.prototype.prepareResearchNodes', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const nodes = [{ id: 'base', kind: 'baseline', baselineVersion: { root, commit: sha } }, { id: 'AB', name: 'AB', kind: 'combination', baselineId: 'base', sources: ['A','B'] }, { id: 'A', name: 'A', kind: 'innovation', baselineId: 'base', sources: [] }, { id: 'B', name: 'B', kind: 'innovation', baselineId: 'base', sources: [] }];
  const state = { rounds: [{ id: 'round', nodes }] }, registry = { ancestors: [{ record: { id: 'ancestor', gitRoot: root } }], branches: ['AB','A','B'].map(id => ({ record: { id, ancestorId: 'ancestor', workspaceRoot: path.join(root,id) } })) }; let reviews = 0, writes = [];
  const sandbox = { fsNode: fs, path, mcpInvocation, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => value, readResearchExecutionIdentity: () => ({ headCommit: sha, dirty: false }), verifyResearchCodeBinding: (_root,node,binding) => { if (node.id === 'AB') assert.deepEqual(JSON.parse(JSON.stringify(binding.sources)), [{ nodeId: 'A', commit: sha }, { nodeId: 'B', commit: sha }]); },
    errorMessage: error => error.message, vscode: { window: { showWarningMessage: async () => { reviews++; return '确认准备'; } } } };
  const host = { captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, branchProjectService: () => ({ verifyAll: () => registry }), scheduleBranchProjectsVerify: () => {}, refreshUnifiedDispatchPolicyAfterRegistryChange: () => {},
    bindResearchNodeCode: async params => { const node = nodes.find(value => value.id === params.nodeId); node.codeBinding = { branchRoot: params.branchRoot, commit: sha }; writes.push(node.id); return { binding: node.codeBinding }; } };
  host.prepareResearchNodes = vm.runInNewContext(code, sandbox).bind(host);
  const methods = { 'research.prepare': actualHostMethod('research.prepare', host) }, grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => grant }, methods: () => methods });
  const server = createProjectMcpServer('fixture', async (method,args) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(args.tool, args.arguments));
  const client = new Client({ name: 'fixture', version: '1' }), [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const items = ['AB','A','B'].map(id => ({ nodeId: id, branchRoot: path.join(root,id), ready: true }));
    const result = await client.callTool({ name: 'research_prepare', arguments: { roundId: 'round', items, confirm: true } });
    assert.notEqual(result.isError, true, JSON.stringify(result)); assert.deepEqual(writes, ['A','B','AB']); assert.equal(reviews, 1);
    assert.deepEqual(Array.from(result.structuredContent.results, row => row.nodeId), ['A','B','AB']); assert.equal(result.structuredContent.results.every(row => row.status === 'ready'), true);
    for (const node of nodes) delete node.codeBinding; writes = [];
    const missing = await client.callTool({ name: 'research_prepare', arguments: { roundId: 'round', items: [items[0],items[1]], confirm: true } });
    assert.notEqual(missing.isError, true, JSON.stringify(missing)); assert.deepEqual(writes, ['A']); assert.equal(missing.structuredContent.results.find(row => row.nodeId === 'AB').status, 'missing');
  } finally { await client.close(); await server.close(); }
});
