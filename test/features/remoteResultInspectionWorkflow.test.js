const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { readSource } = require("../_helpers/sourceReader");

const root = path.join(__dirname, "../..");
const extension = readSource("src/extension.ts");
const panel = readSource("src/ui/PanelHtml.ts");
const agent = readSource("src/clusterAgentRuntime.ts");
const fileClient = readSource("src/tunnel/FileTransferClient.ts");
const realtimeClient = readSource("src/tunnel/RealtimeTunnelClient.ts");
const multiClient = readSource("src/tunnel/MultiEndpointRealtimeClient.ts");
const { isSafeRemotePath } = require("../../src/tunnel/FileTransferTypes.ts");
const { FileTransferClient } = require("../../dist/tunnel/FileTransferClient.js");

function loadHelpers() {
  const start = extension.indexOf("const REMOTE_RESULT_INSPECTION_MAX_BYTES");
  const end = extension.indexOf("function findDebugBundlePath", start);
  assert.ok(start > 0 && end > start);
  const sandbox = {
    path,
    crypto,
    ProjectResultTables: require("../../dist/results/ProjectResultTables.js"),
    WrapperResultBundle: require("../../dist/results/WrapperResultBundle.js"),
    ResultOwnershipScope: require("../../dist/results/ResultOwnershipScope.js"),
    FileTransferTypes_1: { isSafeRemotePath },
    normalizePlanSelectionKey: (value) => String(value || "").trim().replace(/\\/g, "/"),
    operationResultPlanFile(item) {
      return String(item.planFile || item.plan_file || item.plan || item.selectedPlanId || (item.options || {}).planFile || "");
    },
    samePlanSelection(left, right) {
      const key = (value) => String(value || "").replace(/\\/g, "/").toLowerCase().replace(/^experiments\/plans\//, "");
      return Boolean(key(left) && key(left) === key(right));
    },
    uniqueStrings: (values) => [...new Set(values.filter(Boolean))],
    stringFromRecord(item, keys) {
      for (const key of keys) if (typeof item[key] === "string" && item[key].trim()) return item[key].trim();
      return "";
    },
    planVersionTimestamp(value) {
      const parsed = Date.parse(String(value || ""));
      return Number.isFinite(parsed) ? parsed : NaN;
    },
    safePlanToken: (value) => String(value || "experiment").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "experiment",
    normalizeResultCsvDir: (value) => String(value || "experiments/results").replace(/\\/g, "/"),
    DEFAULT_RESULT_CSV_DIR: "experiments/results",
    Date,
  };
  vm.createContext(sandbox);
  const helpers = ts.transpileModule(extension.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInContext(helpers + "\nthis.api = { REMOTE_RESULT_INSPECTION_MAX_BYTES, normalizeRemoteResultInspectionPath, remoteResultInspectionLocalRelativePath, methodResultArtifactLocalRelativePath, remoteResultInspectionCandidates, projectRemoteResultInspections, resultSummaryInspectionCandidates, resultSummarySyncCandidates };", sandbox);
  return sandbox.api;
}

function loadPanelDetailHelper() {
  const start = panel.indexOf("function normalizeUnparseableDetails");
  const end = panel.indexOf("function operationSearchText", start);
  assert.ok(start > 0 && end > start);
  const sandbox = {
    asArray(value) {
      return Array.isArray(value) ? value : (!value || typeof value !== "object" ? [] : Object.values(value));
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(panel.slice(start, end) + "\nthis.api = { normalizeUnparseableDetails };", sandbox);
  return sandbox.api;
}

test('memory result viewers use a clean virtual document and release content on close', async () => {
  const method=require('../_helpers/legacyMethod')(extension,'openResultInspectionDocument(');
  let provider,closed,registrations=0;
  const vscode={Uri:{from:parts=>({...parts,toString:()=>parts.scheme+':'+parts.path+'?'+parts.query})},workspace:{
    registerTextDocumentContentProvider:(_scheme,value)=>{provider=value;registrations++;return{};},
    onDidCloseTextDocument:callback=>{closed=callback;return{};},
    openTextDocument:async uri=>({uri,isUntitled:false,isDirty:false,getText:()=>provider.provideTextDocumentContent(uri)})}};
  const run=new Function('vscode','crypto','path','return ({'+method+'}).openResultInspectionDocument;')(vscode,crypto,path);
  const host={context:{subscriptions:[]}};
  const a=await run.call(host,{remotePath:'work_dirs/a/metrics.csv',text:'accuracy\n0.9'});
  const b=await run.call(host,{remotePath:'work_dirs/b/metrics.csv',text:'accuracy\n0.8'});
  assert.equal(a.isDirty,false);assert.equal(a.isUntitled,false);assert.equal(registrations,1);
  assert.equal(a.getText(),'accuracy\n0.9');assert.equal(b.getText(),'accuracy\n0.8');
  assert.notEqual(a.uri.toString(),b.uri.toString());
  closed(a);assert.throws(()=>a.getText(),/已关闭/);assert.equal(b.getText(),'accuracy\n0.8');
});

test("remote result inspection accepts only lightweight project files", () => {
  const helpers = loadHelpers();
  assert.equal(helpers.REMOTE_RESULT_INSPECTION_MAX_BYTES, 5 * 1024 * 1024);
  for (const file of [
    "metrics_summary.csv",
    "work_dirs/smoke/metrics_summary.csv",
    "outputs/eval/metrics.json",
    "outputs/plot.png",
    "reports/run/summary.txt",
    "logs/run/stdout.log",
    "artifacts/eval/output.out",
    "simple_cluster/results/by_plan/demo/final.md",
    "tmp/result/quality_composition/official/pad_reference/one/seed42/metrics.csv",
  ]) {
    assert.equal(helpers.normalizeRemoteResultInspectionPath(file), file);
  }
  for (const file of ["/etc/passwd", "../metrics.csv", "work_dirs/model.pt", "reports/id_rsa.txt", "logs/key.pem", "tmp/plan/draft.yaml", "tmp/cache/metrics.csv", "tmp/result/../metrics.csv"]) {
    assert.equal(helpers.normalizeRemoteResultInspectionPath(file), "");
  }
  const local = helpers.remoteResultInspectionLocalRelativePath("work_dirs/smoke/metrics_summary.csv", "experiments/plans/smoke.yaml");
  // View copies use a deterministic contained name: same remote source overwrites one slot, no timestamp pile-up.
  assert.match(local, /^simple_cluster\/tmp\/downloads\/result_inspection\/experiments_plans_smoke\.yaml\/metrics_summary__[a-f0-9]{10}\.csv$/);
  assert.equal(helpers.remoteResultInspectionLocalRelativePath("work_dirs/smoke/metrics_summary.csv", "experiments/plans/smoke.yaml"), local);
});

test("result buttons sync to project results directory with stable Plan and Worker names", () => {
  const { methodResultArtifactLocalRelativePath: target } = loadHelpers();
  const plan = "experiments/plans/comparison/concatenation.yaml";
  const summary = {
    rawResultCsvPath: "experiments/results/concatenation.csv",
    aggregateCsvPath: "simple_cluster/results/by_plan/concatenation/seed_mean_std.csv",
    projectAggregateCsvPath: "simple_cluster/results/project_seed_mean_std.csv",
    finalCsvPath: "simple_cluster/results/by_plan/concatenation/final.csv",
    finalMarkdownPath: "simple_cluster/results/by_plan/concatenation/final.md",
    projectFinalCsvPath: "simple_cluster/results/project_final.csv",
    projectFinalMarkdownPath: "simple_cluster/results/project_final.md",
  };
  for (const [field, kind] of [["rawResultCsvPath", "raw"], ["aggregateCsvPath", "detail"], ["projectAggregateCsvPath", "detail"], ["finalCsvPath", "trace"], ["finalMarkdownPath", "trace"], ["projectFinalCsvPath", "trace"], ["projectFinalMarkdownPath", "trace"]]) {
    assert.match(target(summary[field], plan, summary), new RegExp("^experiments/results/_unassigned/plans/concatenation__[a-f0-9]{8}/" + kind + "/"));
  }
  assert.match(target(summary.aggregateCsvPath, plan, { workerResultTables: [{ workerId: "nwpu3", aggregateCsvPath: summary.aggregateCsvPath }] }, "artifacts/results", "nwpu3"), /^artifacts\/results\/_unassigned\/plans\/concatenation__[a-f0-9]{8}\/detail\/nwpu3__[a-f0-9]{8}\//);
  const source = dataset => ({...summary, results: [{dimensions: {dataset}, sourceFiles: [{path: summary.rawResultCsvPath}]}]});
  assert.notEqual(target(summary.rawResultCsvPath, plan, source("BUS")), target(summary.rawResultCsvPath, plan, source("PAD")));
  assert.notEqual(target(summary.rawResultCsvPath, plan, source("BUS")), target(summary.rawResultCsvPath, "experiments/plans/other/concatenation.yaml", source("BUS")));
  assert.match(target(summary.rawResultCsvPath, plan, {...summary, datasetResultTables: ["BUS", "PAD"].map(dataset => ({dataset, rawResultCsvPath: summary.rawResultCsvPath}))}), /^experiments\/results\/_shared\/plans\//);

});

test("bulk sync keeps current Plan scope and separates identical paths from different Workers", () => {
  const { resultSummarySyncCandidates } = loadHelpers();
  const plan = "experiments/plans/comparison/concatenation.yaml";
  const raw = "experiments/results/concatenation.csv";
  const aggregate = "simple_cluster/results/by_plan/concatenation/seed_mean_std.csv";
  const finalCsv = "simple_cluster/results/by_plan/concatenation/final.csv";
  const summary = {
    planFile: plan,
    rawResultCsvPath: raw,
    aggregateCsvPath: aggregate,
    finalCsvPath: finalCsv,
    workerResultTables: [
      { workerId: "nwpu3", rawResultCsvPath: raw, aggregateCsvPath: aggregate, finalCsvPath: finalCsv },
      { workerId: "nwpu5", rawResultCsvPath: raw, aggregateCsvPath: aggregate, finalCsvPath: finalCsv },
    ],
  };
  assert.deepEqual(Array.from(resultSummarySyncCandidates(summary, plan), (item) => ({ ...item })), [
    { remotePath: raw, workerId: "nwpu3", bytes: null, sha256: "" },
    { remotePath: raw, workerId: "nwpu5", bytes: null, sha256: "" },
    { remotePath: aggregate, workerId: "nwpu3", bytes: null, sha256: "" },
    { remotePath: aggregate, workerId: "nwpu5", bytes: null, sha256: "" },
    { remotePath: finalCsv, workerId: "nwpu3", bytes: null, sha256: "" },
    { remotePath: finalCsv, workerId: "nwpu5", bytes: null, sha256: "" },
  ]);
  assert.deepEqual(Array.from(resultSummarySyncCandidates(summary, "experiments/plans/comparison/other.yaml")), []);
});

test("remote result inspection is authorized by the matching Plan contract operation", () => {
  const helpers = loadHelpers();
  const operations = {
    matching: {
      type: "check-output-contract",
      planFile: "experiments/plans/smoke.yaml",
      updatedAt: "2026-07-17T10:00:00Z",
      contractReport: {
        unparseableFiles: ["work_dirs/smoke/metrics_summary.csv", "outputs/smoke/metrics.json", "outputs/smoke/plot.png"],
      },
    },
    otherPlan: {
      type: "check-output-contract",
      planFile: "experiments/plans/other.yaml",
      unparseableFiles: ["work_dirs/other/metrics_summary.csv"],
    },
    unrelated: {
      type: "parse-results",
      planFile: "experiments/plans/smoke.yaml",
      unparseableFiles: ["work_dirs/smoke/untrusted.csv"],
    },
  };
  assert.deepEqual(
    Array.from(helpers.remoteResultInspectionCandidates([operations], "experiments/plans/smoke.yaml")),
    ["work_dirs/smoke/metrics_summary.csv", "outputs/smoke/metrics.json", "outputs/smoke/plot.png"]
  );
  assert.deepEqual(Array.from(helpers.remoteResultInspectionCandidates([operations], "experiments/plans/missing.yaml")), []);
  operations.latestSuccess = {
    type: "check-output-contract",
    planFile: "experiments/plans/smoke.yaml",
    updatedAt: "2026-07-17T11:00:00Z",
    status: "completed",
    contractReport: { unparseableFiles: [] },
  };
  assert.deepEqual(Array.from(helpers.remoteResultInspectionCandidates([operations], "experiments/plans/smoke.yaml")), []);

  operations.latestSuccess.planRevision = "rev-old";
  operations.currentVersion = {
    type: "check-output-contract",
    planFile: "experiments/plans/smoke.yaml",
    planRevision: "rev-current",
    updatedAt: "2026-07-17T10:30:00Z",
    contractReport: { unparseableFiles: ["work_dirs/smoke/current.csv"] },
  };
  assert.deepEqual(
    Array.from(helpers.remoteResultInspectionCandidates([operations], "experiments/plans/smoke.yaml", "rev-current", "2026-07-17T09:00:00Z")),
    ["work_dirs/smoke/current.csv"]
  );
});

test("generated result artifacts are authorized only by the matching Plan summary", () => {
  const helpers = loadHelpers();
  const summary = {
    planFile: "experiments/plans/smoke.yaml",
    previewCsvPath: "simple_cluster/results/by_plan/smoke/results_preview_all.csv",
    effectiveResultsCsvPath: "simple_cluster/results/by_plan/smoke/results_effective_archived.csv",
    statisticsPath: "simple_cluster/results/by_plan/smoke/statistics.json",
    paperTableCsvPath: "simple_cluster/results/by_plan/smoke/paper_table.csv",
    claimEvidence: { path: "simple_cluster/results/by_plan/smoke/claim_evidence.json" },
    qualityGatePath: "../outside.json",
  };
  assert.deepEqual(Array.from(helpers.resultSummaryInspectionCandidates(summary, "experiments/plans/smoke.yaml")), [
    "simple_cluster/results/by_plan/smoke/results_preview_all.csv",
    "simple_cluster/results/by_plan/smoke/results_effective_archived.csv",
    "simple_cluster/results/by_plan/smoke/statistics.json",
    "simple_cluster/results/by_plan/smoke/paper_table.csv",
    "simple_cluster/results/by_plan/smoke/claim_evidence.json",
  ]);
  assert.deepEqual(Array.from(helpers.resultSummaryInspectionCandidates(summary, "experiments/plans/other.yaml")), []);
});

test("a Worker-scoped inspection requires a matching owner and an actual output contract", () => {
  const { remoteResultInspectionCandidates } = loadHelpers();
  const planFile = "experiments/plans/smoke.yaml", file = "work_dirs/smoke/metrics.csv";
  const row = { type: "check-output-contract", planFile, planRevision: "rev", unparseableFiles: [file] };
  const files = (receipt, workerId) => Array.from(remoteResultInspectionCandidates([[receipt]], planFile, "rev", "", workerId));
  for (const workerId of ["a", "b"]) {
    assert.deepEqual(files(row, workerId), []);
    assert.deepEqual(files({ ...row, workerId }, workerId), [file]);
    assert.deepEqual(files({ ...row, workerId, payload: { workerId: "other" } }, workerId), []);
    for (const type of ["parse-results", "check-output-contract-summary", "legacy-check-output-contract"]) {
      assert.deepEqual(files({ ...row, workerId, type }, workerId), [], type);
    }
  }
});

test("only the latest matching contract can offer a temporary read, even when an old row lists the same path", () => {
  const { projectRemoteResultInspections } = loadHelpers();
  const planFile = "experiments/plans/smoke.yaml", file = "work_dirs/smoke/metrics.csv";
  const old = { type: "check-output-contract", operationId: "old", planFile, planRevision: "rev", workerId: "a",
    updatedAt: "2026-07-17T10:00:00Z", unparseableFiles: [file] };
  const current = { ...old, operationId: "current", updatedAt: "2026-07-17T11:00:00Z" };
  const plans = [{ planFile, revision: "rev", updatedAt: "" }], workers = [{ id: "a" }];
  const project = (versions, enabled) => projectRemoteResultInspections({ old, current }, [{ old }, { current }], versions, enabled);
  const rows = project(plans, workers);
  assert.deepEqual(Array.from(rows.current.inspectionFiles), [file]);
  assert.equal(rows.old.inspectionFiles, undefined);
  assert.equal(project(plans, []).current.inspectionFiles, undefined);
  assert.equal(project([], workers).current.inspectionFiles, undefined);
  assert.equal(project([{ planFile }], workers).current.inspectionFiles, undefined);
  assert.equal(project([...plans, ...plans], workers).current.inspectionFiles, undefined);
  assert.equal(project([{ planFile, revision: "new" }], workers).current.inspectionFiles, undefined);
});

test("extension and workbench expose confirmed memory-only result inspection", () => {
  assert.match(extension, /case "downloadRemoteResult":\s*await this\.downloadRemoteResultFromUi\(message\)/);
  const download = extension.slice(extension.indexOf("async downloadRemoteResultFromUi("), extension.indexOf("async openResultArtifactFromUi("));
  assert.match(download, /const generation = this\.projectContextGeneration/);
  assert.match(download, /const client = this\.client/);
  assert.ok(download.indexOf("downloadMetricMemoryBatch") >= 0 && download.indexOf("downloadMetricMemoryBatch") < download.indexOf("vscode.workspace.openTextDocument"));
  assert.match(download, /stringField\(message, "operationId"\)/);
  assert.match(download, /"【远端结果查看确认】"/);
  assert.match(download, /临时读取并查看/);
  assert.match(download, /resultInspection: true/);
  assert.doesNotMatch(download, /fs\.mkdir|fs\.writeFile|overwrite: true|memoryOnly: false/);
  assert.doesNotMatch(extension.slice(extension.indexOf("async downloadRemoteResultFromUi"), extension.indexOf("async openAuditTail")), /openWorkspaceFile\(remotePath\)/);
  assert.match(panel, /downloadRemoteResult: \[\]/);
  assert.match(panel, /data-command="downloadRemoteResult" data-worker-id=[^>]+ data-remote-path=[^>]+ data-plan-file=[^>]+ data-operation-id=/);
  assert.match(panel, /renderRemoteResultInspectionActions\(row\.inspectionFiles, row\.planFile, row\.inspectionFileCount, row\.unparseableDetails, row\.workerId, row\.operationId\)/);
  assert.match(panel, /class="operationFileReason"/);
  assert.match(panel, /compactText\(error, 120\)/);
});

test("the retired summary action redirects users to declared task files without changing Plan selection", () => {
  const method = require("../_helpers/legacyMethod");
  assert.match(extension, /case "openResultArtifact":\s*throw new Error\("科研结果摘要入口已退役；请使用“浏览任务文件”打开普通产物。"\)/);
  assert.match(extension, /case "browseJobArtifacts":\s*await this\.browseJobArtifactsFromUi\(\)/);
  const browse = method(extension, "browseJobArtifactsFromUi(");
  assert.match(browse, /this\.projectContextIsCurrent\(owner\).*this\.client !== client/);
  assert.match(browse, /job\.workerId === selectedWorkerId && job\.commandId === selectedCommandId/);
  assert.match(browse, /JSON\.stringify\(\[job\.outputDir, job\.outputs\]\) === selectedDeclaration/);
  assert.match(browse, /inventoryPurpose: "declared-artifacts"/);
  assert.match(browse, /if \(mode !== "打开文本" && mode !== readResultLabel\)[\s\S]*?this\.downloadBoundFileFromUi/);
  const preview = browse.slice(browse.indexOf("const { relative, file } = selectedFiles[0]"));
  assert.match(preview, /memoryOnly: true/);
  assert.match(preview, /entry\?\.remotePath !== relative/);
  assert.match(preview, /bytes\.length !== file\.size[\s\S]*?digest\("hex"\) !== file\.sha256\.toLowerCase\(\)/);
  assert.match(preview, /assertCurrent\(\);\s*await vscode\.window\.showTextDocument/);
  assert.doesNotMatch(preview, /fs\.mkdir|fs\.writeFile|downloadBoundFileFromUi|overwrite: true/);
  assert.doesNotMatch(browse, /selectPlanFromUi|this\.selectedPlanId\s*=/);

  // The retained summary helper must not be dispatched or lose its read-only safeguards.
  assert.doesNotMatch(extension, /this\.openResultArtifactFromUi\(/);
  const handler = method(extension, "openResultArtifactFromUi(");
  assert.match(handler, /this\.filterResultsSummaryForPlan\(this\.resultsSummary, planFile\)/);
  assert.match(handler, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(handler, /const client = this\.client/);
  assert.ok([...handler.matchAll(/isCurrent\(\)/g)].length >= 5);
  assert.match(handler, /resultSummaryInspectionCandidates\(summary, planFile\)/);
  assert.match(handler, /"【结果文件位置确认】"/);
  assert.match(handler, /`远端来源：\$\{artifactPath\}`/);
  assert.match(handler, /只读内存查看/);
  assert.match(handler, /methodResultArtifactLocalRelativePath\(artifactPath, planFile, summary, this\.resultCsvDirectory \|\| DEFAULT_RESULT_CSV_DIR/);
  assert.match(handler, /owned\.finalCsvPath, owned\.finalMarkdownPath/);
  assert.doesNotMatch(handler, /experiments\/simple_project\.yaml/);
  assert.match(handler, /downloadMetricMemoryBatch/);
  assert.doesNotMatch(handler, /fs\.mkdir|fs\.writeFile|memoryOnly: false|overwrite: true/);
  assert.match(handler, /await this\.openWorkspaceFileForProjectContext\(localRelative, projectContext, client\)/);
  const opener = extension.slice(extension.indexOf("async openWorkspaceFileForProjectContext"), extension.indexOf("async openWorkspaceFolderForContinuation"));
  assert.match(opener, /const editorUri = workspaceEditorUriForFile\(file\)/);
  assert.ok([...opener.matchAll(/isCurrent\(\)/g)].length >= 5);
  assert.ok(opener.indexOf("await vscode.workspace.openTextDocument(editorUri)") < opener.indexOf("await vscode.window.showTextDocument(doc"));
  assert.doesNotMatch(handler, /selectPlanFromUi|this\.selectedPlanId\s*=/);
});

test("the results panel offers task files, execution and sync scope without retired table controls", () => {
  assert.match(panel, /setHtmlIfChanged\("resultSummary", renderResultEvidenceWorkbench\(state, summary\)\)/);
  const start = panel.indexOf("function renderResultEvidenceWorkbench(");
  const end = panel.indexOf("function renderResultColumnMappingEditor(", start);
  assert.ok(start > 0 && end > start);
  const render = vm.runInNewContext(panel.slice(start, end) + "\nrenderResultEvidenceWorkbench", { esc: String });
  for (const [state, label] of [[{}, "尚未选择 PLAN"], [{ planFileInput: "current.yaml" }, "current.yaml"],
    [{ selection: { selectedPlanId: "chosen.yaml" } }, "chosen.yaml"]]) {
    const html = render(state, { finalCsvPath: "stale.csv" });
    assert.ok(html.includes(label));
    assert.match(html, /data-command="browseJobArtifacts"[^>]*>浏览任务文件/);
    assert.match(html, /data-section-target="execution" data-anchor-target="execution-operations"[^>]*>查看运行进度/);
    assert.match(html, /data-section-target="sync"[^>]*>查看同步范围/);
    assert.doesNotMatch(html, /stale\.csv|查看共享产物|查看简洁汇总 CSV|更新全部 PLAN 结果|尚无总表|原始数据与详细追溯|列映射/);
    assert.doesNotMatch(html, /result-trace-files|result-split-tables|openLocalResultTable|openResultArtifact|splitProjectResultTable|editResultColumnMapping/);
  }
  assert.match(extension, /case "openLocalResultTable":\s*throw new Error\("科研结果表浏览已退役/);
  assert.match(extension, /case "rebuildProjectResultTables":\s*case "splitProjectResultTable":\s*case "editResultColumnMapping":\s*throw new Error\("科研结果表处理已退役/);
});

test("both compatibility aliases use manual, identity-bound artifact sync instead of rebuilding tables", () => {
  assert.match(extension, /case "syncAllResultArtifacts":\s*case "syncPendingPlanArtifacts":\s*return this\.withManualResultSync\(\(\) => this\.artifactSyncFromUi\(message\)\)/);
  assert.match(extension, /case "refreshJobArtifacts":\s*case "retryJobArtifactSync":\s*return this\.withManualResultSync\(\(\) => this\.artifactSyncFromUi\(message, command === "refreshJobArtifacts"\)\)/);
  assert.doesNotMatch(panel, /data-command="(?:syncAllResultArtifacts|syncPendingPlanArtifacts)"/);
  assert.match(panel, /const planArtifactButtons = .*'refreshJobArtifacts', 'retryJobArtifactSync'.*data-plan-ids=.*JSON\.stringify\(artifactPlanIds\)/);
  assert.match(panel, /payload\.planIds = JSON\.parse\(button\.dataset\.planIds\)/);
  const handler = require("../_helpers/legacyMethod")(extension, "artifactSyncFromUi(");
  assert.match(handler, /产物操作缺少精确 PLAN 身份/);
  assert.match(handler, /rows\.length !== new Set\(planIds\)\.size/);
  assert.match(handler, /job\.index === message\.jobIndex && job\.commandId === message\.commandId/);
  assert.match(handler, /hasVerifiedCompletion\(plan, job\)/);
  assert.match(handler, /new CompletedJobSyncHost\(this, root, current\)\.run\(selected\.paths, \{ force: true, verifyOnly, jobs, excluded: selected\.excluded \}\)/);
  assert.doesNotMatch(handler, /rebuildProjectResultTablesFromUi|syncPendingResultMetricsFromUi|planFiles:/);
  assert.doesNotMatch(handler, /client\.downloadWorkerFile\(|client\.downloadFile\(/);
  assert.doesNotMatch(handler, /selectPlanFromUi|this\.selectedPlanId\s*=/);
});

test("operation details retain each parser error and add file-only fallbacks", () => {
  const helpers = loadPanelDetailHelper();
  const details = helpers.normalizeUnparseableDetails([
    { path: "work_dirs/a/metrics_summary.csv", error: "value 列不是数值" },
  ], ["work_dirs/a/metrics_summary.csv", "work_dirs/b/metrics_summary.csv"]);
  assert.deepEqual(Array.from(details, (item) => ({ ...item })), [
    { path: "work_dirs/a/metrics_summary.csv", error: "value 列不是数值" },
    { path: "work_dirs/b/metrics_summary.csv", error: "" },
  ]);
  const parse = agent.slice(agent.indexOf("def parse_results_action("), agent.indexOf("def result_record_matches_plan("));
  assert.match(parse, /failures\.append\(\{"path": source_rel, "error": str\(exc\)\}\)/);
  assert.match(parse, /"parseFailed": len\(failures\)/);
  assert.match(parse, /"failures": failures/);
});

test("file transfer enforces the inspection size cap before streaming", () => {
  assert.match(fileClient, /query\.set\("maxBytes", String\(Math\.trunc\(maxBytes\)\)\)/);
  assert.match(fileClient, /contentLength > maxBytes/);
  assert.match(realtimeClient, /downloadFile\(remotePath: string, localPath: string, options: DownloadOptions = \{\}\)/);
  assert.match(realtimeClient, /this\.files\.downloadFile\(remotePath, localPath, options\)/);
  assert.match(multiClient, /downloadFile\(remotePath: string, localPath: string, options: DownloadOptions = \{\}\)/);
  assert.match(multiClient, /selectedWorkerClient\(\)\.downloadFile\(remotePath, localPath, options\)/);
  assert.match(agent, /if int\(max_bytes or 0\) > 0 and size > int\(max_bytes\):/);
  assert.match(agent, /status=413/);
  assert.match(agent, /params\.get\("maxBytes"\)/);
});

test("file transfer sends maxBytes to an isolated loopback file API", async () => {
  const http = require('node:http');
  let requestedUrl = "";
  const server = http.createServer((request,response) => {
    requestedUrl = request.url;
    response.writeHead(413, { 'content-type': 'application/json' });
    response.end('{"error":"file exceeds requested maxBytes"}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const budget = { run: async (_kind, work) => work() };
    const directory=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"result-inspection-transfer-"));
    const client = new FileTransferClient({ localHost: "127.0.0.1", localPort: server.address().port }, budget);
    client.resourceLease=new (require("../../dist/core/HostOperationLease").HostOperationLeaseManager)({leasePath:path.join(directory,"lease.json")});
    await assert.rejects(
      client.downloadFile("work_dirs/smoke/metrics_summary.csv", path.join(directory,"unused.csv"), { maxBytes: 12345 }),
      /HTTP 413/
    );
    assert.match(requestedUrl, /maxBytes=12345/);
  } finally {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});

 test("dataset tables remain eligible metric downloads with Worker ownership", () => {
  const helpers = loadHelpers();
  const planFile = "experiments/plans/comparison/demo.yaml";
  const summary = {planFile, datasetResultTables: [{dataset: "BUS", aggregateCsvPath: "simple_cluster/results/by_plan/demo/datasets/BUS/seed_mean_std.csv"}], projectDatasetTables: [{dataset: "PAD", finalCsvPath: "simple_cluster/results/by_dataset/PAD/project_final.csv"}], paperDatasetTables: [{dataset: "BUS", paperTableCsvPath: "paper/tables/BUS/simple_results_table__demo.csv"}], workerResultTables: [{workerId: "w1", datasetResultTables: [{dataset: "BUS", aggregateCsvPath: "simple_cluster/results/by_plan/demo/datasets/BUS/seed_mean_std.csv"}], projectDatasetTables: [{dataset: "PAD", finalCsvPath: "simple_cluster/results/by_dataset/PAD/project_final.csv"}], paperDatasetTables: [{dataset: "BUS", paperTableCsvPath: "paper/tables/BUS/simple_results_table__demo.csv"}]}]};
  const inspection = helpers.resultSummaryInspectionCandidates(summary, planFile);
  const sync = helpers.resultSummarySyncCandidates(summary, planFile);
  assert.equal(inspection.length >= 3, true);
  assert.equal(sync.length >= 3, true);
  assert.equal(sync.every(row => row.workerId === "w1"), true);
 });


function inspectionFixture() {
  const helpers=loadHelpers(),method=require('../_helpers/legacyMethod')(extension,'downloadRemoteResultFromUi(');
  const plan='experiments/plans/portable.yaml',reads=[],opened=[];
  const context={workspaceRoot:()=>'/fixture',stringField:(value,key)=>String(value?.[key]||''),
    normalizeRemoteResultInspectionPath:helpers.normalizeRemoteResultInspectionPath,
    remoteResultInspectionLocalRelativePath:helpers.remoteResultInspectionLocalRelativePath,
    safeWorkspaceChildPath:(root,relative)=>root+'/'+relative,
    remoteResultInspectionCandidates:helpers.remoteResultInspectionCandidates,
    UiCommandCancelled:class extends Error{},vscode:{window:{showWarningMessage:async()=> '临时读取并查看',showTextDocument:async doc=>opened.push(doc)},
      workspace:{openTextDocument:async doc=>doc}}};
  const source = ts.transpileModule("class InspectionHost {" + method + "}", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const run = new Function(...Object.keys(context), source + "\nreturn InspectionHost.prototype.downloadRemoteResultFromUi;")(...Object.values(context));
  const operation=(workerId,file)=>({workerId,operationId:'check-'+workerId,type:'check-output-contract',planFile:plan,
    updatedAt:'2026-07-17T10:00:00Z',planRevision:'rev',unparseableFiles:[file]});
  const host={actionBody:value=>value,refreshLocalPlanMetadataForAction:async({planFile})=>({planFile,revision:'rev',updatedAt:''}),
    client:{},projectContextGeneration:1,enabledWorkerConfigs:()=>[{id:'a'},{id:'b'}],
    resolveWorkerEndpointId:id=>['a','b','disabled'].includes(id)?id:'',resolveSelectedPlanFile:()=>plan,
    captureProjectContext:()=>({root:'/fixture'}),
    localOperations:{a:operation('a','work_dirs/a.csv'),b:operation('b','work_dirs/b.csv')},
    downloadMetricMemoryBatch:async(ctx,client,source)=>{reads.push({ctx,client,source});return{metricFiles:[{text:'fixture'}]};},
    resultInspectionContent:file=>file.text,openResultInspectionDocument:async file=>file};
  const request = (message = { workerId: "a", operationId: "check-a", remotePath: "work_dirs/a.csv" }) =>
    run.call(host, { planFile: plan, ...message });
  return { host, context, reads, opened, request };
}

test("confirmed temporary reads bind the selected enabled Worker and never borrow another Worker's contract", async () => {
  const { host, reads, opened, request } = inspectionFixture();
  await request({workerId:'b',remotePath:'work_dirs/b.csv'});
  assert.equal(reads.length,1);assert.equal(reads[0].client,host.client);assert.equal(reads[0].source.sourceId,'b');
  assert.equal(reads[0].source.workerId,'b');assert.equal(reads[0].ctx.resultInspection,true);assert.equal(opened.length,1);
  await assert.rejects(request({workerId:'b',remotePath:'work_dirs/a.csv'}),/不属于当前 Plan/);
  await assert.rejects(request({remotePath:'work_dirs/b.csv'}),/请选择结果文件所属/);
  for(const workerId of ['hub','missing','disabled'])await assert.rejects(request({workerId,remotePath:'work_dirs/b.csv'}),/未配置或未启用/);
  host.refreshLocalPlanMetadataForAction = async ({ planFile }) => ({ planFile, revision: "", updatedAt: "" });
  await assert.rejects(request(), /不属于当前 Plan/);
  assert.equal(reads.length,1);assert.equal(opened.length,1);
});

test("confirmation is valid only for the same project, client, enabled Worker, Plan version and latest receipt", async () => {
  const newerReceipt = (host, files) => {
    host.lastRealtimeState = { operations: { fresh: { ...host.localOperations.a, operationId: "fresh",
      updatedAt: "2026-07-17T11:00:00Z", unparseableFiles: files } } };
  };
  const changes = {
    project(host) { host.projectContextGeneration++; },
    client(host) { host.client = {}; },
    disabled(host) { host.enabledWorkerConfigs = () => [{ id: "b" }]; },
    moved(host) { host.enabledWorkerConfigs = () => [{ id: "a", projectWorkDir: "/another" }]; },
    version(host) { host.refreshLocalPlanMetadataForAction = async ({ planFile }) => ({ planFile, revision: "changed", updatedAt: "" }); },
    resolved(host) { newerReceipt(host, []); },
    replaced(host) { newerReceipt(host, ["work_dirs/a.csv"]); },
  };
  for (const [name, change] of Object.entries(changes)) {
    const { host, context, reads, opened, request } = inspectionFixture();
    let confirmations = 0;
    context.vscode.window.showWarningMessage = async () => {
      confirmations++;
      change(host);
      return "临时读取并查看";
    };
    await assert.rejects(request(), context.UiCommandCancelled, name);
    assert.equal(confirmations, 1, name);
    assert.deepEqual(reads, [], name);
    assert.deepEqual(opened, [], name);
  }
});

test("a cached Plan cannot authorize inspection if it is missing on entry or archived during confirmation", async () => {
  const method = require("../_helpers/legacyMethod");
  const source = ts.transpileModule("class MetadataHost {" +
    method(extension, "refreshLocalPlanMetadataForAction(") + "\n" + method(extension, "planVersionForFile(") +
    "} MetadataHost.prototype;", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const missingOnEntry of [true, false]) {
    const { host, context, reads, opened, request } = inspectionFixture();
    const cached = { planFile: host.localOperations.a.planFile, revision: "rev" };
    let present = !missingOnEntry, confirmations = 0;
    const metadata = vm.runInNewContext(source, {
      workspaceRoot: context.workspaceRoot, planDirSafe: () => "experiments/plans",
      usableSelectionKey: value => value, samePlanSelection: (left, right) => left === right,
      readLocalPlans: async () => present ? [cached] : [],
      readLocalPlanSummary: async (_root, _dir, file) => present && file === cached.planFile ? cached : undefined,
      upsertLocalPlanSummary: (_plans, plan) => [plan], mergeRecentPlans: (_recent, plans) => plans,
    });
    Object.assign(host, {
      localPlanMetadata: { plans: [cached] }, localPlanMetadataActionUpdatedAt: Date.now(),
      localPlanMetadataKey: "/fixture::experiments/plans",
      refreshLocalPlanMetadataForAction: metadata.refreshLocalPlanMetadataForAction,
      planVersionForFile: metadata.planVersionForFile,
      reconcileProjectPlanSelection() {}, async persistProjectLocalPlanMetadataState() {}, async persistProjectPlanSelectionState() {},
    });
    context.vscode.window.showWarningMessage = async () => {
      confirmations++;
      present = false;
      return "临时读取并查看";
    };
    await assert.rejects(request(), missingOnEntry ? /不属于当前 Plan/ : context.UiCommandCancelled);
    assert.equal(confirmations, missingOnEntry ? 0 : 1);
    assert.equal(host.planVersionForFile(cached.planFile).revision, "rev", "the cached version alone must not authorize a read");
    assert.deepEqual(reads, []);
    assert.deepEqual(opened, []);
  }
});

test("a changed client cancels pending inspection steps without reporting an unopened file as viewed", async () => {
  for (const step of ["refreshLocalPlanMetadataForAction", "downloadMetricMemoryBatch", "openResultInspectionDocument"]) {
    const { host, context, reads, opened, request } = inspectionFixture();
    const original = host[step];
    host[step] = async (...args) => {
      const result = await original(...args);
      host.client = {};
      return result;
    };
    await assert.rejects(request(), context.UiCommandCancelled, step);
    assert.equal(reads.length, step === "refreshLocalPlanMetadataForAction" ? 0 : 1, step);
    assert.deepEqual(opened, [], step);
  }
});

function declaredResultFixture({ changed = "", mode = "临时查看结果" } = {}) {
  const helpers = loadHelpers(), method = require("../_helpers/legacyMethod");
  const source = ts.transpileModule("class InspectionHost {" +
    method(extension, "browseJobArtifactsFromUi(") + "\n" + method(extension, "downloadRemoteResultFromUi(") + "}",
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const root = "/fixture", planFile = "experiments/plans/portable.yaml", revision = "rev";
  const relative = "work_dirs/smoke/metrics.csv", remoteRoot = "/fixture-remote";
  const content = "seed,metric\n42,12\n", bytes = Buffer.from(content);
  const file = { size: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
  const target = { id: "worker", remotePath: remoteRoot }, binding = { alias: "worker", user: "fixture", port: 22 };
  const job = { lifecycleProtocol: 2, command: "fixture", index: 0, workerId: target.id, commandId: "cmd",
    outputDir: "work_dirs/smoke", outputs: [relative] };
  const events = [], opened = [];
  let confirming = false, pick = 0;
  const context = {
    crypto, path, workspaceRoot: () => root, safeSyncPath: value => value,
    normalizeRemoteResultInspectionPath: helpers.normalizeRemoteResultInspectionPath,
    remoteResultInspectionCandidates: helpers.remoteResultInspectionCandidates,
    stringField: (value, key) => String(value?.[key] || ""),
    UiCommandCancelled: class extends Error {},
    SshTransportIdentity_1: {
      resolveOpenSshBinding: async () => binding,
      assertOpenSshBinding: async () => { if (confirming && changed === "ssh") throw Error("SSH changed"); },
    },
    vscode: {
      window: {
        showQuickPick: async options => {
          switch (++pick) {
            case 1: return options[0];
            case 2: return "全部文件";
            case 3: return options;
            case 4: assert.ok(options.includes(mode)); return mode;
            default: throw Error("unexpected picker");
          }
        },
        showWarningMessage: async (title, options, action) => {
          events.push("confirm");
          assert.match(title, /远端结果查看确认/);
          assert.ok(options.modal && options.detail.includes(remoteRoot + "/" + relative));
          confirming = true;
          return changed === "cancel" ? undefined : action;
        },
        showTextDocument: async doc => opened.push(doc),
      },
      workspace: { openTextDocument: async doc => doc },
    },
  };
  const proto = new Function(...Object.keys(context), source + "\nreturn InspectionHost.prototype;")(...Object.values(context));
  const host = Object.assign(Object.create(proto), {
    client: {}, projectContextGeneration: 1, localOperations: {},
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => !(confirming && changed === "project"),
    enabledWorkerConfigs: () => [target], resolveWorkerEndpointId: id => id, resolveSelectedPlanFile: () => planFile,
    actionBody: value => value,
    workerCodeSyncTargets: () => [target],
    loadDistributedQueue: async () => ({ plans: [{ id: "plan", planFile, revision: confirming && changed === "queue-plan" ? "new" : revision,
      jobs: [{ ...job, commandId: confirming && changed === "job" ? "different" : job.commandId }] }] }),
    simpleSftpCapability: async () => ({ methodOptions: {
      "sync.downloadMappedPaths": { memoryGeneralFiles: 1, projectBoundTarget: 1, resolvedSshBinding: 1 },
      "sync.projectInventory": { projectBoundTarget: 1, resolvedSshBinding: 1 },
    } }),
    verifiedSftpProjectInventory: async () => ({ files: { [relative]: file } }),
    refreshLocalPlanMetadataForAction: async () => confirming && changed === "archived"
      ? undefined : { planFile, revision: confirming && changed === "disk-plan" ? "new" : revision },
    simpleSftpApiCall: async (rpc, params) => {
      events.push("transfer");
      assert.equal(rpc, "sync.downloadMappedPaths");
      assert.equal(params.memoryOnly, true);
      assert.deepEqual(params.projectBinding, { localRoot: root, remoteRoot });
      assert.deepEqual(params.entries, [{ remotePath: relative, localRelativePath: relative, bytes: file.size, sha256: file.sha256 }]);
      const transmitted = changed === "digest" ? Buffer.alloc(bytes.length, 42) : bytes;
      return { ok: true, memoryOnly: true, entries: [{ remotePath: relative, dataBase64: transmitted.toString("base64") }] };
    },
    openResultInspectionDocument: async request => ({ scheme: "simple-experiment-result", ...request }),
  });
  return { host, events, opened, relative, content, planFile };
}

test("declared result picker routes through A07 confirmation and a real memory RPC request shape", async () => {
  const { host, events, opened, relative, content } = declaredResultFixture();
  await host.browseJobArtifactsFromUi();
  assert.deepEqual(events, ["confirm", "transfer"]);
  assert.deepEqual(opened, [{ scheme: "simple-experiment-result", remotePath: relative, text: content }]);
});

test("declared result confirmation rejects cancellation and changes to project, SSH, PLAN or job before transfer", async () => {
  for (const changed of ["cancel", "project", "ssh", "queue-plan", "job", "archived", "disk-plan"]) {
    const { host, events, opened } = declaredResultFixture({ changed });
    await assert.rejects(host.browseJobArtifactsFromUi(), Error, changed);
    assert.deepEqual(events, ["confirm"], changed);
    assert.deepEqual(opened, [], changed);
  }
});

test("declared result does not display mismatched bytes, and a message cannot self-authorize as the picker", async () => {
  const { host, events, opened, relative, planFile } = declaredResultFixture({ changed: "digest" });
  await assert.rejects(host.browseJobArtifactsFromUi(), /产物内容在读取期间发生变化/);
  assert.deepEqual(events, ["confirm", "transfer"]);
  assert.deepEqual(opened, []);
  await assert.rejects(host.downloadRemoteResultFromUi({ planFile, workerId: "worker", remotePath: relative,
    declared: { planFile, remotePath: relative, confirm: true } }), /不属于当前 Plan/);
  assert.deepEqual(events, ["confirm", "transfer"]);
});

test("ordinary text mode keeps its original in-memory opener", async () => {
  const { host, events, opened, content } = declaredResultFixture({ mode: "打开文本" });
  await host.browseJobArtifactsFromUi();
  assert.deepEqual(events, ["transfer"]);
  assert.deepEqual(opened, [{ language: "plaintext", content }]);
});
