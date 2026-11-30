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
