const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../../src/features/PlanCleanup.ts'), 'utf8');
const tree = ts.createSourceFile('PlanCleanup.ts', source, ts.ScriptTarget.Latest, true);
let method;
function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'confirm') method = node.getText(tree); ts.forEachChild(node, visit); }
visit(tree); assert.ok(method);
const code = ts.transpileModule(`class Host { ${method} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

for (const scenario of ['before-save', 'after-save', 'save-unknown']) test(`Plan review cancels original identity: ${scenario}`, async () => {
  let current = true, rechecks = 0, localCancels = 0; const revoked = [], reviewId = 'a'.repeat(32);
  const node = { id: 'local' }, preview = { token: 'preview', digest: 'digest', action: 'delete', expiresAt: Date.now() + 10000,
    confirmations: 0, scope: { authorizationMode: 'confirmed_paths' }, blockers: [], rows: [{ id: 'row', node,
      absolutePath: '/project/file', disposition: 'delete', backendToken: 'old', backendDigest: 'backend-digest' }] };
  const Host = vm.runInNewContext(code, { Date, Map, Set, Object, Error, JSON,
    clone: value => structuredClone(value), cleanupDigest: value => JSON.stringify(value),
    cleanupError: code => { throw Error(code); }, fs: { readFile: async () => { throw Object.assign(Error('missing'), { code: 'ENOENT' }); } } });
  const host = new Host(); host.previews = new Map([['preview', preview]]); host.file = () => '/unused';
  host.assertAllowed = () => {}; host.needsNativeReview = () => true;
  host.revalidate = async () => { if (++rechecks === 2 && scenario === 'before-save') current = false; };
  host.save = async () => { if (scenario === 'after-save') current = false; if (scenario === 'save-unknown') throw Error('save failed'); };
  host.cancel = async () => { localCancels++; if (scenario === 'save-unknown') throw Object.assign(Error('missing'), { code: 'ENOENT' }); return {}; };
  host.ports = { sftp: async () => ({ token: 'old', digest: 'backend-digest', targets: [] }),
    branchHumanReview: async (_requests, _guard, groups) => { groups([['old']], reviewId); return []; },
    cancelNativeReview: async request => { revoked.push(request); return { ok: true, token: request.token, reviewId: request.reviewId, state: 'invalidated' }; } };
  await assert.rejects(host.confirm({ token: 'preview', digest: 'digest', phase: 1, confirm: true, exactTargets: ['local:/project/file'] },
    () => { if (!current) throw Error('context changed'); }), scenario === 'save-unknown' ? /save failed/ : /context changed/);
  if (scenario === 'after-save') { assert.equal(localCancels, 1); assert.equal(revoked.length, 0); }
  else { assert.equal(localCancels, scenario === 'save-unknown' ? 1 : 0);
    assert.deepEqual({ ...revoked[0] }, { token: 'old', digest: 'backend-digest', reviewId }); }
});
