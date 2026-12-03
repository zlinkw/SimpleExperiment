const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const { batchSyncScopeInventoryPaths, compressSyncScopeInventoryPaths, planSyncScopeTransferGroups, scopeInventorySnapshot, SYNC_SCOPE_FPSYNC_PATH_LIMIT } = require("../../dist/features/SyncScopeTransferBatch.js");

const digest = (seed) => String(seed).replace(/[^a-f0-9]/g, "a").padEnd(64, "b").slice(0, 64);
const vscodeStub = {
  commands: { executeCommand: async () => ({ ok: true }) },
  workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback, inspect: () => ({}) }) },
  window: {},
  Uri: { file: (value) => ({ fsPath: value }) },
};
const originalLoad = Module._load;
Module._load = function (request, ...args) {
  return request === "vscode" ? vscodeStub : originalLoad.call(this, request, ...args);
};
const ROOT = process.platform === "win32" ? "C:\\sync-scope-batch-fixture" : "/fixture/sync-scope-batch"; // r17：项目根按平台为已解析绝对路径（holds 只读派生，不落真实盘）
vscodeStub.workspace.workspaceFolders = [{ uri: { scheme: "file", path: ROOT.replace(/\\/g, "/"), fsPath: ROOT, toString: () => "file://" + ROOT.replace(/\\/g, "/") } }];

function record(name) {
  return { sha256: digest(name), size: name.length };
}

test("selected Worker sync preserves other location holds", async () => {
  const legacy = fs.readFileSync(path.join(__dirname, "../../dist/extension/legacy.js"), "utf8");
  const batchBody = legacy.slice(legacy.indexOf("async runSyncScopeTreeBatch("), legacy.indexOf("async retainSyncScopeVersion("));
  assert.equal(batchBody.includes("retainSyncScopeVersion("), false);
  assert.match(batchBody, /transferSyncScopeBatch\(/);

  const calls = [];
  const names = ["artifacts/a.txt", "artifacts/b.txt", "artifacts/pack/c.bin", "artifacts/pack/d.bin", "artifacts/outside.txt"];
  const files = Object.fromEntries(names.map((name) => [name, record(name)]));
  const provider = {
    context: { globalStorageUri: { fsPath: ROOT + "-plugin-state" } },
    projectContextAbortController: new AbortController(),
    localMachineStateGuard: () => ({ prefixes: [], unknown: false }),
    targetRootGuard: () => ({ prefixes: [], unknown: false }),
    simpleSftpCapability: async () => {},
    simpleSftpApiCall: async (method, params) => {
      calls.push({ method, params });
      if (method === "sync.projectInventory") return { files };
      if (method === "sync.serverToServerFpsync") return { ok: true };
      throw new Error(`unexpected ${method}`);
    },
    assertSshTransportIdentities: async () => {},
    deleteSyncScopeRemoteCopy: async (root, id, server, relativePath, directory) => calls.push({ method: "confirmed-delete", params: { root, id, server, relativePath, directory } }),
    sftpServerOptions: (row) => ({ id: row.id, host: `${row.id}.example`, networkHost: `net-${row.id}`, remotePath: `/proj/${row.id}`, user: "u", port: 22 }),
    updateSyncScopeHolds: async (_root, mutate) => { provider.saved = { "artifacts/a.txt": { endpointId: "locations", scopeMode: "locations", scopedEndpoints: ["local", "w1"], deletedAt: "now", directory: false } }; mutate(provider.saved); },
  };
  provider.verifiedSftpProjectInventory = async (options) => provider.simpleSftpApiCall("sync.projectInventory", options);
  const originalExecute = vscodeStub.commands.executeCommand;
  const originalConfig = vscodeStub.workspace.getConfiguration;
  vscodeStub.commands.executeCommand = async () => { throw new Error("worker sync must not upload"); };
  vscodeStub.workspace.getConfiguration = () => ({ get: () => [], inspect: () => ({ workspaceFolderValue: [] }) });
  const { __transferSyncScopeBatchForTest } = require("../../dist/extension/legacy.js");
  const work = [
    { path: "artifacts/a.txt", name: "a.txt", directory: false, endpointId: "w1" },
    { path: "artifacts/b.txt", name: "b.txt", directory: false, endpointId: "w1" },
    { path: "artifacts/pack", name: "pack", directory: true, endpointId: "w1" },
  ];
  try {
    const completed = await __transferSyncScopeBatchForTest(provider, ROOT, [{ id: "w1", role: "worker" }, { id: "w2", role: "worker" }], work, ["w2"], () => {});
    assert.deepEqual(completed, ["artifacts/a.txt", "artifacts/b.txt", "artifacts/pack"]);
  } finally {
    vscodeStub.commands.executeCommand = originalExecute;
    vscodeStub.workspace.getConfiguration = originalConfig;
  }
  const inventories = calls.filter((call) => call.method === "sync.projectInventory");
  assert.equal(inventories.filter((call) => call.params.source.id === "w1").length, 1);
  assert.equal(inventories.filter((call) => call.params.source.id === "w2").length, 1);
  assert.deepEqual(inventories[0].params.scopePaths, ["artifacts/a.txt", "artifacts/b.txt", "artifacts/pack"]);
  assert.deepEqual(inventories[1].params.scopePaths, inventories[0].params.scopePaths);
  assert.equal(inventories[0].params.relativePath, ".");
  const fpsync = calls.filter((call) => call.method === "sync.serverToServerFpsync");
  assert.equal(fpsync.length, 1);
  assert.deepEqual(fpsync[0].params.relativePaths, ["artifacts/a.txt", "artifacts/b.txt", "artifacts/pack/c.bin", "artifacts/pack/d.bin"]);
  assert.equal(fpsync[0].params.relativePaths.includes("artifacts/outside.txt"), false);
  const deletes = calls.filter((call) => call.method === "confirmed-delete");
  assert.deepEqual(deletes.map((call) => call.params.relativePath), ["artifacts/pack"]);
  assert.deepEqual(deletes.map((call) => call.params.root), [ROOT], 'remote deletion carries the consuming project root');
  assert.deepEqual(provider.saved["artifacts/a.txt"].scopedEndpoints, ["local", "w1"]);
  assert.equal(provider.saved["artifacts/a.txt"].sha256, digest("artifacts/a.txt"));
  assert.equal(provider.saved["artifacts/pack"].fileHashes["artifacts/pack/c.bin"], digest("artifacts/pack/c.bin"));
  assert.equal(provider.saved["artifacts/pack"].fileHashes["artifacts/outside.txt"], undefined);
  assert.equal(scopeInventorySnapshot(files, ["artifacts/a.txt"]), JSON.stringify([["artifacts/a.txt", digest("artifacts/a.txt")]]));
});

// r117 接线迁移（r112 原 AST batch 用例 :86-93 的三条断言一一映射到这里，真实原型链 + dist 装载）：
// ①fpsync 携带非空身份且等于按冻结清单手写的上线格式预期；②同输入第二次（跨实例）逐字同代；
