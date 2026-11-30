const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readSource } = require("../_helpers/sourceReader");
const ts = require("typescript");
require("../_helpers/registerTsRequire");
const Results = require("../../src/features/Results.legacy.ts");

const extension = readSource("src/extension.ts");

test("local result previews select CSV format from actual columns", async () => {
  const files = {
    "wide.csv": "dataset,method,seed,AP,macro_f1\nsynthetic,a,42,0.11,0.22\nsynthetic,b,42,0.44,0.55\n",
    "long.csv": "dataset,method,metric,value\nsynthetic,a,AP,0.11\n",
    "empty.csv": "dataset,method\nsynthetic,a\n",
    "mixed.csv": "dataset,method,AP\nsynthetic,a,\nsynthetic,b,0.44\n",
    "result.json": '{"results":[{"dimensions":{"method":"a"},"metrics":{"AP":0.11}}]}',
    "mapped.csv": "dataset,method,measure,amount\nsynthetic,a,average_precision,0\n",
  };
  const source = ts.createSourceFile("extension.ts", extension, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let fn;
  function find(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === "previewLocalResultFiles") fn = node;
    else ts.forEachChild(node, find);
  }
  find(source);
  assert.ok(fn, "local preview function exists");
  const sandbox = { path, fs: { stat: async () => ({ size: 100 }) }, Results_1: Results,
    resultPreviewTargets: (values) => values, readUtf8Preview: async (file) => files[path.basename(file)],
    errorMessage: (error) => String(error.message || error), Date };
  vm.createContext(sandbox);
  vm.runInContext(`${fn.getText(source)}\nthis.preview = previewLocalResultFiles;`, sandbox);
  const rows = await sandbox.preview("fixture", Object.keys(files).filter((file) => file !== "mapped.csv"), { csvColumnMapping: { dataset: "dataset", method: "method", seed: "seed" } });
  assert.equal(rows[0].format, "wide_csv");
  assert.equal(rows[0].records, 2);
  assert.deepEqual(Array.from(rows[0].sampleMetrics).sort(), ["AP", "macro_f1"]);
  assert.equal(rows[1].format, "long_csv");
  assert.equal(rows[1].records, 1);
  assert.equal(rows[2].parseable, false);
  assert.equal(rows[3].parseable, true);
  assert.equal(rows[3].records, 1);
  assert.deepEqual(Array.from(rows[3].sampleMetrics), ["AP"]);
  assert.equal(rows[4].format, "json");
  assert.equal(rows[4].records, 1);
  const [mapped] = await sandbox.preview("fixture", ["mapped.csv"], {
    csvColumnMapping: { dataset: "dataset", method: "method", metric: "measure", value: "amount" },
    metricAliases: { average_precision: "AP" },
  });
  assert.equal(mapped.format, "long_csv");
  assert.equal(mapped.records, 1);
  assert.deepEqual(Array.from(mapped.sampleMetrics), ["AP"]);
  const config = { columnMapping: { dataset: "dataset", method: "method", metric: "measure", value: "amount" } };
  const preset = { ...Results.selectResultPreset("mapped.csv", undefined, files["mapped.csv"], config), metricAliases: { average_precision: "AP" } };
  assert.equal(Results.previewResultParse(files["mapped.csv"], "mapped.csv", preset, config).sampleMetrics.AP.value, 0);
});

function extractFunction(name) {
  const start = extension.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  const body = extension.indexOf("{", start);
  let depth = 0;
  for (let index = body; index < extension.length; index += 1) {
    if (extension[index] === "{") depth += 1;
    if (extension[index] === "}") depth -= 1;
    if (depth === 0) return extension.slice(start, index + 1);
  }
  throw new Error(`unterminated ${name}`);
}

function loadSuggestions() {
  const context = vm.createContext({
    EMPTY_PROJECT_ONBOARDING_SELECTION_PROJECT: Object.freeze({}),
    EMPTY_PROJECT_ONBOARDING_SELECTION_PLANS: Object.freeze([]),
    projectOnboardingSuggestionsForSelectionCache: null,
    resolvePlanFileFromPlanList: (plans, input, selected) => String(input || selected[0] || "").trim(),
    samePlanSelection: (left, right) => String(left || "").trim() === String(right || "").trim(),
  });
  vm.runInContext(extractFunction("projectOnboardingSuggestions") + "\n"
    + extractFunction("projectOnboardingSuggestionsForSelection")
    + "\nthis.check = projectOnboardingSuggestionsForSelection;", context);
  return context.check;
}

test("empty and unresolved PLAN selections give actionable guidance", () => {
  const check = loadSuggestions();
  const empty = check(undefined, undefined, "", "");
  assert.match(empty[0], /PLAN 目录/);
  assert.strictEqual(check(null, null, "", ""), empty);
  const plans = [{ planFile: "a.yaml" }, { planFile: "b.yaml" }];
  const unresolved = check({}, plans, "", "");
  assert.match(unresolved[0], /先明确选择/);
  assert.equal(check({}, plans, "a.yaml", "").length, 0);
});

test("selection and list changes invalidate current onboarding cache", () => {
  const check = loadSuggestions();
  const project = {};
  const plans = [{ planFile: "a.yaml" }, { planFile: "b.yaml" }];
  const first = check(project, plans, "a.yaml", "");
  assert.strictEqual(check(project, plans, "a.yaml", ""), first);
  const missing = check(project, plans, "missing.yaml", "");
  assert.match(missing[0], /先明确选择/);
  const changed = check(project, [...plans, { planFile: "missing.yaml" }], "missing.yaml", "");
  assert.equal(changed.length, 0);
  assert.notStrictEqual(changed, missing);
});

test("buildState retains selection-specific guidance", () => {
  const start = extension.indexOf("private buildState(");
  const buildState = extension.slice(start, extension.indexOf("\n    private ", start + 1));
  assert.match(buildState, /missingOnboarding: projectOnboardingSuggestionsForSelection\(/);
});
