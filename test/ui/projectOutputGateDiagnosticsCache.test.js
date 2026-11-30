const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { readSource } = require("../_helpers/sourceReader");

const panel = readSource("src/ui/PanelHtml.ts");

function loadDiagnostics() {
  const start = panel.indexOf("function projectOutputGateDiagnostics(");
  assert.ok(start >= 0);
  const body = panel.indexOf("{", start);
  let depth = 0;
  for (let index = body; index < panel.length; index += 1) {
    if (panel[index] === "{") depth += 1;
    if (panel[index] === "}" && --depth === 0) {
      const context = vm.createContext({ asArray: value => Array.isArray(value) ? value : [] });
      vm.runInContext(panel.slice(start, index + 1) + "\nthis.diagnostics = projectOutputGateDiagnostics;", context);
      return context.diagnostics;
    }
  }
  throw new Error("unterminated projectOutputGateDiagnostics");
}

test("PLAN declaration readiness does not require an adapter or result preview", () => {
  const diagnostics = loadDiagnostics();
  const result = diagnostics({}, {}, { planContractOk: true, command: "python run.py", outputDir: "work_dirs/demo" });
  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(result.missing), []);
  assert.equal(result.rows.length, 1);
});

test("missing or invalid PLAN declaration remains visible", () => {
  const diagnostics = loadDiagnostics();
  const absent = diagnostics({}, {}, undefined);
  assert.equal(absent.ok, false);
  assert.deepEqual(Array.from(absent.missing), ["PLAN 声明"]);
  const invalid = diagnostics({}, {}, { planContractOk: false, planContractMissing: ["command", "output_dir"] });
  assert.equal(invalid.ok, false);
  assert.deepEqual(Array.from(invalid.missing), ["command", "output_dir"]);
});
