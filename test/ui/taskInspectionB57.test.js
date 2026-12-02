const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
require("../_helpers/registerTsRequire");
const { renderPanelHtml } = require("../../src/ui/PanelHtml.ts");
function extract(file, name, globals) { const source = fs.readFileSync(path.join(__dirname, file), "utf8"), tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS); const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name); assert.ok(node); return vm.runInNewContext("(" + node.getText(tree) + ")", globals); }
const fakeBrowser = extract("../features/panelRenderHealth.test.js", "fakeBrowser", { assert });
const browser = extract("gpuMissingServerRows.test.js", "browser", { fakeBrowser, vm, renderPanelHtml });
test("panel queries the selected Worker, shows progress and rejects a stale selection response", () => {
  const b = browser(), state = { workspace: { root: "a" }, setup: { workerTunnels: [{ id: "a", enabled: true }, { id: "b", enabled: true }] } };
  b.context.renderTaskInspectionControls(state); b.element("taskInspectWorker").value = "a";
  [...b.element("taskInspectRefresh").listeners.get("click")][0](); const request = b.sent.at(-1); assert.equal(request.command, "inspectTaskStatus"); assert.equal(request.workerId, "a");
  const task = { workflowId: "wf", planFile: "a.yaml", commandId: "task-a", workerId: "a", index: 0, status: "pending", queryState: "local_intent", waitReason: "GPU busy", lastObservedAt: "sample-time" };
  b.context.handleIncomingWebviewMessage({ type: "taskInspectionResult", requestId: request.requestId, result: { queriedAt: "now", queryComplete: true,
    workflowProgress: [{ workflowId: "wf", planFile: "a.yaml", scope: "worker", total: 1, completed: 0, failed: 0, unfinished: 1, unknown: 0, unfinishedTasks: [task] }], jobLifecycle: [task] } });
  assert.match(b.element("taskInspectResult").innerHTML, /未结束 1/); assert.match(b.element("taskInspectResult").innerHTML, /GPU busy/); assert.match(b.element("taskInspectResult").innerHTML, /sample-time/);
  [...b.element("taskInspectRefresh").listeners.get("click")][0](); const pending = b.sent.at(-1); b.element("taskInspectWorker").value = "b"; [...b.element("taskInspectWorker").listeners.get("change")][0]();
  b.context.handleIncomingWebviewMessage({ type: "taskInspectionResult", requestId: pending.requestId, result: { jobLifecycle: [task] } });
  assert.match(b.element("taskInspectResult").textContent, /范围已变化/);
});
