const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/PlanCleanupPanel.ts"), "utf8");
test("PLAN review tab hide and renderer reload do not replay mutation", () => {
  assert.match(source, /createWebviewPanel[^\n]+retainContextWhenHidden: true/);
  const restore = source.split('if (message.type === "restoreView") {')[1].split('} else if (message.type === "poll")')[0];
  assert.match(restore, /assertReviewOpen\(\);[\s\S]*host\.service\.list\(\)[\s\S]*assertReviewOpen\(\);/);
  assert.match(restore, /operation\.id !== operationId/);
  assert.match(restore, /assertScope\(operation\)/);
  assert.doesNotMatch(restore, /service\.(preview|confirm|cancel)|host\.(start|status)/);
  assert.match(source, /if\(restored\)\{[^\n]+send\('restoreView'\)\}else if\(initialOperationId\)/);
  assert.match(source, /panel\.onDidDispose\(async \(\) => \{\s*reviewClosed = true;\s*reviewAbort\.abort\(\);/);
  assert.match(source, /preview\.confirmations !== \(preview\.action === "delete" \? 2 : 1\)/);
});

const vm = require("node:vm");
const { stripTypeScriptTypes } = require("node:module");
function hostFixture() {
  const replies = [], writes = [];
  let handle, rejectRead = false, history;
  const panel = { onDidDispose() {}, webview: {
    onDidReceiveMessage(fn) { handle = fn; return { dispose() {} }; },
    async postMessage(message) { replies.push(message); return true; },
  } };
  const preview = {
    token: "a".repeat(48), registeredIsolationOperationId: "b".repeat(48),
    action: "delete", confirmations: 1, verifiedOnly: true, blockers: [],
    scope: { planFile: "fixture.yaml", authorizationMode: "confirmed_paths" },
    rows: [{ id: "fixture", node: { id: "fixture", root: "/synthetic" },
      absolutePath: "/synthetic/one", disposition: "delete" }],
  };
  const operation = { id: preview.token, preview, state: "ready", updatedAt: "snapshot", targets: {} };
  history = { id: operation.id, state: operation.state, updatedAt: operation.updatedAt };
  const vscode = { ViewColumn: { Active: 1 }, window: { createWebviewPanel: () => panel, showErrorMessage() {} },
    workspace: { workspaceFolders: [{ uri: { fsPath: "/fixture" } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) } };
  const mod = { exports: {} };
  const output = stripTypeScriptTypes(source)
    .replace('import * as vscode from "vscode";', 'const vscode = require("vscode");')
    .replace('import { randomBytes } from "node:crypto";', 'const { randomBytes } = require("node:crypto");')
    .replace(/import \{ cleanupError, cleanupJobKey,?\s*\} from "\.\.\/features\/PlanCleanup";/, 'const { cleanupError, cleanupJobKey } = require("../features/PlanCleanup");')
    .replace("export async function openPlanCleanupPanel(", "exports.openPlanCleanupPanel = async function openPlanCleanupPanel(");
  vm.runInNewContext(output, { exports: mod.exports, AbortController,
    require(name) {
      if (name === "vscode") return vscode;
      if (name === "node:crypto") return require(name);
      if (name === "../features/PlanCleanup") return {
        cleanupError(code) { throw Object.assign(new Error(code), { code }); }, cleanupJobKey: () => "",
      };
      throw Error(name);
    },
  });
  const host = { usesBranchHumanReview: false, status: async () => operation,
    isolatedReviewEvent: async (...args) => writes.push(args),
    service: { async list() { if (rejectRead) throw Error("read blocked"); return [history]; },
      preview() { writes.push("preview"); }, confirm() { writes.push("confirm"); }, cancel() { writes.push("cancel"); } } };
  return { panel, preview, operation, writes, closeRead() { rejectRead = true; },
    replaceHistory(value) { history = value; },
    async open() { await mod.exports.openPlanCleanupPanel(host, "fixture.yaml", operation.id, undefined, preview.registeredIsolationOperationId); },
    async send(message) { await handle(message); return replies.at(-1); },
  };
}

test("read-only restore rejects read failures, foreign identity and changed stage without auditing or replay", async () => {
  const f = hostFixture(); await f.open();
  assert.equal((await f.send({ type: "status", operationId: f.operation.id })).type, "operation");
  assert.equal((await f.send({ type: "restoreView", operationId: "c".repeat(48), phase: 2 })).type, "error");
  const restored = await f.send({ type: "restoreView" });
  assert.equal(restored.operation.id, f.operation.id);
  assert.equal(restored.operation.preview.confirmations, 1);
  assert.equal(restored.operation.preview.rows[0].absolutePath, "/synthetic/one");
  f.replaceHistory({ ...f.operation, updatedAt: "changed-phase" });
  assert.equal((await f.send({ type: "restoreView" })).type, "error");
  f.closeRead();
  assert.equal((await f.send({ type: "restoreView" })).type, "error");
  assert.deepEqual(f.writes, []);
});

test("renderer restore uses host mode, partial selection and phase without posting preview or confirmation", async () => {
  const f = hostFixture(); await f.open();
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", checked: false, style: {} });
    return elements.get(id);
  };
  const posted = [];
  let receive;
  const api = { getState: () => ({ initialized: true, history: f.operation.id }), setState() {},
    postMessage: m => posted.push(m) };
  // Render the general PLAN review: the isolated branch intentionally forces delete/non-partial.
  const script = f.panel.webview.html.match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)[1]
    .replace("const isolatedReview=true;", "const isolatedReview=false;");
  vm.runInNewContext(script, { acquireVsCodeApi: () => api, window: { addEventListener: (_, fn) => { receive = fn; } },
    document: { getElementById: element }, setInterval() {} });
  receive({ data: { type: "history", requestId: posted.at(-1).requestId, rows: [] } });
  receive({ data: { type: "restoredView", requestId: posted.at(-1).requestId, operation: f.operation } });
  assert.deepEqual(posted.map(m => m.type), ["history", "restoreView"]);
  assert.equal(element("action").value, "delete");
  assert.equal(element("partial").checked, true);
  assert.match(element("review").innerHTML, /\/synthetic\/one/);
  assert.match(element("confirm").textContent, /第二次确认/);
  assert.equal(element("execute").disabled, true);
});
