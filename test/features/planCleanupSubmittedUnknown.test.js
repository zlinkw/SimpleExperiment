"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { PlanCleanup } = require("../../src/features/PlanCleanup.ts");
for (const [confirmedExit, oldCompletion, legacyFence, unsubmitted] of [[false, false, false, false], [false, true, false, false], [true, false, false, false], [false, false, true, false], [false, false, false, true]]) test(`submitted cleanup receipt=${confirmedExit} oldCompletion=${oldCompletion} legacyFence=${legacyFence} unsubmitted=${unsubmitted}`, async () => {
  const node = { id: "w", kind: "remote", host: "worker", root: "/root", user: "u", port: 22, sshBinding: { alias: "worker" } };
  const identity = { path: "/root" }, token = "token", digest = "digest";
  const row = { id: "row", nodeId: "w", node, relativePath: "out/file", absolutePath: "/root/out/file", type: "file",
    disposition: "delete", backendToken: token, backendDigest: digest, backendIndex: 0, rootIdentity: identity };
  const operation = { id: "op", state: "partial", executionRequestedAt: "sent", submittedBatches: { [token]: true },
    preview: { action: "delete", scope: { authorizationMode: "confirmed_paths", nodes: [node] }, rows: [row] },
    targets: { row: oldCompletion ? { state: "completed", receipt: { source: "active_query", verifiedBy: "path_absence" } } : { state: "pending" } }, pendingNodes: ["w"] };
  if (legacyFence) delete operation.submittedBatches;
  if (unsubmitted) operation.submittedBatches = {};
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async (method, params) => {
    if (method === "files.cleanup.status") return { token, digest, operationId: "backend-op", rootIdentity: identity, batchExecuting: false,
      ...(confirmedExit ? { batchReceipt: { operationId: "backend-op", action: "delete-fast", phase: "completed", exitCode: 0 } } : {}) };
    assert.equal(method, "files.cleanup.observeBatch");
    return { ok: true, observationId: params.observationId, capabilities: { batchCleanupObservation: 1 }, rootIdentity: identity,
      observations: [{ key: "row", relativePath: row.relativePath, type: row.type, status: "gone", executorsChecked: true, executors: [] }] };
  } });
  const result = await service.observeDeletion(operation, service.newObservationRound());
  if (confirmedExit || unsubmitted) assert.equal(result.targets.row.state, "completed");
  else { assert.equal(result.targets.row.state, "pending"); assert.equal(result.targets.row.error, "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN"); }
});
test("batch execution keeps prior absence pending until the submitted executor is settled", () => {
  const node = { id: "w", kind: "remote", root: "/root" }, row = { id: "row", node, backendToken: "token", backendIndex: 0 };
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async () => { throw Error("unexpected RPC"); } });
  for (const batchExecuting of [true, false]) {
    const operation = { submittedBatches: { token: true }, targets: { row: { state: "completed", receipt: { source: "active_query", verifiedBy: "path_absence" } } } };
    service.applyBatchObservations(operation, [row], { batchExecuting, states: ["completed"], observations: [{ state: "completed", status: "gone" }] });
    assert.equal(operation.targets.row.state, "pending");
    assert.equal(operation.targets.row.error, "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN");
  }
});
test("managed completion cannot reuse old path absence without the submitted executor exit", async () => {
  const node = { id: "w", kind: "remote", root: "/root" }, identity = { path: "/root" };
  const row = { id: "row", node, backendToken: "token", backendDigest: "digest", backendIndex: 0, rootIdentity: identity };
  const operation = { id: "op", state: "running", executionRequestedAt: "sent", submittedBatches: { token: true }, pendingNodes: [],
    preview: { action: "delete", scope: { authorizationMode: "confirmed_paths" }, rows: [row] },
    targets: { row: { state: "completed", receipt: { source: "active_query", verifiedBy: "path_absence" } } } };
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async () => ({ token: "token", digest: "digest", operationId: "backend-op",
    rootIdentity: identity, batchExecuting: false, states: ["completed"], observations: [{ state: "completed", status: "gone" }] }) });
  const current = await service.observeManaged(operation);
  assert.equal(current.state, "partial"); assert.equal(current.targets.row.error, "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN");
});
test("an unavailable executor status cannot preserve a prior absence for a submitted batch", async () => {
  const node = { id: "w", kind: "remote", host: "worker", root: "/root", user: "u", port: 22, sshBinding: { alias: "worker" } };
  const row = { id: "row", nodeId: "w", node, relativePath: "out/file", absolutePath: "/root/out/file", type: "file",
    disposition: "delete", backendToken: "token", backendDigest: "digest", backendIndex: 0, rootIdentity: { path: "/root" } };
  const operation = { id: "op", state: "partial", executionRequestedAt: "sent", submittedBatches: { token: true },
    preview: { action: "delete", scope: { authorizationMode: "confirmed_paths", nodes: [node] }, rows: [row] },
    targets: { row: { state: "completed", receipt: { source: "active_query", verifiedBy: "path_absence" } } }, pendingNodes: ["w"] };
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async method => {
    if (method === "files.cleanup.status") throw Error("status unavailable");
    throw Error("unexpected RPC");
  } });
  const result = await service.observeDeletion(operation, service.newObservationRound());
  assert.equal(result.targets.row.state, "pending");
  assert.equal(result.targets.row.error, "CLEANUP_EXECUTOR_QUERY_UNVERIFIED");
});
test("a settled executor still needs the current filesystem observation", async () => {
  const node = { id: "w", kind: "remote", host: "worker", root: "/root", user: "u", port: 22, sshBinding: { alias: "worker" } };
  const identity = { path: "/root" }, token = "token", digest = "digest";
  const row = { id: "row", nodeId: "w", node, relativePath: "out/file", absolutePath: "/root/out/file", type: "file",
    disposition: "delete", backendToken: token, backendDigest: digest, backendIndex: 0, rootIdentity: identity };
  const operation = { id: "op", state: "partial", executionRequestedAt: "sent", submittedBatches: { [token]: true },
    preview: { action: "delete", scope: { authorizationMode: "confirmed_paths", nodes: [node] }, rows: [row] },
    targets: { row: { state: "completed", receipt: { source: "active_query", verifiedBy: "path_absence" } } }, pendingNodes: ["w"] };
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async method => {
    if (method === "files.cleanup.status") return { token, digest, operationId: "backend-op", rootIdentity: identity, batchExecuting: false,
      batchReceipt: { operationId: "backend-op", action: "delete-fast", phase: "completed", exitCode: 0 } };
    throw Error("filesystem unavailable");
  } });
  const result = await service.observeDeletion(operation, service.newObservationRound());
  assert.equal(result.targets.row.state, "pending");
});
test("legacy deletion absence without its executor exit remains unknown", async () => {
  const node = { id: "w", kind: "remote", root: "/root" };
  const row = { id: "row", nodeId: "w", node, relativePath: "out/file", type: "file", disposition: "delete" };
  const operation = { id: "legacy", state: "partial", executionRequestedAt: "sent", pendingNodes: ["w"],
    preview: { action: "delete", scope: { nodes: [node] }, rows: [row] }, targets: { row: { state: "pending" } } };
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async () => { throw Error("unexpected RPC"); } });
  service.inspectPresence = async () => ({ target: { missing: true }, rootIdentity: { path: "/root" }, executorsChecked: true, executors: [] });
  const result = await service.observeDeletion(operation, service.newObservationRound());
  assert.equal(result.targets.row.state, "pending");
  assert.equal(result.targets.row.error, "CLEANUP_EXECUTOR_OUTCOME_UNKNOWN");
});
for (const exitCode of [0, 3]) test(`legacy deletion uses its bound window exit ${exitCode}`, async () => {
  const node = { id: "w", kind: "remote", root: "/root" }, rootIdentity = { path: "/root" };
  const row = { id: "row", nodeId: "w", node, relativePath: "out/file", type: "file", disposition: "delete",
    backendToken: "token", backendDigest: "digest", backendIndex: 0, rootIdentity };
  const operation = { id: "legacy", state: "partial", executionRequestedAt: "sent", pendingNodes: ["w"],
    preview: { action: "delete", scope: { nodes: [node], observationMode: "managed_tmux" }, rows: [row] }, targets: { row: { state: "pending" } } };
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async method => {
    assert.equal(method, "files.cleanup.status");
    return { token: "token", digest: "digest", operationId: "backend-op", rootIdentity };
  } });
  service.inspectPresence = async () => ({ target: { missing: true }, rootIdentity, executorsChecked: true, executors: [] });
  service.managedCheck = async () => ({ rootIdentity, executor: { dead: true, exitCode } });
  const result = await service.observeDeletion(operation, service.newObservationRound());
  assert.equal(result.targets.row.state, "completed");
  assert.deepEqual(result.targets.row.receipt.executorExit, { operationId: "backend-op", exitCode });
  if (exitCode) { assert.equal(result.executionOutcome, "failed"); assert.equal(result.executionFailures.token.failure.exitCode, exitCode); }
});
test("a reappeared legacy target retains its proven executor exit", async () => {
  const node = { id: "w", kind: "remote", root: "/root" }, rootIdentity = { path: "/root" };
  const row = { id: "row", nodeId: "w", node, relativePath: "out/file", type: "file", disposition: "delete",
    backendToken: "token", backendDigest: "digest", backendIndex: 0, rootIdentity };
  const operation = { id: "legacy", state: "partial", executionRequestedAt: "sent", pendingNodes: ["w"],
    preview: { action: "delete", scope: { nodes: [node], observationMode: "managed_tmux" }, rows: [row] }, targets: { row: { state: "pending" } } };
  const service = new PlanCleanup({ storageRoot: "unused", sftp: async () => ({ token: "token", digest: "digest", operationId: "backend-op", rootIdentity }) });
  service.inspectPresence = async () => ({ target: { missing: false }, rootIdentity, executorsChecked: true, executors: [] });
  service.managedCheck = async () => ({ rootIdentity, executor: { dead: true, exitCode: 0 } });
  const result = await service.observeDeletion(operation, service.newObservationRound());
  assert.equal(result.targets.row.state, "pending");
  assert.deepEqual(result.targets.row.receipt.executorExit, { operationId: "backend-op", exitCode: 0 });
});
test("an older completed isolation deletion is rechecked before its review is retired", async () => {
  const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
  const text = fs.readFileSync(path.join(__dirname, "../../src/features/PlanCleanup.ts"), "utf8");
  const ast = ts.createSourceFile("PlanCleanup.ts", text, ts.ScriptTarget.Latest, true), methods = [];
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "assertNoPriorUnsettledIsolation") methods.push(node.getText(ast)); ts.forEachChild(node, visit); })(ast);
  assert.equal(methods.length, 1);
  const id = "a".repeat(48), operation = { id, state: "completed", executionRequestedAt: "sent", preview: { registeredIsolationOperationId: "original" } };
  const box = { fs: { readdir: async () => [id + ".json"], readFile: async () => JSON.stringify(operation) }, path,
    cleanupDigest: value => JSON.stringify(value), failedFastExecutorStopped: () => false, cleanupError: code => { throw Error(code); } };
  vm.runInNewContext(ts.transpileModule("class Subject {" + methods[0] + "} this.Subject=Subject;", { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, box);
  const subject = new box.Subject(); subject.ports = { storageRoot: "unused" };
  subject.status = async () => ({ state: "partial", preview: { rows: [] }, targets: {} });
  await assert.rejects(subject.assertNoPriorUnsettledIsolation("original", ""), /ISOLATED_DELETE_QUERY_REQUIRED/);
  subject.status = async () => ({ state: "completed", pendingBackendFinalizations: [{ token: "unknown" }], preview: { rows: [] }, targets: {} });
  await assert.rejects(subject.assertNoPriorUnsettledIsolation("original", ""), /ISOLATED_DELETE_QUERY_REQUIRED/);
  subject.status = async () => ({ state: "completed" });
  await subject.assertNoPriorUnsettledIsolation("original", "");
  const rootIdentity = { path: "/root" }, row = { id: "row", node: { kind: "remote" }, backendToken: "token", backendDigest: "digest", rootIdentity };
  subject.status = async () => ({ state: "partial", preview: { scope: { authorizationMode: "confirmed_paths" }, rows: [row] }, targets: { row: { state: "pending" } },
    isolatedDeleteReceipts: { token: { operationId: "op" } } });
  subject.ports.sftp = async () => ({ token: "token", digest: "digest", operationId: "op", rootIdentity, batchExecuting: false,
    batchReceipt: { operationId: "op", action: "delete-fast", phase: "completed" } });
  await assert.rejects(subject.assertNoPriorUnsettledIsolation("original", ""), /ISOLATED_DELETE_QUERY_REQUIRED/);
  subject.ports.sftp = async () => ({ token: "token", digest: "digest", operationId: "op", rootIdentity, batchExecuting: false,
    batchReceipt: { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 } });
  await subject.assertNoPriorUnsettledIsolation("original", "");
  subject.ports.sftp = async () => ({ token: "token", digest: "digest", operationId: "other", rootIdentity, batchExecuting: false,
    batchReceipt: { operationId: "other", action: "delete-fast", phase: "completed" } });
  await assert.rejects(subject.assertNoPriorUnsettledIsolation("original", ""), /ISOLATED_DELETE_QUERY_REQUIRED/);
});
test("a stopped failed executor is recorded before its isolation reservation is released", async () => {
  const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
  const { failedFastExecutorStopped } = require("../../src/features/PlanCleanup.ts");
  const text = fs.readFileSync(path.join(__dirname, "../../src/extension/PlanCleanupHost.ts"), "utf8");
  const ast = ts.createSourceFile("Host.ts", text, ts.ScriptTarget.Latest, true), methods = [];
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "recheckIsolatedDelete") methods.push(node.getText(ast)); ts.forEachChild(node, visit); })(ast);
  assert.equal(methods.length, 1);
  const node = { id: "w", kind: "remote", root: "/root" }, rootIdentity = { path: "/root" }, events = [];
  const pending = { reviewId: "review", open: false, uncertain: false, targets: [{ node, backendToken: "token", backendDigest: "digest", rootIdentity }],
    groups: [{ token: "token", state: "admitted", operationId: "op" }] };
  const status = { token: "token", digest: "digest", operationId: "op", rootIdentity, batchExecuting: false,
    batchExecutorFailed: { code: "REMOTE_EXECUTOR_FAILED", exitCode: 7, endProof: "remote_window_exit" } };
  const box = { failedFastExecutorStopped, cleanupDigest: value => JSON.stringify(value), cleanupError: code => { throw Error(code); },
    guardCleanupSftpCall: async () => status };
  vm.runInNewContext(ts.transpileModule("class Subject {" + methods[0] + "} this.Subject=Subject;", { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, box);
  const subject = new box.Subject(); subject.root = "/project"; subject.assertWorkspace = () => {}; subject.currentNode = () => node;
  subject.host = { isolatedDeleteState: async (_root, action) => { events.push(action); if (action === "get") return pending; } };
  subject.service = { status: async () => { events.push("record"); return { executionFailures: { token: { operationId: "op", failure: status.batchExecutorFailed } } }; } };
  await subject.recheckIsolatedDelete("original");
  assert.deepEqual(events, ["get", "record", "ack", "settle"]);
});
test('same backend leaves later fast batches unsent until an explicit continuation', async () => {
  const identity={path:'/root'},nodes=[{id:'a',kind:'remote',root:'/root'},{id:'b',kind:'remote',root:'/root'}];
  const rows=[0,1,2].map(i=>({id:'r'+i,node:nodes[i===2?1:0],absolutePath:'/root/'+i,relativePath:String(i),
    type:'file',disposition:'delete',backendToken:'t'+i,backendDigest:'d'+i,backendIndex:0,rootIdentity:identity}));
  const operation={id:'review',state:'running',executionRequestedAt:'now',submittedBatches:{},targets:Object.fromEntries(rows.map(row=>[row.id,{state:'pending'}])),
    preview:{action:'delete',scope:{authorizationMode:'confirmed_paths'},nativeReview:true,nativeBackendGroups:{t0:'a',t1:'a',t2:'b'},rows}};
  const sent=[],finished=new Set();
  const service=new PlanCleanup({storageRoot:'unused',sftp:async(method,params)=>{
    if(method==='files.cleanup.execute'){sent.push(params.token);return {state:'accepted'};}
    assert.equal(method,'files.cleanup.status');const token=params.token,done=finished.has(token),running=sent.includes(token)&&!done;
    return {token,digest:'d'+token.slice(1),operationId:'op-'+token,rootIdentity:identity,batchExecuting:running,
      states:[done?'completed':'pending'],observations:[done?{state:'completed',status:'gone'}:{state:'pending'}],
      ...(done?{batchReceipt:{operationId:'op-'+token,action:'delete-fast',phase:'completed',exitCode:0}}:{})};
  }});
  service.save=async()=>{};
  await service.executeConfirmedFastBatches(operation);
  assert.deepEqual([...sent].sort(),['t0','t2']);assert.match(operation.error,/后续目标未发送.*\/root\/1/);
  finished.add('t0');finished.add('t2');
  await service.executeConfirmedFastBatches(operation);
  assert.deepEqual([...sent].sort(),['t0','t1','t2']);
});

test('cancelled confirmed deletion requires a new review before any continuation', async () => {
  const calls=[];
  const service=new PlanCleanup({storageRoot:'unused',sftp:async(...args)=>{calls.push(args);}});
  const operation={id:'cancelled',state:'paused',preview:{action:'delete',confirmations:2,scope:{authorizationMode:'confirmed_paths'}}};
  await assert.rejects(service.executeManaged(operation),error=>error.apiData?.code==='CONFIRM_REQUIRED');
  assert.deepEqual(calls,[]);
});

test('cancel persists locally before revoking exact independent native reviews', async () => {
  const fs=require('node:fs/promises'),read=fs.readFile,id='e'.repeat(48),review='a'.repeat(32),other='b'.repeat(32),events=[];
  let rejectOther=true;
  const operation={id,state:'completed',preview:{action:'isolate',scope:{},rows:[]},targets:{},parentCleanupOperations:[
    {token:'parent1',digest:'d1',nativeReviewId:review},{token:'parent2',digest:'d2',nativeReviewId:other}]};
  const service=new PlanCleanup({storageRoot:'unused',sftp:async(method,args)=>{
    events.push(method+':'+args.token);assert.equal(operation.reviewCancelled,true);
    if(args.token==='parent2'&&rejectOther)throw Error('connection lost');
    return {ok:true,token:args.token,reviewId:args.reviewId,state:'invalidated'};
  }});
  service.save=async value=>{for(const key of Object.keys(operation))delete operation[key];Object.assign(operation,structuredClone(value));events.push('save');if(events.length===1)assert.match(operation.reviewCancellationError,/撤销未确认/);};
  try {
    fs.readFile=async()=>JSON.stringify(operation);
    const result=await service.cancel(id);
    assert.equal(events[0],'save');assert.equal(result.reviewCancelled,true);assert.equal(result.state,'completed');
    assert.match(result.error,/服务端审核撤销未确认/);assert.ok(events.includes('files.cleanup.cancelReview:parent1'));
    assert.ok(events.includes('files.cleanup.cancelReview:parent2'));
    rejectOther=false;events.length=0;
    const resolved=await service.cancel(id);assert.equal(resolved.reviewCancellationError,undefined);assert.equal(resolved.error,undefined);
    operation.parentCleanupOperations=[{token:'legacy',digest:'d'}];delete operation.reviewCancellationError;delete operation.error;events.length=0;
    const legacy=await service.cancel(id);assert.match(legacy.reviewCancellationError,/原审核身份缺失/);
    assert.equal(events.some(event=>event.startsWith('files.cleanup.cancelReview')),false);
  } finally {fs.readFile=read;}
});
