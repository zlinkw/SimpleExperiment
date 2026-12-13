const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const ts = require("typescript");
const { renderPanelHtml } = require("../../dist/ui/PanelHtml.js");
const html = renderPanelHtml();
const script = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]).find(text => text.includes("function renderTmuxOverview("));
const ast = ts.createSourceFile("panel.js", script, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
function fn(name) {
  const declaration = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(declaration, `missing ${name}`);
  return declaration.getText(ast);
}

test("command receipt changes refresh the log button even when placement and status stay unchanged", () => {
  const rendered = [];
  const sandbox = {
    executionRenderKeysCacheState: null, executionRenderKeysCacheValue: null, executionRenderKeysCacheLocalSignature: "",
    selectedExecutionPlanFile: "", collapsedExecutionPlanKeys: new Set(), operationStatusFilter: "all",
    selectedOperationHistoryIds: new Set(), expandedTaskLogs: {}, lastExecutionPlanListKey: "",
    stableSectionSignature: JSON.stringify, asArray: value => Array.isArray(value) ? value : [],
    operationRowsForState: () => [], taskSectionViewModelForState: () => ({ allRows: [], taskView: { selectedRows: [] } }),
    compactTaskRowsForRenderStructureSignature: value => value, compactCapabilitiesForSignature: value => value,
    compactOperationRowsForSignature: value => value, normalizeFileTransferRows: value => value,
    distributedPlanRecoveryView: () => ({ unresolved: false }),
    renderExecutionPlanList: value => rendered.push(value),
    patchExecutionProgressDom: () => true,
  };
  vm.createContext(sandbox);
  vm.runInContext(["canAbortSchedulerOperation", "canStopQueuedJob", "executionRenderKeysForState", "executionPlanListKey", "renderExecutionPlanListIfChanged"].map(fn).join("\n"), sandbox);
  const state = commandId => ({ distributedPlans: [{ id: "run", planFile: "plans/a.yaml", jobs: [{
    index: 0, status: "running", workerId: "worker-a", gpuId: "0", outputDir: "work_dirs/attempt", commandId,
  }] }] });
  sandbox.renderExecutionPlanListIfChanged(state(""));
  sandbox.renderExecutionPlanListIfChanged(state(""));
  assert.equal(rendered.length, 1);
  sandbox.renderExecutionPlanListIfChanged(state("receipt-a"));
  assert.equal(rendered.length, 2);
  sandbox.renderExecutionPlanListIfChanged(state("receipt-b"));
  assert.equal(rendered.length, 3);
});
function fixture(options = {}) {
  const requests = [], navigations = [], notices = [], persisted = [], timers = new Map();
  let nextTimer = 0;
  const elements = Object.fromEntries(["tmuxOverview", "tmuxWorkersOverview", "tmuxListMeta", "tmuxCaptureMeta", "tmuxCapturePre", "tmuxWorkerSelect", "tmuxFollowButton"].map(id => [id, { innerHTML: "", textContent: "", value: "", dataset: {}, setAttribute(key,value) { this[key]=value; } }]));
  const sandbox = {
    tmuxJobLogSelection: null, tmuxJobLogJumpTimeout: 0, nativeTitleMutationVersion: 0,
    tmuxSelectedWorkerId: "worker-b", tmuxWindowFilter: "all", tmuxSelectedTaskTarget: "", tmuxSelectedPaneTarget: "", tmuxSelectedWindowId: null, tmuxSelectedPaneId: null,
    tmuxLastCaptureTarget: "", tmuxListRequestId: 0, tmuxListBusy: false, tmuxListTimeout: 0,
    tmuxInitialRetryCount: 0, tmuxInitialRetryTimer: 0,
    tmuxListPendingWorkers: new Set(), tmuxCaptureBusy: new Set(), tmuxCaptureOrigin: "user",
    tmuxConfiguredWorkers: [{ id: "worker-a" }, { id: "worker-b" }], tmuxListsByWorker: {},
    tmuxListCache: { workerId: "worker-b", sessions: [], gpuIds: [] }, tmuxClearTaskTabsBusy: false,
    // Clipboard controls have their own component checks; this fixture owns job-log navigation.
    renderTmuxAttachControl() {},
    document: { hidden: false },
    vscode: { postMessage: row => requests.push(row) },
    panelDocumentGeneration: "4", console,
    el: id => elements[id] || null,
    esc: value => String(value ?? "").replaceAll("<", "&lt;"),
    escAttr: value => String(value ?? "").replaceAll('"', "&quot;"),
    navigateToResourceTarget: (...args) => navigations.push(args),
    showToast: text => notices.push(text), persistWebviewState: patch => persisted.push(patch),
    setTimeout: callback => { timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  };
  const toastNodes = [];
  if (options.realToast) {
    delete sandbox.showToast;
    sandbox.document.createElement = () => ({ dataset: {}, style: {}, setAttribute() {} });
    sandbox.document.body = { appendChild: node => { elements[node.id] = node; toastNodes.push(node); } };
  }
  // Normal mode fixture: no authoritative trafficMode yet and no persisted low traffic hint, so
  // automatic display rounds stay allowed exactly as before.
  sandbox.lastState = {};
  sandbox.tmuxDisplayAutoHint = true;
  sandbox.displayRefreshAt = new Map();
  vm.createContext(sandbox);
  if (options.realToast) vm.runInContext(fn("showToast"), sandbox);
  vm.runInContext(["tmuxCurrentGpuIdFromSession", "normalizeTmuxWindowFilter", "classifyTmuxWindow", "tmuxGpuIdFromSession", "tmuxTaskStatusLabel", "tmuxTaskWindowLabel", "tmuxWindowCloseButton", "getTmuxWindowCandidates",
    "renderTmuxFilterBar", "renderTmuxOverview", "renderTmuxWorkersOverview", "refreshTmuxList", "scheduleTmuxInitialRetry", "finishTmuxListRequest",
    "resolveJobTmuxWindow", "cancelJobTmuxLogJump", "failJobTmuxLogJump", "jumpToJobTmuxLog", "handleJobTmuxLogList", "tmuxResolveCaptureTarget", "refreshTmuxCapture",
    // r2 display gate helpers live in the same script scope in production, so the fixture loads them too.
    "lowTrafficModeFromState", "displayAutoAllowed", "displaySampleNotice", "recordDisplaySample", "renderDisplayAutoNotices", "decodeCapturedText", "setNativeTitle", "setTmuxLogFollow"].map(fn).join("\n"), sandbox);
  const clickStart = script.indexOf('const jobTmuxLogButton = event.target.closest("button[data-job-tmux-log]")');
  const clickEnd = script.indexOf('const tmuxClearTaskTabs =', clickStart);
  assert.ok(clickStart >= 0 && clickEnd > clickStart);
  vm.runInContext("this.click = function(event) {" + script.slice(clickStart, clickEnd) + "};", sandbox);
  const listStart = script.indexOf('if (item.type === "tmuxList")');
  const listEnd = script.indexOf('if (item.type === "tmuxCapture")', listStart);
  vm.runInContext("this.deliver = function(input) { for (const item of [input]) {" + script.slice(listStart, listEnd) + "} };", sandbox);
  const captureStart = script.indexOf('if (item.type === "tmuxCapture")');
  const captureEnd = script.indexOf('if (item.type === "tensorboardSwitchStatus")', captureStart);
  vm.runInContext("this.deliverCapture = function(input) { for (const item of [input]) {" + script.slice(captureStart, captureEnd) + "} };", sandbox);
  const followStart=script.indexOf('const tmuxFollow = event.target.closest("button[data-tmux-follow]")');
  const followEnd=script.indexOf('const tmuxRefresh =',followStart);
  vm.runInContext("this.followClick = function(event) {"+script.slice(followStart,followEnd)+"};",sandbox);
  const selectionStart=script.indexOf('const tmuxPaneButton = event.target.closest("button[data-tmux-pane]")');
  const selectionEnd=script.indexOf('const tmuxFilterTarget =',selectionStart);
  vm.runInContext("this.selectionClick = function(event) {"+script.slice(selectionStart,selectionEnd)+"};",sandbox);
  const click = (commandId = "command-new", outputDir = "work_dirs/plan/attempts/new", workerId = "worker-a") => {
    const values = { "data-worker-id": workerId, "data-command-id": commandId, "data-output-dir": outputDir };
    const button = { disabled: false, getAttribute: key => values[key] || "" };
    sandbox.click({ target: { closest: selector => selector === "button[data-job-tmux-log]" ? button : null }, preventDefault() {} });
  };
  const deliver = (workerId, sessions, requestId = sandbox.tmuxListRequestId, extra = {}) => sandbox.deliver({ type: "tmuxList", workerId, sessions,
    gpuIds: ["0"], workers: sandbox.tmuxConfiguredWorkers, requestId, ...extra });
  return { sandbox, requests, navigations, notices, persisted, elements, timers, click, deliver, toastNodes };
}

test("missing real tmux windows send native notification messages without a disappearing webpage toast", () => {
  const f = fixture({ realToast: true });
  f.click("closed-command", "work_dirs/a/attempts/closed");
  assert.doesNotThrow(() => f.deliver("worker-a", windows()));
  const notices = f.requests.filter(row => row.command === "webviewNotice");
  assert.equal(notices.length, 1);
  assert.match(notices[0].message, /窗口|标签/);
  assert.equal(notices[0].tone, "warning");
  assert.equal(notices[0].documentGeneration, "4");
  assert.equal(f.toastNodes.length, 0, "native notifications do not create a second webpage toast");
  assert.doesNotThrow(() => f.click("", "", ""));
  assert.equal(f.requests.filter(row => row.command === "webviewNotice").length, 2);
  assert.equal(f.toastNodes.length, 0);
  assert.equal(f.timers.size, 0, "no five-second auto-hide timer survives either failure");
});

test("capture errors retain only the same Worker's exact window and its original successful sample", () => {
  const f=fixture(), pre=f.elements.tmuxCapturePre, meta=f.elements.tmuxCaptureMeta;
  f.sandbox.tmuxSelectedWorkerId='worker-a';f.sandbox.tmuxResolveCaptureTarget=()=>'@1';
  pre.scrollTop=12;pre.scrollHeight=500;pre.clientHeight=100;
  const capture={type:'tmuxCapture',workerId:'worker-a',window:'@1',ok:true,text:'line 1\nError: original context',fetchedAt:'2026-11-01T00:00:00.000Z'};
  f.sandbox.deliverCapture(capture);const first=pre.textContent;
  f.sandbox.deliverCapture({...capture,ok:false,text:'',error:'read disconnected',fetchedAt:'2026-11-02T00:00:00.000Z'});
  assert.equal(pre.textContent,first);assert.match(meta.textContent,/读取失败/);assert.match(meta.textContent,/2026-11-01T00:00:00.000Z/);
  assert.doesNotMatch(meta.textContent,/2026-11-02T00:00:00.000Z/);
  f.sandbox.deliverCapture({...capture,workerId:'worker-b',text:'foreign worker'});assert.equal(pre.textContent,first);
  f.sandbox.deliverCapture({...capture,window:'@2',text:'foreign window'});assert.equal(pre.textContent,first);
  f.sandbox.tmuxSelectedWorkerId='worker-b';
  f.sandbox.deliverCapture({...capture,workerId:'worker-b',ok:false,error:'new worker unreadable'});
  assert.equal(pre.textContent,'','a window id from another Worker never borrows old text');assert.doesNotMatch(meta.textContent,/2026-11-01T00:00:00.000Z/);
  f.sandbox.deliverCapture({...capture,workerId:'worker-b',text:''});assert.match(meta.textContent,/日志为空/);
});

test("pause, resume and jump-to-latest change log scrolling without making server reads", () => {
  const f=fixture(),pre=f.elements.tmuxCapturePre,button=f.elements.tmuxFollowButton;
  f.sandbox.tmuxSelectedWorkerId='worker-a';f.sandbox.tmuxResolveCaptureTarget=()=>'@1';
  pre.scrollHeight=500;pre.clientHeight=100;
  const capture={type:'tmuxCapture',workerId:'worker-a',window:'@1',ok:true,text:'first line',fetchedAt:'2026-11-01T00:00:00.000Z'};
  f.sandbox.deliverCapture(capture);assert.equal(pre.scrollTop,400);
  const click=action=>f.sandbox.followClick({target:{closest:()=>({dataset:{tmuxFollow:action}})},preventDefault(){},stopPropagation(){}});
  const reads=f.requests.length;
  click('toggle');assert.equal(pre.dataset.follow,'false');assert.equal(button['aria-pressed'],'false');assert.equal(button.textContent,'继续跟随');
  pre.scrollTop=80;pre.scrollHeight=650;
  f.sandbox.deliverCapture({...capture,text:'first line\nnew line'});assert.equal(pre.scrollTop,80);
  click('latest');assert.equal(pre.scrollTop,550);assert.equal(pre.dataset.follow,'false');
  click('toggle');assert.equal(pre.dataset.follow,'true');assert.equal(button['aria-pressed'],'true');
  f.sandbox.deliverCapture({...capture,text:'third line',fetchedAt:undefined});
  assert.match(f.elements.tmuxCaptureMeta.textContent,/源时间未提供/);
  assert.equal(f.requests.length,reads,'browsing controls never trigger log queries or analysis');
});

test("manual recall keeps the exact command identity and cannot forward a historical attempt override", () => {
  const sandbox = { RESTORABLE_PLAN_FILE_PAYLOAD_COMMANDS: new Set(), ARTIFACT_SCOPE_COMMANDS: new Set(), el: () => null };
  vm.createContext(sandbox);
  vm.runInContext(["payloadFromButton", "pendingKeyForAction", "pendingKeyFromButtonDataset"].map(fn).join("\n"), sandbox);
  const button = { dataset: { command: "recallFailedJob", planFile: "plans/cpsc.yaml", planId: "workflow", jobIndex: "0", attempt: "1", commandId: "old-command" } };
  const payload = sandbox.payloadFromButton(button);
  assert.equal(Object.hasOwn(payload,"attempt"), false); assert.equal(payload.jobIndex, 0); assert.equal(payload.commandId, "old-command");
  const key = sandbox.pendingKeyForAction(button.dataset.command, payload);
  assert.equal(sandbox.pendingKeyFromButtonDataset(button), key);
  const next = { ...payload, attempt: 2, commandId: "new-command" };
  assert.notEqual(sandbox.pendingKeyForAction(button.dataset.command, next), key);
});
function windows(commandId = "command-new", outputDir = "work_dirs/plan/attempts/new") {
  return [{ name: "custom-gpu-0", windows: [
    { index: "1", windowId: "@1", target: "custom-gpu-0:1", task: { commandId: "command-old", outputDir: "work_dirs/plan/attempts/old", case: "same", seed: 42, status: "completed" } },
    { index: "2", windowId: "@2", target: "custom-gpu-0:2", task: { commandId, outputDir, case: "same", seed: 42, status: "running" } },
  ] }];
}

test("job click refreshes its Worker and selects the exact real task tab once without inline log reads", () => {
  const f = fixture();
  f.click();
  assert.equal(f.navigations.length, 1);
  assert.deepEqual(Array.from(f.navigations[0]).slice(0, 2), ["tmux", "tmux-overview"]);
  assert.equal(f.requests[0].command, "fetchTmuxList");
  assert.equal(f.requests[0].workerId, "worker-a");
  assert.equal(f.requests[0].allWorkers, false, "the jump only probes its own Worker");
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
  f.deliver("worker-b", windows("command-new", "work_dirs/plan/attempts/new"));
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
  f.deliver("worker-a", windows());
  assert.equal(f.sandbox.tmuxWindowFilter, "custom-gpu-0");
  assert.equal(f.sandbox.tmuxSelectedTaskTarget, "custom-gpu-0:2");
  assert.match(f.elements.tmuxOverview.innerHTML, /tmuxTaskTab is-active[^>]*data-tmux-task-target="custom-gpu-0:2"/);
  assert.deepEqual(f.requests.filter(row => row.command === "fetchTmuxCapture").map(row => [row.workerId, row.window]), [["worker-a", "@2"]]);
  assert.equal(f.navigations.length, 1, "async results must not scroll the page again");
  assert.equal(f.timers.has(f.sandbox.tmuxJobLogJumpTimeout), false);
  assert.ok(f.requests.every(row => ["fetchTmuxList", "fetchTmuxCapture"].includes(row.command)));
});

test("closed historical windows and ambiguous identities cannot fall back to another job on the same GPU", () => {
  const f = fixture();
  f.click("missing-command", "work_dirs/plan/attempts/missing");
  f.deliver("worker-a", windows());
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
  assert.match(f.notices.at(-1), /窗口|标签/);
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "");
  const match = f.sandbox.resolveJobTmuxWindow;
  assert.equal(match({ workerId: "worker-a", commandId: "command-new", outputDir: "wrong-attempt" }, { workerId: "worker-a", sessions: windows() }), null);
  assert.equal(match({ workerId: "worker-a", outputDir: "work_dirs/plan/attempts/new" }, { workerId: "worker-b", sessions: windows() }), null);
  const duplicated = windows();
  duplicated[0].windows.push({ ...duplicated[0].windows[1], index: "3", target: "custom-gpu-0:3" });
  assert.equal(match({ workerId: "worker-a", commandId: "command-new" }, { workerId: "worker-a", sessions: duplicated }), null);
});

test("a job log jump reads its exact window once in low traffic without enabling automatic capture", () => {
  const f = fixture();
  f.sandbox.lastState = { trafficMode: { enabled: true, displayAutoRefresh: false } };
  f.sandbox.tmuxDisplayAutoHint = false;
  f.click();
  f.deliver("worker-b", windows());
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
  f.deliver("worker-a", windows());
  const captures = () => f.requests.filter(row => row.command === "fetchTmuxCapture");
  assert.deepEqual(captures().map(row => [row.workerId, row.window, row.origin]), [["worker-a", "@2", "user"]]);
  assert.match(f.elements.tmuxCaptureMeta.textContent, /读取中/);
  f.sandbox.tmuxCaptureBusy.clear();
  f.deliver("worker-a", windows());
  assert.equal(captures().length, 1, "later list updates cannot reuse the manual jump's permission");
});

test("a targeted jump supersedes pre-click polls and old replies cannot resolve a newer jump", () => {
  const f = fixture();
  f.sandbox.refreshTmuxList();
  f.click();
  assert.equal(f.requests.length, 2);
  f.deliver("worker-a", windows(), 1);
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
  assert.equal(f.sandbox.tmuxListRequestId, 2);
  f.click("command-second", "work_dirs/plan/attempts/second");
  f.deliver("worker-a", windows(), 2);
  assert.equal(f.sandbox.tmuxListRequestId, 3);
  f.deliver("worker-a", windows("command-second", "work_dirs/plan/attempts/second"), 2);
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
  f.deliver("worker-a", windows("command-second", "work_dirs/plan/attempts/second"), 3);
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 1);
  assert.equal(f.sandbox.tmuxListBusy, false, "an unrelated Worker cannot hold the targeted request open");
  f.sandbox.refreshTmuxList();
  assert.equal(f.requests.at(-1).allWorkers, true, "normal all-Worker polling remains available");
});

test("one timer is replaced on re-click and explicit tmux selection cancels the pending jump", () => {
  const f = fixture();
  f.click();
  const oldTimer = f.sandbox.tmuxJobLogJumpTimeout;
  f.click();
  assert.equal(f.timers.has(oldTimer), false);
  const currentTimer = f.sandbox.tmuxJobLogJumpTimeout;
  f.sandbox.cancelJobTmuxLogJump();
  assert.equal(f.timers.has(currentTimer), false);
  assert.equal(f.sandbox.tmuxJobLogSelection, null);
  f.deliver("worker-a", windows());
  assert.equal(f.sandbox.tmuxSelectedTaskTarget, "");
  assert.equal(f.navigations.length, 2);
});

test("missing dispatch identity, failed reads, and bounded timeout never capture a guessed window", () => {
  const f = fixture();
  f.click("", "", "");
  assert.equal(f.requests.length, 0);
  f.click();
  f.deliver("worker-a", [], undefined, { ok: false, error: "disconnected" });
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "");
  f.click();
  const expire = f.timers.get(f.sandbox.tmuxJobLogJumpTimeout);
  expire();
  assert.equal(f.sandbox.tmuxJobLogJumpTimeout, 0);
  assert.equal(f.sandbox.tmuxJobLogSelection.status, "unavailable");
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
});

test("a selected job whose tmux window disappears does not switch to another retained task", () => {
  const f = fixture();
  f.click(); f.deliver("worker-a", windows());
  f.sandbox.tmuxListCache.sessions[0].windows.pop();
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "@2");
  assert.equal(f.sandbox.tmuxSelectedTaskTarget, "custom-gpu-0:2");
  f.deliver("worker-a", windows("another-command", "work_dirs/other/attempts/new"));
  assert.equal(f.sandbox.tmuxJobLogSelection.status, "unavailable");
  assert.equal(f.elements.tmuxCapturePre.textContent, "");
});

test("capture keeps the selected native window and pane through reordering and slot reuse", () => {
  const f = fixture(); f.click(); f.deliver("worker-a", windows());
  const reordered = windows(); reordered[0].windows[1].index = "9"; reordered[0].windows[1].target = "custom-gpu-0:9";
  reordered[0].windows[0].index = "2"; reordered[0].windows[0].target = "custom-gpu-0:2";
  f.sandbox.tmuxListCache.sessions = reordered;
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "@2");
  f.sandbox.tmuxJobLogSelection = null;
  const pane = { getAttribute: key => ({'data-tmux-pane':'custom-gpu-0:2.1','data-tmux-pane-id':'%22'})[key] || '' };
  f.sandbox.selectionClick({ target: { closest: selector => selector === 'button[data-tmux-pane]' ? pane : null }, preventDefault() {} });
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "%22");
  assert.equal(f.requests.at(-1).window, "%22");
  f.sandbox.tmuxSelectedWindowId = null; f.sandbox.tmuxSelectedPaneId = null;
  f.sandbox.tmuxSelectedPaneTarget = "custom-gpu-0:2.1";
  f.sandbox.tmuxListCache.sessions = [{ name: "custom-gpu-0", windows: [{ index: "2", windowId: "@2", panes: [{ id: "%22", target: "custom-gpu-0:2.1" }] }] }];
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "%22");
  assert.equal(f.sandbox.tmuxSelectedWindowId, "@2");
  assert.equal(f.persisted.at(-1).tmuxSelectedPaneId, "%22");
  f.sandbox.tmuxListCache.sessions[0].windows[0].panes = [{ id: "%99", target: "custom-gpu-0:2.1" }, { id: "%22", target: "custom-gpu-0:2.8" }];
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "%22", "restored pane stays pinned after its old slot is reused");
  f.sandbox.tmuxCaptureBusy.clear(); f.sandbox.refreshTmuxCapture("user");
  assert.equal(f.requests.at(-1).window, "%22");
  f.sandbox.tmuxSelectedPaneId = "";
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "", "missing pane ID cannot select its window or reused position");
  f.sandbox.tmuxSelectedPaneId = null; f.sandbox.tmuxSelectedWindowId = "@2";
  f.sandbox.tmuxListCache.sessions = [];
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "@2", "closed ID is sent unchanged and the host returns the real error");
});

test("a missing Worker or reply without the request identity cannot select a different server", () => {
  const f = fixture();
  f.click();
  f.sandbox.deliver({ type: "tmuxList", workerId: "worker-a", sessions: windows(), workers: f.sandbox.tmuxConfiguredWorkers });
  assert.equal(f.sandbox.tmuxJobLogSelection.status, "waiting");
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
  f.deliver("worker-b", [], undefined, { workers: [{ id: "worker-b" }] });
  assert.equal(f.sandbox.tmuxJobLogSelection.status, "unavailable");
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
});

test("automatic Worker change discards the previous Worker's window and pane IDs", () => {
  const f = fixture();
  f.sandbox.tmuxSelectedWorkerId = "worker-a"; f.sandbox.tmuxWindowFilter = "custom-gpu-0:2";
  f.sandbox.tmuxSelectedWindowId = "@2"; f.sandbox.tmuxSelectedPaneId = "%22";
  f.deliver("worker-b", windows(), undefined, { workers: [{ id: "worker-b" }] });
  assert.equal(f.sandbox.tmuxSelectedWorkerId, "worker-b");
  assert.equal(f.sandbox.tmuxSelectedWindowId, null); assert.equal(f.sandbox.tmuxSelectedPaneId, null);
  assert.equal(f.sandbox.tmuxResolveCaptureTarget(), "");
  assert.equal(f.requests.filter(row => row.command === "fetchTmuxCapture").length, 0);
});
