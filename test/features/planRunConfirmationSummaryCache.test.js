const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readSource } = require("../_helpers/sourceReader");
require("../_helpers/registerTsRequire");
const sourceRequire = require("node:module").createRequire(require.resolve("../../src/extension/legacy.ts"));

const extension = readSource("src/extension.ts");

function extractFunction(name) {
  const start = extension.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  const end = extension.indexOf("\n}", start);
  assert.ok(end > start, `unterminated ${name}`);
  return extension.slice(start, end + 2);
}

function loadSummaries(cacheLimit = 3) {
  const sandbox = {
    Map,
    require: name => name === "../vendor/yaml"
      ? require(path.join(process.env.SIMPLE_EXPERIMENT_BUILD_OUTPUT || path.join(__dirname, "../../dist"), "vendor/yaml"))
      : sourceRequire(name),
    ResearchScheduling: require("../../src/features/ResearchScheduling.ts"),
    GpuQuotaScheduling: require("../../src/features/GpuQuotaScheduling.ts"),
    errorMessage: error => error.message,
    PLAN_RUN_OUTPUT_LOCATION_VARIANT_CACHE_LIMIT: cacheLimit,
    PLAN_TRAIN_MODE_TOKENS: new Set(["train", "training", "train_only"]),
    PLAN_TEST_MODE_TOKENS: new Set(["test", "eval", "evaluate", "evaluation", "test_only", "eval_only"]),
    planRunOutputLocationSummaryCache: new WeakMap(),
    planRunTargetLocationsCache: new WeakMap(),
    uniqueCalls: 0,
    pathCalls: 0,
    uniqueStrings(values) {
      sandbox.uniqueCalls += 1;
      const seen = new Set();
      return values.filter((value) => {
        const key = String(value || "").toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    },
    normalizeRemoteWorkRoot(value) {
      sandbox.pathCalls += 1;
      return String(value || "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
    },
    PlanBuilder_1: {
      normalizePlanMode(value) {
        const mode = String(value || "train_test").trim().toLowerCase().replace(/[\s-]+/g, "_");
        return ["train", "test"].includes(mode) ? mode : "train_test";
      },
    },
    guidedPlanSummaryValue(value, limit) { return String(value || "").slice(0, limit); },
    executionEnvironmentLabel(value) { return String(value || "").trim() || "默认环境"; },
  };
  vm.createContext(sandbox);
  vm.runInContext([
    extractFunction("guidedPlanModeLabel"),
    extractFunction("planRunOutputLocationSummary"),
    extractFunction("planRunCommandSummary"),
    extractFunction("planRunTargetLocations"),
    extractFunction("planRunWorkerCapacitySummary"),
    extractFunction("planRunKnownJobCount"),
    extractFunction("planRunScaleSummary"),
    extractFunction("planRunDeclaredPreview"),
    extractFunction("planRunWorkerLines"),
    extractFunction("planRunDeclarationLines"),
    extractFunction("planRunExpectedRemoteLocations"),
    extractFunction("planRunConfirmationDetail"),
    extractFunction("planBatchRunConfirmationDetail"),
    "this.outputSummary = planRunOutputLocationSummary;",
    "this.commandSummary = planRunCommandSummary;",
    "this.targetLocations = planRunTargetLocations;",
    "this.confirmOne = planRunConfirmationDetail;",
    "this.confirmBatch = planBatchRunConfirmationDetail;",
  ].join("\n"), sandbox);
  return sandbox;
}

test("Plan command summaries reuse fixed mode aliases", () => {
  const sandbox = loadSummaries();
  const plan = { trainCommand: "python train.py", testCommand: "python test.py" };
  assert.deepEqual(Array.from(sandbox.commandSummary({ ...plan, mode: "training" })), ["训练：python train.py"]);
  assert.deepEqual(Array.from(sandbox.commandSummary({ ...plan, mode: "eval_only" })), ["评估：python test.py"]);
  assert.deepEqual(Array.from(sandbox.commandSummary({ ...plan, mode: "train_test" })), ["训练：python train.py", "评估：python test.py"]);
  const source = extractFunction("planRunCommandSummary");
  assert.match(source, /PLAN_TRAIN_MODE_TOKENS\??\.has\(mode\)/);
  assert.match(source, /PLAN_TEST_MODE_TOKENS\??\.has\(mode\)/);
  assert.doesNotMatch(source, /\["train", "training", "train_only"\]\.includes/);
});

test("Plan output location summaries reuse normalized limits and evict old variants", () => {
  const sandbox = loadSummaries(3);
  const plan = {
    outputCandidates: ["metrics.csv", "METRICS.CSV", "summary.json", "stdout.log"],
    confirmationOutputCandidates: ["fallback.csv"],
  };
  const first = sandbox.outputSummary(plan, 2);
  const calls = sandbox.uniqueCalls;

  assert.deepEqual(JSON.parse(JSON.stringify(first)), {
    source: "Plan",
    values: ["metrics.csv", "summary.json", "stdout.log"],
    text: "metrics.csv、summary.json 等 3 项",
  });
  assert.strictEqual(sandbox.outputSummary(plan, 2.9), first);
  assert.equal(sandbox.uniqueCalls, calls);

  sandbox.outputSummary(plan, 1);
  const three = sandbox.outputSummary(plan, 3);
  sandbox.outputSummary(plan, 4);
  assert.equal(sandbox.planRunOutputLocationSummaryCache.get(plan).size, 3);
  assert.notStrictEqual(sandbox.outputSummary(plan, 2), first);
  assert.strictEqual(sandbox.outputSummary(plan, 3), three);

  const replacement = { ...plan, outputCandidates: [...plan.outputCandidates] };
  assert.notStrictEqual(sandbox.outputSummary(replacement, 2), first);
  assert.equal(sandbox.outputSummary({ confirmationOutputCandidates: ["fallback.csv"] }, 2).source, "接入配置");
  const empty = {};
  assert.strictEqual(sandbox.outputSummary(empty), sandbox.outputSummary(empty));
});

test("Plan run targets reuse stable arrays and preserve normalized target order", () => {
  const sandbox = loadSummaries();
  const targets = [
    { label: "Worker B", role: "worker", remotePath: " /srv/demo/ ", gpuMaxConcurrentCards: 2, allowedGpuIds: ["1", "1", "3"], condaEnv: "torch" },
    { label: "Hub", role: "hub", remotePath: "/srv/hub" },
    { label: "Worker A", role: "worker", remotePath: "/srv/other", maxConcurrentGpus: 2 },
    { label: "Worker B", role: "worker", remotePath: "/srv/demo" },
  ];
  const first = sandbox.targetLocations(targets);
  const counts = { unique: sandbox.uniqueCalls, path: sandbox.pathCalls };

  assert.deepEqual(JSON.parse(JSON.stringify(first)), [
    { id: "", label: "Worker B", role: "worker", remotePath: "/srv/demo", gpuMaxConcurrentCards: 2, condaEnv: "torch" },
    { id: "", label: "Worker A", role: "worker", remotePath: "/srv/other", condaEnv: "" },
  ]);
  assert.strictEqual(sandbox.targetLocations(targets), first);
  assert.strictEqual(sandbox.targetLocations(first), first);
  assert.deepEqual({ unique: sandbox.uniqueCalls, path: sandbox.pathCalls }, counts);

  const replacement = targets.map((target) => ({ ...target }));
  assert.notStrictEqual(sandbox.targetLocations(replacement), first);
  assert.ok(sandbox.pathCalls > counts.path);
  const empty = [];
  assert.strictEqual(sandbox.targetLocations(empty), sandbox.targetLocations(empty));
});

test("single and batch Plan confirmations keep path roles and section order", () => {
  const sandbox = loadSummaries();
  const plan = {
    planFile: "experiments/plans/demo.yaml",
    baseConfig: "configs/demo.yaml",
    mode: "train_test",
    cases: [{ id: "base" }, { id: "improved" }],
    seeds: [1, 2],
    outputCandidates: ["metrics.csv"],
    trainCommand: "python train.py",
    testCommand: "python test.py",
  };
  const targets = [
    { label: "Worker A", role: "worker", remotePath: "/srv/demo", gpuMaxConcurrentCards: 2, allowedGpuIds: ["0", "1"], condaEnv: "torch" },
    { label: "Hub", role: "hub", remotePath: "/srv/hub" },
  ];
  const detail = sandbox.confirmOne("runPlan", plan, targets);
  const ordered = [
    "正式运行",
    "Plan：experiments/plans/demo.yaml",
    "模式：训练并评估",
    "任务规模：2 个实验项 × 2 个随机种子 = 4 个任务",
    "配置：configs/demo.yaml",
    "实际执行命令：",
    "训练：python train.py",
    "评估：python test.py",
    "预期输出（Plan）：metrics.csv",
    "Worker A · /srv/demo/metrics.csv",
    "Worker A · 占卡上限 2 · torch",
    "  /srv/demo",
    "核验代码指纹",
  ];
  let previous = -1;
  for (const value of ordered) {
    const index = detail.indexOf(value);
    assert.ok(index > previous, value);
    previous = index;
  }
  assert.doesNotMatch(detail, /Hub|\/srv\/hub|个并发任务|至少排队/);

  const batch = sandbox.confirmBatch([plan], targets);
  assert.match(batch, /运行所选计划 · 1 个 PLAN/);
  assert.match(sandbox.confirmBatch([plan], targets, true), /运行全部计划/);
  assert.match(batch, /experiments\/plans\/demo\.yaml\n模式：训练并评估/);
  assert.match(batch, /Worker A · \/srv\/demo\/metrics\.csv/);
  assert.doesNotMatch(batch, /Hub|\/srv\/hub|个并发任务|至少排队/);
  assert.equal(sandbox.planRunOutputLocationSummaryCache.get(plan).size, 2);
  const normalizedTargets = sandbox.planRunTargetLocationsCache.get(targets);
  assert.strictEqual(sandbox.planRunTargetLocationsCache.get(normalizedTargets), normalizedTargets);
  assert.match(extension, /const planRunOutputLocationSummaryCache = new WeakMap\(\)/);
  assert.match(extension, /const planRunTargetLocationsCache = new WeakMap\(\)/);
});

test("a validation Worker does not hide another sync target or turn a paused card limit into unlimited", () => {
  const sandbox = loadSummaries();
  const start = extension.indexOf("    planRunRemoteTargets(body) {");
  const end = extension.indexOf("    assertExecutionWorkersReady(", start);
  assert.ok(start >= 0 && end > start);
  const host = vm.runInNewContext("({" + extension.slice(start, end) + "})", {
    effectiveWorkerCondaEnv: config => config.condaEnv,
  });
  host.setupConfig = {};
  host.assertTopologyReady = () => ({ valid: true });
  host.enabledWorkerConfigs = () => [
    { id: "a", gpuMaxConcurrentCards: 0, maxConcurrentGpus: "auto", condaEnv: "/env/a" },
    { id: "b", gpuMaxConcurrentCards: 0, maxConcurrentGpus: 4, condaEnv: "/env/b" },
  ];
  host.workerCodeSyncTargets = () => [{ id: "a", remotePath: "/srv/a" }, { id: "b", remotePath: "/srv/b" }];
  const targets = host.planRunRemoteTargets({ schedulerOwnerWorkerId: "a", selectedWorkerIds: ["a"] });
  const plan = {
    planFile: "plans/single.yaml", command: "python train.py --seed {matrix.seed}", schedulerOwnerWorkerId: "a",
    text: "plan_id: single\nname: example\nmatrix:\n  seed: [42]\ncommand: python train.py --seed {matrix.seed}\n"
      + "working_dir: scripts\noutput_dir: runs/{matrix.seed}\noutputs: ['report/{matrix.seed}.txt']\n",
  };
  for (const detail of [sandbox.confirmOne("runPlan", plan, targets), sandbox.confirmBatch([plan], targets)]) {
    assert.match(detail, /预检 Worker：a/);
    assert.match(detail, /a · 占卡上限 0（暂停新任务） · \/env\/a/);
    assert.match(detail, /b · 占卡上限 0（暂停新任务） · \/env\/b/);
    assert.match(detail, /仅在本机排队/);
    assert.match(detail, /本机预览 · 1 个任务 · seed=42/);
    assert.match(detail, /命令预览：python train\.py --seed 42/);
    assert.match(detail, /工作目录：scripts/);
    assert.match(detail, /\/srv\/a\/runs\/42/);
    assert.match(detail, /\/srv\/b\/report\/42\.txt/);
    assert.doesNotMatch(detail, /占卡上限 全部|静态配置容量|待校验|独立调度完整|手动调度|\{matrix\.seed\}|已验证/);
  }
  assert.match(plan.command, /\{matrix\.seed\}/);
});

test("matrix templates, overrides and failed local previews stay distinct from checked jobs", () => {
  const sandbox = loadSummaries();
  const targets = [{ id: "a", remotePath: "/srv/a", gpuMaxConcurrentCards: 0 }, { id: "b", remotePath: "/srv/b" }];
  const plan = { command: "echo {matrix.seed}", outputDir: "runs/{matrix.seed}", planFile: "plans/multi.yaml",
    text: "plan_id: multi\nname: example\ncommand: echo {matrix.seed}\noutput_dir: runs/{matrix.seed}\n"
      + "matrix:\n  seed: [42, 43]\nworker: b\ngpu: 0\nenvironment: /env/special\n" };
  const detail = sandbox.confirmOne("runPlan", plan, targets);
  assert.match(detail, /2 个任务 · seed=42, 43/);
  assert.match(detail, /PLAN 指定：Worker b · GPU 0 · 环境 \/env\/special/);
  assert.match(detail, /命令模板：echo \{matrix\.seed\}/);
  assert.match(detail, /b · 占卡上限 不限/);
  assert.match(detail, /\/srv\/b\/runs\/\{matrix\.seed\}/);
  assert.doesNotMatch(detail, /仅在本机排队|\/srv\/a\/runs|实际执行命令/);
  const missing = sandbox.confirmOne("runPlan", { ...plan, metadataTruncated: true, jobCount: 12 }, targets);
  assert.match(missing, /组合数待校验 · 本机预览内容不完整/);
  assert.doesNotMatch(missing, /12 个任务|命令预览/);
  const invalid = sandbox.confirmOne("runPlan", { ...plan, text: plan.text.replace("[42, 43]", "[]") }, targets);
  assert.match(invalid, /组合数待校验 · PLAN_MATRIX_INVALID/);
});
