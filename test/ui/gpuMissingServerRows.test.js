const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const ts = require("typescript");
require("../_helpers/registerTsRequire");
const { renderPanelHtml } = require("../../src/ui/PanelHtml.ts");

const browserSource = fs.readFileSync(path.join(__dirname, "../features/panelRenderHealth.test.js"), "utf8");
const ast = ts.createSourceFile("browser.js", browserSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const node = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "fakeBrowser");
const fakeBrowser = vm.runInNewContext("(" + node.getText(ast) + ")", { assert });
function browser() {
  const result = fakeBrowser();
  const createElement = result.document.createElement;
  result.document.createElement = tag => {
    const element = createElement(tag);
    Object.defineProperty(element, "childNodes", { get: () => [{ sourceHtml: element.innerHTML }] });
    return element;
  };
  for (const id of ["gpuHistoryOverview", "gpuDenseBody"]) {
    const element = result.element(id);
    element.replaceChildren = (...nodes) => { element.innerHTML = nodes.map(node => node.sourceHtml || "").join(""); };
  }
  const script = [...renderPanelHtml().matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map(match => match[1]).find(script => script.includes('window.addEventListener("message"'));
  vm.runInNewContext(script, result.context);
  result.render = state => result.context.renderGpuSection(state);
  return result;
}
const workers = ["nwpu3", "nwpu2", "nwpu5"].map(id => ({ id, displayName: id.toUpperCase(), enabled: true }));
const row = index => ({ index, name: "3090", memoryUsedMb: 7, memoryTotalMb: 24576, utilizationPercent: 0 });
const state = { setup: { workerTunnels: workers }, gpu: { nwpu3: [], nwpu2: [row(0), row(1), row(2)], nwpu5: [row(0), row(1)] } };

test("GPU resize survives refresh, persists once on release or blur and stays in its project and Worker", () => {
  const b = browser(), saved = new Map(), writes = [];
  b.context.window.localStorage = {
    getItem: key => saved.get(key) ?? null,
    setItem(key, value) { saved.set(key, value); writes.push([key, JSON.parse(value).gpu]); },
  };
  const handle = b.element("resizeGpu");
  handle.getAttribute = () => "gpu";
  b.element("gpuDenseHead").querySelectorAll = selector => selector === ".colResizer" ? [handle] : [];
  const render = (root = "one", worker = "nwpu2") => {
    b.element("gpuWorkerSelect").value = worker;
    b.render({ ...state, workspace: { root } });
  };
  const fire = (listeners, name, event) => {
    for (const handler of [...(listeners.get(name) || [])]) handler(event);
  };
  const start = () => fire(handle.listeners, "mousedown", { button: 0, clientX: 0, preventDefault() {}, stopPropagation() {} });
  const move = clientX => fire(b.documentListeners, "mousemove", { buttons: 1, clientX });
  const up = () => fire(b.documentListeners, "mouseup", {});
  const width = () => parseFloat(b.element("gpuDenseTable").style.minWidth);
  render();
  const initial = width();
  start(); move(10); move(20);
  assert.equal(width(), initial + 20);
  render();
  assert.equal(width(), initial + 20);
  assert.deepEqual(writes, []);
  up(); up();
  assert.equal(writes.length, 1);
  start(); move(15); fire(b.windowListeners, "blur", {}); up();
  assert.equal(writes.length, 2);
  assert.equal(writes[1][1], writes[0][1] + 15);
  start(); up();
  for (const [project, worker] of [["one", "nwpu5"], ["two", "nwpu2"]]) {
    start(); move(12); render(project, worker); move(7); up();
    assert.equal(width(), initial);
    render();
    assert.equal(width(), initial + 35);
  }
  assert.equal(writes.length, 2);
  b.context.sectionIsCollapsed = () => false;
  b.context.panelSectionShouldRenderNow = () => true;
  const refresh = (root, revision) => b.context.renderSectionIfVisible({
    ...state, workspace: { root }, sectionRevisions: { gpu: revision }
  }, "gpu");
  refresh("one", 1);
  refresh("one", 2);
  start(); move(10);
  refresh("two", 2);
  assert.equal(width(), initial);
  up();
  assert.equal(writes.length, 2);
  start(); move(12); up();
  assert.equal(writes[2][0], 'gpuDense.colWidths.["two","nwpu2"]');
  refresh("one", 3);
  assert.equal(width(), initial + 35);
  refresh("two", 4);
  assert.equal(width(), initial + 12);
});

test("an enabled server with no initial GPU data stays visible and is not counted as free GPU", () => {
  const b = browser();
  b.render(state);
  assert.match(b.element("gpuDenseBody").innerHTML, /NWPU3/);
  assert.match(b.element("gpuDenseBody").innerHTML, /暂未收到 GPU 数据/);
  assert.match(b.element("gpuSummary").innerHTML, /GPU 5/);
  assert.match(b.element("gpuSummary").innerHTML, /空闲 5/);
  b.render({ ...state, gpu: { ...state.gpu, nwpu3: [row(0), row(1), row(2), row(3)] } });
  assert.doesNotMatch(b.element("gpuDenseBody").innerHTML, /暂未收到 GPU 数据/);
  assert.match(b.element("gpuSummary").innerHTML, /GPU 9/);
});

test("configured servers without a GPU map entry are visible; disabled servers are excluded", () => {
  const b = browser();
  b.render({ ...state, setup: { workerTunnels: workers.map(w => ({ ...w, enabled: w.id !== "nwpu5" })) }, gpu: { nwpu2: state.gpu.nwpu2 } });
  assert.match(b.element("gpuDenseBody").innerHTML, /NWPU3/);
  assert.doesNotMatch(b.element("gpuDenseBody").innerHTML, /NWPU5/);
});

test("cached GPU rows are clearly marked stale in the dense table", () => {
  const b = browser();
  b.render({ ...state, gpu: { ...state.gpu, nwpu3: [row(0)] } });
  b.render(state);
  assert.match(b.element("gpuDenseBody").innerHTML, /数据陈旧/);
});

test("GPU sampler errors show the affected server and escaped original reason", () => {
  const b = browser();
  b.render({ ...state, gpu: { ...state.gpu, nwpu3: { gpus: [], status: "degraded", message: "driver <unavailable>" } } });
  assert.match(b.element("gpuDenseBody").innerHTML, /NWPU3/);
  assert.match(b.element("gpuDenseBody").innerHTML, /GPU 采样失败：driver &lt;unavailable&gt;/);
  assert.match(b.element("gpuSummary").innerHTML, /GPU 5/);
});

test("a sampler failure after a successful sample keeps cached rows stale and exposes the current error", () => {
  const b = browser();
  b.render({ ...state, gpu: { ...state.gpu, nwpu3: [row(0)] } });
  b.render({ ...state, gpu: { ...state.gpu, nwpu3: { gpus: [], status: "degraded", message: "device <unavailable>" } } });
  assert.match(b.element("gpuDenseBody").innerHTML, /数据陈旧/);
  assert.match(b.element("gpuDenseBody").innerHTML, /采样失败/);
  assert.match(b.element("gpuDenseBody").innerHTML, /device &lt;unavailable&gt;/);
});
