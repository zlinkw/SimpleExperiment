"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");
const Module = require("node:module");
require("../_helpers/registerTsRequire");
const root = path.resolve(__dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const retired = ["publishGithub", "syncGithub", "overwriteGithub", "createBranchPr", "mergeBranchPr"];

test("retired Git actions reject both local API and panel before any provider action", async () => {
  const source = read("src/extension/legacy.ts");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  const methods = [];
  function visit(node) {
    if (ts.isMethodDeclaration(node) && ["invokeApi", "handleMessageCore"].includes(node.name.getText(tree)))
      methods.push(node.getText(tree));
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.equal(methods.length, 2);
  const js = ts.transpileModule("class Host {" + methods.join("\n") + "}; Host", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const Host = vm.runInNewContext(js, {
    RETIRED_GIT_COMMANDS: new Set(retired),
    stringField: (params, key) => params[key] || ""
  });
  const host = new Host();
  for (const command of retired) {
    await assert.rejects(host.invokeApi({ command }), /GIT_AUTOMATION_RETIRED/);
    await assert.rejects(host.handleMessageCore({}, command), /GIT_AUTOMATION_RETIRED/);
  }
});

test("activation and default panels do not expose Git automation", () => {
  const activation = read("src/extension/Activation.ts");
  assert.doesNotMatch(activation, /maybeAutoInstallGitBackup|registerGitBackupCommands|registerGitHubSyncCommands/);
  const pkg = JSON.parse(read("package.json"));
  for (const name of ["setupGitBackup", "removeGitBackup", "showGitBackupStatus", "syncToGitHub", "publishToGitHub"]) {
    assert.equal(pkg.activationEvents.includes("onCommand:simpleExperiment." + name), false);
    assert.equal(pkg.contributes.commands.some(row => row.command === "simpleExperiment." + name), false);
  }
  for (const file of ["src/ui/PanelHtml.legacy.ts", "src/ui/sections/SyncSection.ts"]) {
    const html = read(file);
    for (const command of retired) assert.equal(html.includes('data-command="' + command + '"'), false);
    assert.match(html, /data-command="uploadProjectToWorkers"/);
  }
  assert.match(read("src/ui/PanelHtml.legacy.ts"), /Git 自动化已退役，请使用 Git 或 gh 管理仓库/);
  assert.match(read("src/ui/PanelHtml.legacy.ts"), /const pinnedCommandDefaults = \["testAll", "snapshot", "startAllConnections", "runPlan", "syncPendingPlanArtifacts", "configureCodeSyncIncludes"\]/);
});

test("rendered panel retains valid script and the independent upload action", () => {
  const file = path.join(root, "src/ui/PanelHtml.legacy.ts");
  const code = ts.transpileModule(read("src/ui/PanelHtml.legacy.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const loaded = new Module(file, module);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded._compile(code, file);
  const html = loaded.exports.renderPanelHtml();
  for (const command of retired) assert.equal(html.includes('data-command="' + command + '"'), false);
  assert.match(html, /data-command="uploadProjectToWorkers"/);
  const script = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map(match => match[1]).find(value => value.includes('addEventListener("message"'));
  assert.ok(script);
  assert.doesNotThrow(() => new vm.Script(script));
});

test("branch rows retain project controls without retired Git actions", () => {
  const file = path.join(root, "src/ui/PanelHtml.legacy.ts");
  const loaded = new Module(file, module);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded._compile(ts.transpileModule(read("src/ui/PanelHtml.legacy.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText, file);
  const html = loaded.exports.renderPanelHtml();
  const script = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map(match => match[1]).find(value => value.includes('addEventListener("message"'));
  const tree = ts.createSourceFile("panel.js", script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  let renderer;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === "renderBranchProjectsCard") renderer = node.getText(tree);
    ts.forEachChild(node, visit);
  }
  visit(tree); assert.ok(renderer);
  let rendered = "";
  const sandbox = { el: () => ({}), asArray: value => Array.isArray(value) ? value : [],
    esc: String, escAttr: String, setHtmlIfChanged: (_target, value) => { rendered = value; } };
  vm.createContext(sandbox);
  vm.runInContext(renderer, sandbox);
  sandbox.renderBranchProjectsCard({ branchProjects: { pending: false, currentWorkspaceRoot: "C:/main",
    ancestors: [{ record: { id: "a", label: "main", gitRoot: "C:/main" }, state: "verified" }],
    branches: [{ record: { id: "b", ancestorId: "a", label: "branch", workspaceRoot: "C:/branch" }, state: "verified" }] } });
  assert.match(rendered, /分支 branch/);
  assert.match(rendered, /data-command="openBranchProject"/);
  assert.match(rendered, /data-command="previewBranchRemoval"/);
  for (const command of retired) assert.equal(rendered.includes('data-command="' + command + '"'), false);
  const projection = { pending: false, branches: [], ancestors: [{ record: { id: 'a', gitRoot: 'C:/main' } }],
    results: { roots: [{ root: 'C:/main', plans: [{ planId: 'p2', planFile: 'two.yaml', hasExecutionSource: true }] }] },
    headVerify: { ok: true, planFile: 'two.yaml', headCommit: 'abc123', coveredFiles: 2 } };
  sandbox.renderBranchProjectsCard({ branchProjects: projection });
  assert.match(rendered, /data-command="verifyBranchHeadBinding" data-branch-root="C:\/main" data-plan-id="p2"/);
  assert.match(rendered, /原运行提交未知/);
  assert.doesNotMatch(rendered, /与原运行同一提交/);
  projection.headVerify.provenanceCommit = 'def456';
  sandbox.renderBranchProjectsCard({ branchProjects: projection });
  assert.match(rendered, /原运行 def456 → 当前 abc123/);
  assert.doesNotMatch(rendered, /可复用不重跑/);
  Object.assign(projection.headVerify, { provenanceCommit: 'abc123', sameRunCommit: true });
  sandbox.renderBranchProjectsCard({ branchProjects: projection });
  assert.match(rendered, /与原运行同一提交/);
});

test("artifact actions require a verified completed task", () => {
  const file = path.join(root, "src/ui/PanelHtml.legacy.ts");
  const loaded = new Module(file, module);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded._compile(ts.transpileModule(read("src/ui/PanelHtml.legacy.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText, file);
  const html = loaded.exports.renderPanelHtml();
  const script = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map(match => match[1]).find(value => value.includes('addEventListener("message"'));
  const tree = ts.createSourceFile("panel.js", script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  const functions = new Map();
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node.getText(tree));
    ts.forEachChild(node, visit);
  }
  visit(tree);
  const names = ["currentManualJobSelection", "asArray", "esc", "escAttr", "distributedPlanRecoveryView", "executionPlanGroupKey",
    "executionCurrentDistributedJobs", "executionSubmissionLabel", "executionOperationWorkflowId", "executionNewerSubmission",
    "executionDeferredView", "renderExecutionPlanList"];
  let rendered = "";
  const sandbox = { manualJobSelections: new Map(), operationRowsForState: () => [], taskSectionViewModelForState: () => ({ allRows: [] }),
    taskPlanFile: row => row.planFile, taskSelectionSetsForState: () => ({}), normalizePlanSelectionKey: String,
    samePlanSelection: (a, b) => a === b, selectedExecutionPlanFile: "", collapsedExecutionPlanKeys: new Set(),
    persistWebviewState() {}, taskStatusToken: String, TASK_LIVE_STATUS_TOKENS: new Set(["running"]),
    TASK_QUEUED_STATUSES: new Set(["queued"]), TASK_TERMINAL_STATUSES: new Set(["completed"]),
    operationIsActive: () => false, operationIsFailureLike: () => false, operationHasDeadEvidence: () => false,
    taskFailureLikeStatus: status => status === "failed", planBaseName: file => file.split("/").pop(),
    detailsOpenAttr: () => "", statusClass: String, loadingPrefix: () => "", renderOperationItem: () => "",
    renderTaskCards: () => "", setHtmlIfChanged: (_, value) => { rendered = value; } };
  vm.createContext(sandbox);
  vm.runInContext(names.map(name => { assert.ok(functions.has(name), name); return functions.get(name); }).join("\n"), sandbox);
  const job = { index: 0, status: "completed", lifecycleProtocol: 2, executionState: "exited", resultState: "unverified",
    completionState: "unverified", workerId: "w1", commandId: "c1", outputDir: "work/job" };
  const state = { setup: { workerTunnels: [{ id: "w1", enabled: true }, { id: "w2", enabled: true }] },
    distributedPlans: [{ id: "p1", planFile: "plan.yaml", enqueuedAt: "2026-11-01T00:00:00Z", jobs: [job] }] };
  sandbox.renderExecutionPlanList(state);
  assert.match(rendered, /执行结束，产物待核实/);
  assert.doesNotMatch(rendered, /data-command="retryJobArtifactSync"/);
  job.completionState = "review_required";
  sandbox.renderExecutionPlanList(state);
  assert.match(rendered, /执行结束，产物待核实/);
  assert.doesNotMatch(rendered, /完成但有异常/);
  job.completionState = "verified"; job.resultState = "complete";
  sandbox.renderExecutionPlanList(state);
  assert.doesNotMatch(rendered, /data-command="retryJobArtifactSync"/);
  job.verifiedCompletionValid = true;
  sandbox.renderExecutionPlanList(state);
  assert.match(rendered, /data-command="retryJobArtifactSync"/);
});
