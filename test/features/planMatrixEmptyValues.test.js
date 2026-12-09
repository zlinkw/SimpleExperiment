const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");
const { parseDocument, LineCounter, isMap, isSeq, isScalar } = require("yaml");
require('../_helpers/registerTsRequire');
const {planYamlTags}=require('../../src/core/PlanYaml.ts');
const text = fs.readFileSync(path.join(__dirname, "../../src/mcp/query/Plans.ts"), "utf8");
const tree = ts.createSourceFile("plan.ts", text, ts.ScriptTarget.ES2022, true);
const nodes = ["planMatrix", "readPlanMatrix", "parsePlanMatrix"].map(name => tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name).getText(tree).replace(/^export /, ""));
const code = ts.transpileModule(`${nodes.join("\n")}\nplanMatrix`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

test("empty declared axes are rejected and absent matrix has one combination", () => {
  let yaml, output;
  const run = vm.runInNewContext(code, { parseDocument, planYamlTags, LineCounter, isMap, isSeq, isScalar, Map, path, queryContext: () => ({ root: "synthetic" }),
    businessError: message => Error(message), fs: { existsSync: () => true, readFileSync: () => yaml }, emit: value => { output = value; } });
  for (const text of [
    "command: run\nmatrix: {seed: []}\n",
    "command: run\nmatrix:\n  variant: # explanation\n    # more\n    []\n",
  ]) {
    yaml = text; assert.throws(() => run("plan.yaml"), /PLAN_MATRIX_INVALID/, text);
  }
  yaml = "command: run\nmatrix: {seed: [0, 1]}\n";
  assert.equal(run("plan.yaml"), 0);
  assert.equal(output.count, 2);
  yaml = "command: run\nworking_dir: .\nmatrix: {path: [., .5, 1., .nan]}\n";
  assert.equal(run("plan.yaml"), 0);
  assert.equal(output.combinations[0].path, ".");
  assert.equal(output.combinations[1].path, 0.5);
  assert.equal(output.combinations[2].path, 1);
  assert.equal(output.combinations[3].path.value, "nan");
  yaml = "command: run\n";
  assert.equal(run("plan.yaml"), 0); assert.equal(output.count, 1);
  yaml = "command: run\nmatrix: {}\n";
  assert.equal(run("plan.yaml"), 0); assert.equal(output.count, 1);
  yaml = "cases: [a]\nseeds: [1]\n";
  assert.throws(() => run("plan.yaml"), /PLAN_FORMAT_UNSUPPORTED/);
});
