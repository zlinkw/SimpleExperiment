const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readSource } = require("../_helpers/sourceReader");

const root = path.resolve(__dirname, "..", "..");

test("operation list and run progress keep distinct resource-tree selections with real targets", () => {
  const vm = require("node:vm");
  const panelFunction = require("../_helpers/panelFunction");
  const { renderPanelHtml } = require("../../dist/ui/PanelHtml.js");
  const context = { treeObjectItem: (section, label, _status, _tone, _title, anchor) => ({ section, label, anchor }) };
  vm.createContext(context);
  vm.runInContext(panelFunction("executionTreeObjects"), context);
  const nodes = context.executionTreeObjects();
  const operations = nodes.find((node) => node.label === "操作列表");
  const progress = nodes.find((node) => node.label === "运行进度");
  assert.notEqual(operations.anchor, progress.anchor);
  const html = renderPanelHtml();
  for (const node of [operations, progress]) assert.ok(html.includes(`data-anchor="${node.anchor}"`), node.label);
  assert.ok(html.includes('id="operationList" data-anchor="' + operations.anchor + '"'));
  assert.ok(html.includes('data-anchor="' + progress.anchor + '"><div id="executionPlanList"'));
});

test("result workflow keeps ordinary artifacts available and refuses retired collection", async () => {
  const extension = readSource("src/extension.ts");
  for (const action of ["parse-results", "refresh-results"]) {
    assert.match(extension, new RegExp(action));
  }
  assert.match(extension, /getResultsSummary/);
  assert.match(extension, /state\.resultSummaryDirtyKey/);
  const realtimeRefreshBlock = extension.match(/scheduleResultsSummaryRefreshFromRealtime\(state\)[\s\S]*?scheduleResultsSummaryBudgetRetryFromRealtime/)?.[0] || "";
  assert.match(realtimeRefreshBlock, /void state/);
  assert.doesNotMatch(realtimeRefreshBlock, /getResultsSummary|scheduleResultsSummaryTimer/);
  const manualRefreshBlock = extension.match(/async refreshResultsSummary\(planHint = "", manualRetry = false\)[\s\S]*?scheduleResultsSummaryRefreshFromRealtime/)?.[0] || "";
  assert.match(manualRefreshBlock, /resultCollectionHost\(this\)\.update\(\)/);
  const collector = fs.readFileSync(path.join(root, 'src/extension/ResultCollectionHost.ts'), 'utf8');
  const { ResultCollectionHost } = require('../../dist/extension/ResultCollectionHost.js');
  let reads = 0;
  const service = new ResultCollectionHost(new Proxy({}, {
    get() { reads++; throw Error("unexpected access to server, queue or result registry"); }
  }));
  const first = service.update(), second = service.update();
  for (const request of [first, second]) await assert.rejects(request, /RESULT_ENGINE_RETIRED/);
  await assert.rejects(service.update(), /RESULT_ENGINE_RETIRED/);
  assert.equal(reads, 0);
  assert.match(collector, /context = h\.captureProjectContext\(\)/);
  assert.match(collector, /h\.projectContextIsCurrent\(context\) && resultConnectionIsCurrent\(h, connection\) && key\(\) === binding/);
  const timerBlock = extension.match(/scheduleResultsSummaryTimer\(reason, dirtyKey, delayMs\)[\s\S]*?resolveSelectedPlanFile/)?.[0] || "";
  assert.match(timerBlock, /const timerGeneration = \+\+this\.resultsSummaryRefreshTimerGeneration/);
  assert.match(timerBlock, /const generation = this\.projectContextGeneration/);
  assert.match(timerBlock, /const client = this\.client/);
  assert.match(timerBlock, /if \(!String\(reason \|\| ""\)\.startsWith\("manual"\)\) return/);
  assert.match(timerBlock, /this\.resultsSummaryRefreshRetryCount >= 3/);
  assert.match(timerBlock, /if \(this\.resultsSummaryRefreshTimer === timer\)\s*this\.resultsSummaryRefreshTimer = undefined/);
  assert.match(timerBlock, /timerGeneration !== this\.resultsSummaryRefreshTimerGeneration \|\| generation !== this\.projectContextGeneration \|\| client !== this\.client/);
  const resetBlock = extension.match(/private resetClient\(\)[\s\S]*?private async applyTopologyRuntimeMode/)?.[0] || "";
  assert.match(resetBlock, /this\.resultsSummaryRefreshTimerGeneration \+= 1/);
  assert.match(resetBlock, /clearTimeout\(this\.resultsSummaryRefreshTimer\)/);
  assert.match(resetBlock, /this\.resultsSummaryRefreshInFlight = false/);
  assert.match(extension, /async dispose\(\)[\s\S]*?this\.resultsSummaryRefreshTimerGeneration \+= 1;\s*if \(this\.statePostTimer\)/);
  assert.doesNotMatch(extension, /lastResultsSummaryDirtyKey/);

  const html = readSource("src/ui/PanelHtml.ts");
  assert.doesNotMatch(html, /id="resultActions"/);
  assert.doesNotMatch(html, /id="artifactActions"/);
  const panelFunction = require("../_helpers/panelFunction");
  const render = require("node:vm").runInNewContext(panelFunction("renderResultEvidenceWorkbench") + "\nrenderResultEvidenceWorkbench", { esc: String });
  const card = render({ planFileInput: "experiments/plans/current.yaml" }, { rows: [{ metric: "private-data" }] });
  assert.match(card, /data-command="browseJobArtifacts"/);
  assert.match(card, /data-section-target="execution"[^>]*>查看运行进度/);
  assert.match(card, /data-section-target="sync"[^>]*>查看同步范围/);
  assert.doesNotMatch(card, /private-data|parseResults|refreshResults|syncAllResultArtifacts/);
  for (const command of ["syncPendingPlanArtifacts"]) {
    assert.match(html, new RegExp(`"${command}"`));
  }

  assert.match(html, /id="resultSummary"/);
  assert.doesNotMatch(html, /id="traceTable"/);
  assert.doesNotMatch(html, /class="resultWorkbench"/);
  assert.match(html, /resultEvidenceWorkbench/);
  assert.match(html, /function renderResultEvidenceWorkbench/);
  assert.match(card, /PLAN：experiments\/plans\/current\.yaml/);
  assert.match(render({ selection: { selectedPlanId: "chosen.yaml" } }, {}), /PLAN：chosen\.yaml/);
  assert.match(render({}, {}), /尚未选择 PLAN/);
  assert.doesNotMatch(html, /data-command="(?:parseResults|refreshResults|syncAllResultArtifacts)"/);
  assert.doesNotMatch(html, /论文证据明细：显示/);
  assert.doesNotMatch(html, /正式论文建议复核统计检验/);
  assert.doesNotMatch(html, /需要至少两个方法在相同/);
  assert.doesNotMatch(html, /id="traceDetailPane"/);
  assert.match(html, /function renderTraceCard/);
  assert.match(html, /function renderTraceDetailPane/);
  assert.match(html, /tracePath/);
  assert.match(html, /function traceActionButton/);
  assert.match(html, /function renderTraceReadiness/);
  assert.match(html, /function renderTraceTimeline/);
  assert.match(html, /data-command="' \+ escAttr\(command\) \+ '"/);
  assert.doesNotMatch(html, /data-section="traces"/);
});
