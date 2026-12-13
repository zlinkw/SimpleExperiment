const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { runOperationMatchesTarget } = require("../../dist/features/RunOperations");

function readWithLegacyFallback(primary, legacy) {
  const p = path.join(__dirname, primary);
  const l = path.join(__dirname, legacy);
  let txt = "";
  try { txt = fs.readFileSync(p, "utf8"); } catch {}
  if (txt && txt.includes("async abortSchedulerFromUi(message") ) return txt;
  if (txt && txt.includes("def stop_scheduler_operation(") ) return txt;
  try { const lt = fs.readFileSync(l, "utf8"); if (lt && lt.length > txt.length) return lt; } catch {}
  return txt;
}
const extensionSource = readWithLegacyFallback("../../src/extension.ts", "../../src/extension/legacy.ts");
const agentSource = readWithLegacyFallback("../../src/clusterAgentRuntime.ts", "../../src/clusterAgentRuntime.legacy.ts");
const panelSource = fs.readFileSync(path.join(__dirname, "../../src/ui/PanelHtml.legacy.ts"), "utf8");

test("abortSchedulerFromUi routes through an identity-bound stop and reconciles its result", () => {
  const start = extensionSource.indexOf("async abortSchedulerFromUi(message");
  const end = extensionSource.indexOf("private clearLocalOperationCachesForOp(", start);
  const body = extensionSource.slice(start, end);
  // 不再仅写控制文件 abort_cleanup / 调用 client.abortScheduler / 直连 /api/scheduler/abort
  assert.ok(!/action:\s*"abort_cleanup"/.test(body), "must not use abort_cleanup control-file path");
  assert.ok(!/client\.abortScheduler/.test(body), "must not call client.abortScheduler");
  assert.ok(!/\/api\/scheduler\/abort/.test(body), "must not hit scheduler/abort HTTP endpoint");
  // 统一走 stopExperimentRouted -> postWorkerTunnelAction stop-scheduler-operation
  assert.match(body, /stopExperimentRouted\(\{/);
  assert.match(body, /action:\s*"stop-scheduler-operation"/);
  // 未确认时保留运行记录，不重复发送停止请求。
  assert.match(body, /remainingActiveEvidence/);
  assert.equal((body.match(/stopExperimentRouted\(\{/g) || []).length, 1);
  assert.match(body, /result\.matchedOperations\.includes\(operationId\)/, "requires remote target confirmation");
  assert.match(body, /op\.status = "cancelled"/, "successful stop marks cancelled");
  assert.match(body, /remainingSummary/, "unknown path reports the exact returned activity identity");
  assert.doesNotMatch(body, /zlk-sch-/, "failed path does not invent a tmux prefix");
});

test("abortSchedulerFromUi clears scoped UI caches but preserves unowned temp files", () => {
  const start = extensionSource.indexOf("async abortSchedulerFromUi(message");
  const end = extensionSource.indexOf("private clearLocalOperationCachesForOp(", start);
  const body = extensionSource.slice(start, end);
  assert.match(body, /clearLocalOperationCachesForOp\(operationId\)/, "clears realtime/snapshot cache for op");
  assert.match(body, /cleanupSchedulerTmpForOp\(operationId, planFile\)/, "checks whether cleanup has a precise owner");
  assert.match(body, /调度状态保留 7 天用于排错/);
  const cleanupStart = extensionSource.indexOf("private cleanupSchedulerTmpForOp(opId: string, planFile: string)");
  const cleanupEnd = extensionSource.indexOf("async openScalarViewerFromUi", cleanupStart);
  const cleanup = extensionSource.slice(cleanupStart, cleanupEnd);
  assert.match(cleanup, /新调度状态保留 7 天/);
  assert.doesNotMatch(cleanup, /unlink|rmSync|rmdir|readdirSync/);
  // clearLocalOperationCachesForOp strips only the target op from lastRealtimeState/lastSnapshot
  const helper = agentSource.length && extensionSource.slice(extensionSource.indexOf("private clearLocalOperationCachesForOp(opId"), extensionSource.indexOf("private cleanupSchedulerTmpForOp(opId"));
  assert.match(helper, /delete ops\[opId\]/, "cache helper deletes only the target opId");
  assert.match(helper, /store\.operations = ops\.filter/, "cache helper filters array-shaped operations");
});

test("normal stop forwards the clicked operation id through actionBody", () => {
  assert.match(extensionSource, /operationId: stringField\(message, "operationId"\), remoteOperationId: stringField\(message, "remoteOperationId"\)/);
  assert.match(extensionSource, /if \(!routed\.ok\) throw new Error\("停止尚未确认/);
  assert.match(extensionSource, /confirmed\.map\(String\)\.includes\(String\(request\.targetOperationId/);
  assert.match(extensionSource, /operationId: target\.operationId, planFile: target\.planFile, type: "run-plan"/, "explicit Worker can stop an explicit remote operation");
});

test("stop buttons supply known Worker identity and describe the remote effect", () => {
  assert.match(panelSource, /workerId: "worker-id"/);
  assert.match(panelSource, /data-worker-id="' \+ escAttr\(abortWorker\)/);
  assert.match(panelSource, /data-worker-id="' \+ escAttr\(stopWorkerId\)/);
  assert.doesNotMatch(panelSource, /已提交到远端的任务不受影响/);
});

function stopControls() {
  const panel = require("../_helpers/panelFunction");
  const html = {};
  const context = vm.createContext({
    lastState: { setup: { workerTunnels: [{ id: "A" }, { id: "B", projectWorkDir: "/project" }, { id: "worker-b" }] } },
    workerAliasMapCacheSource: null, workerAliasMapCacheValue: null, EMPTY_WORKER_TUNNELS_FOR_ALIAS: [],
    uniqueText: xs => [...new Set(xs)], selectedExecutionPlanFile: "plans/test.yaml", selectedOperationHistoryIds: new Set(),
    collapsedExecutionPlanKeys: new Set(), expandedTaskLogs: {}, operationStatusFilter: "",
    executionRenderKeysCacheState: null, executionRenderKeysCacheValue: null,
    executionRenderKeysCacheLocalSignature: "", lastOperationSectionKey: "",
    stableSectionSignature: JSON.stringify, asArray: value => Array.isArray(value) ? value : [],
    taskSectionViewModelForState: () => ({ allRows: [], taskView: { selectedRows: [] } }),
    operationRowsForState: state => Object.values(state.operations || {}),
    compactTaskRowsForRenderStructureSignature: () => [], compactCapabilitiesForSignature: () => ({}),
    normalizeFileTransferRows: () => [], patchExecutionProgressDom() {},
    operationViewModelForState: () => ({ rows: [] }), renderFileTransferProgress: () => "",
    detailsOpenAttr: () => "",
    setHtmlIfChanged: (id, content) => { html[id] = content; },
    escAttr: String, esc: String, firstPathLike: () => "", treeAnchorId: () => "",
    operationIsFailureLike: () => false, operationIsCancelled: () => false,
    operationIsCompleted: status => status === "completed",
    operationDisplayMessage: () => "", operationErrorLine: () => "", operationRunningEvidenceWarning: () => "",
    renderOperationDetailPills: () => "", renderRemoteResultInspectionActions: () => "",
    operationTypeLabel: String, operationStatusLabel: String, operationTimestampView: () => ({}),
    renderTensorBoardLinksForRunning: () => "", renderOperationLogsWindowed: () => "",
    taskRowStatusClass: String, loadingPrefix: () => "", compactIdentifier: String, meaningfulValue: () => false,
  });
  const constants = ["PLAN_RUN_OPERATION_TYPES", "OPERATION_ACTIVE_MATCH_TOKENS", "OPERATION_RENDER_LIMIT",
    "OUTCOME_PENDING_HISTORY_TYPES", "OUTCOME_PENDING_ACTIVE_TOKENS"];
  const methods = ["workerAliasKey", "workerAliasValues", "resolveWorkerConfig", "workerAliasMap", "schedulerOperationWorkerId",
    "normalizePlanSelectionKey", "operationIsActive", "operationOutcomePendingHistory", "distributedPlanRecoveryView", "canAbortSchedulerOperation", "canStopQueuedJob",
    "renderOperationSection", "renderOperationItem", "executionRenderKeysForState", "operationSectionKey",
    "renderOperationSectionIfChanged", "compactOperationRowsForSignature", "operationRenderStructureStatus"];
  vm.runInContext([...constants.map(panel.declaration), ...methods.map(panel)].join("\n"), context);
  return { html, context };
}

test("operation cards and backup stop exclude local submissions and outcome-pending history", () => {
  const { html, context } = stopControls();
  for (const fields of [
    { type: "workflow-run", localSubmissionProgress: true, status: "running" },
    { type: "run-plan", localSubmissionProgress: true, status: "queued" },
    { type: "validate-plan", status: "outcome_pending" },
    { type: "operation_progress", action: "preflight-worker-task", status: "running" },
  ]) {
    const row = { operationId: "op", workerId: "worker-b", planFile: "plans/test.yaml", ...fields };
    context.renderOperationSection({ setup: context.lastState.setup, planFileInput: row.planFile, operations: { op: row } });
    assert.doesNotMatch(context.renderOperationItem(row, true), /data-command="abortScheduler"/, fields.type);
    assert.doesNotMatch(html.operationList, /data-command="abortScheduler"[^>]*data-operation-id="op"/);
    assert.match(html.executionControls, /data-command="stopAllPlans"[^>]*disabled/);
  }
  const run = { type: "reproduce-plan", status: "running", operationId: "real", planFile: "plans/test.yaml",
    schedulerOwnerWorkerId: "worker-b", reconcileEvidenceActive: true };
  context.renderOperationSection({ setup: context.lastState.setup, planFileInput: run.planFile, operations: { real: run } });
  assert.match(context.renderOperationItem(run, true), /data-command="abortScheduler"[^>]*data-operation-id="real"/);
  assert.match(html.operationList, /data-command="abortScheduler"[^>]*data-operation-id="real"/);
});

test("stop controls require a unique operation scoped to the selected project path", () => {
  const { html, context } = stopControls();
  const a = { type: "run-plan", status: "running", operationId: "a", workerId: "A", planFile: "./plans\\test.yaml" };
  const b = { ...a, operationId: "b", workerId: "B", planFile: "archive/plans/test.yaml", updatedAt: "2026-12-01" };
  const render = operations => context.renderOperationSection({ operations, setup: context.lastState.setup });
  render({ a, b });
  assert.match(html.executionControls, /data-command="stopExperiment" data-operation-id="a"/);
  assert.match(html.operationList, /data-command="abortScheduler" data-operation-id="a"/);
  render({ b });
  assert.match(html.operationList, /data-command="abortScheduler"[^>]*disabled/);
  b.planFile = "/project/plans/test.yaml";
  render({ b });
  assert.match(html.operationList, /data-command="abortScheduler" data-operation-id="b"/);
  b.planFile = "plans/test.yaml";
  render({ a, b });
  assert.match(html.executionControls, /data-command="stopExperiment" data-operation-id=""[^>]*disabled/);
  assert.match(html.operationList, /data-command="abortScheduler"[^>]*disabled[^>]*多个活动任务/);
  assert.match(context.renderOperationItem(b, true), /data-command="abortScheduler"[^>]*data-operation-id="b"/);
  render({ a, b: { ...b, selectedWorkerIds: ["A", "B"] } });
  assert.match(html.executionControls, /data-command="stopExperiment" data-operation-id=""[^>]*disabled/);
  assert.match(html.operationList, /data-command="abortScheduler"[^>]*disabled/);
  assert.match(context.renderOperationItem(a, true), /data-command="abortScheduler"[^>]*data-operation-id="a"/);
  context.selectedExecutionPlanFile = "";
  context.selectedExecutionPlanFiles = new Set(["plans/test.yaml", "plans/other.yaml"]);
  context.renderOperationSection({ setup: context.lastState.setup, operations: { a }, planFileInput: "plans/test.yaml" });
  assert.match(html.executionControls, /data-command="stopAndClearPlan" data-plan-file=""[^>]*disabled/);
  assert.match(html.operationList, /data-command="abortScheduler"[^>]*disabled/);
  context.selectedExecutionPlanFiles.delete("plans/test.yaml");
  b.planFile = "plans/other.yaml";
  context.renderOperationSection({ setup: context.lastState.setup, operations: { a, b }, planFileInput: "plans/test.yaml" });
  assert.match(html.operationList, /data-command="abortScheduler" data-operation-id="b"/);
  assert.match(html.executionControls, /data-command="stopAndClearPlan" data-plan-file="plans\/other.yaml"/);
  assert.doesNotMatch(html.executionControls, /data-operation-id="a"/);
});

test("stop-all availability follows queue-only updates without an operation event or a forced redraw", () => {
  const { html, context } = stopControls();
  const draw = status => {
    context.renderOperationSectionIfChanged({ operations: {}, distributedPlans: [
      { id: "workflow", planFile: "plans/test.yaml", jobs: [{ index: 0, lifecycleProtocol: 2, status,
        commandId: "task", workerId: "worker-b" }] },
    ] }, false);
    return html.executionControls.match(/<button[^>]*data-command="stopAllPlans"[^>]*>/)[0];
  };
  assert.doesNotMatch(draw("running"), /disabled/);
  assert.match(draw("completed"), /disabled/);
  assert.doesNotMatch(draw("queued"), /disabled/);
  const pending = { state: "pending", commandId: "task", workerId: "worker-b" };
  const job = { status:"unknown", lifecycleProtocol:2, executionState:"missing", workerId:"worker-b", commandId:"task" };
  assert.equal(context.canStopQueuedJob(job), false);
  assert.equal(context.canStopQueuedJob({ ...job, stopIntent:pending }), true);
  assert.equal(context.canStopQueuedJob({ ...job, stopIntent:{...pending,workerId:"worker-a"} }), false);
  assert.equal(context.canStopQueuedJob({ ...job, executionState:"exited" }), false);
  const op = { operationId:"task", type:"run-plan", status:"unknown", workerId:"worker-b", planFile:"plans/test.yaml", stopIntent:pending };
  assert.equal(context.canAbortSchedulerOperation(op), true);
  assert.equal(context.canAbortSchedulerOperation({ ...op, schedulerFinished:true }), false);
  assert.equal(context.canAbortSchedulerOperation({ ...op, operationId:"task-other" }), false);
  assert.equal(context.canAbortSchedulerOperation({ ...op, status:"completed" }), false);
  assert.equal(context.canAbortSchedulerOperation(op, [{jobs:[{ ...job, status:"completed" }]}]), false);
  assert.equal(context.canAbortSchedulerOperation(op, [{jobs:[{ ...job, status:"completed", workerId:"other" }]}]), true);
});

function stopHarness(response, initial = true) {
  const source = ts.createSourceFile("legacy.ts", extensionSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const methods = [];
  function visit(node) {
    if (ts.isMethodDeclaration(node) && ["stopExperimentRouted", "abortSchedulerFromUi", "resolveWorkerEndpointId",
      "workerAliasCandidates", "enabledWorkerConfigs", "planSchedulerWorkerId", "runOperationWorkerId"].includes(node.name?.getText(source))) methods.push(node.getText(source));
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.equal(methods.length, 7);
  const warnings = [], calls = [], cleared = [];
  const context = {
    Error, Date, Object, Array, String, Number, Map, Set,
    vscode: { window: { showWarningMessage: (msg) => warnings.push(msg), showErrorMessage: () => {}, showInformationMessage: () => {} } },
    uniqueStrings: (xs) => [...new Set(xs.filter(Boolean))],
    numberField: (row, key) => Number(row?.[key] || 0),
    operationResultPlanFile: (row) => String(row?.planFile || ""),
    usableSelectionKey: (value) => value,
    operationTerminal: (row) => ["completed", "failed", "cancelled"].includes(row?.status),
    activePlanStopOperation: require("../../dist/extension/PlanStopClearBatchHost").activePlanStopOperation,
    LONG_RUNNING_OPERATION_ACTIONS: new Set(["run-plan", "reproduce-plan"]),
    makeOpId: () => "stop-1", workspaceRoot: () => "C:/project",
    DistributedPlanQueue: { canonicalProjectId: () => "project" },
    resultStatus: (record) => record.status,
    stringFromRecord: (row, keys) => keys.map((key) => row?.[key]).find(Boolean) || "",
  };
  vm.createContext(context);
  for (const name of ["workerAliasKey", "stringField", "stringArrayField"]) {
    const fn = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
    vm.runInContext(fn.getText(source), context);
  }
  const localProgress = source.statements.find(node => ts.isVariableStatement(node)
    && node.declarationList.declarations.some(declaration => declaration.name.getText(source) === "planSubmitProgress"));
  assert.ok(localProgress);
  vm.runInContext(localProgress.getText(source), context);
  const code = ts.transpileModule(`class Harness { ${methods.join("\n")} }; this.Harness = Harness;`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInContext(code, context);
  const provider = new context.Harness();
  const row = { operationId: "op-1", planFile: "p.yaml", type: "run-plan", status: "running", schedulerOwnerWorkerId: "worker-b" };
  Object.assign(provider, {
    projectContextGeneration: 1,
    captureProjectContext() { return { generation: this.projectContextGeneration, root: "C:/project" }; },
    projectContextIsCurrent(context) { return context.generation === this.projectContextGeneration; },
    localOperations: initial ? { "op-1": row } : {},
    buildPlanRuntimeEvidenceState() { return { operations: this.localOperations }; },
    projectTopologyAssessment: () => ({ mode: "single_worker" }),
    setupConfig: { workerTunnels: [{ id: "worker-a" }, { id: "worker-b" }] },
    assertPlanTopologyReady() {},
    stopExperimentMatchesTarget: runOperationMatchesTarget,
    client: { postWorkerAction: async (...args) => { calls.push(args); return response; } },
    markLocalOperationsDirty() {}, postState() {}, persistProjectLocalOperationsState: async () => {},
    cleanupSchedulerTmpForOp: () => ({ message: "" }),
    clearLocalOperationCachesForOp: () => cleared.push("cache"),
    clearOperationStatusProbe: () => cleared.push("probe"), clearOperationWatchdog: () => cleared.push("watchdog"),
  });
  return { provider, calls, warnings, cleared };
}

test("a Worker supplied by a stale button cannot turn submission progress, validation or a terminal row into an abort", async () => {
  const fixture = stopHarness({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
  const provider = fixture.provider;
  let writes = 0;
  provider.persistProjectLocalOperationsState = async () => { writes++; };
  for (const record of [
    { operationId: "workflow-run-1", type: "workflow-run", status: "running", localSubmissionProgress: true },
    { operationId: "plan-submit-1", type: "run-plan", status: "queued", localSubmissionProgress: true },
    { operationId: "plan-submit-legacy", type: "run-plan", status: "running" },
    { operationId: "validate-1", type: "validate-plan", status: "outcome_pending" },
    { operationId: "op-1", type: "run-plan", status: "unknown" },
    { operationId: "op-1", type: "run-plan", status: "running", reconcileEvidenceActive: false },
    { operationId: "op-1", type: "reproduce-plan", status: "succeeded" },
    { operationId: "op-1", type: "run-plan", status: "completed" },
    { operationId: "op-1", type: "operation_completed", action: "start-worker-task", commandId: "op-1", status: "completed", completionState: "verified" },
  ]) {
    const row = { ...record, workerId: "worker-b", planFile: "p.yaml" };
    provider.localOperations = { [record.operationId]: row };
    await assert.rejects(provider.abortSchedulerFromUi({ operationId: record.operationId, planFile: "p.yaml", workerId: "worker-b" }));
    assert.equal(fixture.calls.length, 0, record.operationId);
    assert.equal(writes, 0);
    assert.equal(provider.localOperations[record.operationId].stopIntent, undefined);
    assert.equal(provider.localOperations[record.operationId].status, record.status);
  }
  assert.deepEqual(fixture.cleared, []);
});

test("a card uses the latest merged operation including Worker-only rows, and rechecks after saving intent", async () => {
  const result = { status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] };
  const message = { operationId: "op-1", planFile: "p.yaml", workerId: "worker-b" };
  const remote = stopHarness(result, false);
  const row = { ...message, type: "reproduce-plan", status: "running" };
  remote.provider.buildPlanRuntimeEvidenceState = () => ({ operations: { "op-1": row } });
  await remote.provider.abortSchedulerFromUi(message);
  assert.equal(remote.calls.length, 1);
  assert.equal(remote.calls[0][0], "worker-b");
  assert.equal(remote.provider.localOperations["op-1"].status, "cancelled");
  const stale = stopHarness(result);
  stale.provider.buildPlanRuntimeEvidenceState = () => ({ operations: { "op-1": { ...row, status: "completed" } } });
  await assert.rejects(stale.provider.abortSchedulerFromUi(message));
  assert.equal(stale.calls.length, 0);
  assert.equal(stale.provider.localOperations["op-1"].stopIntent, undefined);
  const proxy = stopHarness(result);
  proxy.provider.distributedQueueRoot = "C:/project";
  proxy.provider.distributedQueueCache = { plans: [{ jobs: [
    { lifecycleProtocol: 2, commandId: "op-1", workerId: "worker-b", status: "completed" },
  ] }] };
  await assert.rejects(proxy.provider.abortSchedulerFromUi(message));
  assert.equal(proxy.calls.length, 0);
  assert.equal(proxy.provider.localOperations["op-1"].stopIntent, undefined);
  const changed = stopHarness(result);
  changed.provider.persistProjectLocalOperationsState = async () => { changed.provider.localOperations["op-1"].status = "completed"; };
  await assert.rejects(changed.provider.abortSchedulerFromUi(message));
  assert.equal(changed.calls.length, 0);
  assert.equal(changed.provider.localOperations["op-1"].status, "completed");
});

test("an unknown operation can retry only its own pending stop", async () => {
  const fixture = stopHarness({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
  const row = fixture.provider.localOperations["op-1"];
  row.status = "unknown"; row.reconcileEvidenceActive = false;
  const message = { operationId: "op-1", planFile: "p.yaml", workerId: "worker-b" };
  row.stopIntent = { state: "pending", commandId: "other", workerId: "worker-b" };
  await assert.rejects(fixture.provider.abortSchedulerFromUi(message));
  row.stopIntent = { state: "pending", commandId: "op-1", workerId: "worker-a" };
  await assert.rejects(fixture.provider.abortSchedulerFromUi(message));
  assert.equal(fixture.calls.length, 0);
  row.stopIntent.workerId = "worker-b";
  await fixture.provider.abortSchedulerFromUi(message);
  assert.equal(fixture.calls.length, 1);
  assert.equal(fixture.provider.localOperations["op-1"].stopIntent, undefined);
});

test("the row's sole workerId is binding even without a separate schedulerOwnerWorkerId", async () => {
  const fixture = stopHarness({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
  const row = fixture.provider.localOperations["op-1"];
  delete row.schedulerOwnerWorkerId;
  row.workerId = "worker-b";
  await assert.rejects(fixture.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml", workerId: "worker-a" }));
  assert.equal(fixture.calls.length, 0);
  assert.equal(row.stopIntent, undefined);
  await fixture.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml", workerId: "worker-b" });
  assert.equal(fixture.calls.length, 1);
  assert.equal(fixture.calls[0][0], "worker-b");
});

test("exact Worker binding and explicit remote identity govern stops", async () => {
  const response = { status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"], terminatedWindowIds: ["@41", "@41"] };
  const a = stopHarness(response);
  const result = await a.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml" });
  assert.equal(result.stopped, 1);
  assert.deepEqual([...result.terminatedWindowIds], ["@41"]);
  assert.equal(a.calls.length, 1); assert.equal(a.calls[0][0], "worker-b");
  const b = stopHarness(response, false);
  await b.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml", workerId: "worker-a" });
  assert.equal(b.calls[0][0], "worker-a");
  const unbound = stopHarness(response);
  delete unbound.provider.localOperations["op-1"].schedulerOwnerWorkerId;
  for (const [fixture, body] of [
    [stopHarness(response, false), {}], [unbound, {}], [stopHarness(response), { workerId: "missing" }], [stopHarness(response), { workerId: "worker-a" }], [stopHarness(response), { workerId: "worker-b", planFile: "other.yaml" }],
  ]) {
    await assert.rejects(fixture.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml", ...body }));
    assert.equal(fixture.calls.length, 0);
  }
});

test("a configured ID takes precedence over aliases and a shared alias cannot redirect a stop", async () => {
  const { provider, calls } = stopHarness({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
  provider.setupConfig.workerTunnels = [
    { id: "worker-a", displayName: "worker-b", workerHost: "shared", sshConfigAlias: "offline" },
    { id: "worker-b", workerHost: "shared", savedSessionPath: "sessions/target.xsh" },
    { id: "offline", enabled: false },
  ];
  const body = { operationId: "op-1", planFile: "p.yaml", workerId: "worker-b" };
  const row = provider.localOperations["op-1"];
  const branch = { setup: provider.setupConfig, topology: { valid: true }, assertCurrent() {} };
  for (const scope of [undefined, branch]) {
    const target = workerId => provider.planSchedulerWorkerId({ options: { workerId } }, scope);
    assert.equal(target("worker-b"), "worker-b");
    assert.equal(target("target"), "worker-b");
    assert.throws(() => target("shared"), /别名不唯一/);
    assert.throws(() => target("offline"), /未启用/);
  }
  assert.equal(provider.runOperationWorkerId({ selectedWorkerId: "target" }), "worker-b");
  assert.equal(provider.runOperationWorkerId({ selectedWorkerIds: ["worker-a", "worker-b"] }), "");
  for (const workerId of ["offline", "shared"]) {
    await assert.rejects(provider.abortSchedulerFromUi({ ...body, workerId }), /未启用|别名不唯一/);
  }
  for (const fields of [{ selectedWorkerId: "worker-a" }, { selectedWorkerIds: ["worker-b", "worker-a"] }, { workerId: "shared" }]) {
    provider.localOperations["op-1"] = { ...row, ...fields };
    await assert.rejects(provider.abortSchedulerFromUi(body), /归属不一致/);
  }
  provider.localOperations["op-1"] = { ...row, schedulerOwnerWorkerId: "target" };
  provider.distributedQueueRoot = provider.captureProjectContext().root;
  provider.distributedQueueCache = { plans: [{ jobs: [{ commandId: "op-1", workerId: "worker-b", lifecycleProtocol: 2, status: "completed" }] }] };
  await assert.rejects(provider.abortSchedulerFromUi(body), /不是可中止/);
  provider.distributedQueueCache = undefined;
  assert.equal(calls.length, 0);
  provider.localOperations["op-1"] = { ...row, selectedWorkerIds: ["target"] };
  await provider.abortSchedulerFromUi(body);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "worker-b");
});

test("matched but pending reply retains stop intent and does not finalize", async () => {
  const fixture = stopHarness({ status: "accepted", matchedOperations: ["op-1"] });
  await assert.rejects(fixture.provider.abortSchedulerFromUi({ operationId: "op-1", planFile: "p.yaml" }));
  assert.equal(fixture.calls.length, 1);
  assert.equal(fixture.provider.localOperations["op-1"].status, "running");
  assert.equal(fixture.provider.localOperations["op-1"].stopIntent.state, "pending");
  assert.deepEqual(fixture.cleared, []);
});

test("an explicit remote target retains its Worker after an unconfirmed stop", async () => {
  const fixture = stopHarness({ status: "accepted", matchedOperations: ["op-1"] }, false);
  await assert.rejects(fixture.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml", workerId: "worker-b" }));
  assert.equal(fixture.provider.localOperations["op-1"].schedulerOwnerWorkerId, "worker-b");
  assert.equal(fixture.provider.localOperations["op-1"].stopIntent.state, "pending");
  assert.equal(fixture.calls.length, 1);
});

test("remaining activity keeps intent and state without a second stop or cache clearing", async () => {
  const fixture = stopHarness({ status: "completed", matchedOperations: ["op-1"], remainingActiveEvidence: [{ kind: "window", value: "w1" }] });
  await assert.rejects(fixture.provider.abortSchedulerFromUi({ operationId: "op-1", planFile: "p.yaml" }), /window:w1/);
  assert.equal(fixture.calls.length, 1);
  assert.equal(fixture.provider.localOperations["op-1"].status, "running");
  assert.equal(fixture.provider.localOperations["op-1"].stopIntent.state, "pending");
  assert.deepEqual(fixture.cleared, []);
});

test("matched legacy reply without stop evidence remains unconfirmed", async () => {
  const fixture = stopHarness({ status: "completed", matchedOperations: ["op-1"] });
  await assert.rejects(fixture.provider.abortSchedulerFromUi({ operationId: "op-1", planFile: "p.yaml" }), /停止尚未确认/);
  assert.equal(fixture.calls.length, 1);
  assert.equal(fixture.provider.localOperations["op-1"].status, "running");
  assert.equal(fixture.provider.localOperations["op-1"].stopIntent.state, "pending");
  assert.deepEqual(fixture.cleared, []);
});

test("confirmed stop clears only its caches and ends the local record", async () => {
  const fixture = stopHarness({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
  await fixture.provider.abortSchedulerFromUi({ operationId: "op-1", planFile: "p.yaml" });
  assert.equal(fixture.calls.length, 1);
  assert.equal(fixture.provider.localOperations["op-1"].status, "cancelled");
  assert.equal(fixture.provider.localOperations["op-1"].stopIntent, undefined);
  assert.deepEqual(fixture.cleared, ["cache", "probe", "watchdog"]);
});

test("a late stop response cannot change a switched project or client", async () => {
  for (const change of ["project", "client"]) {
    const fixture = stopHarness({});
    let reply, markStarted;
    const started = new Promise(resolve => { markStarted = resolve; });
    fixture.provider.client.postWorkerAction = (...args) => { fixture.calls.push(args); markStarted(); return new Promise(resolve => { reply = resolve; }); };
    const operation = fixture.provider.abortSchedulerFromUi({ operationId: "op-1", planFile: "p.yaml" });
    await started;
    const replacement = { operationId: "op-1", planFile: "p.yaml", status: "running", marker: "new" };
    fixture.provider.localOperations = { "op-1": replacement };
    if (change === "project") fixture.provider.projectContextGeneration++;
    else fixture.provider.client = {};
    reply({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
    await assert.rejects(operation, /原停止请求已发出/);
    assert.equal(fixture.provider.localOperations["op-1"], replacement);
    assert.equal(replacement.status, "running");
    assert.deepEqual(fixture.cleared, []);
    assert.equal(fixture.calls.length, 1);
  }
});

test("stop intent is saved before sending; failure or a project switch prevents sending", async () => {
  const normal = stopHarness({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
  let release, saved;
  normal.provider.persistProjectLocalOperationsState = () => new Promise(resolve => { release = () => { saved = structuredClone(normal.provider.localOperations); resolve(); }; });
  const operation = normal.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml" });
  assert.equal(normal.calls.length, 0);
  release(); await operation;
  assert.equal(saved["op-1"].stopIntent.state, "pending");
  assert.equal(normal.calls.length, 1);
  const failed = stopHarness({});
  failed.provider.persistProjectLocalOperationsState = async () => { throw new Error("save failed"); };
  await assert.rejects(failed.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml" }), /save failed/);
  assert.equal(failed.calls.length, 0);
  const switched = stopHarness({});
  let complete, original;
  switched.provider.persistProjectLocalOperationsState = () => new Promise(resolve => { complete = () => { original = structuredClone(switched.provider.localOperations); resolve(); }; });
  const pending = switched.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml" });
  complete(); switched.provider.projectContextGeneration++;
  const replacement = { status: "running", marker: "new" }; switched.provider.localOperations = { "op-1": replacement };
  await assert.rejects(pending, /未发送停止命令/);
  assert.equal(original["op-1"].stopIntent.state, "pending");
  assert.equal(switched.provider.localOperations["op-1"], replacement);
  assert.equal(switched.calls.length, 0);
  const queued = stopHarness({ status: "completed", stopBoundary: "local_command", matchedOperations: ["op-1"] });
  let rounds = 0;
  queued.provider.persistProjectLocalOperationsState = async () => {
    rounds++;
    queued.provider.localOperationsPersistPromise = rounds === 1 ? {} : undefined;
    assert.equal(queued.calls.length, 0);
  };
  await queued.provider.stopExperimentRouted({ operationId: "op-1", planFile: "p.yaml" });
  assert.equal(rounds, 2); assert.equal(queued.calls.length, 1);
});

test("stop-scheduler-operation uses the original command and window boundary without session or PID gates", () => {
  const start=agentSource.indexOf('def stop_scheduler_operation('),handler=agentSource.slice(start,agentSource.indexOf('def recent_operations(',start));
  assert.match(handler,/task_stop\(root, command, worker\)/);
  assert.match(handler,/"targetCommandId": wanted/);
  assert.match(handler,/"matchedOperations": \[wanted\] if ok else \[\]/);
  assert.doesNotMatch(handler,/os\.kill|kill-session|_reap_|scheduler_process_evidence/);
});

test("scheduler_process_evidence reports python-gated tmuxSessionAlive plus diagnostics", () => {
  const fn = agentSource.slice(agentSource.indexOf("def scheduler_process_evidence("), agentSource.indexOf("def api_runtime_operation_evidence("));
  assert.match(fn, /_tmux_pane_python_running/);
  assert.match(fn, /"tmuxSessionAlive": tmux_alive/);
  assert.match(fn, /"tmuxShellAlive": session_alive/);
  assert.match(fn, /"tmuxPythonRunning": python_running/);
  // 空 shell（会话存活但无 python 进程）不应判 tmuxSessionAlive
  assert.match(fn, /tmux_alive = session_alive and python_running/);
});
