const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const { readSource } = require("../_helpers/sourceReader");
function method(file, name, globals = {}) {
  const tree = ts.createSourceFile(file, readSource(file), ts.ScriptTarget.ES2022, true), methodName = name.slice(0, name.indexOf("("));
  let found; const visit = node => { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === methodName) found = node; else ts.forEachChild(node, visit); }; visit(tree); assert.ok(found);
  const code = "globalThis.api = {" + found.getText(tree) + "};";
  const box = { ...globals }; vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, box);
  return box.api;
}
function functionFrom(file, name, globals) {
  const source = readSource(file), tree = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true);
  const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name); assert.ok(node);
  return vm.runInNewContext(ts.transpileModule(node.getText(tree).replace(/^export /, "") + "\n" + name, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, globals);
}

test("selected Worker GPU and history reads use exact endpoint without another Worker", async () => {
  const api = method("src/tunnel/MultiEndpointRealtimeClient.legacy.ts", "getGpuForWorker(workerId: string)");
  Object.assign(api, method("src/tunnel/MultiEndpointRealtimeClient.legacy.ts", "getGpuHistoryForWorker(workerId: string, query: GpuHistoryQuery)"));
  const calls = [], client = { getGpu: async () => { calls.push("gpu"); return { generatedAt: "2026-01-01T00:00:00Z" }; }, getGpuHistory: async q => { calls.push(q.serverId); return { series: [] }; } };
  const self = { endpointById: new Map([["worker-b", { id: "worker-b" }]]), clients: new Map([["worker-b", client]]), updateMergedState() {} };
  assert.equal((await api.getGpuForWorker.call(self, "worker-b")).generatedAt, "2026-01-01T00:00:00Z");
  await api.getGpuHistoryForWorker.call(self, "worker-b", { gpuId: "0", serverId: "wrong" });
  await assert.rejects(api.getGpuForWorker.call(self, "worker-a"), /未知或未启用/);
  await assert.rejects(api.getGpuHistoryForWorker.call(self, "worker-a", {}), /未知或未启用/);
  assert.deepEqual(calls, ["gpu", "worker-b"]);
});

test("Host refresh reads only the chosen Worker and does not publish availability", async () => {
  const api = method("src/extension/legacy.ts", "manualGpuSnapshot(workerId = '')", { errorMessage: e => String(e) });
  const calls = [], client = { getGpuForWorker: async id => { calls.push(id); }, getGpu: async () => { calls.push("all"); } };
  const host = { client, projectContextGeneration: 1, effectiveConnectionMode: () => "realtime", postState() {}, pushLocalWorkerAvailability: async () => { calls.push("availability"); } };
  await api.manualGpuSnapshot.call(host, "worker-b"); assert.deepEqual(calls, ["worker-b"]);
});

test("MCP resource view sorts actual free MB and reports task identity and missing telemetry", () => {
  const globals = {};
  for (const name of ["asRecord", "finiteNumber", "gpuRecords", "availableResources"]) globals[name] = functionFrom("src/mcp/query/Resources.ts", name, globals);
  const gpu = { w: { updatedAt: "sample-time", source: "Worker telemetry", gpus: [
    { index: 0, memoryTotalMb: 100, memoryUsedMb: 80, processes: [{ submittedByThisClient: true, submittedJobCommandId: "project-job" }, { jobCommandId: "external" }] },
    { index: 1, memoryTotalMb: 100, memoryUsedMb: 30, processes: [] }, { index: 2, processes: [] }] } };
  const rows = globals.availableResources({ gpu }, new Set(), new Map(), { workerId: "w", minFreeMb: 10, sortFree: true });
  assert.deepEqual(Array.from(rows, row => row.gpu), ["1", "0"]); assert.equal(rows[1].memoryFreeMb, 20); assert.equal(rows[1].unit, "MB");
  assert.deepEqual(Array.from(rows[1].tasks), ["project-job"]); assert.equal(rows[1].sampledAt, "sample-time");
  assert.equal(globals.availableResources({ gpu }, new Set(), new Map(), { workerId: "w", minFreeMb: 101 })[0].reason, "no_matching_gpus");
  assert.equal(globals.availableResources({ gpu: { w: { gpus: [], message: "query failed" } } }, new Set(), new Map(), { workerId: "w" })[0].reason, "telemetry_error");
  assert.equal(globals.availableResources({ gpu: { w: [] } }, new Set(), new Map(), { workerId: "w" })[0].reason, "no_telemetry");
});

test("resource query passes exact Worker and explicit refresh to the existing GPU API", async () => {
  const globals = {}; let request, output;
  for (const name of ["asRecord", "finiteNumber", "gpuRecords", "availableResources"]) globals[name] = functionFrom("src/mcp/query/Resources.ts", name, globals);
  const call = functionFrom("src/mcp/query/Resources.ts", "resourceAvailable", { availableResources: globals.availableResources,
    optionalApi: async (name, params) => { request = { name, params }; return { source: "realtime", gpu: { w: { gpus: [{ index: 0, memoryUsedMb: 2, memoryTotalMb: 10 }] } } }; },
    loadExperiments: async () => [], emit: value => { output = value; } });
  await call({ workerId: "w", refresh: true, minFreeMb: 5, sortFree: true });
  assert.equal(request.name, "gpu.list"); assert.equal(request.params.workerId, "w"); assert.equal(request.params.refresh, true);
  assert.equal(output[0].memoryFreeMb, 8); assert.equal(output[0].gpu, "0");
});

test("history query reports actual coverage and rejects changed project", async () => {
  let root = "project-a", release; const gate = new Promise(resolve => { release = resolve; });
  const api = method("src/extension/legacy.ts", "queryGpuHistory(params)", { workspaceRoot: () => root,
    stringField: (o, key) => String(o[key] ?? ""), GpuHistoryState_1: { normalizeGpuHistoryQuery: value => value, compactGpuHistoryResponse: value => value } });
  const client = { getGpuHistoryForWorker: async (_id, query) => { assert.equal(query.serverId, "w"); await gate; return { series: [{ points: [{ bucketEpoch: 10 }, { bucketEpoch: 20 }, { bucketEpoch: 30, imputed: true }] }] }; } };
  const host = { client, projectContextGeneration: 1, effectiveConnectionMode: () => "realtime" };
  const first = api.queryGpuHistory.call(host, { serverId: "w", gpuId: "0", start: 0, end: 40 }); release();
  const result = await first; assert.equal(result.coverage.points, 2); assert.equal(result.coverage.first, "1970-01-01T00:00:10.000Z"); assert.equal(result.coverage.last, "1970-01-01T00:00:20.000Z");
  await assert.rejects(api.queryGpuHistory.call(host, { serverId: "w", gpuId: "0", start: 40, end: 10 }), /时间范围无效/);
  client.getGpuHistoryForWorker = async () => { root = "project-b"; return { series: [] }; };
  await assert.rejects(api.queryGpuHistory.call(host, { serverId: "w", gpuId: "0" }), /项目已切换/);
});


test("GPU source and sample time survive later health, failed refresh and snapshot fallback", () => {
  require("../_helpers/registerTsRequire");
  const { createRealtimeState, applyRealtimeEvent } = require("../../src/tunnel/RealtimeEventReducer.ts");
  const metaApi = method("src/tunnel/RealtimeTunnelClient.legacy.ts", "acceptWorkerGpuSample(value: unknown)", {
    objectRecord: value => value && typeof value === "object" ? value : undefined,
    gpuSnapshotRows: (value, id) => ({ [id]: value.gpus }), Date, Number, Object, String
  });
  const owner = { state: createRealtimeState(), workerEndpointId: () => "a", connectionGeneration: 1, onState() {} };
  metaApi.acceptWorkerGpuSample.call(owner, { generatedAt: "2026-01-01T00:00:00Z", gpus: [{ index: 0 }] });
  owner.state = applyRealtimeEvent(owner.state, { seq: 1, type: "worker_health", workerId: "a", generatedAt: "2026-01-02T00:00:00Z", payload: { status: "ok" } });
  assert.equal(owner.state.gpuSampleMeta.a.sampledAt, "2026-01-01T00:00:00Z");
  metaApi.acceptWorkerGpuSample.call(owner, { generatedAt: "2026-01-03T00:00:00Z", status: "degraded", error: "failed", gpus: [] });
  assert.equal(owner.state.gpuSampleMeta.a.sampledAt, "2026-01-01T00:00:00Z"); assert.equal(owner.state.gpu.a.length, 1);
  const globals = { EMPTY_GPU_FOR_WEBVIEW_SOURCE: {}, mergedGpuForWebviewCache: null, mergeFallbackRecords: (...items) => Object.assign({}, ...items), compactGpuForWebview: x => x, Object };
  const compact = functionFrom("src/extension/legacy.ts", "compactMergedGpuForWebview", globals);
  let result = compact({}, {}, owner.state.gpu, owner.state.workerHealth, null, owner.state.gpuSampleMeta);
  assert.equal(result.a.updatedAt, "2026-01-01T00:00:00Z"); assert.equal(result.a.message, "failed"); assert.equal(result.a.source, "Worker telemetry");
  result = compact({}, { b: [{ index: 0 }] }, {}, { b: { updatedAt: "later-health" } });
  assert.equal(result.b.source, "快照"); assert.equal(result.b.updatedAt, undefined);
  result = compact({ c: [{ index: 0 }] }, {}, {}, {}); assert.equal(result.c.source, "离线导入"); assert.equal(result.c.updatedAt, undefined);
});

test("resource query reads the actual selected Worker task boundary and reports its errors", async () => {
  require("../_helpers/registerTsRequire");
  const os = require("node:os"), { queryProject } = require("../../src/mcp/ProjectQueries.ts");
  const Q = require("../../src/features/DistributedPlanQueue.ts"), V = require("../../src/features/VerifiedCompletion.ts");
  const source = readSource("src/extension/legacy.ts"), tree = ts.createSourceFile("host.ts", source, ts.ScriptTarget.Latest, true); let arrow;
  (function visit(node) { if (ts.isPropertyAssignment(node) && node.name.getText(tree) === '"tasks.list"') arrow = node.initializer; ts.forEachChild(node, visit); })(tree); assert.ok(arrow);
  const code = ts.transpileModule("function make(){return " + arrow.getText(tree) + ";} make;", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const make = vm.runInNewContext(code, { ...require("../../src/features/TaskInspection.ts"), freshTaskObservation: require("../../src/features/WorkerProgressEvidence.ts").freshTaskObservation, exactExitedPane: require("../../src/features/TaskLifecycle.ts").exactExitedPane, stringField: (o, k) => typeof o[k] === "string" ? o[k] : "", DistributedPlanQueue: Q, DistributedSchedulingPolicy: { PROGRESS_FRESHNESS_MS: 5000 }, UiCommandCancelled: Error,
    hasVerifiedCompletion: V.hasVerifiedCompletion, PlanArtifactSyncStatus: require("../../src/features/PlanArtifactSyncStatus.ts"),
    configuredMirrorScope: () => ({ paths: [], excluded: [] }), vscode: { workspace: { getConfiguration: () => ({}) }, Uri: { file: x => x } },
    loadSyncHolds: async () => ({}), errorMessage: e => String(e.message || e) });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gpu-b56-query-")), reads = []; let failA = false;
  const host = { context: { globalStorageUri: { fsPath: root } }, captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true,
    buildState: () => ({}), enabledWorkerConfigs: () => [{ id: "a" }, { id: "b" }], workerCodeSyncTargets: () => [],
    loadDistributedQueue: async () => ({ schemaVersion: 1, plans: [] }), readWorkerTaskSnapshot: async id => {
      reads.push(id); return id === "b" || failA ? { workerId: id, error: id + " unavailable" } : { workerId: id, capabilities: { taskLifecycle: 2 }, queryComplete: true, tasks: [] };
    } };
  const rpc = async (name, params) => {
    if (name === "tasks.list") return make.call(host)(params, null, { signal: new AbortController().signal });
    if (name === "gpu.list") return { gpu: { a: { gpus: [{ index: 0, memoryTotalMb: 10, memoryUsedMb: 1, utilizationPercent: 0, processes: [] }] } } };
    if (name === "operations.list") return { records: [] }; if (name === "state.get") return { value: {} }; throw Error("unexpected " + name);
  };
  const result = await queryProject(root, rpc, "resource_available", { workerId: "a" });
  assert.deepEqual(reads, ["a"]); assert.equal(result[0].server, "a");
  failA = true; await assert.rejects(queryProject(root, rpc, "resource_available", { workerId: "a" }), /a unavailable/); assert.deepEqual(reads, ["a", "a"]);
});
