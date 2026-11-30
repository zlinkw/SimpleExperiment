const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { prepareNativePlanRetry } = require("../../src/features/NativePlanRetry.ts");
const { canonicalProjectId } = require("../../src/features/DistributedPlanQueue.ts");

test("an active window without its declaration is not silently skipped by a new PLAN run", async () => {
  const context = { root: process.cwd() }, projectId = canonicalProjectId(context.root); let writes = 0, confirms = 0;
  const client = { getWorkerTasks: async () => ({ queryComplete: true, capabilities: { taskLifecycle: 2 }, tasks: [{
    projectId, planFile: "p.yaml", commandId: "old", workflowId: "wf",
    observation: { projectId, workerId: "w", commandId: "old", tmux: { dead: false } },
  }] }) };
  const host = { client, captureProjectContext: () => context, projectContextIsCurrent: value => value === context,
    loadDistributedQueue: async () => ({ plans: [] }), workerActionTargets: () => [{ id: "w" }],
    saveDistributedQueue: async () => { writes++; } };
  await assert.rejects(prepareNativePlanRetry(host, "p.yaml", async () => { confirms++; return true; }, () => Error("cancelled")), /无法核实声明/);
  assert.equal(writes, 0); assert.equal(confirms, 0);
});

test("a pending original request is shown before its fence and cancellation leaves history intact", async () => {
  const context = { root: process.cwd() }, projectId = canonicalProjectId(context.root); let writes = 0, detail = "";
  const queue = { plans: [{ id: "wf", projectId, planFile: "p.yaml", jobs: [{ index: 0, lifecycleProtocol: 2,
    command: "echo ok", status: "unknown", workerId: "w", commandId: "original" }] }], deferred: [{ id: "old" }] };
  const client = { getWorkerTasks: async () => ({ queryComplete: true, capabilities: { taskLifecycle: 2 }, tasks: [] }) };
  const host = { client, captureProjectContext: () => context, projectContextIsCurrent: value => value === context,
    loadDistributedQueue: async () => queue, workerActionTargets: () => [{ id: "w" }], saveDistributedQueue: async () => { writes++; } };
  await assert.rejects(prepareNativePlanRetry(host, "p.yaml", async value => { detail = value; return false; }, () => Error("cancelled")), /cancelled/);
  assert.match(detail, /w · original/); assert.equal(writes, 0); assert.equal(queue.plans[0].jobs[0].commandId, "original");
  assert.equal(queue.deferred[0].id, "old");
  for (const change of ["target", "permission"]) {
    let target = { id: "w", host: "original", local_agent_url: "http://original" }, allowed = true, stops = 0;
    host.workerActionTargets = () => [target];
    client.postWorkerAction = async () => { stops++; };
    const assertWorkspace = () => { if (!allowed) throw Error("permission revoked"); };
    await assert.rejects(prepareNativePlanRetry(host, "p.yaml", async () => {
      if (change === "target") target = { ...target, local_agent_url: "http://other" };
      else allowed = false;
      return true;
    }, () => Error("cancelled"), assertWorkspace), /Worker 目标已变化|permission revoked/);
    assert.equal(stops, 0); assert.equal(writes, 0); assert.equal(queue.plans[0].jobs[0].commandId, "original");
  }
});

test("completed-task rerun asks for one task and unknown original state prevents synchronization", async () => {
  const fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  const visit = node => { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "retryChangedSourceJobs") method = node.getText(tree); ts.forEachChild(node, visit); };
  visit(tree); assert.ok(method);
  let answer, syncs = 0, queries = 0, offered;
  const sandbox = { crypto: require("node:crypto"), path, fs: { readFile: async () => "current plan" }, UiCommandCancelled: Error,
    vscode: { window: { showWarningMessage: async (...args) => { offered = args; return answer; } } },
    selectRerunWorkflowInstance: () => ({ workflowId: "new" }),
    PulledTaskControl: { queryTask: async () => { queries++; return { state: { execution: "unknown" } }; } } };
  vm.runInNewContext(ts.transpileModule(`class Host { ${method} }; this.Host = Host;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  const job = { index: 1, case: "case", status: "completed", workerId: "w", commandId: "original", command: "echo ok" };
  const plan = { id: "plan", planFile: "plan.yaml", revision: "r", codeFingerprint: "f", jobs: [job] };
  const host = new sandbox.Host();
  Object.assign(host, { client: {}, manualDispatchInFlight: new Set(), localDistributedCodeFingerprint: async () => "current",
    workerActionTargets: () => [{ id: "w", host: "worker", port: 22, project_dir: "/project" }],
    loadDistributedQueue: async () => ({ plans: [plan] }), ensureCodeReadyForRun: async () => { syncs++; } });
  assert.equal((await host.retryChangedSourceJobs(plan, job, "project", () => true, "", true)).status, "cancelled");
  assert.deepEqual(offered.slice(2), ["仅重跑当前 job"]); assert.equal(queries, 0); assert.equal(syncs, 0);
  answer = "仅重跑当前 job";
  await assert.rejects(host.retryChangedSourceJobs(plan, job, "project", () => true, "", true), /服务器状态未知/);
  assert.equal(queries, 1); assert.equal(syncs, 0); assert.equal(plan.jobs[0].commandId, "original");
});
