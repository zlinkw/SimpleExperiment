const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const rounds = require('../../src/features/ResearchRounds.ts'), tuning = require('../../src/features/ResearchTuning.ts'), comparison = require('../../src/features/ResearchComparison.ts');
const scheduling = require('../../src/features/ResearchScheduling.ts'), paths = require('../../src/features/ProjectStatePaths.ts'), queue = require('../../src/features/DistributedPlanQueue.ts');
const completion = require('../../src/features/VerifiedCompletion.ts'), { mcpInvocation } = require('../../src/mcp/Invocation.ts');

test('SDK compares exact Worker files, locates missing control and offers the existing tuning path', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { ProjectMcpOperations } = require('../../src/mcp/ProjectOperations.ts'), { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b71-sdk-')), sha = 'a'.repeat(40), planFile = 'plan.yaml';
  let planText = 'command: python train.py --seed {matrix.seed} --lr {matrix.lr}\noutput_dir: runs/{matrix.lr}\nmatrix:\n  seed: [0]\n  lr: [0.1]\n';
  fs.writeFileSync(path.join(root, planFile), planText, 'utf8');
  const project = queue.canonicalProjectId(root), file = paths.projectStateFile(root, 'simple-experiment', 'research-rounds', 'rounds.json'); fs.mkdirSync(path.dirname(file), { recursive: true });
  const base = { kind: 'baseline', baselineId: 'base', name: 'base', innovation: '', resultNote: '', evidenceLinks: [], sources: [], baselineVersion: { root, commit: sha, branch: 'master', dirty: false }, codeBinding: { branchRoot: root, commit: sha, baselineCommit: sha, sources: [] }, selections: [] };
  const run = id => ({ id: 'run-' + id, branchRoot: root, planFile, commit: sha, planRevision: 'rev', indices: [0], selectedParameters: [{ index: 0, parameters: { seed: 0, lr: 0.1 } }], operationId: 'op-' + id, workflowId: 'wf-' + id, status: 'queued' });
  const nodes = [{ ...base, id: 'base', runs: [run('base')] }, { ...base, id: 'a', name: 'a', kind: 'innovation', baselineVersion: undefined, runs: [run('a')] }, { ...base, id: 'b', name: 'b', kind: 'innovation', baselineVersion: undefined, runs: [] }, { ...base, id: 'unused', name: 'unused', kind: 'innovation', baselineVersion: undefined, runs: [] }];
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, project, revision: 1, rounds: [{ id: 'r', name: 'r', nodes }] }), 'utf8');
  const jobs = ['base', 'a'].map(id => { const job = { index: 0, workerId: 'w', commandId: 'cmd-' + id, outputDir: 'runs/' + id, outputs: [], command: 'python train.py --seed 0 --lr 0.1', lifecycleProtocol: 2 }, plan = { id: 'wf-' + id, projectId: project, revision: 'rev', jobs: [job] }; job.verifiedCompletion = { schemaVersion: 1, identity: completion.completionIdentity(plan, job), verifiedAt: new Date().toISOString(), exitCode: 0 }; return plan; });
  const snapshot = { state: 'ok', queue: { plans: jobs } }, data = { 'runs/base/metrics.json': Buffer.from('{"dice":0.7}'), 'runs/a/metrics.json': Buffer.from('{"dice":0.8}') };
  const binding = { alias: 'worker', hostname: 'worker', user: 'u', port: 22 }, worker = { id: 'w', host: 'worker', user: 'u', port: 22, remotePath: '/project' };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true), extracted = {}, handlers = {};
  (function visit(n) { if (ts.isMethodDeclaration(n) && ['researchCompare','researchTuning','readResearchLocationFile'].includes(n.name.getText(tree))) extracted[n.name.getText(tree)] = n.getText(tree); if (ts.isPropertyAssignment(n) && n.name.getText(tree) === '"research.compare"') handlers.compare = n.initializer.getText(tree); if (ts.isPropertyAssignment(n) && n.name.getText(tree) === '"research.tuning"') handlers.tuning = n.initializer.getText(tree); ts.forEachChild(n, visit); })(tree);
  const sandbox = { fsNode: fs, fs: fs.promises, path, JSON, crypto, Buffer, TextDecoder, require: name => name === '../mcp/query/Plans' ? require('../../src/mcp/query/Plans.ts') : require(name), mcpInvocation, DistributedPlanQueue: queue, ...paths, ...rounds, ResearchTuning: tuning, ResearchComparison: comparison, ResearchScheduling: scheduling,
    isDeepStrictEqual: require('node:util').isDeepStrictEqual, hasVerifiedCompletion: completion.hasVerifiedCompletion, readResearchExecutionIdentity: () => ({ headCommit: sha, dirty: false }),
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), safeSyncPath: require('../../src/features/SyncResolution.ts').safeSyncPath, scopeInventoryPathAllowed: () => true, safeResultOutputPath: async (root, file) => path.join(root, file),
    SshTransportIdentity_1: { resolveOpenSshBinding: async () => binding, assertOpenSshBinding: async () => {} }, UiCommandCancelled: class extends Error {}, errorMessage: error => error.message,
    registeredBranchPlanDir: async () => root, readLocalPlans: async () => [{ planFile, revision: 'rev', text: planText }], vscode: { window: { showWarningMessage: async (_a, _b, action) => action } } };
  const code = ts.transpileModule('class Subject {' + Object.values(extracted).join('\n') + '}; Subject', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(code, sandbox), host = new Host(), messages = [];
  Object.assign(host, { captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, projectContextGeneration: 1, view: { webview: { postMessage: async item => messages.push(item) } },
    withPluginStateFileLease: async (_r, _f, _k, _l, fn) => fn(), assertBranchDispatchRoot: value => value, branchQueueSnapshotFor: async () => structuredClone(snapshot), workerCodeSyncTargets: () => [worker], targetRootGuard: () => ({ prefixes: [], unknown: false }), localMachineStateGuard: () => ({ prefixes: [], unknown: false }), sftpServerOptions: value => value,
    simpleSftpCapability: async () => ({ methodOptions: { 'sync.downloadMappedPaths': { projectBoundTarget: 1, resolvedSshBinding: 1, memoryGeneralFiles: 1 } } }),
    verifiedSftpProjectInventory: async ({ scopePaths }) => { const bytes = data[scopePaths[0]]; return { files: bytes ? { [scopePaths[0]]: { size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') } } : {}, unverifiedFiles: {} }; },
    simpleSftpApiCall: async (_method, args) => ({ ok: true, memoryOnly: true, entries: [{ remotePath: args.entries[0].remotePath, dataBase64: data[args.entries[0].remotePath].toString('base64') }] }) });
  const factory = ts.transpileModule('function make(){return ' + handlers.compare + '};make', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const tuningFactory = ts.transpileModule('function makeTuning(){return ' + handlers.tuning + '};makeTuning', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const methods = { 'research.compare': vm.runInNewContext(factory, sandbox).call(host), 'research.tuning': vm.runInNewContext(tuningFactory, sandbox).call(host), 'mcp.operation': () => {} }, grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => grant }, methods: () => methods });
  const records = {}, waiters = new Map(), operations = new ProjectMcpOperations({ root: () => root, gateway: () => gateway, records: () => records, changed: () => { for (const [id, resolve] of waiters) if (records[id]?.status !== 'running') { waiters.delete(id); resolve(); } } });
  const server = createProjectMcpServer('fixture', async (name, args) => name === 'mcp.catalog' ? PROJECT_TOOLS : operations.call(args.tool, args.arguments));
  const client = new Client({ name: 'fixture', version: '1' }), [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const args = { roundId: 'r', seed: 0, condition: { seed: 0, lr: 0.1 }, metric: 'dice', selector: { format: 'json', path: ['dice'] }, budget: 1,
      targets: [{ nodeId: 'base', planFile, runId: 'run-base', jobIndex: 0, workerId: 'w', path: 'runs/base/metrics.json' }, { nodeId: 'a', planFile, runId: 'run-a', jobIndex: 0, workerId: 'w', path: 'runs/a/metrics.json' }, { nodeId: 'b', planFile, priority: 1, minMemoryMb: 0, cardCount: 1 }, { nodeId: 'unused', planFile }], pairs: [{ left: 'base', right: 'a' }, { left: 'base', right: 'b' }] };
    const invoke = async (value, name = 'research_compare') => { const receipt = await client.callTool({ name, arguments: value }); assert.notEqual(receipt.isError, true, JSON.stringify(receipt)); const id = receipt.structuredContent.operationId; if (records[id].status === 'running') await new Promise(resolve => waiters.set(id, resolve)); const result = await client.callTool({ name: 'operation_get', arguments: { operationId: id } }); return result.structuredContent; };
    const operation = await invoke(args); assert.equal(operation.status, 'succeeded', JSON.stringify(operation)); const result = operation.result;
    assert.equal(result.comparisons[0].status, 'comparable'); assert.ok(Math.abs(result.comparisons[0].difference - 0.1) < 1e-9);
    assert.equal(result.comparisons[1].status, 'missing'); assert.deepEqual(Array.from(result.missing), ['b']); assert.equal(result.tuning.plan.selected[0].nodeId, 'b');
    assert.equal(result.rows[0].source.commandId, 'cmd-base'); assert.equal(result.rows[0].source.path, 'runs/base/metrics.json'); assert.ok(result.rows[0].source.sha256); assert.ok(result.rows[0].source.readAt); assert.equal(messages.at(-1).type, 'researchComparison');
    const changed = structuredClone(args); changed.targets[1].path = 'runs/base/metrics.json';
    const rejected = (await invoke(changed)).result; assert.equal(rejected.rows.find(row => row.nodeId === 'a').status, 'unavailable'); assert.equal(rejected.comparisons[0].status, 'unavailable'); assert.deepEqual(Array.from(rejected.missing), ['b']);
    const absent = structuredClone(args); absent.targets[1].path = 'runs/a/not-found.json'; const unreadable = (await invoke(absent)).result; assert.equal(unreadable.comparisons[0].status, 'unavailable');
    const reusableArgs = structuredClone(args); delete reusableArgs.targets[1].runId; delete reusableArgs.targets[1].jobIndex; delete reusableArgs.targets[1].path; delete reusableArgs.targets[1].workerId;
    const reused = (await invoke(reusableArgs)).result; assert.equal(reused.rows.find(row => row.nodeId === 'a').status, 'reusable'); assert.ok(reused.tuning.plan.reusable.some(row => row.nodeId === 'a')); assert.ok(!reused.missing.includes('a'));
    const originalPlan = planText; planText += '  batch: [8, 16]\n'; fs.writeFileSync(path.join(root, planFile), planText, 'utf8');
    const partial = structuredClone(args); partial.condition = { lr: 0.1 }; const ambiguous = (await invoke(partial)).result;
    assert.equal(ambiguous.rows.find(row => row.nodeId === 'b').status, 'needs_condition'); assert.equal(ambiguous.rows.find(row => row.nodeId === 'b').candidates.length, 2); assert.ok(!ambiguous.missing.includes('b'));
    planText = originalPlan; fs.writeFileSync(path.join(root, planFile), planText, 'utf8');
    assert.equal(rounds.readResearchRounds(file, project).rounds[0].schedule, undefined);
    const selected = result.tuning.plan.selected[0];
    const choice = { nodeId: selected.nodeId, index: selected.index, commit: selected.commit, planRevision: selected.planRevision, identity: selected.identity, parameters: selected.parameters, priority: selected.priority, minMemoryMb: selected.minMemoryMb, cardCount: selected.cardCount };
    const approval = await invoke({ ...result.tuning.requests.find(value => value.nodeId === 'b').request, action: 'approve', selected: [choice], queueBudget: 1, requestId: 'missing-b', confirm: true }, 'research_tuning');
    assert.equal(approval.status, 'succeeded', JSON.stringify(approval));
    const schedule = rounds.readResearchRounds(file, project).rounds[0].schedule; assert.equal(schedule.items.length, 1); assert.equal(schedule.items[0].nodeId, 'b'); assert.equal(schedule.items[0].state, 'pending');
  } finally { await client.close(); await server.close(); }
});
