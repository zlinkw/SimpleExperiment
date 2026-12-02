const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
require("../_helpers/registerTsRequire");
const taskInspection = require("../../src/features/TaskInspection.ts"), { inspectTasks } = taskInspection;
const row = (changes = {}) => ({ workflowId: "wf", planFile: "plans/a.yaml", workerId: "a", commandId: "cmd", index: 0, status: "running", queryState: "observed", ...changes });
test("workflow counts keep incomplete and unknown tasks while terminal time filters precede limit", () => {
  const rows = [row({ commandId: "one", status: "completed", successful: true, completionTime: "2026-01-02T00:00:00Z" }),
    row({ commandId: "two", index: 1, status: "failed", queryState: "unknown", failureObserved: true, completionTime: "2026-01-03T00:00:00Z" }),
    row({ commandId: "three", index: 2, status: "pending", message: "waiting for GPU", queryState: "local_intent" }),
    row({ commandId: "four", index: 3, status: "completed", queryState: "unknown", completionTime: "2026-01-04T00:00:00Z" }),
    row({ commandId: "foreign", workerId: "b", workflowId: "other" })];
  const result = inspectTasks(rows, { workerId: "a", terminal: "all", finishedAfter: "2026-01-01T00:00:00Z", limit: 1 });
  assert.deepEqual(result.rows.map(x => x.commandId), ["two"]);
  const group = result.workflowProgress[0]; assert.equal(group.total, 4); assert.equal(group.completed, 1); assert.equal(group.failed, 1); assert.equal(group.unfinished, 1); assert.equal(group.unknown, 1);
  assert.deepEqual(group.unfinishedTasks.map(x => x.commandId), ["three", "four"]);
  assert.throws(() => inspectTasks(rows, { finishedAfter: "not a date" }), /时间范围无效/);
  assert.deepEqual(inspectTasks(rows, { workerId: "a", terminal: "failed" }).rows.map(x => x.commandId), ["two"]);
  const missing = inspectTasks([], {}, [{ id: "empty", planFile: "empty.yaml", planJobCount: 2 }]).workflowProgress[0];
  assert.equal(missing.total, 2); assert.equal(missing.unknown, 2);
});

test("actual task API targets one Worker and publishes the same workflow inspection fields", async () => {
  const Q = require("../../src/features/DistributedPlanQueue.ts"), V = require("../../src/features/VerifiedCompletion.ts"), os = require("node:os");
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8"), tree = ts.createSourceFile("host.ts", source, ts.ScriptTarget.Latest, true); let arrow;
  (function visit(node) { if (ts.isPropertyAssignment(node) && node.name.getText(tree) === '"tasks.list"') arrow = node.initializer; ts.forEachChild(node, visit); })(tree); assert.ok(arrow);
  const code = ts.transpileModule("function make(){return " + arrow.getText(tree) + ";} make;", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const make = vm.runInNewContext(code, { ...taskInspection, freshTaskObservation: require("../../src/features/WorkerProgressEvidence.ts").freshTaskObservation, exactExitedPane: require("../../src/features/TaskLifecycle.ts").exactExitedPane, stringField: (o, k) => typeof o[k] === "string" ? o[k] : "", DistributedPlanQueue: Q,
    DistributedSchedulingPolicy: { PROGRESS_FRESHNESS_MS: 5000 }, UiCommandCancelled: Error, hasVerifiedCompletion: V.hasVerifiedCompletion,
    PlanArtifactSyncStatus: require("../../src/features/PlanArtifactSyncStatus.ts"), configuredMirrorScope: () => ({ paths: [], excluded: [] }),
    vscode: { workspace: { getConfiguration: () => ({}) }, Uri: { file: x => x } }, loadSyncHolds: async () => ({}), errorMessage: e => String(e.message || e) });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "task-b57-")), reads = [];
  const host = { context: { globalStorageUri: { fsPath: root } }, captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true,
    buildState: () => ({}), enabledWorkerConfigs: () => [{ id: "a" }, { id: "b" }], workerCodeSyncTargets: () => [],
    loadDistributedQueue: async () => ({ schemaVersion: 1, plans: [] }), readWorkerTaskSnapshot: async id => { reads.push(id); if (id === "b") throw Error("wrong worker"); return { workerId: id, capabilities: { taskLifecycle: 2 }, queryComplete: true, tasks: [] }; } };
  const result = await make.call(host)({ workerId: "a" }, null, { signal: new AbortController().signal });
  assert.deepEqual(reads, ["a"]); assert.equal(result.queriedWorkerIds[0], "a"); assert.deepEqual(Array.from(result.workflowProgress), []);
  const { PROJECT_TOOLS } = require("../../src/mcp/ToolCatalog.ts"); const tool = PROJECT_TOOLS.find(t => t.name === "task_list");
  assert.equal(tool.method, "tasks.list"); assert.ok(tool.inputSchema.properties.finishedAfter); assert.ok(tool.inputSchema.properties.terminal);
  await assert.rejects(make.call(host)({ workerId: "a", finishedAfter: "invalid" }, null, { signal: new AbortController().signal }), /时间范围无效/); assert.deepEqual(reads, ["a"]);
});

test("panel host sends only the requested Worker and drops a changed project", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8"), tree = ts.createSourceFile("host.ts", source, ts.ScriptTarget.Latest, true); let node;
  (function visit(item) { if (ts.isMethodDeclaration(item) && item.name?.getText(tree) === "inspectTaskStatusFromUi") node = item; else ts.forEachChild(item, visit); })(tree); assert.ok(node);
  const code = ts.transpileModule("globalThis.api = {" + node.getText(tree) + "};", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, box = { stringField: (o,k) => o[k] || "", errorMessage: e => String(e.message || e) };
  vm.runInNewContext(code, box); let current = true, sent = [], calls = [];
  const view = { webview: { postMessage: value => sent.push(value) } }, host = { view, captureProjectContext: () => ({ root: "a" }), projectContextIsCurrent: () => current,
    projectContextAbortController: new AbortController(), createLocalApiMethods: () => ({ "tasks.list": async params => { calls.push(params); return { jobLifecycle: [] }; } }) };
  await box.api.inspectTaskStatusFromUi.call(host, { workerId: "a", requestId: "1" }); assert.equal(calls[0].workerId, "a"); assert.equal(sent[0].requestId, "1");
  host.createLocalApiMethods = () => ({ "tasks.list": async () => { current = false; return {}; } });
  await box.api.inspectTaskStatusFromUi.call(host, { workerId: "b", requestId: "2" }); assert.equal(sent.length, 1);
});


test("worker inventory reads the exact pane death time and preserves unknown", () => {
  const { spawnSync } = require("node:child_process");
  const result = spawnSync("python", ["-B", "-X", "utf8", path.join(__dirname, "taskInspectionB57.fixture.py")], { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /pane completion time fixture passed/);
});


test("actual task API uses fresh identity-bound pane death time rather than stored or observation time", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8"), tree = ts.createSourceFile("host.ts", source, ts.ScriptTarget.Latest, true); let arrow;
  (function visit(node) { if (ts.isPropertyAssignment(node) && node.name.getText(tree) === '"tasks.list"') arrow = node.initializer; ts.forEachChild(node, visit); })(tree); assert.ok(arrow);
  const code = ts.transpileModule("function make(){return " + arrow.getText(tree) + ";} make;", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const make = vm.runInNewContext(code, { ...taskInspection, freshTaskObservation: require("../../src/features/WorkerProgressEvidence.ts").freshTaskObservation,
    exactExitedPane: require("../../src/features/TaskLifecycle.ts").exactExitedPane, stringField: (o,k) => typeof o[k] === "string" ? o[k] : "",
    DistributedPlanQueue: { canonicalProjectId: () => "project", mergeDurableWorkerSnapshots: queue => queue }, DistributedSchedulingPolicy: { PROGRESS_FRESHNESS_MS: 60000 },
    UiCommandCancelled: Error, hasVerifiedCompletion: () => true, PlanArtifactSyncStatus: { projectJobArtifactSync: () => ({}) },
    configuredMirrorScope: () => ({ paths: [], excluded: [] }), vscode: { workspace: { getConfiguration: () => ({}) }, Uri: { file: x => x } }, loadSyncHolds: async () => ({}), errorMessage: e => String(e.message || e) });
  const now = new Date().toISOString(), epoch = Math.floor(Date.now() / 1000) - 30, project = "project", reads = [];
  const job = { commandId: "cmd", workerId: "a", index: 0, status: "completed", completionState: "verified", lifecycleProtocol: 2, command: "run", exitCode: 0, finishedAt: "2000-01-01T00:00:00Z", observationErrors: [] };
  const observation = { commandId: "cmd", projectId: project, workerId: "a", executionContract: "declared-command-v1", observedManagedWindow: true,
    observedAt: now, evidence: { execution: { networkStartedAt: now, receivedAt: now } }, tmux: { windowId: "@1", paneId: "%1", dead: true, exitCode: 0, deadTime: epoch } };
  const task = { commandId: "cmd", projectId: project, workerId: "a", observation };
  const host = { context: { globalStorageUri: { fsPath: "x" } }, captureProjectContext: () => ({ root: "x" }), projectContextIsCurrent: () => true, buildState: () => ({}),
    enabledWorkerConfigs: () => [{ id: "a" }, { id: "b" }], workerCodeSyncTargets: () => [],
    loadDistributedQueue: async () => ({ plans: [{ id: "wf", projectId: project, planFile: "a.yaml", jobs: [job] }] }),
    readWorkerTaskSnapshot: async id => { reads.push(id); return { workerId: id, fetchedAt: now, capabilities: { taskLifecycle: 2 }, queryComplete: true, tasks: [task] }; } };
  const query = params => make.call(host)(params, null, { signal: new AbortController().signal });
  let result = await query({ workerId: "a", terminal: "completed", finishedAfter: "2020-01-01T00:00:00Z" });
  assert.deepEqual(reads, ["a"]); assert.equal(result.jobLifecycle[0].completionTime, new Date(epoch * 1000).toISOString()); assert.equal(result.jobLifecycle[0].completionTimeSource, "tmux_pane_dead_time");
  delete observation.tmux.deadTime; result = await query({ workerId: "a", terminal: "completed", finishedAfter: "2020-01-01T00:00:00Z" }); assert.equal(result.jobLifecycle.length, 0);
  observation.tmux.deadTime = epoch; observation.evidence.execution.networkStartedAt = "2000-01-01T00:00:00Z";
  result = await query({ workerId: "a", terminal: "completed", finishedAfter: "2020-01-01T00:00:00Z" }); assert.equal(result.jobLifecycle.length, 0);
});


test("workflow child counts deduplicate recovery gaps, previous attempts and cleared indices", () => {
  const plans = [{ id: "wf", planFile: "a.yaml", planJobCount: 2, recoveryMissingCount: 1 }];
  const completed = row({ index: 0, commandId: "done", status: "completed", successful: true });
  const current = row({ index: 1, commandId: "current", status: "unknown", queryState: "unknown", attempt: 1 });
  let group = inspectTasks([completed, current], {}, plans).workflowProgress[0];
  assert.equal(group.total, 2); assert.equal(group.unknown, 1); assert.equal(group.missing, 0); assert.equal(group.unfinishedTasks.length, 1);
  const old = row({ index: 1, commandId: "old", workerId: "b", status: "failed", failureObserved: true, attempt: 0 });
  group = inspectTasks([completed, old, current], {}, [{ ...plans[0], planJobCount: 4, clearedJobIndices: [3] }]).workflowProgress[0];
  assert.equal(group.total, 3); assert.equal(group.missing, 1); assert.equal(group.failed, 0); assert.equal(group.unknown, 2);
  assert.equal(inspectTasks([completed, old, current], { workerId: "b", compact: true }, plans).workflowProgress.length, 0);
  group = inspectTasks([completed, row({ index: 1, status: "cancelled", queryState: "local_intent" })], {}, plans).workflowProgress[0];
  assert.equal(group.failed, 0); assert.equal(group.cancelled, 1);
});

test("completion observation index rejects duplicates and conflicting task identity", () => {
  const snapshot = { workerId: "a", tasks: [{ workerId: "a", projectId: "p", commandId: "c", workflowId: "wf", experimentIndex: 1, outputDir: "run/one" }] };
  let index = taskInspection.indexTaskObservations([snapshot], "p"); const plan = { id: "wf" }, job = { workerId: "a", commandId: "c", index: 1, outputDir: "run/one" };
  assert.ok(taskInspection.matchingTaskObservation(index, "p", plan, job));
  assert.equal(taskInspection.matchingTaskObservation(index, "p", { id: "other" }, job), undefined);
  assert.equal(taskInspection.matchingTaskObservation(index, "p", plan, { ...job, index: 2 }), undefined);
  assert.equal(taskInspection.matchingTaskObservation(index, "p", plan, { ...job, outputDir: "other" }), undefined);
  assert.equal(taskInspection.matchingTaskObservation(index, "other-project", plan, job), undefined);
  index = taskInspection.indexTaskObservations([{ ...snapshot, tasks: [...snapshot.tasks, ...snapshot.tasks] }], "p");
  assert.equal(taskInspection.matchingTaskObservation(index, "p", plan, job), undefined);
});

test("official MCP task_list compact request exposes schema-valid identities without full task payloads", async () => {
  const { Client } = require("@modelcontextprotocol/sdk/client/index.js"), { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");
  const { AjvJsonSchemaValidator } = require("@modelcontextprotocol/sdk/validation/ajv"), { createProjectMcpServer } = require("../../src/mcp/Server.ts");
  const { ProjectGateway } = require("../../src/mcp/ProjectGateway.ts"), { PROJECT_TOOLS } = require("../../src/mcp/ToolCatalog.ts");
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8"), tree = ts.createSourceFile("host.ts", source, ts.ScriptTarget.Latest, true); let arrow;
  (function visit(node) { if (ts.isPropertyAssignment(node) && node.name.getText(tree) === '"tasks.list"') arrow = node.initializer; ts.forEachChild(node, visit); })(tree); assert.ok(arrow);
  const code = ts.transpileModule("function make(){return " + arrow.getText(tree) + ";} make;", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const make = vm.runInNewContext(code, { ...taskInspection, freshTaskObservation: require("../../src/features/WorkerProgressEvidence.ts").freshTaskObservation,
    exactExitedPane: require("../../src/features/TaskLifecycle.ts").exactExitedPane, stringField: (o,k) => typeof o[k] === "string" ? o[k] : "",
    DistributedPlanQueue: { canonicalProjectId: () => "project", mergeDurableWorkerSnapshots: queue => queue }, DistributedSchedulingPolicy: { PROGRESS_FRESHNESS_MS: 60000 },
    UiCommandCancelled: Error, hasVerifiedCompletion: () => false, PlanArtifactSyncStatus: { projectJobArtifactSync: () => ({}) }, configuredMirrorScope: () => ({ paths: [], excluded: [] }),
    vscode: { workspace: { getConfiguration: () => ({}) }, Uri: { file: x => x } }, loadSyncHolds: async () => ({}), errorMessage: e => String(e.message || e) });
  const now = new Date().toISOString(), job = { commandId: "cmd", workerId: "a", index: 0, status: "running", lifecycleProtocol: 2, command: "private command", workingDirectory: ".", outputs: ["run"], outputDir: "run", observationErrors: [] };
  const host = { context: { globalStorageUri: { fsPath: "x" } }, captureProjectContext: () => ({ root: "x" }), projectContextIsCurrent: () => true, buildState: () => ({}),
    enabledWorkerConfigs: () => [{ id: "a" }], workerCodeSyncTargets: () => [], loadDistributedQueue: async () => ({ plans: [{ id: "wf", projectId: "project", planFile: "a.yaml", planJobCount: 1, jobs: [job] }] }),
    readWorkerTaskSnapshot: async () => ({ workerId: "a", fetchedAt: now, capabilities: { taskLifecycle: 2 }, queryComplete: true, tasks: [] }) };
  const handler = (params, _server, context) => make.call(host)(params, null, context);
  const gateway = new ProjectGateway({ root: () => "x", workers: () => [{ id: "a" }], store: { get: () => undefined }, methods: () => ({ "tasks.list": handler }) });
  const server = createProjectMcpServer("fixture", async (method, params) => method === "mcp.catalog" ? PROJECT_TOOLS : gateway.call(params.tool, params.arguments, { signal: new AbortController().signal }));
  const client = new Client({ name: "task-inspection", version: "1" }), [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport); await client.connect(clientTransport); const catalog = await client.listTools(), tool = catalog.tools.find(item => item.name === "task_list");
    const validate = new AjvJsonSchemaValidator().getValidator(tool.outputSchema);
    const zero = await client.callTool({ name: "task_list", arguments: { workerId: "a", compact: true, limit: 0 } });
    assert.notEqual(zero.isError, true); assert.equal(validate(zero.structuredContent).valid, true); assert.deepEqual(zero.structuredContent.jobLifecycle, []);
    assert.equal(zero.structuredContent.workflowProgress[0].unfinishedTasks[0].commandId, "cmd"); assert.doesNotMatch(JSON.stringify(zero.structuredContent), /private command|workingDirectory|diagnostics/);
    const compact = await client.callTool({ name: "task_list", arguments: { workerId: "a", compact: true } }); assert.equal(validate(compact.structuredContent).valid, true);
    assert.equal(compact.structuredContent.jobLifecycle[0].commandId, "cmd"); assert.doesNotMatch(JSON.stringify(compact.structuredContent), /private command|workingDirectory/);
    const detail = await client.callTool({ name: "task_list", arguments: { workerId: "a", workflowId: "wf", commandId: "cmd", jobIndex: 0 } });
    assert.equal(detail.structuredContent.jobLifecycle[0].command, "private command");
  } finally { await client.close(); await server.close(); }
});
