const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");
Module._extensions[".ts"] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, file);
function extract(file, name, globals) {
  const text = fs.readFileSync(path.join(__dirname, "../../src", file), "utf8");
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
  const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name);
  assert.ok(node);
  return vm.runInNewContext(ts.transpileModule(`${node.getText(tree).replace(/^export /, "")}\n${name}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, globals);
}
test("resource query surfaces task refusal and preserves genuinely idle zero values", async () => {
  const { businessError } = require("../../src/mcp/query/Support.ts");
  const source = "mcp/query/Resources.ts", globals = {};
  for (const name of ["asRecord", "finiteNumber", "gpuRecords", "availableResources"]) globals[name] = extract(source, name, globals);
  let fail = true, incomplete = false, output;
  const call = extract(source, "resourceAvailable", { availableResources: globals.availableResources,
    optionalApi: async () => ({ worker: { gpus: [{ index: 0, utilizationPercent: 0, processCount: 0 }] } }),
    loadExperimentsWithCompleteness: async () => { if (fail) throw businessError("task query rejected"); return {rows:[],incompleteWorkers:incomplete ? ['worker'] : [],incompleteAll:false}; },
    emit: value => { output = value; } });
  await assert.rejects(call(), /task query rejected/);
  fail = false; assert.equal(await call(), 0);
  assert.equal(output[0].available, "true"); assert.equal(output[0].utilization, 0);
  incomplete = true;
  await call(); assert.equal(output[0].reason, 'task_observation_incomplete'); assert.equal(output[0].available, 'unknown');
  await call({workerId:'worker',includeTaskQueries:false}); assert.equal(output[0].reason, 'task_observation_incomplete'); assert.equal(output[0].available, 'unknown');
  assert.equal(globals.availableResources({worker:{gpus:[{index:0,utilizationPercent:0}]}},new Set(),new Map(),{incompleteWorkers:new Set(['worker'])})[0].reason,'task_observation_incomplete');
  const gpu = { worker: { status: "stale", gpus: [{ index: 0, utilizationPercent: 0, processCount: 0 }] } };
  assert.equal(globals.availableResources({ gpu }, new Set())[0].available, "unknown");
  assert.equal(globals.availableResources({ gpu }, new Set())[0].reason, "telemetry_unavailable");
  gpu.worker.gpus[0].processCount = 2;
  assert.equal(globals.availableResources({ gpu }, new Set())[0].available, "unknown");
  gpu.worker.status = "degraded";
  assert.equal(globals.availableResources({ gpu }, new Set())[0].available, "unknown");
  gpu.worker.status = "online";
  assert.equal(globals.availableResources({ source: "offline_import", gpu }, new Set())[0].available, "unknown");
  assert.equal(globals.availableResources({ gpu }, new Set())[0].available, "false");
});
test("metric show rejects a missing result but preserves empty and zero metrics", async () => {
  let row, output;
  const { businessError } = require("../../src/mcp/query/Support.ts");
  const show = extract("mcp/query/Metrics.ts", "metricShow", { loadResults: async () => row ? [row] : [],
    selectResult: rows => rows[0], businessError, numericMetrics: item => item.metrics, emit: value => { output = value; } });
  await assert.rejects(show("missing"), /result not found/);
  row = { metrics: {} }; await show("empty"); assert.deepEqual(output, {});
  row = { metrics: { score: 0 } }; await show("zero"); assert.equal(output.score, 0);
  const {numericMetrics}=require('../../src/mcp/query/Metrics.ts');
  const special=numericMetrics({metrics:JSON.parse('{"__proto__":0,"constructor":"2","blank":""}')});
  assert.equal(special.__proto__,0);assert.equal(special.constructor,2);assert.equal(Object.hasOwn(special,'blank'),false);
});
test("comparison distinguishes a present empty record from a missing record", async () => {
  let rows, output;
  const compare = extract("mcp/query/Compare.ts", "compareResults", {
    loadResults: async () => rows, selectResult: (items, id) => items.find(item => item.id === id),
    numericMetrics: row => row.metrics, emit: value => { output = value; }, builtInResultPresets: [], LOWER_IS_BETTER: /loss/ });
  rows = [{ id: "a", metrics: {}, record: { metrics: {} } }, { id: "b", metrics: { score: 0 }, record: { metrics: {} } }];
  await compare("a", "b"); assert.match(output.reason, /no numeric metrics/);
  await compare("missing", "b"); assert.match(output.reason, /no results recorded for missing/);
});
test("retired result tools are undiscoverable and reject without invoking project operations", async () => {
  const { ProjectGateway } = require("../../dist/mcp/ProjectGateway.js");
  let calls = 0;
  const gateway = new ProjectGateway({ root: () => "fixture", workers: () => [], store: { get: () => undefined },
    methods: () => { calls++; return {}; } });
  for (const name of ["experiment_results", "result_parse", "metric_leaderboard"]) {
    assert.ok(!(await gateway.catalog()).some(tool => tool.name === name));
    const before = calls;
    await assert.rejects(gateway.call(name, {}), /MCP_TOOL_UNSUPPORTED/);
    assert.equal(calls, before);
  }
});
test("WARN and WARNING map to WARNING without altering other levels", () => {
  const { parseLogRecords: parse } = require("../../src/mcp/query/Experiments.ts");
  const rows = parse("2026-01-01 01:02:03 WARN first\nWARNING second\nERROR third\nINFO fourth\nDEBUG fifth\nCRITICAL sixth\n");
  assert.deepEqual(Array.from(rows, row => row.level), ["WARNING", "WARNING", "ERROR", "INFO", "DEBUG", "CRITICAL"]);
  assert.equal(rows[0].timestamp, "2026-01-01 01:02:03");
  assert.equal(rows[1].message, "WARNING second");
});
test("experiment references prefer exact IDs and reject ambiguous aliases", () => {
  const { pickExperiment } = require("../../src/mcp/query/Experiments.ts");
  const rows = [{ id: "one", name: "target", run_id: "r1" }, { id: "target", name: "shared", run_id: "r2" },
    { id: "worker:3", name: "shared", run_id: "r3" }];
  assert.equal(pickExperiment(rows, "target").id, "target");
  assert.equal(pickExperiment(rows, "r3").id, "worker:3");
  assert.throws(() => pickExperiment(rows, "shared"), /EXPERIMENT_SELECTION_AMBIGUOUS/);
});
test("qualified artifact IDs do not fall back to suffixes from another identity", async () => {
  const { businessError } = require("../../src/mcp/query/Support.ts");
  const rows = [{ id: "worker:1", name: "old", run_id: "r1" }, { id: "worker:2", name: "worker", run_id: "r2" }];
  const find = extract("mcp/query/Artifacts.ts", "findArtifact", { path, businessError,
    loadExperiments: async () => rows,
    listArtifacts: async id => id === "worker:1" ? [{ id: "worker:1:dir/file.csv", path: "dir/file.csv" }] : [],
    resolveProjectPath: value => value, fileExists: () => false, fs });
  assert.equal((await find("worker:1:dir/file.csv")).path, "dir/file.csv");
  assert.equal((await find("worker:1:file.csv")).path, "dir/file.csv");
  assert.equal(await find("worker:2:file.csv"), null);
});
