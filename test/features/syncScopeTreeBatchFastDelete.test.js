// Drives the production runSyncScopeTreeBatch body itself (extracted from src/extension/legacy.ts,
// same loader pattern as syncScopeDeletionRefresh.test.js) with real expandSyncScopeBatchSelection,
// previewConfirmedScopeDeletion and completeConfirmedScopeDeletion. Only UI dialogs, the extension
// host plumbing and trivial metadata classifiers are injected; no parallel re-implementation of the
// orchestration exists in this file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const { expandSyncScopeBatchSelection } = require('../../src/features/SyncScopeBatch.ts');
const { previewConfirmedScopeDeletion, completeConfirmedScopeDeletion, observeMissingScopeRows, needsNativeCleanupReview,
  reviewedBackendQueue, reviewBranchCleanupBatches } = require('../../src/features/SyncScopeDelete.ts');

const source = fs.readFileSync(path.resolve(__dirname, '../../src/extension/legacy.ts'), 'utf8');
function method(name, globals) {
  const member = require('../_helpers/legacyMethod')(source, name + '(');
  return vm.runInNewContext(ts.transpileModule('(class Host{' + member + '}).prototype.' + name,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, globals);
}

const clone = value => JSON.parse(JSON.stringify(value));
const FAST = { confirmedPathDeletion: 1, entryIdentityBind: 1, batchedFastDelete: 1, directoryTreeDirectDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 };
const err = (code, message) => Object.assign(new Error(message || code), { apiData: { code } });
const isoName = relativePath => '__iso_' + relativePath.replace(/[^\w]/g, '_');
const SENTENCE = '我确认所列路径正确、文件未被占用，并同意永久删除';

function makeEngine({ present = new Set(), dirs = new Set(), residue = new Set(), failExecuteOnce = false } = {}) {
  const calls = [], rows = new Map(), peak = { preview: 0 }; let inflight = 0, counter = 0;
  const localPresent = new Set(present);
  const rpc = async (method, params) => {
    calls.push({ method, params: clone(params) });
    if (method === 'files.cleanup.preview') {
      peak.preview = Math.max(peak.preview, ++inflight);
      try {
        if (params.authorizationMode !== 'confirmed_paths' || params.action !== 'delete') throw err('INVALID_ACTION');
        if (!Array.isArray(params.targets) || !params.targets.length || params.targets.length > 5000) throw err('INVALID_REQUEST');
        const root = String(params.node.root).replace(/\/$/, '');
        const current = params.node.kind === 'local' ? localPresent : present;
        const targets = params.targets.map((target, index) => {
          const absolutePath = params.node.kind === 'local' ? path.resolve(root, ...target.relativePath.split('/')) : root + '/' + target.relativePath;
          if (!current.has(target.relativePath)) return { ...target, absolutePath, missing: true };
          const row = { ...target, absolutePath, device: 42, inode: 100 + index, fingerprint: 'fp-' + target.relativePath };
          return row;
        });
        const row = { token: 'tok' + (++counter), digest: 'd' + counter, safety: clone(FAST), rootIdentity: { path: params.node.root }, targets, confirmations: 0, node: params.node,
          ...(params.node.kind === 'remote' ? { recoverySshBinding: { alias: params.node.host, requestedUser: String(params.node.user || ''), requestedPort: Number(params.node.port || 22) } } : {}) };
        rows.set(row.token, row); return clone(row);
      } finally { inflight--; }
    }
    if (method === 'files.cleanup.observeBatch') {
      const current = params.node.kind === 'local' ? localPresent : present;
      return { ok: true, observationId: params.observationId, rootIdentity: params.rootIdentity,
        capabilities: { batchCleanupObservation: 1 }, observations: params.targets.map(target => ({ ...target,
          status: current.has(target.relativePath) ? 'present' : 'gone', executors: [], executorsChecked: true,
          ...(params.node.kind === 'local' ? { executorScope: 'local_managed_cleanup_and_pending' } : {}) })) };
    }
    const row = rows.get(params.token); if (!row) throw err('UNKNOWN_TOKEN');
    const current = row.node.kind === 'local' ? localPresent : present;
    if (method === 'files.cleanup.status') {
      if (params.finalizeCompleted) {
        if (!row.executed || row.targets.some(target => !target.missing && (current.has(target.relativePath) || residue.has(target.relativePath)))) throw err('CLEANUP_NOT_VERIFIED');
        return { token: row.token, digest: row.digest, rootIdentity: row.rootIdentity, finalized: true, batchExecuting: false,
          operationId: row.token, batchReceipt: { operationId: row.token, action: 'delete-fast', phase: 'completed', exitCode: 0 } };
      }
      const observations = row.targets.map(target => current.has(target.relativePath) ? { state: 'pending' }
        : residue.has(target.relativePath) ? { state: 'unknown', isolationStatus: 'present' } : { state: 'completed', status: 'gone' });
      return clone({ token: row.token, digest: row.digest, rootIdentity: row.rootIdentity, targets: row.targets, confirmations: row.confirmations, observations, states: observations.map(row2 => row2.state), batchExecuting: false,
        ...(row.executed ? { operationId: row.token, batchReceipt: { operationId: row.token, action: 'delete-fast', phase: 'completed', exitCode: 0 } } : {}) });
    }
    if (method === 'files.cleanup.confirm') {
      if (params.confirm !== true || params.digest !== row.digest || params.phase !== row.confirmations + 1
        || JSON.stringify(params.exactTargets) !== JSON.stringify(row.targets.filter(target => !target.missing).map(target => target.absolutePath))) throw err('CONFIRM_REQUIRED');
      row.confirmations = params.phase; return { ok: true };
    }
    if (method === 'files.cleanup.execute') {
      if (row.confirmations < 2 || params.digest !== row.digest || !Number.isInteger(params.index) || !row.targets[params.index] || row.targets[params.index].missing) throw err('NOT_AN_EXECUTABLE_TARGET');
      row.targets.forEach(target => { if (!target.missing) current.delete(target.relativePath); });
      row.executed = true;
      if (failExecuteOnce) throw new Error('response lost');
      return { ok: true };
    }
    if (['files.cleanup.check', 'files.cleanup.verify', 'files.cleanup.inspect', 'files.cleanup.settle'].includes(method))
      throw new Error('legacy per-file RPC must not touch the fast chain: ' + method);
    throw new Error('unexpected method ' + method);
  };
  const countOf = suffix => calls.filter(call => call.method.endsWith(suffix)).length;
  return { rpc, calls, present, countOf, peak, nodeOf: token => rows.get(token)?.node.kind,
    rowsOf: token => rows.get(token).targets,
    backendOf: token => { const node = rows.get(token).node; return node.kind === 'local' ? 'local' : `${node.host}:${node.port}:${node.user}`; } };
}

function fixture({ entries, targets = [{ id: 'w1' }], engine, picked, confirmed = true, afterConfirmation = () => {} }) {
  const confirmations = [], holdsWrites = [], localRemovals = [], reports = [];
  const host = {
    syncScopeMutationInFlight: false, planSyncInFlight: false, codeSyncInFlight: false,
    context: { globalState: { update: async () => {} } }, scopeCleanupRecordPrefix: () => 'cleanup:',
    reportScopeCleanupFailure: () => undefined,
    revokeScopeReviewOnError: async (_identity, error) => { throw error; },
    client: {}, captureProjectContext: () => ({ root: 'C:/project' }), projectContextIsCurrent: () => true,
    createSyncScopeBatchIndex(root, scopeTargets, localOnly, report) {
      return { list: async parent => entries.filter(entry => entry.path.startsWith(parent === '.' ? '' : parent + '/')
          && (parent === '.' ? !entry.path.includes('/') : !entry.path.slice(parent.length + 1).includes('/'))), dispose() {} };
    },
    sftpServerOptions: () => ({ host: 'h', user: 'u', port: 22, remotePath: '/project' }),
    localMachineStateGuard: () => ({ unknown: false, prefixes: [] }),
    targetRootGuard: () => ({ unknown: false, prefixes: [] }),
    simpleSftpApiCall: async (method, params) => engine.rpc(method, params),
    updateSyncScopeHolds: async (root, mutate) => { const holds = {}; mutate(holds); holdsWrites.push(holds); },
    removeSyncScopeCopies: async (root, scopeTargets, relative, endpoints, directory) => { localRemovals.push({ relative, endpoints, directory }); },
  };
  const vscode = {
    window: { showWarningMessage: async () => {}, showQuickPick: async options => picked === undefined ? null : (typeof picked === 'function' ? picked(options) : options.find(row => row.label === picked)) },
    workspace: { getConfiguration: () => ({ get: () => [] }) }, Uri: { file: () => ({ fsPath: 'fixture' }) },
  };
  const globals = { vscode, path, fs: { lstat: async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); } }, console, Date, JSON, Object, Array, Number, String, Boolean, Set, Map,
    expandSyncScopeBatchSelection, previewConfirmedScopeDeletion, completeConfirmedScopeDeletion, observeMissingScopeRows, needsNativeCleanupReview,
    reviewedBackendQueue, reviewBranchCleanupBatches,
    guardCleanupSftpCall: async (owner, _root, name, params, check) => {
      check?.();
      if (name !== 'files.branchCleanup.review') return owner.simpleSftpApiCall(name, params);
      confirmations.push({ title: '原生路径审核', note: SENTENCE, finalLabel: SENTENCE, previewCount: engine.countOf('.preview'),
        paths: params.requests.flatMap(request => engine.rowsOf(request.token).filter(row => !row.missing).map(row => ({ path: row.absolutePath }))) });
      afterConfirmation(owner);
      if (!confirmed) return { cancelled: true };
      const rejected = [];
      for (const phase of [1, 2]) for (const request of params.requests) {
        if (rejected.some(row => row.token === request.token)) continue;
        try { await engine.rpc('files.cleanup.confirm', { ...request, phase, confirm: true,
          exactTargets: engine.rowsOf(request.token).filter(row => !row.missing).map(row => row.absolutePath) }); }
        catch (error) { rejected.push({ token: request.token, reason: String(error.message || error) }); }
      }
      const groups = new Map();
      for (const request of params.requests.filter(row => !rejected.some(item => item.token === row.token))) {
        const key = engine.backendOf(request.token), group = groups.get(key) || [];
        group.push(request.token); groups.set(key, group);
      }
      return { ok: true, reviewed: params.requests.length - rejected.length, rejected, references: params.references, backendGroups: [...groups.values()], reviewId: 'a'.repeat(32) };
    },
    isLocalCodeOwnedPath: () => false, errorMessage: error => String(error?.message || error), UiCommandCancelled: class extends Error {},
    safeSyncPath: () => {}, scopeInventoryPathAllowed: () => true, isUnderMachineStatePrefixes: () => false, workspaceRoot: () => 'C:/project',
    ConfigurationSettings_1: { explicitConfigurationValue: (_config, _key, fallback) => fallback },
    confirmSyncScopePaths: async (title, note, paths, finalLabel) => { confirmations.push({ title, note, paths, finalLabel, previewCount: engine.countOf('.preview') }); afterConfirmation(host); return confirmed; } };
  host.completeTrackedScopeCleanup = method('completeTrackedScopeCleanup', globals);
  const run = method('runSyncScopeTreeBatch', globals);
  const single = method('removeSyncScopePath', { ...globals });
  const allWorkers = method('removeSyncScopePathFromAllWorkers', { ...globals });
  const remoteCopy = method('deleteSyncScopeRemoteCopy', { ...globals });
  const legacyCopies = method('removeSyncScopeCopies', { ...globals });
  const invoke = (action, selected, localOnly = false) => run.call(host, 'C:/project', targets, localOnly, action, selected, [], stage => reports.push(stage), []);
  const invokeSingle = relative => single.call(host, 'C:/project', targets, relative, 'local', true, stage => reports.push(stage));
  const invokeRemote = relative => single.call(host, 'C:/project', targets, relative, 'w1', true, stage => reports.push(stage));
  const invokeAllWorkers = relative => allWorkers.call(host, 'C:/project', targets, relative, true, stage => reports.push(stage));
  const invokeRemoteCopy = relative => remoteCopy.call(host, 'C:/project', 'w1', host.sftpServerOptions(), relative, true, stage => reports.push(stage));
  const invokeLegacyLocal = relative => legacyCopies.call(host, 'C:/project', targets, relative, ['local'], false, () => {});
  return { host, engine, confirmations, holdsWrites, localRemovals, reports, invoke, invokeSingle, invokeRemote, invokeAllWorkers, invokeRemoteCopy, invokeLegacyLocal };
}
const plain = value => value === false ? value : JSON.parse(JSON.stringify(value));
const fileEntry = (relative, ...locations) => ({ name: relative.split('/').pop(), path: relative, directory: false, locations });
const dirEntry = (relative, ...locations) => ({ name: relative.split('/').pop(), path: relative, directory: true, locations });

test('the production tree batch freezes local and remote targets before confirmation', async () => {
  const entries = [dirEntry('work_dirs/job', 'local', 'w1'), fileEntry('work_dirs/f1.csv', 'w1'), fileEntry('work_dirs/f2.csv', 'w1'), fileEntry('scratch/g1.csv', 'local')];
  const engine = makeEngine({ present: new Set(['work_dirs/job', 'work_dirs/f1.csv', 'work_dirs/f2.csv', 'scratch/g1.csv']), dirs: new Set(['work_dirs/job']) });
  const f = fixture({ entries, engine, picked: '本机及所有已连接 Worker' });
  const result = plain(await f.invoke('delete', ['work_dirs/job', 'work_dirs/f1.csv', 'work_dirs/f2.csv', 'scratch/g1.csv'], true));
  assert.deepEqual(result.errors, []);
  assert.deepEqual([...result.completed].sort(), ['scratch/g1.csv', 'work_dirs/f1.csv', 'work_dirs/f2.csv', 'work_dirs/job']);
  assert.equal(engine.countOf('.preview'), 2);
  assert.deepEqual(engine.calls.filter(call => call.method.endsWith('.preview')).map(call => call.params.node.kind), ['local', 'remote']);
  const confirmationsByToken = new Map();
  for (const call of engine.calls.filter(call => call.method.endsWith('.confirm'))) {
    const phases = confirmationsByToken.get(call.params.token) || [];
    phases.push(call.params.phase); confirmationsByToken.set(call.params.token, phases);
  }
  assert.equal(confirmationsByToken.size, 2);
  for (const phases of confirmationsByToken.values()) assert.deepEqual(phases, [1, 2]);
  assert.equal(engine.countOf('.execute'), 2);
  assert.deepEqual(f.localRemovals, []);
  assert.equal(f.holdsWrites.length, 1, 'holds saved once for the whole batch');
  // The confirmation page received both frozen direct targets and the exact sentence.
  assert.equal(f.confirmations.length, 1);
  const shown = f.confirmations[0];
  assert.equal(shown.previewCount, 2);
  assert.equal(shown.finalLabel, SENTENCE);
  assert.ok(shown.note.includes(SENTENCE));
  assert.ok(shown.paths.some(row => row.path === '/project/work_dirs/job' && row.isolation === undefined));
  assert.ok(shown.paths.some(row => row.path === path.resolve('C:/project', 'work_dirs', 'job') && row.isolation === undefined), 'the local copy shows its own path without isolation');
  assert.equal(engine.peak.preview, 1, 'read-only previews stay serial');
});

test('a remote selection over the public cap travels two bounded frozen batches with two executes', async () => {
  const total = 5200;
  const entries = Array.from({ length: total }, (_, index) => fileEntry('work_dirs/f' + index, 'w1'));
  const present = new Set(entries.map(entry => entry.path));
  const engine = makeEngine({ present });
  const f = fixture({ entries, engine, picked: 'w1' });
  const result = plain(await f.invoke('delete', entries.map(entry => entry.path)));
  assert.deepEqual(result.errors, []);
  assert.equal(result.completed.length, total);
  assert.equal(engine.countOf('.preview'), 2);
  assert.deepEqual(engine.calls.filter(call => call.method.endsWith('.preview')).map(call => call.params.targets.length), [5000, 200]);
  assert.equal(engine.countOf('.confirm'), 4, 'two confirmations per frozen batch');
  assert.equal(engine.countOf('.execute'), 2, 'one execute per frozen batch, never per file');
});

test('cancelling the second confirmation executes nothing at all', async () => {
  const entries = [fileEntry('work_dirs/f1.csv', 'w1')];
  const engine = makeEngine({ present: new Set(['work_dirs/f1.csv']) });
  const f = fixture({ entries, engine, picked: 'w1', confirmed: false });
  const result = await f.invoke('delete', ['work_dirs/f1.csv']);
  assert.equal(result, false);
  assert.equal(engine.countOf('.confirm'), 0);
  assert.equal(engine.countOf('.execute'), 0);
  assert.equal(f.localRemovals.length, 0);
  assert.equal(f.holdsWrites.length, 0, 'cancelling never writes the pause holds');
});

test('local cancellation or a changed machine-state guard never sends deletion', async () => {
  for (const changed of [false, true]) {
    const entries = [dirEntry('work_dirs/job', 'local')];
    const engine = makeEngine({ present: new Set(['work_dirs/job']) });
    const f = fixture({ entries, engine, picked: '本机', confirmed: changed,
      afterConfirmation: host => { if (changed) host.localMachineStateGuard = () => ({ unknown: true, prefixes: [] }); } });
    const result = plain(await f.invoke('delete', ['work_dirs/job'], true));
    assert.equal(engine.countOf('.preview'), 1);
    assert.equal(engine.countOf('.confirm'), changed ? 2 : 0);
    assert.equal(engine.countOf('.execute'), 0);
    if (changed) assert.match(result.errors[0], /机器状态/);
    else assert.equal(result, false);
  }
});

test('remote batch rechecks machine-state protection after confirmation', async () => {
  const engine = makeEngine({ present: new Set(['work_dirs/job']) });
  const f = fixture({ entries: [dirEntry('work_dirs/job', 'w1')], engine, picked: 'w1',
    afterConfirmation: host => { host.targetRootGuard = () => ({ unknown: true, prefixes: [] }); } });
  const result = plain(await f.invoke('delete', ['work_dirs/job']));
  assert.match(result.errors[0], /机器状态/);
  assert.equal(engine.countOf('.execute'), 0);
});

test('an unverified target leaves an independent endpoint free to complete', async () => {
  const entries = [fileEntry('work_dirs/a.csv', 'local', 'w1')];
  const engine = makeEngine({ present: new Set(['work_dirs/a.csv']) });
  const originalRpc = engine.rpc;
  let f;
  engine.rpc = async (name, params) => {
    if (name === 'files.cleanup.confirm' && engine.nodeOf(params.token) === 'local') {
      assert.equal(f.host.syncScopeMutationInFlight, false);
      throw new Error('confirmation unavailable');
    }
    return originalRpc(name, params);
  };
  f = fixture({ entries, engine, picked: '本机及所有已连接 Worker' });
  const result = plain(await f.invoke('delete', ['work_dirs/a.csv'], true));
  assert.deepEqual(result.completed, []);
  assert.match(result.errors[0], /confirmation unavailable/);
  assert.doesNotMatch(result.errors[0], /w1：本批前一目标未核实/);
  const remoteConfirms = engine.calls.filter(call => call.method === 'files.cleanup.confirm' && engine.nodeOf(call.params.token) === 'remote');
  assert.deepEqual(remoteConfirms.map(call => call.params.phase), [1, 2]);
  const executions = engine.calls.filter(call => call.method === 'files.cleanup.execute');
  assert.equal(executions.filter(call => engine.nodeOf(call.params.token) === 'local').length, 0);
  assert.equal(executions.filter(call => engine.nodeOf(call.params.token) === 'remote').length, 1);
  const remoteToken = executions.find(call => engine.nodeOf(call.params.token) === 'remote').params.token;
  assert.ok(engine.calls.some(call => call.method === 'files.cleanup.status' && call.params.token === remoteToken && call.params.finalizeCompleted === true));
  assert.equal(engine.present.has('work_dirs/a.csv'), false);
});

test('single local directory is frozen before two confirmations and deleted once', async () => {
  for (const confirmed of [false, true]) {
    const engine = makeEngine({ present: new Set(['work_dirs/job']) });
    const f = fixture({ entries: [], engine, confirmed });
    assert.equal(await f.invokeSingle('work_dirs/job'), confirmed);
    assert.equal(f.confirmations[0].previewCount, 1);
    assert.equal(engine.countOf('.confirm'), confirmed ? 2 : 0);
    assert.equal(engine.countOf('.execute'), confirmed ? 1 : 0);
    assert.equal(f.localRemovals.length, 0);
  }
});

test('single remote directory is frozen before confirmation and protection is rechecked', async () => {
  for (const changed of [false, true]) {
    const engine = makeEngine({ present: new Set(['work_dirs/job']) });
    const f = fixture({ entries: [], engine, afterConfirmation: host => { if (changed) host.targetRootGuard = () => ({ unknown: true, prefixes: [] }); } });
    if (changed) await assert.rejects(f.invokeRemote('work_dirs/job'), /机器状态/);
    else assert.equal(await f.invokeRemote('work_dirs/job'), true);
    assert.equal(f.confirmations[0].previewCount, 1);
    assert.equal(engine.countOf('.execute'), changed ? 0 : 1);
  }
});

test('all Worker copies are frozen before confirmation and cancellation never executes', async () => {
  for (const confirmed of [false, true]) {
    const engine = makeEngine({ present: new Set(['work_dirs/job']) });
    const f = fixture({ entries: [], engine, confirmed });
    assert.equal(await f.invokeAllWorkers('work_dirs/job'), confirmed);
    assert.equal(f.confirmations[0].previewCount, 1);
    assert.equal(engine.countOf('.execute'), confirmed ? 1 : 0);
  }
});

test('overwrite cleanup freezes its remote target before the explicit confirmations', async () => {
  for (const confirmed of [false, true]) {
    const engine = makeEngine({ present: new Set(['work_dirs/job']) });
    const f = fixture({ entries: [], engine, confirmed });
    if (confirmed) await f.invokeRemoteCopy('work_dirs/job');
    else await assert.rejects(f.invokeRemoteCopy('work_dirs/job'), /取消/);
    assert.equal(f.confirmations[0].previewCount, 1);
    assert.equal(engine.countOf('.execute'), confirmed ? 1 : 0);
  }
});

test('legacy local copy deletion cannot bypass the frozen preview', async () => {
  const engine = makeEngine({ present: new Set(['work_dirs/job']) });
  const f = fixture({ entries: [], engine });
  await assert.rejects(f.invokeLegacyLocal('work_dirs/job'), /冻结的清理预览/);
  assert.equal(engine.calls.length, 0);
});

test('a lost execute response settles through the batched query with exactly one execute', async () => {
  const entries = [fileEntry('work_dirs/a.csv', 'w1'), fileEntry('work_dirs/b.csv', 'w1')];
  const engine = makeEngine({ present: new Set(['work_dirs/a.csv', 'work_dirs/b.csv']), failExecuteOnce: true });
  const f = fixture({ entries, engine, picked: 'w1' });
  const result = plain(await f.invoke('delete', ['work_dirs/a.csv', 'work_dirs/b.csv']));
  assert.deepEqual(result.errors, []);
  assert.deepEqual([...result.completed].sort(), ['work_dirs/a.csv', 'work_dirs/b.csv']);
  assert.equal(engine.countOf('.execute'), 1, 'the lost response never replays execute');
});

test('isolation residue reports the path honestly and never re-executes', async () => {
  const entries = [dirEntry('work_dirs/job', 'w1'), fileEntry('work_dirs/f1.csv', 'w1')];
  const engine = makeEngine({ present: new Set(['work_dirs/job', 'work_dirs/f1.csv']), dirs: new Set(['work_dirs/job']), residue: new Set(['work_dirs/job']) });
  const f = fixture({ entries, engine, picked: 'w1' });
  const result = plain(await f.invoke('delete', ['work_dirs/job', 'work_dirs/f1.csv']));
  assert.deepEqual(result.completed, ['work_dirs/f1.csv']);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[1], /部分请求仍待核实/);
  assert.match(result.errors[0], /^work_dirs\/job：/);
  assert.match(result.errors[0], /隔离名残留|未核实/);
  assert.match(result.errors[0], /不会自动重发|该路径自动同步仍暂停/);
  assert.equal(engine.countOf('.execute'), 1);
});
