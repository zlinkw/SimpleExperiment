const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { readSource } = require("../_helpers/sourceReader");

const source = readSource("src/extension.ts");
const readme = fs.readFileSync(path.join(__dirname, "../../README.md"), "utf8");
const legacyNotes = fs.readFileSync(path.join(__dirname, "../../docs/technical-notes.md"), "utf8");
const guide = fs.readFileSync(path.join(__dirname, "../../docs/simple-experiment-setup.md"), "utf8");

function methodBody(name, nextName) {
  const start = source.indexOf(`    ${name}(`);
  const end = source.indexOf(`    ${nextName}(`, start + 1);
  assert.ok(start >= 0 && end > start, `missing ${name}`);
  return source.slice(start, end);
}

test("workspace folder changes reload isolated project context", () => {
  assert.match(source, /onDidChangeWorkspaceFolders\(\(\) => void provider\?\.handleWorkspaceFoldersChanged\(\)\)/);
  const handler = methodBody("handleWorkspaceFoldersChanged", "async reloadProjectContextAfterWorkspaceChange");
  const flow = methodBody("async reloadProjectContextAfterWorkspaceChange", "resetProjectContextInMemory");
  const reset = methodBody("resetProjectContextInMemory", "async migrateLegacyProjectUiStateFromVsCode");
  assert.match(handler, /previous\.catch\(\(\) => undefined\)[\s\S]*\.then\(\(\) => this\.reloadProjectContextAfterWorkspaceChange\(\)\)/);
  assert.match(handler, /recordActionError\(\{ command: "workspaceChanged"/);
  assert.match(handler, /this\.workspaceChangePromise === current/);
  assert.ok(flow.indexOf("resetProjectContextInMemory()") < flow.indexOf("resetClient()"));
  assert.ok(flow.indexOf("resetClient()") < flow.indexOf("bootstrapProjectLocalUiState()"));
  assert.ok(flow.indexOf("bootstrapProjectLocalUiState()") < flow.indexOf("refreshLocalPlanMetadata"));
  assert.match(flow, /ensureSelectedPlanFileWatchers\("workspace folders changed"\)/);
  assert.match(flow, /testTunnel\(false\)/);
  assert.match(flow, /postState\(true\)/);

  for (const pattern of [
    /projectContextGeneration \+= 1/,
    /selectedPlanId = undefined/,
    /planFileInput = undefined/,
    /selectedExperimentIds\.clear\(\)/,
    /selectedRunKeys\.clear\(\)/,
    /selectedArchiveKeys\.clear\(\)/,
    /selectedTaskUiKeys\.clear\(\)/,
    /planSelectionPersistenceQueue\.dirty = false/,
    /taskSelectionPersistenceQueue\.dirty = false/,
    /projectStatePersistenceQueues\.values\(\)/,
    /offlineBundle = undefined/,
    /resultsSummary = undefined/,
    /projectUiLayout = undefined/,
    /localOperations = \{\}/,
    /lastCodeSyncState = \{\}/,
    /confirmedRemotePaths = \[\]/,
    /lastSnapshot = undefined/,
    /lastRealtimeState = undefined/,
    /gpuHistoryState\.reset\(\)/,
    /lastProbe = undefined/,
    /lastWorkerProbes = \{\}/,
  ]) assert.match(reset, pattern);
});

test("project selection writes are coalesced and isolated across workspace changes", () => {
  const planPersist = methodBody("async persistProjectPlanSelectionState", "reconcileProjectPlanSelection");
  const taskPersist = methodBody("async persistProjectTaskSelectionState", "private async persistCoalescedProjectState<T>");
  const coalesced = methodBody("private async persistCoalescedProjectState<T>", "private queueProjectStatePersistence<T>");
  const queue = methodBody("private queueProjectStatePersistence<T>", "async loadProjectOfflineBundleState");

  assert.match(planPersist, /persistCoalescedProjectState\(this\.planSelectionPersistenceQueue/);
  assert.match(taskPersist, /persistCoalescedProjectState\(this\.taskSelectionPersistenceQueue/);
  assert.match(coalesced, /queue\.dirty = true/);
  assert.match(coalesced, /while \(queue\.promise\)/);
  assert.match(queue, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(queue, /while \(queue\.dirty && this\.projectContextIsCurrent\(projectContext\)\)/);
  assert.match(queue, /const state = snapshot\(\);\s*queue\.dirty = false;[\s\S]{0,320}write\(projectContext\.root, state\)/);
  assert.match(queue, /if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(queue, /queue\.promise === persistence/);
});

test("all remaining project JSON states use independent coalesced queues", () => {
  const cases = [
    ["OfflineBundle", "offlineBundle", "writeProjectOfflineBundleState"],
    ["ActionErrors", "actionErrors", "writeProjectActionErrorsState"],
    ["UiLayout", "uiLayout", "writeProjectUiLayoutState"],
    ["DebugBundle", "debugBundle", "writeProjectDebugBundleState"],
    ["CodeSync", "codeSync", "writeProjectCodeSyncState"],
    ["RemotePathConfirmations", "remotePathConfirmations", "writeProjectRemotePathConfirmationsState"],
    ["LocalPlanMetadata", "localPlanMetadata", "writeProjectLocalPlanMetadataState"],
  ];
  for (const [name, key, writer] of cases) {
    const pattern = new RegExp(`async persistProject${name}State\\(\\) \\{[\\s\\S]{0,420}persistCoalescedProjectState\\(this\\.projectStatePersistenceQueue\\("${key}"\\)[\\s\\S]{0,320}${writer}`);
    assert.match(source, pattern, name);
  }
  const queueLookup = methodBody("private projectStatePersistenceQueue", "private queueProjectStatePersistence<T>");
  assert.match(queueLookup, /projectStatePersistenceQueues\.get\(key\)/);
  assert.match(queueLookup, /projectStatePersistenceQueues\.set\(key, queue\)/);
});

test("workspace reset precedes project loaders and stale scans cannot win", () => {
  const flow = methodBody("async reloadProjectContextAfterWorkspaceChange", "resetProjectContextInMemory");
  assert.ok(flow.indexOf("resetProjectContextInMemory()") < flow.indexOf("bootstrapProjectLocalUiState()"));
  assert.match(source, /generation !== this\.projectContextGeneration \|\| root !== workspaceRoot\(\)/);
  assert.match(source, /if \(this\.localPlanMetadataRefreshPromise === refresh\)/);
  assert.ok([...source.matchAll(/generation !== this\.projectContextGeneration/g)].length >= 6);
  const collection = fs.readFileSync(path.join(__dirname, "../../src/extension/ResultCollectionHost.ts"), "utf8");
  assert.match(collection, /h\.projectContextIsCurrent\(context\) && resultConnectionIsCurrent\(h, connection\) && key\(\) === binding/);
  assert.match(collection, /const check = \(\) => \{ if \(!current\(\)\) throw/);
  const workerAction = methodBody("async postWorkerTunnelAction", "activeWorkerActionOperation");
  assert.match(workerAction, /this\.assertActionAuthorityCurrent\(options\);\s*sent = true;\s*return client\.postWorkerAction\(workerId, action, request\)/);
  assert.match(workerAction, /if \(generation !== this\.projectContextGeneration \|\| client !== this\.client\)\s*return actionResult;\s*this\.localOperations\[request\.opId\]/);
  assert.match(legacyNotes, /切换工作区目录.*清空上一项目/);
  assert.match(legacyNotes, /切换工作区目录.*重新加载/);
});

test("stale plan watcher and debounce callbacks cannot cross workspace context", () => {
  const dispose = methodBody("disposeSelectedPlanFileWatchers", "ensureSelectedPlanFileWatchers");
  const ensure = methodBody("ensureSelectedPlanFileWatchers", "handleLocalPlanTextDocumentSave");
  const event = methodBody("async handleLocalPlanFileSystemEvent", "scheduleSelectedPlanLocalChangeParse");
  const debounce = methodBody("scheduleSelectedPlanLocalChangeParse", "queueResultParseAfterProjectChange");
  const reset = methodBody("resetProjectContextInMemory", "async migrateLegacyProjectUiStateFromVsCode");
  assert.match(source, /private planFileWatcherGeneration = 0/);
  assert.match(source, /private planLocalChangeParseGeneration = 0/);
  assert.match(dispose, /this\.planFileWatcherGeneration \+= 1/);
  assert.match(ensure, /const watcherGeneration = this\.planFileWatcherGeneration/);
  assert.match(ensure, /handleLocalPlanFileSystemEvent\(uri, watcherGeneration, root\)/);
  assert.match(event, /const generation = this\.projectContextGeneration/);
  assert.match(event, /root !== expectedRoot \|\| watcherGeneration !== this\.planFileWatcherGeneration/);
  assert.ok([...event.matchAll(/generation !== this\.projectContextGeneration \|\| root !== workspaceRoot\(\) \|\| watcherGeneration !== this\.planFileWatcherGeneration/g)].length >= 2);
  assert.match(debounce, /const timerGeneration = \+\+this\.planLocalChangeParseGeneration/);
  assert.match(debounce, /timerGeneration !== this\.planLocalChangeParseGeneration \|\| generation !== this\.projectContextGeneration \|\| root !== workspaceRoot\(\)/);
  assert.match(reset, /this\.planLocalChangeParseGeneration \+= 1/);
});

test("stale project-local state reads cannot overwrite the new workspace", () => {
  const bootstrap = methodBody("async bootstrapProjectLocalUiState", "captureProjectContext");
  const reader = methodBody("async readCurrentProjectState", "handleWorkspaceFoldersChanged");
  assert.match(bootstrap, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(bootstrap, /projectContextIsCurrent\(projectContext\)[\s\S]*migrateLegacyProjectUiStateFromVsCode\(projectContext\)/);
  assert.match(reader, /const context = this\.captureProjectContext\(\)/);
  assert.match(reader, /current: this\.projectContextIsCurrent\(context\)/);

  for (const stateReader of [
    "readProjectPlanSelectionState",
    "readProjectTaskSelectionState",
    "readProjectOfflineBundleState",
    "readProjectActionErrorsState",
    "readProjectUiLayoutState",
    "readProjectDebugBundleState",
    "readProjectCodeSyncState",
    "readProjectRemotePathConfirmationsState",
    "readProjectLocalOperationsState",
    "readProjectLocalPlanMetadataState",
  ]) {
    assert.match(source, new RegExp(`readCurrentProjectState\\(${stateReader}\\)`), stateReader);
    assert.doesNotMatch(source, new RegExp(`${stateReader}\\(workspaceRoot\\(\\)\\)`), stateReader);
  }

  const migration = methodBody("async migrateLegacyProjectUiStateFromVsCode", "effectiveConnectionMode");
  assert.match(migration, /projectContext = this\.captureProjectContext\(\)/);
  assert.ok([...migration.matchAll(/projectContextIsCurrent\(projectContext\)/g)].length >= 6);
});

test("offline bundle import cannot apply stale project state", () => {
  const source = methodBody("async importOffline", "async handleMessage");
  assert.match(source, /const generation = this\.projectContextGeneration/);
  assert.match(source, /const root = workspaceRoot\(\)/);
  assert.ok([...source.matchAll(/generation !== this\.projectContextGeneration \|\| root !== workspaceRoot\(\)/g)].length >= 4);
  assert.match(source, /await this\.pauseRealtimeStream\(\)/);
  assert.match(source, /this\.offlineBundle = result\.bundle/);
  assert.match(source, /if \(generation === this\.projectContextGeneration && root === workspaceRoot\(\)\)\s*this\.postState\(\)/);
});

test("plan save checks project context before and after each file operation", async () => {
  const save = methodBody("async savePlanFromUi", "async archivePlanFromUi");
  assert.match(save, /const generation = this\.projectContextGeneration/);
  assert.match(save, /const assertCurrent = \(\) => \{\s*if \(generation !== this\.projectContextGeneration \|\| root !== workspaceRoot\(\)\)/);
  assert.match(save, /await atomicWriteText\(fullPath, text, \{ beforeRename: async \(\) => \{ assertCurrent\(\); await message\?\._assertSaveCurrent\?\.\(\); \} \}\)/);
  assert.match(save, /if \(generation !== this\.projectContextGeneration \|\| root !== workspaceRoot\(\)\)\s*return savedWithoutRefresh\(\);\s*this\.postState\(\)/);
  const start = source.indexOf("async function writeWorkspaceTextWithBackup(");
  const end = source.indexOf("// Backups are plugin-owned", start);
  assert.ok(start > 0 && end > start);
  // Exercise the production helper: a workspace change at any awaited file boundary
  // must stop all later writes, including history allocation and current publication.
  const vm = require("node:vm");
  for (const boundary of ["mkdir", "readFile", "slot", "backup", "publish"]) {
    let current = true;
    const calls = [];
    const step = name => {
      calls.push(name);
      if (name === boundary) current = false;
    };
    const context = {
    DispatchHandoffGate: require("../../dist/features/DispatchHandoffGate.js"),
      path, workspaceRoot: () => path.resolve("workspace"),
      fs: {
        mkdir: async () => step("mkdir"),
        readFile: async () => { step("readFile"); return "old"; },
        writeFile: async (file, text, options) => { assert.equal(options.flag, "wx"); step("backup"); },
      },
      nextWorkspaceBackupSlot: async () => { step("slot"); return "history.bak"; },
      atomicWriteText: async () => step("publish"),
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) + ";this.save = writeWorkspaceTextWithBackup;", context);
    await assert.rejects(context.save(path.resolve("workspace", "plan.yaml"), "new", () => {
      if (!current) throw new Error("workspace changed");
    }), /workspace changed/);
    assert.deepEqual(calls, ["mkdir", "readFile", "slot", "backup", "publish"].slice(0, ["mkdir", "readFile", "slot", "backup", "publish"].indexOf(boundary) + 1));
  }
});

test("Plan archive checks the initiating workspace, branch and queue before changing the original", () => {
  assert.match(methodBody("async archivePlanFromUi", "async restoreArchivedPlanFromUi"), /return this\.archiveDeclaredPlanFromUi\(message\)/);
  const archive = methodBody("async archiveDeclaredPlanFromUi", "async archivePlanFromUi");
  assert.match(archive, /const context = this\.captureProjectContext\(\), branch = message\?\._branchPlanContext, root = branch\?\.root \|\| context.root/);
  assert.match(archive, /branch\?\.assertCurrent\(\);\s*if \(!this\.projectContextIsCurrent\(context\)\) throw new UiCommandCancelled/);
  assert.match(archive, /const snapshot = await this\.branchQueueSnapshotFor\(root\);\s*if \(snapshot\.state === "corrupt"\) throw [^\n]+\s*assertCurrent\(\); return snapshot\.queue/);
  assert.match(archive, /assertRunsUnchanged\(await loadQueue\(\)\);\s*assertCurrent\(\)/);
  assert.match(archive, /assertRunsUnchanged\(latest\);\s*\}\s*const verifiedSource = await safeResultOutputPath\(root, file\);\s*await assertPlanDir\(\);/);
  assert.match(archive, /else await fs\.rename\(verifiedSource,[\s\S]*?if \(!this\.projectContextIsCurrent\(context\)\)\s*return \{ ok: true,[^\n]*refreshCompleted: false,[^\n]*\n\s*if \(this\.planFileInput === file\)/);
  assert.match(archive, /await this\.refreshLocalPlanMetadata\(\{ post: false, force: true \}\);\s*assertCurrent\(\);\s*await this\.persistProjectPlanSelectionState\(\)/);
  assert.doesNotMatch(archive, /postWorkerAction|materializePlanArchiveEvidenceFiles/);
});

test("archived Plan restore cannot continue in a replacement workspace", () => {
  const restore = methodBody("async restoreArchivedPlanFromUi", "async runAllPlansFromUi");
  assert.match(restore, /const projectContext = this\.captureProjectContext\(\), branch = message\?\._branchPlanContext;\s*const root = branch\?\.root \|\| projectContext.root/);
  assert.match(restore, /branch\?\.assertCurrent\(\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*throw new UiCommandCancelled/);
  assert.match(restore, /const bundle = await readPlanArchiveBundle\(source\);\s*assertCurrent\(\)/);
  assert.match(restore, /if \(await fs\.readFile\(verifiedSource, "utf8"\) !== planText\) throw/);
  assert.match(restore, /if \(await fs\.readFile\(verifiedManifest, "utf8"\) !== manifestText\) throw/);
  assert.match(restore, /await atomicWriteText\(target, planText, \{ beforeRename: async \(\) => assertPlanDir\(\), noReplace: true \}\)/);
  assert.doesNotMatch(restore, /fs\.copyFile\(configSource/);
  assert.match(restore, /if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return \{ ok: true,[^\n]*refreshCompleted: false,[^\n]*\n\s*this\.planFileInput = restoredFile/);
  assert.match(restore, /await this\.refreshLocalPlanMetadata\(\{ post: false, force: true \}\);\s*assertCurrent\(\);\s*await this\.persistProjectPlanSelectionState\(\)/);
});

test("batch Plan execution keeps project, SFTP root, and Agent client authority", () => {
  const runAll = methodBody("async runAllPlansFromUi", "async generatePlanGuideFromUi");
  const codeReady = methodBody("async ensureCodeReadyForRun", "planSubmissionManifestKey");
  const sync = methodBody("async syncCodeTargets", "async confirmRemoteWriteTargets");
  const preflight = methodBody("async runPlanPreflight", "async confirmPlanRunSubmission");
  const scheduler = methodBody("async postPlanSchedulerAction", "workerPoolActionBody");
  const workerAction = methodBody("async postWorkerTunnelAction", "activeWorkerActionOperation");
  const wait = methodBody("async waitForOperationTerminalResult", "async finishOperationWatchdog");
  // 0.5.408 T3: the batch forwards the message plus the shared parentClientActionId through noticeMessage.
  assert.match(runAll, /const noticeMessage = \{ \.\.\.message, parentClientActionId: parentKey \};/);
  assert.match(runAll, /const result = await runAllPlans\(this, noticeMessage\);/);
  assert.match(runAll, /return result;/);
  const batch = fs.readFileSync(path.join(__dirname, "../../src/extension/SelectedPlanBatchHost.ts"), "utf8");
  assert.match(batch, /const context = host\.captureProjectContext\(\)/);
  assert.match(batch, /!host\.projectContextIsCurrent\(context\) \|\| host\.client !== client \|\| targetKey\(\) !== targets/);
  assert.match(batch, /await host\.withSubmissionLease\(operationId, \(\) => host\.runActionCommand\("runPlan", message\)\);\s*returned = true;\s*current\(\)/);
  assert.match(codeReady, /syncCodeTargets\(targets, "run", \{ projectContext, branch, assertCurrent, hashCompare: true, progressReport: \(text\) => reportStage\(text\), onTargetReady, beforeTargetReady \}\)/);
  assert.match(sync, /const projectContext = options\.projectContext/);
  assert.match(sync, /const root = branch\?\.root \|\| projectContext\?\.root \|\| workspaceRoot\(\)/);
  assert.match(sync, /confirmRemoteWriteTargets\([\s\S]{0,500}projectContext, branch\)/);
  // 0.5.419：取消必须仍会抛出，但只在全部已发起分支收敛之后抛（不把 finally 当作写入已结束）。
  // 取消分支必须收集取消而不是直接抛出（中间可能插入“未知写入保留”的真实处理，仍必须收敛到同一个 push）。
  assert.match(sync, /if \(isUiCommandCancelled\(error\)\) \{[\s\S]{0,700}?cancelledBranches\.push\(error\);/);
  assert.match(sync, /if \(cancelledBranches\.length\)\s*\n?\s*throw cancelledBranches\[0\];/);
  assert.match(sync, /markProjectOnboardingComplete\(projectContext\)/);
  assert.ok([...preflight.matchAll(/assertActionAuthorityCurrent\(authority/g)].length >= 5);
  assert.match(preflight, /waitForOperationTerminalResult\("validate-plan"[\s\S]{0,160}authority\)/);
  assert.ok([...scheduler.matchAll(/assertActionAuthorityCurrent\(options\)/g)].length >= 2);
  assert.match(workerAction, /const client = branch \? branch\.client : options\.authorityClient \|\| this\.client/);
  assert.match(wait, /refreshOperationStatus\(opId, action, workerId, attempt, authority\.authorityClient \|\| this\.client, true\)/);
  assert.match(source, /postWorkerTunnelAction\(workerId, action, scoped, \{ \.\.\.options, title: command, confirm: false, danger: false \}\)/);
});

test("stale UI layout saves cannot refresh a replacement workspace", () => {
  const save = methodBody("async saveUiLayoutFromUi", "async resetUiLayoutFromUi");
  const reset = methodBody("async resetUiLayoutFromUi", "async runActionCommand");
  for (const flow of [save, reset]) {
    assert.match(flow, /const projectContext = this\.captureProjectContext\(\)/);
    assert.match(flow, /await Promise\.all\([\s\S]*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return;\s*this\.postState\(\)/);
  }
});

test("audit log documents and state stay bound to the initiating project", () => {
  const open = methodBody("async openAuditTail", "hasResultsSummaryEndpointCapability");
  assert.match(open, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(open, /const client = this\.client/);
  assert.match(open, /const isCurrent = \(\) => this\.projectContextIsCurrent\(projectContext\) && client === this\.client/);
  assert.ok([...open.matchAll(/if \(!isCurrent\(\)\)\s*return/g)].length >= 4);
  assert.ok(open.indexOf("await vscode.window.showTextDocument") < open.indexOf("this.auditTail = auditSummary"));
  assert.match(open, /if \(isCurrent\(\)\)\s*this\.postState\(\)/);
});

test("opening a plan cannot select it in a replacement workspace", () => {
  const open = methodBody("async openWorkspacePlanFromUi", "async savePlanFromUi");
  assert.match(open, /const generation = this\.projectContextGeneration/);
  assert.match(open, /const root = workspaceRoot\(\)/);
  assert.ok([...open.matchAll(/generation !== this\.projectContextGeneration \|\| root !== workspaceRoot\(\)/g)].length >= 2);
  assert.ok(open.indexOf("await this.openWorkspaceFileForProjectContext(file, { generation, root })") < open.indexOf("this.selectPlanFromUi"));
});

test("opening configuration and result links preserves the selected PLAN", async () => {
  const body = methodBody("async openWorkspacePlanFromUi", "async savePlanFromUi");
  const root = path.resolve("acceptance-project");
  const opened = [];
  const open = new Function("workspaceRoot", "stringField", "path", "planDirSafe",
    `return ({${body}}).openWorkspacePlanFromUi;`)(
    () => root, (message, key) => message[key] || "", path, () => "experiments/plans");
  const selected = "experiments/plans/acceptance.yaml";
  const host = {projectContextGeneration: 1, selectedPlan: selected,
    async openWorkspaceFileForProjectContext(file) { opened.push(file); return true; },
    selectPlanFromUi(message) { this.selectedPlan = message.planFile; }};
  for (const file of ["config.yaml", "outputs/metrics.csv", "configs/base.yml", "experiments/plans/../../config.yaml"]) {
    await open.call(host, {file});
    assert.equal(opened.at(-1), file);
    assert.equal(host.selectedPlan, selected, file);
  }
  for (const file of ["experiments/plans/nested/next.yaml", "experiments/plans/next.yml"]) {
    await open.call(host, {file});
    assert.equal(host.selectedPlan, file);
  }
});

test("opening a plan stops before displaying a file after a workspace switch", async () => {
  const body = methodBody("async openWorkspacePlanFromUi", "async savePlanFromUi");
  const helper = methodBody("async openWorkspaceFileForProjectContext", "async openWorkspaceFolderForContinuation");
  let root = path.resolve("project-a"), releaseStat, opened = 0, selected = 0;
  const stat = new Promise(resolve => { releaseStat = resolve; });
  const vscode = { workspace: { openTextDocument: async () => { opened++; } },
    window: { showTextDocument: async () => { opened++; } }, Uri: { file: value => value }, ViewColumn: { Active: 1 } };
  const host = new Function("workspaceRoot", "stringField", "path", "planDirSafe", "safeWorkspaceChildPath", "workspaceEditorUriForFile", "fs", "vscode",
    `return ({${body},${helper}});`)(() => root, (message, key) => message[key] || "", path, () => "experiments/plans",
    (base, file) => path.join(base, file), file => path.join(root, file), { stat: () => stat }, vscode);
  host.projectContextGeneration = 1;
  host.projectContextIsCurrent = context => context.generation === host.projectContextGeneration && context.root === root;
  host.selectPlanFromUi = async () => { selected++; };
  const pending = host.openWorkspacePlanFromUi({ file: "experiments/plans/a.yaml" });
  root = path.resolve("project-b"); host.projectContextGeneration++;
  releaseStat({ isFile: () => true, isDirectory: () => false });
  await pending;
  assert.equal(opened, 0);
  assert.equal(selected, 0);
});

test("output adapter generation cannot continue in a replacement workspace", () => {
  const generate = methodBody("async generateOutputAdapterFromUi", "async saveProjectAdapterRulesFromUi");
  assert.match(generate, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(generate, /const root = projectContext\.root/);
  assert.ok([...generate.matchAll(/projectContextIsCurrent\(projectContext\)/g)].length >= 7);
  assert.match(generate, /const templateFiles = await this\.loadProjectAdapterTemplateFiles\(projectName\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(generate, /const plannedWrites = await previewAndConfirmWorkspaceWrites[\s\S]{0,180}if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(generate, /for \(const write of changedWrites\) \{\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return;[\s\S]{0,180}await writeWorkspaceTextWithBackup[\s\S]{0,180}if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(generate, /await this\.refreshLocalPlanMetadata\(\{ post: false, force: true \}\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(generate, /const readmeUri = workspaceEditorUriForFile\("experiments\/simple_adapter\/README\.md"\);\s*const readmeDocument = await vscode\.workspace\.openTextDocument\(readmeUri\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return;\s*await vscode\.window\.showTextDocument\(readmeDocument/);
});

test("output adapter stops its current file write when the project changes during preparation", async () => {
  const vm = require("node:vm"), ts = require("typescript");
  const method = methodBody("async generateOutputAdapterFromUi", "async saveProjectAdapterRulesFromUi");
  const start = source.indexOf("async function writeWorkspaceTextWithBackup(");
  const end = source.indexOf("// Backups are plugin-owned", start);
  assert.ok(start > 0 && end > start);
  const root = path.resolve("adapter-fixture"), calls = [];
  let current = true;
  const context = {
    path, workspaceRoot: () => root, safePlanToken: value => value,
    UiCommandCancelled: class UiCommandCancelled extends Error {},
    fs: { mkdir: async () => { calls.push("mkdir"); current = false; },
      readFile: async () => { calls.push("read"); return "old"; },
      writeFile: async () => { calls.push("backup"); } },
    nextWorkspaceBackupSlot: async () => { calls.push("slot"); return "backup"; },
    atomicWriteText: async () => { calls.push("publish"); },
    previewAndConfirmWorkspaceWrites: async (_root, writes) => [writes[0]].map(write => ({ ...write, status: "updated" })),
  };
  vm.createContext(context);
  const code = source.slice(start, end) + "\nclass Host {" + method + "}\nthis.Host = Host;";
  vm.runInContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  const host = new context.Host();
  host.captureProjectContext = () => ({ root });
  host.projectContextIsCurrent = () => current;
  host.loadProjectAdapterTemplateFiles = async () => ["result_writer.py", "__init__.py", "collect_results.py", "console_parser.py", "factory_hooks.py", "run_wrapper.py", "README.md", "claims.md", "output_contract_guide.md"].map(relativePath => ({ relativePath, text: "fixture" }));
  await assert.rejects(host.generateOutputAdapterFromUi(), /工作区已切换/);
  assert.deepEqual(calls, ["mkdir"]);
});

test("workspace file publication rechecks the project immediately before rename", async () => {
  const vm = require("node:vm");
  const start = source.indexOf("async function writeWorkspaceTextWithBackup(");
  const end = source.indexOf("// Backups are plugin-owned", start);
  assert.ok(start > 0 && end > start);
  const root = path.resolve("adapter-fixture"), calls = [];
  let current = true;
  const context = {
    path, workspaceRoot: () => root,
    fs: { mkdir: async () => {}, readFile: async () => { const error = new Error("missing"); error.code = "ENOENT"; throw error; } },
    atomicWriteText: async (_file, _text, options) => {
      calls.push("staged");
      current = false;
      await options.beforeRename();
      calls.push("published");
    },
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end) + ";this.save = writeWorkspaceTextWithBackup;", context);
  await assert.rejects(context.save(path.join(root, "output.py"), "fixture", () => {
    if (!current) throw new Error("workspace changed");
  }), /workspace changed/);
  assert.deepEqual(calls, ["staged"]);
});

test("project adapter rule saves cannot continue in a replacement workspace", () => {
  const save = methodBody("async saveProjectAdapterRulesFromUi", "async loadProjectAdapterTemplateFiles");
  assert.match(save, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(save, /const root = projectContext\.root/);
  assert.ok([...save.matchAll(/projectContextIsCurrent\(projectContext\)/g)].length >= 2);
  assert.match(save, /await config\.update\("projectAdapterRules", patch, vscode\.ConfigurationTarget\.WorkspaceFolder\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(save, /await this\.syncProjectAdapterRulesToAgents\(patch, \(\) => this\.projectContextIsCurrent\(projectContext\)\)/);
  assert.match(save, /await this\.syncProjectAdapterRulesToAgents\(patch,[\s\S]*?if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return;\s*await this\.refreshLocalPlanMetadata/);
  assert.match(save, /await this\.refreshLocalPlanMetadata\(\{ post: false, force: true \}\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
});

test("result mapping and run submission bind adapter synchronization to the originating project", () => {
  const save = methodBody("async saveResultColumnMappingFromUi", "async syncProjectAdapterRulesToAgents");
  assert.match(save, /syncProjectAdapterRulesToAgents\(rules, \(\) => this\.projectContextIsCurrent\(context\)\)/);
  assert.match(save, /syncProjectAdapterRulesToAgents\(rules,[\s\S]*?if \(!this\.projectContextIsCurrent\(context\)\)\s*return;\s*await this\.refreshLocalPlanMetadata/);
  assert.match(source, /const syncContext = this\.captureProjectContext\(\);[\s\S]{0,300}syncProjectAdapterRulesToAgents\(rules, \(\) => this\.projectContextIsCurrent\(syncContext\)\)/);
});

test("project onboarding cannot continue after its workspace is replaced", () => {
  const bootstrap = methodBody("async bootstrapProjectFromUi", "async handleProjectBootstrapAction");
  const action = methodBody("async handleProjectBootstrapAction", "async generateOutputAdapterFromUi");
  assert.match(bootstrap, /const projectContext = this\.captureProjectContext\(\);\s*const root = projectContext\.root/);
  assert.ok([...bootstrap.matchAll(/projectContextIsCurrent\(projectContext\)/g)].length >= 7);
  assert.match(bootstrap, /await this\.refreshLocalPlanMetadata\(\{ post: false, force: true \}\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(bootstrap, /const selected = await this\.pickProjectBootstrapPlan\(plans\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(bootstrap, /await this\.persistProjectPlanSelectionState\(\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.match(bootstrap, /await this\.markProjectOnboardingComplete\(projectContext\);\s*if \(!this\.projectContextIsCurrent\(projectContext\)\)\s*return/);
  assert.doesNotMatch(bootstrap, /await this\.testTunnel\(false\)/);
  assert.match(action, /const projectContext = context\?\.projectContext \|\| this\.captureProjectContext\(\)/);
  assert.match(action, /openWorkspaceFileForProjectContext\(context\.planFile, projectContext\)/);
  assert.match(action, /openWorkspaceFileForProjectContext\(context\.adapterConfig, projectContext\)/);
  assert.ok([...action.matchAll(/if \(!isCurrent\(\)\)/g)].length >= 3);
});

test("stale network probes and realtime callbacks cannot overwrite the new project", () => {
  const tunnel = methodBody("async testTunnel", "async runXshellRealIntegrationCheck");
  const integration = methodBody("async runXshellRealIntegrationCheck", "async restartRealtimeStream");
  const snapshot = methodBody("async manualSnapshot", "async manualGpuSnapshot");
  const connect = methodBody("async ensureRealtimeConnected", "async migrateLegacyConfigOnce");
  const client = methodBody("private createClient", "private shouldPushLocalAvailabilityFromRealtime");
  assert.match(tunnel, /const generation = this\.projectContextGeneration/);
  assert.ok([...tunnel.matchAll(/generation !== this\.projectContextGeneration/g)].length >= 4);
  assert.match(tunnel, /const nextWorkerProbes = selected \? \{ \.\.\.this\.lastWorkerProbes \} : \{\}/);
  assert.ok(tunnel.indexOf("const nextWorkerProbes") < tunnel.indexOf("this.lastProbe = probe"));
  assert.match(integration, /return this\.testTunnel\(true\)/);
  assert.match(snapshot, /generation !== this\.projectContextGeneration/);
  assert.match(connect, /client !== this\.client/);
  assert.match(client, /generation !== this\.projectContextGeneration \|\| client !== this\.client/);
  assert.match(legacyNotes, /旧项目尚未完成的项目状态文件回读、检测或实时回调都会被丢弃/);
  assert.match(legacyNotes, /旧项目尚未完成的项目状态文件回读、检测、快照或实时回调不会写入新项目/);
});

test("stale Xshell library scans cannot overwrite a new project or request key", () => {
  const refresh = methodBody("async refreshXshellSessionLibrary", "private xshellLibraryRequestKey");
  const key = methodBody("private xshellLibraryRequestKey", "configuredXshellSessionPaths");
  const reset = methodBody("resetProjectContextInMemory", "async migrateLegacyProjectUiStateFromVsCode");
  assert.match(source, /xshellLibraryRefreshPromiseKey = ""/);
  assert.match(refresh, /const requestKey = this\.xshellLibraryRequestKey\(dirs, configuredPaths\)/);
  assert.match(refresh, /const generation = this\.projectContextGeneration/);
  assert.match(refresh, /this\.xshellLibraryRefreshPromiseKey === requestKey/);
  assert.match(refresh, /generation !== this\.projectContextGeneration \|\| requestKey !== this\.xshellLibraryRequestKey\(\)/);
  assert.match(refresh, /if \(this\.xshellLibraryRefreshPromise === refresh\)/);
  assert.match(refresh, /this\.xshellLibraryRefreshPromiseKey = requestKey/);
  assert.match(key, /dirs: dirs\.map/);
  assert.match(key, /sessions: configuredPaths\.map/);
  assert.match(reset, /this\.xshellLibraryRefreshPromise = undefined/);
  assert.match(reset, /this\.xshellLibraryRefreshPromiseKey = ""/);
});
