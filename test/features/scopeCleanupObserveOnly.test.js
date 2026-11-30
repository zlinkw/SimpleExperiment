"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), path = require("node:path");
require("../_helpers/registerTsRequire");
const { completeConfirmedScopeDeletion } = require("../../src/features/SyncScopeDelete.ts");

test("observation of a previously sent batch never submits it again", async () => {
  const calls = [], batch = { token: "original", digest: "digest", consumerRoot: path.resolve("virtual-project"),
    rootIdentity: { path: "/project" }, node: { kind: "remote", root: "/project" },
    rows: [{ relativePath: "result", directory: false, type: "file", missing: false }] };
  const rows = await completeConfirmedScopeDeletion(async method => { calls.push(method); if (method === "files.cleanup.status") throw Error("query unavailable"); throw Error("unexpected mutation"); }, batch, () => {}, { observeOnly: true });
  assert.deepEqual(calls, ["files.cleanup.status"]); assert.equal(rows[0].state, "unknown");
});

test("a recreated ordinary directory is not completed after the old executor exits", async () => {
  const calls = [], batch = { token: "original", digest: "digest", consumerRoot: path.resolve("virtual-project"),
    rootIdentity: { path: "/project" }, node: { kind: "remote", root: "/project" },
    rows: [{ relativePath: "result", directory: true, type: "directory", missing: false }] };
  const outcome = await completeConfirmedScopeDeletion(async method => {
    calls.push(method); if (method !== "files.cleanup.status") throw Error("unexpected mutation");
    return { token: batch.token, digest: batch.digest, rootIdentity: batch.rootIdentity, operationId: "op", batchExecuting: false,
      batchReceipt: { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 },
      states: ["unknown"], observations: [{ state: "unknown", status: "replaced", isolationStatus: "gone" }] };
  }, batch, () => {}, { observeOnly: true });
  assert.deepEqual(calls, ["files.cleanup.status"]); assert.equal(outcome[0].state, "failed");
  assert.equal(outcome[0].observedPresent, true); assert.equal(outcome[0].executorEnded, true);
  assert.match(outcome[0].error, /重新预览/);
});

test("a compact changed receipt still checks the current path and preserves zero exit", async () => {
  for (const currentStatus of ["present", "gone"]) {
  const calls = [], batch = { token: "original", digest: "digest", consumerRoot: path.resolve("virtual-project"),
    rootIdentity: { path: "/project" }, node: { kind: "remote", root: "/project" },
    rows: [{ relativePath: "result", directory: true, type: "directory", missing: false }] };
  const outcome = await completeConfirmedScopeDeletion(async (method, params) => {
    calls.push(method);
    if (method === "files.cleanup.status") return { token: batch.token, digest: batch.digest, rootIdentity: batch.rootIdentity,
      operationId: "op", finalized: true, targetChanged: true, batchExecuting: false,
      batchReceipt: { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 } };
    if (method === "files.cleanup.observeBatch") return { ok: true, observationId: params.observationId, rootIdentity: batch.rootIdentity,
      capabilities: { batchCleanupObservation: 1 }, observations: [{ key: "0", relativePath: "result", type: "directory", status: currentStatus, executorsChecked: true, executors: [] }] };
    throw Error("unexpected mutation");
  }, batch, () => {}, { observeOnly: true });
  assert.deepEqual(calls, ["files.cleanup.status", "files.cleanup.observeBatch"]);
  assert.equal(outcome[0].state, "failed"); assert.equal(outcome[0].executorExitCode, 0); assert.equal(outcome[0].backendOperationId, "op");
  assert.equal(Boolean(outcome[0].verifiedAbsent), currentStatus === "gone"); assert.match(outcome[0].error, /重新预览/);
  }
});

test("finalization cannot turn a changed target or settlement error into completion", async () => {
  for (const failure of [{ targetChanged: true }, { statusQueryError: "settlement unavailable" }]) {
    const calls = [], batch = { token: "original", digest: "digest", consumerRoot: path.resolve("virtual-project"),
      rootIdentity: { path: "/project" }, node: { kind: "remote", root: "/project" },
      rows: [{ relativePath: "result", directory: true, type: "directory", missing: false }] };
    const receipt = { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 };
    const outcome = await completeConfirmedScopeDeletion(async (method, params) => {
      calls.push(method);
      if (method !== "files.cleanup.status") throw Error("unexpected mutation");
      const base = { token: batch.token, digest: batch.digest, rootIdentity: batch.rootIdentity,
        operationId: "op", batchExecuting: false, batchReceipt: receipt };
      return params.finalizeCompleted ? { ...base, finalized: true, ...failure }
        : { ...base, states: ["completed"], observations: [{ state: "completed", status: "gone" }] };
    }, batch, () => {}, { observeOnly: true });
    assert.deepEqual(calls, ["files.cleanup.status", "files.cleanup.status"]);
    assert.equal(outcome[0].state, "unknown");
    assert.match(outcome[0].error, /收敛未确认/);
  }
});
