const test = require("node:test");
const assert = require("node:assert/strict");
const { waitForCodeSyncProof } = require("../../dist/features/CodeSyncProofWaiter");
const identity = { operationId: "original-child", workerId: "worker-fixture", projectId: "fixture", manifestDigest: "a".repeat(64), scopeSignature: "b".repeat(64) };
const running = { ...identity, status: "running", processedFiles: 3, totalFiles: 3 };
const completed = { ...running, status: "completed", result: { ok: true, proofId: "fixture", fileCount: 3 } };
const defaults = { ...identity, idleMs: 120, stallMs: 500, queryMs: 90, pollMs: 2, assertCurrent() {} };

test("matching terminal result alone advances, even if the only POST response is lost", async () => {
  let posts = 0, reads = 0;
  const result = await waitForCodeSyncProof({ ...defaults,
    submit: async () => { posts++; throw Error("response dropped"); },
    query: async () => ++reads === 1 ? running : completed,
  });
  assert.deepEqual(result, completed.result);
  assert.equal(posts, 1);
});

test("healthy constant 3/3 observations return unknown and surface the exact ID immediately", async () => {
  let posts = 0;
  const messages = [];
  await assert.rejects(waitForCodeSyncProof({ ...defaults, idleMs: 10, stallMs: 80,
    submit: async () => { posts++; }, query: async () => running, progress: text => messages.push(text),
  }), error => error.code === "CODE_SYNC_PROOF_OUTCOME_UNKNOWN"
    && error.operationId === identity.operationId && error.workerId === identity.workerId
    && error.processedFiles === 3 && error.totalFiles === 3);
  assert.match(messages[0], /worker-fixture.*original-child/);
  assert.equal(posts, 1);
});

test("a hung GET after a good 3/3 reply is aborted and cannot issue another GET", async () => {
  let posts = 0, reads = 0, aborted = false;
  await assert.rejects(waitForCodeSyncProof({ ...defaults, queryMs: 30,
    submit: async () => { posts++; },
    query: signal => {
      if (++reads === 1) return Promise.resolve(running);
      return new Promise(() => signal.addEventListener("abort", () => { aborted = true; }, { once: true }));
    },
  }), error => error.code === "CODE_SYNC_PROOF_OUTCOME_UNKNOWN" && error.processedFiles === 3);
  assert.equal(aborted, true);
  assert.equal(reads, 2);
  assert.equal(posts, 1);
});

test("mismatched terminal identity must not advance", async () => {
  for (const [key, replacement] of Object.entries({ workerId: "other", projectId: "other", operationId: "unrelated", scopeSignature: "wrong", manifestDigest: "wrong" })) {
    await assert.rejects(waitForCodeSyncProof({ ...defaults, query: async () => ({ ...completed, [key]: replacement }) }), /身份不一致/);
  }
});

test("only a strictly matching failed receipt carries the terminal failure code", async () => {
  const failed = { ...running, status: "failed", error: "fixture failed" };
  await assert.rejects(waitForCodeSyncProof({ ...defaults, query: async () => failed }),
    error => error.code === "CODE_SYNC_PROOF_FAILED" && error.operationId === identity.operationId && /fixture failed/.test(error.message));
  await assert.rejects(waitForCodeSyncProof({ ...defaults, query: async () => ({ ...failed, operationId: "wrong" }) }),
    error => error.code !== "CODE_SYNC_PROOF_FAILED" && /身份不一致/.test(error.message));
});

test("reattaching uses only matching GETs and submits nothing", async () => {
  let reads = 0;
  const result = await waitForCodeSyncProof({ ...defaults, query: async () => ++reads === 1 ? running : completed });
  assert.equal(reads, 2);
  assert.deepEqual(result, completed.result);
});

test("genuinely advancing file counts extend the bounded wait until completion", async () => {
  let reads = 0;
  const finalProof = { ...completed.result, fileCount: 10 };
  const started = performance.now();
  const result = await waitForCodeSyncProof({ ...defaults, idleMs: 20, stallMs: 150, pollMs: 20,
    query: async () => ({ ...running, processedFiles: ++reads, totalFiles: 10,
      status: reads === 10 ? "completed" : "running", result: finalProof }),
  });
  assert.ok(performance.now() - started >= 150);
  assert.deepEqual(result, finalProof);
});

test("terminal file counts must agree with observed progress, original selection and inner result", async () => {
  for (const change of [{processedFiles:0}, {totalFiles:10}, {totalFiles:undefined}, {processedFiles:"3"},
    {result:{...completed.result,fileCount:4}}, {status:"failed",error:"failed",result:undefined,processedFiles:4}]) {
    await assert.rejects(waitForCodeSyncProof({...defaults,query:async()=>({...completed,...change})}),
      e=>e.code==="CODE_SYNC_PROOF_OUTCOME_UNKNOWN");
  }
  await assert.rejects(waitForCodeSyncProof({...defaults,expectedFiles:2,query:async()=>completed}),
    e=>e.code==="CODE_SYNC_PROOF_OUTCOME_UNKNOWN");
});
