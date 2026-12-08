"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/PlanCleanupSftpGuard.ts"), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const moduleContext = { exports: {} };
vm.runInNewContext(code, { module: moduleContext, exports: moduleContext.exports, require(name) {
  if (name === "node:util") return require(name);
  if (name.endsWith("PlanCleanup")) return { cleanupError(code) { throw Error(code); } };
  if (name.endsWith("FastDeleteContract")) return {};
  if (name.endsWith("SshTransportIdentity")) return { assertOpenSshBinding: async () => {} };
  throw Error("unexpected dependency " + name);
} });
const guard = moduleContext.exports.guardCleanupSftpCall;
for (const isBranch of [false, true]) test(`parent cleanup binds current SSH control after terminal compaction (${isBranch ? "branch" : "window"})`, async () => {
  const binding = { alias: "worker", hostname: "host", user: "u", port: 22 };
  const node = { id: "w", kind: "remote", host: "worker", user: "u", port: 22, root: "/root" };
  const preview = { eligible: true, token: "token", digest: "old", node, recoverySshBinding: binding,
    confirmationPaths: ["/root/clean_dir/job/item"], registryReview: { kind: "branch", allowedStateRoots: ["/state"], requiredProtectedPaths: [] } };
  const calls = [];
  const host = { agentRuntimeDirs: () => ({ installDir: "/program" }), async simpleSftpApiCall(method, params) {
    calls.push(method);
    if (method === "files.cleanup.isolationParentsPreview") return preview;
    if (method === "files.branchRoot.controlRoot") return { root: "/state/control", bootId: "boot" };
    if (method === "files.branchRoot.bindControl") return { ok: true, token: "token", digest: "new", node: { ...node, sshBinding: binding }, control: { bootId: "boot" }, safety: {} };
    throw Error("unexpected method " + method);
  } };
  const branch = isBranch ? { root: "C:/branch", setup: { workerTunnels: [{ id: "w", workerStateDir: "/state" }] }, assertCurrent() {} } : undefined;
  const result = await guard(host, "C:/branch", "files.cleanup.isolationParentsPreview", {}, undefined, branch);
  assert.equal(result.digest, "new");
  assert.equal(result.node.sshBinding, binding);
  assert.deepEqual(calls, isBranch ? ["files.cleanup.isolationParentsPreview", "files.branchRoot.controlRoot", "files.branchRoot.bindControl"]
    : ["files.cleanup.isolationParentsPreview", "files.branchRoot.bindControl"]);
});
