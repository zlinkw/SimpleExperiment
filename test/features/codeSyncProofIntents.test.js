const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const journal = require("../../dist/features/CodeSyncProofIntents");
const waiter = require("../../dist/features/CodeSyncProofWaiter");

const first = "code-sync-proof-original-fixture", next = "code-sync-proof-next-fixture";
const fixture = () => fs.mkdtempSync(path.join(os.tmpdir(), "b02-proof-intent-"));
const binding = { workerId: "nwpu-worker-fixture", projectId: "isolated-test-project",
  routeDigest: "a".repeat(64), manifestDigest: "b".repeat(64), scopeSignature: "c".repeat(64) };
const current = () => {};
function receipt(root) {
  return path.join(root, "simple_cluster", "state", "simple-experiment", "code-sync-proof-intents",
    crypto.createHash("sha256").update(binding.workerId).digest("hex") + ".json");
}

test("unknown original ID binds a fresh Host process to read-only continuation", async () => {
  const root = fixture();
  assert.deepEqual(await journal.beginWorkerCodeSyncProof(root, binding, first, current), { operationId: first, send: true });
  assert.equal(await journal.pendingWorkerCodeSyncProof(root, binding), first);
  assert.deepEqual(await journal.beginWorkerCodeSyncProof(root, binding, next, current), { operationId: first, send: false });
  await journal.finishWorkerCodeSyncProof(root, binding, next, current); // stale or wrong ID cannot clear the fence
  assert.equal(await journal.pendingWorkerCodeSyncProof(root, binding), first);
  await journal.finishWorkerCodeSyncProof(root, binding, first, current);
  assert.deepEqual(await journal.beginWorkerCodeSyncProof(root, binding, next, current), { operationId: next, send: true });
});

test("same Worker with changed route or manifest fails closed without replacing its old intent", async () => {
  const root = fixture();
  await journal.beginWorkerCodeSyncProof(root, binding, first, current);
  for (const other of [{ ...binding, routeDigest: "e".repeat(64) }, { ...binding, manifestDigest: "d".repeat(64) }])
    await assert.rejects(journal.beginWorkerCodeSyncProof(root, other, next, current), /PENDING_CONFLICT.*original-fixture/);
  assert.equal(await journal.pendingWorkerCodeSyncProof(root, binding), first);
  const otherRoot = fixture();
  assert.deepEqual(await journal.beginWorkerCodeSyncProof(otherRoot, binding, next, current), { operationId: next, send: true });
});

test("malformed receipt never becomes permission to submit", async () => {
  const root = fixture();
  await journal.beginWorkerCodeSyncProof(root, binding, first, current);
  fs.writeFileSync(receipt(root), "{");
  await assert.rejects(journal.beginWorkerCodeSyncProof(root, binding, next, current));
  assert.equal(fs.readFileSync(receipt(root), "utf8"), "{");
});

test("actual Host uses only the original operation after an unknown 3/3, and only then starts the next Worker", async () => {
  const root = fixture();
  const code = fs.readFileSync(path.resolve(__dirname, "../../dist/extension/legacy.js"), "utf8");
  const a = code.indexOf("\n    async ensureWorkerCodeSyncProof("), b = code.indexOf("\n    rememberCodeSyncWarmProof(", a);
  assert.ok(a >= 0 && b > a);
  let proposed = first, posts = [], queries = [], returnTerminal = false;
  const instance = new Function("CodeSyncProofWaiter_1", "CodeSyncProofIntents_1", "workspaceRoot", "makeOpId", "UiCommandCancelled",
    "return new class {" + code.slice(a,b) + "};")({
      waitForCodeSyncProof: ports => waiter.waitForCodeSyncProof({ ...ports, idleMs: 10, stallMs: 40, queryMs: 8, pollMs: 4 }),
    }, journal, () => root, () => proposed, Error);
  const advertised = { capabilities: { actionEndpoints: { "register-code-sync-proof": true }, endpoints: { codeSyncProofAsync: true } } };
  const client = {
    postWorkerAction: async (workerId, action, body) => {
      assert.equal(action, "register-code-sync-proof"); posts.push([workerId, body.opId]); throw Error("lost response");
    },
    getWorkerOperation: async (workerId, operationId, opts) => {
      assert.ok(opts.signal instanceof AbortSignal);
      queries.push([workerId, operationId]);
      if (returnTerminal === "missing") throw Error("HTTP 404");
      if (returnTerminal === "conflict") return { ...binding, operationId, projectId: "different", status: "failed", error: "wrong project" };
      if (returnTerminal === "query-error") return { ...binding, operationId, status: "failed", error: "failed", queryError: "query interrupted" };
      const status = returnTerminal ? "completed" : "running";
      return { operationId, workerId, projectId: binding.projectId, manifestDigest: binding.manifestDigest, scopeSignature: binding.scopeSignature, status,
        processedFiles: 3, totalFiles: 3,
        ...(returnTerminal === "ambiguous" ? { error: "storage unavailable" } : {}),
        result: { ok: true, manifestDigest: binding.manifestDigest, scopeSignature: binding.scopeSignature,
          proofId: "e".repeat(64), fileCount: 3, runtimeGeneration: "agent-fixture" } };
    },
  };
  const host = { client, codeSyncAgentProofs: new Map(), lastWorkerProbes: { [binding.workerId]: advertised, destination: advertised },
    codeSyncProofBinding: target => ({ ...binding, workerId: target.id }) };
  const manifest = { "p.yaml":{}, "check.py":{}, "m.yaml":{} };
  const proof = workerId => instance.ensureWorkerCodeSyncProof.call(host, { id: workerId }, root, binding.manifestDigest,
    manifest, [], [], [], workerId);
  await assert.rejects(proof(binding.workerId), /OUTCOME_UNKNOWN|结果未知/);
  assert.deepEqual(posts, [[binding.workerId, first]]);
  for (const response of ["missing", "conflict", "query-error", "ambiguous"]) {
    returnTerminal = response;
    await assert.rejects(proof(binding.workerId), response === "conflict" ? /身份不一致/ : /结果未知/);
    assert.equal(await journal.pendingWorkerCodeSyncProof(root, binding), first);
    assert.deepEqual(posts, [[binding.workerId, first]]);
  }
  returnTerminal = true; proposed = next; host.codeSyncAgentProofs.clear();
  assert.equal((await proof(binding.workerId)).proofId, "e".repeat(64));
  assert.equal(await journal.pendingWorkerCodeSyncProof(root, binding), undefined);
  assert.equal((await proof("destination")).proofId, "e".repeat(64));
  assert.deepEqual(posts, [[binding.workerId, first], ["destination", next]]);
  assert.ok(!queries.some(([worker, id]) => worker === binding.workerId && id !== first));
});
