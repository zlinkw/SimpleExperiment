"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const ts = require("typescript"), vm = require("node:vm");
require("../_helpers/registerTsRequire");
const { safeSyncPath } = require("../../src/features/SyncResolution.ts");

const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
const methods = {};
function visit(node) { if (ts.isMethodDeclaration(node) && ["browseJobArtifactsFromUi", "downloadBoundFileFromUi", "openCurrentWorkerFileFromUi"].includes(node.name.getText(tree))) methods[node.name.getText(tree)] = node.getText(tree); ts.forEachChild(node, visit); }
visit(tree); assert.equal(Object.keys(methods).length, 3);

function fixture(mode = "打开文本") {
  const bytes = Buffer.from("原始内容"), sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const worker = { id: "w", host: "alias", port: 22, user: "u", remotePath: "/project" };
  const binding = { alias: "alias", hostname: "server", user: "u", port: 22 };
  const job = { index: 0, lifecycleProtocol: 2, command: "run", workerId: "w", commandId: "c", outputDir: "out", outputs: [] };
  const plan = { id: "p", planFile: "p.yaml", jobs: [job] }, queue = { plans: [plan] };
  const calls = [], opened = []; let picks = [rows => rows[0], rows => rows[0], () => mode];
  let approved = true, current = true, bindingValid = true, localExists = false, afterConfirm = () => {};
  let afterInventory = () => {}, afterRequest = () => {}, inventorySize = bytes.length;
  const vscode = { window: { showQuickPick: async rows => picks.shift()(rows),
    showInputBox: async () => "out/file.txt",
    showWarningMessage: async title => { afterConfirm(); return approved ? (title === "确认读取当前所选文件？" ? "确认选择" : "确认下载") : undefined; },
    showInformationMessage: () => {}, showTextDocument: async doc => { opened.push(doc.content); } },
    workspace: { openTextDocument: async doc => doc } };
  const Host = vm.runInNewContext(ts.transpileModule("class Host {" + Object.values(methods).join("\n") + "};Host", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    vscode, safeSyncPath, crypto, Buffer, TextDecoder, errorMessage: error => error.message,
    safeResultOutputPath: async (_root, relative) => "local/" + relative,
    fs: { lstat: async () => { if (localExists) return {}; throw Object.assign(Error("missing"), { code: "ENOENT" }); } },
    UiCommandCancelled: Error,
    SshTransportIdentity_1: { resolveOpenSshBinding: async () => binding,
      assertOpenSshBinding: async () => { if (!bindingValid) throw Error("SSH_CHANGED"); } },
  });
  const host = new Host();
  const log = { operationId: "op", workerId: "w", logPath: "out/file.txt" };
  Object.assign(host, { client: {}, captureProjectContext: () => ({ root: "project" }), projectContextIsCurrent: () => current,
    operationLogSource: () => log,
    loadDistributedQueue: async () => queue, workerCodeSyncTargets: () => [worker],
    simpleSftpCapability: async name => ({ methodOptions: { [name]: { memoryGeneralFiles: 1, projectBoundTarget: 1,
      resolvedSshBinding: 1, projectBoundExactStream: 1 } } }),
    verifiedSftpProjectInventory: async request => { calls.push({ inventory: request }); afterInventory(); return { files: {
      "out/file.txt": { size: inventorySize, sha256 }, "unrelated.txt": { size: 0, sha256 } } }; },
    simpleSftpApiCall: async (_method, request) => { calls.push({ request }); afterRequest(); return { ok: true,
      ...(request.memoryOnly ? { memoryOnly: true } : {}), entries: [{ remotePath: "out/file.txt", bytes: bytes.length,
        sha256, ...(request.memoryOnly ? { dataBase64: bytes.toString("base64") } : {}) }] }; },
  });
  return { host, calls, opened, job, worker, log, setApproval: value => { approved = value; },
    setCurrent: value => { current = value; }, invalidateBinding: () => { bindingValid = false; },
    onInventory: callback => { afterInventory = callback; }, setInventorySize: value => { inventorySize = value; },
    onConfirm: callback => { afterConfirm = callback; }, onRequest: callback => { afterRequest = callback; },
    setLocalExists: value => { localExists = value; }, setPicks: value => { picks = value; } };
}

test("current task browser lists declared files and opens raw text", async () => {
  const f = fixture(); await f.host.browseJobArtifactsFromUi();
  assert.deepEqual(f.opened, ["原始内容"]);
  assert.deepEqual(Array.from(f.calls[0].inventory.scopePaths), ["out"]);
  assert.equal(f.calls[0].inventory.metadataOnly, true);
  assert.equal(f.calls[0].inventory.inventoryPurpose, "declared-artifacts");
  assert.deepEqual(Array.from(f.calls[1].inventory.scopePaths), ["out/file.txt"]);
  assert.equal(f.calls[1].inventory.inventoryPurpose, "declared-artifacts");
  assert.equal(f.calls[2].request.memoryOnly, true);
  assert.equal(f.calls[2].request.entries[0].remotePath, "out/file.txt");
});

test("download requires confirmation and preserves the no-overwrite contract", async () => {
  const denied = fixture("下载文件"); denied.setApproval(false);
  await assert.rejects(denied.host.browseJobArtifactsFromUi(), /取消下载/);
  assert.equal(denied.calls.filter(row => row.request).length, 0);
  const accepted = fixture("下载文件"); await accepted.host.browseJobArtifactsFromUi();
  assert.equal(accepted.calls[2].request.overwrite, false);
  assert.equal(accepted.calls[2].request.projectBinding.remoteRoot, "/project");
});

test("changed SSH binding prevents any artifact operation", async () => {
  const f = fixture(); f.invalidateBinding();
  await assert.rejects(f.host.browseJobArtifactsFromUi(), /SSH_CHANGED/);
  assert.equal(f.calls.length, 0);
});

test("changed task declaration prevents opening or downloading", async () => {
  const f = fixture(); f.onInventory(() => { f.job.outputDir = "other"; });
  await assert.rejects(f.host.browseJobArtifactsFromUi(), /任务身份或产物声明已变化/);
  assert.equal(f.calls.filter(row => row.request).length, 0);
});

test("workspace change while listing prevents opening or downloading", async () => {
  const f = fixture(); f.onInventory(() => { f.setCurrent(false); });
  await assert.rejects(f.host.browseJobArtifactsFromUi(), /项目或连接已变化/);
  assert.equal(f.calls.filter(row => row.request).length, 0);
});

test("changed file size requires a new selection", async () => {
  const f = fixture(); let count = 0;
  f.onInventory(() => { if (++count === 2) f.setInventorySize(999); });
  await assert.rejects(f.host.browseJobArtifactsFromUi(), /内容身份未核实/);
  assert.equal(f.calls.filter(row => row.request).length, 0);
});

test("a local target appearing during confirmation prevents download", async () => {
  const f = fixture("下载文件"); f.onConfirm(() => f.setLocalExists(true));
  await assert.rejects(f.host.browseJobArtifactsFromUi(), /本机目标已存在/);
  assert.equal(f.calls.filter(row => row.request).length, 0);
});

test("current file is read only after a fresh Worker, path and source confirmation", async () => {
  const f = fixture(); f.setPicks([rows => rows[0], () => "打开文本"]);
  await f.host.openCurrentWorkerFileFromUi({ root: "project" }, f.host.client);
  assert.deepEqual(f.opened, ["原始内容"]);
  assert.equal(f.calls[0].inventory.scopePaths[0], "out/file.txt");
  assert.equal(f.calls[1].request.memoryOnly, true);
  const cancelled = fixture(); cancelled.setPicks([rows => rows[0]]); cancelled.setApproval(false);
  await assert.rejects(cancelled.host.openCurrentWorkerFileFromUi({ root: "project" }, cancelled.host.client), /已取消/);
  assert.equal(cancelled.calls.length, 0);
});

test("current file download stays bound to the selected Worker and client", async () => {
  const f = fixture(); f.setPicks([rows => rows[0], () => "下载文件"]);
  await f.host.openCurrentWorkerFileFromUi({ root: "project" }, f.host.client);
  assert.equal(f.calls[1].request.overwrite, false);
  const switched = fixture(); switched.setPicks([rows => rows[0]]);
  switched.onConfirm(() => { switched.host.client = {}; });
  const originalClient = switched.host.client;
  await assert.rejects(switched.host.openCurrentWorkerFileFromUi({ root: "project" }, originalClient), /项目或连接已变化/);
  assert.equal(switched.calls.length, 0);
  for (const change of [worker => { worker.host = "other"; }, worker => { worker.remotePath = "/other"; }]) {
    const changed = fixture(); changed.setPicks([rows => rows[0]]); changed.onConfirm(() => change(changed.worker));
    await assert.rejects(changed.host.openCurrentWorkerFileFromUi({ root: "project" }, changed.host.client), /Worker 配置已变化/);
    assert.equal(changed.calls.length, 0);
  }
});


test("branch file choice confirms current SSH and never claims historical log identity", async () => {
  let method;
  function find(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "readBranchJobArtifactFromUi") method = node.getText(tree); ts.forEachChild(node, find); }
  find(tree); assert.ok(method);
  const bytes = Buffer.from("raw"), sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  let approved = false, granted = true, remoteCalls = 0, details = "", scopedWorker;
  const parent = { permission: () => { if (!granted) throw Error("AUTHORIZATION_REVOKED"); } };
  const invocation = { getStore: () => parent, run: async (scope, action) => { scopedWorker = scope.workers()[0]; return action(); } };
  const vscode = { window: { showWarningMessage: async (_title, opts) => { details = opts.detail; return approved ? "确认选择" : undefined; } } };
  const Host = vm.runInNewContext(ts.transpileModule("class Host {" + method + "};Host", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    safeSyncPath, stringField: (row, key) => row[key], UiCommandCancelled: Error, vscode, crypto, Buffer, TextDecoder,
    mcpInvocation: invocation,
    SshTransportIdentity_1: { assertOpenSshBinding: async () => {} },
  });
  const binding = { alias: "alias", user: "u", hostname: "current-host", port: 22 };
  const branch = { assertCurrent() {}, client: { disconnect: async () => {} } };
  const job = { index: 0, workerId: "same-worker", commandId: "cmd", outputDir: "out", outputs: [], logPath: "out/run.log" };
  const host = new Host(); Object.assign(host, {
    assertBranchDispatchRoot: root => root, captureProjectContext: () => ({}), projectContextIsCurrent: () => true,
    openBranchExecutionScope: async () => branch, loadBranchQueueForMutation: async () => ({ plans: [{ id: "plan", jobs: [job] }] }),
    bindBranchSshRound: async () => {}, branchCodeSyncTargets: () => [{ id: "same-worker", host: "alias", port: 22, user: "u", remotePath: "/current-root", sshBinding: binding }],
    simpleSftpCapability: async () => ({ methodOptions: { "sync.downloadMappedPaths": { memoryGeneralFiles: 1, projectBoundTarget: 1, resolvedSshBinding: 1 } } }),
    verifiedSftpProjectInventory: async () => { remoteCalls++; return { files: { "out/run.log": { size: bytes.length, sha256 } } }; },
    simpleSftpApiCall: async () => { remoteCalls++; return { ok: true, memoryOnly: true, entries: [{ remotePath: "out/run.log", dataBase64: bytes.toString("base64") }] }; },
  });
  const selection = { apiRead: true, branchRoot: "branch", workflowId: "plan", workerId: "same-worker", commandId: "cmd", path: "out/run.log" };
  await assert.rejects(host.readBranchJobArtifactFromUi(selection), /已取消/);
  assert.equal(remoteCalls, 0); assert.match(details, /current-host/); assert.match(details, /\/current-root/); assert.match(details, /历史原日志来源未核实/);
  approved = true; granted = false;
  await assert.rejects(host.readBranchJobArtifactFromUi(selection), /AUTHORIZATION_REVOKED/); assert.equal(remoteCalls, 0);
  granted = true;
  const result = await host.readBranchJobArtifactFromUi(selection);
  assert.equal(result.content, "raw"); assert.equal(result.branchRoot, "branch");
  assert.equal(result.source, "current_selection"); assert.equal(result.originalLogVerified, false); assert.equal(remoteCalls, 2);
  assert.equal(scopedWorker.projectRoot, "/current-root"); assert.equal(scopedWorker.host, "alias");
});
