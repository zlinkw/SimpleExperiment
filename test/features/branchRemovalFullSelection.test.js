"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");

test("full-selection settlement checks current nodes, missing paths and worktree", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); const methods = [];
  function visit(node) { if (ts.isMethodDeclaration(node) && ["verifyBranchRemovalFullSelection", "assertBranchRemovalNodeConfig"].includes(node.name?.getText(ast))) methods.push(node); ts.forEachChild(node, visit); }
  visit(ast); assert.equal(methods.length, 2);
  let workers = [{ id: "w" }], identity = { bootId: "boot" }, presence = "gone", worktree = false;
  const node = { id: "w", kind: "remote", host: "host", user: "u", port: 22, sshBinding: { user: "u", port: 22 }, root: "/p" };
  const local = { consumerRoot: "/local", node: { kind: "local" }, rootIdentity: {}, rows: [{ relativePath: "branch", type: "directory", missing: true }] };
  const remote = { consumerRoot: "/local", node, rootIdentity: {}, rows: [{ relativePath: "branch", type: "directory", missing: true }] };
  const frozen = { branch: { id: "id", ancestorId: "a", workspaceRoot: "/branch", branch: "feature", source: "created-worktree" },
    ancestor: { id: "a", gitRoot: "/ancestor" }, local, remote: [{ id: "w", targetPath: "/p/branch", connection: { host: "host", user: "", port: "", remotePath: "/p/branch" }, nodeIdentity: identity, batch: remote }] };
  const context = { path, Set, isDeepStrictEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b), workspaceRoot: () => "/local", peekProjectConnectionValue: () => {},
    SshTransportIdentity_1: { resolveOpenSshBinding: async () => ({ user: "u", port: 22 }) },
    observeMissingScopeRows: async (_rpc, batch) => batch.rows.map(() => ({ state: presence === "gone" ? "completed" : "failed", observedPresent: presence === "present" })) };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + methods.map(method => method.getText(ast)).join("\n") + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const host = new context.Fixture();
  host.branchProjectService = () => ({ registeredBranch: () => frozen.branch, registeredAncestor: () => frozen.ancestor,
    previewMissingBranchWorktreeInBackground: async () => worktree ? { worktreeMetadata: {} } : undefined });
  host.loadTunnelConfig = () => ({}); host.loadSetupConfig = () => ({ workerTunnels: workers });
  host.workerCodeSyncTarget = () => ({ remotePath: "/p/branch" }); host.sftpServerOptions = () => ({ host: "host" });
  host.simpleSftpApiCall = async () => identity;
  await host.verifyBranchRemovalFullSelection("id", frozen);
  workers = [...workers, { id: "new" }]; await assert.rejects(host.verifyBranchRemovalFullSelection("id", frozen), /节点集合/);
  workers = [{ id: "w" }]; identity = { bootId: "changed" }; await assert.rejects(host.verifyBranchRemovalFullSelection("id", frozen), /节点身份/);
  identity = frozen.remote[0].nodeIdentity; presence = "present"; await assert.rejects(host.verifyBranchRemovalFullSelection("id", frozen), /仍存在/);
  presence = "gone"; worktree = true; await assert.rejects(host.verifyBranchRemovalFullSelection("id", frozen), /元数据/);
  await assert.rejects(host.verifyBranchRemovalFullSelection("id", {}), /缺少全选身份/);
});
