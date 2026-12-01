"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { ProjectGateway } = require("../../src/mcp/ProjectGateway.ts");
const { queryProject } = require("../../src/mcp/ProjectQueries.ts");
const fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");

test("retired research tools cannot be dispatched through MCP", async () => {
  let calls = 0;
  const names = ["task_analyze", "result_collect", "result_list", "result_show", "result_export", "result_compare",
    "flow_get", "flow_update", "result_parse", "metric_list", "metric_show", "metric_leaderboard", "experiment_results", "experiment_diagnose", "plan_build"];
  const { createProjectAuthorization } = require("../../src/mcp/ProjectAuthorization.ts");
  const gateway = new ProjectGateway({ root: () => process.cwd(), workers: () => [], store: { get: () => createProjectAuthorization(process.cwd()) },
    methods: () => ({ "results.list": () => { calls++; }, "tasks.analyze": () => { calls++; }, "plans.list": () => [],
      "projects.branchRuns": () => ({ refreshedAt: "now", roots: [{ root: "branch", error: "服务器当前状态未查询", operations: [] }] }),
      "workers.configure": () => { calls++; }, "config.set": () => { calls++; } }) });
  const catalog = await gateway.catalog();
  for (const name of names) {
    assert.equal(catalog.some(row => row.name === name), false, name);
    await assert.rejects(gateway.call(name, {}), /MCP_TOOL_UNSUPPORTED/);
    if (!["task_analyze", "result_collect", "flow_get", "flow_update"].includes(name))
      await assert.rejects(queryProject("fixture", async () => { calls++; }, name, { file: "missing" }), /MCP_QUERY_UNKNOWN/);
  }
  assert.ok(catalog.some(row => row.name === "plan_list"));
  assert.ok(catalog.some(row => row.name === "plan_matrix"));
  assert.ok(catalog.some(row => row.name === "artifact_list"));
  const { PROJECT_TOOLS } = require("../../src/mcp/ToolCatalog.ts"), { LONG_TOOLS } = require("../../src/mcp/ToolResults.ts");
  for (const name of LONG_TOOLS) assert.ok(PROJECT_TOOLS.some(row => row.name === name), name);
  assert.match((await gateway.call("branch_runs", { branchRoot: "branch" })).roots[0].error, /未查询/);
  assert.deepEqual((await gateway.call("report_template", {})).sections, ["目的", "实际运行", "证据文件", "观察", "失败与未知"]);
  assert.match(catalog.find(row => row.name === "worker_configure").description, /current project/);
  assert.doesNotMatch(catalog.find(row => row.name === "configuration_set").description, /projectAdapterRules|metricRegex/);
  assert.equal(calls, 0);
});

test("opening results does not start a remote research collection", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  let method;
  function visit(node) {
    if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "refreshResultCatalogForCurrentInterest") method = node.getText(tree);
    ts.forEachChild(node, visit);
  }
  visit(tree); assert.ok(method);
  let collections = 0, localRefreshes = 0;
  const js = ts.transpileModule("class Host {" + method + "}; Host", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(js, { workspaceRoot: () => "fixture", PanelStateProjection_1: { panelInterestedSections: () => new Set(["results"]) },
    resultCollectionHost: () => ({ refreshOnVisible: () => { collections++; } }), pluginProjectAdapterRules: () => ({}) });
  const host = new Host();
  Object.assign(host, { panelSectionInterest: {}, resultCatalogRefreshBackoffUntil: 0,
    resultCatalogKey: () => "key", hasResultCatalogForRoot: () => false, scheduleResultCatalogRefresh: () => { localRefreshes++; } });
  host.refreshResultCatalogForCurrentInterest();
  assert.equal(collections, 0); assert.equal(localRefreshes, 0);
});

test("automatic PLAN metadata refresh does not scan or parse scientific results", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "RealtimeTunnelPanelProvider");
  for (const name of ["refreshLocalPlanMetadata", "refreshLocalPlanMetadataForAction"]) {
    const method = cls.members.find(node => node.name?.getText(tree) === name).getText(tree);
    assert.doesNotMatch(method, /detectLocalProject|previewLocalResultFiles|projectAdapterRules/);
    assert.match(method, /plan_only/);
  }
  const suggestion = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "projectOnboardingSuggestions");
  const guidance = vm.runInNewContext(ts.transpileModule(suggestion.getText(tree) + ";projectOnboardingSuggestions", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText);
  assert.equal(guidance({ planCount: 1, hasActionableOutput: false }).length, 0);
  assert.match(guidance({ planCount: 0 })[0], /PLAN/);
  const properties = require("../../package.json").contributes.configuration.properties;
  assert.equal(properties["simpleExperiment.resultCsvDir"], undefined);
  assert.equal(properties["simpleExperiment.projectAdapterRules"], undefined);
  assert.equal(properties["simpleExperiment.tensorboard.logdir"].scope, "resource");
});

test("generic PLAN matrix previews declared parameters without validation or dispatch", async () => {
  const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "g005-matrix-"));
  fs.writeFileSync(path.join(root, "plan.yaml"), "plan_id: p\nname: run\ncommand: python run.py\noutput_dir: work/{matrix.x}\nmatrix:\n  x: [one, two]\n", "utf8");
  const rpc = async () => { throw Error("unexpected RPC"); };
  const result = await queryProject(root, rpc, "plan_matrix", { planFile: "plan.yaml" });
  assert.equal(result.count, 2);
  assert.deepEqual(result.combinations, [{ x: "one" }, { x: "two" }]);
  assert.match(result.note, /未校验/);
  fs.writeFileSync(path.join(root, "plan.yaml"), "command: run\nmatrix:\n  x: [one, two]\n  y: [1, 2]\n", "utf8");
  const product = await queryProject(root, rpc, "plan_matrix", { planFile: "plan.yaml" });
  assert.deepEqual(product.combinations, [{ x: "one", y: 1 }, { x: "one", y: 2 }, { x: "two", y: 1 }, { x: "two", y: 2 }]);
  fs.writeFileSync(path.join(root, "plan.yaml"), "command: run\nmatrix: {x: [9007199254740993, .nan]}\n", "utf8");
  const special = await queryProject(root, rpc, "plan_matrix", { planFile: "plan.yaml" });
  assert.deepEqual(special.combinations, [{ x: { yamlType: "integer", value: "9007199254740993" } }, { x: { yamlType: "float", value: "nan" } }]);
  fs.writeFileSync(path.join(root, "plan.yaml"), "command: run\n", "utf8");
  assert.deepEqual((await queryProject(root, rpc, "plan_matrix", { planFile: "plan.yaml" })).combinations, [{}]);
  fs.writeFileSync(path.join(root, "plan.yaml"), "command: run\nmatrix: {x: []}\n", "utf8");
  await assert.rejects(queryProject(root, rpc, "plan_matrix", { planFile: "plan.yaml" }), /PLAN_MATRIX_INVALID/);
  fs.writeFileSync(path.join(root, "plan.yaml"), "cases: [a]\nseeds: [1]\n", "utf8");
  await assert.rejects(queryProject(root, rpc, "plan_matrix", { planFile: "plan.yaml" }), /PLAN_FORMAT_UNSUPPORTED/);
});

test("retired flow state is neither exposed nor loaded or written", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  assert.doesNotMatch(source, /"flow\.(?:get|update)"|apiFlowState|apiAdvanceFlow|ProjectFlowState/);
  assert.doesNotMatch(source, /retainLatestDistributedPlanOutputs\(|loadPlanVersionComparison\(/);
  assert.match(source, /planCleanupHost\(\)\.open\(selected\)/);
});

test("task inspection preserves log lines without scientific diagnosis", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/mcp/query/Experiments.ts"), "utf8");
  const tree = ts.createSourceFile("Experiments.ts", source, ts.ScriptTarget.Latest, true);
  const declaration = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "rawLogRecords");
  assert.ok(declaration);
  const code = ts.transpileModule(declaration.getText(tree) + "; rawLogRecords", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const parse = vm.runInNewContext(code);
  const rows = JSON.parse(JSON.stringify(parse("  loss=3 ERROR  \r\n\nnext")));
  assert.deepEqual(rows.map(row => row.message), ["  loss=3 ERROR  \r", "", "next"]);
  assert.ok(rows.every(row => row.level === "" && row.timestamp === ""));
  const inspect = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "experimentInspect").getText(tree);
  assert.doesNotMatch(inspect, /diagnoseReasons|findLatestTrainingMessage|parseLogRecords/);
  const load = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "loadExperiments").getText(tree);
  assert.doesNotMatch(load, /applyRuntimeObservations|retainedWorkerRuns|rememberWorkerRuns|isMissingProgress/);
  const { buildHealthSummary } = require("../../src/mcp/query/Experiments.ts");
  assert.deepEqual(buildHealthSummary([]), { status: "warning", reason: "no_current_observation" });
});

test("PLAN stop does not require a scientific interpretation", () => {
  const { PROJECT_TOOLS, validateToolArguments } = require("../../src/mcp/ToolCatalog.ts");
  const stop = PROJECT_TOOLS.find(row => row.name === "plan_stop");
  assert.ok(stop);
  assert.doesNotThrow(() => validateToolArguments(stop.inputSchema, { workerId: "w", planFile: "p.yaml", operationId: "run" }));
});

test("PLAN archive tools route the exact path to the existing human-confirmed host action", async () => {
  const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "g005-archive-gateway-"));
  const { createProjectAuthorization } = require("../../src/mcp/ProjectAuthorization.ts");
  const { mcpInvocation } = require("../../src/mcp/Invocation.ts");
  const grant = createProjectAuthorization(root), calls = [], worker = { id: 'w', host: 'first', port: 22, user: 'u', projectRoot: '/project' };
  const gateway = new ProjectGateway({ root: () => root, workers: () => [worker], store: { get: () => grant },
    methods: () => ({ invoke: async params => { calls.push(params); worker.host = 'changed'; mcpInvocation.getStore().permission('configuration');
      return { ok: true, source: params.planFile, destination: "archive/plan.yaml", action: params.command }; },
      "tasks.retry": async params => { calls.push(params); return { status: "queued" }; } }) });
  for (const [tool, command] of [["plan_archive", "archivePlan"], ["plan_archive_copy", "archivePlanCopy"], ["plan_restore", "restoreArchivedPlan"]]) {
    await assert.rejects(gateway.call(tool, { planFile: "" }), /MCP_PLAN_SELECTION_REQUIRED/);
    const result = await gateway.call(tool, { planFile: "experiments/plans/p.yaml" });
    assert.equal(result.source, "experiments/plans/p.yaml"); assert.equal(calls.at(-1).command, command);
  }
  await gateway.call("task_retry", { planId: "run", jobIndex: 2, commandId: "original" });
  assert.equal(calls.at(-1).commandId, "original"); assert.equal(calls.at(-1).jobIndex, 2);
  await assert.rejects(gateway.call("task_retry", { planId: "run", jobIndex: -1, commandId: "original" }), /MCP_TASK_SELECTION_INVALID/);
});

test("PLAN archive operations preserve real Host dispatch results and failures through MCP receipts", async () => {
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=tree.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='RealtimeTunnelPanelProvider');
  const method=name=>cls.members.find(node=>node.name?.getText(tree)===name).getText(tree);
  const script='class Host {'+method('invokeApi')+'\n'+method('handleMessageCore')+'}\nHost';
  const {mcpInvocation}=require('../../src/mcp/Invocation.ts'),{ProjectMcpOperations}=require('../../src/mcp/ProjectOperations.ts');
  const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts'),{PROJECT_TOOLS}=require('../../src/mcp/ToolCatalog.ts');
  const {AjvJsonSchemaValidator}=require('@modelcontextprotocol/sdk/validation/ajv');
  const commands=['archivePlan','archivePlanCopy','restoreArchivedPlan'];
  const Host=vm.runInNewContext(ts.transpileModule(script,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    RETIRED_DRAFT_COMMANDS:new Set(),RETIRED_GIT_COMMANDS:new Set(),API_EXECUTABLE_COMMANDS:new Set(commands),PLAN_PREFLIGHT_COMMANDS:new Set(),
    API_PARAMETERIZED_CONNECTION_COMMANDS:new Set(),API_CONFIRM_COMMANDS:new Set(commands),API_LOCAL_ACTION_COMMANDS:new Set(commands),
    stringField:(obj,key)=>String(obj?.[key]||''),booleanField:(obj,key)=>obj?.[key]===true,hostOperationLeaseActionForUiCommand:()=>null,
    require:()=>({assertBusinessAllowed(){}}),mcpInvocation,
  });
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'g005-plan-receipt-')),host=new Host(),records={},grant=createProjectAuthorization(root);let mode='success';
  Object.assign(host,{panelLifecycleState:'ready',extensionRuntimeVersionState:()=>({reloadRequired:false}),withSafeTransferRetry:async(_command,_message,work)=>work()});
  for(const [methodName,action] of [['archivePlanFromUi','archive'],['archivePlanCopyFromUi','archive_copy'],['restoreArchivedPlanFromUi','restore']]){
    host[methodName]=async message=>{const scope=mcpInvocation.getStore();assert.ok(scope);scope.permission('configuration');assert.equal(message.planFile,'plans/p.yaml');if(mode==='cancel')throw Error('native review cancelled');if(mode==='failure')throw Error('target already exists');return {ok:true,source:message.planFile,destination:'plans/archive/plan.yaml',action};};
  }
  const gateway=new ProjectGateway({root:()=>root,workers:()=>[],store:{get:()=>grant},methods:()=>({invoke:params=>host.invokeApi(params),'mcp.operation':params=>operations.status(params.operationId)})});
  const operations=new ProjectMcpOperations({root:()=>root,gateway:()=>gateway,records:()=>records,changed(){}}),ajv=new AjvJsonSchemaValidator();
  const tool=name=>PROJECT_TOOLS.find(row=>row.name===name);
  async function execute(name){const receipt=await operations.call(name,{planFile:'plans/p.yaml'});assert.equal(ajv.getValidator(tool(name).outputSchema)(receipt).valid,true);
    await new Promise(resolve=>setImmediate(resolve));const result=await operations.call('operation_get',{operationId:receipt.operationId});
    const valid=ajv.getValidator(tool('operation_get').outputSchema)(result);assert.equal(valid.valid,true,JSON.stringify(valid.errors));return result;}
  for(const [name,action] of [['plan_archive','archive'],['plan_archive_copy','archive_copy'],['plan_restore','restore']]){
    const result=await execute(name);assert.equal(result.status,'succeeded');assert.deepEqual(JSON.parse(JSON.stringify(result.result)),{ok:true,source:'plans/p.yaml',destination:'plans/archive/plan.yaml',action});
  }
  for(const value of ['cancel','failure']){mode=value;const result=await execute('plan_archive');assert.equal(result.status,'failed');assert.match(result.result.error,value==='cancel'?/native review cancelled/:/target already exists/);}
});

test("MCP retry accepts only a new-protocol job and rechecks its grant", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "RealtimeTunnelPanelProvider");
  const method = cls.members.find(node => node.name?.getText(tree) === "retryExactTaskFromUi").getText(tree);
  let granted = true, calls = 0, selected, job = { index: 1, lifecycleProtocol: 2, command: "python original.py", workingDirectory: ".", outputs: [], outputDir: "work/p", workerId: "w", commandId: "cmd", status: "failed" };
  const worker = { id: "w", host: "host", port: 22, user: "u", projectRoot: "/project" };
  const invocation = { permission: () => { if (!granted) throw Error("AUTHORIZATION_REVOKED"); }, workers: () => [worker] };
  const Host = vm.runInNewContext(ts.transpileModule("class Host {" + method + "};Host", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    UiCommandCancelled: Error, isDeepStrictEqual: require("node:util").isDeepStrictEqual,
    mcpInvocation: { getStore: () => invocation, run: async (scope, action) => { scope.workers(); return action(); } },
    vscode: { window: { showQuickPick: async rows => rows[0], showWarningMessage: async () => "继续审核" } },
    ManualDispatchHost: class { async dispatch(args) { calls++; selected = args; return { status: "submitted" }; } },
  });
  const host = new Host(); Object.assign(host, { client: {}, captureProjectContext: () => ({ root: "project" }), projectContextIsCurrent: () => true,
    loadDistributedQueue: async () => ({ plans: [{ id: "p", planFile: "plan.yaml", jobs: [job, { index: 2 }] }] }) });
  const args = { planId: "p", jobIndex: 1, commandId: "cmd" };
  assert.equal((await host.retryExactTaskFromUi(args)).status, "submitted");
  assert.equal(selected.expectedDeclaration, JSON.stringify([job.command, job.workingDirectory, job.outputs, job.outputDir]));
  assert.deepEqual([...selected.indices], [1]); assert.equal(selected.retryExact, true);
  job = { ...job, lifecycleProtocol: 1 }; await assert.rejects(host.retryExactTaskFromUi(args), /TASK_FORMAT_UNSUPPORTED/);
  job = { ...job, lifecycleProtocol: 2 }; granted = false;
  await assert.rejects(host.retryExactTaskFromUi(args), /AUTHORIZATION_REVOKED/); assert.equal(calls, 1);
});

test("resource observation does not present an assigned GPU as available", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/mcp/query/Resources.ts"), "utf8");
  const tree = ts.createSourceFile("Resources.ts", source, ts.ScriptTarget.Latest, true);
  const helpers = tree.statements.filter(node => ts.isFunctionDeclaration(node) &&
    ["availableResources", "gpuRecords", "finiteNumber", "asRecord"].includes(node.name?.text));
  const code = ts.transpileModule(helpers.map(node => node.getText(tree)).join("\n") + "\navailableResources",
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const available = vm.runInNewContext(code);
  const snapshot = { gpu: { worker: { gpus: [0, 1].map(index => ({ index, utilizationPercent: 0, processCount: 0 })) } } };
  const assigned = available(snapshot, new Set(), new Map([["worker", new Set(["0"])]]));
  assert.equal(assigned[0].available, "false"); assert.equal(assigned[0].reason, "task_assigned");
  assert.equal(assigned[1].available, "true");
  const unknown = available(snapshot, new Set(["worker"]));
  assert.equal(unknown[0].available, "unknown"); assert.equal(unknown[0].reason, "task_gpu_unknown");
  const unmatched = available(snapshot, new Set(), new Map([["worker", new Set(["GPU-other"])]]));
  assert.equal(unmatched[0].available, "unknown"); assert.equal(unmatched[1].available, "unknown");
});
