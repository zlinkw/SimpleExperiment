const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readSource } = require("../_helpers/sourceReader");

const extension = readSource("src/extension.ts");
const panel = readSource("src/ui/PanelHtml.ts");

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing function ${name}`);
  const body = source.indexOf("{", start);
  let depth = 0;
  for (let index = body; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

function experimentSummary(options = {}) {
  const sandbox = {
    planFromContext: () => options.plan,
    overviewProjectStats: () => ({ plans: options.planCount || 0 }),
    overviewTaskStats: () => ({ running: 1, queued: 2, failed: 3, completed: 4 }),
    planExecutionStage: () => options.stage || { phase: "ready", command: "runPlan" },
    planActiveRunEvidence: () => ({ active: options.active === true }),
    planExecutionPhaseLabel: (phase) => phase,
    enabledWorkerTunnelsForState: () => options.workers || [],
    overviewProjectReadiness: () => options.readiness || { ready: true, blocking: false, status: "可提交", detail: "当前门禁已就绪" },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(panel, "experimentSummaryModel") + "\nthis.check = experimentSummaryModel;", sandbox);
  return JSON.parse(JSON.stringify(sandbox.check(options.state || { workspace: { open: true, name: "Project A", root: "D:/Projects/A" } })));
}

test("compact project summary keeps the exact path on demand and one onboarding action", () => {
  const target = {};
  const sandbox = {
    el: id => id === "experimentSummary" ? target : undefined,
    experimentSummaryModel: state => state.model, debugModeDisableReason: () => "", simpleSftpCommandDisableReason: () => "",
    esc: String, escAttr: String, setHtmlIfChanged: (node, html) => { node.html = html; }
  };
  vm.runInNewContext(extractFunction(panel, "renderExperimentSummary") + "\nthis.render = renderExperimentSummary;", sandbox);
  const model = experimentSummary();
  sandbox.render({ model, projectOnboarding: { required: true, actionCommand: "bootstrapProject" } });
  assert.match(target.html, /<details><summary[^>]*>Project A<\/summary><div>D:\/Projects\/A<\/div><\/details>/);
  assert.doesNotMatch(target.html, /data-command="bootstrapProject"|未选择/);
  sandbox.render({ model });
  assert.match(target.html, /data-command="bootstrapProject"/);
  sandbox.render({ model: experimentSummary({ state: {workspace: {open: true}, degradedMessage: "读取失败"} }),
    projectOnboarding: {required: true} });
  assert.match(target.html, /读取失败/);
  assert.match(target.html, /data-section-target="diagnostics"/);
});

test("experiment summary names the exact project and Plan without inventing a target", () => {
  const closed = experimentSummary({ state: {} });
  assert.equal(closed.status, "未打开项目");
  assert.equal(closed.action.command, "bootstrapProject");
  const empty = experimentSummary();
  assert.equal(empty.status, "尚无 PLAN");
  assert.equal(empty.action.command, "bootstrapProject");
  const multiple = experimentSummary({ planCount: 2 });
  assert.equal(multiple.planFile, "");
  assert.equal(multiple.action.section, "plans");
  assert.equal(multiple.action.command, undefined);
  const selected = experimentSummary({ plan: { planFile: "experiments/plans/b.yaml" }, workers: [{ id: "worker-a" }] });
  assert.equal(selected.project, "Project A");
  assert.equal(selected.path, "D:/Projects/A");
  assert.equal(selected.action.command, "runPlan");
  assert.equal(selected.action.planFile, "experiments/plans/b.yaml");
  const noWorker = experimentSummary({ plan: { planFile: "experiments/plans/b.yaml" } });
  assert.equal(noWorker.status, "未配置启用的 Worker");
  assert.equal(noWorker.action.section, "settings");
  assert.equal(noWorker.action.command, undefined);
});

test("experiment summary routes active, failed and uncertain tasks to review instead of resubmitting", () => {
  const plan = { planFile: "experiments/plans/a.yaml" };
  for (const phase of ["monitor", "submitting", "validating", "dry-running", "review", "debug-review"]) {
    const model = experimentSummary({ plan, stage: { phase, status: "查询对应任务" } });
    assert.equal(model.action.section, "execution", phase);
    assert.equal(model.action.command, undefined, phase);
  }
  const completed = experimentSummary({ plan, stage: { phase: "results" } });
  assert.equal(completed.action.section, "results");
  const active = experimentSummary({ plan, active: true });
  assert.equal(active.action.section, "execution");
  const unknown = experimentSummary({ plan, state: { workspace: { open: true, name: "Project A" }, degradedMessage: "本轮查询失败" } });
  assert.equal(unknown.project, "Project A");
  assert.equal(unknown.status, "本轮状态未取得");
  assert.equal(unknown.action.section, "diagnostics");
  const offline = experimentSummary({ plan, workers: [{ id: "worker-a" }], stage: { phase: "validate", command: "validatePlan", label: "重新校验" }, readiness: { blocking: true, outputReady: true, status: "Agent 待检测", detail: "Worker 离线" } });
  assert.equal(offline.detail, "Worker 离线");
  assert.equal(offline.action.command, undefined);
  const validation = experimentSummary({ plan, workers: [{ id: "worker-a" }], stage: { phase: "validate", command: "validatePlan", label: "重新校验" }, readiness: { blocking: true, outputReady: true, status: "校验待修复", detail: "缺少配置" } });
  assert.equal(validation.action.command, "validatePlan");
  assert.equal(validation.action.planFile, plan.planFile);
  assert.match(panel, /本机任务记录（未查询服务器当前状态[^）]*不代表科研结论）/);
  assert.match(panel, /准备阶段会写入服务器/);
});

function bootstrapCompletion(options) {
  const sandbox = { HUB_READY_STATUSES: new Set(["ok", "file_api_unavailable", "agent_ok"]) };
  vm.createContext(sandbox);
  vm.runInContext([
    extractFunction(extension, "projectBootstrapEndpointReadiness"),
    extractFunction(extension, "projectBootstrapCompletion"),
    "this.check = projectBootstrapCompletion;",
  ].join("\n"), sandbox);
  return JSON.parse(JSON.stringify(sandbox.check(options)));
}

function bootstrapPlanSelection(plans, planFileInput, selectedPlanId) {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(extension, "projectBootstrapPlanSelection") + "\nthis.check = projectBootstrapPlanSelection;", sandbox);
  return JSON.parse(JSON.stringify(sandbox.check(plans, planFileInput, selectedPlanId)));
}

function projectOnboardingState(options) {
  const sandbox = {
    path: require("node:path"),
    EMPTY_PROJECT_ONBOARDING_SOURCE: Object.freeze({}),
    projectOnboardingStateForWebviewCache: new WeakMap(),
  };
  vm.createContext(sandbox);
  vm.runInContext([
    extractFunction(extension, "serverSetupMissingItems"),
    extractFunction(extension, "initialServerSetupComplete"),
    extractFunction(extension, "projectOnboardingStateForWebview"),
    "this.check = projectOnboardingStateForWebview;",
  ].join("\n"), sandbox);
  return JSON.parse(JSON.stringify(sandbox.check(options)));
}

test("project onboarding keeps staged actions and respects readiness order", () => {
  assert.match(extension, /function projectOnboardingStateForWebview\(options\)/);
  assert.match(extension, /const projectOnboarding = projectOnboardingStateForWebview\(\{/);
  assert.match(panel, /id="projectOnboardingNotice"/);
  assert.match(panel, /function renderProjectOnboardingNotice\(state\)/);
  assert.match(panel, /function renderProjectOnboardingFlow\(state, project, meta\)/);
  const flow = extractFunction(panel, "renderProjectOnboardingFlow");
  for (const step of ["1. 基础设施", "2. Plan 与输出", "3. Agent 连接", "4. 运行与监控", "5. 产物状态"]) {
    assert.match(flow, new RegExp(step));
  }
  assert.match(flow, /const activeIndex = stepSpecs\.findIndex\(\(step\) => !step\.ok\)/);
  assert.match(flow, /pending: activeIndex >= 0 && index > activeIndex/);
  assert.match(panel, /function renderPlanPreparationContext\(state, selectedPlan, outputReady, adapterConfig\)/);
  assert.doesNotMatch(panel, /function renderPlanRunActions\(/);
  assert.doesNotMatch(panel, /data-command="runPlan"[^>]*>运行<\/button>/);
});
test("configured single-project workspaces keep onboarding visible until explicitly completed", () => {
  const setup = {
    savedSessionPath: "C:/Sessions/hub.xsh",
    agentProjectDir: "/srv/projects",
    workerTunnels: [{
      id: "worker-a",
      workerHost: "worker.example",
      workerUser: "research",
      savedSessionPath: "C:/Sessions/worker-a.xsh",
      agentProjectDir: "/srv/projects",
      enabled: true,
    }],
  };
  const workspace = { root: "D:/GitRepo/Demo", name: "Demo", singleProject: true };
  const pending = projectOnboardingState({ workspace, setup, simpleSftp: { ready: true }, promptShown: 0 });
  assert.equal(pending.required, true);
  assert.equal(pending.completed, false);
  assert.match(pending.detail, /Demo/);

  const completed = projectOnboardingState({ workspace, setup, simpleSftp: { ready: true }, completed: true, promptShown: 1 });
  assert.equal(completed.required, false);
  assert.equal(completed.completed, true);
  const dismissed = projectOnboardingState({ workspace, setup, simpleSftp: { ready: true }, promptShown: 1 });
  assert.equal(dismissed.required, true);
  assert.equal(dismissed.ready, true);
  const noWorkspace = projectOnboardingState({ workspace: { ...workspace, singleProject: false }, setup, simpleSftp: { ready: true }, promptShown: 0 });
  assert.equal(noWorkspace.required, false);
  const missingWorker = projectOnboardingState({ workspace, setup: { ...setup, workerTunnels: [] }, simpleSftp: { ready: true }, promptShown: 0 });
  assert.equal(missingWorker.required, true);
  assert.equal(missingWorker.blocked, true);
  assert.match(missingWorker.detail, /至少一个启用的执行 Worker/);
});

test("quick project onboarding records local recognition before separate run preparation", () => {
  assert.match(extension, /case "bootstrapProject":\s*await this\.bootstrapProjectFromUi\(\)/);
  assert.match(extension, /async bootstrapProjectFromUi\(\)/);
  assert.match(extension, /async pickProjectBootstrapPlan\(plans\)/);
  assert.match(extension, /title: "选择要接入并运行的 Plan"/);
  assert.match(extension, /插件不会默认使用列表第一项/);
  assert.match(extension, /selectionChanged[\s\S]{0,900}queueSelectedPlanResultParse\("识别工作区切换计划", planFile\)/);
  assert.match(extension, /async pickPlanBaseConfig\(configs, options = \{\}\)/);
  assert.match(extension, /async pickGuidedPlanEntry\(root, entries, stage\)/);
  assert.match(extension, /title: stage === "test" \? "选择评估入口" : "选择训练入口"/);
  assert.match(extension, /inputExistingWorkspaceConfig\(options\.root\)/);
  assert.match(extension, /title: "选择新 Plan 使用的配置"/);
  assert.match(extension, /if \(list\.length <= 1\)/);
  assert.match(extension, /if \(!plans\.length\) \{\s*await this\.generatePlanGuideFromUi\(false\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return;\s*await this\.refreshLocalPlanMetadata\(\{ post: false, force: true \}\);/);
  const bootstrapGenerationStart = extension.indexOf("async bootstrapProjectFromUi()");
  const bootstrapGenerationEnd = extension.indexOf("async handleProjectBootstrapAction", bootstrapGenerationStart);
  assert.doesNotMatch(extension.slice(bootstrapGenerationStart, bootstrapGenerationEnd), /generateOutputAdapterFromUi\(/);
  const localBootstrap = extension.slice(bootstrapGenerationStart, bootstrapGenerationEnd);
  assert.match(localBootstrap, /await this\.markProjectOnboardingComplete\(projectContext\)/);
  assert.match(localBootstrap, /本地工作区已识别/);
  assert.doesNotMatch(localBootstrap, /await this\.testTunnel\(false\)/);
  assert.match(extension, /next === "准备 Agent 并启动"[\s\S]{0,100}this\.prepareAgentsForFirstRun\(false\)/);
  assert.match(extension, /next === "打开服务器设置"[\s\S]{0,100}openPanelAt\("settings", "settings-servers", \{ userInitiated: true \}\)/);
  assert.doesNotMatch(extension, /next === "开始一键配置"/);
  assert.match(extension, /next === "打开连接设置"[\s\S]{0,140}workbench\.action\.openSettings/);
  assert.match(extension, /next === "恢复在线连接"[\s\S]{0,180}clearOfflineImport\(\)[\s\S]{0,180}ensureRealtimeConnected\("resume from project onboarding", true\)/);
  assert.match(extension, /next === "打开当前 Plan" && context\.planFile\)[\s\S]{0,120}openWorkspaceFileForProjectContext\(context\.planFile, projectContext\)/);
  assert.match(extension, /next === "打开接入配置" && context\.adapterConfig\)[\s\S]{0,120}openWorkspaceFileForProjectContext\(context\.adapterConfig, projectContext\)/);
  assert.match(extension, /next === "查看运行进度"[\s\S]{0,100}openPanelAt\("execution", "execution-operations", \{ userInitiated: true \}\)/);
  assert.match(extension, /next === "查看提交进度"[\s\S]{0,120}openPanelAt\("operations", "operations-list", \{ userInitiated: true \}\)/);
  assert.match(extension, /next === "校验并提交运行"[\s\S]{0,180}this\.runActionCommand\("runPlan"/);
  assert.match(extension, /async addWorkerConfigFromUi\(showMessage = true\)[\s\S]{0,2200}return true/);
  assert.match(extension, /async assertPlanLocalConfigFiles\(body,/);
  assert.match(extension, /PLAN 命令静态检查失败/);
  const bootstrapStart = extension.indexOf("async bootstrapProjectFromUi()");
  const bootstrapEnd = extension.indexOf("async generateOutputAdapterFromUi()", bootstrapStart);
  const bootstrap = extension.slice(bootstrapStart, bootstrapEnd);
  assert.ok(bootstrap.indexOf("await this.persistProjectPlanSelectionState()") < bootstrap.indexOf("await this.markProjectOnboardingComplete(projectContext)"));
  assert.doesNotMatch(bootstrap, /await this\.handleProjectBootstrapAction\(/);
  assert.doesNotMatch(bootstrap, /gateDiagnostics = projectOutputGateDiagnostics\(project, selected\);\s*}\s*if \(planFile\)\s*await openWorkspaceFile\(planFile\)/);
  const planGuideStart = extension.indexOf("async generatePlanGuideFromUi(");
  const planGuideEnd = extension.indexOf("async pickGuidedPlanEntry(", planGuideStart);
  const planGuide = extension.slice(planGuideStart, planGuideEnd);
  assert.match(planGuide, /async generatePlanGuideFromUi\(openAfterCreate = true\)/);
  assert.match(planGuide, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(planGuide, /beforeRename:[\s\S]*?projectContextIsCurrent\(projectContext\)/);
  assert.match(planGuide, /if \(openAfterCreate && this\.projectContextIsCurrent\(projectContext\)\)\s*await openWorkspaceFile\(relative\)/);
  assert.doesNotMatch(bootstrap, /generatePlanGuideFromUi\(\)/);
});

test("quick project onboarding never silently falls back to the first of multiple plans", () => {
  const plans = [
    { planFile: "experiments/plans/a.yaml", planId: "a" },
    { planFile: "experiments/plans/b.yaml", planId: "b" },
  ];
  const selectedByFile = bootstrapPlanSelection(plans, "experiments/plans/b.yaml", "");
  assert.equal(selectedByFile.plan.planId, "b");
  assert.equal(selectedByFile.needsChoice, false);

  const selectedById = bootstrapPlanSelection(plans, "", "a");
  assert.equal(selectedById.plan.planFile, "experiments/plans/a.yaml");

  const selectedFileWins = bootstrapPlanSelection(plans, "experiments/plans/b.yaml", "a");
  assert.equal(selectedFileWins.plan.planId, "b");

  const ambiguous = bootstrapPlanSelection(plans, "", "");
  assert.equal(ambiguous.plan, undefined);
  assert.equal(ambiguous.needsChoice, true);

  const only = bootstrapPlanSelection([plans[0]], "", "");
  assert.equal(only.plan.planId, "a");
  assert.equal(only.needsChoice, false);
});

test("quick project onboarding reports only the next action proven by current readiness", () => {
  const outputIncomplete = bootstrapCompletion({ outputGateReason: "缺少结果路径", realtimeMode: true, setupComplete: true, workers: [{ status: "ok" }], hubStatus: "ok" });
  assert.equal(outputIncomplete.state, "output_incomplete");
  assert.equal(outputIncomplete.action, "打开当前 Plan");
  assert.equal(bootstrapCompletion({ outputGateReason: "缺少结果路径", outputGateNextLabel: "接入配置", adapterConfig: "experiments/simple_project.yaml" }).action, "查看接入说明");
  assert.equal(bootstrapCompletion({ outputGateReason: "缺少结果路径", outputGateNextLabel: "接入配置" }).action, "查看接入说明");
  assert.equal(bootstrapCompletion({ outputGateReason: "配置文件缺失", outputGateNextLabel: "配置文件", adapterConfig: "experiments/simple_project.yaml" }).action, "打开当前 Plan");
  assert.match(panel, /请 AI 根据当前任务和实际输出配置接入/);
  assert.equal(bootstrapCompletion({ setupComplete: false }).action, "打开服务器设置");
  const workerRequired = bootstrapCompletion({ setupComplete: true, workers: [] });
  assert.equal(workerRequired.state, "worker_required");
  assert.equal(workerRequired.action, "打开服务器设置");
  const offline = bootstrapCompletion({ realtimeMode: false, setupComplete: true, workers: [{ status: "ok" }] });
  assert.equal(offline.state, "offline_import");
  assert.equal(offline.action, "打开连接设置");
  const importedOffline = bootstrapCompletion({ realtimeMode: false, offlineBundleActive: true, setupComplete: true, workers: [{ status: "ok" }] });
  assert.equal(importedOffline.state, "offline_import");
  assert.equal(importedOffline.action, "恢复在线连接");
  const missingAgent = bootstrapCompletion({ realtimeMode: true, setupComplete: true, hubStatus: "ok", workers: [{ label: "Worker A", status: "agent_project_mismatch" }] });
  assert.equal(missingAgent.action, "准备 Agent 并启动");
  assert.match(missingAgent.message, /Worker A Agent 未通过当前项目检测/);
  const activeTasks = bootstrapCompletion({ realtimeMode: true, setupComplete: true, hubStatus: "local_port_closed", workers: [{ label: "Worker A", status: "unknown" }], activeRun: { active: true, taskCount: 2, operationCount: 1 } });
  assert.equal(activeTasks.state, "active_run");
  assert.equal(activeTasks.action, "查看运行进度");
  assert.match(activeTasks.message, /2 个任务、1 个提交操作/);
  const activeSubmission = bootstrapCompletion({ realtimeMode: true, setupComplete: true, workers: [{ status: "unknown" }], activeRun: { active: true, taskCount: 0, operationCount: 1 } });
  assert.equal(activeSubmission.action, "查看提交进度");
  const activeRunWins = bootstrapCompletion({ outputGateReason: "缺少结果路径", setupComplete: false, realtimeMode: false, activeRun: { active: true, taskCount: 1, operationCount: 1 } });
  assert.equal(activeRunWins.state, "active_run");
  assert.equal(activeRunWins.action, "查看运行进度");
  const completionStart = extension.indexOf("function projectBootstrapCompletion(options)");
  const completionEnd = extension.indexOf("function automaticResultParseReady", completionStart);
  const completionSource = extension.slice(completionStart, completionEnd);
  assert.ok(completionSource.indexOf("if (activeRun.active)") < completionSource.indexOf("const outputGateReason"));
  const ready = bootstrapCompletion({ realtimeMode: true, setupComplete: true, hubStatus: "file_api_unavailable", workers: [{ label: "Worker A", status: "ok" }] });
  assert.equal(ready.state, "ready");
  assert.equal(ready.action, "校验并提交运行");
  assert.match(ready.message, /校验并提交运行/);
});

test("quick project onboarding opens the exact panel destination", () => {
  assert.match(extension, /webviewReady = false/);
  const ready = extension.slice(extension.indexOf('case "webviewReady":'), extension.indexOf('case "webviewHeartbeatAck":'));
  assert.match(ready, /flushPendingPanelNavigation\(\)/);
  assert.match(extension, /if \(options\.userInitiated !== true\) return false/);
  assert.match(extension, /async openPanelAt\(section, anchor = section, options = \{\}\)/);
  assert.match(extension, /postMessage\(\{ type: "navigate", \.\.\.target \}\)/);
  assert.match(panel, /vscode\.postMessage\(\{ command: "webviewReady", documentGeneration: panelDocumentGeneration/);
  assert.match(panel, /item\.type === "navigate"/);
  assert.match(panel, /if \(item\.userInitiated === true \|\| item\.openResultMapping === true\) latestNavigationMessage = item/);
  assert.match(panel, /navigateToResourceTarget\(navigation\.section, navigation\.anchor, \{ force: true \}\)/);
});
