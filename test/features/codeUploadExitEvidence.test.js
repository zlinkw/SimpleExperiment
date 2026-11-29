const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const realHost = require('../_helpers/realCodeUploadHost');

test('interrupted SFTP writes retain the producer operation and instance identities', async () => {
  const dist = process.env.SIMPLE_EXPERIMENT_TEST_DIST || path.join(__dirname, '../../dist');
  const transport = require(path.join(dist, 'core/ProgressRpcTransport.js'));
  const originalPost = transport.postProgressRpc, originalFetch = global.fetch;
  transport.postProgressRpc = (url, options) => global.fetch(url, { method: 'POST', ...options });
  let sentId = '';
  global.fetch = async (url, options) => {
    if (String(url).includes('/events')) return new Response(null, { status: 204 });
    const request = JSON.parse(options.body);
    if (request.method === 'transfers.cancel') return Response.json({ result: { ok: true, operationId: sentId,
      operationInstanceId: 'instance-a', status: 'outcomeUnknown', settled: false } });
    sentId = request.params._operationId;
    throw Error('connection lost');
  };
  try {
    const { callSftpWithProgress } = require(path.join(dist, 'core/SimpleSftpProgressWait.js'));
    await assert.rejects(callSftpWithProgress('upload.workspace', {}, async () => { throw Error('discovery failed'); }),
      error => error.sftpNotStarted === true);
    await assert.rejects(callSftpWithProgress('upload.workspace', {}, async () => ({ endpoint: 'http://127.0.0.1:1',
      headers: {}, instanceId: 'instance-a', features: { transferSettlementReceipts: true } })), error => {
      assert.ok(sentId); assert.equal(error.sftpOperationId, sentId);
      assert.equal(error.sftpOperationInstanceId, 'instance-a'); return true;
    });
  } finally { transport.postProgressRpc = originalPost; global.fetch = originalFetch; }
});

test('an unknown code upload keeps its lease until its exact SFTP operation has settled', async () => {
  const target = { id: 'w', role: 'worker', label: 'Worker', host: 'worker.example', user: 'me', port: 22, remotePath: '/work/project' };
  let uploads = 0, proof, uploadedManifest;
  const host = realHost.createRealSyncHost({ targets: [target], upload: async (_host, method, params) => {
    if (method === 'transfers.list') return realHost.quiescedTransferState({ settledOperations: proof ? [proof] : [] });
    if (method !== 'upload.workspace') throw Error('unexpected fake RPC: ' + method);
    uploads++;
    if (uploads === 1) throw Object.assign(new Error('transport interrupted'),
      { sftpOperationId: 'old-operation', sftpOperationInstanceId: 'old-instance' });
    uploadedManifest = params.manifest;
    return { ok: true, status: 'completed' };
  } });
  host.recoverManagedCodeCleanups = async () => {};
  host.inspectManagedCodeState = async () => ({ stale: [], preserved: [], changed: true });
  host.hasPendingManagedCodeCleanup = () => false;
  host.withManagedCodeReadLease = async (_target, _include, _scope, _holds, _current, work) => work(async () => {});
  host.inspectManagedCodeStateGuarded = async () => ({ stale: [], preserved: [], changed: false });
  host.verifiedSftpProjectInventory = async () => ({ files: uploadedManifest || {} });
  const key = host.resolveCodeUploadTargetIdentityLocal(target).key;
  await assert.rejects(host.syncCodeTargets([target], 'run', { hashCompare: true }), /transport interrupted/);
  const pending = () => host.pendingCodeUploadUnknownWriteLocal(host.project, { targetKey: key, workerId: target.id });
  assert.equal(pending().sftpOperationId, 'old-operation');
  assert.equal(pending().retainedLease, true);
  await assert.rejects(host.syncCodeTargets([target], 'run', { hashCompare: true }), /本机传输列表静默不能解除未知记录/);
  proof = { operationId: 'old-operation', operationInstanceId: 'other-instance', status: 'settled', settledAt: '2026-01-01T00:00:00Z' };
  await assert.rejects(host.syncCodeTargets([target], 'run', { hashCompare: true }), /本机传输列表静默不能解除未知记录/);
  assert.equal(uploads, 1); assert.equal(pending().retainedLease, true);
  proof.operationInstanceId = 'old-instance';
  await host.syncCodeTargets([target], 'run', { hashCompare: true });
  assert.equal(uploads, 2); assert.equal(pending(), undefined);
});

test('an unknown target does not abandon an independent upload already in progress', async () => {
  const a = { id: 'a', role: 'worker', label: 'A', host: 'worker.example', user: 'me', port: 22, remotePath: '/work/a' };
  const b = { ...a, id: 'b', label: 'B', remotePath: '/work/b' };
  let release, started; const waiting = new Promise(resolve => release = resolve), entered = new Promise(resolve => started = resolve);
  let bManifest;
  const host = realHost.createRealSyncHost({ targets: [a, b], upload: async (_host, method, params) => {
    if (method === 'transfers.list') return realHost.quiescedTransferState();
    if (method !== 'upload.workspace') throw Error('unexpected fake RPC: ' + method);
    if (params.targetId === 'a') throw Object.assign(new Error('old write unknown'),
      { sftpOperationId: 'a-op', sftpOperationInstanceId: 'a-instance' });
    bManifest = params.manifest; started(); await waiting;
    return { ok: true, status: 'completed' };
  } });
  host.recoverManagedCodeCleanups = async () => {};
  host.inspectManagedCodeState = async () => ({ stale: [], preserved: [], changed: true });
  host.hasPendingManagedCodeCleanup = () => false;
  host.withManagedCodeReadLease = async (_target, _include, _scope, _holds, _current, work) => work(async () => {});
  host.inspectManagedCodeStateGuarded = async () => ({ stale: [], preserved: [], changed: false });
  host.verifiedSftpProjectInventory = async () => ({ files: bManifest || {} });
  await assert.rejects(host.syncCodeTargets([a], 'run', { hashCompare: true }), /old write unknown/);
  let finished = false;
  const work = host.syncCodeTargets([a, b], 'run', { hashCompare: true }).finally(() => { finished = true; });
  await Promise.race([entered, work.then(() => { throw Error('upload ended before independent target started'); }, error => { throw error; })]);
  await Promise.resolve();
  assert.equal(finished, false); release();
  await assert.rejects(work, /本机传输列表静默不能解除未知记录/);
  assert.equal(finished, true);
});

test('a discovered old upload cannot be released by a silent list after cancellation', async () => {
  const target = { id: 'w', role: 'worker', label: 'Worker', host: 'worker.example', user: 'me', port: 22, remotePath: '/work/project' };
  for (const instance of [undefined, 'other-instance', 'old-instance']) {
    let active = true;
    const host = realHost.createRealSyncHost({ targets: [target], upload: async (_host, method) => {
      if (method === 'transfers.cancel') { active = false; return { ok: true, cancelled: true, status: 'cancelling', settled: false }; }
      if (method !== 'transfers.list') throw Error('unexpected fake RPC: ' + method);
      if (active) return realHost.ledgerOnlyTransferState({ operationId: 'old-operation', operationInstanceId: 'old-instance',
        origin: { method: 'upload.workspace', kind: 'simpleexperiment-code', targetId: target.id, localPath: _host.project,
          host: target.host, port: target.port, remotePath: target.remotePath } });
      return realHost.quiescedTransferState({ settledOperations: instance ? [{ operationId: 'old-operation',
        operationInstanceId: instance, status: 'settled', settledAt: '2026-01-01T00:00:00Z' }] : [] });
    } });
    const key = host.resolveCodeUploadTargetIdentityLocal(target).key;
    const unscoped = await host.takeoverCodeUploadTargetLocal(target, key, 'round');
    assert.equal(unscoped.takeover, 'blocked');
    assert.equal(active, true, 'an absent project scope must not cancel a discovered operation');
    host.codeUploadRoundScopesLocal.set('round', { root: host.project, targetKeys: new Set([key]) });
    const result = await host.takeoverCodeUploadTargetLocal(target, key, 'round');
    if (instance === 'old-instance') assert.equal(result.takeover, 'cancelled');
    else { assert.equal(result.quiescent, false); assert.equal(result.evidence, 'operation-settlement-unknown'); }
    const pending = host.pendingCodeUploadUnknownWriteLocal(host.project, { targetKey: key, workerId: target.id });
    assert.equal(pending.sftpOperationId, 'old-operation');
    assert.equal(pending.sftpOperationInstanceId, 'old-instance');
    assert.equal(realHost.Gate.uploadBlocksWorker(host.gateStateLocal(), host.project, target.id, key), true,
      'a later list without the row must not permit dispatch before the consumer validates the receipt');
    if (!instance) {
      host.recoverManagedCodeCleanups = async () => {};
      host.inspectManagedCodeState = async () => ({ stale: [], preserved: [], changed: true });
      host.hasPendingManagedCodeCleanup = () => false;
      host.withManagedCodeReadLease = async (_target, _include, _scope, _holds, _current, work) => work(async () => {});
      host.inspectManagedCodeStateGuarded = async () => ({ stale: [], preserved: [], changed: false });
      host.verifiedSftpProjectInventory = async () => ({ files: {} });
      await assert.rejects(host.syncCodeTargets([target], 'run', { hashCompare: true }), /本机传输列表静默不能解除未知记录/);
    }
  }
});

test('a same-target sibling receipt cannot clear an earlier unknown writer', async () => {
  const target = { id: 'w', role: 'worker', label: 'Worker', host: 'worker.example', user: 'me', port: 22, remotePath: '/work/project' };
  let uploads = 0;
  const host = realHost.createRealSyncHost({ targets: [target], upload: async (_host, method) => {
    if (method === 'transfers.list') return realHost.quiescedTransferState();
    if (method === 'upload.workspace') { uploads++; return { ok: true, status: 'completed' }; }
    throw Error('unexpected fake RPC: ' + method);
  } });
  const key = host.resolveCodeUploadTargetIdentityLocal(target).key;
  realHost.Gate.recordUnknownCodeWrite(host.gateStateLocal(), { root: host.project, targetKey: key, workerId: target.id,
    uploadId: 'original', error: 'unknown', sftpOperationId: 'old-operation', sftpOperationInstanceId: 'old-instance' });
  host.takeoverCodeUploadTargetLocal = async () => ({ quiescent: true, takeover: 'sibling' });
  await assert.rejects(host.syncCodeTargets([target], 'run', { hashCompare: true }), /本机传输列表静默不能解除未知记录/);
  assert.equal(uploads, 0);
  assert.ok(host.pendingCodeUploadUnknownWriteLocal(host.project, { targetKey: key, workerId: target.id }));
});

test('a sibling that starts during cancellation cannot conceal unfinished earlier cancellations', async () => {
  const target = { id: 'w', role: 'worker', label: 'Worker', host: 'worker.example', user: 'me', port: 22, remotePath: '/work/project' };
  const cancelled = []; let held;
  const host = realHost.createRealSyncHost({ targets: [target], upload: async (_host, method, params) => {
    if (method === 'transfers.list') {
      const state = realHost.quiescedTransferState();
      state.operations = ['old-a', 'old-b'].map(operationId => ({ operationId, operationInstanceId: 'instance', status: 'running',
        startedAt: '2026-01-01T00:00:00Z', origin: { method: 'upload.workspace', kind: 'simpleexperiment-code', targetId: target.id,
          localPath: _host.project, host: target.host, port: target.port, remotePath: target.remotePath } }));
      return state;
    }
    if (method === 'transfers.cancel') {
      cancelled.push(params.operationId);
      held = await host.acquireCodeUploadTargetLeaseLocal(target, 'round');
      return { ok: true, cancelled: true, status: 'cancelling', settled: false };
    }
    throw Error('unexpected fake RPC: ' + method);
  } });
  const key = host.resolveCodeUploadTargetIdentityLocal(target).key;
  host.codeUploadRoundScopesLocal.set('round', { root: host.project, targetKeys: new Set([key]) });
  try {
    const result = await host.takeoverCodeUploadTargetLocal(target, key, 'round');
    assert.deepEqual(cancelled, ['old-a']);
    assert.equal(result.takeover, 'still-active'); assert.equal(result.quiescent, false);
    assert.deepEqual(result.cancelled, ['old-a']);
    assert.equal(host.gateStateLocal().unknownWrites.size, 2);
  } finally { if (held?.token) host.releaseCodeUploadTargetLeaseLocal(held.token); }
});

test('an old upload without its producer instance is not cancelled or treated as settled', async () => {
  const target = { id: 'w', role: 'worker', label: 'Worker', host: 'worker.example', user: 'me', port: 22, remotePath: '/work/project' };
  let cancels = 0;
  const host = realHost.createRealSyncHost({ targets: [target], upload: async (_host, method) => {
    if (method === 'transfers.cancel') { cancels++; return { ok: true, cancelled: true }; }
    if (method !== 'transfers.list') throw Error('unexpected fake RPC: ' + method);
    return realHost.ledgerOnlyTransferState({ operationId: 'old-operation', operationInstanceId: '',
      origin: { method: 'upload.workspace', kind: 'simpleexperiment-code', targetId: target.id, localPath: _host.project,
        host: target.host, port: target.port, remotePath: target.remotePath } });
  } });
  const key = host.resolveCodeUploadTargetIdentityLocal(target).key;
  host.codeUploadRoundScopesLocal.set('round', { root: host.project, targetKeys: new Set([key]) });
  const result = await host.takeoverCodeUploadTargetLocal(target, key, 'round');
  assert.equal(result.quiescent, false); assert.equal(result.evidence, 'operation-identity-incomplete');
  assert.equal(cancels, 0);
  assert.ok(host.pendingCodeUploadUnknownWriteLocal(host.project, { targetKey: key, workerId: target.id }));
  const summary = await host.collectCodeUploadStaleRecordsLocal([target], host.project, 'round');
  assert.equal(summary.needsConsent.length + summary.expired.length, 0, 'incomplete identity cannot enter a takeover approval');
});


test("legacy transfers only block code upload when current project or worker is associated", () => {
  const target = { id: "w", role: "worker", host: "worker.example", user: "me", port: 22, remotePath: "/work/project" };
  const host = realHost.createRealSyncHost({ targets: [target] });
  const key = host.resolveCodeUploadTargetIdentityLocal(target).key;
  const other = { id: "download", operation: "download", localPath: "C:/other", host: "other.example", remotePath: "/other" };
  const relatedProject = { operationId: "project", localPath: host.project, host: "other-alias", remotePath: "/work/project" };
  const sameLabel = { operationId: "worker", targetId: "w", localPath: "C:/another", host: "other.example" };
  const sameHost = { operationId: "same-host", host: target.host, remotePath: "/work/project/out" };
  const unknown = { operationId: "unknown" };
  const classified = host.codeUploadTargetRowsLocal([other], [relatedProject, sameLabel, sameHost, unknown], key, [], undefined, "w", host.project);
  assert.deepEqual(classified.blocked.map(row => row.operationId).sort(), ["project", "same-host"]);
  assert.equal(classified.rows.length, 0);
  assert.deepEqual(classified.protectedRows.map(row => row.operationId || row.transferId).sort(), ["download", "unknown", "worker"]);
  assert.equal(other.localPath, "C:/other"); assert.equal(unknown.operationId, "unknown");
  const current = host.codeUploadTargetRowsLocal([], [unknown], key, [], Date.now(), "w", host.project);
  assert.equal(current.blocked.length, 0); assert.equal(current.protectedRows[0].operationId, "unknown");
});
