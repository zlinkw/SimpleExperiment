"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const ts = require("typescript"), vm = require("node:vm");
require("../_helpers/registerTsRequire");
const { safeSyncPath } = require("../../src/features/SyncResolution.ts");

const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
const normalizeRemoteResultInspectionPath = vm.runInNewContext("(" + tree.statements.find(node =>
  ts.isFunctionDeclaration(node) && node.name?.text === "normalizeRemoteResultInspectionPath").getText(tree) + ")", {
  FileTransferTypes_1: require("../../src/tunnel/FileTransferTypes.ts"),
  WrapperResultBundle: require("../../src/results/WrapperResultBundle.ts"),
});
const methods = {};
function visit(node) { if (ts.isMethodDeclaration(node) && ["browseJobArtifactsFromUi", "downloadBoundFileFromUi", "openCurrentWorkerFileFromUi"].includes(node.name.getText(tree))) methods[node.name.getText(tree)] = node.getText(tree); ts.forEachChild(node, visit); }
visit(tree); assert.equal(Object.keys(methods).length, 3);

function fixture(mode = "打开文本", bytes = Buffer.from("原始内容")) {
  const notices = [];
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const worker = { id: "w", host: "alias", port: 22, user: "u", remotePath: "/project" };
  const binding = { alias: "alias", hostname: "server", user: "u", port: 22 };
  const job = { index: 0, lifecycleProtocol: 2, command: "run", workerId: "w", commandId: "c", outputDir: "out", outputs: [] };
  const plan = { id: "p", planFile: "p.yaml", jobs: [job] }, queue = { plans: [plan] };
  const calls = [], opened = [], confirmations = []; let inventoryPaths = ["out/file.txt"], inputs = []; let picks = [rows => rows[0], () => "全部文件", rows => [rows[0]], () => mode];
  let approved = true, current = true, bindingValid = true, localExists = false, afterConfirm = () => {};
  let afterInventory = () => {}, afterRequest = () => {}, inventorySize = bytes.length;
  const vscode = { window: { showQuickPick: async rows => picks.shift()(rows),
    showInputBox: async () => inputs.length ? inputs.shift() : "out/file.txt",
    showWarningMessage: async (title, options) => { confirmations.push(options?.detail || ""); afterConfirm(); return approved ? (title === "确认读取当前所选文件？" ? "确认选择" : "确认下载") : undefined; },
    showInformationMessage: text => notices.push(text), showTextDocument: async doc => { opened.push(doc.content); } },
    workspace: { openTextDocument: async doc => doc } };
  const Host = vm.runInNewContext(ts.transpileModule("class Host {" + Object.values(methods).join("\n") + "};Host", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    vscode, safeSyncPath, path, crypto, Buffer, TextDecoder, errorMessage: error => error.message,
    mappedStagingNotice: require("../../src/core/SimpleSftpProgressWait.ts").mappedStagingNotice,
    normalizeRemoteResultInspectionPath,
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
      ...Object.fromEntries(inventoryPaths.map(name => [name, { size: inventorySize, sha256 }])), "unrelated.txt": { size: 0, sha256 } } }; },
    simpleSftpApiCall: async (_method, request) => { calls.push({ request }); afterRequest(); return { ok: true,
      ...(request.memoryOnly ? { memoryOnly: true } : {}), entries: [{ remotePath: request.entries[0].remotePath, bytes: bytes.length,
        sha256, ...(request.memoryOnly ? { dataBase64: bytes.toString("base64") } : {}) }] }; },
  });
  return { host, calls, opened, confirmations, notices, job, worker, log, setInventoryPaths: value => { inventoryPaths = value; }, setInputs: value => { inputs = value; }, setApproval: value => { approved = value; },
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

test("verified disk download shows retained staging without changing the destination", async () => {
  const f = fixture("下载文件"), request = f.host.simpleSftpApiCall;
  f.host.simpleSftpApiCall = async (...args) => ({ ...await request(...args),
    publication: { retainedStaging: { files: 1, bytes: 12, unverified: 0 } } });
  await f.host.browseJobArtifactsFromUi();
  assert.match(f.notices[0], /已下载到 local\/out\/file.txt.*保留暂存 1 个文件，12 字节/);
});

test("browser filters and confirms each selected artifact with exact source and local target", async () => {
  const f = fixture("下载所选文件");
  f.setInventoryPaths(["out/sub/a.csv", "out/sub/b.csv", "out/sub/c.txt", "out/else/d.csv"]);
  f.setInputs(["out/sub", ".csv"]);
  f.setPicks([rows => rows[0], () => "按目录和类型筛选", rows => { assert.deepEqual(Array.from(rows, row => row.relative), ["out/sub/a.csv", "out/sub/b.csv"]); return rows; }, () => "下载所选文件"]);
  await f.host.browseJobArtifactsFromUi();
  const sent = f.calls.filter(row => row.request).map(row => row.request.entries[0]);
  assert.deepEqual(sent.map(row => row.remotePath), ["out/sub/a.csv", "out/sub/b.csv"]);
  assert.deepEqual(sent.map(row => row.localRelativePath), ["out/sub/a.csv", "out/sub/b.csv"]);
  assert.equal(f.confirmations.length, 2);
  assert.match(f.confirmations[0], /Worker：w/); assert.match(f.confirmations[0], /\/project\/out\/sub\/a.csv/);
  assert.match(f.confirmations[0], /local\/out\/sub\/a.csv/);
});

test("multi-file download stops after second cancellation or conflict and reports the first", async () => {
  for (const reason of ["cancel", "exists"]) {
    const f = fixture("下载所选文件");
    f.setInventoryPaths(["out/a.csv", "out/b.csv", "out/c.csv"]);
    f.setPicks([rows => rows[0], () => "全部文件", rows => rows, () => "下载所选文件"]);
    let confirms = 0;
    if (reason === "cancel") f.onConfirm(() => { if (++confirms === 2) f.setApproval(false); });
    else f.onRequest(() => f.setLocalExists(true));
    await assert.rejects(f.host.browseJobArtifactsFromUi(), /已下载 out\/a.csv；后续下载停止/);
    assert.deepEqual(f.calls.filter(row => row.request).map(row => row.request.entries[0].remotePath), ["out/a.csv"]);
  }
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

test("current artifact and project file text retain the verified UTF-8 bytes", async () => {
  for (const bytes of [Buffer.from("\uFEFF中文"), Buffer.from("plain"), Buffer.alloc(0)]) {
    const artifact = fixture("打开文本", bytes); await artifact.host.browseJobArtifactsFromUi();
    assert.deepEqual(Buffer.from(artifact.opened[0], "utf8"), bytes);
    const project = fixture("打开文本", bytes); project.setPicks([rows => rows[0], () => "打开文本"]);
    await project.host.openCurrentWorkerFileFromUi({ root: "project" }, project.host.client);
    assert.deepEqual(Buffer.from(project.opened[0], "utf8"), bytes);
  }
  const invalid = Buffer.from([0xff]);
  const artifact = fixture("打开文本", invalid); await assert.rejects(artifact.host.browseJobArtifactsFromUi(), /不是 UTF-8/); assert.equal(artifact.opened.length, 0);
  const project = fixture("打开文本", invalid); project.setPicks([rows => rows[0], () => "打开文本"]);
  await assert.rejects(project.host.openCurrentWorkerFileFromUi({ root: "project" }, project.host.client), /不是 UTF-8/); assert.equal(project.opened.length, 0);
  const largeArtifact = fixture(); largeArtifact.setInventorySize(4 * 1024 * 1024 + 1);
  await assert.rejects(largeArtifact.host.browseJobArtifactsFromUi(), /超过内存打开上限/); assert.equal(largeArtifact.calls.filter(row => row.request).length, 0);
  const largeProject = fixture(); largeProject.setInventorySize(4 * 1024 * 1024 + 1); largeProject.setPicks([rows => rows[0], () => "打开文本"]);
  await assert.rejects(largeProject.host.openCurrentWorkerFileFromUi({ root: "project" }, largeProject.host.client), /超过内存打开上限/); assert.equal(largeProject.calls.filter(row => row.request).length, 0);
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
  let bytes = Buffer.from("raw"), sha256 = crypto.createHash("sha256").update(bytes).digest("hex"), opened;
  let approved = false, granted = true, remoteCalls = 0, details = "", scopedWorker;
  const parent = { permission: () => { if (!granted) throw Error("AUTHORIZATION_REVOKED"); } };
  const invocation = { getStore: () => parent, run: async (scope, action) => { scopedWorker = scope.workers()[0]; return action(); } };
  const vscode = { window: { showWarningMessage: async (_title, opts) => { details = opts.detail; return approved ? "确认选择" : undefined; },
    showQuickPick: async rows => rows[0], showInputBox: async () => "out/run.log", showTextDocument: async doc => { opened = doc.content; } },
    workspace: { openTextDocument: async doc => doc } };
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
  for (bytes of [Buffer.from("\uFEFF中文"), Buffer.from("plain"), Buffer.alloc(0), Buffer.from([0xff])]) {
    sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    const observed = await host.readBranchJobArtifactFromUi(selection);
    assert.equal(observed.bytes, bytes.length); assert.equal(observed.sha256, sha256);
    assert.equal(observed.source, "current_selection"); assert.equal(observed.originalLogVerified, false);
    assert.deepEqual(Buffer.from(observed.content, observed.encoding), bytes);
    if (bytes[0] !== 0xff) {
      assert.equal(observed.encoding, "utf8");
      await host.readBranchJobArtifactFromUi({ branchRoot: "branch" });
      assert.deepEqual(Buffer.from(opened, "utf8"), bytes);
    } else assert.equal(observed.encoding, "base64");
  }
});


test("branch artifact download preserves task scope, review and actual stream outcome", async () => {
  let method; function find(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "readBranchJobArtifactFromUi") method = node.getText(tree); ts.forEachChild(node, find); } find(tree); assert.ok(method);
  const bytes=Buffer.from("stream"), sha256=crypto.createHash("sha256").update(bytes).digest("hex");
  let approvals=[],calls=[],exists=false,granted=true,current=true,bindingValid=true,jobChanged=false,onConfirm=()=>{},afterDownload=()=>{},receiptValid=true,inventorySize=bytes.length;
  const invocation={getStore:()=>({permission:()=>{if(!granted)throw Error("AUTHORIZATION_REVOKED")}}),run:async(scope,work)=>{assert.equal(scope.workers()[0].id,"branch-worker");return work();}};
  const vscode={window:{showWarningMessage:async title=>{onConfirm(title);return approvals.shift()},showInformationMessage:()=>{}},workspace:{openTextDocument:async()=>{throw Error("not a memory read")}}};
  const Host=vm.runInNewContext(ts.transpileModule("class Host {"+method+"};Host",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    safeSyncPath,stringField:(row,key)=>row[key],UiCommandCancelled:Error,vscode,crypto,Buffer,TextDecoder,mcpInvocation:invocation,
    safeWorkspaceChildPath:(root,rel)=>root+"/"+rel,fs:{lstat:async()=>{if(exists)return {};throw Object.assign(Error("missing"),{code:"ENOENT"})}},
    errorMessage:error=>error.message,SshTransportIdentity_1:{assertOpenSshBinding:async()=>{if(!bindingValid)throw Error("SSH_CHANGED")}},
  });
  const binding={alias:"alias",user:"u",hostname:"host",port:22},branch={assertCurrent:()=>{if(!current)throw Error("BRANCH_CHANGED")},client:{disconnect:async()=>{}}};
  const job={index:0,workerId:"branch-worker",commandId:"cmd",outputDir:"out",outputs:[],logPath:"out/log"};const host=new Host();Object.assign(host,{
    assertBranchDispatchRoot:root=>root,captureProjectContext:()=>({}),projectContextIsCurrent:()=>current,openBranchExecutionScope:async()=>branch,
    loadBranchQueueForMutation:async()=>({plans:[{id:"plan",jobs:[jobChanged?{...job,outputDir:"changed"}:job]}]}),bindBranchSshRound:async()=>{},
    branchCodeSyncTargets:()=>[{id:"branch-worker",host:"alias",port:22,user:"u",remotePath:"/remote",sshBinding:binding}],
    simpleSftpCapability:async()=>({methodOptions:{"sync.downloadMappedPaths":{projectBoundTarget:1,resolvedSshBinding:1,projectBoundExactStream:1}}}),
    verifiedSftpProjectInventory:async()=>({files:{"out/file.bin":{size:inventorySize,sha256}}}),
    simpleSftpApiCall:async(method,params)=>{calls.push({method,params});afterDownload();return {ok:true,entries:[{remotePath:"out/file.bin",bytes:bytes.length,sha256:receiptValid?sha256:"changed"}]};},
  });
  const selected={apiDownload:true,branchRoot:"branch",workflowId:"plan",workerId:"branch-worker",commandId:"cmd",path:"out/file.bin"};
  approvals=[];await assert.rejects(host.readBranchJobArtifactFromUi(selected),/已取消/);assert.equal(calls.length,0);
  approvals=["确认选择"];await assert.rejects(host.readBranchJobArtifactFromUi(selected),/已取消下载/);assert.equal(calls.length,0);
  approvals=["确认选择","确认下载"];exists=true;await assert.rejects(host.readBranchJobArtifactFromUi(selected),/已存在/);exists=false;assert.equal(calls.length,0);
  approvals=["确认选择"];granted=false;await assert.rejects(host.readBranchJobArtifactFromUi(selected),/AUTHORIZATION_REVOKED/);granted=true;
  approvals=["确认选择","确认下载"];current=false;await assert.rejects(host.readBranchJobArtifactFromUi(selected),/管理项目已变化/);current=true;
  approvals=["确认选择","确认下载"];bindingValid=false;await assert.rejects(host.readBranchJobArtifactFromUi(selected),/SSH_CHANGED/);bindingValid=true;
  for(const [key,value] of [["workflowId","other-plan"],["workerId","other-worker"],["commandId","other-command"]])
    await assert.rejects(host.readBranchJobArtifactFromUi({...selected,[key]:value}),/TASK_EXACT_IDENTITY_REQUIRED/);
  approvals=["确认选择"];onConfirm=()=>{granted=false};await assert.rejects(host.readBranchJobArtifactFromUi(selected),/AUTHORIZATION_REVOKED/);granted=true;onConfirm=()=>{};
  approvals=["确认选择"];onConfirm=()=>{current=false};await assert.rejects(host.readBranchJobArtifactFromUi(selected),/管理项目已变化/);current=true;onConfirm=()=>{};
  approvals=["确认选择"];onConfirm=()=>{bindingValid=false};await assert.rejects(host.readBranchJobArtifactFromUi(selected),/SSH_CHANGED/);bindingValid=true;onConfirm=()=>{};
  approvals=["确认选择"];onConfirm=()=>{jobChanged=true};await assert.rejects(host.readBranchJobArtifactFromUi(selected),/任务身份或产物声明已变化/);jobChanged=false;onConfirm=()=>{};
  approvals=["确认选择","确认下载"];onConfirm=title=>{if(title==="确认下载此分支产物？")exists=true};await assert.rejects(host.readBranchJobArtifactFromUi(selected),/已存在/);exists=false;onConfirm=()=>{};assert.equal(calls.length,0);
  await assert.rejects(host.readBranchJobArtifactFromUi({...selected,path:"elsewhere/file.bin"}),/声明产物范围/);
  inventorySize=4*1024*1024+1;approvals=["确认选择"];await assert.rejects(host.readBranchJobArtifactFromUi({...selected,apiDownload:false,apiRead:true}),/不能通过内存接口读取/);inventorySize=bytes.length;assert.equal(calls.length,0);
  approvals=["确认选择","确认下载"];const result=await host.readBranchJobArtifactFromUi(selected);assert.equal(result.localPath,"branch/out/file.bin");assert.equal(result.workerId,"branch-worker");assert.equal(result.commandId,"cmd");assert.equal(result.bytes,bytes.length);assert.equal(result.sha256,sha256);assert.equal(result.originalLogVerified,false);
  assert.equal(calls.length,1);assert.equal(calls[0].params.overwrite,false);assert.equal(calls[0].params.memoryOnly,undefined);assert.equal(calls[0].params.server.id,"branch-worker");assert.equal(calls[0].params.projectBinding.remoteRoot,"/remote");
  approvals=["确认选择","确认下载"];afterDownload=()=>{granted=false};await assert.rejects(host.readBranchJobArtifactFromUi(selected),/文件已下载到 branch\/out\/file.bin.*AUTHORIZATION_REVOKED/);granted=true;afterDownload=()=>{};
  approvals=["确认选择","确认下载"];receiptValid=false;await assert.rejects(host.readBranchJobArtifactFromUi(selected),/目标可能已写入/);
  receiptValid=true;approvals=["确认选择","确认下载"];
  const {ProjectGateway}=require("../../src/mcp/ProjectGateway.ts"),{ProjectMcpOperations}=require("../../src/mcp/ProjectOperations.ts");
  const {createProjectAuthorization}=require("../../src/mcp/ProjectAuthorization.ts"),{PROJECT_TOOLS}=require("../../src/mcp/ToolCatalog.ts");
  const {AjvJsonSchemaValidator}=require("@modelcontextprotocol/sdk/validation/ajv");
  const {rpcTimeoutMs}=require("../../src/api/LocalApiClient.ts"),{LocalApiServer}=require("../../src/api/LocalApiServer.legacy.ts");
  assert.equal(rpcTimeoutMs("experiment","projects.branchArtifactDownload"),0);
  const api=new LocalApiServer({name:"fixture",version:"1",token:"fixture",methods:{"projects.branchArtifactDownload":()=>{}}});
  const capabilities=api.capabilities();assert.ok(capabilities.methods.includes("projects.branchArtifactDownload"));
  assert.equal(capabilities.methodOptions["projects.branchArtifactDownload"].streaming,true);
  let handler;function findHandler(node){if(ts.isPropertyAssignment(node)&&node.name.getText(tree)==='"projects.branchArtifactDownload"')handler=node.getText(tree);ts.forEachChild(node,findHandler)}findHandler(tree);assert.ok(handler);
  const factory=vm.runInNewContext(ts.transpileModule("(function(){return ({"+handler+"})})",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{stringField:(row,key)=>String(row[key]||"")});
  const apiMethods=factory.call(host);
  const root=process.cwd(),grant=createProjectAuthorization(root),records={};
  const gateway=new ProjectGateway({root:()=>root,workers:()=>[],store:{get:()=>grant},methods:()=>({
    "projects.branchArtifactDownload":apiMethods["projects.branchArtifactDownload"],
    "mcp.operation":params=>operations.status(params.operationId),
  })});
  const operations=new ProjectMcpOperations({root:()=>root,gateway:()=>gateway,records:()=>records,changed(){}}),ajv=new AjvJsonSchemaValidator();
  const tool=name=>PROJECT_TOOLS.find(row=>row.name===name),{apiDownload,...params}=selected;
  assert.equal(ajv.getValidator(tool("branch_artifact_download").inputSchema)(params).valid,true);
  const receipt=await operations.call("branch_artifact_download",params);assert.equal(ajv.getValidator(tool("branch_artifact_download").outputSchema)(receipt).valid,true);
  await new Promise(resolve=>setImmediate(resolve));const observed=await operations.call("operation_get",{operationId:receipt.operationId});
  assert.equal(ajv.getValidator(tool("operation_get").outputSchema)(observed).valid,true);assert.equal(observed.status,"succeeded");assert.equal(observed.result.localPath,"branch/out/file.bin");
});
