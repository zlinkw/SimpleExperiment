"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const os = require("node:os"), Module = require("node:module"), vm = require("node:vm"), ts = require("typescript"), crypto = require("node:crypto");
require("../_helpers/registerTsRequire");

// Only read the explicitly selected companion source; all fixture storage and transport are in memory.
const sourceRoot = process.env.SIMPLE_TEST_SFTP_ROOT;
if (!sourceRoot || !path.isAbsolute(sourceRoot) || path.resolve(sourceRoot) !== sourceRoot) throw Error("SIMPLE_TEST_SFTP_ROOT must name the verified absolute companion source");
const sourcePackage = JSON.parse(fs.readFileSync(path.join(sourceRoot, "package.json"), "utf8"));
if (sourcePackage.name !== "simple-sftp" || typeof sourcePackage.version !== "string") throw Error("unexpected SimpleSFTP source identity");
const engineSource = fs.readFileSync(path.join(sourceRoot, "cleanup-file-api.js"), "utf8");
const extensionSource = fs.readFileSync(path.join(sourceRoot, "extension.js"), "utf8");
if (!extensionSource.includes("interactiveHumanReview") || !engineSource.includes("confirmedContentSnapshot")) throw Error("required native cleanup capability missing");
const extensionTree = ts.createSourceFile("extension.js", extensionSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
let nativeReviewSource;
function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === "requestBranchCleanupReview") nativeReviewSource = node.getText(extensionTree); ts.forEachChild(node, visit); }
visit(extensionTree);
if (!nativeReviewSource) throw Error("native cleanup review is unavailable");

const root = path.join(os.tmpdir(), "g005-mcp-cleanup-virtual-project");
const otherRoot = path.join(os.tmpdir(), "g005-mcp-cleanup-virtual-other");
const worker = { id: "w1", host: "host1", port: 22, user: "user", remotePath: "/synthetic/project" };
const binding = { alias: "host1", requestedUser: "user", requestedPort: 22, hostname: "host1", user: "user", port: 22 };
const rootIdentity = { path: worker.remotePath, machine: "machine", user: "user", dev: "42:1", ino: "9" };
const batch = "job-" + "a".repeat(48), node = { location: "worker", workerId: "w1" };
let activeFixture, mcpGateway;
const missing = () => Object.assign(Error("missing"), { code: "ENOENT" });
const syncFs = new Proxy({
  realpathSync: Object.assign(value => { if (value !== root) throw missing(); return value; }, { native: value => { if (value !== root) throw missing(); return value; } }),
  statSync: value => { if (value !== root) throw missing(); return { isDirectory: () => true, dev: 42n, ino: 9n }; }
}, { get(target, key) { if (key === "__esModule") return undefined; if (!(key in target)) throw Error("UNEXPECTED_SYNC_FS:" + String(key)); return target[key]; } });
const promiseFs = new Proxy({ mkdir: (...args) => activeFixture.memoryFs.mkdir(...args),
  lstat: (...args) => activeFixture.memoryFs.lstat(...args), readFile: (...args) => activeFixture.memoryFs.readFile(...args) }, { get(target, key) {
  if (key === "__esModule") return undefined;
  if (key in target) return target[key];
  if (!activeFixture || !(key in activeFixture.memoryFs)) throw Error("UNEXPECTED_PROMISE_FS:" + String(key));
  return activeFixture.memoryFs[key];
} });
const vscode = { workspace: { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
  ViewColumn: { Active: 1 }, window: { createWebviewPanel: (...args) => activeFixture.createPanel(args[0]) } };
const originalLoad = Module._load;
function safeLoad(id, ...args) {
  if (id === "vscode") return vscode;
  if (id === "node:fs" || id === "fs") return syncFs;
  if (id === "node:fs/promises" || id === "fs/promises") return promiseFs;
  if (["child_process", "net", "http", "https", "tls", "ssh2"].includes(id.replace(/^node:/, ""))) {
    return new Proxy({}, { get: (_target, key) => () => { throw Error("UNEXPECTED_EXTERNAL_CALL:" + id + ":" + String(key)); } });
  }
  if (id.includes("SshTransportIdentity")) return { resolveOpenSshBinding: async () => binding, assertOpenSshBinding: async () => {} };
  return originalLoad.call(this, id, ...args);
}
let guardedCalls = 0; const originalFetch = globalThis.fetch;
async function guardedGatewayCall(gateway, name, args) {
  if (guardedCalls++ === 0) { Module._load = safeLoad; globalThis.fetch = async () => { throw Error("UNEXPECTED_FETCH"); }; }
  try { return await gateway.call(name, args); }
  finally { if (--guardedCalls === 0) { Module._load = originalLoad; globalThis.fetch = originalFetch; } }
}
try {
  Module._load = safeLoad;
  ({ mcpGateway } = require("../../src/extension/McpHost.ts"));
} finally { Module._load = originalLoad; }
const { AUTHORIZATION_KEY, createProjectAuthorization } = require("../../src/mcp/ProjectAuthorization.ts");
const { ProjectMcpOperations } = require("../../src/mcp/ProjectOperations.ts");

function fixture(options = {}) {
  const memory = new Map(), pendingCleanups = new Map(), actions = [], failures = [], gone = new Set(); let deleteCalls = 0, deleteFailure, observation = "executing";
  let nativeReceive, moveReceive, readyResolve;
  const nativeReady = new Promise(resolve => { readyResolve = resolve; });
  const memoryFs = new Proxy({
    mkdir: async () => {}, lstat: async () => ({ isSymbolicLink: () => false, isDirectory: () => true, mode: 0o700 }),
    readFile: async file => { if (!memory.has(file)) throw missing(); return memory.get(file); }
  }, { get(target, key) { if (!(key in target)) throw Error("UNEXPECTED_ENGINE_FS:" + String(key)); return target[key]; } });
  const engineModule = { exports: {} };
  const requireEngine = id => {
    if (id === "node:crypto") return crypto;
    if (id === "node:path") return path;
    if (id === "node:fs/promises") return memoryFs;
    if (id === "./state-store") return { atomicWriteText: async (file, text) => { memory.set(file, text); } };
    throw Error("UNEXPECTED_ENGINE_REQUIRE:" + id);
  };
  new Function("require", "module", "exports", engineSource)(requireEngine, engineModule, engineModule.exports);
  const control = { root: "/synthetic/control", anchor: "/synthetic/control", machine: "machine", user: "user", protectedPaths: [] };
  const transport = async request => {
    actions.push(request.action);
    const entry = item => ({ relativePath: item.relativePath, type: item.type, absolutePath: worker.remotePath + "/" + item.relativePath,
      device: "42:1", inode: "100", fingerprint: "f".repeat(64), inventory: [], missing: gone.has(item.relativePath) || undefined });
    if (request.action === "inspect" || request.action === "inventory") return { ok: true, rootIdentity, target: entry(request.target) };
    if (request.action === "batch-inspect") return { ok: true, rootIdentity, capabilities: { confirmedContentSnapshot: 1 }, targets: request.targets.map(entry) };
    if (request.action === "managed-fast-start") {
      deleteCalls++;
      if (deleteFailure) { if (deleteFailure.mutationStarted) gone.add(request.entries[0].relativePath); throw deleteFailure; }
      return { ok: true, state: "requested", rootIdentity, executor: { windowId: "@1", paneId: "%1" } };
    }
    if (request.action === "managed-fast-observe") return { ok: true, rootIdentity, state: observation === "executing" ? "executing" : "completed",
      executor: { windowId: "@1", paneId: "%1", dead: observation !== "executing", ...(observation === "exit0" ? { exitCode: 0 } : observation === "exit17" ? { exitCode: 17 } : {}) },
      verification: { targets: request.entries.map(item => ({ relativePath: item.relativePath, type: item.type, status: gone.has(item.relativePath) ? "gone" : "present" })) } };
    if (request.action === "batch-verify") return { ok: true, rootIdentity, targets: request.entries.map(item => ({ relativePath: item.relativePath, type: item.type, status: gone.has(item.relativePath) ? "gone" : "present" })) };
    if (request.action === "batch-observe") return { ok: true, observationId: request.observationId, rootIdentity: request.rootIdentity || rootIdentity,
      observations: request.entries.map(item => ({ key: item.key, relativePath: item.relativePath, type: item.type,
        status: gone.has(item.relativePath) ? "gone" : "present", executors: [], executorsChecked: true })) };
    throw Error("UNEXPECTED_FAKE_TRANSPORT:" + request.action);
  };
  const engine = new engineModule.exports.CleanupFileApi({ storageRoot: path.join(root, "legacy"), transport,
    activity: async () => {}, lease: (_node, _targets, work) => work(),
    ledgerLease: async () => ({ assertHeld: async () => {}, release: async () => {} }),
    reservePending: async (key, pendingNode, targets) => { if (pendingCleanups.has(key)) throw Error("UNEXPECTED_DUPLICATE_RESERVATION"); pendingCleanups.set(key, { pendingNode, targets }); },
    resolvePending: async key => { pendingCleanups.delete(key); },
    logExecutionFailure: async value => { failures.push(value); },
    classifyBranchCleanup: async () => options.registryUnknown ? { kind: "unknown", reason: "分支关联未核实" } : { kind: "ordinary" }, inspectControl: async () => control,
    prepareControl: async () => ({ path: "/synthetic/control", machine: "machine", user: "user" }),
    resolveRecoverySshBinding: async () => binding, verifyRecoverySshBinding: async () => {} });
  if (options.wrongConfirmationPath) {
    const confirm = engine.confirm.bind(engine);
    engine.confirm = (params, native) => confirm({ ...params, exactTargets: ["/wrong"] }, native);
  }
  const createPanel = kind => {
    const panel = { webview: { html: "", onDidReceiveMessage(fn) { if (kind === "simpleSftp.branchCleanupReview") { nativeReceive = fn; readyResolve(); } else moveReceive = fn; return { dispose() {} }; },
      postMessage: async value => { fixtureState.posts.push(value); } }, onDidDispose() {}, dispose() {} };
    if (kind === "simpleSftp.branchCleanupReview") fixtureState.nativePanel = panel;
    if (kind === "simpleExperiment.fileCleanupReview") fixtureState.movePanel = panel;
    return panel;
  };
  const fixtureState = { memoryFs, createPanel, posts: [] };
  activeFixture = fixtureState;
  const nativeRequire = id => { if (id === "node:util") return require(id); throw Error("UNEXPECTED_NATIVE_REQUIRE:" + id); };
  const nativeReview = vm.runInNewContext("(" + nativeReviewSource + ")", { vscode, crypto, require: nativeRequire,
    cleanupFileApi: engine, cleanupFail: engineModule.exports.fail, currentApiRequestContext: () => undefined });
  const names = ["inspect", "observeBatch", "preview", "confirm", "execute", "status", "check", "verify", "settle"];
  const grant = createProjectAuthorization(root); grant.workers = [{ id: worker.id, host: worker.host, port: worker.port, user: worker.user, projectRoot: worker.remotePath }];
  const host = { context: { subscriptions: [], workspaceState: { get: key => key === AUTHORIZATION_KEY ? grant : undefined } }, captureProjectContext: () => ({ root, generation: 1 }),
    projectContextIsCurrent: owner => owner.root === root && owner.generation === 1,
    refreshSharedConnectionSettings() {}, workerCodeSyncTargets: () => [worker],
    branchProjectService: () => ({ registeredRootId: () => undefined }), createLocalApiMethods: () => ({ "mcp.operation": params => operations.readStatus(params.operationId) }), reportScopeCleanupFailure: () => "",
    readSimpleSftpCapabilities: async () => ({ methods: [...names.filter(name => !options.omitPreview || name !== "preview").map(name => "files.cleanup." + name), "files.branchCleanup.review"] }),
    simpleSftpApiCall: async (method, params, _timeout, _progress, _observation, _guard, _branch, _before, _reconcile, observe) => {
      if (method === "files.branchCleanup.review") { const result = await nativeReview(params); observe?.(result); return result; }
      if (method === "files.cleanup.cancelReview") return engine.cancelHumanReview(params);
      const name = method.slice("files.cleanup.".length);
      if (!names.includes(name)) throw Error("UNEXPECTED_ENGINE_METHOD:" + method);
      if (name === "execute") { let accepted; const result = await engine.execute(params, value => { accepted = value; }); return accepted || result; }
      return engine[name](params);
    } };
  const gateway = mcpGateway(host), records = {};
  const guarded = { authorize: gateway.authorize.bind(gateway), call: (name, args) => guardedGatewayCall(gateway, name, args) };
  const operations = new ProjectMcpOperations({ root: () => root, gateway: () => guarded, records: () => records,
    changed() { fixtureState.onFinished?.(); } });
  const finished = id => new Promise(resolve => {
    assert.ok(records[id]);
    fixtureState.onFinished = () => { if (records[id].finishedAt) resolve(); };
    fixtureState.onFinished();
  });
  return { gateway: guarded, operations, finished,
    engine, actions, failures, gone, posts: fixtureState.posts, nativeReady,
    get nativeHtml() { return fixtureState.nativePanel.webview.html; },
    get moveHtml() { return fixtureState.movePanel.webview.html; },
    receiveNative: message => nativeReceive(message), receiveMove: message => moveReceive(message),
    get deleteCalls() { return deleteCalls; }, failDelete(error) { deleteFailure = error; },
    finish(mode, paths) { observation = mode; for (const value of paths) gone.add(value); } };
}
async function preview(f, targets, action = "delete") { return f.gateway.call("file_cleanup_preview", { ...node, action, targets }); }
async function execute(f, row, index = 0) { return f.gateway.call("file_cleanup_execute", { ...node, token: row.token, digest: row.digest, index }); }
const requiresReview = error => ["HUMAN_REVIEW_REQUIRED", "CONFIRM_REQUIRED"].includes(error?.code) || /HUMAN_REVIEW_REQUIRED|CONFIRM_REQUIRED|路径审核|两次确认/.test(String(error?.message));
async function beginNativeReview(f, row) {
  const pending = f.gateway.call("file_cleanup_review", { ...node, token: row.token });
  void pending.catch(() => {}); // The caller still awaits the original rejection after driving the page.
  await Promise.race([f.nativeReady, pending.then(() => { throw Error("review ended before native page"); })]);
  return { pending };
}

test("native review cancellation and completion retain their MCP structured contracts", async () => {
  const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");
  const { AjvJsonSchemaValidator } = require("@modelcontextprotocol/sdk/validation/ajv");
  const { createProjectMcpServer } = require("../../src/mcp/Server.ts"), { PROJECT_TOOLS } = require("../../src/mcp/ToolCatalog.ts");
  const validator = new AjvJsonSchemaValidator();
  const validateReceipt = validator.getValidator(PROJECT_TOOLS.find(tool => tool.name === "file_cleanup_review").outputSchema);
  const validateOperation = validator.getValidator(PROJECT_TOOLS.find(tool => tool.name === "operation_get").outputSchema);
  const validate = result => validateOperation({ operationId: "mcp-test", status: "succeeded", tool: "file_cleanup_review", resultAvailable: true, result });
  assert.equal(validate({ requiresUserAction: false, state: "absent", token: "token", digest: "digest" }).valid, true);
  assert.equal(validate({ requiresUserAction: true, token: "token", digest: "digest", requiredConfirmations: 1, nextTool: "file_cleanup_status" }).valid, true);
  assert.equal(validate({ cancelled: false, token: "token", digest: "digest" }).valid, false);
  assert.equal(validate({ cancelled: true, token: "token" }).valid, false);
  for (const cancelled of [true, false]) {
    const f = fixture(), row = await preview(f, [{ relativePath: "data/item.csv", type: "file" }]);
    const server = createProjectMcpServer("fixture", async (method, params) => method === "mcp.catalog" ? PROJECT_TOOLS : f.operations.call(params.tool, params.arguments));
    const client = new Client({ name: "cleanup-contract", version: "1" }), [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport); await client.connect(clientTransport); await client.listTools();
      const receipt = await client.callTool({ name: "file_cleanup_review", arguments: { ...node, token: row.token } });
      assert.notEqual(receipt.isError, true); assert.equal(validateReceipt(receipt.structuredContent).valid, true);
      assert.equal(receipt.structuredContent.status, "running");
      const finished = f.finished(receipt.structuredContent.operationId);
      await Promise.race([f.nativeReady, finished.then(() => { throw Error("review ended before native page"); })]);
      if (cancelled) await f.receiveNative({ type: "cancel" });
      else { await f.receiveNative({ type: "confirm", phase: 1 }); await f.receiveNative({ type: "confirm", phase: 2 }); }
      await finished;
      const result = await client.callTool({ name: "operation_get", arguments: receipt.structuredContent.nextArguments });
      assert.equal(validateOperation(result.structuredContent).valid, true);
      assert.equal(result.structuredContent.status, "succeeded");
      const body = result.structuredContent.result;
      assert.notEqual(result.isError, true); assert.equal(validate(body).valid, true);
      assert.equal(body.token, row.token); assert.equal(body.digest, row.digest);
      if (cancelled) { assert.equal(body.cancelled, true); assert.equal("requiresUserAction" in body, false); }
      else { assert.equal(body.requiresUserAction, false); assert.equal(body.requiredConfirmations, 2); }
      const invalid = await client.callTool({ name: "file_cleanup_review", arguments: { ...node, token: "z".repeat(48) } });
      assert.equal(invalid.structuredContent.status, "running");
      await f.finished(invalid.structuredContent.operationId);
      const error = await client.callTool({ name: "operation_get", arguments: invalid.structuredContent.nextArguments });
      assert.equal(error.structuredContent.status, "failed"); assert.equal(error.structuredContent.result.ok, false);
      assert.equal(validateOperation(error.structuredContent).valid, true);
      const failed = await client.callTool({ name: "file_cleanup_review", arguments: { ...node, token: row.token, confirm: true } });
      assert.equal(failed.isError, true); assert.equal(failed.structuredContent.ok, false); assert.equal(validate(failed.structuredContent).valid, true);
      assert.equal(f.deleteCalls, 0); assert.equal(f.actions.includes("managed-fast-start"), false);
    } finally { await client.close(); await server.close(); }
  }
});

test("engine rejects unarchived plain delete and limits move to one review", async () => {
  const f = fixture(), remoteNode = { id: "w1", kind: "remote", root: worker.remotePath, host: worker.host, port: worker.port, user: worker.user };
  await assert.rejects(f.engine.preview({ node: remoteNode, consumerRoot: root, action: "delete", targets: [{ relativePath: "tmp/a.csv", type: "file" }] }), /UNSAFE_DESTINATION/);
  const row = await preview(f, [{ relativePath: "tmp/m.csv", type: "file", destination: `clean_dir/${batch}/tmp/m.csv`, archiveBatch: batch }], "move");
  await f.gateway.call("file_cleanup_review", { ...node, token: row.token });
  assert.ok(f.moveHtml.includes(`>${worker.remotePath}/tmp/m.csv</td>`));
  assert.ok(f.moveHtml.includes(`>${worker.remotePath}/clean_dir/${batch}/tmp/m.csv</td>`));
  await f.receiveMove({ type: "confirm", phase: 1 }); assert.equal(f.posts.at(-1).type, "confirmed");
  await f.receiveMove({ type: "confirm", phase: 2 }); assert.equal(f.posts.at(-1).type, "error");
  assert.equal(f.deleteCalls, 0);
});

test("confirmed paths require native two-page review and execute exactly once", async () => {
  const f = fixture(), archived = `clean_dir/${batch}/old-run`, paths = [archived, "data/drop.csv"];
  const row = await preview(f, [{ relativePath: archived, type: "directory", destination: archived }, { relativePath: paths[1], type: "file" }]);
  assert.equal(row.authorizationMode, "confirmed_paths");
  await assert.rejects(f.engine.confirm({ token: row.token, digest: row.digest, phase: 1, confirm: true, exactTargets: ["/wrong"], consumerRoot: root }), requiresReview);
  await assert.rejects(execute(f, row), requiresReview);
  const { pending } = await beginNativeReview(f, row);
  for (const item of paths) assert.ok(f.nativeHtml.includes(worker.remotePath + "/" + item));
  await f.receiveNative({ type: "confirm", phase: 1 });
  await assert.rejects(execute(f, row), requiresReview);
  await f.receiveNative({ type: "confirm", phase: 2 }); await pending;
  const accepted = await execute(f, row); assert.equal(accepted.state, "accepted"); assert.equal(f.deleteCalls, 1);
  const running = await f.gateway.call("file_cleanup_status", { ...node, token: row.token }); assert.equal(running.batchExecuting, true);
  f.finish("structured", paths);
  const structured = await f.gateway.call("file_cleanup_status", { ...node, token: row.token });
  assert.equal(structured.batchExecuting, true); assert.notEqual(structured.batchReceipt?.exitCode, 0);
  f.finish("exit0", paths);
  const completed = await f.gateway.call("file_cleanup_status", { ...node, token: row.token });
  assert.equal(completed.batchExecuting, false);
  assert.equal(completed.batchReceipt.exitCode, 0);
  const replay = await execute(f, row, 1); assert.equal(replay.currentPathUnverified, true); assert.equal(f.deleteCalls, 1);
  const wrong = fixture({ wrongConfirmationPath: true });
  const wrongRow = await preview(wrong, [{ relativePath: "data/wrong.csv", type: "file" }]);
  const { pending: rejectedReview } = await beginNativeReview(wrong, wrongRow);
  const rejection = assert.rejects(rejectedReview, /未核实|CONFIRM_REQUIRED|路径/);
  await wrong.receiveNative({ type: "confirm", phase: 1 });
  await rejection;
  assert.equal(wrong.deleteCalls, 0);
});

test("unknown association is shown on both native pages and cannot bypass review", async () => {
  const f = fixture({ registryUnknown: true }), row = await preview(f, [{ relativePath: "data/unknown.csv", type: "file" }]);
  await assert.rejects(execute(f, row), requiresReview);
  const { pending } = await beginNativeReview(f, row);
  assert.match(f.nativeHtml, /分支关联未核实/);
  await f.receiveNative({ type: "confirm", phase: 1 });
  assert.equal(f.posts.at(-1).type, "next");
  assert.match(f.nativeHtml, /分支关联未核实/);
  await assert.rejects(execute(f, row), requiresReview);
  await f.receiveNative({ type: "confirm", phase: 2 }); await pending;
  assert.equal((await execute(f, row)).state, "accepted"); assert.equal(f.deleteCalls, 1);
});

test("uncertain batch receipt is not retried before verification", async () => {
  const f = fixture(), row = await preview(f, [{ relativePath: "data/a.csv", type: "file" }, { relativePath: "data/b.csv", type: "file" }]);
  const { pending } = await beginNativeReview(f, row);
  await f.receiveNative({ type: "confirm", phase: 1 }); await f.receiveNative({ type: "confirm", phase: 2 }); await pending;
  f.failDelete(Object.assign(Error("ENTRY_IDENTITY_CHANGED"), { code: "ENTRY_IDENTITY_CHANGED", mutationStarted: true }));
  await assert.rejects(execute(f, row), /ENTRY_IDENTITY_CHANGED/);
  await assert.rejects(execute(f, row), /DELETE_RECEIPT_UNCERTAIN|HUMAN_REVIEW_REQUIRED/);
  assert.equal(f.deleteCalls, 1);
  assert.deepEqual([...f.gone], ["data/a.csv"]);
  await assert.rejects(f.gateway.call("file_cleanup_verify", { ...node, token: row.token, index: 0 }), /CLEANUP_NOT_VERIFIED|EXECUTOR_UNKNOWN/);
  const lost = fixture(), lostRow = await preview(lost, [{ relativePath: "data/lost.csv", type: "file" }]);
  const { pending: lostReview } = await beginNativeReview(lost, lostRow);
  await lost.receiveNative({ type: "confirm", phase: 1 }); await lost.receiveNative({ type: "confirm", phase: 2 }); await lostReview;
  lost.failDelete(Error("response lost"));
  await assert.rejects(execute(lost, lostRow), /response lost/);
  await assert.rejects(execute(lost, lostRow), /DELETE_RECEIPT_UNCERTAIN|HUMAN_REVIEW_REQUIRED/);
  assert.equal(lost.deleteCalls, 1);
  const failed = fixture(), failedRow = await preview(failed, [{ relativePath: "data/failed.csv", type: "file" }]);
  const { pending: failedReview } = await beginNativeReview(failed, failedRow);
  await failed.receiveNative({ type: "confirm", phase: 1 }); await failed.receiveNative({ type: "confirm", phase: 2 }); await failedReview;
  await execute(failed, failedRow); failed.finish("exit17", ["data/failed.csv"]);
  const observed = await failed.gateway.call("file_cleanup_status", { ...node, token: failedRow.token });
  assert.equal(observed.batchExecutorFailed.exitCode, 17); assert.equal(observed.executionOutcome, "failed");
  assert.ok(failed.failures.some(item => item.failure.exitCode === 17));
});

test("observations bind frozen target and root identities", async () => {
  const f = fixture(), row = await preview(f, [{ relativePath: "data/x.csv", type: "file" }]);
  const target = { key: "k1", relativePath: "data/x.csv", type: "file", backendToken: row.token, backendIndex: 0 };
  const observe = (item, identity) => f.gateway.call("file_cleanup_observe_batch", { ...node, observationId: "obs-1", targets: [item], rootIdentity: identity });
  assert.doesNotMatch(JSON.stringify(await observe(target, rootIdentity)), /TOKEN_/);
  assert.match(JSON.stringify(await observe({ ...target, relativePath: "data/other.csv" }, rootIdentity)), /TOKEN_TARGET_MISMATCH/);
  assert.match(JSON.stringify(await observe({ ...target, backendIndex: 1 }, rootIdentity)), /TOKEN_TARGET_MISMATCH/);
  assert.match(JSON.stringify(await observe(target, { path: worker.remotePath, dev: "99:9", ino: "1" })), /TOKEN_NODE_MISMATCH/);
  assert.match(JSON.stringify(await f.engine.observeBatch({ node: { ...row.node, id: "other" }, consumerRoot: root,
    observationId: "obs-other-node", targets: [target], rootIdentity, readConcurrency: 1 })), /TOKEN_NODE_MISMATCH/);
});

test("cleanup rejects invalid tokens, target types, and cross-project reuse", async () => {
  const f = fixture();
  await assert.rejects(f.gateway.call("file_cleanup_status", { ...node, token: "z".repeat(48) }), /INVALID_TOKEN/);
  await assert.rejects(preview(f, [{ relativePath: "data/x", type: "symlink" }]));
  assert.equal(f.actions.length, 0);
  const row = await preview(f, [{ relativePath: "data/x.csv", type: "file" }]);
  await assert.rejects(f.engine.status({ token: row.token, consumerRoot: otherRoot }), /CONSUMER_ROOT_MISMATCH/);
  assert.equal(f.deleteCalls, 0);
  const missingCapability = fixture({ omitPreview: true });
  await assert.rejects(preview(missingCapability, [{ relativePath: "data/x.csv", type: "file" }]), /UNAVAILABLE|CAPABILITY|UNSUPPORTED/);
  assert.equal(missingCapability.actions.length, 0);
});
