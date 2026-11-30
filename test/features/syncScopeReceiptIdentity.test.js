"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { completeConfirmedScopeDeletion, observeMissingScopeRows, needsNativeCleanupReview, reviewBranchCleanupBatches, reviewedBackendQueue } = require("../../src/features/SyncScopeDelete.ts");

test('every present deletion token requires a native review', () => {
  const ordinary = { rows: [{ missing: false }] }, missing = { rows: [{ missing: true }] };
  assert.equal(needsNativeCleanupReview([ordinary]), true);
  assert.equal(needsNativeCleanupReview([ordinary, missing]), true);
  assert.equal(needsNativeCleanupReview([missing]), false);
  assert.equal(needsNativeCleanupReview([ordinary, ordinary]), true);
  assert.equal(needsNativeCleanupReview([{ ...ordinary, nativeReviewRequired: true }]), true);
});

test('an absent never-sent request is not reported as an executed cleanup', async () => {
  const identity = { path: '/project' };
  const batch = { token: 't', digest: 'd', consumerRoot: 'C:/project', node: { kind: 'local', root: '/project' }, rootIdentity: identity,
    rows: [{ relativePath: 'file', absolutePath: '/project/file', type: 'file', directory: false, missing: false }] };
  const result = await completeConfirmedScopeDeletion(async (method, params) => {
    if (method === 'files.cleanup.execute') return { ok: true, state: 'absent', notStarted: true };
    if (method === 'files.cleanup.status') return { token: 't', digest: 'd', rootIdentity: identity, finalized: true,
      batchExecuting: false, operationId: 'op', notStarted: true,
      completionProof: { operationId: 'op', phase: 'inactive', verifiedBy: 'active_absence' } };
    if (method === 'files.cleanup.observeBatch') return { ok: true, observationId: params.observationId, rootIdentity: identity,
      capabilities: { batchCleanupObservation: 1 }, observations: [{ key: '0', relativePath: 'file', type: 'file', status: 'gone',
        executorsChecked: true, executors: [], executorScope: 'local_managed_cleanup_and_pending' }] };
    throw Error('unexpected request');
  }, batch, () => {}, { humanReviewed: true });
  assert.equal(result[0].state, 'completed');
  assert.equal(result[0].notStarted, true);
});

test('reviewed targets serialize per backend and stop together on failure', async () => {
  const queue = reviewedBackendQueue(new Map([['a', 'one'], ['b', 'one'], ['c', 'two']]));
  let release, called = false, stopped = false;
  const first = queue('a', () => new Promise(resolve => { release = resolve; }), () => {});
  const second = queue('b', async () => { called = true; return true; }, () => { stopped = true; });
  const independent = queue('c', async () => true, () => {});
  assert.equal(await independent, true);
  assert.equal(called, false);
  release(false);
  assert.equal(await first, false);
  assert.equal(await second, false);
  assert.equal(called, false);
  assert.equal(stopped, true);
  await assert.rejects(queue('unreviewed', async () => true, () => {}), /节点分组缺失/);
});

test('branch review preserves the backend groups used to serialize execution', async () => {
  const batches = ['a', 'b', 'c'].map(token => ({ token, digest: token, consumerRoot: 'C:/project', rows: [{ missing: false }] }));
  let groups;
  const result = { ok: true, reviewed: 3, references: [], rejected: [], backendGroups: [['a', 'b'], ['c']] };
  assert.equal(await reviewBranchCleanupBatches(async () => result, batches, [], undefined, undefined, value => { groups = value; }), true);
  assert.deepEqual(groups, [['a', 'b'], ['c']]);
  for (const invalid of [[['a'], ['b']], [['a', 'b'], ['b', 'c']], [['a', 'b', 'unknown']]]) {
    await assert.rejects(reviewBranchCleanupBatches(async () => ({ ...result, backendGroups: invalid }), batches, [], undefined, undefined, () => {}), /节点分组无效/);
  }
  let rejected;
  const partial = { ...result, reviewed: 2, rejected: [{ token: 'c', reason: 'changed' }], backendGroups: [['a', 'b']] };
  assert.equal(await reviewBranchCleanupBatches(async () => partial, batches, [], undefined, value => { rejected = value; }, value => { groups = value; }), true);
  assert.equal(rejected[0].token, 'c');
  assert.deepEqual(groups, [['a', 'b']]);
});

test('a previously missing path that reappears stops the batch before deletion', async () => {
  const identity = { path: '/project' };
  const batch = { token: 't', digest: 'd', consumerRoot: 'C:/project', node: { kind: 'local', root: '/project' }, rootIdentity: identity,
    rows: [{ relativePath: 'missing', absolutePath: '/project/missing', type: 'file', directory: false, missing: true },
      { relativePath: 'present', absolutePath: '/project/present', type: 'file', directory: false, missing: false }] };
  let executions = 0;
  const result = await completeConfirmedScopeDeletion(async (method, params) => {
    if (method === 'files.cleanup.execute') executions++;
    if (method !== 'files.cleanup.observeBatch') throw Error('unexpected mutation or confirmation');
    return { ok: true, observationId: params.observationId, rootIdentity: identity, capabilities: { batchCleanupObservation: 1 },
      observations: [{ key: '0', relativePath: 'missing', type: 'file', status: 'present' }] };
  }, batch, () => {}, { humanReviewed: true });
  assert.equal(executions, 0);
  assert.deepEqual(result.map(row => row.state), ['failed', 'failed']);
  assert.match(result[1].error, /未发送删除/);
});

test('absence observation retains the frozen SSH identity', async () => {
  const binding = { alias: 'alias', hostname: 'host', user: 'u', port: 22 };
  const identity = { path: '/project' };
  const batch = { token: 't', digest: 'd', consumerRoot: 'C:/project', node: { kind: 'remote', root: '/project' },
    rootIdentity: identity, recoverySshBinding: binding,
    rows: [{ relativePath: 'missing', absolutePath: '/project/missing', type: 'file', directory: false, missing: true }] };
  const result = await completeConfirmedScopeDeletion(async (method, params) => {
    assert.equal(method, 'files.cleanup.observeBatch');
    assert.deepEqual(params.expectedRecoverySshBinding, binding);
    return { ok: true, observationId: params.observationId, rootIdentity: identity, capabilities: { batchCleanupObservation: 1 },
      observations: [{ key: '0', relativePath: 'missing', type: 'file', status: 'gone', executorsChecked: true, executors: [] }] };
  }, batch);
  assert.equal(result[0].state, 'completed');
});

test('pre-review absence check never confirms or executes and rejects an unknown window', async () => {
  const identity = { path: '/project' }, binding = { alias: 'a', hostname: 'h', user: 'u', port: 22 };
  const batch = { consumerRoot: 'C:/project', node: { kind: 'remote', root: '/project' }, rootIdentity: identity, recoverySshBinding: binding,
    rows: [{ relativePath: 'gone', type: 'file', directory: false, missing: true },
      { relativePath: 'present', type: 'file', directory: false, missing: false }] };
  for (const executors of [[], ['%1']]) {
    const calls = [];
    const result = await observeMissingScopeRows(async (method, params) => {
      calls.push(method); assert.deepEqual(params.expectedRecoverySshBinding, binding);
      return { ok: true, observationId: params.observationId, rootIdentity: identity, capabilities: { batchCleanupObservation: 1 },
        observations: [{ key: '0', relativePath: 'gone', type: 'file', status: 'gone', executorsChecked: true, executors }] };
    }, batch);
    assert.deepEqual(calls, ['files.cleanup.observeBatch']);
    assert.equal(result[0].state, executors.length ? 'failed' : 'completed');
  }
});

test('absence seen only by the current local extension is not a cross-window completion proof', async () => {
  const identity = { path: '/project' };
  const batch = { consumerRoot: 'C:/project', node: { kind: 'local', root: '/project' }, rootIdentity: identity,
    rows: [{ relativePath: 'gone', type: 'file', directory: false, missing: true }] };
  const result = await observeMissingScopeRows(async (_method, params) => ({ ok: true, observationId: params.observationId,
    rootIdentity: identity, capabilities: { batchCleanupObservation: 1 }, observations: [{ key: '0', relativePath: 'gone', type: 'file',
      status: 'gone', executorsChecked: true, executors: [], executorScope: 'current_extension_managed_cleanup' }] }), batch);
  assert.equal(result[0].state, 'failed');
});

test("scope deletion cannot complete from an active, stale, or failed observation", async () => {
  const identity = { path: "/project" };
  const batch = { token: "expected", digest: "digest", consumerRoot: "C:/project", node: { root: "/project" }, rootIdentity: identity,
    rows: [{ relativePath: "out/file", absolutePath: "/project/out/file", type: "file", directory: false, missing: false }] };
  for (const snapshot of [
    { token: "expected", digest: "digest", batchExecuting: true, states: ["completed"] },
    { token: "other", digest: "digest", batchExecuting: false, states: ["completed"] },
    { token: "expected", digest: "other", batchExecuting: false, states: ["completed"] },
    { token: "expected", digest: "digest", batchExecuting: false, states: ["completed"], statusQueryError: "offline" },
    { token: "expected", digest: "digest", states: ["completed"] },
  ]) {
    let now = 0, executes = 0;
    const rpc = async method => {
      if (method === "files.cleanup.confirm") return { ok: true };
      if (method === "files.cleanup.execute") { executes++; return { ok: true }; }
      if (method === "files.cleanup.status") return { ...snapshot, rootIdentity: identity };
      throw Error("unexpected method");
    };
    const outcomes = await completeConfirmedScopeDeletion(rpc, batch, () => {}, { humanReviewed: true, timeoutMs: 1, now: () => now, wait: async () => { now++; } });
    assert.equal(outcomes[0].state, "unknown"); assert.equal(executes, 1);
    if (snapshot.statusQueryError) assert.match(outcomes[0].error, /offline/);
  }
  const receipt = { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 };
  const settled = { token: "expected", digest: "digest", rootIdentity: identity, operationId: "op", batchExecuting: false,
    batchReceipt: receipt, states: ["completed"], observations: [{ state: "completed", status: "gone" }] };
  const complete = await completeConfirmedScopeDeletion(async (method, params) => method === "files.cleanup.status"
    ? params.finalizeCompleted ? { token: "expected", digest: "digest", rootIdentity: identity, finalized: true, batchExecuting: false, operationId: "op",
      batchReceipt: receipt }
      : settled : { ok: true }, batch, () => {}, { humanReviewed: true });
  assert.equal(complete[0].state, "completed");
  const unfinalized = await completeConfirmedScopeDeletion(async (method, params) => method === "files.cleanup.status"
    ? params.finalizeCompleted ? Promise.reject(Error("offline")) : settled
    : { ok: true }, batch, () => {}, { humanReviewed: true });
  assert.equal(unfinalized[0].state, "unknown");assert.match(unfinalized[0].error, /先前观察目标不存在.*收敛未确认.*不要重复删除.*offline/);
  let now = 0;
  const failed = await completeConfirmedScopeDeletion(async method => {
    if (method === "files.cleanup.status") throw Error("connection lost");
    return { ok: true };
  }, batch, () => {}, { humanReviewed: true, timeoutMs: 1, now: () => now, wait: async () => { now++; } });
  assert.match(failed[0].error, /connection lost/);
});

test('a stopped local executor can converge without replay after active absence', async () => {
  const identity = { path: '/project' };
  const batch = { token: 'expected', digest: 'digest', consumerRoot: 'C:/project', node: { kind: 'local', root: '/project' }, rootIdentity: identity,
    rows: [{ relativePath: 'out/file', absolutePath: '/project/out/file', type: 'file', directory: false, missing: false }] };
  let executes = 0, waits = 0;
  const rpc = async (method, params) => {
    if (method === 'files.cleanup.execute') { executes++; throw Error('local executor exited'); }
    if (method === 'files.cleanup.status') return params.finalizeCompleted
      ? { token: 'expected', digest: 'digest', rootIdentity: identity, finalized: true, batchExecuting: false, operationId: 'op', batchExecutorFailed: { code: 'EXITED', exitCode: 3, endProof: 'local_managed_exit' },
        completionProof: { operationId: 'op', phase: 'inactive', verifiedBy: 'active_absence' } }
      : { token: 'expected', digest: 'digest', rootIdentity: identity, operationId: 'op', batchExecuting: false, batchExecutorFailed: { code: 'EXITED', exitCode: 3, endProof: 'local_managed_exit' },
        states: ['completed'], observations: [{ state: 'completed', status: 'gone' }] };
    return { ok: true };
  };
  const result = await completeConfirmedScopeDeletion(rpc, batch, () => {}, { humanReviewed: true, wait: async () => { waits++; } });
  assert.equal(result[0].state, 'failed'); assert.equal(result[0].verifiedAbsent, true);
  assert.equal(result[0].executorFailure.exitCode, 3); assert.equal(executes, 1); assert.equal(waits, 0);
});

test('an executing cleanup returns after one observation without resending', async () => {
  const identity = { path: '/project' }, calls = [];
  const batch = { token: 'expected', digest: 'digest', consumerRoot: 'C:/project', node: { kind: 'local', root: '/project' }, rootIdentity: identity,
    rows: [{ relativePath: 'out/file', type: 'file', directory: false, missing: false }] };
  const result = await completeConfirmedScopeDeletion(async method => {
    calls.push(method);
    if (method === 'files.cleanup.execute') return { state: 'accepted' };
    if (method === 'files.cleanup.status') return { token: 'expected', digest: 'digest', rootIdentity: identity,
      batchExecuting: true, states: ['executing'], observations: [] };
    throw Error('unexpected method');
  }, batch, () => {}, { humanReviewed: true, wait: async () => { throw Error('must not poll'); } });
  assert.deepEqual(calls, ['files.cleanup.execute', 'files.cleanup.status']);
  assert.equal(result[0].state, 'unknown'); assert.match(result[0].error, /不会自动重发/);
});
