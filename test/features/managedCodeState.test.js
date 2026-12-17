const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const ts = require('typescript');
const method = require('../_helpers/legacyMethod');
const { readSource } = require('../_helpers/sourceReader');
require('../_helpers/registerTsRequire');
const SyncResolution = require('../../src/features/SyncResolution.ts');
const { safeSyncPath } = SyncResolution;
const PlanCodeScopeHost = require('../../dist/extension/PlanCodeScopeHost.js');

const source = readSource('src/extension.ts');
const code = ts.transpileModule('class Host{' + method(source, 'inspectManagedCodeState(') + method(source, 'withManagedCodeReadLease(') + method(source, 'inspectManagedCodeStateGuarded(') + '}; this.Host=Host;',
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const context = { safeSyncPath, SyncResolution, PlanCodeScopeHost, workspaceRoot: () => '/local/project', protectedCodeSyncTopLevelDirs: new Set(['data', 'work_dirs']), protectedDataAssetDirs: new Set(['cache']),
  isLocalCodeOwnedPath: file => !file.startsWith('data/') };
vm.runInNewContext(code, context);
const manifest = { 'src/current.py': { sha256: 'aa', size: 1 } };
function fixture(previous, overrides = {}) {
  const target = { id: 'worker', host: 'fake', remotePath: '/project' };
  const host = { simpleSftpCapability: async () => ({ methodOptions: { 'sync.projectInventory': { managedCodeManifest: 1, codeResidualInventory: 1, scopedCodeReadLease: 1 } } }),
    hostOperationLease: { acquire: async () => ({ assertHeld: async () => {}, release: async () => {} }) },
    withManagedCodeReadLease: context.Host.prototype.withManagedCodeReadLease,
    inspectManagedCodeStateGuarded: context.Host.prototype.inspectManagedCodeStateGuarded,
    sftpServerOptions: value => value,
    simpleSftpApiCall: async (_method, params) => params.managedCodeManifest
      ? ({ ok: true, remotePath: '/project', managedCodeManifest: previous })
      : ({ ok: true, files: {}, unverifiedFiles: {} }), ...overrides };
  return (scope, holds = {}, executionOnly = true, reportProgress) => context.Host.prototype.inspectManagedCodeState.call(host, target, manifest, [], scope, holds, () => {}, executionOnly, undefined, reportProgress);
}

test("managed manifest progress identifies only the exact child and always clears its observation", async () => {
  for (const mode of ['success', 'failed', 'no-instance']) {
    const events = [];
    const key = { operationId: 'sftp-fixture-1', operationInstanceId: mode === 'no-instance' ? '' : 'fixture-instance', requestKey: 'internal' };
    const inspect = fixture(manifest, { simpleSftpApiCall: async (_method, params, _timeout, progress, _observation, _assertCurrent, _branch, beforeSend) => {
      if (!params.managedCodeManifest) return { ok: true, files: {}, unverifiedFiles: {} };
      progress({ stalled: true }); // No identity prior to beforeSend.
      await beforeSend(key);
      progress({ stalled: false });
      progress({ stalled: true });
      if (mode === 'failed') throw Error('fixture read failed');
      return { ok: true, remotePath: '/project', managedCodeManifest: manifest };
    } });
    const work = inspect(['src'], {}, true, event => events.push({ ...event }));
    if (mode === 'failed') await assert.rejects(work, /fixture read failed/);
    else assert.equal((await work).changed, false);
    const identity = { workerId: 'worker', operationId: key.operationId, operationInstanceId: key.operationInstanceId };
    assert.deepEqual(events, mode === 'no-instance' ? [] : [
      { stage: 'reading_managed_manifest', ...identity },
      { stage: 'reading_managed_manifest', ...identity, stalled: true },
      { stage: 'managed_manifest_finished', ...identity },
    ]);
  }
});
test('managed code state identifies selected residuals and preserves excluded, generated, and held paths', async () => {
  const previous = { ...manifest, 'src/old.py': {}, 'src/held.py': {}, 'else/old.py': {}, 'work_dirs/job/result.py': {} };
  const result = await fixture(previous)(['src'], { 'src/held.py': { status: 'pending', directory: false } });
  assert.deepEqual(Array.from(result.stale), ['src/old.py']);
  assert.deepEqual(Array.from(result.preserved).sort(), ['else/old.py', 'src/held.py', 'work_dirs/job/result.py']);
  assert.equal(result.changed, true);
  const resolved = await fixture(previous)(['src'], { 'src/held.py': { status: 'resolved', directory: false } });
  assert.deepEqual(Array.from(resolved.stale), ['src/held.py', 'src/old.py']);
});
test('missing or changed baselines require state update and unavailable capability cannot pass', async () => {
  assert.equal((await fixture(null)(['src'])).changed, true);
  assert.equal((await fixture(manifest)(['src'])).changed, false);
  assert.equal((await fixture({ 'src/current.py': { sha256: 'bb', size: 1 } })(['src'])).changed, true);
  await assert.rejects(fixture(manifest, { simpleSftpCapability: async () => ({ methodOptions: {} }) })(['src']), /不支持/);
  await assert.rejects(fixture(manifest, { simpleSftpApiCall: async () => ({ ok: true, remotePath: '/other', managedCodeManifest: manifest }) })(['src']), /未核实/);
});
test('remote files missed by transient manifests need review and unknown metadata fails closed', async () => {
  let scanned;
  const result = async (_method, params) => params.managedCodeManifest
    ? { ok: true, remotePath: '/project', managedCodeManifest: manifest }
    : (scanned = Array.from(params.scopePaths), { ok: true, files: { 'src/old.py': {} }, unverifiedFiles: {} });
  assert.deepEqual(Array.from((await fixture(manifest, { simpleSftpApiCall: result })(['src', 'work_dirs'])).stale), ['src/old.py']);
  assert.deepEqual(scanned, ['src', 'work_dirs'], 'exact scopes are queried even when a same-named directory would be excluded');
  const unknown = async (_method, params) => params.managedCodeManifest
    ? { ok: true, remotePath: '/project', managedCodeManifest: manifest }
    : { ok: true, files: {}, unverifiedFiles: { 'src/old.py': 'PermissionError' } };
  await assert.rejects(fixture(manifest, { simpleSftpApiCall: unknown })(['src']), /未完整核实/);
});
test('manual code scope includes selected output directories in inventory and lease', async () => {
  let request, resources;
  const api = async (_method, params) => params.managedCodeManifest
    ? { ok: true, remotePath: '/project', managedCodeManifest: manifest }
    : (request = params, { ok: true, files: { 'work_dirs/job/old.py': {} }, unverifiedFiles: {} });
  const lock = { acquire: async input => { resources = input.resources; return { assertHeld: async () => {}, release: async () => {} }; } };
  const state = await fixture(manifest, { simpleSftpApiCall: api, hostOperationLease: lock })(['work_dirs/job'], {}, false);
  assert.deepEqual(Array.from(state.stale), ['work_dirs/job/old.py']);
  assert.deepEqual(Array.from(request.scopePaths), ['work_dirs/job']);
  assert.deepEqual(Array.from(request.codeFilter.generated), []);
  assert.deepEqual(Array.from(resources[0].codeScope.generated), []);
});
test('held code directories are omitted from residual scopes and sent to the inventory filter', async () => {
  let request;
  const api = async (_method, params) => params.managedCodeManifest
    ? { ok: true, remotePath: '/project', managedCodeManifest: manifest }
    : (request = params, { ok: true, files: {}, unverifiedFiles: {} });
  await fixture(manifest, { simpleSftpApiCall: api })(['src', 'other'], { 'src/private': { status: 'pending', directory: true } });
  assert.deepEqual(Array.from(request.scopePaths), ['other', 'src']);
  assert.deepEqual(JSON.parse(JSON.stringify(request.codeFilter.held)), [{ path: 'src/private', directory: true }]);
  await fixture(manifest, { simpleSftpApiCall: api })(['src/private', 'other'], { 'src/private': { status: 'pending', directory: true } });
  assert.deepEqual(Array.from(request.scopePaths), ['other']);
});
test('managed code inventory combines all scoped batches before readiness', async () => {
  const original = context.PlanCodeScopeHost;
  context.PlanCodeScopeHost = { ...original, codeInventoryBatches: value => Object.keys(value).map(key => [key]) };
  try {
    const calls = [], api = async (_method, params) => params.managedCodeManifest
      ? { ok: true, remotePath: '/project', managedCodeManifest: manifest }
      : (calls.push(Array.from(params.scopePaths)), { ok: true, files: { [params.scopePaths[0] + '/old.py']: {} }, unverifiedFiles: {} });
    const result = await fixture(manifest, { simpleSftpApiCall: api })(['src', 'other']);
    assert.deepEqual(calls, [['src'], ['other']]);
    assert.deepEqual(Array.from(result.stale), ['other/old.py', 'src/old.py']);
  } finally { context.PlanCodeScopeHost = original; }
});
test('managed code manifest reads bypass the project file observation cache', () => {
  const text = fs.readFileSync(path.join(__dirname, '../../src/features/ProjectFileIndex.ts'), 'utf8');
  const start = text.indexOf('export function sftpFileIndexQuery('), end = text.indexOf('\n/** Exact paths only.', start);
  const js = ts.transpileModule(text.slice(start, end).replace('export function', 'function') + '\nthis.query=sftpFileIndexQuery;',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const sandbox = { READS: new Set(['sync.projectInventory']) }; vm.runInNewContext(js, sandbox);
  assert.equal(sandbox.query('sync.projectInventory', { managedCodeManifest: true }), undefined);
  assert.equal(sandbox.query('sync.projectInventory', { inventoryPurpose: 'code-residual' }), undefined);
  assert.equal(sandbox.query('sync.projectInventory', { inventoryPurpose: 'code-readiness' }), undefined);
  assert.ok(sandbox.query('sync.projectInventory', { scopePaths: ['src'] }));
});
test('pending cleanup recovery only queries the original request and retains unknown outcomes', async () => {
  const body = method(source, 'managedCodeCleanupPrefix(') + method(source, 'managedCodeCleanupAffectsScope(') + method(source, 'recoverManagedCodeCleanups(');
  const js = ts.transpileModule('class Recovery{' + body + '};this.Recovery=Recovery;',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const sandbox = { cleanupDigest: () => 'target', isDeepStrictEqual, path, process, safeSyncPath, SyncResolution, PlanCodeScopeHost,
    endedCleanup: result => result.batchReceipt?.exitCode === 0,
    observeMissingScopeRows: async (_call, batch) => batch.rows.map(() => ({ state: 'completed' })),
    guardCleanupSftpCall: () => { throw Error('unexpected transport'); },
    isLocalCodeOwnedPath: file => !file.startsWith('data/') }; vm.runInNewContext(js, sandbox);
  const saved = { token: 'token', digest: 'digest', rootIdentity: { path: '/project' }, paths: ['old.py'], state: 'unknown',
    sshBinding: { alias: 'fake', requestedUser: 'user', requestedPort: 22 }, kind: 'remote', requestedRoot: '/project',
    rows: [{ relativePath: 'old.py', type: 'file' }] };
  const rows = new Map([['managed-code-cleanup:target:token', { ...saved }]]);
  const store = { keys: () => [...rows.keys()], get: key => rows.get(key), update: async (key, value) => rows.set(key, value) };
  const host = new sandbox.Recovery(); host.context = { globalState: store }; host.sftpServerOptions = () => ({ host: 'fake' });
  assert.equal(host.managedCodeCleanupAffectsScope({ paths: ['excluded/old.py'] }, [], ['src'], {}), false);
  assert.equal(host.managedCodeCleanupAffectsScope({ paths: ['src/old.py'] }, [], ['src'], {}), true);
  assert.equal(host.managedCodeCleanupAffectsScope({ paths: ['src/old.py'] }, [], ['src'], { 'src/old.py': { status: 'pending', directory: false } }), false);
  assert.equal(host.managedCodeCleanupAffectsScope({ paths: ['../invalid'] }, [], ['src'], {}), true);
  const calls = []; let completed = false;
  host.simpleSftpApiCall = async (_method, params) => { calls.push(params); return completed
    ? { token: 'token', digest: 'digest', rootIdentity: { path: '/project' }, batchExecuting: false, finalized: true,
        operationId: 'op', batchReceipt: { operationId: 'op', action: 'delete-fast', phase: 'completed', exitCode: 0 } }
    : { token: 'token', digest: 'digest', rootIdentity: { path: '/project' }, batchExecuting: true, states: ['executing'] }; };
  await assert.rejects(host.recoverManagedCodeCleanups('C:/project', {}, () => {}), /仍有目标未处理或状态未知/);
  assert.equal(rows.values().next().value.state, 'unknown'); completed = true;
  await host.recoverManagedCodeCleanups('C:/project', {}, () => {});
  assert.deepEqual(JSON.parse(JSON.stringify(rows.values().next().value)), { token: 'token', digest: 'digest', state: 'completed' });
  assert.equal(calls.length, 2);
  rows.set('managed-code-cleanup:target:token', { ...saved });
  host.simpleSftpApiCall = async () => ({ token: 'token', digest: 'digest', rootIdentity: { path: '/other' }, finalized: true });
  await assert.rejects(host.recoverManagedCodeCleanups('C:/project', {}, () => {}), /身份未核实/);
  assert.equal(rows.values().next().value.state, 'unknown');
  rows.set('managed-code-cleanup:target:token', { token: 'token', digest: 'digest', state: 'notStarted', error: 'scope changed' });
  await assert.rejects(host.recoverManagedCodeCleanups('C:/project', {}, () => {}), /未发送：scope changed/);
  assert.equal(rows.values().next().value.state, 'failed');
});
