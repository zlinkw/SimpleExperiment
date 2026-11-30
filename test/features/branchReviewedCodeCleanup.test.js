"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
let recheck, reviewed;
(function visit(node) {
  if (ts.isBinaryExpression(node) && node.left.getText(tree) === "branch.cleanupRecheck") recheck = node.right.getText(tree);
  if (ts.isVariableDeclaration(node) && node.name.getText(tree) === "runReviewed") reviewed = node.initializer.getText(tree);
  ts.forEachChild(node, visit);
})(tree);
assert.ok(recheck && reviewed);
for (const scenario of ["finished", "cancelled", "workspace"]) test(`reviewed branch cleanup preserves its own boundary: ${scenario}`, async () => {
  let current = true, active = false, sends = 0, revocations = 0, uploads = 0;
  const controller = new AbortController(), state = new Map(), rootIdentity = { path: "/branch" }, binding = { alias: "worker" };
  const branch = { signal: controller.signal, sshBindings: { w: binding } }, reviewIdentity = { token: "old", digest: "digest", consumerRoot: "/main", reviewId: "a".repeat(32) };
  const host = { client: {}, projectContextIsCurrent: () => current, simpleSftpApiCall: async (method, _params, _timeout, _progress, _observation, guard) => {
    guard(); if (method === "files.cleanup.execute") { await branch.cleanupRecheck(binding); sends++; } return {}; },
    settleManagedCodeOutcomes: async () => {}, revokeScopeReviewOnError: async (identity, error) => { assert.equal(identity, reviewIdentity); revocations++; throw error; } };
  const sandbox = { branch, root: "/branch", cleanupOwner: {}, cleanupClient: host.client, cleanupRootIdentity: rootIdentity,
    WorkflowBinding: { probeWorkspace: () => rootIdentity }, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    SshTransportIdentity_1: { assertOpenSshBinding: async value => assert.equal(value, binding) },
    assertRetryRequestCurrent: () => {}, UiCommandCancelled: class extends Error {}, options: { assertCurrent: () => { if (!active) throw Error("submission ended"); } }, reviewIdentity,
    state: { update: async (key, value) => state.set(key, value) }, key: "key", saved: {}, sshBinding: binding,
    batch: {}, target: { id: "w" }, errorMessage: error => error.message,
    completeConfirmedScopeDeletion: async rpc => { await rpc("files.cleanup.execute", {}); return [{ state: "completed" }]; } };
  Object.assign(sandbox, host); vm.createContext(sandbox);
  const compile = text => ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInContext(compile(`branch.cleanupRecheck = ${recheck}; this.runReviewed = ${reviewed};`), sandbox);
  if (scenario === "cancelled") controller.abort(Error("explicit cancellation"));
  if (scenario === "workspace") current = false;
  assert.equal(active, false); // the submission has already ended
  if (scenario === "finished") { assert.equal(await sandbox.runReviewed(), true); assert.equal(sends, 1); }
  else { assert.equal(await sandbox.runReviewed(), false); assert.equal(sends, 0); assert.equal(revocations, 1); }
  assert.throws(() => { sandbox.options.assertCurrent(); uploads++; }, /submission ended/);
  assert.equal(uploads, 0);
});
