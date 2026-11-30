const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { readSource } = require("../_helpers/sourceReader");

const root = path.join(__dirname, "..", "..");
const extension = readSource("src/extension.ts");
const panel = readSource("src/ui/PanelHtml.ts");
const agent = readSource("src/clusterAgentRuntime.ts");

test("manual Worker reassignment is exposed only as a worker-pool task action", () => {
  assert.match(panel, /reassignWorkerTask/);
  assert.match(panel, /manualReassignSurfaceVisible\(row\)/);
  assert.match(panel, /topology\.mode === "worker_pool"/);
  assert.match(panel, /data-task-status/);
  assert.match(panel, /仅允许转移排队或未开始任务/);
});

test("manual Worker reassignment recalls the exact queued command before normal dispatch", () => {
  const start = extension.indexOf("async reassignWorkerTaskFromUi");
  const end = extension.indexOf("async saveHubConfigFromUi", start);
  assert.ok(start >= 0 && end > start);
  const flow = extension.slice(start, end);
  assert.match(flow, /this\.assertTopologyReady\("手动转移任务"\)/);
  assert.match(flow, /this\.enabledWorkerConfigs\(\)/);
  assert.doesNotMatch(flow, /postHubAction|lastProbe/);
  assert.match(flow, /new Set\(\["queued", "pending"\]\)/);
  assert.match(flow, /probe\.status === "ok"/);
  assert.match(flow, /missingWorkerActionCapabilities\(worker\.id, "start-worker-task"\)/);
  assert.match(flow, /showQuickPick/);
  assert.match(flow, /showWarningMessage\(detail, \{ modal: true \}, "确认手动转移"\)/);
  assert.match(flow, /recallPlanToLocalQueueFromUi/);
  assert.match(flow, /new ManualDispatchHost\(this, root\)\.dispatch/);
  assert.match(flow, /expectedCommands: \{ \[job\.index\]: "" \}/);
});

test("manual Worker reassignment crosses the webview and host command gates", () => {
  assert.match(extension, /case "reassignWorkerTask":\s*return await this\.reassignWorkerTaskFromUi\(message\)/);
  assert.match(extension, /SAFE_WEBVIEW_COMMANDS = new Set\(\[[\s\S]*"reassignWorkerTask"/);
  assert.match(extension, /hostOperationUiCommands = new Set\(\[[\s\S]*"reassignWorkerTask"/);
  assert.match(extension, /reassignWorkerTask: "手动转移 Worker 任务"/);
  const start = extension.indexOf('if (command === "reassignWorkerTask" && value && typeof value === "object")');
  const end = extension.indexOf('if (command === "retryDistributedJob"', start);
  assert.ok(start >= 0 && end > start);
  const wrap = new Function("command", "value", extension.slice(start, end) + "return null;");
  const queued = { status: "queued", message: "已入队，等待目标显卡；尚未确认远端派发。" };
  assert.deepEqual(wrap("reassignWorkerTask", queued), { status: "submitted", message: queued.message });
  assert.equal(queued.status, "queued");
  for (const status of ["unknown", "partial"]) assert.equal(wrap("reassignWorkerTask", { status }).status, "failed");
});

test("Worker runtime rejects historical task launches and routes declared tasks through Scheduler", () => {
  assert.match(agent, /historical task starts are not supported/);
  assert.match(agent, /task_queue_rpc\(root, worker_id, "accept", command, ensure=True\)/);
});

test("confirmation is followed by a fresh exact source queue check before submission", async () => {
  const ts = require("typescript"), vm = require("node:vm");
  const tree = ts.createSourceFile("legacy.ts", extension, ts.ScriptTarget.Latest, true);
  let method;
  const visit = node => { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "reassignWorkerTaskFromUi") method = node.getText(tree); ts.forEachChild(node, visit); };
  visit(tree); assert.ok(method);
  let sent = 0, dispatched = false;
  const sandbox = { vscode: { window: { showQuickPick: async () => ({ workerId: "target" }), showWarningMessage: async () => "确认手动转移" } },
    stringField: (row, key) => row[key] || "", usableSelectionKey: value => value,
    samePlanSelection: (a, b) => a === b, DistributedPlanQueue: { hasFreshDurableSnapshot: snapshot => snapshot.fresh === true }, UiCommandCancelled: Error,
    mcpInvocation: { getStore: () => undefined },
    SshTransportIdentity_1: { resolveOpenSshBinding: async row => ({ user: "user", hostname: row.host, port: 22 }), assertOpenSshBinding: async () => {} },
    ManualDispatchHost: class { async dispatch(request) { sent++; assert.equal(request.workerId, "target"); assert.equal(request.expectedCommands[0], "");
      assert.equal(request.expectedNextCommands[0], "new"); assert.equal(request.expectedDeclaration, JSON.stringify(["run", undefined, undefined, undefined]));
      assert.equal(request.suppressAutomaticTick, true); dispatched = true; return {status:"submitted"}; } } };
  vm.runInNewContext(ts.transpileModule(`class Host { ${method} }; this.Host = Host;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  const host = new sandbox.Host(); let task, recalled = false;
  const projectContext = { root: "project" }, client = {};
  Object.assign(host, { assertTopologyReady() {}, resolveWorkerEndpointId: id => id, enabledWorkerConfigs: () => [{ id: "source" }, { id: "target" }],
    workerActionTargets: () => [{ id: "source", host: "source", project_dir: "/project" }, { id: "target", host: "target", project_dir: "/project" }],
    workerCodeSyncTargets: () => [{ id: "source", host: "source" }, { id: "target", host: "target" }],
    client, captureProjectContext: () => projectContext, projectContextIsCurrent: value => value === projectContext,
    lastWorkerProbes: { target: { status: "ok", capabilities: { endpoints: { taskLifecycle: 2, transferAdmission: 1, manualDispatch: 1 } } } },
    missingWorkerActionCapabilities: () => [], assertTaskTransferAdmissionCapabilities: async () => {},
    readWorkerTaskSnapshot: async id => ({ workerId: id, fresh: true, tasks: task ? [task] : [] }),
    loadDistributedQueue: async () => ({ plans: [{ id: "plan", planFile: "plan.yaml", jobs: [dispatched ? { index: 0, status: "pending", localQueueOnly: true, automaticWorkerId: "target", command: "run", nextCommandId: "new", blockReason: "等待所选服务器的可用显卡与显存预算。" } : recalled
      ? { index: 0, status: "pending", localQueueOnly: true, command: "run", nextCommandId: "new" }
      : { index: 0, lifecycleProtocol: 2, workerId: "source", commandId: "run:0", command: "run" }] }] }),
    recallPlanToLocalQueueFromUi: async (request, confirmed) => { assert.equal(request.jobIndex, 0); assert.equal(confirmed, true); recalled = true; },
    postState() {} });
  const message = { taskStatus: "queued", workerId: "source", runKey: "run:0", planFile: "plan.yaml", experimentIndex: 0 };
  for (const status of ["running", "completed", "unknown"]) {
    task = { runKey: "run:0", experimentIndex: 0, status }; await assert.rejects(host.reassignWorkerTaskFromUi(message), /未确认仍在排队/);
  }
  task = { runKey: "other", experimentIndex: 0, status: "queued" };
  await assert.rejects(host.reassignWorkerTaskFromUi(message), /未确认仍在排队/);
  task = { runKey: "run:0", experimentIndex: 0, status: "queued" };
  host.lastWorkerProbes.target.capabilities.endpoints.transferAdmission = 0;
  await assert.rejects(host.reassignWorkerTaskFromUi(message), /原任务未召回/);
  assert.equal(recalled, false);
  host.lastWorkerProbes.target.capabilities.endpoints.transferAdmission = 1;
  assert.equal((await host.reassignWorkerTaskFromUi(message)).status, "queued"); assert.equal(recalled, true); assert.equal(sent, 1);
});

test("an explicitly stopped declared command can enter the normal confirmed retry flow", async () => {
  const ts = require("typescript"), vm = require("node:vm");
  const tree = ts.createSourceFile("legacy.ts", extension, ts.ScriptTarget.Latest, true);
  let method;
  const visit = node => { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "retryDistributedJobFromUi") method = node.getText(tree); ts.forEachChild(node, visit); };
  visit(tree); assert.ok(method);
  const js = ts.transpileModule(`class Host { ${method} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(js + "; Host", { workspaceRoot: () => "project" });
  const host = new Host();
  host.retryExactTaskFromUi = async request => { if (request.commandId !== "command") throw Error("commandId 已变化"); return { status: "queued" }; };
  assert.equal((await host.retryDistributedJobFromUi({ planId: "plan", jobIndex: 1, commandId: "command" })).status, "queued");
  await assert.rejects(host.retryDistributedJobFromUi({ planId: "plan", jobIndex: 1, commandId: "other" }), /commandId 已变化/);
});
