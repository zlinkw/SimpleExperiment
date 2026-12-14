const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
require("../_helpers/registerTsRequire");
const { renderPanelHtml } = require("../../src/ui/PanelHtml.ts");

// Reuse the browser and canvas fixtures used by the GPU workflow tests.
function fixture(file, name, context) {
  const source = fs.readFileSync(path.join(__dirname, file), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const fn = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  return vm.runInNewContext("(" + fn.getText(ast) + ")", context);
}
const fakeBrowser = fixture("../features/panelRenderHealth.test.js", "fakeBrowser", { assert });
const browser = fixture("gpuMissingServerRows.test.js", "browser", { fakeBrowser, vm, renderPanelHtml });
const processRow = {
  pid: 8754321, process_name: "fixture-worker", used_memory_mb: 65432,
  username: "fixture-user", commandLine: "fixture-command <private>",
  submittedByThisClient: true, submittedJobCommandId: "local-job",
};
const state = {
  setup: { workerTunnels: [{ id: "w", enabled: true }] },
  gpu: { w: [{ index: 0, memoryTotalMb: 96000, memoryUsedMb: 70000, processes: [processRow] }] },
};

test("expanded GPU rows display only the configured fields and retain project task links", () => {
  const b = browser();
  b.render(state);
  b.context.gpuDenseState.expandedKey = "w::0";
  function render(fields) {
    b.render({ ...state, gpuProcessFields: fields });
    return b.element("gpuDenseBody").innerHTML;
  }
  const defaults = render(undefined);
  assert.match(defaults, /8754321[\s\S]*fixture-worker[\s\S]*65432/);
  assert.doesNotMatch(defaults, /fixture-user|fixture-command|原始指令|所属用户/);
  const selected = render(["command", "user", "user", "invalid"]);
  assert.match(selected, /fixture-user[\s\S]*fixture-command &lt;private&gt;/);
  assert.doesNotMatch(selected, /8754321|fixture-worker|65432|<private>/);
  assert.equal(selected.match(/<th [^>]*>所属用户/g).length, 1);
  const empty = render([]);
  assert.doesNotMatch(empty, /8754321|fixture-worker|65432|fixture-user|fixture-command|processTable/);
  assert.match(empty, /data-gpu-task-command="local-job"/);
  assert.match(render(["pid"]), /8754321/);
});

test("the process name cannot reveal a command and the command never falls back to the name", () => {
  const b = browser();
  const gpu = b.context.normalizeGpuRow({ index: 0, processes: [
    { command: "only-command", pid: 0, memoryMb: 0 }, { name: "only-name" }
  ] });
  const render = fields => b.context.gpuProcessTable({ gpu, serverId: "w" }, { gpuProcessFields: fields });
  assert.doesNotMatch(render(["name"]), /only-command/);
  assert.doesNotMatch(render(["command"]), /only-name/);
  assert.match(render(["pid", "memoryMb"]), />0<\/td><td [^>]+>0<\/td>/);
  assert.doesNotMatch(b.context.renderGpuRow(gpu, {}, { serverId: "w" }), /only-command|only-name/);
});

test("collapsed GPU cards hide the toolbar until the controls are available", () => {
  assert.match(renderPanelHtml(), /\.section-card\.is-collapsed > \.section-head \.gpuDenseToolbar\s*\{\s*display:\s*none;/);
});

test("gear keeps a draft during refresh and saves an explicit empty selection once", () => {
  const b = browser();
  const picker = b.element("gpuProcessPicker");
  const inputs = ["pid", "name", "memoryMb", "user", "command"].map(gpuProcessField => ({ dataset: { gpuProcessField } }));
  picker.querySelectorAll = selector => selector.endsWith(":checked") ? inputs.filter(input => input.checked) : inputs;
  b.render(state);
  assert.match(picker.innerHTML, /type="checkbox" data-gpu-process-field="user"/);
  assert.deepEqual(inputs.map(input => input.checked), [true, true, true, false, false]);
  inputs.forEach(input => { input.checked = false; });
  b.render({ ...state, gpuProcessFields: ["pid", "name", "memoryMb"] });
  const handlers = [...b.documentListeners.get("click")].filter(fn => String(fn).includes("#gpuProcessSave"));
  assert.equal(handlers.length, 1);
  const save = () => handlers[0]({ target: { closest: selector => selector === "#gpuProcessSave" } });
  save();
  const msg = b.sent.at(-1);
  assert.equal(msg.command, "setGpuProcessFields");
  assert.deepEqual([...msg.fields], []);
  assert.equal(msg.documentGeneration, "doc-17");
  b.render({ ...state, gpuProcessFields: ["user"] });
  assert.deepEqual(inputs.map(input => input.checked), [false, false, false, true, false]);
  inputs[0].checked = true;
  save();
  assert.deepEqual([...b.sent.at(-1).fields], ["pid", "user"]);
});

test("a newly received field restriction removes stale cells before deferred GPU rendering", () => {
  const b = browser();
  const body = b.element("gpuDenseBody");
  body.dataset.htmlSig = "old";
  const removed = [];
  body.querySelectorAll = selector => selector === "[data-gpu-process-cell]"
    ? ["pid", "user", "command"].map(key => ({ dataset: { gpuProcessCell: key }, remove() { removed.push(key); } }))
    : [];
  b.context.handleIncomingWebviewMessage({ type: "state", seq: 1, state: { gpuProcessFields: ["pid"] } });
  assert.deepEqual(removed, ["user", "command"]);
  assert.equal(body.dataset.htmlSig, undefined);
});
