const test = require("node:test"), assert = require("node:assert/strict"), path = require("node:path"), fs = require("node:fs"), vm = require("node:vm"), ts = require("typescript");
require("../_helpers/registerTsRequire");
const { ProjectGateway } = require("../../src/mcp/ProjectGateway.ts");
const { createProjectAuthorization } = require("../../src/mcp/ProjectAuthorization.ts");
const { mcpInvocation } = require("../../src/mcp/Invocation.ts");
const DistributedPlanQueue = require("../../src/features/DistributedPlanQueue.ts");

test("MCP recall and transfer preserve the exact task and native outcomes", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  let recall;
  const visit = node => { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "recallExactTaskFromUi") recall = node.getText(tree); ts.forEachChild(node, visit); };
  visit(tree); assert.ok(recall);
  const sandbox = { mcpInvocation, DistributedPlanQueue, stringField: (row, key) => String(row[key] || ""), UiCommandCancelled: Error };
  const js = ts.transpileModule(`class Host { ${recall} }; this.Host = Host;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(js, sandbox);
  const root = path.resolve(__dirname, "../.."), project = { root }, client = {}, calls = [];
  const workers = ["source", "target"].map(id => ({ id, host: id, port: 22, user: "user", projectRoot: "/project" }));
  const grant = createProjectAuthorization(root); grant.workers = workers;
  const job = { index: 1, lifecycleProtocol: 2, command: "echo ok", workerId: "source", commandId: "original" };
  const host = new sandbox.Host(), plan = { id: "plan", projectId: DistributedPlanQueue.canonicalProjectId(root), planFile: "plan.yaml", jobs: [job] };
  Object.assign(host, { client, captureProjectContext: () => project, projectContextIsCurrent: value => value === project,
    loadDistributedQueue: async () => ({ plans: [plan] }),
    recallPlanToLocalQueueFromUi: async args => { args._assertMcpPermission(); calls.push(args); return { status: "cancelled" }; },
    reassignWorkerTaskFromUi: async args => { calls.push(args); return { status: "partial", message: "recall unknown" }; },
    retryDistributedJobFromUi: async args => { args._assertMcpPermission(); calls.push(args); return { status: "cancelled" }; } });
  const start = source.indexOf('"tasks.rerun": params =>'), end = source.indexOf('"tasks.dispatch":', start);
  assert.ok(start >= 0 && end > start);
  const methods = new Function("mcpInvocation", `return function(){return ({${source.slice(start, end)}});}`)(mcpInvocation).call(host);
  const gateway = new ProjectGateway({ root: () => root, workers: () => workers, store: { get: () => grant }, methods: () => methods });
  const args = { planId: "plan", jobIndex: 1, workerId: "source", commandId: "original" };
  assert.equal((await gateway.call("task_rerun", { planId: "plan", jobIndex: 1, commandId: "original" })).status, "cancelled");
  assert.equal(calls[0]._singleOnly, true); assert.equal(calls[0].rerunCompleted, true); calls.length = 0;
  assert.equal((await gateway.call("task_recall", args)).status, "cancelled");
  assert.equal(calls[0].expectedCommandId, "original");
  assert.equal(calls[0].expectedWorkerId, "source");
  await assert.rejects(gateway.call("task_recall", { ...args, confirm: true }), /Unknown/);
  await assert.rejects(gateway.call("task_recall", { ...args, workerId: "target" }), /TASK_EXACT_IDENTITY_REQUIRED/);
  await assert.rejects(gateway.call("task_recall", { ...args, commandId: "other" }), /TASK_EXACT_IDENTITY_REQUIRED/);
  for (const projectId of [undefined, "foreign"]) {
    plan.projectId = projectId;
    await assert.rejects(gateway.call("task_recall", args), /TASK_EXACT_IDENTITY_REQUIRED/);
  }
  plan.projectId = DistributedPlanQueue.canonicalProjectId(root);
  plan.jobs.push({ ...job, commandId: "different" });
  await assert.rejects(gateway.call("task_recall", args), /TASK_EXACT_IDENTITY_REQUIRED/);
  plan.jobs.pop();
  const transfer = { ...args, planFile: "plan.yaml", targetWorkerId: "target", preparationWorkerIds: ["source", "target"] };
  assert.equal((await gateway.call("task_transfer", transfer)).status, "partial");
  assert.equal(calls[1].runKey, "original"); assert.equal(calls[1].planId, "plan"); assert.equal(calls[1]._requestedTargetWorkerId, "target");
  await assert.rejects(gateway.call("task_transfer", { ...transfer, confirm: true }), /Unknown/);
  await assert.rejects(gateway.call("task_transfer", { ...transfer, targetWorkerId: "source" }), /MCP_TASK_SELECTION_INVALID/);
  await assert.rejects(gateway.call("task_transfer", { ...transfer, preparationWorkerIds: ["source", "target", "target"] }), /MCP_TASK_SELECTION_INVALID/);
  grant.permissions = []; await assert.rejects(gateway.call("task_recall", args), /AUTHORIZATION_REQUIRED/);
  assert.equal(calls.length, 2);
});

test("MCP transfer reaches the real native selector and cancellation performs no recall", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const legacyMethod = require("../_helpers/legacyMethod");
  const transfer = ["reassignWorkerTaskFromUi(", "workerAcceptsTransfer("].map(name => legacyMethod(source, name)).join("\n");
  assert.ok(transfer);
  const root = path.resolve(__dirname, "../.."), context = { root }, client = {}, calls = [];
  const workers = ["source", "target"].map(id => ({ id, host: id, port: 22, user: "user", projectRoot: "/project" }));
  const grant = createProjectAuthorization(root); grant.workers = workers;
  const job = { workerId: "source", commandId: "original", command: "sleep 1", index: 1, lifecycleProtocol: 2, status: "queued" };
  const sandbox = { mcpInvocation, DistributedPlanQueue, samePlanSelection: (a, b) => a === b, isDeepStrictEqual: require("node:util").isDeepStrictEqual, UiCommandCancelled: Error,
    GpuQuotaScheduling: require("../../src/features/GpuQuotaScheduling.ts"),
    stringField: (row, key) => String(row[key] || ""), usableSelectionKey: value => value,
    vscode: { window: { showQuickPick: async (items, options) => {
      assert.equal(options.ignoreFocusOut, true);
      assert.equal(items[0].detail, "目标项目：/project");
      calls.push(items.map(item => item.workerId)); return undefined;
    } } } };
  vm.runInNewContext(ts.transpileModule(`class Host { ${transfer} }; this.Host = Host;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  const host = new sandbox.Host();
  Object.assign(host, { client, captureProjectContext: () => context, projectContextIsCurrent: value => value === context,
    assertTopologyReady() {}, resolveWorkerEndpointId: value => value, enabledWorkerConfigs: () => workers,
    workerActionTargets: () => workers.map(worker => ({ ...worker, project_dir: worker.projectRoot })),
    loadDistributedQueue: async () => ({ plans: [{ id: "plan", planFile: "plan.yaml", projectId: DistributedPlanQueue.canonicalProjectId(root), jobs: [job] }] }),
    schedulerSettings: () => ({}),
    lastWorkerProbes: { target: { status: "ok", capabilities: { endpoints: { taskLifecycle: 2, transferAdmission: 1, manualDispatch: 1,
      declaredCommand: 1, declaredJobPaths: true, formalJobIdentityEnv: 1, taskShellEnvironment: 1, taskManualShell: 1,
      projectManagedValidation: 1, gpuQuotaScheduling: 1, gpuMemoryBudgetScheduling: 1 } } } },
    missingWorkerActionCapabilities: () => [], recallPlanToLocalQueueFromUi: async () => { throw Error("unexpected recall"); } });
  const start = source.indexOf('"tasks.recall": params =>'), end = source.indexOf('"tasks.dispatch":', start);
  const methods = new Function(`return function(){return ({${source.slice(start, end)}});}`)().call(host);
  const gateway = new ProjectGateway({ root: () => root, workers: () => workers, store: { get: () => grant }, methods: () => methods });
  const args = { planId: "plan", planFile: "plan.yaml", jobIndex: 1, workerId: "source", commandId: "original", targetWorkerId: "target", preparationWorkerIds: ["source", "target"] };
  assert.equal((await gateway.call("task_transfer", args)).status, "cancelled");
  assert.deepEqual(Array.from(calls[0]), ["target"]);
  for (const status of ["completed", "running", "failed", "cancelled"]) {
    job.status = status;
    await assert.rejects(gateway.call("task_transfer", args), /未确认该任务仍可召回/);
    assert.equal(calls.length, 1, "no target picker for a stale task");
  }
  await assert.rejects(gateway.call("task_transfer", { ...args, preparationWorkerIds: ["source"] }), /MCP_TASK_SELECTION_INVALID/);
});
