const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const binding=require('../../src/features/WorkflowWorkspaceBinding.ts');
function hostFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'Win workflow host-')), other = path.join(root, 'other'); fs.mkdirSync(other);
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = ast.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === 'RealtimeTunnelPanelProvider');
  const method = ['apiWorkflowRun', 'apiWorkflowPlan', 'runApiWorkflowOperation', 'runSubmissionEvidence', 'waitForRunSubmissionEvidence']
    .map(name => cls.members.find(n => n.name?.getText(ast) === name).getText(ast)).join('\n');
  const state = { root, routeSwitch: false, activeSwitch: false, active: false }, calls = [];
  class LocalApiError extends Error { constructor() { super('active'); this.apiData = { blocker: { code: 'ACTIVE_PLAN_RUN_EXISTS' } }; } }
  const Provider = vm.runInNewContext(ts.transpileModule('class Provider {' + method + '}; Provider;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    { WorkflowBinding: binding, workspaceRoot: () => state.root, makeOpId: () => 'workflow-op', LocalApiError,
      PlanRunHost:require('../../src/extension/PlanRunHost.ts').PlanRunHost,EXTENSION_HOST_BOOT_NONCE:'test-host',
      mcpInvocation: { getStore: () => state.invocation },
      assertSingleProjectWorkspace: () => {}, simpleSftpIntegrationReadiness: () => ({ ready: true }),
      uniqueStrings: values => [...new Set(values)], stringArrayField: (value, key) => value[key] || [],
      operationResultPlanFile: row => row.planFile, samePlanSelection: (a, b) => a === b,
      errorMessage: error => error.message, resultStatus: row => row?.status, isUiCommandRemotePending: () => false, isUiCommandCancelled: () => false,
      ApiWorkflow_1: { selectWorkflowPlan: plans => ({ plan: plans[0], count: plans.length, total: plans.length, needsChoice: false }),
        structuredMissingInventory: () => [], buildWorkflowRoute: () => state.workflowRoute } });
  const p = new Provider(); p.localOperations = {}; p.markLocalOperationsDirty = () => calls.push('dirty'); p.postState = () => calls.push('post');
  p.context={globalStorageUri:{fsPath:root}};p.stampPlanRevision=body=>{body.planRevision='fixture-revision'};p.persistProjectLocalOperationsState=async()=>{};
  p.withSubmissionLease=async(_id,work)=>work();
  p.apiWorkflowPlan = async () => { if (state.routeSwitch) state.root = other; return { ready: true, plan: { planFile: 'a.yaml' }, calls: [{ params: { planFile: 'a.yaml', workspace: root } }] }; };
  p.assertPlanNotAlreadyActive = async () => { if (state.activeSwitch) state.root = other; if (state.active) throw new LocalApiError(); };
  p.runApiWorkflowOperation = async (_id, _route, owner) => { calls.push('operation'); assert.equal(owner.root, root); };
  return { p, state, root, other, calls, proto: Provider.prototype, ast, source };
}

test('new workflow acceptance checks its existing project permissions and supports ordinary UI calls', async () => {
  for (const mcp of [false, true]) {
    const f = hostFixture(), scopes = [];
    if (mcp) f.state.invocation = { permission: scope => scopes.push(scope) };
    const result = await f.p.apiWorkflowRun({});
    assert.equal(result.started, true);
    assert.equal(result.requestScope, 'workflow_submission');
    assert.deepEqual(scopes, mcp ? ['experiment', 'sync', 'agents'] : []);
    assert.equal(f.p.localOperations[result.operationId].submissionOperationId, 'plan-submit-' + result.operationId);
    assert.deepEqual(f.calls, ['dirty', 'post', 'operation']);
  }
});

test('actual Host API refuses mismatched/switched workspace and active PLAN before creating an orphan operation', async () => {
  const a = hostFixture(); await assert.rejects(a.p.apiWorkflowRun({ workspace: a.other }), /当前/); assert.deepEqual(a.calls, []);
  for (const mode of ['routeSwitch', 'activeSwitch']) { const f = hostFixture(); f.state[mode] = true; await assert.rejects(f.p.apiWorkflowRun({}), /变化/); assert.deepEqual(Object.keys(f.p.localOperations), []); }
  const f = hostFixture(); f.state.active = true; const out = await f.p.apiWorkflowRun({}); assert.equal(out.started, false); assert.deepEqual(Object.keys(f.p.localOperations), []);
});

test('gateway-injected confirmation metadata can resume the exact request but cannot alter its run inputs', async () => {
  const f=hostFixture();let args;
  f.p.resumePlanSubmission=async (...values)=>{args=values;return {ok:true,operationId:values[0],status:'queued'}};
  const result=await f.p.apiWorkflowRun({workspace:f.root,planFile:'a.yaml',operationId:'workflow-original',confirm:true});
  assert.equal(result.operationId,'workflow-original');assert.deepEqual(args,['workflow-original','a.yaml']);
  await assert.rejects(f.p.apiWorkflowRun({workspace:f.root,planFile:'a.yaml',operationId:'workflow-original',selectedWorkerIds:['different']}),/不能更改运行参数/);
});

test('PLAN validation fences project changes and revoked authorization before sync or preflight',async()=>{
 for(const mode of ['switch_metadata','revoke_pool','revoke_sync','success']){
  const f=hostFixture();let granted=true,syncs=0,preflights=0;
  const member=f.ast.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider').members.find(n=>n.name?.getText(f.ast)==='apiPlanValidate');
  const Provider=vm.runInNewContext(ts.transpileModule('class Provider {'+member.getText(f.ast)+'}; Provider;', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
   WorkflowBinding:binding,workspaceRoot:()=>f.state.root,fs:{stat:async()=>{throw Error('missing fixture marker')}},path,
   ApiWorkflow_1:{structuredMissingInventory:()=>[]},projectOutputGateDiagnostics:()=>({rows:[]}),simpleSftpIntegrationReadiness:()=>({ready:true}),
   mcpInvocation:{getStore:()=>({permission:scope=>{assert.equal(scope,'experiment');if(!granted)throw Error('AUTHORIZATION_REVOKED');}})},
   errorMessage:e=>e.message,planValidationFromResult:result=>result.validation
  });
  const p=new Provider();Object.assign(p,{projectContextGeneration:1,localPlanMetadata:{},setupConfig:{},lastWorkerProbes:{},apiFlowState:{},
   ensureRemoteAgentVersionConsistent:async()=>{},refreshLocalPlanMetadataForAction:async()=>{if(mode==='switch_metadata')f.state.root=f.other},
   apiResolveSelectedPlan:()=>({planFile:'p.yaml'}),projectTopologyAssessment:()=>({}),agentRuntimeDirs:()=>({workDir:'/fake'}),enabledWorkerConfigs:()=>[],
   stampPlanRevision:()=>{},assertPlanLocalConfigFiles:async()=>{},ensureWorkerPoolPlanTarget:async()=>{if(mode==='revoke_pool')granted=false},
   assertPlanSchedulerAgentReady:()=>{},ensureWorkerCodeReadyForPlanCheck:async()=>{syncs++;if(mode==='revoke_sync')granted=false},
   runPlanPreflight:async()=>{preflights++;return {validation:{ok:true},distributedPreview:{complete:false,unknownCount:1}}},apiPublicTopology:value=>value});
  if(mode==='switch_metadata')await assert.rejects(p.apiPlanValidate({}),/工作区已变化/);
  else {const result=await p.apiPlanValidate({});assert.equal(result.ok,mode==='success');if(mode!=='success')assert.match(result.missing[0].reason,/AUTHORIZATION_REVOKED/);else assert.equal(result.resourcePreview.complete,false);}
  assert.equal(syncs,mode==='revoke_sync'||mode==='success'?1:0);assert.equal(preflights,mode==='success'?1:0);
 }
});

test('plan code synchronization checks the caller fence after waiting for handoff',async()=>{
 const f=hostFixture(),member=f.ast.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider').members.find(n=>n.name?.getText(f.ast)==='syncCodeTargets');
 const Provider=vm.runInNewContext(ts.transpileModule('class Provider {'+member.getText(f.ast)+'}; Provider;', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {workspaceRoot:()=>f.root,assertRetryRequestCurrent:()=>{},UiCommandCancelled:class extends Error{}});
 const p=new Provider();let contacted=0;Object.assign(p,{boundedPromise:async()=>({safe:true}),projectContextIsCurrent:()=>true,assertKnownProjectBindingConflicts:()=>{},endCodeUploadHandoffLocal:()=>{},
  beginCodeUploadHandoffLocal:()=>({}),resolveCodeUploadTargetIdentityLocal:()=>({key:'fixture'}),noteCodeUploadTargetLocal:()=>{},workerActionTargets:()=>[],
  gateStateLocal:()=>({handoffs:new Map()}),awaitDispatchHandoffSafeLocal:async()=>({safe:true}),
  ensureSftpManagerCommand:async()=>{contacted++}});
 await assert.rejects(p.syncCodeTargets([{id:'worker'}],'plan-check',{projectContext:{root:f.root},assertCurrent:()=>{throw Error('AUTHORIZATION_REVOKED')}}),/AUTHORIZATION_REVOKED/);
 assert.equal(contacted,0);assert.equal(p.codeSyncInFlight,0);
});

test('ready workflow preflight has no blocker and blocked preflight retains its actual reason', async () => {
  const f = hostFixture(), p = f.p;
  Object.assign(p, { apiWorkflowPlan: f.proto.apiWorkflowPlan, projectContextGeneration: 1, localPlanMetadata: { plans: [{ planFile: 'a.yaml' }] },
    reconcileStalePlanRunOperations: async () => {}, refreshLocalPlanMetadata: async () => {}, projectTopologyAssessment: () => ({}), setupConfig: {},
    apiPlanValidate: async () => ({ missing: [], resourcePreview: {complete:false,unknownCount:1} }), apiPublicTopology: value => value, longRunningPlanRunOperations: () => [],
    buildPlanRuntimeEvidenceState: () => ({ schedulerStates: [], operations: {} }) });
  f.state.workflowRoute = { ready: true, phase: 'run', nextAction: 'workflow.run', missing: [] };
  const ready=await p.apiWorkflowPlan({});assert.equal(ready.blocker, null);assert.equal(ready.resourcePreview.complete,false);assert.equal(ready.resourcePreview.unknownCount,1);
  f.state.workflowRoute = { ready: false, phase: 'validate_plan', nextAction: 'plan.validate', missing: [{ reason: 'invalid plan' }] };
  assert.equal((await p.apiWorkflowPlan({})).blocker.code, 'VALIDATION_REQUIRED');
});

test('workflow request finishes against its current same-project records and the exact child request', async () => {
  for (const mode of ['same-project', 'workspace-changed', 'generation-changed', 'cleared']) {
    const f = hostFixture(), p = f.p, id = 'workflow-request', childId = 'plan-submit-' + id;
    p.projectContextGeneration = 1;
    p.localOperations[id] = { operationId: id, type: 'workflow-run', status: 'running', planFile: 'a.yaml', submissionOperationId: childId };
    p.runSubmissionEvidence = f.proto.runSubmissionEvidence;
    p.waitForRunSubmissionEvidence = async options => { f.calls.push(options); return null; };
    p.runActionCommand = async () => {
      p.localOperations = { ...p.localOperations, [childId]: { operationId: childId, type: 'run-plan', status: 'succeeded', localSubmissionProgress: true, planFile: 'a.yaml' },
        unrelated: { operationId: 'unrelated', type: 'run-plan', status: 'running', planFile: 'other.yaml' } };
      if (mode === 'workspace-changed') { f.state.root = f.other; p.localOperations = { 'other-project': { status: 'running' } }; }
      if (mode === 'generation-changed') { p.projectContextGeneration++; p.localOperations = { 'other-generation': { status: 'running' } }; }
      if (mode === 'cleared') delete p.localOperations[id];
    };
    await f.proto.runApiWorkflowOperation.call(p, id, { calls: [{ params: {} }] }, binding.bindWorkflowWorkspace(f.root, f.root));
    if (mode === 'same-project') {
      assert.equal(p.localOperations[id].status, 'succeeded');
      assert.equal(p.localOperations[id].submissionOperationId, childId);
      assert.equal(p.localOperations[id].receiptProvesExperimentCompletion, false);
    } else assert.equal(p.localOperations[id], undefined, 'stale or explicitly cleared requests must not be recreated');
  }
});

test('operation merge settles only the exact completed local child without presenting an experiment completion', () => {
  const f = hostFixture(), node = f.ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'mergeOperationRecords');
  const merge = vm.runInNewContext(ts.transpileModule(node.getText(f.ast) + '; mergeOperationRecords;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    { RunOperations_1: { mergeReconciledRunOperation: (old, next) => ({ ...old, ...next }) }, operationTerminal: row => ['completed', 'succeeded', 'failed', 'cancelled'].includes(row?.status) });
  for (const status of ['succeeded', 'failed', 'cancelled', 'queued']) {
    const records = { parent: { operationId: 'parent', type: 'workflow-run', status: 'running', error: 'old failure', planFile: 'a.yaml', submissionOperationId: 'plan-submit-parent' },
      'plan-submit-parent': { operationId: 'plan-submit-parent', type: 'run-plan', localSubmissionProgress: true, status, error: status === 'failed' ? 'current failure' : '', planFile: 'a.yaml', finishedAt: '2026-11-11T00:00:00Z' } };
    const merged = merge(records);
    assert.equal(merged.parent.status, status);
    assert.equal(merged.parent.submissionStatus, status);
    assert.equal(merged.parent.localSubmissionProgress, true);
    assert.equal(merged.parent.receiptProvesExperimentCompletion, false);
    assert.equal(merged.parent.error, status === 'failed' ? 'current failure' : '');
    assert.equal(records.parent.status, 'running');
    records.parent.planRevision = 'v1';
    records['plan-submit-parent'].planRevision = 'v2';
    assert.equal(merge(records).parent.status, 'running');
    records['plan-submit-parent'].planRevision = 'v1';
    records['plan-submit-parent'].operationId = 'plan-submit-different';
    assert.equal(merge(records).parent.status, 'running');
    records['plan-submit-parent'].operationId = 'plan-submit-parent';
    records['plan-submit-parent'].planFile = 'different.yaml';
    assert.equal(merge(records).parent.status, 'running');
  }
  const old = { parent: { operationId: 'parent', type: 'workflow-run', localSubmissionProgress: true, status: 'succeeded', submissionStatus: 'succeeded', submissionOperationId: 'plan-submit-parent', error: 'old failure' } };
  assert.equal(merge(JSON.parse(JSON.stringify(old))).parent.error, '');
  assert.equal(old.parent.error, 'old failure');
  old.parent.status = 'failed';assert.equal(merge(old).parent.error, 'old failure');
  for (const status of ['queued', 'succeeded', 'cancelled', 'unknown']) {
    const parent = { ...old.parent, status, submissionStatus: 'failed', message: 'current reason',
      error: status === 'unknown' ? 'current reason' : 'old failure', finishedAt: 'old time' };
    const child = { ...parent, type: 'run-plan', operationId: 'plan-submit-parent' };
    const merged = merge({ parent, 'plan-submit-parent': child });
    for (const row of Object.values(merged)) {
      assert.equal(row.submissionStatus, status);
      assert.equal(row.error, ['queued', 'succeeded'].includes(status) ? '' : 'current reason');
      if (status === 'queued') assert.equal(row.finishedAt, '');
    }
  }
});
