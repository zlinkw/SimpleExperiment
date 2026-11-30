"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/PlanCleanupPanel.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

test("cancel aborts an in-flight review even when an operation already exists", async () => {
  let listener, release, entered, signal; const replies = [], cancelled = [], errors = [];
  const reached = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const panel = { webview: { onDidReceiveMessage(fn) { listener = fn; return { dispose() {} }; },
    async postMessage(value) { replies.push(value); } }, onDidDispose() {} };
  const vscode = { ViewColumn: { Active: 1 }, workspace: { workspaceFolders: [{ uri: { fsPath: "C:/project" } }],
    onDidChangeWorkspaceFolders: () => ({ dispose() {} }) }, window: { createWebviewPanel: () => panel, showErrorMessage: value => { errors.push(value); } } };
  const exports = {}, cleanup = { cleanupError: (code, message) => { throw Object.assign(Error(message || code), { code }); }, cleanupJobKey: () => "job" };
  vm.runInNewContext(compiled, { exports, AbortController, Promise, Object, Set, Error,
    require: name => name === "vscode" ? vscode : name === "node:crypto" ? require("node:crypto")
      : name === "../features/PlanCleanup" ? cleanup : (() => { throw Error("UNEXPECTED_REQUIRE:" + name); })() });
  const id = "a".repeat(48), preview = { token: id, digest: "d", action: "delete", confirmations: 1,
    scope: { planFile: "plan.yaml" }, rows: [{ node: { id: "local" }, disposition: "delete", absolutePath: "C:/project/file" }] };
  const operation = { id, preview, targets: {}, state: "ready" };
  const host = { status: async () => operation, service: { cancel: async value => { cancelled.push(value); return { ...operation, state: "paused" }; },
    confirm: async (_params, assertCurrent) => { signal = assertCurrent.signal; entered(); await gate; assertCurrent(); return operation; } } };
  await exports.openPlanCleanupPanel(host, "plan.yaml");
  await listener({ type: "status", operationId: id, requestId: "load" });
  const confirming = listener({ type: "confirm", phase: 2, requestId: "confirm" });
  await Promise.race([reached, confirming.then(() => { throw Error("confirm ended before review"); })]);
  await listener({ type: "cancel", requestId: "cancel" });
  assert.equal(signal.aborted, true); assert.deepEqual(cancelled, [id]);
  release(); await confirming;
  assert.match(replies.find(value => value.requestId === "confirm").message, /REVIEW_CANCELLED/);
  assert.ok(errors.length > 0);
});
