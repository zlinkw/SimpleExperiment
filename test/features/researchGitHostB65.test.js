const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript'), crypto = require('node:crypto');
require('../_helpers/registerTsRequire');

test('promotion binds selected completed evidence and persists every isolated step', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-host-b65-')), sourceRoot = path.join(root, 'source');
  const old = 'a'.repeat(40), source = 'b'.repeat(40), merged = 'c'.repeat(40);
  const state = { revision: 1, rounds: [{ id: 'round', nodes: [
    { id: 'base', kind: 'baseline', baselineId: 'base', name: 'Base', baselineVersion: { root, commit: old } },
    { id: 'node', kind: 'innovation', baselineId: 'base', name: 'N', sources: [], evidenceLinks: [], codeBinding: { branchRoot: sourceRoot, commit: source, baselineCommit: old, sources: [] },
      runs: [{ id: 'run', branchRoot: sourceRoot, commit: source, workflowId: 'flow', planFile: 'P.yaml', planRevision: 'revision', indices: [0] }] }
  ] }] };
  const text = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', text, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'researchGitIntegration') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  assert.ok(method);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const phases = [], calls = [], clone = value => JSON.parse(JSON.stringify(value)); let verified = false;
  const identity = value => ({ toplevel: value, commonDir: root, branch: 'main', headCommit: old, detached: false, dirty: false, error: '', remotes: [] });
  const api = { assertResearchIntegrationTarget() {}, createResearchIntegration() { calls.push('create'); },
    prepareResearchIntegrationSource() { calls.push('merge'); return { status: 'ready', conflicts: [] }; },
    inspectResearchIntegrationSource() { return { conflicts: [], unstaged: false, untracked: [], staged: 'one file', tree: 'd'.repeat(40) }; },
    researchCommitTree(_root, commit) { return commit === source ? 'e'.repeat(40) : 'd'.repeat(40); },
    commitResearchIntegrationSource() { calls.push('commit'); return merged; }, applyResearchIntegration() { calls.push('apply'); } };
  const sandbox = { fsNode: fs, path, crypto, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'rounds',
    readResearchRounds: () => clone(state), changeResearchRounds: async (_file, _project, request) => { const n = state.rounds[0].nodes[1]; n.integrations ||= []; const i = n.integrations.findIndex(row => row.id === request.operation.id); if (i < 0) n.integrations.push(clone(request.operation)); else n.integrations[i] = clone(request.operation); state.revision++; phases.push(request.operation.phase); return clone(state); },
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), readGitIdentityProbe: identity, readResearchExecutionIdentity: identity, verifyResearchCodeBinding() {},
    mcpInvocation: { getStore: () => undefined }, ResearchGitIntegration: api,
    compareResearchGitVersions: (a, b) => ({ source: a, target: b, changes: [], mergePreview: '', status: 'compared' }),
    BranchPullRequest: { normalizeGithubTarget: () => undefined }, BranchHeadBinding: { runGitBinary() {}, bindPlanSourceToCommit: async () => ({ ok: true }) },
    hasVerifiedCompletion: () => verified, runGitCommand: () => ({ ok: true, stdout: 'diff' }),
    vscode: { window: { showWarningMessage: async (_text, _opts, action) => action, showTextDocument: async () => {} }, workspace: { openTextDocument: async x => x } },
    UiCommandCancelled: class extends Error {}, errorMessage: e => e.message };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject();
  host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.branchProjectService = () => ({ verifyAll: () => ({ ancestors: [{ record: { id: 'ancestor', gitRoot: root } }], branches: [{ record: { ancestorId: 'ancestor', workspaceRoot: sourceRoot } }] }) });
  host.branchPrRepoLease = () => async (_key, fn) => fn(); host.withPluginStateFileLease = async (_root, _file, _kind, _label, fn) => fn();
  host.pickBranchProjectDirectory = async () => root; host.branchQueueSnapshotFor = async () => ({ state: 'ok', queue: { plans: [{ id: 'flow', planFile: 'P.yaml', revision: 'revision', jobs: [{ index: 0 }], executionSource: {} }] } });
  const request = { action: 'start', roundId: 'round', nodeId: 'node', targetNodeId: 'base', targetRoot: root, evidence: ['run'] };
  await assert.rejects(host.researchGitIntegration(request), /完成确证/); assert.deepEqual(calls, []);
  verified = true;
  const start = await host.researchGitIntegration(request);
  const operationId = start.operation.id, params = { roundId: 'round', nodeId: 'node', operationId };
  await host.researchGitIntegration({ ...params, action: 'continue' });
  await host.researchGitIntegration({ ...params, action: 'continue' });
  await assert.rejects(host.researchGitIntegration({ ...params, action: 'apply' }), /代码与所选运行不同/);
  assert.deepEqual(calls, ['create', 'merge', 'commit']);
  state.rounds[0].nodes[1].runs.push({ id: 'new-run', branchRoot: sourceRoot, commit: merged, workflowId: 'flow', planFile: 'P.yaml', planRevision: 'revision', indices: [0] });
  await assert.rejects(host.researchGitIntegration({ ...params, action: 'apply', evidence: ['missing'] }), /依据已不存在/);
  const result = await host.researchGitIntegration({ ...params, action: 'apply', evidence: ['new-run'] });
  assert.deepEqual(phases, ['creating', 'ready', 'merging', 'review', 'committing', 'ready', 'applying', 'applied']);
  assert.deepEqual(calls, ['create', 'merge', 'commit', 'apply']);
  assert.equal(result.operation.head, merged); assert.deepEqual(Array.from(result.operation.evidence), ['new-run']);
});

test('integration operation survives reload with exact source, target and evidence', async () => {
  const rounds = require('../../src/features/ResearchRounds.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-state-b65-')), file = path.join(root, 'rounds.json');
  let state = rounds.readResearchRounds(file, root);
  const change = request => rounds.changeResearchRounds(file, root, { ...request, revision: state.revision }, () => {});
  state = await change({ action: 'createRound', name: 'R' }); const roundId = state.rounds[0].id;
  const commit = 'a'.repeat(40);
  state = await change({ action: 'createNode', roundId, kind: 'baseline', name: 'Base', baselineVersion: { root, commit, branch: 'main', dirty: false } });
  const baseId = state.rounds[0].nodes[0].id;
  state = await change({ action: 'createNode', roundId, kind: 'innovation', name: 'A', baselineId: baseId });
  const nodeId = state.rounds[0].nodes[1].id;
  const operation = { id: 'op', targetNodeId: baseId, sourceNodeIds: [nodeId], nextSource: 0, head: commit, phase: 'creating', evidence: ['run'],
    plan: { target: { root, commit, branch: 'main' }, sources: [{ root, commit }], integrationRoot: path.join(root, 'isolated') } };
  state = await change({ action: 'integration', roundId, nodeId, operation });
  assert.deepEqual(rounds.readResearchRounds(file, root).rounds[0].nodes[1].integrations[0], operation);
});

test('verification branch uses the exact completed integration commit', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-verify-b65-'));
  const baseline = 'a'.repeat(40), integrated = 'b'.repeat(40);
  const op = { id: 'op', phase: 'ready', nextSource: 1, head: integrated, plan: { sources: [{}], integrationRoot: root, target: { root } } };
  const state = { rounds: [{ id: 'round', nodes: [{ id: 'base', kind: 'baseline', baselineVersion: { root, commit: baseline } }, { id: 'node', kind: 'innovation', baselineId: 'base', sources: [], integrations: [op] }] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'createResearchNodeWorktree') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const sandbox = { fsNode: fs, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'rounds', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), ResearchGitIntegration: { assertResearchIntegrationHead(_plan, head) { assert.equal(head, integrated); } },
    runGitCommand: () => ({ ok: true }), mcpInvocation: { getStore: () => undefined } };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.branchProjectService = () => ({ verifyAll: () => ({ ancestors: [{ record: { id: 'ancestor', gitRoot: root } }] }) });
  host.createBranchFromAncestorFromUi = async selected => { selected.assertCurrent(); assert.equal(selected.baseCommit, integrated); return { ok: true }; };
  assert.equal((await host.createResearchNodeWorktree({ roundId: 'round', nodeId: 'node', operationId: 'op' })).ok, true);
});
