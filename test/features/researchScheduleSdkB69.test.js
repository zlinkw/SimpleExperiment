const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const scheduling = require('../../src/features/ResearchScheduling.ts'), queue = require('../../src/features/DistributedPlanQueue.ts'), gpu = require('../../src/features/GpuMemoryScheduling.ts');
const { mcpInvocation } = require('../../src/mcp/Invocation.ts');

test('SDK reaches the same Host, reports resources and requests one scoped batch', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts'), { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b69-sdk-')), sha = 'a'.repeat(40), submitted = [];
  const nodes = ['a', 'b'].map((id, index) => ({ id, name: id, codeBinding: { branchRoot: root, commit: sha }, selections: [{ planFile: 'plan.yaml', index, parameters: { seed: 0, v: index } }], runs: [] }));
  const items = nodes.map((node, index) => ({ id: node.id, nodeId: node.id, planFile: 'plan.yaml', index, priority: 2 - index, minMemoryMb: 1000, cardCount: 1, state: 'pending' }));
  const state = { schemaVersion: 1, project: root, revision: 1, rounds: [{ id: 'r', nodes, schedule: { seed: 0, budget: 2, items } }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), ast = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let declaration, handler;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(ast) === 'researchSchedule') declaration = node.getText(ast); if (ts.isPropertyAssignment(node) && node.name.getText(ast) === '"research.schedule"') handler = node.initializer.getText(ast); ts.forEachChild(node, visit); })(ast);
  const code = ts.transpileModule(`class Host { ${declaration} }; Host.prototype.researchSchedule`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const binding = { hostname: 'host', port: 22, user: 'u', alias: 'w', authentication: [] }, targets = [{ id: 'w', host: 'w', user: 'u', port: 22, sshBinding: binding }];
  const preview = { plan: { revision: 'rev', text: 'command: run {matrix.v}\noutput_dir: out/{matrix.v}\n' }, workers: [{ id: 'w', projectRoot: '/project' }], sshBindings: { w: binding }, connectionSnapshot: 'connection' };
  let reviews = 0, approve = true, changeBudget = false;
  const sandbox = { fsNode: fs, path, DistributedPlanQueue: queue, GpuMemoryScheduling: gpu, GpuQuotaScheduling: require('../../src/features/GpuQuotaScheduling.ts'), ResearchScheduling: scheduling, mcpInvocation, projectStateFile: () => 'state', readResearchRounds: () => state,
    changeResearchRounds: async (_file, _project, request) => { const entry = items.find(value => value.id === request.itemId); assert.equal(entry.state, request.expectedState); entry.state = request.state; if (request.requestId) entry.requestId = request.requestId; },
    readResearchExecutionIdentity: () => ({ headCommit: sha, branch: 'feature', dirty: false }), errorMessage: error => error.message, isDeepStrictEqual: require('node:util').isDeepStrictEqual,
    vscode: { window: { showInformationMessage: async () => '确认查询', showWarningMessage: async () => { reviews++; if (changeBudget) state.rounds[0].schedule.budget = 1; return approve ? '确认提交' : undefined; } } } };
  const host = { captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, assertBranchDispatchRoot: value => value, branchPlanLocalPreview: async () => preview,
    openBranchExecutionScope: async () => ({ targets, scheduler: {}, connectionSnapshot: 'connection', sshBindings: { w: binding }, assertCurrent() {}, verifySshBindings: async () => {}, client: { disconnect: async () => {} } }), bindBranchSshRound: async () => {}, branchCodeSyncTargets: () => targets,
    readBranchSchedulingObservations: async () => ({ targets, probes: { w: { status: 'ok' } }, gpu: { w: [0, 1].map(index => ({ index, uuid: 'GPU-' + index, utilization: 0, memoryUsedMb: 0, memoryTotalMb: 32768, processCount: 0 })) }, snapshots: [{ workerId: 'w', queryComplete: true, capabilities: { taskLifecycle: 2 }, tasks: [] }] }),
    branchQueueSnapshotFor: async () => ({ state: 'ok', queue: queue.emptyDistributedQueue() }), enabledWorkerConfigs: () => [], withPluginStateFileLease: async (_r, _f, _kind, _label, fn) => fn(),
    submitResearchNodeRun: async (params, batch) => { submitted.push({ params, batch }); return { status: 'queued', operationId: 'op-' + batch.item.id, workflowId: 'wf-' + batch.item.id }; } };
  host.researchSchedule = vm.runInNewContext(code, sandbox).bind(host);
  const make = ts.transpileModule(`function make(){return ${handler}};make`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const methods = { 'research.schedule': vm.runInNewContext(make, sandbox).call(host) }, grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => grant }, methods: () => methods });
  const server = createProjectMcpServer('fixture', async (method, args) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(args.tool, args.arguments));
  const client = new Client({ name: 'fixture', version: '1' }), [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const call = () => client.callTool({ name: 'research_schedule', arguments: { action: 'submit', roundId: 'r', confirm: true } });
    approve = false; const cancelled = await call(); assert.notEqual(cancelled.isError, true, JSON.stringify(cancelled)); assert.equal(submitted.length, 0);
    approve = true; changeBudget = true; await call(); assert.equal(submitted.length, 0);
    state.rounds[0].schedule.budget = 2; changeBudget = false;
    approve = true; const result = await call(); assert.notEqual(result.isError, true, JSON.stringify(result));
    assert.equal(reviews, 3); assert.equal(submitted.length, 2); assert.deepEqual(submitted.map(value => value.batch.cards[0].gpuId), ['0', '1']);
    assert.deepEqual(submitted.map(value => value.batch.parameters.seed), [0, 0]); assert.equal(items.every(item => item.state === 'queued'), true);
    await call(); assert.equal(submitted.length, 2);
  } finally { await client.close(); await server.close(); }
});
