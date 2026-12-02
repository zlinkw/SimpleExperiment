const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
require("../_helpers/registerTsRequire");
const { renderPanelHtml } = require("../../src/ui/PanelHtml.ts");
function extract(file, name, globals) {
  const text = fs.readFileSync(path.join(__dirname, file), "utf8"), tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const item = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name); assert.ok(item);
  return vm.runInNewContext("(" + item.getText(tree) + ")", globals);
}
const fakeBrowser = extract("../features/panelRenderHealth.test.js", "fakeBrowser", { assert });
const browser = extract("gpuMissingServerRows.test.js", "browser", { fakeBrowser, vm, renderPanelHtml });

test("GPU panel filters and sorts the selected Worker by actual free memory", () => {
  const b = browser(), workers = ["a", "b"].map(id => ({ id, displayName: id, enabled: true }));
  const state = { setup: { workerTunnels: workers }, gpu: { a: { source: "Worker telemetry", updatedAt: "sample-a", gpus: [
    { index: 0, memoryUsedMb: 80, memoryTotalMb: 100, processes: [{ submittedByThisClient: true, submittedJobCommandId: "project-job" }, { jobCommandId: "external" }] },
    { index: 1, memoryUsedMb: 10, memoryTotalMb: 100, processes: [] }] }, b: [] } };
  b.render(state); b.element("gpuMinFreeMb").value = "10"; b.render(state);
  const html = b.element("gpuDenseBody").innerHTML;
  assert.ok(html.indexOf("GPU 1") < html.indexOf("GPU 0")); assert.match(html, /可用 90 MB/); assert.match(html, /sample-a/); assert.match(html, /project-job/); assert.doesNotMatch(html, /external/);
  b.element("gpuMinFreeMb").value = "101"; b.render(state); assert.match(b.element("gpuDenseBody").innerHTML, /没有符合最低可用显存/); assert.match(b.element("gpuDenseBody").innerHTML, /暂未收到 GPU 数据/);
});

test("GPU expanded row exposes exact Worker, card and requested time interval", () => {
  const b = browser(), state = { setup: { workerTunnels: [{ id: "w", enabled: true }] }, gpu: { w: [{ index: 0, memoryUsedMb: 5, memoryTotalMb: 10 }] } };
  b.render(state); b.context.gpuDenseState.expandedKey = "w::0"; b.render(state);
  const html = b.element("gpuDenseBody").innerHTML;
  assert.match(html, /data-gpu-range-server="w"/); assert.match(html, /data-gpu-range-id="0"/); assert.match(html, /data-gpu-range-start/); assert.match(html, /data-gpu-range-end/);
  const scope = { querySelector: selector => ({ value: selector.includes("start") ? "2026-01-01T00:00" : "2026-01-01T01:00" }) };
  const button = { dataset: { gpuRangeServer: "w", gpuRangeId: "0" }, closest: () => scope };
  const handler = [...b.documentListeners.get("click")].find(fn => String(fn).includes("data-gpu-range-server")); assert.ok(handler);
  handler({ target: { closest: () => button } });
  const message = b.sent.at(-1); assert.equal(message.command, "loadGpuHistory"); assert.equal(message.serverId, "w"); assert.equal(message.gpuId, "0"); assert.equal(message.origin, "user"); assert.ok(message.end > message.start);
});


test("GPU summary, per Worker filtering and refresh use the same selected scope", () => {
  const b = browser(), state = { setup: { workerTunnels: [{ id: "a", enabled: true }, { id: "b", enabled: true }] }, gpu: {
    a: [{ index: 0, memoryTotalMb: 100, memoryUsedMb: 10, utilizationPercent: 0 }, { index: 1, memoryTotalMb: 100, memoryUsedMb: 80, utilizationPercent: 0 }],
    b: [{ index: 0, memoryTotalMb: 100, memoryUsedMb: 95, utilizationPercent: 0 }] } };
  b.render(state); b.element("gpuMinFreeMb").value = "50"; b.render(state);
  assert.match(b.element("gpuSummary").innerHTML, /GPU 1/);
  assert.match(b.element("gpuDenseBody").innerHTML, /data-server-id="b"[^]*没有符合最低可用显存/);
  b.element("gpuWorkerSelect").value = "a"; b.render(state);
  assert.match(b.element("gpuSummary").innerHTML, /服务器 1/); assert.match(b.element("gpuSummary").innerHTML, /GPU 1/);
  assert.equal(b.context.payloadFromButton({ dataset: { command: "manualGpuSnapshot" } }).workerId, "a");
  b.element("gpuWorkerSelect").value = "b"; b.render(state);
  assert.match(b.element("gpuSummary").innerHTML, /GPU 0/); assert.match(b.element("gpuDenseBody").innerHTML, /没有符合最低可用显存/);
});

test("history count separates actual samples and imputed points", () => {
  const b = browser();
  const stats = b.context.gpuHistorySeriesStats([{ customWindow: true, points: [{ bucketEpoch: 10 }, { bucketEpoch: 20, imputed: true }, { bucketEpoch: 30 }] }]);
  assert.equal(stats.pointCount, 2); assert.equal(stats.imputedCount, 1); assert.equal(stats.min, 10); assert.equal(stats.max, 30);
});
