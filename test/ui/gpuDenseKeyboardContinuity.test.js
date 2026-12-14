const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../../src/ui/PanelHtml.legacy.ts"), "utf8");
const first = source.indexOf("    function gpuDenseBodyFocusKey(");
const last = source.indexOf("    function gpuShortName(", first);
assert.ok(first >= 0 && last > first, "GPU control helpers must remain in the webview");
const helpers = source.slice(first, last);

test("GPU refresh restores only the same still-present control, and never steals external focus", () => {
  const document = { body: {} };
  const context = vm.createContext({ document });
  vm.runInContext(helpers, context);
  const node = (rowKey, controlKey, value = rowKey, extra = {}) => ({
    closest: () => ({ getAttribute: name => name === "data-row-key" ? rowKey : null }),
    getAttribute: name => name === controlKey ? value : null,
    hasAttribute: name => name === controlKey,
    focus() { document.activeElement = this; },
    ...extra,
  });
  const before = node("nwpu2::0", "data-gpu-compare");
  const match = node("nwpu2::0", "data-gpu-compare", "nwpu2::0", {
    focus(options) {
      assert.equal(options.preventScroll, true);
      document.activeElement = this;
    },
  });
  const otherWorker = node("nwpu3::0", "data-gpu-compare");
  const otherCard = node("nwpu2::1", "data-gpu-compare");
  const otherControl = node("nwpu2::0", "data-expand-key");
  const outside = {};
  let nodes = [before];
  const body = { contains: item => nodes.includes(item), querySelectorAll: () => nodes };
  document.activeElement = before;
  const update = (next, nextFocus = document.body) => () => {
    nodes = next;
    document.activeElement = nextFocus;
    return true;
  };
  const apply = updateBody => context.gpuDensePreserveFocus(body, "button, input", context.gpuDenseBodyFocusKey, updateBody);
  assert.equal(apply(update([otherWorker, otherCard, otherControl, match])), true);
  assert.equal(document.activeElement, match);
  assert.equal(apply(update([otherWorker, otherCard, otherControl])), true);
  assert.equal(document.activeElement, document.body, "do not substitute a different GPU or a different control");

  nodes = [before];
  document.activeElement = outside;
  assert.equal(apply(update([match], outside)), true);
  assert.equal(document.activeElement, outside, "an existing external focus is untouched");

  nodes = [before];
  document.activeElement = before;
  assert.equal(apply(update([match], outside)), true);
  assert.equal(document.activeElement, outside, "do not override a focus change caused by replacement");

  const canvas = node("nwpu2::0", "data-chart-kind", "gpu");
  nodes = [canvas];
  document.activeElement = canvas;
  assert.equal(apply(update([canvas])), true);
  assert.equal(document.activeElement, canvas, "moving and reinserting the same canvas can blur it");
  assert.equal(apply(update([canvas], outside)), true);
  assert.equal(document.activeElement, outside, "reattaching the canvas must not steal replacement focus");
});

test("GPU sort has a native button and one delegated activation after repeated renders", () => {
  assert.match(source, /<button type="button" class="gpuDenseSortButton" data-gpu-sort-key="/);
  assert.match(source, /aria-sort="[^"]*"/);
  const clicks = [];
  const cell = { getAttribute: () => "gpu" };
  const target = { closest: selector => selector === ".colResizer" ? null : cell };
  const handle = { closest: selector => selector === ".colResizer" ? handle : cell };
  const head = { dataset: {}, contains: node => node === cell, addEventListener(kind, listener) {
    assert.equal(kind, "click");
    clicks.push(listener);
  } };
  const state = { sorts: [{ key: "gpu", dir: "asc" }] };
  let saves = 0, renders = 0;
  const context = vm.createContext({
    gpuDenseState: state,
    lastState: {},
    gpuDenseSavePersist() { saves += 1; },
    renderGpuSection() { renders += 1; context.bindGpuDenseSorting(head); },
  });
  vm.runInContext(helpers, context);
  for (let frame = 0; frame < 3; frame++) context.bindGpuDenseSorting(head);
  assert.equal(clicks.length, 1);
  clicks[0]({ target, detail: 0 });
  assert.equal(state.sorts[0].dir, "desc");
  assert.equal(saves, 1);
  clicks[0]({ target, detail: 1 });
  assert.equal(state.sorts[0].dir, "asc");
  assert.equal(saves, 2);
  assert.equal(renders, 2);
  clicks[0]({ target: handle, detail: 1 });
  assert.equal(saves, 2, "drag handle cannot start a sort");
  assert.match(source, /if \(headChanged\) headEl\.querySelectorAll\("\.colResizer"\)[\s\S]{0,180}"mousedown"/);
});
