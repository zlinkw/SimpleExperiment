const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { readSource } = require("../_helpers/sourceReader");

const panel = readSource("src/ui/PanelHtml.ts");
const extension = readSource("src/extension.ts");

function extract(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  const body = source.indexOf("{", start);
  let depth = 0;
  for (let index = body; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`unterminated ${name}`);
}

function helpers() {
  const context = vm.createContext({
    PLAN_FILE_EQUIVALENCE_CACHE_LIMIT: 128,
    EMPTY_PLAN_FILE_EQUIVALENCE_ENTRY: { keys: [], keySet: new Set() },
    planFileEquivalenceCache: new Map(),
    uniqueText: values => [...new Set(values.filter(Boolean))],
  });
  vm.runInContext(["normalizePlanSelectionKey", "planFileEquivalenceEntry", "samePlanSelection", "planArchiveUiReadiness"]
    .map(name => extract(panel, name)).join("\n") + "\nthis.api = { samePlanSelection, planArchiveUiReadiness };", context);
  return context.api;
}

test("PLAN identity distinguishes qualified paths while accepting unambiguous aliases", () => {
  const { samePlanSelection } = helpers();
  assert.equal(samePlanSelection("experiments/plans/demo.yaml", "demo"), true);
  assert.equal(samePlanSelection("plans/demo.yml", "demo.yaml"), true);
  assert.equal(samePlanSelection("experiments/plans/comparison/a.yaml", "experiments/plans/tuning/a.yaml"), false);
  assert.equal(samePlanSelection("", ""), false);
});

test("archive selection requires a PLAN without requiring scientific results", () => {
  const { planArchiveUiReadiness } = helpers();
  assert.equal(planArchiveUiReadiness({}, "").ready, false);
  assert.match(planArchiveUiReadiness({}, "").reason, /选择 PLAN/);
  for (const state of [{}, { resultsSummary: { results: [] } }, { __tasks: [{ status: "running" }] }]) {
    const readiness = planArchiveUiReadiness(state, "experiments/plans/demo.yaml");
    assert.equal(readiness.ready, true);
    assert.match(readiness.reason, /活动或未知任务不会移动原文件/);
  }
});

test("archive backend keeps terminal task gate and panel exposes the selected PLAN", () => {
  const context = vm.createContext({
    SCHEDULER_TERMINAL_STATUSES: new Set(["failed", "stalled", "stopped", "cancelled", "canceled", "completed", "done", "archived", "error", "deleted"]),
  });
  vm.runInContext(extract(extension, "schedulerStatusToken") + "\n" + extract(extension, "schedulerStatusTerminal")
    + "\nthis.terminal = schedulerStatusTerminal;", context);
  for (const status of ["completed", "normal_completed", "failed", "stopped", "cancelled", "error"])
    assert.equal(context.terminal(status), true, status);
  assert.equal(context.terminal("running"), false);
  assert.match(extension, /const active = matching\.filter\(\(row\) => !schedulerStatusTerminal\(row\.status \|\| row\.state \|\| ""\)\)/);
  assert.match(panel, /const archiveReadiness = planArchiveUiReadiness\(state, file\)/);
  assert.match(panel, /taskMetric\("归档", archiveReadiness\.reason\)/);
});
