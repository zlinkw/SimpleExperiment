const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');

test('GitHub publication reviews the exact ref and uses ordinary fast-forward only', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-github-b66-')), old = 'a'.repeat(40), target = 'b'.repeat(40), ref = 'refs/heads/innovation';
  const state = { rounds: [{ id: 'r', nodes: [{ id: 'n', kind: 'baseline', baselineVersion: { root, commit: target } }] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'publishResearchNodeGithub') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let remoteHead = old, approved = false, divergent = false, multiple = false; const writes = [];
  const git = (_root, args) => {
    if (args[0] === 'remote') return { ok: true, stdout: 'https://github.com/example/repo.git\n' + (multiple ? 'https://github.com/example/other.git\n' : '') };
    if (args[0] === 'ls-remote') return { ok: true, stdout: remoteHead + '\t' + ref + '\n' };
    if (args[0] === 'merge-base') return divergent ? { ok: false, code: 1 } : { ok: true };
    if (args[0] === 'diff') return { ok: true, stdout: '1 file changed' };
    if (args[0] === 'push') { writes.push(args); remoteHead = target; }
    return { ok: true, stdout: '' };
  };
  const sandbox = { fsNode: fs, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), mcpInvocation: { getStore: () => undefined }, runGitCommand: git,
    readResearchExecutionIdentity: () => ({ headCommit: target, dirty: false, error: '', remotes: [{ name: 'origin', url: 'https://github.com/example/repo.git' }] }),
    BranchPullRequest: { normalizeGithubTarget: () => ({ repoSelector: 'example/repo' }) },
    vscode: { window: { showWarningMessage: async (_label, _opts, action) => approved ? action : undefined } }, UiCommandCancelled: class extends Error {} };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.branchPrRepoLease = () => async (_key, action) => action();
  const request = { roundId: 'r', nodeId: 'n', githubRef: ref, confirm: true };
  multiple = true; await assert.rejects(host.publishResearchNodeGithub(request), /唯一目标/); assert.equal(writes.length, 0);
  multiple = false;
  await assert.rejects(host.publishResearchNodeGithub(request), /取消/); assert.equal(writes.length, 0);
  approved = true; divergent = true; await assert.rejects(host.publishResearchNodeGithub(request), /不能快进/); assert.equal(writes.length, 0);
  divergent = false; const result = await host.publishResearchNodeGithub(request);
  assert.equal(result.commit, target); assert.equal(result.previous, old); assert.equal(writes.length, 1);
  assert.deepEqual(Array.from(writes[0]), ['push', 'origin', target + ':' + ref]);
});
