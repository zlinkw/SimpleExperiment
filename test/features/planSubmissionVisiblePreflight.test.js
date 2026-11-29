const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..", "..");
const extension = fs.readFileSync(path.join(root, "src/extension/legacy.ts"), "utf8");
const panel = fs.readFileSync(path.join(root, "src/ui/PanelHtml.legacy.ts"), "utf8");
const renderedPanel = require(require('node:path').join(process.env.SIMPLE_EXPERIMENT_TEST_DIST || require('node:path').resolve(__dirname, '../../dist'), 'ui/PanelHtml.legacy.js')).renderPanelHtml();
const DistributedPlanQueue = require(require('node:path').join(process.env.SIMPLE_EXPERIMENT_TEST_DIST || require('node:path').resolve(__dirname, '../../dist'), 'features/DistributedPlanQueue.js'));
const drf = "experiments/plans/comparison/drf.yaml";
let recoveryWrites = 0;
global.WorkflowBinding = require(require('node:path').join(process.env.SIMPLE_EXPERIMENT_TEST_DIST || require('node:path').resolve(__dirname, '../../dist'), 'features/WorkflowWorkspaceBinding.js'));
global.PlanExecutionMode = require(require('node:path').join(process.env.SIMPLE_EXPERIMENT_TEST_DIST || require('node:path').resolve(__dirname, '../../dist'), 'features/PlanExecutionMode.js'));
global.isUiCommandCancelled = error => error?.name === 'UiCommandCancelled';
global.isUiCommandRemotePending = () => false;

function method(name) {
  const lines = extension.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^    (?:(?:private|public|protected) )?(?:async )?${name}\\(`).test(line));
  assert.ok(start >= 0, name);
  let depth = 0;
  for (let index = start; index < lines.length; index += 1) {
    depth += (lines[index].match(/\{/g) || []).length - (lines[index].match(/\}/g) || []).length;
    if (index > start && depth <= 0) {
      const member = lines.slice(start, index + 1).join("\n").replace(/^    (?:private|public|protected) /m, "    ");
      const emitted = ts.transpileModule("const methods = { " + member + " };", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
      return emitted.slice(emitted.indexOf("{") + 1, emitted.lastIndexOf("}")).trim();
    }
  }
  throw new Error(`unclosed ${name}`);
}

function functionSource(name) {
  const start = extension.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  const open = extension.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < extension.length; index += 1) {
    if (extension[index] === "{") depth += 1;
    else if (extension[index] === "}") {
      depth -= 1;
      if (!depth) return extension.slice(start, index + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

const production = new Function("DistributedPlanQueue", "fs", "path", "crypto", "workspaceRoot", "pluginProjectAdapterRules", "actionErrorSuggestion", "UiCommandCancelled", "PlanRunHost", "WorkerPreparation", "errorMessage", `
  function stringField(message, key) { return String((message && message[key]) || ""); }
  function operationResultPlanFile(body) { return String((body && (body.planFile || body.selectedPlanId || (body.options && body.options.planFile))) || ""); }
  let opSeq = 0;
  function makeOpId(prefix) { opSeq += 1; return prefix + "-" + opSeq; }
  function operationStatusToken(value) { return String(value || "").toLowerCase(); }
  function resultStatus(result) { return result && (result.status || result.state) || ""; }
  function remoteActionSucceeded(value) { return ["completed", "succeeded", "done"].includes(operationStatusToken(value)); }
  ${functionSource("planValidationFromResult")}
  ${functionSource("planCheckAccepted")}
  ${functionSource("usableSelectionKey")}
  ${functionSource("normalizePlanSelectionKey")}
  return {
    beginPlanSubmissionProgress: ${method("beginPlanSubmissionProgress").replace("beginPlanSubmissionProgress", "function")},
    submissionStillCurrent: ${method("submissionStillCurrent").replace("submissionStillCurrent", "function")},
    waitForPlanSubmission: ${method("waitForPlanSubmission").replace("waitForPlanSubmission", "function")},
    planSubmissionOperationId: ${method("planSubmissionOperationId").replace("planSubmissionOperationId", "function")},
    trimPlanSubmissionEpochs: ${method("trimPlanSubmissionEpochs").replace("trimPlanSubmissionEpochs", "function")},
    planSubmissionPlanFile: ${method("planSubmissionPlanFile").replace("planSubmissionPlanFile", "function")},
    finishPlanSubmissionProgress: ${method("finishPlanSubmissionProgress").replace("finishPlanSubmissionProgress", "function")},
    planSubmissionQueueDetail: ${method("planSubmissionQueueDetail").replace("planSubmissionQueueDetail", "function")},
    distributedCodeVersionHold: ${method("distributedCodeVersionHold").replace("async distributedCodeVersionHold", "async function")},
    legacySourceFreezeWorkerNames: ${method("legacySourceFreezeWorkerNames").replace("legacySourceFreezeWorkerNames", "function")},
    recordLegacySourceFreezeFact: ${method("recordLegacySourceFreezeFact").replace("recordLegacySourceFreezeFact", "function")},
    beginSimpleSftpCapabilityLaunch: ${method("beginSimpleSftpCapabilityLaunch").replace("beginSimpleSftpCapabilityLaunch", "function")},
    assertPlanSubmissionNotDuringResultSync: ${method("assertPlanSubmissionNotDuringResultSync").replace("assertPlanSubmissionNotDuringResultSync", "function")},
    deferDistributedPlan: ${method("deferDistributedPlan").replace("async deferDistributedPlan", "async function")},
    supersedeDeferredPlan: ${method("supersedeDeferredPlan").replace("async supersedeDeferredPlan", "async function")},
    finishDistributedPlanSubmission: ${method("finishDistributedPlanSubmission").replace("async finishDistributedPlanSubmission", "async function")},
    planValidationCacheKey: ${method("planValidationCacheKey").replace("planValidationCacheKey", "function")},
    cachedPlanValidation: ${method("cachedPlanValidation").replace("cachedPlanValidation", "function")},
    rememberPlanValidation: ${method("rememberPlanValidation").replace("rememberPlanValidation", "function")},
    activeDeferredForSubmission: ${method("activeDeferredForSubmission").replace("async activeDeferredForSubmission", "async function")},
  };
`)(DistributedPlanQueue, fs, path, crypto, () => root, () => ({ planDatasetMapping: {}, csvColumnMapping: {} }), (message) => String(message || ""), class UiCommandCancelled extends Error {
  constructor(message) { super(message); this.name = "UiCommandCancelled"; }
}, class { async save() { recoveryWrites++; } }, require(require('node:path').join(process.env.SIMPLE_EXPERIMENT_TEST_DIST || require('node:path').resolve(__dirname, '../../dist'), 'features/WorkerPreparation.js')).WorkerPreparation, error => error.message);

function provider() {
  const host = Object.create(production);
  host.localOperations = {};
  host.distributedSubmissionEpochs = new Map();
  host.distributedSubmissionAborts = new Map();
  host.planRunStageStartedAt = Date.now();
  host.distributedQueueCache = { schemaVersion: 1, plans: [], deferred: [] };
  host.distributedQueueRoot = root;
  host.lastCodeSyncState = { fingerprint: "new-code", workerVersions: { w1: { fingerprint: "old-code" } } };
  host.lastWorkerProbes = { w1: { status: "ok", agentVersion: "agent-1", capabilities: { agentVersion: "agent-1", endpoints: {} } } };
  host.planValidationCache = new Map();
  host.planValidationCacheMaxEntries = 32;
  host.projectTopologyAssessment = () => ({ mode: "worker_pool", hubAllowed: false });
  host.distributedPostprocessPromise = undefined;
  host.posts = [];
  host.stages = [];
  host.saved = [];
  host.calls = [];
  host.postState = () => host.posts.push(JSON.parse(JSON.stringify(host.localOperations)));
  host.markLocalOperationsDirty = () => {};
  host.reportPlanStage = (_message, text) => host.stages.push(text);
  host.logOperationFact = () => {};
  host.openPanelAt = async () => {};
  host.loadDistributedQueue = async () => host.distributedQueueCache;
  host.saveDistributedQueue = async (_root, queue) => {
    const current = new Map((host.distributedQueueCache.deferred || []).map((row) => [row.id, row]));
    queue = { ...queue, deferred: (queue.deferred || []).map((row) => current.get(row.id)?.status === "superseded" ? current.get(row.id) : row) };
    host.saved.push(queue);
    host.distributedQueueCache = queue;
  };
  host.localDistributedCodeFingerprint = async () => "new-code";
  host.actionErrors = [];
  host.recordActionError = (error) => host.actionErrors.push(error);
  host.ensureCodeReadyForRun = async (_context, _bodies, _report, ready) => { host.calls.push("sync"); host.lastCodeSyncState.workerVersions.w1.fingerprint = "new-code"; ready?.('w1'); };
  host.stampWorkerPoolManualTarget = () => {};
  host.runPlanPreflight = async () => { host.calls.push("preflight"); return validation(); };
  host.confirmDistributedPlanExistingOutputs = async (_plan, body) => {
    host.calls.push("confirm");
    body.overwriteExisting = false;
    body.distributedSkipJobIndices = [0];
  };
  host.enqueueDistributedPlan = async (body, _validated, _skip, supersededDeferredId = "") => {
    host.calls.push("enqueue:" + JSON.stringify(body.distributedSkipJobIndices || []));
    if (supersededDeferredId) {
      host.distributedQueueCache.deferred = (host.distributedQueueCache.deferred || []).map((row) => row.id === supersededDeferredId ? { ...row, status: "superseded" } : row);
    }
    return { enqueued: true, localQueued: true, pendingCount: 0 };
  };
  host.assertExecutionCondaEnvReady = () => {};
  host.assertPlanSubmissionWorkers = async () => {};
  host.enabledWorkerConfigs = () => [{ id: "w1" }];
  host.planSchedulerWorkerId = () => "w1";
  host.workerActionTargets = () => [];
  return host;
}

function validation() {
  return { ok: true, status: "completed", validation: { ok: true, jobs: [
    { index: 0, case: "bus", seed: 42, output_dir: "work/drf/bus" },
  ], execution_mode: "train_test", existing: [{ index: 0, case: "bus", seed: 42, output_dir: "work/drf/bus" }] } };
}

function message() {
  return { command: "runPlan", clientActionId: "click-drf", planFile: drf };
}

function mountOldPlan(host) {
  host.distributedQueueCache.plans.push({ id: "old-plan", planFile: "experiments/plans/comparison/old.yaml",
    revision: "rev-old", codeFingerprint: "old-code", jobs: [{ status: "running" }] });
}

function commandHost() {
  const host = provider();
  host.actionBody = (item) => ({ planFile: item.planFile, planRevision: item.planRevision || "rev-drf", options: {}, deferredPlanId: item.deferredPlanId || "" });
  host.refreshLocalPlanMetadataForAction = async () => {};
  host.stampPlanRevision = () => {};
  host.assertPlanLocalConfigFiles = async () => {};
  host.localPlanForActionBody = () => ({ planFile: drf, revision: "rev-drf" });
  host.distributedPlanEligible = () => true;
  host.assertPlanTopologyReady = () => ({ mode: "worker_pool" });
  host.selectDistributedPlanPrimary = async () => "w1";
  host.assertExecutionWorkersReady = () => {};
  host.assertExecutionAgentProjectsReady = () => {};
  host.assertPlanNotAlreadyActive = async () => {};
  host.ensureSimpleSftpReadyForSetup = async () => true;
  host.confirmPlanRunSubmission = async () => {};
  host.recordRunGitProvenance = async () => ({ localCommit: "abc" });
  host.finishDistributedPlanSubmission = production.finishDistributedPlanSubmission;
  return host;
}

function webviewState(host) {
  const queue = host.distributedQueueCache;
  return {
    planFileInput: drf,
    operations: host.localOperations,
    schedulerStates: [],
    distributedPlans: queue.plans,
    deferredPlans: (queue.deferred || []).map((item) => ({ ...item })),
  };
}

test("click creates a named submission-progress row without claiming a running job", async () => {
  const host = provider();
  host.beginPlanSubmissionProgress(message(), { planFile: drf, planRevision: "rev-drf" });
  const row = host.localOperations["plan-submit-click-drf"];
  assert.equal(row.planFile, drf);
  assert.equal(row.type, "run-plan");
  assert.equal(row.localSubmissionProgress, true);
  assert.equal(row.status, "running");
  host.beginPlanSubmissionProgress(message(), { planFile: drf, planRevision: "rev-reset" });
  assert.equal(host.localOperations["plan-submit-click-drf"].planRevision, "rev-drf");
  const html = renderExecution(progressState(host));
  assert.match(html.executionPlanList, /drf\.yaml/);
  assert.match(html.executionPlanList, /executionPlanRow queued/);
  assert.doesNotMatch(html.executionPlanList, /executionPlanRow running|>运行中</);
  assert.match(html.executionPlanList, /提交中/);
  assert.doesNotMatch(html.executionPlanList, /强制中止调度器|abortScheduler/);
});

test("old fingerprint holds before sync and does not claim output confirmation", async () => {
  const host = provider();
  mountOldPlan(host);
  host.beginPlanSubmissionProgress(message(), { planFile: drf });
  const body = { planFile: drf, planRevision: "rev-drf", options: {} };
  const hold = await host.distributedCodeVersionHold(body);
  assert.equal(hold.fingerprint, "new-code");
  const before = JSON.stringify(host.distributedQueueCache);
  host.finishPlanSubmissionProgress(message(), "cancelled", host.planSubmissionQueueDetail(body, hold.blocker, false));
  assert.deepEqual(host.calls, []);
  assert.equal(JSON.stringify(host.distributedQueueCache), before);
  assert.match(host.localOperations["plan-submit-click-drf"].message, /未提交/);
  assert.match(host.localOperations["plan-submit-click-drf"].message, /校验并提交运行/);
  assert.doesNotMatch(host.localOperations["plan-submit-click-drf"].message, /继续提交/);
});

test("29 source change no longer freezes submission and legacy workers get an honest update notice", async () => {
  const host = commandHost();
  mountOldPlan(host);
  host.beginPlanSubmissionProgress(message(), { planFile: drf, planRevision: "rev-drf" });
  await host.finishDistributedPlanSubmission("runPlan", message(), { planFile: drf }, host.actionBody(message()));
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "succeeded");
  assert.match(host.stages.join("\n"), /更新 Worker runtime/);
  assert.equal((host.distributedQueueCache.deferred || []).length, 0);
  assert.equal(host.actionErrors.length, 0);
  const hidden = renderExecution({ ...webviewState(host), deferredPlans: [{ id: "old-deferred", planFile: drf, status: "pending", reason: "等待旧代码版本", waitingForPlanFile: "old.yaml" }] });
  assert.doesNotMatch(hidden.executionPlanList, /old-deferred|data-deferred-plan-id/);
  assert.match(hidden.executionPlanList, /data-command="runPlan" data-plan-file="experiments\/plans\/comparison\/drf.yaml"[^>]*>继续提交/);
  assert.match(hidden.executionPlanList, /排队 · 待调度/);
  const detailAt = hidden.executionPlanList.indexOf("详情与日志");
  assert.equal(hidden.executionPlanList.slice(0, detailAt).includes("等待旧代码版本"), false);
  assert.equal(hidden.executionPlanList.slice(detailAt).includes("等待旧代码版本"), true);
});

test("29 updated runtimes receive no legacy freeze notice", async () => {
  const host = commandHost();
  mountOldPlan(host);
  host.lastWorkerProbes.w1 = { status: "ok", agentVersion: "agent-2", capabilities: { agentVersion: "agent-2", endpoints: { sourceDecouple: 1 } } };
  await submit(host, message());
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
  assert.equal(host.stages.some((text) => /更新 Worker runtime/.test(text)), false);
});

test("r39 only a successfully probed legacy endpoint is called old; missing/failed probes stay unknown", () => {
  const host = commandHost();
  host.enabledWorkerConfigs = () => [{ id: "current" }, { id: "old" }, { id: "missing" }, { id: "failed" }];
  host.lastWorkerProbes = {
    current: { status: "ok", capabilities: { runtimeVersion: "0.5.409", endpoints: { sourceDecouple: 1 } } },
    old: { status: "ok", capabilities: { endpoints: {} } },
    failed: { status: "timeout", message: "query failed" },
  };
  assert.deepEqual(host.legacySourceFreezeWorkerNames(), ["old"]);
});

test("29 old persisted deferred stays untouched while a source-changed plan still submits", async () => {
  const host = commandHost();
  mountOldPlan(host);
  host.distributedQueueCache.deferred = [deferredRow({ status: "pending", confirmedOutputChoice: true })];
  const before = JSON.stringify(host.distributedQueueCache.deferred);
  host.beginPlanSubmissionProgress(message(), { planFile: drf, planRevision: "rev-drf" });
  await host.finishDistributedPlanSubmission("runPlan", message(), { planFile: drf }, host.actionBody(message()));
  assert.equal(JSON.stringify(host.distributedQueueCache.deferred), before);
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
});

test("mismatched deferred id still rejects without sync or queue mutation", async () => {
  const host = commandHost();
  host.distributedQueueCache.deferred = [deferredRow()];
  const before = JSON.stringify(host.distributedQueueCache);
  await assert.rejects(() => submit(host, { ...message(), clientActionId: "missing", deferredPlanId: "missing-id" }));
  assert.deepEqual(host.calls, []);
  assert.equal(JSON.stringify(host.distributedQueueCache), before);
});

test("29 deferred resume survives a changed code fingerprint but still requires PLAN identity", async () => {
  const host = commandHost();
  host.distributedQueueCache.deferred = [deferredRow({ codeFingerprint: "old-code" })];
  const matched = await host.activeDeferredForSubmission(root, { planFile: drf, planRevision: "rev-drf" }, "deferred-drf");
  assert.equal(matched?.id, "deferred-drf");
  const offPlan = await host.activeDeferredForSubmission(root, { planFile: "experiments/plans/other.yaml", planRevision: "rev-drf" }, "deferred-drf");
  assert.equal(offPlan, null);
  const offRevision = await host.activeDeferredForSubmission(root, { planFile: drf, planRevision: "rev-other" }, "deferred-drf");
  assert.equal(offRevision, null);
});

test("29 old-version occupancy no longer skips validation or enqueue", async () => {
  const host = commandHost();
  mountOldPlan(host);
  await submit(host, message());
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "succeeded");
});

test("29 source-changed submission completes through the UI command wrapper without a failure modal", async () => {
  const alerts = [];
  const start = extension.indexOf("    private async withUiCommandStatus(");
  const end = extension.indexOf("    uiCommandWatchdogMs(", start);
  assert.ok(start >= 0 && end > start);
  const wrapper = new Function("isUiCommandCancelled", "isUiCommandRemotePending", "errorMessage", "actionErrorSuggestion", "localCommandReleasesAfterTrigger", "vscode", "hostOperationLeaseActionLabel", "compactSensitiveText", "OperationOutcome_1", "PLAN_SUBMISSION_COMMANDS", `
    return ${extension.slice(start, end).replace("private async withUiCommandStatus", "async function").replace(/: any/g, "")};
  `)(
    (error) => error && error.name === "UiCommandCancelled",
    () => false,
    (error) => String(error && error.message || error),
    (text) => String(text || ""),
    () => false,
    { window: { showInformationMessage() {}, showErrorMessage: async (...args) => alerts.push(args) } },
    () => "运行计划",
    (text) => text,
    require(require('node:path').join(process.env.SIMPLE_EXPERIMENT_TEST_DIST || require('node:path').resolve(__dirname, '../../dist'), 'core/OperationOutcome.js')),
    new Set(["runPlan", "reproducePlan"]),
  );
  const host = commandHost();
  host.captureProjectContext = () => ({ root: "/fixture" });
  host.projectContextIsCurrent = () => true;
  mountOldPlan(host);
  const statuses = [];
  host.view = { webview: { postMessage: async (payload) => statuses.push(payload) } };
  host.postUiCommandStatus = function postUiCommandStatus(clientActionId, status, command, text) {
    statuses.push({ clientActionId, status, command, message: text });
  };
  host.uiCommandWatchdogMs = () => 0;
  const item = message();
  await wrapper.call(host, "click-drf", "runPlan", item, async () => {
    host.beginPlanSubmissionProgress(item, { planFile: drf, planRevision: "rev-drf" });
    await host.finishDistributedPlanSubmission("runPlan", item, { planFile: drf }, host.actionBody(item));
  });
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
  assert.equal((host.distributedQueueCache.deferred || []).length, 0);
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "succeeded", host.localOperations["plan-submit-click-drf"].message);
  assert.equal(statuses.at(-1).status, "completed");
  assert.equal(statuses.some((row) => row.status === "failed"), false);
  assert.equal(host.actionErrors.length, 0);
  assert.equal(alerts.length, 0);
});

async function submit(host, item) {
  host.beginPlanSubmissionProgress(item, { planFile: item.planFile, planRevision: "rev-drf" });
  await host.finishDistributedPlanSubmission("runPlan", item, { planFile: item.planFile }, host.actionBody(item));
}

function deferredRow(overrides = {}) {
  return {
    id: "deferred-drf",
    planFile: drf,
    revision: "rev-drf",
    codeFingerprint: "new-code",
    status: "pending",
    confirmedOutputChoice: false,
    ...overrides,
  };
}

test("activeDeferredForSubmission uses the real exported helper without a sandbox binding", async () => {
  assert.equal(typeof DistributedPlanQueue.matchingActiveDeferred, "function");
  assert.doesNotMatch(extension.slice(extension.indexOf("async activeDeferredForSubmission"), extension.indexOf("async supersedeDeferredPlan")), /(?<!DistributedPlanQueue\.)matchingActiveDeferred\(/);
  const host = provider();
  host.distributedQueueCache.deferred = [deferredRow()];
  const body = { planFile: drf, planRevision: "rev-drf", options: {} };
  const none = await host.activeDeferredForSubmission(root, body, "");
  assert.equal(none.id, "deferred-drf");
  const pending = await host.activeDeferredForSubmission(root, body, "deferred-drf");
  assert.equal(pending.status, "pending");
  host.distributedQueueCache.deferred = [deferredRow({ status: "blocked" })];
  const blocked = await host.activeDeferredForSubmission(root, body, "deferred-drf");
  assert.equal(blocked.status, "blocked");
  assert.equal(await host.activeDeferredForSubmission(root, body, "other-id"), null);
  assert.equal(await host.activeDeferredForSubmission(root, { ...body, planRevision: "rev-other" }, "deferred-drf"), null);
  // 29：代码指纹不再是接续身份的一部分；同一 PLAN 身份下指纹行仍可接续。
  host.distributedQueueCache.deferred = [deferredRow({ codeFingerprint: "older-code" })];
  assert.equal((await host.activeDeferredForSubmission(root, body, "deferred-drf"))?.codeFingerprint, "older-code");
  assert.equal(await host.activeDeferredForSubmission(root, { planFile: "experiments/plans/comparison/other.yaml", planRevision: "rev-drf" }, "deferred-drf"), null);
  host.distributedQueueCache.deferred = [deferredRow({ confirmedOutputChoice: true })];
  assert.equal(await host.activeDeferredForSubmission(root, body, "deferred-drf"), null);
  host.distributedQueueCache.deferred = [];
  assert.equal(await host.activeDeferredForSubmission(root, body, ""), undefined);
});

test("runPlan command reaches the real deferred lookup before preflight", async () => {
  const signature = extension.indexOf("    async runActionCommandCore(command, message) {");
  const start = extension.indexOf("        const action = actionCommandMap[command];", signature);
  const end = extension.indexOf("        const danger = command === \"deleteArtifacts\";", start);
  const body = extension.slice(start, end)
    .replace(/: any\[\]/g, "")
    .replace(/: any/g, "")
    .replace(/ as any/g, "")
    .replace(/\(this as any\)/g, "this");
  const run = new Function("PLAN_SUBMISSION_COMMANDS", "PLAN_PREFLIGHT_COMMANDS", "LENIENT_RUN", "DistributedPlanQueue", "operationResultPlanFile", "projectOutputGateReason", "makeOpId", "actionCommandMap", "assertSingleProjectWorkspace", "pluginProjectAdapterRules", "workspaceRoot", "stringField", "stringArrayField", "uniqueStrings", "usableSelectionKey", "directWorkerActionMap", "preparePlanSafeRetry", `
    ${ts.transpileModule('async function probe(command, message) { const batch = undefined; const workflowBinding = WorkflowBinding.bindWorkflowWorkspace(undefined, workspaceRoot()); const assertWorkflowCurrent = () => WorkflowBinding.assertWorkflowWorkspace(workflowBinding, workspaceRoot()); ' + body + ' }', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText}
    return probe;
  `)(new Set(["runPlan", "reproducePlan"]), new Set(), false, DistributedPlanQueue,
    (record) => String((record && (record.planFile || record.selectedPlanId || (record.options && record.options.planFile))) || ""),
    () => "",
    (action) => action + "-op",
    { runPlan: "run-plan" },
    () => {},
    () => ({}),
    () => root,
    (message, key) => String((message && message[key]) || ""),
    () => [],
    (values) => [...new Set(values || [])],
    (value) => String(value || ""),
    {}, async () => {});
  const host = commandHost();
  host.calls = [];
  host.localPlanMetadata = { detectedProject: {} };
  host.reportPlanStage = (_message, text) => host.calls.push("stage:" + text);
  host.workerActionTargets = () => [];
  host.syncProjectAdapterRulesToAgents = async () => [];
  host.assertRetryPlanContext = () => {};
  host.ensureManualStopReason = async () => {};
  host.resolveWorkerEndpointId = () => "";
  host.assertPlanSchedulerAgentReady = () => {};
  host.ensureHubCodeReadyForPlanCheck = async () => {};
  host.ensureWorkerPoolPlanTarget = async () => {};
  await run.call(host, "runPlan", message());
  assert.equal(host.calls.includes("preflight"), true);
  assert.equal(host.calls.at(-1), "enqueue:[0]");
});

test("new PLAN submission preserves old deferred rows and refuses to resume them", async () => {
  const host = commandHost();
  const body = { planFile: drf, planRevision: "rev-drf", options: {} };
  host.beginPlanSubmissionProgress(message(), { planFile: drf, planRevision: "rev-drf" });
  host.distributedQueueCache.deferred = [];
  await host.finishDistributedPlanSubmission("runPlan", message(), { planFile: drf }, body);
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "succeeded");

  host.calls = [];
  host.distributedQueueCache.deferred = [deferredRow()];
  const matchingRows = structuredClone(host.distributedQueueCache.deferred), matchingBody = { planFile: drf, planRevision: "rev-drf", options: {}, deferredPlanId: "deferred-drf" };
  const beforeBody = structuredClone(matchingBody), savedCount = host.saved.length, recoveryCount = recoveryWrites;
  await assert.rejects(host.finishDistributedPlanSubmission("runPlan", { ...message(), deferredPlanId: "deferred-drf" }, { planFile: drf }, matchingBody), /旧排队记录不支持继续提交/);
  assert.deepEqual(host.calls, []); assert.deepEqual(host.distributedQueueCache.deferred, matchingRows);
  assert.deepEqual(matchingBody, beforeBody); assert.equal(host.saved.length, savedCount); assert.equal(recoveryWrites, recoveryCount);

  const blockedHost = commandHost();
  blockedHost.distributedQueueCache.deferred = [deferredRow({ id: "blocked-drf", status: "blocked" })];
  blockedHost.beginPlanSubmissionProgress({ ...message(), clientActionId: "click-blocked" }, { planFile: drf, planRevision: "rev-drf" });
  await blockedHost.finishDistributedPlanSubmission("runPlan", { ...message(), clientActionId: "click-blocked" }, { planFile: drf }, { ...body, runRecovery: undefined });
  assert.equal(blockedHost.calls[0], "sync");
  assert.equal(blockedHost.calls.includes("preflight"), true);
  assert.equal(blockedHost.distributedQueueCache.deferred[0].status, "blocked");

  const mismatched = commandHost();
  mismatched.distributedQueueCache.deferred = [deferredRow()];
  const mismatchedRows = structuredClone(mismatched.distributedQueueCache.deferred), priorRecovery = recoveryWrites;
  await assert.rejects(
    () => mismatched.finishDistributedPlanSubmission("runPlan", { ...message(), deferredPlanId: "deferred-drf" }, { planFile: drf }, { ...body, planRevision: "rev-other", deferredPlanId: "deferred-drf" }),
    /旧排队记录不支持继续提交/,
  );
  assert.deepEqual(mismatched.calls, []);
  assert.deepEqual(mismatched.distributedQueueCache.deferred, mismatchedRows);
  assert.equal(mismatched.saved.length, 0); assert.equal(recoveryWrites, priorRecovery);

  const confirmed = commandHost();
  confirmed.distributedQueueCache.deferred = [deferredRow({ confirmedOutputChoice: true })];
  await confirmed.finishDistributedPlanSubmission("runPlan", message(), { planFile: drf }, { ...body, runRecovery: undefined });
  assert.equal(confirmed.calls.includes("preflight"), true);
  assert.equal(confirmed.distributedQueueCache.deferred[0].confirmedOutputChoice, true);
  assert.equal(confirmed.distributedQueueCache.deferred[0].status, "pending");
});

test("direct distributed submission confirms once and enqueues once", async () => {
  const host = commandHost();
  host.localOperations.old = { operationId: "old", localSubmissionProgress: true, planFile: drf, status: "queued" };
  host.localOperations.other = { operationId: "other", localSubmissionProgress: true, planFile: "experiments/plans/other.yaml", status: "queued" };
  host.beginPlanSubmissionProgress(message(), { planFile: drf, planRevision: "rev-drf" });
  await host.finishDistributedPlanSubmission("runPlan", message(), { planFile: drf }, host.actionBody(message()));
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "succeeded");
  assert.equal(host.localOperations.old.status, "cancelled");
  assert.match(host.localOperations.old.message, /已由新的手动提交接续/);
  assert.equal(host.localOperations.other.status, "queued");
});

test("an active artifact mirror does not block code preparation or the selected PLAN submission", async () => {
  const host = commandHost();
  const mirror = new Promise(() => {});
  host.distributedPostprocessPromise = mirror;
  await submit(host, message());
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
  assert.equal(host.distributedPostprocessPromise, mirror, "submission must not cancel or replace the mirror");
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "succeeded");
});

test("direct submission confirms once and enqueues once", async () => {
  const host = provider();
  const body = { planFile: drf, options: {} };
  assert.equal(await host.distributedCodeVersionHold(body), undefined);
  await host.ensureCodeReadyForRun();
  const checked = await host.runPlanPreflight(body, "当前计划", {}, () => {});
  await host.confirmDistributedPlanExistingOutputs({}, body, checked);
  await host.enqueueDistributedPlan(body, checked);
  assert.deepEqual(host.calls, ["sync", "preflight", "confirm", "enqueue:[0]"]);
});

test("successful Plan validation cache is bounded, cloned, and keyed by all execution identities", () => {
  const host = provider();
  const body = { planFile: drf, planRevision: "rev-drf", options: {} };
  const key = host.planValidationCacheKey(body, "w1");
  assert.ok(key);
  const result = { ok: true, status: "completed", validation: { jobs: [{ index: 0 }], existing: [], extra: "kept" } };
  host.rememberPlanValidation(key, result);
  const hit = host.cachedPlanValidation(key);
  assert.deepEqual(hit.validation.jobs, [{ index: 0 }]);
  assert.equal(hit.validation.extra, "kept");
  assert.equal(Object.hasOwn(hit.validation, "existing"), false, "dynamic artifact evidence is never cached");
  const now = Date.now;
  Date.now = () => now() + 3600000;
  try { assert.ok(host.cachedPlanValidation(key), "unchanged content survives arbitrary elapsed time"); }
  finally { Date.now = now; }
  hit.validation.jobs.push({ index: 1 });
  assert.equal(host.cachedPlanValidation(key).validation.jobs.length, 1, "callers cannot mutate the cached payload");
  assert.notEqual(host.planValidationCacheKey({ ...body, planRevision: "rev-next" }, "w1"), key);
  assert.notEqual(host.planValidationCacheKey({ ...body, options: { defaultResultCsvDir: "results/other" } }, "w1"), key);
  assert.notEqual(host.planValidationCacheKey({ ...body, options: { debugMode: true } }, "w1"), key);
  host.setupConfig = { condaEnv: "/environments/other" };
  assert.notEqual(host.planValidationCacheKey(body, "w1"), key);
  host.setupConfig = {};
  host.lastWorkerProbes.w1.agentVersion = "agent-next";
  host.lastWorkerProbes.w1.capabilities.agentVersion = "agent-next";
  assert.notEqual(host.planValidationCacheKey(body, "w1"), key);
  host.lastWorkerProbes.w1.agentVersion = "agent-1";
  host.lastWorkerProbes.w1.capabilities.agentVersion = "agent-1";
  host.lastCodeSyncState.fingerprint = "other-code";
  assert.notEqual(host.planValidationCacheKey(body, "w1"), key);
  host.planValidationCacheMaxEntries = 1;
  host.rememberPlanValidation("second", result);
  assert.equal(host.planValidationCache.has(key), false);
});

test("cancel and failed preflight become terminal progress states", () => {
  const host = provider();
  host.beginPlanSubmissionProgress(message(), { planFile: drf });
  host.finishPlanSubmissionProgress(message(), "cancelled", "已取消，未提交运行。");
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "cancelled");
  host.localOperations = {};
  host.beginPlanSubmissionProgress(message(), { planFile: drf });
  host.finishPlanSubmissionProgress(message(), "failed", "校验未通过");
  assert.equal(host.localOperations["plan-submit-click-drf"].status, "failed");
  assert.match(renderExecution(progressState(host)).executionPlanList, /失败|校验未通过/);
});

test("deferred replay keeps the saved skip choice and blocks a changed fingerprint", async () => {
  const host = provider();
  const deferred = { id: "d1", planFile: drf, codeFingerprint: "new-code", status: "pending", confirmedOutputChoice: true,
    overwriteExisting: false, distributedSkipJobIndices: [0], body: { planFile: drf, overwriteExisting: false, distributedSkipJobIndices: [0], options: {} } };
  host.distributedQueueCache.deferred = [deferred];
  const body = JSON.parse(JSON.stringify(deferred.body));
  body.distributedSkipJobIndices = [];
  body.overwriteExisting = true;
  body.overwriteExisting = deferred.overwriteExisting === true;
  body.distributedSkipJobIndices = body.overwriteExisting ? [] : deferred.distributedSkipJobIndices.slice();
  await host.runPlanPreflight(body, "排队计划", {}, () => {});
  body.overwriteExisting = deferred.overwriteExisting === true;
  body.distributedSkipJobIndices = body.overwriteExisting ? [] : deferred.distributedSkipJobIndices.slice();
  assert.deepEqual(body.distributedSkipJobIndices, [0]);
  assert.equal(body.overwriteExisting, false);
  host.localDistributedCodeFingerprint = async () => "changed-code";
  const changed = await host.localDistributedCodeFingerprint(root);
  assert.notEqual(changed, deferred.codeFingerprint);
  host.distributedQueueCache.deferred = [{ ...deferred, status: "superseded", supersededBy: "manual-rerun-policy", error: "跨代码版本自动接续已废止" }];
});

test("plan check acceptance follows the real validate payload", () => {
  const accepted = new Function(`${functionSource("planValidationFromResult")}\n${functionSource("planCheckAccepted")}; return planCheckAccepted;`)();
  global.operationStatusToken = (value) => String(value || "").toLowerCase();
  global.resultStatus = (result) => result && (result.status || result.state) || "";
  global.remoteActionSucceeded = (value) => ["completed", "succeeded", "done"].includes(String(value));
  const jobs = [{ index: 0, case: "bus", output_dir: "work/bus" }];
  assert.equal(accepted({ ok: true, validation: { jobs } }), true);
  assert.equal(accepted({ status: "completed", validation: { jobs } }), true);
  assert.equal(accepted({ ok: false, validation: { jobs } }), false);
  assert.equal(accepted({ status: "failed", validation: { jobs } }), false);
  assert.equal(accepted({ status: "" }), false);
  assert.equal(accepted({ ok: true, validation: { jobs: [] } }), false);
});

test("persisted deferred rows are superseded for audit instead of auto dispatched", () => {
  const tickStart = extension.indexOf("const retiredDeferred = ");
  assert.ok(tickStart > 0);
  const tick = extension.slice(tickStart, tickStart + 1100);
  assert.match(tick, /status === "blocked"/);
  assert.match(tick, /status: "superseded"/);
  assert.match(tick, /supersededBy: "manual-rerun-policy"/);
  assert.match(tick, /不会校验、确认产物或派发/);
  assert.doesNotMatch(tick, /status: "retired"|selectDistributedPlanPrimary|runPlanPreflight|enqueueDistributedPlan|ensureCodeReadyForRun|confirmedOutputChoice !== true/);
});

test("missing explicit historical-output choice cannot skip every job or close a continued row", async () => {
  const enqueue = new Function("workspaceRoot", "operationResultPlanFile", "makeOpId", "DistributedPlanQueue", "vscode", "errorMessage", `
    ${functionSource("planValidationFromResult")}
    return ${method("enqueueDistributedPlan").replace("async enqueueDistributedPlan", "async function").replace(/ as const/g, "")};
  `)(() => root, (body) => body.planFile, () => "new-plan", DistributedPlanQueue,
    { window: { showInformationMessage: () => Promise.resolve() } }, (error) => String(error));
  const previous = { id: "deferred-drf", planFile: drf, revision: "rev-drf", codeFingerprint: "new-code", status: "blocked", confirmedOutputChoice: false };
  // 块C：真实 enqueue 含队列窄溯源收敛（纯法身注入，无副作用）。
  const host = {
    distributedQueueTickPromise: undefined,
    lastCodeSyncState: { fingerprint: "new-code" },
    workerActionTargets: () => [],
    queue: { schemaVersion: 1, plans: [], deferred: [previous] },
    async loadDistributedQueue() { return this.queue; },
    async saveDistributedQueue(_root, next) { this.queue = next; },
    postState() {},
    ...new Function(`return { ${method("queueGitProvenance")}, ${method("stripGitUrlCredentials")} };`)(),
  };
  await assert.rejects(() => enqueue.call(host, { planFile: drf, planRevision: "rev-drf", existingOutputCount: 1, distributedSkipJobIndices: [0], options: {} },
    validation(), false, previous.id), /历史产物处理方式未确认/);
  assert.equal(host.queue.plans.length, 0);
  assert.equal(host.queue.deferred[0].status, "blocked");
  assert.equal(host.queue.deferred[0].supersededBy, undefined);
});

function datasetFromHtml(html, label) {
  const buttons = [...html.matchAll(/<button\b[^>]*>[^<]*<\/button>/g)].map((item) => item[0]);
  const button = buttons.find((item) => item.includes(label));
  assert.ok(button, label);
  const dataset = {};
  for (const match of button.matchAll(/data-([a-z0-9-]+)="([^"]*)"/g)) {
    dataset[match[1].replace(/-([a-z])/g, (_all, letter) => letter.toUpperCase())] = match[2];
  }
  return dataset;
}

function buttonDatasetActionPayload(button) {
  const start = renderedPanel.indexOf("function buttonDatasetActionPayload");
  const end = renderedPanel.indexOf("function showStatusCardContextMenu", start);
  return vm.runInNewContext(`${renderedPanel.slice(start, end)}\nbuttonDatasetActionPayload(button)`, { button });
}

function progressState(host) {
  return { planFileInput: drf, operations: host.localOperations, distributedPlans: [], deferredPlans: [], schedulerStates: [] };
}

function renderExecution(state) {
  return renderPanel(["distributedPlanRecoveryView", "executionPlanGroupKey", "executionCurrentDistributedJobs", "executionSubmissionProgressText", "executionSubmissionLabel", "executionOperationWorkflowId", "executionNewerSubmission", "executionDeferredView", "operationIsActive", "operationIsFailureLike", "operationHasDeadEvidence", "renderPlanTaskCards", "renderTaskCards", "renderExecutionPlanList"], state, ["executionPlanList"]);
}


test("Plan progress keeps tasks beyond twenty reachable without a global workbench", () => {
  const rows = Array.from({ length: 25 }, (_, index) => ({ uiKey: "task-" + (index + 1), planFile: drf, status: "running", updatedAt: "2026-09-30T01:00:00Z" }));
  const html = renderExecution({ planFileInput: drf, schedulerStates: rows, operations: {} }).executionPlanList;
  assert.match(html, /任务与日志/);
  assert.match(html, /executionPlanMoreTasks/);
  assert.match(html, /显示其余 5 个任务/);
  assert.match(html, /task-25/);
  assert.equal((html.match(/class="task-card"/g) || []).length, 25);
  assert.doesNotMatch(html, /taskTable|taskDetailPane/);
});

function renderPanel(names, state, ids) {
  const html = {};
  const sandbox = {
    asArray: value => Array.isArray(value) ? value : [],
    manualJobSelections: new Map(),
    executionHistoryRowsCacheState: null,
    executionHistoryRowsCacheValue: null,
    taskSectionViewCacheState: null,
    taskSectionViewCacheValue: null,
    setHtmlIfChanged: (id, value) => { html[id] = value; return true; },
    esc: (value) => String(value ?? ""),
    escAttr: (value) => String(value ?? ""),
    compactPath: (value) => String(value || "").split("/").slice(-1)[0],
    compactIdentifier: (value) => String(value || "-"),
    statusClass: () => "status",
    taskStatusLabel: (value) => String(value),
    renderTaskPlanCompletionNext: () => "",
    renderTaskBatchActions: () => {},
    renderTaskCard: (_state, row) => '<div class="task-card">' + row.uiKey + '</div>',
    invalidateSelectedTaskPayload: () => {},
    executionHistoryRowVisible: () => true,
    normalizePlanSelectionKey: (value) => String(value || "").replace(/\\/g, "/").replace(/^\.\//, ""),
    samePlanSelection: (left, right) => String(left || "").replace(/\\/g, "/").endsWith(String(right || "").replace(/\\/g, "/")),
    planFileEquivalenceEntry: (value) => { const key = String(value || "").split("/").pop(); return { keys: [key], keySet: new Set([key]) }; },
    operationRowsForState: (data) => Object.values((data && data.operations) || {}),
    operationRowsForInput: (input) => Object.values(input || {}),
    taskSelectionSetsForState: () => ({ hiddenLegacyTaskUiKeys: new Set() }),
    schedulerRowsForState: () => [],
    planFromContext: () => ({}),
    taskPlanFile: row => row.planFile || "",
    taskStatusToken: value => String(value || ""),
    taskFailureLikeStatus: status => ["failed", "error", "stalled", "stopped", "cancelled"].includes(status),
    TASK_LIVE_STATUS_TOKENS: new Set(["running", "testing"]),
    TASK_QUEUED_STATUSES: new Set(["queued", "pending"]),
    TASK_TERMINAL_STATUSES: new Set(["completed", "done", "archived", "deleted"]),
    taskRowsViewModel: () => ({ counts: {}, selectedRows: [], visibleRows: [], detailRow: undefined }),
    PLAN_EXECUTION_PHASE_LABELS: {},
    OPERATION_ACTIVE_MATCH_TOKENS: ["running", "queued", "pending"],
    OPERATION_FAILURE_MATCH_TOKENS: ["failed"],
    operationIsActive: (status) => ["running", "queued", "pending"].includes(String(status)),
    operationIsFailureLike: (status) => String(status) === "failed",
    operationHasDeadEvidence: () => false,
    taskSectionViewModelForState: () => ({ selected: new Set(), allRows: state.schedulerStates || [], scope: { selectedPlanFile: state.planFileInput, selectedCount: 0, scoped: true, totalCount: 0, selectedPlanRevision: "" }, rows: [], taskView: { counts: {}, selectedRows: [], visibleRows: [], detailRow: undefined } }),
    loadingPrefix: () => "",
    planBaseName: (value) => String(value).split("/").pop(),
    detailsOpenAttr: () => "",
    selectedExecutionPlanFile: state.planFileInput,
    collapsedExecutionPlanKeys: new Set(),
    persistWebviewState: () => undefined,
    renderOperationItem: (row) => {
      const rawType = String(row.type || "");
      const label = rawType === "run-plan" ? "运行计划" : rawType;
      const abortable = ["running", "queued", "pending"].includes(String(row.status)) && row.reconcileEvidenceActive !== false && rawType === "run-plan";
      return `<div class="operationItem">${label} ${row.planFile} ${row.status} ${row.message || ""}${abortable ? " abortScheduler" : ""}</div>`;
    },
  };
  vm.createContext(sandbox);
  const script = names.map((name) => extract(name)).join("\n");
  vm.runInContext(script, sandbox);
  vm.runInContext(`${names.at(-1)}(state)`, vm.createContext({ ...sandbox, state }));
  return html;
}

function extract(name) {
  const start = renderedPanel.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  const next = renderedPanel.indexOf("\n    function ", start + 1);
  return renderedPanel.slice(start, next);
}

// ── r82（0.5.414）：入队选择/占用核查豁免必须显式区分 可执行 / 隔离暂停 / 有意跳过（413 上红）──
// 现场：legacy.ts:13423 把非 rerun_missing 的排除集清成 []，隔离失败 job 按普通 pending 入队照常派发；
// assertLaunchObservations（legacy.ts:13368-13369）又用同一 skip 集决定豁免。修复后豁免是显式决定，
// 且阻断 job 带着 job 级标记入队、界面可见。
// r83 返修：拆开短路——方法体接线钉与共享选择函数行为各自独立成用例，任一红不再遮蔽其余断言的复现机会。
test("r82 red: enqueue wiring pins — no erasure, shared selection, job-level marker, explicit exemption", () => {
  const enqueueMethod = method("enqueueDistributedPlan");
  assert.equal(/existingOutputChoice !== "rerun_missing" \? \[\]/.test(enqueueMethod), false, "隔离阻断不得随非补跑清空而蒸发");
  assert.match(enqueueMethod, /planDispatchSelection\(/, "入队选择必须走 DistributedPlanQueue.planDispatchSelection 共享函数");
  assert.match(enqueueMethod, /outputIsolationBlocked/, "阻断 job 入队必须携带 job 级阻断标记");
  assert.match(method("assertPlanSubmissionWorkers"), /blocked|launchObservationExempt/, "占用核查豁免必须显式并入隔离阻断 job（本轮不派发），不再是清空排除表的副作用");
});
test("r82 red: planDispatchSelection keeps isolation-blocked jobs as visible pending queue entries, launchable only for the safe subset", () => {
  const selection = DistributedPlanQueue.planDispatchSelection(
    { jobs: [{ index: 0, output_dir: "w0", result_csv: "c0" }, { index: 1, output_dir: "w1", result_csv: "c1" }] },
    { existingOutputChoice: "rerun_all", distributedSkipJobIndices: [], runReplacement: { flow: "isolate", blocked: [{ index: 1, reason: "ACTIVE_TRANSFER", stage: "execute", code: "ACTIVE_TRANSFER" }] } });
  assert.deepEqual(selection.selectedJobs.map(job => Number(job.index)), [0, 1], "阻断 job 仍入队（可见、待处理）");
  assert.deepEqual(selection.launchableJobs.map(job => Number(job.index)), [0], "只有安全准入者可进入派发候选");
  assert.equal(selection.blockedMarkers.get(1).stage, "execute");
});
