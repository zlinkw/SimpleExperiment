const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.ES2022, true);
const wanted = ["withUiCommandStatus", "handleMessageCore", "manualGpuSnapshot", "manualSchedulerSnapshot", "restartRealtimeStream", "resumeRealtimeStream", "resumeNetwork", "ensureRealtimeConnected"];
test("version checks and window network pause do not acquire a project-wide write lease", async () => {
  const legacyMethod = require("../_helpers/legacyMethod");
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  let businessChecks = 0;
  const sandbox = { require: id => { assert.equal(id, "../updates/Bootstrap"); return { assertBusinessAllowed() { businessChecks += 1; } }; } };
  vm.runInNewContext(ts.transpileModule("globalThis.action = {" + legacyMethod(source, "withHostOperationLease(actionType, actionLabel, operation, options = {})") + "};", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  const host = { hostOperationLease: { run: () => { throw Error("unexpected broad lease"); } } };
  const actions = ["verify-agent-version", "verifyAgentVersion", "simpleExperiment.verifyAgentVersion",
    "pause-network", "pauseAll", "pauseAllNetworkActivity", "simpleExperiment.pauseAllNetworkActivity"];
  for (const action of actions) {
    let entered = false;
    assert.equal(await sandbox.action.withHostOperationLease.call(host, action, action, async () => { entered = true; return 42; }), 42);
    assert.equal(entered, true);
  }
  assert.equal(businessChecks, actions.length);
});
const cls = ast.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === "RealtimeTunnelPanelProvider");
const code = cls.members.filter(n => wanted.includes(n.name?.getText(ast))).map(n => n.getText(ast)).join("\n");
const context = { PLAN_SUBMISSION_COMMANDS: new Set(), localCommandReleasesAfterTrigger: () => false,
  getSafeCommand: m => m.command, stringField: (message, key) => typeof message[key] === "string" ? message[key] : "", booleanField: () => false, isUiCommandRemotePending: () => false, isUiCommandCancelled: () => false,
  errorMessage: e => e.message, actionErrorSuggestion: () => "", hostOperationLeaseActionLabel: c => c, compactSensitiveText: x => x,
  OperationOutcome_1: { operationOutcomeFor: () => ({}) }, vscode: { window: { showErrorMessage: async () => undefined } },
  workspaceRoot: () => "C:/synthetic", WorkerProgressQuery: { executionProgressSnapshot: live => live } };
const retired = ast.statements.find(n => ts.isVariableStatement(n) && n.declarationList.declarations.some(d => d.name.getText(ast) === "RETIRED_GIT_COMMANDS")).getText(ast);
const Host = vm.runInNewContext(ts.transpileModule(`${retired}\nclass Host {${code}}; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);

function fixture() {
  const statuses = [], h = new Host();
  const client = { getGpu: async () => {}, getWorkerTasks: async () => ({ executionOnly: true, queryComplete: true, capabilities: { taskLifecycle: 2 }, tasks: [] }), reconnect: async () => {}, connect: async () => {},
    diagnostics: () => ({ endpoints: [] }), resume() {} };
  Object.assign(h, { client, projectContextGeneration: 1, captureProjectContext: () => ({ root: "C:/synthetic" }), projectContextIsCurrent: () => true, panelLifecycleState: "ready", projectBootstrapPromise: Promise.resolve(),
    budget: { isPaused: () => false, resume() {} }, effectiveConnectionMode: () => "xshell", isRealtimeMode: () => true,
    extensionRuntimeVersionState: () => ({ reloadRequired: false }), beginSimpleSftpCapabilityLaunch() {},
    postUiCommandStatus: (_id, status) => statuses.push(status), finishPlanSubmissionProgress() {}, recordActionError() {}, postState() {},
    applyTrafficScheduling() {}, pushLocalWorkerAvailability: async () => {}, clearOfflineImport: async () => {},
    restoreRemotePlanOperations: async () => {}, reconcileStalePlanRunOperations: async () => {},
    workerActionTargets: () => [{ id: "w" }], cachedWorkerTaskSnapshot: () => undefined,
    storeWorkerTaskSnapshot: (_key, value) => { h.savedSnapshot = value; } });
  return { h, client, statuses };
}
async function run(h, command) { await h.withUiCommandStatus("id", command, {}, () => h.handleMessageCore({ command }, command)); }

test("isolation review reports resumed, changed and cancelled outcomes separately", async () => {
  for (const status of ["queued", "blocked", "cancelled", "changed"]) {
    const { h, statuses } = fixture();
    await h.withUiCommandStatus("id", "recheckOutputIsolation", {}, async () => ({ status }));
    assert.deepEqual(statuses, ["running", status === "queued" ? "completed" : "cancelled"], status);
  }
});

test("all artifact sync routes keep cancellation and failure receipts, including partial transfers", async () => {
  for (const command of ["refreshJobArtifacts", "retryJobArtifactSync", "syncPendingPlanArtifacts", "syncAllResultArtifacts"]) {
    for (const status of ["completed", "partial", "failed", "cancelled"]) {
      const { h, statuses } = fixture();
      let notice;
      Object.assign(h, { operationNoticeKey: () => "id", beginOperationProgressNotice() {},
        finishOperationProgressNotice: (_id, tone, message) => { notice = { tone, message }; } });
      await h.withUiCommandStatus("id", command, {}, async () => ({ status, message: "artifact report" }));
      assert.deepEqual(statuses, ["running", status === "partial" ? "failed" : status], command);
      assert.equal(notice.message, "artifact report");
      assert.equal(notice.tone, status === "completed" ? "succeeded" : status === "cancelled" ? "cancelled" : "failed");
    }
  }
});

test("manual offline snapshots and reconnect report failure instead of completion", async () => {
  for (const command of ["manualGpuSnapshot", "manualSchedulerSnapshot", "restart"]) {
    const { h, statuses } = fixture(); h.effectiveConnectionMode = () => "offline_import";
    await run(h, command); assert.deepEqual(statuses, ["running", "failed"], command);
  }
});

test("manual transport failures are visible while successful snapshots complete", async () => {
  for (const [command, method] of [["manualGpuSnapshot", "getGpu"], ["restart", "reconnect"]]) {
    const { h, client, statuses } = fixture(); client[method] = async () => { throw Error("connection failed"); };
    await run(h, command); assert.deepEqual(statuses, ["running", "failed"]); assert.equal(h.lastError, "connection failed", command);
    statuses.length = 0; client[method] = async () => {}; await run(h, command); assert.deepEqual(statuses, ["running", "completed"]);
  }
});

test("scheduler refresh uses complete Worker inventory and reports unavailable or incomplete reads", async () => {
  const { h, client, statuses } = fixture(); let request;
  client.getWorkerTasks = async (id, options) => { request = { id, options }; return { executionOnly: true, queryComplete: true, capabilities: { taskLifecycle: 2 }, tasks: [] }; };
  await run(h, "manualSchedulerSnapshot");
  assert.deepEqual(statuses, ["running", "completed"]); assert.equal(request.id, "w"); assert.equal(request.options.executionOnly, true);
  assert.equal(h.savedSnapshot.queryComplete, true);
  statuses.length = 0; client.getWorkerTasks = async () => ({ executionOnly: true, queryComplete: false });
  await run(h, "manualSchedulerSnapshot"); assert.deepEqual(statuses, ["running", "failed"]);
  statuses.length = 0; client.getWorkerTasks = async () => { throw Error("worker unavailable"); };
  await run(h, "manualSchedulerSnapshot"); assert.deepEqual(statuses, ["running", "failed"]); assert.equal(h.lastError, "worker unavailable");
});

test("resume waits for failure; background connection remains tolerant", async () => {
  const { h, client, statuses } = fixture(); let reject;
  client.connect = () => new Promise((_, fail) => { reject = fail; });
  const pending = run(h, "resumeNetwork"); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(statuses, ["running"]); reject(Error("connection failed")); await pending;
  assert.deepEqual(statuses, ["running", "failed"]); assert.equal(h.lastError, "connection failed");
  client.connect = async () => { throw Error("background failed"); };
  await h.ensureRealtimeConnected("background tunnels launched"); assert.equal(h.lastError, "background failed");
});

test("resuming stream distinguishes disconnected endpoints from intentional low-traffic closure", async () => {
  const { h, client, statuses } = fixture();
  client.diagnostics = () => ({ endpoints: [{ streamStatus: "disconnected" }] });
  await run(h, "resumeStream"); assert.deepEqual(statuses, ["running", "failed"]);
  statuses.length = 0; client.diagnostics = () => ({ endpoints: [{ streamStatus: "disconnected" }], displayAutoRefreshDisabled: true, displayAutoClosed: true });
  await run(h, "resumeStream"); assert.deepEqual(statuses, ["running", "completed"]);
});
