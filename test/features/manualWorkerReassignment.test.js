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
  const transfer = extension.slice(start, end);
  assert.match(transfer, /this\.workerAcceptsTransfer\(worker\)/);
  const flow = transfer + "\n" + require("../_helpers/legacyMethod")(extension, "workerAcceptsTransfer(");
  assert.match(flow, /this\.assertTopologyReady\("手动转移任务"\)/);
  assert.match(flow, /this\.enabledWorkerConfigs\(\)/);
  assert.doesNotMatch(flow, /postHubAction|lastProbe/);
  assert.match(flow, /new Set\(\["queued", "pending"\]\)/);
  assert.match(flow, /probe\?\.status === "ok"/);
  assert.match(flow, /missingWorkerActionCapabilities\(id, "start-worker-task"\)/);
  assert.match(flow, /showQuickPick/);
  assert.match(flow, /showWarningMessage\(detail, \{ modal: true \}, "确认手动转移"\)/);
  assert.match(flow, /recallPlanToLocalQueueFromUi/);
  assert.match(flow, /transferHost\.dispatch/);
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
  assert.equal(wrap("reassignWorkerTask", { status: "partial" }).status, "failed");
  const unresolved = wrap("reassignWorkerTask", { status: "unknown" });
  assert.equal(unresolved.status, "unknown");
  assert.doesNotMatch(unresolved.message, /已召回/);
});

test("dispatch controls keep the batch outcome and never report partial delivery as completed", () => {
  const start = extension.indexOf('if (["dispatchJobs", "dispatchBranchJob", "queueRemainingJobs"].includes(command) && value?.status === "partial")');
  const end = extension.indexOf('if (["stopAndClearPlan", "stopAndClearPlans"', start);
  assert.ok(start >= 0 && end > start);
  const convert = new Function("command", "value", extension.slice(start, end) + "return null;");
  for (const command of ["dispatchJobs", "dispatchBranchJob", "queueRemainingJobs"]) {
    for (const status of ["submitted", "unknown", "partial", "failed", "cancelled", "completed"]) {
      const result = convert(command, { status, message: "original" });
      assert.equal(result.status, status === "partial" ? "failed" : status);
      assert.equal(result.message, "original");
    }
  }
});

test("Worker runtime rejects historical task launches and routes declared tasks through Scheduler", () => {
  assert.match(agent, /historical task starts are not supported/);
  assert.match(agent, /task_queue_rpc\(root, worker_id, "accept", command, ensure=True\)/);
});

function transferFixture() {
  const ts = require("typescript"), vm = require("node:vm");
  const legacyMethod = require("../_helpers/legacyMethod");
  const method = ["reassignWorkerTaskFromUi(", "workerAcceptsTransfer("].map(name => legacyMethod(extension, name)).join("\n");
  require("../_helpers/registerTsRequire");
  const { canonicalProjectId, canRecallWorkerJob, canRecheckWorkerQueue } = require("../../src/features/DistributedPlanQueue.ts");
  const projectContext = { root }, projectId = canonicalProjectId(root), client = {};
  const state = { projectId, task: { workerId: "source", projectId, workflowId: "plan", planFile: "plan.yaml",
    runKey: "run:0", commandId: "run:0", experimentIndex: 0, status: "queued" } };
  let sent = 0, dispatched = false;
  const sandbox = { vscode: { window: { showQuickPick: async options => {
    state.onPick?.(options);
    assert.equal(options[0].detail, "目标项目：" + host.workerActionTargets().find(row => row.id === "target").project_dir);
    return { workerId: "target" };
  },
    showWarningMessage: async (...args) => state.confirm ? state.confirm(...args) : "确认手动转移" } },
    stringField: (row, key) => row[key] || "", usableSelectionKey: value => value,
    samePlanSelection: (a, b) => a === b, DistributedPlanQueue: { canonicalProjectId, canRecallWorkerJob, canRecheckWorkerQueue, hasFreshDurableSnapshot: snapshot => snapshot.fresh === true }, UiCommandCancelled: Error,
    GpuQuotaScheduling: require("../../src/features/GpuQuotaScheduling.ts"),
    mcpInvocation: { getStore: () => state.invocation }, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    SshTransportIdentity_1: { resolveOpenSshBinding: async row => ({ user: "user", hostname: row.host, port: 22 }), assertOpenSshBinding: async row => state.onSsh?.(row) },
    ManualDispatchHost: class { async reserveTransfer(id) { assert.equal(id, 'plan'); state.held = true; return { token: state, release() { state.held = false; } }; }
      async dispatch(request) { assert.equal(state.held, true); assert.equal(request.transferReservation, state); sent++; assert.equal(request.workerId, "target"); assert.equal(request.expectedCommands[0], "");
      assert.deepEqual(Array.from(request.preparationWorkerIds), ["source", "target"]);
      assert.equal(request.expectedNextCommands[0], "new"); assert.equal(request.expectedDeclaration, JSON.stringify(["run", undefined, undefined, undefined]));
      assert.equal(request.suppressAutomaticTick, true); dispatched = true; return {status:"submitted"}; } } };
  vm.runInNewContext(ts.transpileModule(`class Host { ${method} }; this.Host = Host;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  const host = new sandbox.Host(); let recalled = false;
  Object.assign(host, { assertTopologyReady() {}, resolveWorkerEndpointId: id => id, enabledWorkerConfigs: () => [{ id: "source" }, { id: "target", agentProjectDir: "/agent-root" }],
    workerActionTargets: () => [{ id: "source", host: "source", project_dir: "/project" }, { id: "target", host: "target", project_dir: "/project" }],
    workerCodeSyncTargets: () => [{ id: "source", host: "source" }, { id: "target", host: "target" }],
    client, captureProjectContext: () => projectContext, projectContextIsCurrent: value => value === projectContext,
    schedulerSettings: () => ({}),
    lastWorkerProbes: { target: { status: "ok", capabilities: { endpoints: { taskLifecycle: 2, transferAdmission: 1, manualDispatch: 1,
      declaredCommand: 1, declaredJobPaths: true, formalJobIdentityEnv: 1, taskShellEnvironment: 1, taskManualShell: 1,
      projectManagedValidation: 1, gpuQuotaScheduling: 1, gpuMemoryBudgetScheduling: 1 } } } },
    missingWorkerActionCapabilities: () => [], assertTaskTransferAdmissionCapabilities: async () => {},
    readWorkerTaskSnapshot: async (id, options) => {
      assert.equal(options.fresh, true);
      assert.equal(options.executionOnly, true);
      options.assertCurrent();
      return { workerId: id, fresh: true, tasks: [state.task] };
    },
    loadDistributedQueue: async () => ({ plans: [{ id: "plan", projectId: state.projectId, planFile: "plan.yaml", jobs: [dispatched ? state.after || { index: 0, status: "pending", localQueueOnly: true, automaticWorkerId: "target", command: "run", nextCommandId: "new", blockReason: "等待所选服务器的可用显卡与显存预算。" } : recalled
      ? { index: 0, status: "pending", localQueueOnly: true, command: "run", nextCommandId: "new" }
      : { index: 0, lifecycleProtocol: 2, status: "queued", workerId: "source", commandId: "run:0", command: "run" }] }] }),
    recallPlanToLocalQueueFromUi: async (request, confirmed) => {
      assert.equal(state.held, true);
      assert.equal(request.jobIndex, 0);
      assert.equal(request.expectedWorkerId, "source");
      assert.equal(request.expectedCommandId, "run:0");
      assert.equal(confirmed, true);
      recalled = true;
      state.afterRecall?.();
      return { status: "completed", nextCommandId: "new" };
    },
    postState() {} });
  const message = { planId: "plan", taskStatus: "queued", workerId: "source", runKey: "run:0", planFile: "plan.yaml", experimentIndex: 0 };
  return { state, host, message, get sent() { return sent; }, get recalled() { return recalled; } };
}

test("local transfer without a UI status hint requires the exact queued PLAN and fresh source", async () => {
  const f = transferFixture();
  const request = { ...f.message, taskStatus: undefined, _requestedTargetWorkerId: "target" };
  await assert.rejects(f.host.reassignWorkerTaskFromUi({ ...request, planId: "different" }), /唯一匹配/);
  await assert.rejects(f.host.reassignWorkerTaskFromUi({ ...request, taskStatus: "running" }), /仅允许转移/);
  f.state.task.status = "running";
  await assert.rejects(f.host.reassignWorkerTaskFromUi(request), /未确认仍在排队/);
  assert.equal(f.recalled, false);
  f.state.task.status = "queued";
  assert.equal((await f.host.reassignWorkerTaskFromUi(request)).status, "queued");
  assert.equal(f.sent, 1);
});

test("a disconnected RPC cannot recall after target selection or confirmation", async () => {
  for (const stage of ["pick", "confirm"]) {
    const f = transferFixture(), controller = new AbortController();
    const stop = () => controller.abort(new Error("fixture disconnect"));
    if (stage === "pick") f.state.onPick = stop;
    else f.state.confirm = () => { stop(); return "确认手动转移"; };
    await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message, controller.signal), /fixture disconnect/);
    assert.equal(f.recalled, false);
    assert.equal(f.sent, 0);
  }
});

test("a disconnected RPC after recall does not dispatch to the target", async () => {
  const f = transferFixture(), controller = new AbortController();
  f.state.afterRecall = () => controller.abort(new Error("fixture disconnect"));
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message, controller.signal), /fixture disconnect/);
  assert.equal(f.recalled, true);
  assert.equal(f.sent, 0);
});

test("disconnect during the recall POST still allows exact receipt reads, never another write", async () => {
  const f = transferFixture(), controller = new AbortController(), calls = [];
  f.host.client.postWorkerAction = async () => { calls.push("post"); controller.abort(Error("lost RPC")); };
  f.host.client.getWorkerTasks = async id => calls.push(id);
  f.host.recallPlanToLocalQueueFromUi = async request => {
    const client = request._recallClient;
    await client.postWorkerAction("source", "stop-worker-task");
    request._assertMcpPermission();
    await client.getWorkerTasks("source");
    await assert.rejects(client.postWorkerAction("source", "stop-worker-task"), /lost RPC/);
    return { status: "completed", nextCommandId: "new" };
  };
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message, controller.signal), /lost RPC/);
  assert.deepEqual(calls, ["post", "source"]);
  assert.equal(f.sent, 0);
});

test("submitted MCP recall checks only the still authorized source after target loss or RPC disconnect", async () => {
  for (const failure of ["disconnect", "offline", "source", "revoked"]) {
    const f = transferFixture(), controller = new AbortController(), reads = [], ssh = [];
    let submitted = false, checks = 0;
    f.state.invocation = {
      workers: () => f.host.enabledWorkerConfigs(),
      permission: () => controller.signal.throwIfAborted(),
      permissionFrozen: permission => {
        assert.equal(permission, "experiment");
        checks++;
        if (failure === "revoked") throw Error("grant revoked");
      },
    };
    f.state.onSsh = binding => {
      if (submitted) ssh.push(binding.hostname);
      if (submitted && failure === "source") throw Error("source SSH changed");
    };
    f.host.client.postWorkerAction = async () => {
      assert.equal(submitted, false);
      submitted = true;
      f.host.lastWorkerProbes.target.status = "offline";
      if (failure !== "offline") controller.abort(Error("lost RPC"));
    };
    f.host.client.getWorkerTasks = async id => reads.push(["task", id]);
    f.host.client.getWorkerOperation = async id => reads.push(["receipt", id]);
    const settle = f.host.recallPlanToLocalQueueFromUi;
    f.host.recallPlanToLocalQueueFromUi = async request => {
      const client = request._recallClient;
      assert.equal(client.recallSubmitted, false);
      await client.postWorkerAction("source", "stop-worker-task");
      assert.equal(client.recallSubmitted, true);
      request._assertMcpPermission();
      await client.getWorkerTasks("source");
      await client.getWorkerOperation("source", "original");
      return settle(request, true);
    };
    const reason = { disconnect: /lost RPC/, offline: /目标 Worker 配置或能力已变化/, source: /source SSH changed/, revoked: /grant revoked/ };
    await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message, controller.signal), reason[failure]);
    assert.ok(submitted && checks > 0);
    assert.deepEqual(ssh, failure === "source" ? ["source"] : failure === "revoked" ? [] : ["source", "source"]);
    assert.deepEqual(reads, ["source", "revoked"].includes(failure) ? [] : [["task", "source"], ["receipt", "source"]]);
    assert.equal(f.sent, 0);
  }
});

test("a legacy online Worker is excluded from the transfer candidates", async () => {
  const f = transferFixture();
  f.host.enabledWorkerConfigs = () => ["source", "legacy", "target"].map(id => ({ id }));
  f.host.workerActionTargets = () => f.host.enabledWorkerConfigs().map(({ id }) => ({ id, host: id, project_dir: "/project" }));
  f.host.workerCodeSyncTargets = () => f.host.workerActionTargets();
  f.host.lastWorkerProbes.legacy = { status: "ok", capabilities: { endpoints: { taskLifecycle: 1, transferAdmission: 0, manualDispatch: 1 } } };
  f.state.onPick = options => assert.deepEqual(Array.from(options, row => row.workerId), ["target"]);
  f.state.confirm = () => undefined;
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /手动转移已取消/);
  assert.equal(f.recalled, false);
  assert.equal(f.sent, 0);
});

test("transfer filters every missing launch capability and applies only configured card requirements", async () => {
  const f = transferFixture(), endpoints = f.host.lastWorkerProbes.target.capabilities.endpoints;
  f.state.onPick = () => assert.fail("incompatible target reached picker");
  for (const [key, value] of Object.entries(endpoints)) {
    delete endpoints[key];
    await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /没有通过检测且支持任务转移/, key);
    endpoints[key] = value;
  }
  const workers = f.host.enabledWorkerConfigs();
  f.host.enabledWorkerConfigs = () => workers;
  workers[1].gpuCardOverrides = { "0": { gpuJobsPerCard: 2 } };
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /没有通过检测且支持任务转移/);
  endpoints.gpuCardQuotaScheduling = 1;
  workers[1].gpuMaxConcurrentCards = 0;
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /没有通过检测且支持任务转移/);
  assert.equal(f.recalled, false);
  endpoints.gpuCardLimitScheduling = 1;
  f.state.onPick = undefined;
  assert.equal((await f.host.reassignWorkerTaskFromUi(f.message)).status, "queued");
});

test("losing launch support at the recall write boundary prevents the POST", async () => {
  const f = transferFixture();
  f.host.client.postWorkerAction = async () => assert.fail("recall was sent");
  f.host.recallPlanToLocalQueueFromUi = request => {
    delete f.host.lastWorkerProbes.target.capabilities.endpoints.taskManualShell;
    return request._recallClient.postWorkerAction("source", "stop-worker-task");
  };
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /Worker 配置或能力已变化；未继续转移/);
  assert.equal(f.sent, 0);
});

test("the transfer review identifies the one job, both endpoints and every preparation directory", async () => {
  const f = transferFixture();
  f.host.enabledWorkerConfigs = () => ["source", "target", "other"].map(id => ({ id }));
  f.host.workerActionTargets = () => f.host.enabledWorkerConfigs().map(({ id }) =>
    ({ id, host: id + ".example", port: 22, user: "user", project_dir: "/project/" + id }));
  f.host.workerCodeSyncTargets = () => f.host.workerActionTargets();
  f.state.confirm = async (detail, options, action) => {
    assert.equal(options.modal, true);
    assert.equal(action, "确认手动转移");
    assert.match(detail, /仅召回以下 1 个远端排队任务.*不改动其他本机待派任务.*目标 Worker 自动选卡/);
    assert.match(detail, /来源 Worker：source · user@source\.example:22 · \/project\/source/);
    assert.match(detail, /目标 Worker：target · user@target\.example:22 · \/project\/target/);
    assert.match(detail, /Plan：plan\.yaml\nexperimentIndex：0\n原 runKey：run:0/);
    assert.match(detail, /必要时同步代码/);
    assert.match(detail, /other · user@other\.example:22 · \/project\/other/);
    return undefined;
  };
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /手动转移已取消/);
  assert.equal(f.recalled, false);
  assert.equal(f.sent, 0);
});

test("a changed preparation scope or offline target during the fresh source read prevents recall", async () => {
  for (const change of [
    host => { host.lastWorkerProbes.target.status = "offline"; },
    host => { delete host.lastWorkerProbes.target.capabilities.endpoints.gpuMemoryBudgetScheduling; },
    host => {
      const targets = host.workerActionTargets();
      host.workerActionTargets = () => [...targets, { id: "new", host: "added", project_dir: "/new" }];
    },
  ]) {
    const f = transferFixture(), read = f.host.readWorkerTaskSnapshot;
    f.host.readWorkerTaskSnapshot = async (...args) => {
      const snapshot = await read(...args);
      change(f.host);
      return snapshot;
    };
    await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /原任务未召回/);
    assert.equal(f.recalled, false);
    assert.equal(f.sent, 0);
  }
});

test("confirmation is followed by a fresh exact source queue check before submission", async () => {
  const f = transferFixture(), { state, host, message } = f;
  for (const status of ["running", "completed", "unknown"]) {
    state.task.status = status;
    await assert.rejects(host.reassignWorkerTaskFromUi(message), /未确认仍在排队/);
  }
  const original = state.task;
  state.task = { ...original, runKey: "other", commandId: "other", status: "queued" };
  await assert.rejects(host.reassignWorkerTaskFromUi(message), /未确认仍在排队/);
  state.task = { ...original, status: "queued" };
  host.lastWorkerProbes.target.capabilities.endpoints.transferAdmission = 0;
  await assert.rejects(host.reassignWorkerTaskFromUi(message), /没有通过检测且支持任务转移/);
  assert.equal(f.recalled, false);
  host.lastWorkerProbes.target.capabilities.endpoints.transferAdmission = 1;
  assert.equal((await host.reassignWorkerTaskFromUi(message)).status, "queued"); assert.equal(f.recalled, true); assert.equal(f.sent, 1);
});

for (const key of ["projectId", "workflowId", "commandId", "workerId"]) {
  test("a matching runKey cannot override a conflicting source " + key, async () => {
    const f = transferFixture();
    f.state.task[key] = "different";
    await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /排队|身份|项目|匹配|IDENTITY/);
    delete f.state.task[key];
    await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /排队|身份|项目|匹配|IDENTITY/);
    assert.equal(f.recalled, false);
    assert.equal(f.sent, 0);
  });
}

test("exact restored commands require fresh remote queuing before and after target review", async () => {
  for (const next of ["queued", "running", "missing"]) {
    const f = transferFixture(), queue = await f.host.loadDistributedQueue();
    queue.plans[0].jobs[0].status = "unknown";
    const read = f.host.readWorkerTaskSnapshot;
    let reads = 0;
    f.host.readWorkerTaskSnapshot = (...args) => { reads++; return read(...args); };
    const load = f.host.loadDistributedQueue;
    f.host.loadDistributedQueue = async () => f.recalled ? load() : queue;
    f.state.confirm = () => {
      assert.equal(reads, 1);
      assert.equal(queue.plans[0].jobs[0].status, "unknown");
      f.state.task.status = next;
      return "确认手动转移";
    };
    const pending = f.host.reassignWorkerTaskFromUi(f.message);
    if (next === "queued") assert.equal((await pending).status, "queued");
    else await assert.rejects(pending, /未确认仍在排队/);
    assert.equal(reads, next === "queued" ? 3 : 2);
    assert.equal(Boolean(f.state.held), false);
    assert.equal(f.recalled, next === "queued");
    assert.equal(f.sent, next === "queued" ? 1 : 0);
  }
});

test("a job that completed during the target review cannot be recalled on a stale queued snapshot", async () => {
  const f = transferFixture();
  const queue = await f.host.loadDistributedQueue();
  f.host.loadDistributedQueue = async () => queue;
  f.state.confirm = () => {
    queue.plans[0].jobs[0].status = "completed";
    return "确认手动转移";
  };
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /未确认该任务仍可召回/);
  assert.equal(f.recalled, false);
  assert.equal(f.sent, 0);
});

test("a copied local queue cannot authorize a transfer even when the source snapshot matches", async () => {
  const f = transferFixture();
  f.state.projectId = "other";
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /当前项目队列/);
  assert.equal(f.recalled, false);
  assert.equal(f.sent, 0);
});

test("a cancelled or uncertain recall cannot start target preparation", async () => {
  const f = transferFixture();
  for (const status of ["cancelled", "unknown"]) {
    f.host.recallPlanToLocalQueueFromUi = async () => ({ status });
    assert.equal((await f.host.reassignWorkerTaskFromUi(f.message)).status, status);
    assert.equal(f.sent, 0);
  }
});

test("a changed reservation after recall does not authorize transfer of a different command", async () => {
  const f = transferFixture(), recall = f.host.recallPlanToLocalQueueFromUi;
  f.host.recallPlanToLocalQueueFromUi = async (...args) => ({ ...await recall(...args), nextCommandId: "replaced" });
  await assert.rejects(f.host.reassignWorkerTaskFromUi(f.message), /未向目标 Worker 派发/);
  assert.equal(f.recalled, true);
  assert.equal(f.sent, 0);
});

test("transfer accepts the exact new command dispatched on the selected Worker", async () => {
  const f = transferFixture();
  f.state.after = { index: 0, lifecycleProtocol: 2, status: "queued", workerId: "target", commandId: "new", command: "run" };
  const result = await f.host.reassignWorkerTaskFromUi(f.message);
  assert.equal(result.status, "submitted");
  assert.equal(f.sent, 1);
});

test("transfer cannot claim dispatch for the new command on another Worker", async () => {
  const f = transferFixture();
  f.state.after = { index: 0, lifecycleProtocol: 2, status: "queued", workerId: "source", commandId: "new", command: "run" };
  const result = await f.host.reassignWorkerTaskFromUi(f.message);
  assert.equal(f.recalled, true);
  assert.equal(f.sent, 1);
  assert.equal(result.status, "unknown");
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
