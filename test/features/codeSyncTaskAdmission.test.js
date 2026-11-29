const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");

const file = path.join(__dirname, "../../src/extension/legacy.ts");
const tree = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true);
let method;
function visit(node) {
  if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "safeWorkerCodeSyncTargets") method = node.getText(tree);
  ts.forEachChild(node, visit);
}
visit(tree);
assert.ok(method, "production admission method missing");
const js = ts.transpileModule(method.replace(/^async\s+safeWorkerCodeSyncTargets/, "async function safeWorkerCodeSyncTargets"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const admission = vm.runInNewContext(js + "\nsafeWorkerCodeSyncTargets", {
  workspaceRoot: () => "project", mapLimited: (values, _limit, fn) => Promise.all(values.map(fn)),
  DistributedPlanQueue: { hasFreshDurableSnapshot: snapshot => snapshot.fresh === true,
    mergeDurableWorkerSnapshots: queue => queue, canonicalProjectId: value => value,
    workerCodeVersionAvailable: () => false },
  safeSyncPath: value => value,
});


test("current remote admission checks exact writes instead of rejecting a different whole-project fingerprint", async () => {
  const target = { id: "worker", role: "worker", label: "Worker" };
  const host = { client: {}, lastWorkerProbes: { worker: { capabilities: { endpoints: { taskLifecycle: 2, transferAdmission: 1 } } } },
    readWorkerTaskSnapshot: async () => ({ workerId: "worker", fresh: true,
      tasks: [{ lifecycleProtocol: 2, codeFingerprint: "old", outputDir: "runs/old", outputs: [], observation: { tmux: { dead: false } } }] }),
    loadDistributedQueue: async () => ({ plans: [] }) };
  assert.deepEqual(Array.from(await admission.call(host, [target], "project", "new", "run", undefined, { codePaths: ["src/new.py"] })), [target]);
  host.lastWorkerProbes.worker.capabilities.endpoints.transferAdmission = 0;
  await assert.rejects(admission.call(host, [target], "project", "new", "run", undefined, { codePaths: ["src/new.py"] }), /未覆盖运行中代码/);
});

test("task admission requires the copy-only server capability", async () => {
  let text;
  function find(node) {
    if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "assertTaskTransferAdmissionCapabilities") text = node.getText(tree);
    ts.forEachChild(node, find);
  }
  find(tree);
  assert.ok(text);
  const compiled = ts.transpileModule(`class Host { ${text} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(compiled);
  const methods = { "upload.workspace": { taskTransferAdmission: 1 }, "upload.files": { taskTransferAdmission: 1 },
    "sync.serverToServerFpsync": { taskTransferAdmission: 1 }, "sync.serverToServer": { taskTransferAdmissionCopyOnly: 1 } };
  const host = new Host();
  host.simpleSftpCapability = async () => ({ methodOptions: methods });
  await host.assertTaskTransferAdmissionCapabilities();
  methods["sync.serverToServer"] = { taskTransferAdmission: 1 };
  await assert.rejects(host.assertTaskTransferAdmissionCapabilities(), /任务与传输的路径准入/);
});


test("pending transfer admission associates old unknown scopes before comparing task paths", async () => {
  let text;
  function find(node) {
    if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "assertPendingTransfersOutsideTaskPaths") text = node.getText(tree);
    ts.forEachChild(node, find);
  }
  find(tree); assert.ok(text);
  require("../_helpers/registerTsRequire");
  const resources = require("../../src/core/ResourceOperationLease.ts");
  const compiled = ts.transpileModule(`class Host { ${text} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(compiled, { path, workspaceRoot: () => "C:/project", safeSyncPath: value => value,
    require: name => { assert.equal(name, "../core/ResourceOperationLease"); return resources; } });
  const host = new Host();
  host.assertTaskTransferAdmissionCapabilities = async () => {};
  host.setupConfig = { workerTunnels: [{ id: "worker" }] };
  host.workerCodeSyncTarget = () => ({ host: "worker", port: 22, remotePath: "/project" });
  host.taskCodeReadResource = () => { throw Error("unexpected code scope"); };
  let pendingScopes = [];
  host.simpleSftpApiCall = async () => ({ ok: true, scopeProjectionVersion: 1, scopeComplete: true, operations: [], pendingScopes });
  const check = () => host.assertPendingTransfersOutsideTaskPaths("worker", ["out"]);
  pendingScopes = [{ operationId: "other", origin: { localPath: "C:/another", host: "other", targetId: "worker" }, resources: undefined },
    { operationId: "unassociated", resources: [{ server: "other:22", path: "/project/out" }] }];
  await check();
  pendingScopes = [{ operationId: "old-alias", origin: { localPath: "C:/project", host: "alias" }, resources: [{ server: "alias:99", path: "/project/out" }] }];
  await assert.rejects(check(), /冲突/);
  pendingScopes = [{ operationId: "malformed", origin: { consumerRoot: "C:/project" }, resources: undefined }];
  await assert.rejects(check(), /范围未知/);
  pendingScopes = [{ operationId: "bound", origin: { targets: [{ sshBinding: { hostname: "worker", port: 22 } }] },
    resources: [{ server: "worker:22", path: "/project/out" }] }];
  await assert.rejects(check(), /冲突/);
});
