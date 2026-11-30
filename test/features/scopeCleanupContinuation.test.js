"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
require("../_helpers/registerTsRequire");
const { continueReviewedScopeBatches } = require("../../src/features/SyncScopeContinuation.ts");
const row = (token, backend, state) => ({ endpoint: token, backend, state, batch: { token, rows: [{ relativePath: token }] } });
const result = (entry, state) => [{ relativePath: entry.batch.token, state }];

test("continuation observes all sent groups first and sends only unblocked groups", async () => {
  const rows = [row("later", "a", "unsent"), row("original", "a", "unknown"), row("other", "b", "unsent")], calls = [];
  const ports = { assertCurrent() {}, validate() {}, observe: async entry => { calls.push("observe:" + entry.batch.token); return result(entry, "unknown"); },
    execute: async entry => { calls.push("send:" + entry.batch.token); return result(entry, "completed"); } };
  await continueReviewedScopeBatches(rows, ports);
  assert.deepEqual(calls, ["observe:original", "send:other"]); assert.equal(rows[0].state, "unsent");
  ports.observe = async entry => { calls.push("observe:" + entry.batch.token); return result(entry, "completed"); };
  await continueReviewedScopeBatches(rows, ports);
  assert.deepEqual(calls, ["observe:original", "send:other", "observe:original", "send:later"]);
});

test("an uncertain send stays unknown and a failed group never advances", async () => {
  const rows = [row("first", "a", "unsent"), row("second", "a", "unsent"), row("bad", "b", "failed"), row("blocked", "b", "unsent")], calls = [];
  await continueReviewedScopeBatches(rows, { assertCurrent() {}, validate() {}, observe: async () => { throw Error("not expected"); },
    execute: async entry => { calls.push(entry.batch.token); throw Error("lost response"); } });
  assert.deepEqual(calls, ["first"]); assert.equal(rows[0].state, "unknown"); assert.equal(rows[1].state, "unsent"); assert.equal(rows[3].state, "unsent");
});

test("a changed node stops only its own backend before send", async () => {
  const rows = [row("changed", "a", "unsent"), row("independent", "b", "unsent")], calls = [];
  await continueReviewedScopeBatches(rows, { assertCurrent() {}, validate(entry) { if (entry.endpoint === "changed") throw Error("node changed"); },
    observe: async () => { throw Error("not expected"); }, execute: async entry => { calls.push(entry.endpoint); return result(entry, "completed"); } });
  assert.equal(rows[0].state, "failed"); assert.deepEqual(calls, ["independent"]);
});

test("an explicitly unstarted continuation is not classified as an unknown send", async () => {
  const rows = [row("first", "a", "unsent")];
  await continueReviewedScopeBatches(rows, { assertCurrent() {}, validate() {}, observe: async () => { throw Error("not expected"); },
    execute: async () => { throw Object.assign(Error("admission failed"), { sftpNotStarted: true }); } });
  assert.equal(rows[0].state, "failed");
});

test("host continues the original reviewed tokens after observing the sent request", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function find(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "resumeSyncScopeBatchReview") method = node.getText(tree); ts.forEachChild(node, find); }
  find(tree); assert.ok(method);
  const code = ts.transpileModule(`class Subject { ${method} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [], stateWrites = [], rows = [row("old", "same", "unknown"), row("next", "same", "unsent")];
  for (const item of rows) { item.endpoint = "local"; item.batch.digest = "digest"; item.batch.node = { kind: "local" }; }
  const map = new Map(), pending = { key: "selection", ownerMap: map, context: {}, client: {}, identity: { reviewId: "original" }, rows,
    work: rows.map(item => ({ path: item.batch.token, endpointIds: ["local"] })), priorErrors: [] }; map.set(pending.key, pending);
  const sandbox = { continueReviewedScopeBatches, workspaceRoot: () => "root", UiCommandCancelled: Error, errorMessage: error => error.message,
    guardCleanupSftpCall: async (_host, _root, method, params) => { calls.push(method + ":" + params.token); return {}; },
    completeConfirmedScopeDeletion: async (rpc, batch, _report, options) => { assert.equal(options.observeOnly, true); await rpc("files.cleanup.status", { token: batch.token }); return result({ batch }, "completed"); } };
  vm.createContext(sandbox); vm.runInContext(code + ";globalThis.Subject=Subject", sandbox);
  const subject = new sandbox.Subject(); Object.assign(subject, { client: pending.client, projectContextIsCurrent: () => true,
    context: { globalState: { update: async (key, value) => stateWrites.push({ key, value }) } }, scopeCleanupRecordPrefix: () => "scope:",
    completeTrackedScopeCleanup: async (_root, rpc, batch) => { await rpc("files.cleanup.execute", { token: batch.token }); return result({ batch }, "completed"); } });
  const answer = await subject.resumeSyncScopeBatchReview("root", [], pending, () => {});
  assert.deepEqual(calls, ["files.cleanup.status:old", "files.cleanup.execute:next"]);
  assert.deepEqual(stateWrites.map(write => write.key), ["scope:old"]); assert.equal(map.size, 0); assert.equal(answer.completed.length, 2);
});

test("continued observation retains nonzero exit and compacts the settled request", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function find(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "resumeSyncScopeBatchReview") method = node.getText(tree); ts.forEachChild(node, find); }
  find(tree); assert.ok(method);
  const rows = [row("old", "same", "unknown")], writes = [], map = new Map();
  rows[0].endpoint = "local"; Object.assign(rows[0].batch, { digest: "d", node: { kind: "local" } });
  const pending = { key: "selection", ownerMap: map, context: {}, client: {}, identity: {}, rows,
    work: [{ path: "old", endpointIds: ["local"] }], priorErrors: [] }; map.set(pending.key, pending);
  const sandbox = { continueReviewedScopeBatches, workspaceRoot: () => "root", UiCommandCancelled: Error, errorMessage: error => error.message,
    completeConfirmedScopeDeletion: async () => [{ relativePath: "old", state: "failed", verifiedAbsent: true, backendOperationId: "op",
      executorFailure: { code: "FAILED", exitCode: 7 }, error: "exit 7" }] };
  vm.createContext(sandbox); vm.runInContext(ts.transpile(`class Subject { ${method} }; globalThis.Subject=Subject;`, { target: ts.ScriptTarget.ES2022 }), sandbox);
  const host = new sandbox.Subject(); Object.assign(host, { client: pending.client, projectContextIsCurrent: () => true,
    context: { globalState: { update: async (_key, value) => writes.push(value) } }, scopeCleanupRecordPrefix: () => "scope:",
    reportScopeCleanupFailure: () => "", revokeScopeReviewOnError: async (_identity, error) => { throw error; } });
  const answer = await host.resumeSyncScopeBatchReview("root", [], pending, () => {});
  assert.equal(writes[0].state, "failed"); assert.equal(writes[0].executorFailure.exitCode, 7); assert.equal(writes[0].paths, undefined);
  assert.match(answer.errors.join(" "), /exit 7/); assert.equal(map.size, 0);
});

test("the original batch button resumes the frozen unsent group without replaying the first", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true), methods = {};
  function find(node) { if (ts.isMethodDeclaration(node) && ["runSyncScopeTreeBatch", "resumeSyncScopeBatchReview"].includes(node.name?.getText(tree))) methods[node.name.getText(tree)] = node.getText(tree); ts.forEachChild(node, find); }
  find(tree); assert.equal(Object.keys(methods).length, 2);
  const code = ts.transpileModule(`class Subject { ${methods.runSyncScopeTreeBatch} ${methods.resumeSyncScopeBatchReview} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [], files = ["a", "b"].map(name => ({ path: name, directory: false, locations: ["local"] }));
  const batches = files.map(file => ({ token: file.path, digest: "d", node: { kind: "local", root: "root" }, rootIdentity: {}, consumerRoot: "root",
    rows: [{ relativePath: file.path, type: "file", directory: false, missing: false }] }));
  let choice = 0;
  const sandbox = { path, continueReviewedScopeBatches, reviewedBackendQueue: require("../../src/features/SyncScopeDelete.ts").reviewedBackendQueue,
    workspaceRoot: () => "root", UiCommandCancelled: Error, errorMessage: error => error.message,
    vscode: { window: { showQuickPick: async options => ++choice === 1 ? { endpointIds: ["local"] } : options[0], showWarningMessage: async () => {} },
      workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }) }, Uri: { file: value => value } },
    ConfigurationSettings_1: { explicitConfigurationValue: (_config, _key, fallback) => fallback }, isLocalCodeOwnedPath: () => false,
    expandSyncScopeBatchSelection: async () => files, scopeInventoryPathAllowed: () => true, isUnderMachineStatePrefixes: () => false,
    previewConfirmedScopeDeletion: async () => batches, observeMissingScopeRows: async () => [], needsNativeCleanupReview: () => true,
    reviewBranchCleanupBatches: async (_rpc, _batches, _refs, _aliases, _rejected, groups, identity) => { groups([["a", "b"]]); identity({ token: "a", digest: "d", consumerRoot: "root", reviewId: "a".repeat(32) }); return true; },
    guardCleanupSftpCall: async (_host, _root, method, params) => { calls.push(method + ":" + params.token); return {}; },
    completeConfirmedScopeDeletion: async (rpc, batch, _report, options) => { assert.equal(options.observeOnly, true); await rpc("files.cleanup.status", { token: batch.token }); return result({ batch }, "completed"); } };
  vm.createContext(sandbox); vm.runInContext(code + ";globalThis.Subject=Subject", sandbox);
  const subject = new sandbox.Subject(); Object.assign(subject, { client: {}, context: { globalState: { update: async () => {} } },
    captureProjectContext: () => ({}), projectContextIsCurrent: () => true, codeSyncWarmProofs: { clear() {} },
    createSyncScopeBatchIndex: () => ({ list: async () => [], dispose() {} }), localMachineStateGuard: () => ({ prefixes: [], unknown: false }),
    updateSyncScopeHolds: async () => {}, scopeCleanupRecordPrefix: () => "scope:",
    revokeScopeReviewOnError: async (_identity, error) => { throw error; },
    completeTrackedScopeCleanup: async (_root, rpc, batch) => { await rpc("files.cleanup.execute", { token: batch.token }); return result({ batch }, batch.token === "a" ? "unknown" : "completed"); } });
  const args = ["root", [], true, "delete", ["a", "b"], [], () => {}, []];
  const first = await subject.runSyncScopeTreeBatch(...args); assert.equal(first.pendingContinuation, true);
  const second = await subject.runSyncScopeTreeBatch(...args); assert.equal(second.pendingContinuation, false);
  assert.deepEqual(calls, ["files.cleanup.execute:a", "files.cleanup.status:a", "files.cleanup.execute:b"]);
});

test("all-worker deletion continues an unsent group only after observing the original", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true), methods = {};
  function find(node) { if (ts.isMethodDeclaration(node) && ["removeSyncScopePathFromAllWorkers", "resumeSyncScopeBatchReview"].includes(node.name?.getText(tree))) methods[node.name.getText(tree)] = node.getText(tree); ts.forEachChild(node, find); }
  find(tree); assert.equal(Object.keys(methods).length, 2);
  const code = ts.transpileModule(`class Subject { ${methods.removeSyncScopePathFromAllWorkers} ${methods.resumeSyncScopeBatchReview} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [], targets = ["a", "b"].map(id => ({ id, host: id, user: "u", port: 22, remotePath: "/p" }));
  const sandbox = { continueReviewedScopeBatches, reviewedBackendQueue: require("../../src/features/SyncScopeDelete.ts").reviewedBackendQueue,
    workspaceRoot: () => "root", UiCommandCancelled: Error, errorMessage: error => error.message, safeSyncPath() {},
    vscode: { window: { showQuickPick: async () => ({ value: "continue" }), showWarningMessage: async () => {} },
      workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }) }, Uri: { file: value => value } },
    ConfigurationSettings_1: { explicitConfigurationValue: (_config, _key, fallback) => fallback }, isLocalCodeOwnedPath: () => false,
    scopeInventoryPathAllowed: () => true, isUnderMachineStatePrefixes: () => false, needsNativeCleanupReview: () => true,
    previewConfirmedScopeDeletion: async (_rpc, node) => [{ token: node.id, digest: "d", node, rootIdentity: {}, consumerRoot: "root",
      rows: [{ relativePath: "out", type: "file", directory: false, missing: false }] }],
    reviewBranchCleanupBatches: async (_rpc, _batches, _refs, _aliases, _rejected, groups, identity) => { groups([["a", "b"]]); identity({ token: "a", digest: "d", consumerRoot: "root", reviewId: "a".repeat(32) }); return true; },
    guardCleanupSftpCall: async (_host, _root, method, params) => { calls.push(method + ":" + params.token); return {}; },
    completeConfirmedScopeDeletion: async (rpc, batch, _report, options) => { assert.equal(options.observeOnly, true); await rpc("files.cleanup.status", { token: batch.token }); return [{ relativePath: "out", state: "completed" }]; } };
  vm.createContext(sandbox); vm.runInContext(code + ";globalThis.Subject=Subject", sandbox);
  const subject = new sandbox.Subject(); Object.assign(subject, { client: {}, context: { globalState: { update: async () => {} } },
    captureProjectContext: () => ({}), projectContextIsCurrent: () => true, codeSyncWarmProofs: { clear() {} },
    targetRootGuard: () => ({ prefixes: [], unknown: false }), sftpServerOptions: target => target, updateSyncScopeHolds: async () => {}, scopeCleanupRecordPrefix: () => "scope:",
    completeTrackedScopeCleanup: async (_root, rpc, batch) => { await rpc("files.cleanup.execute", { token: batch.token }); return [{ relativePath: "out", state: batch.token === "a" ? "unknown" : "completed" }]; } });
  const args = ["root", targets, "out", false, () => {}];
  const first = await subject.removeSyncScopePathFromAllWorkers(...args); assert.equal(first.pendingContinuation, true);
  const second = await subject.removeSyncScopePathFromAllWorkers(...args); assert.equal(second.pendingContinuation, false);
  assert.deepEqual(calls, ["files.cleanup.execute:a", "files.cleanup.status:a", "files.cleanup.execute:b"]);
});
