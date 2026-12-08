"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { completeConfirmedScopeDeletion, deleteConfirmedScopeCopy, needsNativeCleanupReview, previewConfirmedScopeDeletion, reviewBranchCleanupBatches } = require("../../src/features/SyncScopeDelete.ts");

test("branch review retains its exact identity for cancellation before admission", async () => {
  const reviewId = "a".repeat(32), batch = { token: "old", digest: "digest", consumerRoot: "C:/project", rows: [{ missing: false }] };
  let identity;
  const rpc = async method => {
    if (method === "files.branchCleanup.review") return { ok: true, reviewed: 1, rejected: [], references: [], backendGroups: [["old"]], reviewId };
    throw Error("unexpected method");
  };
  assert.equal(await reviewBranchCleanupBatches(rpc, [batch], [], undefined, undefined, () => {}, value => { identity = value; }), true);
  assert.deepEqual(identity, { token: "old", digest: "digest", consumerRoot: "C:/project", reviewId });
});

test("invalid returned review groups revoke their verified original identity", async () => {
  const reviewId = "a".repeat(32), batch = { token: "old", digest: "digest", consumerRoot: "C:/project", rows: [{ missing: false }] }, calls = [];
  const rpc = async (method, params) => {
    calls.push({ method, params });
    if (method === "files.branchCleanup.review") return { ok: true, reviewed: 1, rejected: [], references: [], backendGroups: [["old", "old"]], reviewId };
    return { ok: true, token: params.token, reviewId: params.reviewId, state: "invalidated" };
  };
  await assert.rejects(reviewBranchCleanupBatches(rpc, [batch], [], undefined, undefined, () => {}), /分组无效/);
  assert.deepEqual(calls[1].params, { token: "old", digest: "digest", consumerRoot: "C:/project", reviewId });
});

test("present deletion requires a native review before sending", async () => {
  const batch = { token: "t", digest: "d", consumerRoot: "C:/project", node: { kind: "local", root: "C:/project" },
    rootIdentity: { path: "C:/project" }, rows: [{ relativePath: "out.txt", absolutePath: "C:/project/out.txt", type: "file", directory: false, missing: false }] };
  const calls = [];
  assert.equal(needsNativeCleanupReview([batch]), true);
  await assert.rejects(completeConfirmedScopeDeletion(async method => { calls.push(method); }, batch), /两页路径审核/);
  assert.deepEqual(calls, []);
});

test("guard errors alone do not prove an earlier execution was never sent", async () => {
  const batch = { token: "t", digest: "d", consumerRoot: "C:/project", node: { kind: "local", root: "C:/project" },
    rootIdentity: { path: "C:/project" }, rows: [{ relativePath: "out.txt", absolutePath: "C:/project/out.txt", type: "file", directory: false, missing: false }] };
  const calls = [];
  const result = await completeConfirmedScopeDeletion(async method => {
    calls.push(method);
    if (method === "files.cleanup.execute") throw Object.assign(new Error("guard"), { code: "BRANCH_ROOT_EXECUTION_NOT_READY" });
    return { statusQueryError: "unknown" };
  }, batch, () => {}, { humanReviewed: true });
  assert.deepEqual(calls, ["files.cleanup.execute", "files.cleanup.status"]);
  assert.equal(result[0].state, "unknown");
  assert.equal(result[0].notStarted, undefined);
});

for (const currentStatus of ["gone", "present"]) test(`finalized cleanup rechecks current path: ${currentStatus}`, async () => {
  const rootIdentity = { path: "C:/project" };
  const batch = { token: "t", digest: "d", consumerRoot: "C:/project", node: { kind: "local", root: "C:/project" }, rootIdentity,
    rows: [{ relativePath: "out.txt", absolutePath: "C:/project/out.txt", type: "file", directory: false, missing: false }] };
  const calls = [];
  const result = await completeConfirmedScopeDeletion(async (method, params) => {
    calls.push(method);
    if (method === "files.cleanup.execute") return { alreadyCompleted: true };
    if (method === "files.cleanup.status") return { token: "t", digest: "d", operationId: "op", rootIdentity, finalized: true,
      batchExecuting: false, batchReceipt: { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 } };
    if (method === "files.cleanup.observeBatch") return { ok: true, observationId: params.observationId, rootIdentity,
      capabilities: { batchCleanupObservation: 1 }, observations: [{ key: "0", relativePath: "out.txt", type: "file",
        status: currentStatus, executorsChecked: true, executors: [], executorScope: "local_managed_cleanup_and_pending" }] };
    throw Error("unexpected method " + method);
  }, batch, () => {}, { humanReviewed: true });
  assert.deepEqual(calls, ["files.cleanup.execute", "files.cleanup.status", "files.cleanup.observeBatch"]);
  assert.equal(result[0].state, currentStatus === "gone" ? "completed" : "failed");
});
test("finalized nonzero cleanup retains exit code when the path is still absent", async () => {
  const rootIdentity = { path: "C:/project" };
  const batch = { token: "t", digest: "d", consumerRoot: "C:/project", node: { kind: "local", root: "C:/project" }, rootIdentity,
    rows: [{ relativePath: "out.txt", absolutePath: "C:/project/out.txt", type: "file", directory: false, missing: false }] };
  const result = await completeConfirmedScopeDeletion(async (method, params) => {
    if (method === "files.cleanup.execute") return { alreadyCompleted: true };
    if (method === "files.cleanup.status") return { token: "t", digest: "d", operationId: "op", rootIdentity, finalized: true,
      batchExecuting: false, batchExecutorFailed: { code: "LOCAL_EXECUTOR_FAILED", exitCode: 3, endProof: "local_managed_exit" },
      completionProof: { operationId: "op", phase: "inactive", verifiedBy: "active_absence" } };
    if (method === "files.cleanup.observeBatch") return { ok: true, observationId: params.observationId, rootIdentity,
      capabilities: { batchCleanupObservation: 1 }, observations: [{ key: "0", relativePath: "out.txt", type: "file", status: "gone",
        executorsChecked: true, executors: [], executorScope: "local_managed_cleanup_and_pending" }] };
    throw Error("unexpected method " + method);
  }, batch, () => {}, { humanReviewed: true });
  assert.equal(result[0].state, "failed");
  assert.equal(result[0].verifiedAbsent, true);
  assert.equal(result[0].executorFailure.exitCode, 3);
});

test("tree deletion observes the background batch before reporting completion", async () => {
  const path = require("node:path"), root = path.resolve("fixture-project");
  const node = { id: "local", kind: "local", root }, rootIdentity = { path: root };
  const safety = { confirmedPathDeletion: 1, entryIdentityBind: 1, batchedFastDelete: 1,
    directoryTreeDirectDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 };
  let inspections = 0, statusCalls = 0, sends = 0;
  const receipt = { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 };
  const rpc = async (method, params) => {
    if (method === "files.cleanup.inspect") return { ok: true, executorsChecked: true, executors: [],
      rootIdentity, executorScope: "local_managed_cleanup_and_pending",
      target: { absolutePath: path.join(root, "out.txt"), type: "file", missing: ++inspections > 1 } };
    if (method === "files.cleanup.preview") return { token: "t", digest: "d", node, rootIdentity, safety,
      targets: [{ absolutePath: path.join(root, "out.txt"), type: "file", missing: false }] };
    if (method === "files.branchCleanup.review") return { ok: true, reviewed: 1, rejected: [], references: [] };
    if (method === "files.cleanup.execute") { sends++; return { ok: true, state: "accepted" }; }
    if (method === "files.cleanup.status") {
      if (params.finalizeCompleted) return { token: "t", digest: "d", rootIdentity, operationId: "op", finalized: true, batchExecuting: false, batchReceipt: receipt };
      if (++statusCalls === 1) return { token: "t", digest: "d", rootIdentity, states: ["executing"], batchExecuting: true };
      return { token: "t", digest: "d", rootIdentity, operationId: "op", batchReceipt: receipt,
        states: ["completed"], observations: [{ state: "completed", status: "gone" }], batchExecuting: false };
    }
    throw new Error("unexpected method " + method);
  };
  await assert.rejects(deleteConfirmedScopeCopy(rpc, node, "out.txt", false, root), /executing.*不会自动重发/);
  assert.equal(statusCalls, 1);
  const result = await completeConfirmedScopeDeletion(rpc, { token: 't', digest: 'd', node, rootIdentity, consumerRoot: root,
    rows: [{ relativePath: 'out.txt', absolutePath: path.join(root, 'out.txt'), type: 'file', directory: false, missing: false }] }, () => {},
    { humanReviewed: true, observeOnly: true });
  assert.equal(result[0].state, 'completed');
  await deleteConfirmedScopeCopy(rpc, node, "out.txt", false, root);
  assert.equal(sends, 1);
  assert.equal(statusCalls, 2);
  assert.equal(inspections, 2);
});

test("tree deletion does not accept absence for another path", async () => {
  const path = require("node:path"), root = path.resolve("fixture-project"), calls = [];
  await assert.rejects(deleteConfirmedScopeCopy(async method => {
    calls.push(method);
    return { ok: true, rootIdentity: { path: root }, executorsChecked: true, executors: [],
      executorScope: "local_managed_cleanup_and_pending", target: { missing: true, type: "file", absolutePath: path.join(root, "other.txt") } };
  }, { id: "local", kind: "local", root }, "out.txt", false, root), /删除查询失败/);
  assert.deepEqual(calls, ["files.cleanup.inspect"]);
});

test("missing preview entries still bind the requested path and type", async () => {
  const path = require("node:path"), root = path.resolve("fixture-project");
  const node = { id: "local", kind: "local", root };
  const safety = { confirmedPathDeletion: 1, entryIdentityBind: 1, batchedFastDelete: 1,
    directoryTreeDirectDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 };
  for (const target of [
    { missing: true, absolutePath: path.join(root, "other.txt"), type: "file" },
    { missing: true, absolutePath: path.join(root, "out.txt"), type: "directory" },
  ]) {
    await assert.rejects(previewConfirmedScopeDeletion(async () => ({ token: "t", digest: "d", node,
      rootIdentity: { path: root }, safety, targets: [target] }), node,
    [{ relativePath: "out.txt", directory: false }], root), /路径或类型已变化/);
  }
  const batches = await previewConfirmedScopeDeletion(async () => ({ token: "t", digest: "d", node,
    rootIdentity: { path: root }, safety,
    targets: [{ missing: true, absolutePath: path.join(root, "out.txt"), type: "file" }] }), node,
  [{ relativePath: "out.txt", directory: false }], root);
  assert.equal(batches[0].rows[0].missing, true);
  const archived = `clean_dir/job-${"a".repeat(48)}/out.txt`;
  await previewConfirmedScopeDeletion(async (_method, params) => {
    assert.equal(params.targets[0].destination, archived);
    return { token: "t", digest: "d", node, rootIdentity: { path: root }, safety,
      targets: [{ missing: true, absolutePath: path.join(root, ...archived.split("/")), type: "file" }] };
  }, node, [{ relativePath: archived, directory: false }], root);
  await assert.rejects(previewConfirmedScopeDeletion(async () => ({ token: "t", digest: "d", node,
    rootIdentity: { path: path.join(root, "other") }, safety,
    targets: [{ missing: true, absolutePath: path.join(root, "out.txt"), type: "file" }] }), node,
  [{ relativePath: "out.txt", directory: false }], root), /安全根身份未核实/);
});
