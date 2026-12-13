const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
let method, stateMethod, reviewRoute, statusMethod;
function visit(node) {
  if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "reviewStagedSlotDeletion") method = node.getText(ast);
  if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "isolatedDeleteState") stateMethod = node.getText(ast);
  if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "withUiCommandStatus") statusMethod = node.getText(ast);
  if (ts.isPropertyAssignment(node) && node.name.text === "tasks.artifactStageReview") reviewRoute = node.getText(ast);
  ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(method && stateMethod && statusMethod && reviewRoute);
const node = { kind: "remote", host: "worker", user: "u", port: 22, root: "/project" };
const recoverySshBinding = { alias: "worker", requestedUser: "u", requestedPort: 22, hostname: "worker", user: "u", port: 22 };
const destination = `clean_dir/job-${"a".repeat(48)}/slot`;
function harness() {
  const calls = [], transitions = [], prompts = []; let reviewCancelled = false;
  const entry = { originalId: "b".repeat(48), reviewId: "c".repeat(48), kind: "staged-slot", settled: false, open: true, uncertain: false,
    targets: [{ node: { ...node, id: "w" }, path: destination, type: "directory", backendToken: "b".repeat(48), backendDigest: "digest", rootIdentity: { inode: 1 }, recoverySshBinding }],
    groups: [{ token: "b".repeat(48), state: "unsent" }] };
  const status = { token: entry.originalId, digest: "digest", rootIdentity: { inode: 1 }, operationId: "op", states: ["completed"],
    targets: [{ destination, type: "directory" }] };
  const ctx = { path, Error, Set, Array, String, Object, crypto: require('node:crypto'), cleanupDigest: value => JSON.stringify(value),
    errorMessage: error => String(error?.message || error),
    guardCleanupSftpCall: async (host, _root, method, params, guard, _branch, observe) => {
      guard(); const result = await host.simpleSftpApiCall(method, params); observe?.(result); guard(); return result;
    },
    vscode: { window: { showWarningMessage: async text => { prompts.push(text); return "确认永久删除"; } } } };
  vm.createContext(ctx);
  vm.runInContext(ts.transpileModule(`class H { ${method} }; this.H = H`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, ctx);
  const h = new ctx.H();
  Object.assign(h, { client: {}, captureProjectContext: () => ({ root: "/local" }), projectContextIsCurrent: () => true,
    workerCodeSyncTargets: () => [{ id: "w" }], sftpServerOptions: () => ({ host: "worker", user: "u", port: 22, remotePath: "/project" }),
    isolatedDeleteState: async (_root, mode) => { transitions.push(mode); },
    simpleSftpApiCall: async (name, params) => {
      calls.push({ name, params });
      if (name === "files.cleanup.status") return params.settleIsolatedDelete && status.isolatedDelete?.phase === 'completed'
        ? { ...status, isolatedFinalized: true, isolatedDelete: { phase: 'completed', operationId: status.operationId, verifiedBy: 'active_absence', executorExitCode: 0 } } : status;
      if (name === "files.cleanup.observeBatch") return { ok: true, observationId: params.observationId,
        rootIdentity: { inode: 1 }, capabilities: { batchCleanupObservation: 1 },
        observations: [{ key: 'target', relativePath: destination, type: 'directory', status: 'gone', executorsChecked: true, executors: [] }] };
      if (name === "files.cleanup.isolationParentsPreview") return { eligible: true, isolationParentCleanup: true, includeIsolatedArtifacts: true,
        safety: { doubleConfirmation: 1, parentCwdRequired: 1 }, rootIdentity: { inode: 1 }, sourceIsolationTokens: [entry.originalId],
        token: "parent", digest: "parent-digest", targets: [], confirmationPaths: ["/project/" + destination] };
      if (name === "files.branchCleanup.review") {
        prompts.push("/project/" + destination, "/project/" + destination);
        return reviewCancelled ? { cancelled: true } : { ok: true, reviewed: 1, rejected: [], reviewId: 'a'.repeat(32) };
      }
      if (name === "files.cleanup.isolatedMaintenanceDelete") return { receipt: { operationId: "op", action: "delete-fast", phase: "completed", exitCode: 0 } };
      return {};
    } });
  return { h, entry, status, calls, transitions, prompts, window: ctx.vscode.window, cancelReview: () => { reviewCancelled = true; } };
}

test("slot deletion confirms the full destination twice before sending", async () => {
  const f = harness();
  assert.equal(await f.h.reviewStagedSlotDeletion("/local", f.entry), true);
  assert.equal(f.prompts.length, 2);
  assert.ok(f.prompts.every(text => text.includes("/project/" + destination)));
  assert.deepEqual(f.calls.map(call => call.name), ["files.cleanup.status", "files.cleanup.isolationParentsPreview", "files.branchCleanup.review", "files.cleanup.isolatedMaintenanceDelete", "files.cleanup.observeBatch"]);
  assert.equal(JSON.stringify(f.calls.find(call => call.name === "files.branchCleanup.review").params.requests), JSON.stringify([{ token: "parent", digest: "parent-digest", consumerRoot: "/local" }]));
  assert.deepEqual(f.transitions, ["admit", "close", "ack", "settle"]);
});

test("an accepted deletion remains pending for later review", async () => {
  const f = harness(), original = f.h.simpleSftpApiCall;
  const notices = [];
  f.window.showInformationMessage = async text => notices.push(text);
  f.h.simpleSftpApiCall = async (name, params) => name === "files.cleanup.isolatedMaintenanceDelete"
    ? (f.calls.push({ name, params }), { state: "accepted", token: f.entry.originalId, operationId: "op" })
    : original(name, params);
  assert.equal(await f.h.reviewStagedSlotDeletion("/local", f.entry), false);
  assert.deepEqual(f.transitions, ["admit", "close"]);
  assert.equal(f.prompts.length, 2);
  assert.match(notices[0], /已受理，尚未确认完成/);
});

test("slot isolation returns on admission and leaves deletion and sync for review", async () => {
  let release;
  function find(node) {
    if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "releaseJobStageBlockSlotsFromUi") release = node.getText(ast);
    ts.forEachChild(node, find);
  }
  find(ast);
  const identity = "a".repeat(64), generation = "b".repeat(64), calls = [], entries = [], slot = `simple_cluster/.simple-sftp-staging/d-${identity.slice(0, 24)}/0`;
  const block = { identity, destination: { id: "w", host: "worker" }, scope: "s", lane: 0,
    releaseCandidate: true, incomingGeneration: generation, slots: [{ path: slot, generation, slot: 0 }] };
  const ctx = { workspaceRoot: () => "/local", mcpInvocation: { getStore: () => undefined }, path: require("node:path"), stagedSlotReleaseEvidenceReady: () => true, errorMessage: error => error.message,
    artifactStageBlockFromError: value => value.stageBlock, crypto: require("node:crypto"),
    vscode: { window: { showWarningMessage: async () => "确认释放此暂存槽" } }, Date, Number, String, Array, JSON, Error };
  vm.createContext(ctx);
  vm.runInContext(ts.transpileModule(`class H { ${release} }; this.H = H`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, ctx);
  const h = new ctx.H();
  Object.assign(h, { client: {}, projectContextGeneration: 1, readSimpleSftpCapabilities: async () => ({}),
    loadDistributedQueue: async () => ({ plans: [{ id: "p", jobs: [{ index: 0, commandId: "c", artifactStageBlock: block }] }] }),
    workerCodeSyncTargets: () => [{ id: "w" }], sftpServerOptions: () => ({ host: "worker", user: "u", port: 22, remotePath: "/project" }),
    isolatedDeleteState: async (_root, mode, entry) => entries.push({ mode, entry }), recordActionError: () => {},
    simpleSftpApiCall: async (name, params) => {
      calls.push(name);
      if (name === "files.cleanup.stagedSlots" || name === "files.cleanup.preview")
        assert.deepEqual({ ...params.node }, { ...node, id: "w" });
      if (name === "files.cleanup.stagedSlots") return { expiry: { ms: 86400000 }, candidates: [{ relativePath: slot, generation, status: "committed", releaseCandidate: true }] };
      if (name === "files.cleanup.preview") return { token: "token", digest: "digest", rootIdentity: {}, safety: { backgroundIsolatedDelete: 1, isolationCompletionReceipt: 1, userConfirmedSlotRelease: 1 },
        targets: [{ ...params.targets[0], absolutePath: "/project/" + slot }] };
      if (name === "files.cleanup.execute") return { state: "accepted", token: "token", operationId: "op" };
      return {};
    } });
  const result = await h.releaseJobStageBlockSlotsFromUi({ planId: "p", jobIndex: 0, commandId: "c" });
  assert.equal(result.status, "submitted");
  assert.match(result.message, /尚未确认完成/);
  assert.match(result.message, /隔离完成后即可重试产物同步/);
  assert.deepEqual(calls, ["files.cleanup.stagedSlots", "files.cleanup.preview", "files.cleanup.confirm", "files.cleanup.execute"]);
  assert.equal(entries[0].mode, "reserve");
  assert.equal(entries[0].entry.groups[0].state, "unsent");
  const api = h.simpleSftpApiCall;
  h.simpleSftpApiCall = async (name, params) => {
    if (name === "files.cleanup.execute") { calls.push(name); throw new Error("connection lost"); }
    return api(name, params);
  };
  const uncertain = await h.releaseJobStageBlockSlotsFromUi({ planId: "p", jobIndex: 0, commandId: "c" });
  assert.equal(uncertain.status, "unknown");
  assert.match(uncertain.message, /结果未知.*connection lost/);
  assert.equal(calls.filter(name => name === "files.cleanup.execute").length, 2);
});

test("an unknown original request can only be queried", async () => {
  const f = harness(); f.entry.open = false; f.entry.groups[0] = { token: f.entry.originalId, state: "admitted", operationId: "op" };
  f.status.isolatedDelete = { phase: "unknown" };
  await assert.rejects(f.h.reviewStagedSlotDeletion("/local", f.entry), /不会重复发送/);
  assert.deepEqual(f.calls.map(call => call.name), ["files.cleanup.status"]);
  assert.deepEqual(f.transitions, []);
});

test("the panel never reports successful release for an unknown slot isolation request", async () => {
  const statuses = [], notices = [];
  const ctx = { PLAN_SUBMISSION_COMMANDS: new Set(), localCommandReleasesAfterTrigger: () => false,
    OperationOutcome_1: { operationOutcomeFor: (_error, status) => status }, actionErrorSuggestion: () => "" };
  const Host = vm.runInNewContext(ts.transpileModule(`class Host { ${statusMethod} }; Host;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  const h = Object.assign(new Host(), { captureProjectContext: () => ({}), projectContextIsCurrent: () => true,
    operationNoticeKey: () => "slot", beginOperationProgressNotice() {}, beginSimpleSftpCapabilityLaunch() {},
    postUiCommandStatus: (_id, status, _command, message) => statuses.push({ status, message }),
    finishOperationProgressNotice: (_key, tone, message) => notices.push({ tone, message }),
    finishPlanSubmissionProgress() {}, recordActionError() {}, postState() {} });
  const message = "隔离请求结果未知，保留原请求供核查。";
  await h.withUiCommandStatus("click", "releaseJobStageBlockSlots", {}, async () => ({ status: "unknown", message }));
  assert.equal(statuses[0].status, "running");
  assert.equal(statuses.at(-1).status, "unknown");
  assert.equal(statuses.at(-1).message, message);
  assert.deepEqual(notices, [{ tone: "failed", message }]);
});

test("MCP review binds the original isolation token and Worker, preserves native cancellation and never replays admission", async () => {
  require("../_helpers/registerTsRequire");
  const { ProjectGateway } = require("../../src/mcp/ProjectGateway.ts");
  const { createProjectAuthorization } = require("../../src/mcp/ProjectAuthorization.ts");
  const { mcpInvocation } = require("../../src/mcp/Invocation.ts");
  const f = harness(), root = path.resolve(__dirname, "../..");
  const workers = ["w", "other"].map(id => ({ id, host: id === "w" ? "worker" : "other", user: "u", port: 22, projectRoot: "/project" }));
  const grant = createProjectAuthorization(root);
  grant.workers = workers;
  f.h.captureProjectContext = () => ({ root });
  f.h.isolatedDeleteState = async (owner, mode, key) => {
    assert.equal(owner, root);
    assert.equal(mode, "get");
    return key.originalId === f.entry.originalId ? f.entry : undefined;
  };
  const methods = vm.runInNewContext(ts.transpileModule(`(function () { return { ${reviewRoute} }; })`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, { workspaceRoot: () => root, mcpInvocation }).call(f.h);
  const gateway = new ProjectGateway({ root: () => root, workers: () => workers, store: { get: () => grant }, methods: () => methods });
  const args = { workerId: "w", token: f.entry.originalId };
  const call = extra => gateway.call("job_artifact_stage_review", { ...args, ...extra });
  await assert.rejects(call({ confirm: true }), /Unknown/);
  await assert.rejects(call({ token: f.entry.reviewId }), /不存在或已结束/);
  await assert.rejects(call({ workerId: "other" }), /不属于所选 Worker/);
  assert.equal(f.calls.length, 0);
  f.cancelReview();
  const cancelled = await call();
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.token, args.token);
  assert.deepEqual(f.calls.map(row => row.name), ["files.cleanup.status", "files.cleanup.isolationParentsPreview", "files.branchCleanup.review"]);
  f.entry.groups[0] = { token: args.token, state: "admitted", operationId: "op" };
  f.entry.open = false;
  f.status.isolatedDelete = { phase: "unknown" };
  const pending = await call();
  assert.equal(pending.status, "unknown");
  assert.equal(pending.token, args.token);
  assert.deepEqual(f.calls.slice(3).map(row => row.name), ["files.cleanup.status"]);
  f.entry.settled = true;
  await assert.rejects(call(), /不存在或已结束/);
  assert.equal(f.calls.length, 4);
});

test("a completed original receipt closes and settles the same request after restart", async () => {
  const f = harness(); f.entry.groups[0] = { token: f.entry.originalId, state: "admitted", operationId: "op" };
  f.status.isolatedDelete = { phase: "completed", receipt: { operationId: "op", action: "delete-fast", phase: "completed" } };
  assert.equal(await f.h.reviewStagedSlotDeletion("/local", f.entry), true);
  assert.deepEqual(f.calls.map(call => call.name), ["files.cleanup.status", "files.cleanup.status", "files.cleanup.observeBatch"]);
  assert.deepEqual(f.transitions, ["close", "ack", "settle"]);
  assert.equal(f.calls.at(-1).params.expectedRecoverySshBinding, recoverySshBinding);
});

test("a missing original SSH binding leaves the request unresolved", async () => {
  const f = harness(); delete f.entry.targets[0].recoverySshBinding;
  f.entry.groups[0] = { token: f.entry.originalId, state: "admitted", operationId: "op" };
  f.status.isolatedFinalized = true; delete f.status.targets;
  f.status.isolatedDelete = { phase: "completed", operationId: "op", verifiedBy: "active_absence", executorExitCode: 0 };
  await assert.rejects(f.h.reviewStagedSlotDeletion("/local", f.entry), /原 SSH 目标未冻结/);
  assert.deepEqual(f.transitions, []);
  assert.equal(f.calls.some(call => call.name === "files.cleanup.observeBatch"), false);
});

test("identity-only isolated completion is rechecked against the original target before settlement", async () => {
  const f = harness(); f.entry.open = false; f.entry.groups[0] = { token: f.entry.originalId, state: 'admitted', operationId: 'op' };
  delete f.status.targets; delete f.status.states;
  f.status.isolatedFinalized = true; f.status.isolatedDelete = { phase: 'completed', operationId: 'op', verifiedBy: 'active_absence', executorExitCode: 0 };
  assert.equal(await f.h.reviewStagedSlotDeletion('/local', f.entry), true);
  assert.deepEqual(f.calls.map(call => call.name), ['files.cleanup.status', 'files.cleanup.observeBatch']);
  assert.deepEqual(f.transitions, ['ack', 'settle']);
  const bad = harness(); bad.entry.open = false; bad.entry.groups[0] = { token: bad.entry.originalId, state: 'admitted', operationId: 'op' };
  delete bad.status.targets; bad.status.isolatedFinalized = true;
  bad.status.isolatedDelete = { phase: 'completed', operationId: 'other', verifiedBy: 'active_absence' };
  await assert.rejects(bad.h.reviewStagedSlotDeletion('/local', bad.entry), /身份无法核实/);
  assert.deepEqual(bad.transitions, []);
  bad.status.isolatedDelete.operationId = 'op'; bad.status.statusQueryError = 'LEASE_RELEASE_FAILED';
  await assert.rejects(bad.h.reviewStagedSlotDeletion('/local', bad.entry), /状态未核实：LEASE_RELEASE_FAILED/);
  assert.deepEqual(bad.transitions, []);
});

test("an old completion marker without executor exit cannot settle the request", async () => {
  const f = harness(); f.entry.open = false; f.entry.groups[0] = { token: f.entry.originalId, state: "admitted", operationId: "op" };
  delete f.status.targets; f.status.isolatedFinalized = true;
  f.status.isolatedDelete = { phase: "completed", operationId: "op", verifiedBy: "active_absence" };
  await assert.rejects(f.h.reviewStagedSlotDeletion("/local", f.entry), /结果尚未确认/);
  assert.deepEqual(f.transitions, []); assert.equal(f.calls.some(call => call.name === "files.cleanup.observeBatch"), false);
});

test("absent target with a nonzero remote exit remains a visible failure", async () => {
  const f = harness(); f.entry.groups[0] = { token: f.entry.originalId, state: "admitted", operationId: "op" };
  delete f.status.targets; f.status.isolatedFinalized = true;
  const failure = { code: "FAILED", exitCode: 9, endProof: "remote_window_exit" };
  f.status.isolatedDelete = { phase: "completed", operationId: "op", verifiedBy: "active_absence", executorFailure: failure };
  assert.equal(await f.h.reviewStagedSlotDeletion("/local", f.entry), false);
  assert.deepEqual(f.transitions, ["close", "ack", "settle"]);
  assert.match(f.prompts.at(-1), /退出码 9/);
});

test("a finished request stays pending when the current path or executor is unverified", async () => {
  for (const observation of [{ status: 'present', executorsChecked: true, executors: [] },
    { status: 'gone', executorsChecked: false, executors: [] }, { status: 'gone', executorsChecked: true, executors: [{}] }]) {
    const f = harness(), original = f.h.simpleSftpApiCall;
    f.entry.groups[0] = { token: f.entry.originalId, state: 'admitted', operationId: 'op' };
    f.status.isolatedDelete = { phase: 'completed', operationId: 'op', verifiedBy: 'active_absence' };
    f.h.simpleSftpApiCall = async (name, params) => {
      const result = await original(name, params);
      if (name === 'files.cleanup.observeBatch') Object.assign(result.observations[0], observation);
      return result;
    };
    await assert.rejects(f.h.reviewStagedSlotDeletion('/local', f.entry), /本轮未核实/);
    assert.deepEqual(f.transitions, []);
  }
});

test("a known finished executor may settle through status without resending deletion", async () => {
  const f = harness(), original = f.h.simpleSftpApiCall;
  f.entry.groups[0] = { token: f.entry.originalId, state: 'admitted', operationId: 'op' };
  f.status.isolatedDelete = { phase: 'unknown', operationId: 'op', executorStopped: true, endProof: 'remote_window_exit', error: { exitCode: 0 } };
  f.h.simpleSftpApiCall = async (name, params) => {
    if (name === 'files.cleanup.status' && params.settleIsolatedDelete)
      f.status.isolatedDelete = { phase: 'completed', operationId: 'op', verifiedBy: 'active_absence' };
    return original(name, params);
  };
  assert.equal(await f.h.reviewStagedSlotDeletion('/local', f.entry), true);
  assert.deepEqual(f.calls.map(call => call.name), ['files.cleanup.status', 'files.cleanup.status', 'files.cleanup.observeBatch']);
  assert.equal(f.calls[1].params.settleIsolatedDelete, true);
});

test("cancelling the second confirmation sends no deletion", async () => {
  const f = harness();
  f.cancelReview();
  assert.equal(await f.h.reviewStagedSlotDeletion("/local", f.entry), false);
  assert.equal(f.calls.some(row => row.name === "files.cleanup.isolatedMaintenanceDelete"), false);
  assert.deepEqual(f.transitions, []);
});

test("a changed review identity stops before confirmation or deletion", async () => {
  const other = harness(); other.status.node = { ...node, id: "different" };
  await assert.rejects(other.h.reviewStagedSlotDeletion("/local", other.entry), /身份无法核实/);
  assert.equal(other.calls.length, 1); assert.equal(other.prompts.length, 0);
  const f = harness(); f.status.rootIdentity = { inode: 2 };
  await assert.rejects(f.h.reviewStagedSlotDeletion("/local", f.entry), /身份无法核实/);
  assert.equal(f.calls.length, 1); assert.equal(f.prompts.length, 0);
});

test("revoking project authorization during native review sends no deletion", async () => {
  const f = harness(), call = f.h.simpleSftpApiCall; let allowed = true;
  f.h.simpleSftpApiCall = async (name, params) => { const result = await call(name, params); if (name === 'files.branchCleanup.review') allowed = false; return result; };
  f.h.revokeScopeReviewOnError = async (_identity, error) => { throw error; };
  await assert.rejects(f.h.reviewStagedSlotDeletion('/local', f.entry, () => { if (!allowed) throw Error('AUTHORIZATION_REVOKED'); }), /AUTHORIZATION_REVOKED/);
  assert.equal(f.calls.some(row => row.name === 'files.cleanup.isolatedMaintenanceDelete'), false);
});

test("a stale review root makes no API or state call", async () => {
  for (const ended of [false, true]) {
    const f = harness();
    f.h.captureProjectContext = () => ({ root: "/other" });
    if (ended) { f.entry.open = false; f.entry.groups[0].state = "ended"; f.entry.groups[0].operationId = "op"; }
    await assert.rejects(f.h.reviewStagedSlotDeletion("/local", f.entry), /项目或连接已变化/);
    assert.deepEqual(f.calls, []); assert.deepEqual(f.transitions, []);
  }
});

test("a project switch while settling does not report success", async () => {
  const f = harness(); f.entry.open = false; f.entry.groups[0].state = "ended"; f.entry.groups[0].operationId = "op";
  f.status.isolatedDelete = { phase: "completed", operationId: "op", verifiedBy: "active_absence" };
  let current = true;
  f.h.projectContextIsCurrent = () => current;
  f.h.isolatedDeleteState = async (_root, mode) => { f.transitions.push(mode); current = false; };
  await assert.rejects(f.h.reviewStagedSlotDeletion("/local", f.entry), /项目或连接已变化/);
  assert.deepEqual(f.transitions, ["settle"]); assert.deepEqual(f.calls.map(call => call.name), ["files.cleanup.status", "files.cleanup.status", "files.cleanup.observeBatch"]);
});

function connectState(...fixtures) {
  let persisted = { operations: {}, pendingCacheCleanups: {}, pendingIsolatedDeletes: {} }, tail = Promise.resolve();
  const ctx = { path, process, Object, Array, String, Set, JSON, Date, Error,
    PROJECT_LOCAL_OPERATIONS_PATH: "local/operations.json", fs: { mkdir: async () => {} },
    readLocalOperationsEnvelope: async () => structuredClone(persisted),
    atomicWriteText: async (_file, text, options) => { await options.beforeRename(); persisted = JSON.parse(text); } };
  vm.createContext(ctx);
  vm.runInContext(ts.transpileModule(`class H { ${stateMethod} }; this.H = H`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, ctx);
  for (const fixture of fixtures) {
    fixture.h.isolatedDeleteState = ctx.H.prototype.isolatedDeleteState;
    fixture.h.withLocalOperationsLease = async (_root, work) => {
      const previous = tail; let release;
      tail = new Promise(resolve => { release = resolve; });
      await previous;
      try { return await work({ assertHeld: async () => {} }); } finally { release(); }
    };
  }
  return () => structuredClone(persisted);
}

test("real state admission undoes a proven pre-send context change", async () => {
  const f = harness(); connectState(f);
  let revoked;
  f.h.revokeScopeReviewOnError = async (identity, error) => { revoked = identity; throw error; };
  await f.h.isolatedDeleteState("/local", "reserve", f.entry);
  let current = true;
  f.h.projectContextIsCurrent = () => current;
  const original = f.h.isolatedDeleteState;
  f.h.isolatedDeleteState = async function(root, mode, entry) {
    const result = await original.call(this, root, mode, entry);
    if (mode === "admit") current = false;
    return result;
  };
  await assert.rejects(f.h.reviewStagedSlotDeletion("/local", f.entry), /项目或连接已变化/);
  assert.equal(revoked.reviewId, 'a'.repeat(32));
  assert.equal(f.calls.some(row => row.name === "files.cleanup.isolatedMaintenanceDelete"), false);
  const stored = await original.call(f.h, "/local", "get", f.entry);
  assert.equal(stored.open, true); assert.equal(stored.groups[0].state, "unsent");
});

test("a proven pre-send failure leaves the original slot review open for a fresh native decision", async () => {
  const a = harness(), b = harness(); connectState(a, b);
  await a.h.isolatedDeleteState("/local", "reserve", a.entry);
  const invoke = a.h.simpleSftpApiCall;
  let revoked;
  a.h.revokeScopeReviewOnError = async (identity, error) => { revoked = identity; throw error; };
  a.h.simpleSftpApiCall = async (name, params) => {
    if (name === "files.cleanup.isolatedMaintenanceDelete")
      throw Object.assign(new Error("connection unavailable before send"), { sftpNotStarted: true });
    return invoke(name, params);
  };
  await assert.rejects(a.h.reviewStagedSlotDeletion("/local", a.entry), /connection unavailable before send/);
  assert.equal(revoked.reviewId, "a".repeat(32));
  const retry = await b.h.isolatedDeleteState("/local", "get", a.entry);
  assert.equal(retry.groups[0].state, "unsent");
  assert.equal(retry.open, true);
  b.cancelReview();
  const result = await b.h.reviewStagedSlotDeletion("/local", retry, undefined, true);
  assert.equal(result.status, "cancelled");
  assert.deepEqual(b.calls.map(call => call.name), ["files.cleanup.status", "files.cleanup.isolationParentsPreview", "files.branchCleanup.review"]);
});

for (const response of ["refused", "error", "foreign", "lost"]) test("slot result requires the exact review for withdrawal: " + response, async () => {
  const f = harness(); connectState(f);
  await f.h.isolatedDeleteState("/local", "reserve", f.entry);
  const invoke = f.h.simpleSftpApiCall;
  let revoked, requests = 0;
  f.h.revokeScopeReviewOnError = async (identity, error) => { revoked = identity; throw error; };
  f.h.simpleSftpApiCall = async (name, params) => {
    if (name !== "files.cleanup.isolatedMaintenanceDelete") return invoke(name, params);
    requests++;
    const data = { state: "failed", notStarted: true, token: params.token, digest: params.digest, operationId: "op",
      parentCleanupToken: response === "foreign" ? "other" : params.parentCleanupToken, reason: "refused" };
    if (response === "lost") throw Error("response unavailable");
    if (response === "error") throw Object.assign(Error("refused"), { apiData: data });
    return data;
  };
  const work = f.h.reviewStagedSlotDeletion("/local", f.entry, undefined, true);
  const blocked = response === "foreign" || response === "lost";
  if (blocked) assert.equal((await work).status, "unknown");
  else await assert.rejects(work, /refused/);
  const saved = await f.h.isolatedDeleteState("/local", "get", f.entry);
  assert.equal(requests, 1); assert.equal(saved.open, !blocked);
  assert.equal(saved.groups[0].state, blocked ? "admitted" : "unsent");
  assert.equal(saved.groups[0].parentCleanupToken, blocked ? "parent" : undefined);
  assert.equal(revoked?.token, blocked ? undefined : "parent");
});

for (const scenario of ["notStarted", "exited", "wrong-review", "busy", "no-release", "offline", "live"])
test("restart observes the exact original slot review without resending: " + scenario, async () => {
  const a = harness(), b = harness(); connectState(a, b);
  await a.h.isolatedDeleteState("/local", "reserve", a.entry);
  const admission = { ...a.entry, token: a.entry.originalId, operationId: "op", parentCleanupToken: "first" };
  await a.h.isolatedDeleteState("/local", "admit", admission);
  await a.h.isolatedDeleteState("/local", "close", admission);
  const original = await b.h.isolatedDeleteState("/local", "get", a.entry);
  b.status.isolatedDelete = { operationId: "op", parentCleanupToken: "first", ...(scenario === "exited"
    ? {phase:"unknown", executorStopped:true, endProof:"remote_window_exit", error:{exitCode:1}}
    : {phase:"failed", error:{notStarted:true}}) };
  const invoke = b.h.simpleSftpApiCall;
  b.h.simpleSftpApiCall = async (name, params) => {
    const result = await invoke(name, params);
    if (params.settleIsolatedDelete) {
      assert.equal(params.parentCleanupToken, "first");
      if (scenario === "offline") throw new Error("offline");
      return { ...result, isolatedReviewReleased: scenario !== "no-release", settlementPending: scenario === "busy",
        isolatedDelete: { ...result.isolatedDelete, parentCleanupToken: scenario === "wrong-review" ? "different" : "first" } };
    }
    if (name === "files.cleanup.observeBatch") Object.assign(result.observations[0],
      { status:"present", executors: scenario === "live" ? ["executor"] : [] });
    return result;
  };
  const work = b.h.reviewStagedSlotDeletion("/local", original, undefined, true);
  const eligible = ["notStarted", "exited"].includes(scenario);
  if (scenario === "wrong-review") await assert.rejects(work, /身份无法核实/);
  else assert.equal((await work).status, eligible ? "failed" : "unknown");
  const saved = await b.h.isolatedDeleteState("/local", "get", a.entry);
  assert.equal(saved.open, eligible); assert.equal(saved.groups[0].state, eligible ? "unsent" : "admitted");
  assert.ok(b.calls.every(c => ["files.cleanup.status","files.cleanup.observeBatch"].includes(c.name)));
  assert.equal(b.prompts.length, 0);
  if (eligible) {
    await b.h.isolatedDeleteState("/local", "admit", { ...admission, parentCleanupToken: "next" });
    for (const mode of ["close","unadmit","ack","reopen"])
      await assert.rejects(a.h.isolatedDeleteState("/local", mode, admission), /IDENTITY_CHANGED/);
  }
});

test("real state survives Host replacement after ack and rejects a second overlapping reservation", async () => {
  const a = harness(), b = harness(); connectState(a, b);
  await a.h.isolatedDeleteState("/local", "reserve", a.entry);
  const competing = structuredClone(b.entry); competing.originalId = "d".repeat(48); competing.reviewId = "e".repeat(48);
  competing.groups[0].token = competing.originalId; competing.targets[0].backendToken = competing.originalId;
  await assert.rejects(b.h.isolatedDeleteState("/local", "reserve", competing), /原删除请求尚未确认/);
  await a.h.isolatedDeleteState("/local", "admit", { ...a.entry, token: a.entry.originalId, operationId: "op" });
  await a.h.isolatedDeleteState("/local", "close", { ...a.entry, uncertain: false });
  await a.h.isolatedDeleteState("/local", "ack", { ...a.entry, token: a.entry.originalId, operationId: "op" });
  const reloaded = await b.h.isolatedDeleteState("/local", "get", a.entry);
  assert.equal(reloaded.groups[0].state, "ended");
  b.status.isolatedDelete = { phase: "completed", operationId: "op", verifiedBy: "active_absence" };
  assert.equal(await b.h.reviewStagedSlotDeletion("/local", reloaded), true);
  assert.equal((await b.h.isolatedDeleteState("/local", "get", a.entry)).settled, true);
  assert.deepEqual(b.calls.map(call => call.name), ["files.cleanup.status", "files.cleanup.status", "files.cleanup.observeBatch"]);
});

test("cancelled review remains reachable and admitted unknown cannot be replayed by another Host", async () => {
  const a = harness(), b = harness(); connectState(a, b);
  await a.h.isolatedDeleteState("/local", "reserve", a.entry);
  a.cancelReview();
  assert.equal(await a.h.reviewStagedSlotDeletion("/local", a.entry), false);
  const [saved] = await b.h.isolatedDeleteState("/local", "list", {});
  assert.equal(saved.kind, "staged-slot"); assert.equal(saved.groups[0].state, "unsent");
  await a.h.isolatedDeleteState("/local", "admit", { ...saved, token: saved.originalId, operationId: "op" });
  await a.h.isolatedDeleteState("/local", "close", { ...saved, uncertain: false });
  const unknown = await b.h.isolatedDeleteState("/local", "get", saved);
  b.status.isolatedDelete = { phase: "unknown" };
  await assert.rejects(b.h.reviewStagedSlotDeletion("/local", unknown), /不会重复发送/);
  assert.deepEqual(b.calls.map(call => call.name), ["files.cleanup.status"]);
  assert.equal((await b.h.isolatedDeleteState("/local", "get", saved)).groups[0].state, "admitted");
});
