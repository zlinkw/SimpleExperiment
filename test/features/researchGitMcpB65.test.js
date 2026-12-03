const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');

test('MCP and panel host compare the same frozen node versions in the same direction', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-mcp-b65-')), sourceRoot = path.join(root, 'source');
  const baseCommit = 'a'.repeat(40), sourceCommit = 'b'.repeat(40);
  const state = { rounds: [{ id: 'round', nodes: [
    { id: 'base', name: 'Base', kind: 'baseline', baselineId: 'base', baselineVersion: { root, commit: baseCommit } },
    { id: 'source', name: 'Source', kind: 'innovation', baselineId: 'base', sources: [], codeBinding: { branchRoot: sourceRoot, commit: sourceCommit } }
  ] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); const methodsFound = {};
  (function visit(node) { if (ts.isMethodDeclaration(node) && ['compareResearchNodeVersions', 'createResearchNodeWorktree'].includes(node.name.getText(tree))) methodsFound[node.name.getText(tree)] = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  assert.ok(methodsFound.compareResearchNodeVersions); assert.ok(methodsFound.createResearchNodeWorktree);
  const code = ts.transpileModule('class Subject { ' + Object.values(methodsFound).join(' ') + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const canonicalComparablePath = value => path.resolve(value).toLowerCase();
  const compareResearchGitVersions = (sourceVersion, targetVersion) => ({ source: sourceVersion, target: targetVersion, status: 'compared', mergeBases: [baseCommit], changes: [{ status: 'M', paths: ['model.py'] }] });
  const Subject = vm.runInNewContext(code, { fsNode: fs, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'rounds', readResearchRounds: () => state, canonicalComparablePath, compareResearchGitVersions, mcpInvocation: { getStore: () => undefined } });
  const host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.branchProjectService = () => ({ verifyAll: () => ({ ancestors: [{ record: { id: 'ancestor', gitRoot: root } }], branches: [{ record: { ancestorId: 'ancestor', workspaceRoot: sourceRoot } }] }) });
  const params = { roundId: 'round', sourceNodeId: 'source', targetNodeId: 'base' }, direct = host.compareResearchNodeVersions(params);
  let writes = 0; host.createBranchFromAncestorFromUi = async () => { throw new Error('用户取消'); };
  const methods = { 'research.git.compare': args => host.compareResearchNodeVersions(args), 'research.git.create': args => host.createResearchNodeWorktree(args) };
  const grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => grant }, methods: () => methods });
  const server = createProjectMcpServer('fixture', async (method, args) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(args.tool, args.arguments));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const tools = (await client.listTools()).tools, result = await client.callTool({ name: 'research_git_compare', arguments: params });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    assert.deepEqual(JSON.parse(JSON.stringify(direct)), JSON.parse(JSON.stringify(result.structuredContent)));
    assert.equal(new AjvJsonSchemaValidator().getValidator(tools.find(row => row.name === 'research_git_compare').outputSchema)(result.structuredContent).valid, true);
    assert.equal(result.structuredContent.source.commit, sourceCommit); assert.equal(result.structuredContent.target.commit, baseCommit);
    const cancelled = await client.callTool({ name: 'research_git_create', arguments: { roundId: 'round', nodeId: 'source', confirm: true } });
    assert.equal(cancelled.isError, true); assert.match(JSON.stringify(cancelled), /用户取消/); assert.equal(writes, 0);
  } finally { await client.close(); await server.close(); }
});
