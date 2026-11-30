const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../../src/extension/PlanCleanupHost.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

test('Plan native review revokes only the original identity when context changes', async () => {
  for (const scenario of ['stable', 'returned', 'observed-then-error', 'lost', 'revoke-failed']) {
    const root = '/project-a', reviewId = 'a'.repeat(32), calls = [];
    let changed;
    const workspace = { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders(fn) { changed = fn; return { dispose() {} }; } };
    const host = { simpleSftpApiCall: async (method, params, _timeout, _progress, _observation, _guard, _branch, _before, _reconcile, observe) => {
      calls.push({ method, params });
      if (method === 'files.branchCleanup.review') {
        if (scenario !== 'stable') { workspace.workspaceFolders = [{ uri: { fsPath: '/project-b' } }]; changed(); assert.equal(params.signal.aborted, true); }
        if (scenario === 'lost') throw Error('workspace changed');
        const result = { ok: true, reviewed: 1, rejected: [], backendGroups: [['old']], reviewId };
        if (scenario === 'observed-then-error') { observe(result); throw Error('workspace changed'); }
        return result;
      }
      if (method === 'files.cleanup.cancelReview') {
        if (scenario === 'revoke-failed') throw Error('unverified');
        return { ok: true, token: params.token, reviewId: params.reviewId, state: 'invalidated' };
      }
      throw Error('unexpected method');
    } };
    const module = { exports: {} };
    vm.runInNewContext(compiled, { module, exports: module.exports, AbortController, require(name) {
      if (name === 'vscode') return { workspace };
      if (name === '../features/PlanCleanup') return { PlanCleanup: class { constructor(ports) { this.ports = ports; } }, cleanupDigest: () => 'digest', cleanupError: (code, message) => { throw Error(message || code); } };
      if (name === '../features/ProjectStatePaths') return { projectStateDir: () => '/state' };
      if (name.startsWith('.')) return {};
      return require(name);
    } });
    const instance = new module.exports.PlanCleanupHost(host, root);
    const invoke = () => instance.service.ports.branchHumanReview([{ token: 'old', digest: 'digest' }], undefined, () => {});
    if (scenario === 'stable') assert.equal((await invoke()).length, 0);
    else await assert.rejects(invoke(), scenario === 'lost' ? /回执未知.*撤销未确认/ : scenario === 'revoke-failed' ? /撤销未确认.*unverified/ : /WORKSPACE_CHANGED|workspace changed/);
    const cancellations = calls.filter(call => call.method === 'files.cleanup.cancelReview');
    if (scenario === 'stable' || scenario === 'lost') assert.equal(cancellations.length, 0);
    else assert.deepEqual({ ...cancellations[0].params }, { token: 'old', digest: 'digest', consumerRoot: root, reviewId });
    assert.equal(calls.some(call => call.method === 'files.cleanup.execute'), false);
  }
});
