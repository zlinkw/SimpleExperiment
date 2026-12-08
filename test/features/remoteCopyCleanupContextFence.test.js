"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
let method;
function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "deleteSyncScopeRemoteCopy") method = node.getText(tree); ts.forEachChild(node, visit); }
visit(tree); assert.ok(method);
const compiled = ts.transpileModule(`class Subject { ${method} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

test("remote copy rejects changed context after native review and revokes its original identity", async () => {
  let generation = 1, sent = 0, revoked;
  const original = { token: "old", digest: "digest", consumerRoot: "root", reviewId: "a".repeat(32) };
  const sandbox = { workspaceRoot: () => "root", UiCommandCancelled: class extends Error {},
    scopeInventoryPathAllowed: () => true, isUnderMachineStatePrefixes: () => false,
    previewConfirmedScopeDeletion: async () => [{ rows: [{ missing: false }] }], needsNativeCleanupReview: () => true,
    reviewBranchCleanupBatches: async (_rpc, _batches, _refs, _aliases, _rejected, _groups, remember) => { remember(original); generation++; return true; },
    guardCleanupSftpCall: async () => { sent++; }, confirmSyncScopePaths: async () => { throw Error("unexpected review"); } };
  vm.createContext(sandbox); vm.runInContext(compiled + ";globalThis.Subject=Subject", sandbox);
  const subject = new sandbox.Subject(); Object.assign(subject, { client: {}, captureProjectContext: () => ({ generation }),
    projectContextIsCurrent: context => context.generation === generation, targetRootGuard: () => ({ prefixes: [] }),
    completeTrackedScopeCleanup: async () => { sent++; return []; },
    revokeScopeReviewOnError: async (identity, error) => { revoked = identity; throw error; } });
  await assert.rejects(subject.deleteSyncScopeRemoteCopy("root", "worker", {}, "data", true), /项目或连接已变化/);
  assert.equal(revoked, original); assert.equal(sent, 0);
});

test("local stale cleanup checks the original owner before sending", async () => {
  let cleanupMethod;
  function find(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "completeLocalStaleCleanup") cleanupMethod = node.getText(tree); ts.forEachChild(node, find); }
  find(tree); assert.ok(cleanupMethod);
  const code = ts.transpileModule(`class Subject { ${cleanupMethod} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let sent = 0;
  const sandbox = { workspaceRoot: () => "root", guardCleanupSftpCall: async () => { sent++; }, needsNativeCleanupReview: () => true };
  vm.createContext(sandbox); vm.runInContext(code + ";globalThis.Subject=Subject", sandbox);
  const subject = new sandbox.Subject(); Object.assign(subject, { assertLocalStaleCleanupAllowed() {}, completeTrackedScopeCleanup: async () => { sent++; return []; } });
  await assert.rejects(subject.completeLocalStaleCleanup("root", ["old"], [{ rows: [{ relativePath: "old" }] }], () => {}, () => { throw Error("owner changed"); }), /owner changed/);
  assert.equal(sent, 0);
});
