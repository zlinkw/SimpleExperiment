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

test('panel service and MCP use one project state with exact combination sources and actual PLAN rows', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { AUTHORIZATION_KEY, createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rounds-project-'));
  fs.writeFileSync(path.join(root, 'PLAN.yaml'), 'command: train\nmatrix:\n  seed: [0, 1]\n  rate: [0.1, 0.2]\n', 'utf8');
  fs.writeFileSync(path.join(root, 'OTHER.yaml'), 'command: train\nmatrix:\n  seed: [9]\n', 'utf8');
  let generation = 1;
  const notifications = [];
  const host = { captureProjectContext: () => ({ root, generation }), projectContextIsCurrent: owner => owner.generation === generation,
    researchSelectionRoot: value => value,
    projectContextGeneration: generation, view: { webview: { postMessage: async item => notifications.push(item) } },
    withPluginStateFileLease: async (_root, _file, _kind, _label, fn) => fn() };
  const methods = { 'research.rounds.read': actualHostMethod('research.rounds.read', host), 'research.rounds.change': actualHostMethod('research.rounds.change', host) };
  let state = await methods['research.rounds.read']();
  state = await methods['research.rounds.change']({ revision: state.revision, action: 'createRound', name: '第一轮' });
  const roundId = state.rounds[0].id;
  state = await methods['research.rounds.change']({ revision: state.revision, action: 'createNode', roundId, kind: 'baseline', name: '原始基线' });
  const baselineId = state.rounds[0].nodes[0].id;
  for (const name of ['A', 'B', 'C']) state = await methods['research.rounds.change']({ revision: state.revision, action: 'createNode', roundId, kind: 'innovation', baselineId, name });
  const sources = state.rounds[0].nodes.filter(node => node.kind === 'innovation').map(node => node.id);
  const grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: key => key === AUTHORIZATION_KEY ? grant : undefined }, methods: () => methods });
  const server = createProjectMcpServer('fixture', async (method, params) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(params.tool, params.arguments, { signal: new AbortController().signal }));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const tools = (await client.listTools()).tools;
    const response = await client.callTool({ name: 'research_rounds_change', arguments: { revision: state.revision, action: 'createNode', roundId, kind: 'combination', baselineId, name: 'ABC', sources } });
    assert.notEqual(response.isError, true, JSON.stringify(response));
    const validate = new AjvJsonSchemaValidator().getValidator(tools.find(item => item.name === 'research_rounds_change').outputSchema);
    assert.equal(validate(response.structuredContent).valid, true);
    state = response.structuredContent;
    const combined = state.rounds[0].nodes.at(-1);
    assert.deepEqual(combined.sources, sources);
    assert.deepEqual(notifications.at(-1).result.rounds[0].nodes.at(-1).sources, sources);
    const selected = await client.callTool({ name: 'research_rounds_change', arguments: { revision: state.revision, action: 'selectRows', roundId, nodeId: combined.id, planFile: 'PLAN.yaml', indices: [0, 3] } });
    assert.notEqual(selected.isError, true, JSON.stringify(selected));
    state = selected.structuredContent;
    assert.equal(state.rounds[0].nodes.at(-1).selections[0].parameters.seed, 0);
    assert.equal(state.rounds[0].nodes.at(-1).selections[1].parameters.rate, 0.2);
    const changed = await methods['research.rounds.change']({ revision: state.revision, action: 'editNode', roundId, nodeId: combined.id, innovation: '自由说明', resultNote: '尚待实验', evidenceLinks: ['evidence/example'] });
    assert.equal((await client.callTool({ name: 'research_rounds', arguments: {} })).structuredContent.rounds[0].nodes.at(-1).innovation, '自由说明');
    assert.equal((await methods['research.rounds.read']()).rounds[0].nodes.at(-1).innovation, '自由说明');
    const edit = await client.callTool({ name: 'research_rounds_change', arguments: { revision: changed.revision, action: 'editNode', roundId, nodeId: combined.id, resultNote: '用户摘要' } });
    assert.equal(edit.structuredContent.rounds[0].nodes.at(-1).innovation, '自由说明');
    assert.equal(notifications.at(-1).result.rounds[0].nodes.at(-1).resultNote, '用户摘要');
    assert.equal((await methods['research.rounds.read']()).rounds[0].nodes.at(-1).resultNote, '用户摘要');
    await assert.rejects(methods['research.rounds.change']({ revision: edit.structuredContent.revision, action: 'selectRows', roundId, nodeId: combined.id, planFile: 'PLAN.yaml', indices: [0], expectedIdentities: ['stale'] }), /变化/);
    const matrix = await client.callTool({ name: 'plan_matrix', arguments: { planFile: 'PLAN.yaml' } });
    assert.notEqual(matrix.isError, true, JSON.stringify(matrix));
    const selectedByPreview = await client.callTool({ name: 'research_rounds_change', arguments: { revision: edit.structuredContent.revision, action: 'selectRows', roundId, nodeId: combined.id, planFile: 'PLAN.yaml', indices: [1], expectedParameters: [matrix.structuredContent.combinations[1]] } });
    assert.notEqual(selectedByPreview.isError, true, JSON.stringify(selectedByPreview));
    const other = await methods['research.rounds.change']({ revision: selectedByPreview.structuredContent.revision, action: 'selectRows', roundId, nodeId: combined.id, planFile: 'OTHER.yaml', indices: [0] });
    const cleared = await methods['research.rounds.change']({ revision: other.revision, action: 'selectRows', roundId, nodeId: combined.id, planFile: 'PLAN.yaml', indices: [] });
    assert.deepEqual(cleared.rounds[0].nodes.at(-1).selections.map(row => row.planFile), ['OTHER.yaml']);
    await assert.rejects(methods['research.rounds.change']({ revision: state.revision, action: 'renameRound', roundId, name: '旧版本' }), /刷新/);
    assert.equal(changed.rounds[0].nodes.at(-1).resultNote, '尚待实验');
    generation++;
  } finally { await client.close(); await server.close(); }
});

test('a project change while waiting for the state lease does not write or notify', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rounds-switch-'));
  let generation = 1;
  const notifications = [];
  const host = { captureProjectContext: () => ({ root, generation }), projectContextIsCurrent: owner => owner.generation === generation,
    view: { webview: { postMessage: async item => notifications.push(item) } },
    withPluginStateFileLease: async (_root, _file, _kind, _label, fn) => { generation++; return fn(); } };
  const change = actualHostMethod('research.rounds.change', host);
  await assert.rejects(change({ revision: 0, action: 'createRound', name: '不会写入' }), /项目已切换/);
  assert.equal(rounds.readResearchRounds(paths.projectStateFile(root, 'simple-experiment', 'research-rounds', 'rounds.json'), queue.canonicalProjectId(root)).rounds.length, 0);
  assert.equal(notifications.length, 0);
});

test('a stale panel request for project A cannot write project B at the same revision', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rounds-host-b-'));
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let clause;
  (function visit(node) { if (ts.isCaseClause(node) && node.expression.getText(tree) === '"researchRoundsChange"') clause = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  assert.ok(clause);
  const code = ts.transpileModule('async function run(message) { const command="researchRoundsChange"; switch(command) { ' + clause + ' } } run;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const run = vm.runInNewContext(code, { fsNode: fs, DistributedPlanQueue: queue, errorMessage: error => error.message });
  let writes = 0; const sent = [];
  const host = { projectContextGeneration: 2, captureProjectContext: () => ({ root, generation: 2 }), projectContextIsCurrent: () => true,
    view: { webview: { postMessage: async item => sent.push(item) } }, createLocalApiMethods: () => { writes++; return {}; } };
  await run.call(host, { project: 'project-A', projectGeneration: 1, requestId: 'stale', request: { revision: 0, action: 'createRound', name: 'A' } });
  assert.equal(writes, 0); assert.match(sent[0].error, /项目已切换/);
  assert.equal(fs.existsSync(path.join(root, 'simple_cluster')), false);
});
