"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript"), crypto = require("node:crypto");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
let method;
function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "reviewStagedSlotDeletion") method = node.getText(tree); ts.forEachChild(node, visit); }
visit(tree);
assert.ok(method);
const code = ts.transpileModule(`class Host { ${method} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const cleanupDigest = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
for (const scenario of ["stable", "changed", "notStarted", "unknown"]) test(`staged cleanup preserves its original request: ${scenario}`, async () => {
  const root = "C:/project", destination = `clean_dir/job-${"a".repeat(48)}/out`, identity = { path: "/root" };
  const node = { id: "w", kind: "remote", host: "host", user: "u", port: 22, root: "/root" };
  const entry = { kind: "staged-slot", originalId: "t", reviewId: "r", open: true, uncertain: false,
    targets: [{ node, path: destination, type: "directory", backendToken: "t", backendDigest: "d", rootIdentity: identity }],
    groups: [{ token: "t", state: "unsent" }] };
  const calls = [], state = []; let current = true, revoked;
  const Host = vm.runInNewContext(code, { path, crypto, cleanupDigest, errorMessage: error => String(error?.message || error),
    guardCleanupSftpCall: async (host, _root, name, params, _guard, _branch, observe) => { const result = await host.simpleSftpApiCall(name, params); observe?.(result); if (scenario === "changed") current = false; return result; },
    vscode: { window: { showInformationMessage: async () => {} } } });
  const host = new Host(); host.client = {};
  host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => current;
  host.revokeScopeReviewOnError = async (identity, error) => { revoked = identity; throw error; };
  host.workerCodeSyncTargets = () => [{ id: "w" }]; host.sftpServerOptions = () => ({ host: "host", user: "u", port: 22, remotePath: "/root" });
  host.isolatedDeleteState = async (_root, action) => { state.push(action); };
  host.simpleSftpApiCall = async (name, params) => {
    calls.push(name);
    if (name === "files.cleanup.status") return { token: "t", digest: "d", operationId: "op", rootIdentity: identity,
      statusQueryError: "old isolation unknown", states: ["unknown"], targets: [{ destination, type: "directory", missing: false }] };
    if (name === "files.cleanup.isolationParentsPreview") return { token: "p", digest: "pd", eligible: true, isolationParentCleanup: true,
      includeIsolatedArtifacts: true, safety: { doubleConfirmation: 1, parentCwdRequired: 1 }, rootIdentity: identity,
      sourceIsolationTokens: ["t"], targets: [], confirmationPaths: ["/root/" + destination] };
    if (name === "files.branchCleanup.review") return { ok: true, reviewed: 1, rejected: [], reviewId: "b".repeat(32) };
    if (name === "files.cleanup.isolatedMaintenanceDelete") { assert.equal(params.parentCleanupToken, "p");
      if (scenario === "notStarted") throw Object.assign(Error("not started"), { sftpNotStarted: true });
      if (scenario === "unknown") throw Error("response lost");
      return { state: "accepted", token: "t", operationId: "op" }; }
    throw Error("unexpected method " + name);
  };
  if (scenario !== "stable") {
    await assert.rejects(host.reviewStagedSlotDeletion(root, entry), scenario === "changed" ? /项目或连接已变化/ : scenario === "notStarted" ? /not started/ : /response lost/);
    if (scenario === "unknown") assert.equal(revoked, undefined);
    else assert.deepEqual({ ...revoked }, { token: "p", digest: "pd", consumerRoot: root, reviewId: "b".repeat(32) });
    assert.deepEqual(calls, ["files.cleanup.status", "files.cleanup.isolationParentsPreview", "files.branchCleanup.review", ...(scenario !== "changed" ? ["files.cleanup.isolatedMaintenanceDelete"] : [])]);
    assert.deepEqual(state, scenario === "notStarted" ? ["admit", "unadmit", "close"] : scenario === "unknown" ? ["admit", "close"] : []);
  } else {
    assert.equal(await host.reviewStagedSlotDeletion(root, entry), false);
    assert.deepEqual(calls, ["files.cleanup.status", "files.cleanup.isolationParentsPreview", "files.branchCleanup.review", "files.cleanup.isolatedMaintenanceDelete"]);
    assert.deepEqual(state, ["admit", "close"]);
  }
});
