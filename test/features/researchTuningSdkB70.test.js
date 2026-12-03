const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript'), crypto = require('node:crypto');
require('../_helpers/registerTsRequire');
const rounds = require('../../src/features/ResearchRounds.ts'), tuning = require('../../src/features/ResearchTuning.ts');
const scheduling = require('../../src/features/ResearchScheduling.ts'), paths = require('../../src/features/ProjectStatePaths.ts');
const queue = require('../../src/features/DistributedPlanQueue.ts'), { mcpInvocation } = require('../../src/mcp/Invocation.ts');

test('SDK previews and approves selected sourced suggestions through the real host and round state', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts'), { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b70-sdk-')), sha = 'a'.repeat(40), planFile = 'plan.yaml';
  let planText = 'command: python train.py --seed {matrix.seed} --lr {matrix.lr}\noutput_dir: runs/{matrix.lr}\nmatrix:\n  seed: [0]\n  lr: [0.1, 0.2]\n';
  fs.writeFileSync(path.join(root, planFile), planText, 'utf8');
  const project = queue.canonicalProjectId(root), file = paths.projectStateFile(root, 'simple-experiment', 'research-rounds', 'rounds.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const node = { id: 'base', kind: 'baseline', name: 'base', innovation: '', resultNote: '', evidenceLinks: [], sources: [], baselineId: 'base', baselineVersion: { root, commit: sha, branch: 'master', dirty: false }, codeBinding: { branchRoot: root, commit: sha, baselineCommit: sha, sources: [] }, selections: [], runs: [{ id: 'old', branchRoot: root, planFile, commit: sha, planRevision: 'rev', indices: [0], selectedParameters: [{ index: 0, parameters: { seed: 0, lr: 0.1 } }], operationId: 'op', workflowId: 'wf', status: 'queued' }] };
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, project, revision: 1, rounds: [{ id: 'r', name: 'r', nodes: [node] }] }), 'utf8');
  const completion = require('../../src/features/VerifiedCompletion.ts');
  const job = { index: 0, workerId: 'w', commandId: 'cmd', outputDir: 'runs/0.1', command: 'python train.py --seed 0 --lr 0.1', lifecycleProtocol: 2 },
    plan = { id: 'wf', projectId: project, revision: 'rev', jobs: [job] }, snapshot = { state: 'ok', queue: { plans: [plan] } };
  job.verifiedCompletion = { schemaVersion: 1, identity: completion.completionIdentity(plan, job), verifiedAt: new Date().toISOString(), exitCode: 0 };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method, handler, fileMethod;
  (function visit(n) { if (ts.isMethodDeclaration(n) && n.name.getText(tree) === 'researchTuning') method = n.getText(tree); if (ts.isMethodDeclaration(n) && n.name.getText(tree) === 'readResearchLocationFile') fileMethod = n.getText(tree); if (ts.isPropertyAssignment(n) && n.name.getText(tree) === '"research.tuning"') handler = n.initializer.getText(tree); ts.forEachChild(n, visit); })(tree);
  const code = ts.transpileModule('class Host {' + method + '}; Host.prototype.researchTuning', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let reviews = 0, logs = 0, changeDuringReview = false, badRead = false;
  const data = Buffer.from('metric=0.8'), sha256 = crypto.createHash('sha256').update(data).digest('hex'), binding = { alias: 'worker', hostname: 'worker', user: 'u', port: 22 }, target = { id: 'w', host: 'worker', user: 'u', port: 22, remotePath: '/project' };
  const sandbox = { fsNode: fs, fs: fs.promises, path, JSON, crypto, Buffer, TextDecoder, require: name => name === '../mcp/query/Plans' ? require('../../src/mcp/query/Plans.ts') : require(name),
    mcpInvocation, DistributedPlanQueue: queue, ...paths, ...rounds, ResearchTuning: tuning, ResearchScheduling: scheduling,
    isDeepStrictEqual: require('node:util').isDeepStrictEqual, hasVerifiedCompletion: completion.hasVerifiedCompletion,
    readResearchExecutionIdentity: () => ({ headCommit: sha, dirty: false }), safeResultOutputPath: async (root, relative) => path.join(root, relative),
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), safeSyncPath: require('../../src/features/SyncResolution.ts').safeSyncPath, scopeInventoryPathAllowed: () => true, SshTransportIdentity_1: { resolveOpenSshBinding: async () => binding, assertOpenSshBinding: async () => {} }, UiCommandCancelled: class extends Error {},
    registeredBranchPlanDir: async () => root, readLocalPlans: async () => [{ planFile, revision: 'rev', text: planText }], errorMessage: error => error.message,
    vscode: { window: { showWarningMessage: async (_label, _options, action) => { if (action === '确认加入') { reviews++; if (changeDuringReview) snapshot.queue.plans[0].jobs[0].commandId = 'changed'; } return action; } } } };
  const host = { captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, assertBranchDispatchRoot: value => value,
    branchQueueSnapshotFor: async () => structuredClone(snapshot), withPluginStateFileLease: async (_r, _f, _k, _l, fn) => fn(),
    readResearchNodeLog: async () => { logs++; return { text: 'actual log', commandId: 'cmd' }; }, workerCodeSyncTargets: () => [target],
    targetRootGuard: () => ({ prefixes: [], unknown: false }), localMachineStateGuard: () => ({ prefixes: [], unknown: false }), sftpServerOptions: value => value,
    simpleSftpCapability: async () => ({ methodOptions: { 'sync.downloadMappedPaths': { projectBoundTarget: 1, resolvedSshBinding: 1, memoryGeneralFiles: 1 } } }),
    verifiedSftpProjectInventory: async () => ({ files: { 'runs/0.1/metric.txt': { size: data.length, sha256 } }, unverifiedFiles: {} }),
    simpleSftpApiCall: async () => ({ ok: true, memoryOnly: true, entries: [{ remotePath: 'runs/0.1/metric.txt', dataBase64: (badRead ? Buffer.from('wrong') : data).toString('base64') }] }) };
  const fileCode = ts.transpileModule('class FileHost {' + fileMethod + '}; FileHost.prototype.readResearchLocationFile', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  host.readResearchLocationFile = vm.runInNewContext(fileCode, sandbox).bind(host);
  host.researchTuning = vm.runInNewContext(code, sandbox).bind(host);
  const factory = ts.transpileModule('function make(){return ' + handler + '};make', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const methods = { 'research.tuning': vm.runInNewContext(factory, sandbox).call(host), 'mcp.operation': () => {} }, grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => grant }, methods: () => methods });
  const records = {}, waiters = new Map();
  const { ProjectMcpOperations } = require('../../src/mcp/ProjectOperations.ts');
  const operations = new ProjectMcpOperations({ root: () => root, gateway: () => gateway, records: () => records, changed: () => {
    for (const [id, resolve] of waiters) if (records[id]?.status !== 'running') { waiters.delete(id); resolve(); }
  } });
  const server = createProjectMcpServer('fixture', async (name, args) => name === 'mcp.catalog' ? PROJECT_TOOLS : operations.call(args.tool, args.arguments));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const base = { roundId: 'r', seed: 0, targets: [{ nodeId: 'base', planFile }], fixed: { seed: 0 }, vary: { lr: [0.1, 0.2] }, budget: 1 };
    const call = async args => {
      const receipt = await client.callTool({ name: 'research_tuning', arguments: args });
      if (receipt.isError) return receipt;
      const id = receipt.structuredContent.operationId;
      if (records[id].status === 'running') await new Promise(resolve => waiters.set(id, resolve));
      const observed = await client.callTool({ name: 'operation_get', arguments: { operationId: id } });
      assert.notEqual(observed.isError, true, JSON.stringify(observed));
      return { isError: observed.structuredContent.status === 'failed', structuredContent: observed.structuredContent.result };
    };
    const preview = await call({ ...base, action: 'preview' }); assert.notEqual(preview.isError, true, JSON.stringify(preview));
    const original = preview.structuredContent.draft[0], firstRow = original.rows[0];
    assert.equal(firstRow.parameters.seed, 0); assert.equal(original.reusable[0].runId, 'old'); assert.equal(preview.structuredContent.plan.selected.length, 1); assert.equal(preview.structuredContent.plan.selected[0].parameters.lr, 0.2);
    const firstSelection = { nodeId: 'base', index: firstRow.index, commit: original.commit, planRevision: original.planRevision, identity: firstRow.identity, parameters: firstRow.parameters, priority: 1, minMemoryMb: 0, cardCount: 1 };
    const needsRerun = await call({ ...base, action: 'approve', selected: [firstSelection], queueBudget: 1, requestId: 'must-rerun', confirm: true }); assert.equal(needsRerun.isError, true);
    const suggestions = [
      { id: 'log', reason: 'inspect selected log', condition: { seed: 0, lr: 0.1 }, evidence: [{ kind: 'log', nodeId: 'base', runId: 'old', jobIndex: 0 }] },
      { id: 'next', reason: 'inspect selected result', condition: { seed: 0, lr: 0.2 }, evidence: [{ kind: 'result', nodeId: 'base', runId: 'old', jobIndex: 0, workerId: 'w', path: 'runs/0.1/metric.txt' }] }
    ];
    const outside = structuredClone(suggestions); outside[1].evidence[0].path = 'outside/metric.txt';
    assert.equal((await call({ ...base, action: 'propose', suggestions: outside })).isError, true);
    badRead = true; assert.equal((await call({ ...base, action: 'propose', suggestions })).isError, true); badRead = false;
    const proposal = await call({ ...base, action: 'propose', suggestions }); assert.notEqual(proposal.isError, true, JSON.stringify(proposal));
    const sourced = proposal.structuredContent.suggestions[1]; assert.equal(sourced.evidence[0].observed.content, 'metric=0.8'); assert.ok(sourced.evidence[0].readAt);
    const candidate = sourced.draft[0], row = candidate.rows[0]; assert.equal(row.parameters.lr, 0.2);
    const selected = [{ nodeId: 'base', index: row.index, commit: candidate.commit, planRevision: candidate.planRevision, identity: row.identity, parameters: row.parameters, suggestionId: 'next', priority: 1, minMemoryMb: 0, cardCount: 1 }];
    const approve = { ...base, action: 'approve', suggestions, selected, queueBudget: 1, requestId: 'req', confirm: true };
    const denied = await call({ ...approve, confirm: false }); assert.equal(denied.isError, true);
    changeDuringReview = true; const stale = await call(approve); assert.equal(stale.isError, true); assert.equal(rounds.readResearchRounds(file, project).rounds[0].schedule, undefined);
    snapshot.queue.plans[0].jobs[0].commandId = 'cmd'; changeDuringReview = false;
    const result = await call(approve); assert.notEqual(result.isError, true, JSON.stringify(result));
    assert.equal(result.structuredContent.schedule.items[0].state, 'pending'); assert.equal(reviews, 2); assert.equal(logs, 3);
    const retry = await call(approve); assert.notEqual(retry.isError, true, JSON.stringify(retry)); assert.equal(retry.structuredContent.reused, true); assert.equal(reviews, 2);
    const rerun = await call({ ...base, action: 'approve', selected: [{ ...firstSelection, rerunOf: 'old' }], queueBudget: 2, requestId: 'rerun', confirm: true });
    assert.notEqual(rerun.isError, true, JSON.stringify(rerun)); assert.equal(rerun.structuredContent.schedule.items[1].rerunOf, 'old');
    assert.equal(rounds.readResearchRounds(file, project).rounds[0].nodes[0].runs[0].id, 'old');
    planText = 'command: python train.py --seed 9 --lr {matrix.lr}\noutput_dir: runs/{matrix.lr}\nmatrix:\n  lr: [0.1, 0.2]\n';
    fs.writeFileSync(path.join(root, planFile), planText, 'utf8');
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, project, revision: 10, rounds: [{ id: 'r', name: 'r', nodes: [{ ...node, runs: [], selections: [] }] }] }), 'utf8');
    const seedNine = await call({ ...base, seed: 9, fixed: { seed: 9 }, action: 'preview' });
    assert.notEqual(seedNine.isError, true, JSON.stringify(seedNine)); assert.equal(seedNine.structuredContent.draft[0].status, 'ready');
    assert.match(seedNine.structuredContent.draft[0].declaration.command, /--seed 9/);
  } finally { await client.close(); await server.close(); }
});
