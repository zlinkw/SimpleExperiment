const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');
test('node reference request binds the registered branch and frozen commit before native review', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-ref-b67-')), branchRoot = path.join(root, 'branch'), commit = 'a'.repeat(40);
  const base = { id: 'base', baselineVersion: { root, commit } }, node = { id: 'node', kind: 'innovation', baselineId: 'base', codeBinding: { branchRoot, commit } };
  const state = { rounds: [{ id: 'round', nodes: [base, node] }] }, branch = { id: 'branch-id', ancestorId: 'ancestor-id', workspaceRoot: branchRoot };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(item) { if (ts.isMethodDeclaration(item) && item.name.getText(tree) === 'retireResearchNodeReferences') method = item.getText(tree); ts.forEachChild(item, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const sandbox = { fsNode: fs, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), mcpInvocation: { getStore: () => undefined } };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.branchProjectService = () => ({ verifyAll: () => ({ ancestors: [{ record: { id: 'ancestor-id', gitRoot: root } }], branches: [{ record: branch }] }), registeredRootId: () => branch.id });
  let called = 0; host.reviewAndStartBranchRemoval = async (id, locations, selection, guard) => {
    called++; assert.equal(id, branch.id); assert.equal(locations.length, 0); assert.equal(selection.local, true); assert.equal(selection.remote, false);
    assert.equal(guard.expectedCommit, commit); guard.assertCurrent(); node.codeBinding.commit = 'b'.repeat(40);
    assert.throws(() => guard.assertCurrent(), /变化/); return { ok: true, state: 'accepted' };
  };
  await host.retireResearchNodeReferences({ roundId: 'round', nodeId: 'node', local: true, remote: false, confirm: true });
  assert.equal(called, 1); await assert.rejects(host.retireResearchNodeReferences({ roundId: 'round', nodeId: 'node', local: false, remote: false, confirm: true }), /选择/);
});
