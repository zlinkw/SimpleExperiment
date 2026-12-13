const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { PlanRunHost } = require('../../src/extension/PlanRunHost.ts');
const queue = require('../../src/features/DistributedPlanQueue.ts');
const src = fs.readFileSync('src/extension/legacy.ts', 'utf8');
const ast = ts.createSourceFile('legacy.ts', src, ts.ScriptTarget.Latest, true);
const cls = ast.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === 'RealtimeTunnelPanelProvider');
function fixture(root) {
  const methods = cls.members.filter(n => ['resumePlanSubmission','cancelPlanRunSubmission'].includes(n.name?.getText(ast))).map(n => n.getText(ast)).join('\n');
  const globals = { PlanRunHost, DistributedPlanQueue: queue, AbortController, EXTENSION_HOST_BOOT_NONCE:'fixture-host',mcpInvocation:{getStore:()=>undefined},
    normalizePlanSelectionKey:v=>String(v).replace(/\\/g,'/'), isUiCommandCancelled:e=>e.name==='UiCommandCancelled', errorMessage:e=>e.message,
    submissionLeaseContext:{getStore:()=>({lease:{assertHeld:async()=>{}}})},releaseRetentionClaim:async()=>{}, UiCommandCancelled:Error };
  const Host = vm.runInNewContext(ts.transpileModule('class Host {'+methods+'};Host', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText, globals);
  const h = new Host(), context = {root};
  Object.assign(h,{context:{globalStorageUri:{fsPath:root}},captureProjectContext:()=>context,projectContextIsCurrent:c=>c===context,
    localOperations:{},resumedSubmissions:new Set(),distributedSubmissionEpochs:new Map(),distributedSubmissionAborts:new Map(),
    withSubmissionLease:async(_,work)=>work(),refreshLocalPlanMetadataForAction:async()=>{},stampPlanRevision:b=>{b.planRevision='r1'},
    beginSimpleSftpCapabilityLaunch(){},markLocalOperationsDirty(){},persistProjectLocalOperationsState:async()=>{},postState(){},
    runConfirmation:{cancel(){}},finishPlanSubmissionProgress(){},loadDistributedQueue:async()=>({plans:[]})});
  return h;
}
function failedWorkflow(host, id) {
  const child = 'plan-submit-' + id;
  const failed = { planFile: 'plans/a.yaml', status: 'failed', submissionStatus: 'failed', localSubmissionProgress: true,
    retryableSubmission: true, error: 'old worker failure', message: 'old worker failure', finishedAt: '2026-01-01T00:00:00Z' };
  host.localOperations[id] = { ...failed, operationId: id, type: 'workflow-run', submissionOperationId: child };
  host.localOperations[child] = { ...failed, operationId: child, type: 'run-plan' };
  const root = host.context.globalStorageUri.fsPath;
  const helpers = ['normalizeLocalOperationsState', 'readLocalOperationsEnvelope', 'readProjectLocalOperationsState', 'writeProjectLocalOperationsState'];
  const source = ast.statements.filter(node => ts.isFunctionDeclaration(node) && helpers.includes(node.name?.text))
    .map(node => node.getText(ast)).join('\n');
  const storage = vm.runInNewContext(ts.transpileModule(source + '\n({readProjectLocalOperationsState, writeProjectLocalOperationsState})',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    path, fs: fs.promises, PROJECT_LOCAL_OPERATIONS_PATH: 'simple_cluster/ui/local_operations.json',
    atomicWriteText: require('../../src/state/StateStore.ts').atomicWriteText,
  });
  host.persistProjectLocalOperationsState = () => storage.writeProjectLocalOperationsState(root, host.localOperations);
  return { child, read: () => storage.readProjectLocalOperationsState(root) };
}
test('queue reconciliation replaces failed parent and child receipts without dispatching again', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-linked-')), host = fixture(root);
  const id = 'workflow-run-link', { child, read } = failedWorkflow(host, id);
  await new PlanRunHost(host, root).save({ submissionOperationIdLocal: child, planFile: 'plans/a.yaml',
    planRevision: 'r1', submissionWorkflowId: 'q1', runRecovery: { stage: 'confirmed' } });
  host.runActionCommand = async () => assert.fail('must not dispatch again');
  await host.persistProjectLocalOperationsState();
  host.localOperations = await read();
  host.loadDistributedQueue = async () => ({ plans: [{ id: 'q1', planFile: 'plans/a.yaml', revision: 'r1', projectId: queue.canonicalProjectId(root) }] });
  const result = await host.resumePlanSubmission(id, 'plans/a.yaml');
  assert.equal(result.status, 'queued');
  assert.equal(result.operationId, id);
  const persisted = await read();
  for (const key of [id, child]) {
    assert.equal(persisted[key].status, 'queued');
    assert.equal(persisted[key].submissionStatus, 'queued');
    assert.equal(persisted[key].workflowId, 'q1');
    assert.equal(persisted[key].error, '');
    assert.equal(persisted[key].finishedAt, '');
    assert.equal(persisted[key].retryableSubmission, false);
  }
});
test('an exception without a submission result persists the current uncertainty on both receipts', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-interrupted-')), host = fixture(root);
  const id = 'workflow-run-interrupted', { child, read } = failedWorkflow(host, id);
  const store = new PlanRunHost(host, root);
  const input = { submissionOperationIdLocal: child, planFile: 'plans/a.yaml', planRevision: 'r1' };
  await store.save({ ...input, runRecovery: { stage: 'before_confirmation' } });
  host.runActionCommand = async () => {
    await store.save({ ...input, runRecovery: { stage: 'side_effects_unknown' } });
    throw new Error('interrupted after confirmation');
  };
  await assert.rejects(host.resumePlanSubmission(id), /interrupted after confirmation/);
  host.localOperations = await read();
  for (const key of [id, child]) {
    assert.equal(host.localOperations[key].status, 'unknown');
    assert.equal(host.localOperations[key].submissionStatus, 'unknown');
    assert.equal(host.localOperations[key].error, 'interrupted after confirmation');
  }
  host.runActionCommand = async () => assert.fail('unsafe replay');
  await assert.rejects(host.resumePlanSubmission(id), /SUBMISSION_OUTCOME_UNKNOWN/);
});
test('both cancellation routes persist the current reason on the exact workflow and child', async () => {
  for (const native of [true, false]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-cancel-pair-')), host = fixture(root);
    const id = 'workflow-run-cancel-pair', { child, read } = failedWorkflow(host, id);
    const store = new PlanRunHost(host, root);
    await store.save({ submissionOperationIdLocal: child, planFile: 'plans/a.yaml', planRevision: 'r1', runRecovery: { stage: 'before_confirmation' } });
    if (native) {
      host.runActionCommand = async () => {
        for (const row of Object.values(await read())) {
          assert.equal(row.status, 'running');
          assert.equal(row.submissionStatus, 'running');
          assert.equal(row.error, '');
        }
        throw Object.assign(Error('cancelled'), { code: 'SUBMISSION_CONFIRMATION_CANCELLED' });
      };
      await assert.rejects(host.resumePlanSubmission(child), /cancelled/);
    } else {
      const response = await host.cancelPlanRunSubmission(child);
      assert.equal(response.operationId, child);
    }
    assert.equal((await store.load(child)).recovery.cancelled, true);
    const persisted = await read();
    for (const key of [id, child]) {
      assert.equal(persisted[key].status, 'cancelled');
      assert.equal(persisted[key].submissionStatus, 'cancelled');
      assert.equal(persisted[key].retryableSubmission, false);
      assert.match(persisted[key].error, /取消/);
      assert.equal(persisted[key].error, persisted[key].message);
      assert.notEqual(persisted[key].finishedAt, '2026-01-01T00:00:00Z');
    }
    host.localOperations = persisted;
    await assert.rejects(host.resumePlanSubmission(id), /已取消/);
    assert.equal((await read())[id].submissionStatus, 'cancelled');
  }
});
test('original workflow ID resumes only its saved PLAN, and a second click cannot race it', async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-resume-')), h=fixture(root), id='workflow-run-original', child='plan-submit-'+id;
  const store=new PlanRunHost(h,root);
  await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',selectedWorkerIds:['w1'],runRecovery:{stage:'before_confirmation'}});
  h.localOperations[id]={operationId:id,submissionOperationId:child,status:'unknown'};
  let release, started, calls=0, received;const entered=new Promise(r=>started=r);
  h.runActionCommand=async(_,message)=>{calls++;received=message;started();await new Promise(r=>release=r);h.localOperations[child].status='queued';};
  await assert.rejects(h.resumePlanSubmission(id,'plans/b.yaml'),/其他 PLAN/);
  const running=h.resumePlanSubmission(id,'plans/a.yaml');await entered;
  await assert.rejects(h.resumePlanSubmission(id,'plans/a.yaml'),/正在处理/);assert.equal(calls,1);
  assert.equal(received.clientActionId,id);assert.deepEqual(received.selectedWorkerIds,['w1']);
  release();const result=await running;assert.equal(result.operationId,id);assert.equal(result.status,'queued');
});
test('same workflow replaces the previous failure with the current submission result across persistence', async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-current-error-')),h=fixture(root),id='workflow-run-current-error',child='plan-submit-'+id;
  await new PlanRunHost(h,root).save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_confirmation'}});
  h.localOperations[id]={operationId:id,submissionOperationId:child,type:'workflow-run',status:'running'};
  const node=cls.members.find(n=>n.name?.getText(ast)==='runApiWorkflowOperation');
  const first=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.runApiWorkflowOperation',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    PlanRunHost,WorkflowBinding:{assertWorkflowContext(){}},workspaceRoot:()=>root,submissionLeaseContext:{getStore:()=>({lease:{assertHeld:async()=>{}}})},
    isUiCommandRemotePending:()=>false,isUiCommandCancelled:()=>false,errorMessage:e=>e.message,console});
  h.runActionCommand=async()=>{throw Error('old worker failure')};await first.call(h,id,{calls:[{params:{}}]},{root});
  assert.equal(h.localOperations[id].status,'failed');assert.equal(h.localOperations[id].error,'old worker failure');
  const snapshots=[];h.persistProjectLocalOperationsState=async()=>snapshots.push(JSON.stringify(h.localOperations));
  h.runActionCommand=async()=>{assert.equal(h.localOperations[id].error,'');assert.equal(h.localOperations[id].finishedAt,'');
    h.localOperations[child]={...h.localOperations[child],status:'succeeded',message:'queued successfully',error:''};};
  const result=await h.resumePlanSubmission(id,'plans/a.yaml');assert.equal(result.operationId,id);assert.equal(result.status,'succeeded');
  const reloaded=JSON.parse(snapshots.at(-1));assert.equal(reloaded[id].status,'succeeded');assert.equal(reloaded[id].error,'');
  h.runActionCommand=async()=>{h.localOperations[child]={...h.localOperations[child],status:'failed',message:'new failure',error:'new failure'};};
  await h.resumePlanSubmission(id,'plans/a.yaml');const failed=JSON.parse(snapshots.at(-1));assert.equal(failed[id].status,'failed');assert.equal(failed[id].error,'new failure');
});
test('unknown old state and mismatched queue never cause replay; matching queue is only observed',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-unknown-')),h=fixture(root),id='workflow-run-old',child='plan-submit-'+id;
  h.localOperations[id]={operationId:id,submissionOperationId:child,status:'running'};let executions=0;h.runActionCommand=async()=>{executions++;};
  await assert.rejects(h.resumePlanSubmission(id,'plans/a.yaml'),/SUBMISSION_RECOVERY_UNKNOWN/);assert.equal(h.localOperations[id].status,'unknown');
  assert.equal(h.localOperations[id].submissionStatus, 'unknown');
  const { read } = failedWorkflow(h, id);
  const store=new PlanRunHost(h,root);
  await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',submissionWorkflowId:'q1',runRecovery:{stage:'confirmed'}});
  await assert.rejects(h.resumePlanSubmission(id,'plans/a.yaml'),/SUBMISSION_OUTCOME_UNKNOWN/);assert.match(h.localOperations[id].error,/SUBMISSION_OUTCOME_UNKNOWN/);
  h.localOperations = await read();
  for (const row of Object.values(h.localOperations)) {
    assert.equal(row.status, 'unknown');
    assert.equal(row.submissionStatus, 'unknown');
    assert.match(row.error, /SUBMISSION_OUTCOME_UNKNOWN/);
  }
  h.loadDistributedQueue=async()=>({plans:[{id:'q1',planFile:'plans/a.yaml',revision:'r1',projectId:'foreign'}]});
  await assert.rejects(h.resumePlanSubmission(id,'plans/a.yaml'),/不匹配/);
  h.loadDistributedQueue=async()=>({plans:[{id:'q1',planFile:'plans/a.yaml',revision:'r1',projectId:queue.canonicalProjectId(root)}]});
  const result=await h.resumePlanSubmission(id,'plans/a.yaml');assert.equal(result.operationId,id);assert.equal(result.workflowId,'q1');assert.equal(executions,0);
});
test('only a preconfirmation intent may be cancelled; cancellation persists and cannot resume',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-cancel-')),h=fixture(root),id='workflow-run-cancel',child='plan-submit-'+id,store=new PlanRunHost(h,root);
  h.localOperations[id]={operationId:id,submissionOperationId:child,status:'unknown'};
  await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'confirmed'}});
  await assert.rejects(h.cancelPlanRunSubmission(id),/SUBMISSION_OUTCOME_UNKNOWN/);
  await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_confirmation'}});
  const result=await h.cancelPlanRunSubmission(id);assert.equal(result.operationId,id);assert.equal((await store.load(child)).recovery.cancelled,true);
  await assert.rejects(h.resumePlanSubmission(id,'plans/a.yaml'),/已取消/);
  assert.equal(h.localOperations[id].submissionStatus, 'cancelled');
});
test('the real workflow entry persists the recoverable intent and parent before returning its receipt',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-receipt-')),id='workflow-run-receipt';
  const node=cls.members.find(n=>n.name?.getText(ast)==='apiWorkflowRun');let parentPersisted=false,background=false;
  const method=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.apiWorkflowRun',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    PlanRunHost,workspaceRoot:()=>root,makeOpId:()=>id,EXTENSION_HOST_BOOT_NONCE:'host-a',mcpInvocation:{getStore:()=>undefined},
    WorkflowBinding:{bindWorkflowWorkspace:()=>({root}),assertPlanSeedContract(){},assertWorkflowWorkspace(){}},LocalApiError:class extends Error{} });
  const h={context:{globalStorageUri:{fsPath:root}},localOperations:{},apiWorkflowPlan:async()=>({ready:true,plan:{planFile:'plans/a.yaml'},calls:[{params:{planFile:'plans/a.yaml',selectedWorkerIds:['w1']}}]}),
    assertPlanNotAlreadyActive:async()=>{},stampPlanRevision:b=>{b.planRevision='r1'},markLocalOperationsDirty(){},
    persistProjectLocalOperationsState:async()=>{parentPersisted=true},postState(){},runApiWorkflowOperation:async()=>{assert.equal(parentPersisted,true);background=true}};
  const receipt=await method.call(h,{planFile:'plans/a.yaml'});assert.equal(receipt.operationId,id);assert.equal(background,true);
  const saved=await new PlanRunHost(h,root).load('plan-submit-'+id);
  assert.equal(saved.recovery.stage,'before_confirmation');assert.equal(saved.input.planRevision,'r1');assert.deepEqual(saved.input.selectedWorkerIds,['w1']);
});
test('native cancellation updates the parent even if its child still reports running',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-native-cancel-')),h=fixture(root),id='workflow-run-cancel-native',child='plan-submit-'+id,store=new PlanRunHost(h,root);
  await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_confirmation'}});
  h.localOperations[id]={operationId:id,submissionOperationId:child,status:'unknown'};
  h.runActionCommand=async()=>{throw Object.assign(Error('cancelled'),{code:'SUBMISSION_CONFIRMATION_CANCELLED'})};
  await assert.rejects(h.resumePlanSubmission(id,'plans/a.yaml'),/cancelled/);
  assert.equal(h.localOperations[id].status,'cancelled');assert.match(h.localOperations[id].error,/取消/);assert.equal(h.localOperations[child].status,'cancelled');assert.equal((await store.load(child)).recovery.cancelled,true);
});
test('different hosts cannot concurrently resume the same receipt',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-lease-'));
  const node=cls.members.find(n=>n.name?.getText(ast)==='withSubmissionLease');
  const leaseContext=new (require('node:async_hooks').AsyncLocalStorage)();
  const fn=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.withSubmissionLease',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    workspaceRoot:()=>root,path,cleanupDigest:require('../../src/features/PlanCleanup.ts').cleanupDigest,submissionLeaseContext:leaseContext});
  const {HostOperationLeaseManager}=require('../../src/core/HostOperationLease.ts');
  const leasePath=path.join(root,'leases.json');
  const a={hostOperationLease:new HostOperationLeaseManager({leasePath,windowId:'resume-a'})};
  const b={hostOperationLease:new HostOperationLeaseManager({leasePath,windowId:'resume-b'})};
  let entered,release;const started=new Promise(r=>entered=r);
  const pending=fn.call(a,'plan-submit-same',async()=>{entered();await new Promise(r=>release=r)});await started;
  await assert.rejects(fn.call(b,'plan-submit-same',async()=>assert.fail('must not execute')),e=>e.code==='RESOURCE_CONFLICT');
  release();await pending;await fn.call(b,'plan-submit-same',async()=>{});
});
test('direct UI submission persists its revision and intent before entering the normal command',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-ui-intent-')),id='plan-submit-ui-one',storage=new (require('node:async_hooks').AsyncLocalStorage)();
  const node=cls.members.find(n=>n.name?.getText(ast)==='runActionCommand');
  const fn=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.runActionCommand',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    PlanRunHost,submissionLeaseContext:storage,UiCommandCancelled:Error});
  const context={root},host={context:{globalStorageUri:{fsPath:root}},planSubmissionOperationId:()=>id,planSubmissionBatchFor:()=>undefined,
    captureProjectContext:()=>context,projectContextIsCurrent:c=>c===context,actionBody:()=>({planFile:'plans/a.yaml'}),refreshLocalPlanMetadataForAction:async()=>{},
    stampPlanRevision:body=>{body.planRevision='r1'},withSubmissionLease:async(_,work)=>storage.run({lease:{assertHeld:async()=>{}}},work)};
  host.runActionCommand=async(command,message)=>{const saved=await new PlanRunHost(host,root).load(id);assert.equal(saved.input.command,'reproducePlan');assert.equal(saved.input.planRevision,'r1');assert.equal(saved.recovery.stage,'before_confirmation');assert.equal(message.planRevision,'r1');return command};
  assert.equal(await fn.call(host,'reproducePlan',{clientActionId:'ui-one'}),'reproducePlan');
});
test('a direct UI submission preserves its own operation ID and reproduction command on resume',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-ui-resume-')),h=fixture(root),id='plan-submit-ui-one';
  await new PlanRunHost(h,root).save({submissionOperationIdLocal:id,command:'reproducePlan',planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_confirmation'}});
  h.localOperations[id]={operationId:id,type:'run-plan',status:'unknown'};
  h.runActionCommand=async(command,message)=>{assert.equal(command,'reproducePlan');assert.equal(message.clientActionId,'ui-one');h.localOperations[id].status='queued'};
  const result=await h.resumePlanSubmission(id,'plans/a.yaml');assert.equal(result.operationId,id);assert.equal(result.status,'queued');
});
test('project reload publishes recoverable, missing and cancelled submission truth to the panel',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-load-')),h=fixture(root),store=new PlanRunHost(h,root);
  const ids=['workflow-run-pending','workflow-run-missing','workflow-run-cancelled'];
  await store.save({submissionOperationIdLocal:'plan-submit-'+ids[0],planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_confirmation'}});
  await store.save({submissionOperationIdLocal:'plan-submit-'+ids[2],planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_confirmation',cancelled:true}});
  const records=Object.fromEntries(ids.map(id=>[id,{operationId:id,type:'workflow-run',status:'running',hostNonce:'old'}]));
  const node=cls.members.find(n=>n.name?.getText(ast)==='loadProjectLocalOperationsState');
  const load=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.loadProjectLocalOperationsState',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    PlanRunHost,EXTENSION_HOST_BOOT_NONCE:'new',readProjectLocalOperationsState:()=>{},withoutRetiredOperations:v=>v,compactOperationRecords:v=>v,
    LOCAL_OPERATION_RECORD_LIMIT:100,TERMINAL_OPERATION_RECORD_LIMIT:100,errorMessage:e=>e.message,path,cleanupDigest:require('../../src/features/PlanCleanup.ts').cleanupDigest});
  let posts=0;h.localOperationsRevision=0;h.readCurrentProjectState=async()=>({current:true,value:records});h.retiredOperationIds=()=>new Set();h.postState=()=>posts++;
  await load.call(h);assert.equal(h.localOperations[ids[0]].status,'unknown');assert.equal(h.localOperations[ids[0]].retryableSubmission,true);
  assert.equal(h.localOperations[ids[1]].status,'unknown');assert.equal(h.localOperations[ids[1]].retryableSubmission,false);
  assert.equal(h.localOperations[ids[2]].status,'cancelled');assert.equal(posts,1);assert.equal(h.localOperationsDirty,false);
  const target=path.resolve(root,'simple_cluster','state','simple-experiment','submission-'+require('../../src/features/PlanCleanup.ts').cleanupDigest('plan-submit-'+ids[0]));
  h.hostOperationLease={inspect:async()=>({records:[{actionType:'planSubmission',resources:[{server:'local',target}]}]})};
  const live={...records,[ids[0]]:{...records[ids[0]],status:'running'}};h.readCurrentProjectState=async()=>({current:true,value:live});
  await load.call(h);assert.equal(h.localOperations[ids[0]].status,'running');
});
test('parent history loss preserves workflow identity and safe confirmed-stage retry needs new approval',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-parent-lost-')),h=fixture(root),id='workflow-run-lost',child='plan-submit-'+id,store=new PlanRunHost(h,root);
  await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',existingOutputChoice:'rerun_all',runRecovery:{stage:'before_side_effects'}});
  h.runActionCommand=async(_,message)=>{assert.equal(message.clientActionId,id);assert.equal(message.existingOutputChoice,undefined);h.localOperations[child].status='queued'};
  const result=await h.resumePlanSubmission(id,'plans/a.yaml');assert.equal(result.operationId,id);assert.equal(result.status,'queued');
  await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'side_effects_unknown'}});
  await assert.rejects(h.resumePlanSubmission(id,'plans/a.yaml'),/SUBMISSION_OUTCOME_UNKNOWN/);
  const other=fixture(fs.mkdtempSync(path.join(os.tmpdir(),'workflow-foreign-')));
  await assert.rejects(other.resumePlanSubmission(id,'plans/a.yaml'),/SUBMISSION_RECOVERY_UNKNOWN/);
});
test('a local progress placeholder is not submission evidence',()=>{
  const node=cls.members.find(n=>n.name?.getText(ast)==='runSubmissionEvidence');
  const evidence=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.runSubmissionEvidence',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{resultStatus:()=>''});
  const id='plan-submit-workflow-run-progress',row={operationId:id,type:'run-plan',status:'running',localSubmissionProgress:true};
  const h={localOperations:{[id]:row}};assert.equal(evidence.call(h,row,new Set()),null);
  assert.equal(evidence.call(h,{...row,status:'succeeded'},new Set()).submissionStatus,'succeeded');
});
test('missing parent still cancels its exact project receipt before side effects',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-parent-cancel-')),h=fixture(root),id='workflow-run-no-parent',child='plan-submit-'+id;
  const store=new PlanRunHost(h,root);await store.save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_side_effects'}});
  const result=await h.cancelPlanRunSubmission(id);assert.equal(result.operationId,id);assert.equal((await store.load(child)).recovery.cancelled,true);
});
test('the workflow records an explicit early failure instead of completing from its running placeholder',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-early-')),id='workflow-run-early',child='plan-submit-'+id,host=fixture(root);
  await new PlanRunHost(host,root).save({submissionOperationIdLocal:child,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:{stage:'before_confirmation'}});
  host.localOperations[id]={operationId:id,status:'running'};
  host.runActionCommand=async()=>{host.localOperations[child]={operationId:child,type:'run-plan',localSubmissionProgress:true,status:'failed',message:'SFTP not ready'};};
  host.postState=()=>{};host.markLocalOperationsDirty=()=>{};
  const node=cls.members.find(n=>n.name?.getText(ast)==='runApiWorkflowOperation');
  const fn=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.runApiWorkflowOperation',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    PlanRunHost,WorkflowBinding:{assertWorkflowContext(){}},workspaceRoot:()=>root,submissionLeaseContext:{getStore:()=>({lease:{assertHeld:async()=>{}}})},
    isUiCommandRemotePending:()=>false,isUiCommandCancelled:()=>false,errorMessage:e=>e.message,console});
  await fn.call(host,id,{calls:[{params:{}}]},{root});
  assert.equal(host.localOperations[id].status,'failed');assert.equal(host.localOperations[id].retryableSubmission,true);assert.match(host.localOperations[id].message,/SFTP/);
});
test('single and selected-batch submissions persist a safe checkpoint before code preparation',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'workflow-checkpoint-'));
  const node=cls.members.find(n=>n.name?.getText(ast)==='finishDistributedPlanSubmission');
  const fn=vm.runInNewContext(ts.transpileModule('class Host {'+node.getText(ast)+'};Host.prototype.finishDistributedPlanSubmission',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    PlanRunHost,workspaceRoot:()=>root,stringField:(m,k)=>m?.[k]||'',submissionLeaseContext:{getStore:()=>undefined},WorkflowBinding:{bindWorkflowWorkspace:()=>({root}),assertWorkflowWorkspace(){}}});
  for (const batch of [false,true]) {
    const id='plan-submit-'+(batch?'selected-plan-one':'single-one'),host={context:{globalStorageUri:{fsPath:root}},localOperations:{[id]:{}},distributedSubmissionEpochs:new Map(),
      planSubmissionOperationId:()=>id,submissionStillCurrent:()=>true,waitForPlanSubmission:async(_m,work)=>work(),distributedCodeVersionHold:async()=>{throw Error('sync preparation failed')},reportPlanStage(){}};
    const body={workspace:root,planFile:'plans/a.yaml',planRevision:'r1',runRecovery:batch?{}:{stage:'confirmed'},...(batch?{submissionBatchLocal:{}}:{})};
    await assert.rejects(fn.call(host,'runPlan',{}, {},body),/sync preparation failed/);
    const saved=await new PlanRunHost(host,root).load(id);assert.equal(saved.recovery.stage,'before_side_effects');assert.equal(saved.input.planRevision,'r1');
  }
});
