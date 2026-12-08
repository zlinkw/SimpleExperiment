const test = require("node:test");
const assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { assertFastDeletePreviewSafety } = require("../../src/features/FastDeleteContract.ts");
const { previewConfirmedScopeDeletion, completeConfirmedScopeDeletion, reviewBranchCleanupBatches } = require("../../src/features/SyncScopeDelete.ts");
const path = require("node:path");

test("confirmed deletion requires a direct-directory executor", () => {
  const common = { confirmedPathDeletion: 1, entryIdentityBind: 1, batchedFastDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 };
  assert.equal(assertFastDeletePreviewSafety({ ...common, directoryTreeDirectDelete: 1 }, 2), 5000);
  assert.throws(() => assertFastDeletePreviewSafety({ ...common, directoryTreeIsolateDelete: 1, isolationRenameNoReplace: 1 }, 2),
    error => error.apiData.code === "SFTP_FAST_DELETE_UPGRADE_REQUIRED");
  assert.throws(() => assertFastDeletePreviewSafety({ ...common, directoryTreeDirectDelete: 1, contentHash: 0 }, 2),
    error => error.apiData.code === "SFTP_FAST_DELETE_UPGRADE_REQUIRED");
});

test("local directory preview binds exact paths to native double confirmation", async () => {
  const root = path.resolve("D:/fixture/project"), target = path.join(root, "work", "job"), calls = [];
  const node = { id: 'local', kind: 'local', root }, rootIdentity = { path: root };
  let reviewed = false;
  const rpc = async (method, params) => {
    calls.push({ method, params });
    if (method.endsWith(".preview")) return { token: "t", digest: "d", node, rootIdentity, safety: { confirmedPathDeletion: 1,
      entryIdentityBind: 1, batchedFastDelete: 1, directoryTreeDirectDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 },
      targets: [{ absolutePath: target, type: "directory", device: "1", inode: "2" }] };
    if (method === 'files.branchCleanup.review') { reviewed = true; return { ok: true, reviewed: 1, rejected: [], references: [] }; }
    if (method.endsWith('.execute')) assert.equal(reviewed, true);
    if (method.endsWith(".status")) return { token: "t", digest: "d", rootIdentity, batchExecuting: false,
      operationId: 'op', batchReceipt: { operationId: 'op', action: 'delete-fast', phase: 'completed', exitCode: 0 }, ...(params.finalizeCompleted ? { finalized: true } : {}),
      states: ["completed"], observations: [{ state: "completed", status: 'gone' }] };
    if (method === 'files.cleanup.observeBatch') return { ok: true, observationId: params.observationId, rootIdentity,
      capabilities: { batchCleanupObservation: 1 }, observations: params.targets.map(row => ({ ...row, status: 'gone',
        executorsChecked: true, executors: [], executorScope: 'local_managed_cleanup_and_pending' })) };
    return { ok: true };
  };
  const batches = await previewConfirmedScopeDeletion(rpc, node,
    [{ relativePath: "work/job", directory: true }], root);
  assert.equal(await reviewBranchCleanupBatches(rpc, batches), true);
  const result = await completeConfirmedScopeDeletion(rpc, batches[0], () => {}, { humanReviewed: true });
  assert.equal(result[0].state, "completed");
  assert.deepEqual(calls.find(call => call.method === 'files.branchCleanup.review').params.requests,
    [{ token: 't', digest: 'd', consumerRoot: root }]);
  assert.equal(calls.filter(call => call.method.endsWith(".execute")).length, 1);
  await assert.rejects(previewConfirmedScopeDeletion(async () => ({ token: "t", digest: "d", node, rootIdentity, safety: {
    confirmedPathDeletion: 1, entryIdentityBind: 1, batchedFastDelete: 1, directoryTreeDirectDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 },
    targets: [{ absolutePath: path.join(root, "other"), type: "directory" }] }), { kind: "local", root },
    [{ relativePath: "work/job", directory: true }], root), /路径或类型已变化/);
});
