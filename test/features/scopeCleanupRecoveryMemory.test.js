"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");

test("branch status exposes each current query error without replaying or persisting it", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); })(ast);
  const calls = [], saved = [], run = { state: "unknown", batches: [
    { token: "a", digest: "d", consumerRoot: "/local", node: { id: "one" } },
    { token: "b", digest: "d", consumerRoot: "/local", node: { id: "two" } }], attempted: new Set(["a", "b"]),
    unsent: new Set(), references: [{ state: "unknown", kind: "local", frozen: {} }], failures: [], executionFailures: [] };
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", errorMessage: error => error.message,
    BranchReferenceRemoval: { observeBranchReference: async () => { throw Error("ref offline"); } } };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;",
    { target: ts.ScriptTarget.ES2022 }), context);
  const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", run]]);
  host.context = { globalState: { update: async (_key, value) => saved.push(value) } };
  host.simpleSftpApiCall = async (name, params) => { calls.push(name); if (params.token === "a") throw Error("offline");
    return { statusQueryError: "query denied" }; };
  const result = await host.recheckBranchRemoval("id");
  assert.equal(result.state, "unknown"); assert.match(result.message, /a.*one.*offline/);
  assert.match(result.message, /b.*two.*query denied/); assert.match(result.message, /local.*ref offline/);
  assert.deepEqual(calls, ["files.cleanup.status", "files.cleanup.status"]);
  assert.equal(JSON.stringify(saved).includes("query denied"), false); assert.deepEqual(run.executionFailures, []);
});

test("recovery reobserves the original paths after a recorded executor exit", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "inspectScopeCleanupRecords") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  let presence = "unknown", message = "";
  const rootIdentity = { path: "/root" }, state = new Map(), token = "token", digest = "digest";
  const saved = { token, digest, rootIdentity, endpoint: "local", kind: "local", requestedRoot: "/root",
    paths: ["out"], rows: [{ relativePath: "out", type: "directory" }], indexes: [0], state: "unknown" };
  const status = { token, digest, rootIdentity, operationId: "op", finalized: true, batchExecuting: false,
    batchReceipt: { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 } };
  const context = { Promise, Array, Number, String, JSON, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    workspaceRoot: () => "/root", endedCleanup: () => true, errorMessage: error => String(error.message || error),
    guardCleanupSftpCall: async () => status,
    observeMissingScopeRows: async (_rpc, batch) => batch.rows.map(row => ({ relativePath: row.relativePath,
      state: presence === "gone" ? "completed" : "failed", ...(presence === "changed" ? { observedPresent: true } : {}) })),
    vscode: { window: { showWarningMessage: value => { message = value; }, showInformationMessage: value => { message = value; } } } };
  vm.createContext(context);
  vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;",
    { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None }), context);
  const host = new context.Fixture();
  host.context = { globalState: { get: key => state.get(key), update: async (key, value) => state.set(key, value) } };
  host.scopeCleanupRecordPrefix = () => "scope:"; host.captureProjectContext = () => ({});
  host.projectContextIsCurrent = () => true; host.client = {}; host.reportScopeCleanupFailure = () => "";
  state.set("scope:token", saved);
  await host.inspectScopeCleanupRecords("/root", ["scope:token"]);
  assert.equal(state.get("scope:token").state, "unknown"); assert.match(message, /未重发/);
  presence = "changed";
  await host.inspectScopeCleanupRecords("/root", ["scope:token"]);
  assert.equal(state.get("scope:token").state, "failed"); assert.match(message, /重新预览/);
  state.set("scope:token", saved); presence = "gone";
  await host.inspectScopeCleanupRecords("/root", ["scope:token"]);
  assert.equal(state.get("scope:token").state, "completed"); assert.equal(state.get("scope:token").rows, undefined);
  state.set("scope:token", saved); status.targetChanged = true;
  await host.inspectScopeCleanupRecords("/root", ["scope:token"]);
  assert.equal(state.get("scope:token").state, "failed"); assert.equal(state.get("scope:token").executorExitCode, 0);
  state.set("scope:token", saved); status.statusQueryError = "SETTLEMENT_UNKNOWN";
  await host.inspectScopeCleanupRecords("/root", ["scope:token"]);
  assert.equal(state.get("scope:token").state, "unknown"); assert.match(message, /未重发/);
});

test("code cleanup recovery rechecks frozen SSH and current paths before releasing its fence", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recoverManagedCodeCleanups") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const binding = { alias: "worker", requestedUser: "u", requestedPort: 22 }, rootIdentity = { path: "/project" };
  const saved = { token: "token", digest: "digest", rootIdentity, kind: "remote", endpoint: "w", requestedRoot: "/project", sshBinding: binding,
    paths: ["old.py"], rows: [{ relativePath: "old.py", type: "file" }], indexes: [0], state: "unknown" };
  const state = new Map(), status = { token: "token", digest: "digest", rootIdentity, operationId: "op", finalized: true, batchExecuting: false,
    batchReceipt: { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 } };
  let presence = "unknown", statusParams, observedBinding;
  const context = { Promise, Array, Number, String, JSON, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    endedCleanup: () => true, guardCleanupSftpCall: async () => ({}),
    observeMissingScopeRows: async (_rpc, batch) => { observedBinding = batch.recoverySshBinding; return batch.rows.map(row => ({
      relativePath: row.relativePath, state: presence === "gone" ? "completed" : "failed", ...(presence === "changed" ? { observedPresent: true } : {}) })); } };
  vm.createContext(context);
  vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;",
    { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None }), context);
  const host = new context.Fixture();
  host.context = { globalState: { keys: () => [...state.keys()], get: key => state.get(key), update: async (key, value) => state.set(key, value) } };
  host.managedCodeCleanupPrefix = () => "code:"; host.managedCodeCleanupAffectsScope = () => true;
  host.simpleSftpApiCall = async (_method, params) => { statusParams = params; return status; };
  host.reportScopeCleanupFailure = () => "";
  const recover = () => host.recoverManagedCodeCleanups("/local", { id: "w" }, () => {}, [], [], {});
  state.set("code:token", { ...saved });
  await assert.rejects(recover(), /状态未知/); assert.equal(state.get("code:token").state, "unknown");
  assert.equal(statusParams.expectedSshBinding, binding); assert.equal(observedBinding, binding);
  presence = "changed"; await assert.rejects(recover(), /重新预览/); assert.equal(state.get("code:token").state, "failed");
  state.set("code:token", { ...saved }); presence = "gone"; await recover();
  assert.equal(state.get("code:token").state, "completed"); assert.equal(state.get("code:token").rows, undefined);
  state.set("code:token", { ...saved }); status.targetChanged = true;
  await assert.rejects(recover(), /重新预览/); assert.equal(state.get("code:token").state, "failed"); assert.equal(state.get("code:token").executorExitCode, 0);
  state.set("code:token", { ...saved }); status.statusQueryError = "SETTLEMENT_UNKNOWN";
  await assert.rejects(recover(), /终态未核实/); assert.equal(state.get("code:token").state, "unknown");
  delete status.targetChanged; delete status.statusQueryError;
  state.set("code:token", { ...saved });
  status.batchExecutorFailed = { code: "FAILED", exitCode: 7, endProof: "remote_window_exit" };
  status.batchReceipt.exitCode = 7;
  await assert.rejects(recover(), /执行器报告异常/);
  assert.equal(state.get("code:token").state, "failed"); assert.equal(state.get("code:token").executorFailure.exitCode, 7);
  delete status.batchExecutorFailed; status.batchReceipt.exitCode = 0;
  state.set("code:token", { ...saved, operationId: "op", executorFailure: { code: "FAILED", exitCode: 7 }, failureLogError: true });
  await assert.rejects(recover(), /执行器报告异常/);
  assert.equal(state.get("code:token").state, "failed"); assert.equal(state.get("code:token").executorFailure.exitCode, 7);
  assert.equal(state.get("code:token").failureLogError, true);
  state.set("code:token", { ...saved, rows: undefined });
  await assert.rejects(recover(), /缺少原 SSH 或路径类型/); assert.equal(state.get("code:token").state, "unknown");
  state.set("code:token", { ...saved }); presence = "changed";
  Object.assign(status, { finalized: false, states: ["unknown"], targets: [{ relativePath: "old.py" }],
    observations: [{ status: "present", state: "unknown" }], batchExecutorFailed: { code: "FAILED", exitCode: 7, endProof: "remote_window_exit" } });
  await assert.rejects(recover(), /重新预览/);
  assert.equal(state.get("code:token").state, "failed"); assert.equal(state.get("code:token").executorFailure.exitCode, 7);
});

test("managed code settlement preserves failures and changed paths", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "settleManagedCodeOutcomes") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Array, Number, String }; vm.createContext(context);
  vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const state = new Map(), host = new context.Fixture();
  host.context = { globalState: { update: async (key, value) => state.set(key, value) } }; host.reportScopeCleanupFailure = () => "";
  const saved = { token: "t", digest: "d", paths: ["a"], rows: [{ relativePath: "a", type: "file" }] };
  const target = { id: "w" }, changed = { relativePath: "a", state: "failed", verifiedAbsent: true, executorEnded: true, executorExitCode: 0, backendOperationId: "op" };
  await host.settleManagedCodeOutcomes(target, "key", saved, [changed], true);
  assert.equal(state.get("key").state, "failed"); assert.equal(state.get("key").executorExitCode, 0);
  const failure = { relativePath: "a", state: "failed", verifiedAbsent: true, backendOperationId: "op", executorFailure: { code: "FAILED", exitCode: 7 } };
  await host.settleManagedCodeOutcomes(target, "key", saved, [failure], true);
  assert.equal(state.get("key").state, "failed"); assert.equal(state.get("key").executorFailure.exitCode, 7);
  await host.settleManagedCodeOutcomes(target, "key", { ...saved, paths: ["a", "b"], rows: [...saved.rows, { relativePath: "b", type: "file" }] }, [changed, { relativePath: "b", state: "unknown" }], true);
  assert.equal(state.get("key").state, "unknown"); assert.ok(state.get("key").paths.includes("a"));
  await host.settleManagedCodeOutcomes(target, "key", { ...saved, operationId: "op", executorFailure: { code: "FAILED", exitCode: 7 } }, [{ relativePath: "a", state: "completed" }], true);
  assert.equal(state.get("key").state, "failed"); assert.equal(state.get("key").executorFailure.exitCode, 7);
});

test("tracked cleanup keeps a changed path while another path is unknown", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "completeTrackedScopeCleanup") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const changed = { relativePath: "a", state: "failed", verifiedAbsent: true, executorEnded: true, executorExitCode: 0, backendOperationId: "op" };
  const context = { Array, Number, Boolean, String, completeConfirmedScopeDeletion: async rpc => {
    await rpc("files.cleanup.execute", {}); return [changed, { relativePath: "b", state: "unknown" }]; } };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const state = new Map(), host = new context.Fixture(); host.context = { globalState: { update: async (key, value) => state.set(key, value) } };
  host.scopeCleanupRecordPrefix = () => "scope:"; host.reportScopeCleanupFailure = () => "";
  const batch = { token: "t", digest: "d", rootIdentity: {}, node: { kind: "local", root: "/p" },
    rows: [{ relativePath: "a", type: "file" }, { relativePath: "b", type: "file" }] };
  await host.completeTrackedScopeCleanup("/root", async () => ({}), batch, () => {}, true);
  assert.equal(state.get("scope:t").state, "unknown"); assert.ok(state.get("scope:t").paths.includes("a"));
});

test("branch recovery does not infer an unsent request from a missing attempted flag", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const batch = { token: "token", digest: "digest", consumerRoot: "/local" }, state = new Map();
  let notStarted = false;
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    workspaceRoot: () => "/local", endedCleanup: () => false, BranchReferenceRemoval: {} };
  vm.createContext(context);
  vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;",
    { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None }), context);
  const host = new context.Fixture(); host.branchRemovalRuns = new Map();
  host.context = { globalState: { get: key => state.get(key), update: async (key, value) => state.set(key, value) } };
  host.simpleSftpApiCall = async () => ({ token: "token", digest: "digest", batchExecuting: false, states: ["pending"],
    ...(notStarted ? { notStarted: true } : {}) });
  state.set("branchRemoval.request.id", { state: "unknown", batches: [batch], attempted: [], references: [] });
  assert.equal((await host.recheckBranchRemoval("id")).state, "unknown");
  assert.equal(state.get("branchRemoval.request.id").batches.length, 1);
  notStarted = true;
  assert.equal((await host.recheckBranchRemoval("id")).state, "settled");
});

test("branch status observes sent requests and exposes explicitly unsent groups for user continuation", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  let gone = false; const calls = [], state = new Map();
  const sent = { token: "old", digest: "d", consumerRoot: "/local", node: { kind: "remote" }, rootIdentity: { path: "/p" }, rows: [{ relativePath: "old", type: "directory" }] };
  const unsent = { token: "next", digest: "d", consumerRoot: "/local", node: { kind: "remote" }, rootIdentity: { path: "/p" }, rows: [{ relativePath: "next", type: "directory" }] };
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    workspaceRoot: () => "/local", endedCleanup: () => true, BranchReferenceRemoval: {}, errorMessage: error => String(error.message || error),
    observeMissingScopeRows: async (_rpc, batch) => batch.rows.map(row => ({ relativePath: row.relativePath, state: gone ? "completed" : "unknown" })) };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const run = { state: "unknown", batches: [sent, unsent], attempted: new Set(["old"]), unsent: new Set(["next"]), failedBackends: new Set(),
    reviewedBackendByToken: new Map([["old", "same"], ["next", "same"]]), references: [], failures: [], executionFailures: [], continueReviewed: async () => { throw Error("status must not send"); } };
  const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", run]]);
  host.context = { globalState: { update: async (key, value) => state.set(key, value) } };
  host.simpleSftpApiCall = async (method, params) => { calls.push(method + ":" + params.token); return { token: "old", digest: "d", finalized: true,
    batchExecuting: false, operationId: "op", node: sent.node, rootIdentity: sent.rootIdentity }; };
  assert.equal((await host.recheckBranchRemoval("id")).state, "unknown");
  gone = true; assert.equal((await host.recheckBranchRemoval("id")).state, "continuable");
  assert.deepEqual(calls, ["files.cleanup.status:old", "files.cleanup.status:old"]); assert.equal(run.unsent.has("next"), true);
});

test("branch status keeps the original request unknown when final settlement fails", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const batch = { token: "old", digest: "d", consumerRoot: "/local", node: { kind: "remote" }, rootIdentity: { path: "/p" }, rows: [{ relativePath: "old", type: "directory" }] };
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    workspaceRoot: () => "/local", endedCleanup: () => true, BranchReferenceRemoval: {}, errorMessage: error => String(error.message || error),
    observeMissingScopeRows: async () => { throw Error("unsettled request must not be consumed"); } };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const run = { state: "unknown", batches: [batch], attempted: new Set(["old"]), unsent: new Set(), references: [], failures: [], executionFailures: [] };
  const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", run]]);
  host.context = { globalState: { update: async () => {} } };
  const calls = [];
  host.simpleSftpApiCall = async (method, params) => { calls.push(method); const base = { token: "old", digest: "d", operationId: "op", rootIdentity: batch.rootIdentity, batchExecuting: false };
    return params.finalizeCompleted ? { ...base, finalized: true, statusQueryError: "SETTLEMENT_UNKNOWN" }
      : { ...base, targets: [{}], observations: [{ state: "completed", status: "gone" }], states: ["completed"] }; };
  assert.equal((await host.recheckBranchRemoval("id")).state, "unknown");
  assert.deepEqual(calls, ["files.cleanup.status", "files.cleanup.status"]); assert.equal(run.batches.length, 1);
});

test("branch continuation is sent only after the user selects the original review action", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "previewBranchRemovalFromUi") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  let choice = "取消", sends = 0;
  const context = { stringField: value => value.branchProjectId, vscode: { window: { showInformationMessage: async () => choice } } };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const host = new context.Fixture(); host.recheckBranchRemoval = async () => ({ state: "continuable", message: "original review" });
  host.branchRemovalRuns = new Map([["id", { continueReviewed: async () => { sends++; } }]]);
  await host.previewBranchRemovalFromUi({ branchProjectId: "id" }); assert.equal(sends, 0);
  choice = "继续原审核"; await host.previewBranchRemovalFromUi({ branchProjectId: "id" }); assert.equal(sends, 1);
});

test("a confirmed nonzero branch executor requires re-review of the unsent same-backend group", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", errorMessage: error => error.message,
    isDeepStrictEqual: require("node:util").isDeepStrictEqual, endedCleanup: () => true, BranchReferenceRemoval: {} };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  let cancelled = 0, sent = 0;
  const sentBatch = { token: "old", digest: "d", consumerRoot: "/local", node: { kind: "remote" } }, next = { token: "next", digest: "d", consumerRoot: "/local" };
  const run = { state: "unknown", batches: [sentBatch, next], attempted: new Set(["old"]), unsent: new Set(["next"]), failedBackends: new Set(),
    reviewedBackendByToken: new Map([["old", "same"], ["next", "same"]]), references: [], failures: [], executionFailures: [],
    continueReviewed: async () => { sent++; }, cancelReviewed: async error => { cancelled++; throw error; } };
  const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", run]]); host.reportScopeCleanupFailure = () => "";
  host.context = { globalState: { update: async () => {} } };
  host.simpleSftpApiCall = async () => ({ token: "old", digest: "d", batchExecuting: false, finalized: true, operationId: "op",
    node: sentBatch.node, batchExecutorFailed: { code: "FAILED", exitCode: 7, endProof: "remote_window_exit" } });
  const answer = await host.recheckBranchRemoval("id");
  assert.equal(answer.state, "settled"); assert.equal(cancelled, 1); assert.equal(sent, 0); assert.equal(answer.executionFailures[0].pathsAbsent, false);
});

test("two branch status requests cannot concurrently settle the same request", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    endedCleanup: () => false, BranchReferenceRemoval: {} };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  let release, entered; const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", { state: "unknown", batches: [{ token: "t", digest: "d", consumerRoot: "/local" }],
    attempted: new Set(["t"]), unsent: new Set(), references: [], failures: [], executionFailures: [] }]]);
  host.context = { globalState: { update: async () => {} } };
  host.simpleSftpApiCall = async () => { entered(); await gate; return { token: "t", digest: "d", batchExecuting: false, states: ["pending"], notStarted: true }; };
  const first = host.recheckBranchRemoval("id"); await Promise.race([started, first.then(() => { throw Error("query ended before gate"); })]);
  const second = await host.recheckBranchRemoval("id"); assert.match(second.message, /正在查询/);
  release(); assert.equal((await first).state, "settled");
});

test("a changed branch context revokes the original review and retains the unknown request", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    endedCleanup: () => false, BranchReferenceRemoval: {}, errorMessage: error => error.message };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  let cancelled = 0;
  const run = { state: "unknown", batches: [{ token: "old", digest: "d", consumerRoot: "/local" }, { token: "next", digest: "d", consumerRoot: "/local" }],
    attempted: new Set(["old"]), unsent: new Set(["next"]), failedBackends: new Set(), reviewedBackendByToken: new Map([["old", "same"], ["next", "same"]]),
    references: [], failures: [], executionFailures: [], assertCurrent: () => { throw Error("context changed"); }, continueReviewed: async () => { throw Error("unexpected send"); },
    cancelReviewed: async error => { cancelled++; throw error; } };
  const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", run]]); host.context = { globalState: { update: async () => {} } };
  host.simpleSftpApiCall = async () => ({ token: "old", digest: "d", batchExecuting: true });
  assert.equal((await host.recheckBranchRemoval("id")).state, "unknown"); assert.equal(cancelled, 1);
  assert.equal(run.continueReviewed, undefined); assert.equal(run.attempted.has("old"), true); assert.equal(run.unsent.has("next"), true);
});

test("a reappeared branch path retains registration and requires a fresh review", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    endedCleanup: () => true, BranchReferenceRemoval: {}, errorMessage: error => error.message };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  let forgotten = 0;
  const run = { state: "unknown", batches: [], attempted: new Set(), unsent: new Set(), references: [], failures: [], executionFailures: [],
    fullSelection: { branch: { id: "id" }, ancestor: { id: "a" }, local: {}, remote: [] } };
  const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", run]]); host.context = { globalState: { update: async () => {} } };
  host.branchProjectService = () => ({ registeredBranchFresh: () => ({}), forgetBranchIfMatching: async () => { forgotten++; } });
  host.verifyBranchRemovalFullSelection = async () => { throw Object.assign(Error("reappeared"), { code: "BRANCH_TARGET_PRESENT" }); };
  const answer = await host.recheckBranchRemoval("id");
  assert.equal(answer.state, "settled"); assert.match(answer.message, /重新预览/); assert.equal(forgotten, 0);
});

test("reloaded full selection settles only after the last original request and current paths are checked", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    endedCleanup: () => true, BranchReferenceRemoval: {}, errorMessage: error => error.message };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const state = new Map(), fullSelection = { branch: { id: "id" }, ancestor: { id: "a" }, local: {}, remote: [{ id: "previously-missing" }] };
  let ended = false, forget = 0, verified = 0, registered = true;
  const host = new context.Fixture(); host.branchRemovalRuns = new Map();
  host.context = { globalState: { get: key => state.get(key), update: async (key, value) => state.set(key, value) } };
  host.simpleSftpApiCall = async () => ({ token: "last", digest: "d", batchExecuting: !ended, finalized: ended, operationId: "op" });
  host.branchProjectService = () => ({ registeredBranchFresh: () => registered, forgetBranchIfMatching: async fact => { assert.equal(fact, fullSelection); forget++; registered = false; } });
  host.verifyBranchRemovalFullSelection = async (_id, fact) => { assert.equal(fact, fullSelection); verified++; };
  host.scheduleBranchProjectsVerify = () => {}; host.refreshUnifiedDispatchPolicyAfterRegistryChange = () => {};
  state.set("branchRemoval.request.id", { state: "unknown", batches: [{ token: "last", digest: "d", consumerRoot: "/local" }], attempted: ["last"], references: [], fullSelection });
  assert.equal((await host.recheckBranchRemoval("id")).state, "unknown"); assert.equal(forget, 0);
  ended = true;
  // Older compact receipts without path evidence cannot authorize settlement.
  assert.equal((await host.recheckBranchRemoval("id")).state, "unknown"); assert.equal(verified, 0);
  host.simpleSftpApiCall = async () => ({ token: "last", digest: "d", batchExecuting: false, states: [], notStarted: true });
  const result = await host.recheckBranchRemoval("id");
  assert.equal(result.removed, true); assert.equal(verified, 1); assert.equal(forget, 1);
});

test("registry removal survives a later workflow-record write failure without replay", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    endedCleanup: () => true, BranchReferenceRemoval: {}, errorMessage: error => error.message };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const fullSelection = { branch: { id: "id" }, ancestor: { id: "a" }, local: {}, remote: [] };
  const saved = { state: "unknown", batches: [], attempted: [], references: [], fullSelection }; let registered = true, writes = 0, sends = 0;
  const host = new context.Fixture(); host.branchRemovalRuns = new Map();
  host.context = { globalState: { get: () => saved, update: async () => { if (++writes === 2) throw Error("record write failed"); } } };
  host.branchProjectService = () => ({ registeredBranchFresh: () => registered, forgetBranchIfMatching: async () => { registered = false; } });
  host.verifyBranchRemovalFullSelection = async () => {}; host.scheduleBranchProjectsVerify = () => {}; host.refreshUnifiedDispatchPolicyAfterRegistryChange = () => {};
  host.simpleSftpApiCall = async () => { sends++; throw Error("must not send"); };
  await assert.rejects(host.recheckBranchRemoval("id"), /record write failed/);
  assert.equal(registered, false); assert.equal(sends, 0);
  const result = await host.recheckBranchRemoval("id"); assert.equal(result.removed, true); assert.equal(sends, 0);
});

test("a replaced branch path after zero exit settles the old request but preserves registration", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckBranchRemoval") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { Promise, Array, Set, Boolean, Number, String, mcpInvocation: { getStore: () => undefined }, workspaceRoot: () => "/local", isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    endedCleanup: () => true, BranchReferenceRemoval: {}, errorMessage: error => error.message,
    observeMissingScopeRows: async () => [{ state: "failed", observedPresent: true }] };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const batch = { token: "t", digest: "d", consumerRoot: "/local", node: { kind: "remote" }, rootIdentity: {}, rows: [{ relativePath: "branch", type: "directory" }] };
  const run = { state: "unknown", batches: [batch], attempted: new Set(["t"]), unsent: new Set(), references: [], failures: [], executionFailures: [],
    fullSelection: { branch: { id: "id" }, ancestor: { id: "a" }, local: {}, remote: [] } };
  let forgotten = 0, calls = 0; const host = new context.Fixture(); host.branchRemovalRuns = new Map([["id", run]]);
  host.context = { globalState: { update: async () => {} } }; host.branchProjectService = () => ({ forgetBranchIfMatching: async () => { forgotten++; } });
  host.simpleSftpApiCall = async () => { calls++; return { token: "t", digest: "d", finalized: true, batchExecuting: false, operationId: "op", node: batch.node }; };
  const result = await host.recheckBranchRemoval("id");
  assert.equal(result.state, "settled"); assert.equal(forgotten, 0); assert.equal(calls, 1); assert.equal(result.executionFailures.length, 0);
  context.observeMissingScopeRows = async () => [{ state: "completed" }];
  host.branchRemovalRuns.set("id", { ...run, state: "unknown", batches: [batch], attempted: new Set(["t"]), changedAfterExit: false });
  host.simpleSftpApiCall = async () => ({ token: "t", digest: "d", finalized: true, targetChanged: true, batchExecuting: false, operationId: "op", node: batch.node });
  const absent = await host.recheckBranchRemoval("id");
  assert.equal(absent.state, "settled"); assert.equal(forgotten, 0);
});
