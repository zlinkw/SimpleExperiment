const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const Q=require('../../src/features/DistributedPlanQueue.ts');
const R=require('../../src/features/OutputIsolationRecovery.ts');
const {OutputIsolationRecoveryHost,queueOutputIsolationRecovery}=require('../../src/extension/OutputIsolationRecoveryHost.ts');
const {verifyDeclaredTargetsOnNodes}=require('../../src/extension/PlanCleanupTargetVerification.ts');

function fixture(){
 let now=100000,busy='busy',state='absent',queue={schemaVersion:1,plans:[{id:'plan',projectId:'project',planFile:'plans/p.yaml',revision:'rev',codeFingerprint:'code',resultPathPolicy:'declared',jobs:[
  {index:0,case:'bus',seed:42,status:'pending',outputDir:'work/0',collectionResultCsv:'results/0.csv',outputIsolationBlocked:{reason:'SimpleSFTP files.cleanup.execute：[ACTIVE_TRANSFER]',stage:'execute',declarationKey:'work/0',observedAt:'initial'}},
  {index:1,case:'pad',seed:42,status:'completed',outputDir:'work/1',commandId:'completed-command',workerId:'w',artifacts:{preserved:true}}]}]};
 const calls=[];let onInspect;
 const ports={now:()=>now,load:async()=>structuredClone(queue),save:async mutate=>{queue=mutate(queue)},assertCurrent(){},
  busy:async()=>{calls.push('busy');return{state:busy}},inspect:async()=>{calls.push('inspect');await onInspect?.();return{state}}};
 return {ports,calls,get queue(){return queue},advance(){now+=31000},idle(){busy='idle'},state(value){state=value},onInspect(fn){onInspect=fn}};
}
test('explicit interrupted batch recovery releases only its stale reservation before fresh inspection; active reviews stay protected',async()=>{
 for(const state of ['absent','unknown','active','changed']){
  const f=fixture(),root=process.cwd();f.queue.plans[0].projectId=Q.canonicalProjectId(root);f.idle();
  const j=f.queue.plans[0].jobs[0],done=structuredClone(f.queue.plans[0].jobs[1]);
  j.manualDispatch={workerId:'w',gpuId:'0',stage:'preparing',origin:'server_queue',batchId:'interrupted-window'};
  const calls=[],h={manualDispatchInFlight:new Set(state==='active'?['live-review']:[]),captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,
   workerCodeSyncTargets:()=>[{id:'w',remotePath:'/project'}],loadDistributedQueue:f.ports.load,
   saveDistributedQueue:async(_root,_q,o)=>{if(state==='changed')f.queue.plans[0].jobs[0].commandId='new-command';await f.ports.save(o.mutateLatest)},
   postState(){},requestDistributedQueueRefresh(){calls.push('wake')},simpleSftpApiCall:async()=>{calls.push('busy');return{ok:true,instanceId:'i',busy:{schemaVersion:1,busy:false}}},
   planCleanupHost:()=>({inspectPendingOutputTargets:async()=>{calls.push('inspect');return{state}}})};
  // Background recovery never steals a persisted preparing reservation.
  await queueOutputIsolationRecovery(h,root);assert.deepEqual(calls,[]);assert.ok(j.manualDispatch);
  const work=new OutputIsolationRecoveryHost(h,root).fromUi({planId:'plan',planFile:'plans/p.yaml',jobIndex:0});
  if(state==='active'||state==='changed'){
   await assert.rejects(work,/审核|变化|正在/);assert.deepEqual(calls,[]);
   if(state==='active')assert.equal(f.queue.plans[0].jobs[0].manualDispatch.batchId,'interrupted-window');
   else assert.equal(f.queue.plans[0].jobs[0].commandId,'new-command');
  }else{
   const result=await work;assert.equal(result.status,state==='absent'?'queued':'blocked');
   assert.equal(f.queue.plans[0].jobs[0].manualDispatch,undefined);
   if(state==='absent')assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked,undefined);
   else assert.ok(f.queue.plans[0].jobs[0].outputIsolationBlocked);
   assert.deepEqual(calls,state==='absent'?['busy','inspect','wake']:['busy','inspect']);
  }
  assert.deepEqual(f.queue.plans[0].jobs[1],done);
 }
});
test('an old isolation button cannot release a different batch, block or output at the same job index',async()=>{
 const root=process.cwd();
 for(const patch of [{isolationObservedAt:'older'},{isolationDeclarationKey:'work/other'},{isolationBatchId:'previous'},{isolationBatchId:''}]){
  const f=fixture(),plan=f.queue.plans[0];plan.projectId=Q.canonicalProjectId(root);
  plan.jobs[0].manualDispatch={workerId:'w',gpuId:'0',stage:'preparing',origin:'server_queue',batchId:'latest'};
  const before=structuredClone(f.queue);
  const h={captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,workerCodeSyncTargets:()=>[],loadDistributedQueue:f.ports.load,
   saveDistributedQueue(){assert.fail('an old button must not clear the reservation')}};
  const result=await new OutputIsolationRecoveryHost(h,root).fromUi({planId:plan.id,planFile:plan.planFile,jobIndex:0,
   isolationObservedAt:'initial',isolationDeclarationKey:'work/0',isolationBatchId:'latest',...patch});
  assert.equal(result.status,'changed');assert.deepEqual(f.queue,before);
 }
});
test('explicit rechecks retain the clicked identity across reloads, including after releasing an interrupted review',async()=>{
 const root=process.cwd();
 for(const mode of ['before-inspection','after-release','before-review','new-attempt','new-command','new-outputs','same-block']){
  const f=fixture(),plan=f.queue.plans[0],calls=[];plan.projectId=Q.canonicalProjectId(root);
  if(mode==='after-release')plan.jobs[0].manualDispatch={workerId:'w',gpuId:'0',stage:'preparing',origin:'server_queue',batchId:'original'};
  let loads=0;
  const h={captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,workerCodeSyncTargets:()=>[],
   loadDistributedQueue:async()=>{
    if(++loads===(mode==='before-review'?3:2)){
     const job=f.queue.plans[0].jobs[0];
     if(mode==='new-attempt')job.attempt=2;
     else if(mode==='new-command')job.nextCommandId='replacement-command';
      else if(mode==='new-outputs')job.outputs=['changed/result.json'];
     else if(mode==='same-block')job.outputIsolationBlocked.recovery={state:'waiting_transfer',checkedAt:'later'};
     else if(mode==='before-review')job.outputIsolationBlocked.observedAt='replacement';
     else job.outputDir=job.outputIsolationBlocked.declarationKey='work/replacement';
    }
    return f.ports.load();
   },
   saveDistributedQueue:async(_root,_q,o)=>f.ports.save(o.mutateLatest),postState(){},requestDistributedQueueRefresh(){calls.push('wake')},
   simpleSftpApiCall:async()=>{calls.push('busy');return{ok:true,instanceId:'i',busy:{schemaVersion:1,busy:false}}},
   planCleanupHost:()=>({inspectPendingOutputTargets:async()=>{calls.push('inspect');return{state:mode==='before-review'?'present':'absent'}}})};
  const result=await new OutputIsolationRecoveryHost(h,root).fromUi({planId:plan.id,planFile:plan.planFile,jobIndex:0,
   isolationObservedAt:'initial',isolationDeclarationKey:'work/0',isolationBatchId:mode==='after-release'?'original':''});
  assert.equal(result.status,mode==='same-block'?'queued':'changed',mode);
  assert.deepEqual(calls,mode==='same-block'?['busy','inspect','wake']:mode==='before-review'?['busy','inspect']:[],mode);
  assert.equal(!!f.queue.plans[0].jobs[0].outputIsolationBlocked,mode!=='same-block',mode);
 }
});
test('MCP isolation recheck fences cancellation and authorization at queued publication',async()=>{
 const {mcpInvocation}=require('../../src/mcp/Invocation.ts');
 for(const mode of ['normal','revoke-before','cancel-before','revoke-after']){
  const f=fixture(),root=process.cwd(),controller=new AbortController();f.queue.plans[0].projectId=Q.canonicalProjectId(root);f.idle();
  let granted=true,writes=0,wakes=0;const invocation={permission(){if(!granted)throw Error('AUTHORIZATION_REVOKED')},workers:()=>[]};
  const h={client:{},captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,workerCodeSyncTargets:()=>[{id:'w',remotePath:'/project'}],
   loadDistributedQueue:f.ports.load,saveDistributedQueue:async(_root,_q,o)=>{
    const updated=o.mutateLatest(structuredClone(f.queue));
    if(mode==='revoke-before')granted=false;if(mode==='cancel-before')controller.abort(Error('request cancelled'));
    o.recallAssertCurrent();await f.ports.save(()=>updated);writes++;
    if(mode==='revoke-after')granted=false;
   },postState(){},requestDistributedQueueRefresh(){wakes++},
   simpleSftpApiCall:async()=>({ok:true,instanceId:'i',busy:{schemaVersion:1,busy:false}}),
   planCleanupHost:()=>({inspectPendingOutputTargets:async()=>({state:'absent'})})};
  const run=()=>new OutputIsolationRecoveryHost(h,root,controller.signal).fromUi({_api:true,planId:'plan',planFile:'plans/p.yaml',jobIndex:0});
  if(mode==='normal')assert.equal((await mcpInvocation.run(invocation,run)).status,'queued');
  else await assert.rejects(mcpInvocation.run(invocation,run),mode==='revoke-after'?/原项目.*已保存/:/AUTHORIZATION_REVOKED|request cancelled/);
  assert.equal(writes,mode==='normal'||mode==='revoke-after'?1:0);assert.equal(wakes,0);
  assert.equal(!!f.queue.plans[0].jobs[0].outputIsolationBlocked,writes===0);
 }
});
test('scoped isolation inventory rechecks authorization after the queue wait before Worker reads',async()=>{
 const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm');
 const source=fs.readFileSync(path.resolve('src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true),methods=[];
 function visit(n){if(ts.isMethodDeclaration(n)&&['readWorkerTaskSnapshot','refreshWorkerTaskSnapshot'].includes(n.name.getText(tree)))methods.push(n.getText(tree));ts.forEachChild(n,visit)}visit(tree);assert.equal(methods.length,2);
 const root=process.cwd(),Host=vm.runInNewContext(ts.transpileModule('class Host {'+methods.join('\n')+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {workspaceRoot:()=>root,crypto:require('node:crypto'),cleanupDigest:()=>'',setTimeout,clearTimeout,AbortController,Promise,Error});
 let granted=true,sends=0,release;const waiting=new Promise(resolve=>release=resolve),h=new Host();
 Object.assign(h,{client:{clients:new Map(),getWorkerTasks:async()=>{sends++;return{queryComplete:true}}},workerTaskRequests:new Map(),loadDistributedQueue:async()=>{await waiting;return{plans:[]}}});
 const pending=h.readWorkerTaskSnapshot('w',{fresh:true,inventoryOnly:true,declarations:[],assertCurrent:()=>{if(!granted)throw Error('AUTHORIZATION_REVOKED')}});
 granted=false;release();await assert.rejects(pending,/AUTHORIZATION_REVOKED/);assert.equal(sends,0);
});
test('native review inventory callers retain the request guard through queue waits',async()=>{
 const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm');
 const {mcpInvocation}=require('../../src/mcp/Invocation.ts'),progress=require('../../src/features/WorkerProgressQuery.ts');
 function extract(file,names){const source=fs.readFileSync(path.resolve(file),'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true),found=[];
  function visit(n){if(ts.isMethodDeclaration(n)&&names.includes(n.name.getText(tree)))found.push(n.getText(tree));ts.forEachChild(n,visit)}visit(tree);assert.equal(found.length,names.length);return found.join('\n');}
 const root=process.cwd(),methods=extract('src/extension/legacy.ts',['readWorkerTaskSnapshot','refreshWorkerTaskSnapshot','assertPlanSubmissionWorkers']);
 const globals={workspaceRoot:()=>root,crypto:require('node:crypto'),cleanupDigest:()=>'',cleanupRelative:x=>x,canonicalProjectId:()=>root,
  runReplacementKey:()=>'',replaceRunOutputs:async()=>({choice:'rerun_missing',selectedIndices:[0],blocked:[]}),
  WorkerProgressQuery:progress,WorkerTaskQuery:{assertLaunchObservations(){}},workerTaskSnapshotPayload:x=>x,
  planValidationFromResult:x=>x.validation,errorMessage:e=>e.message,mcpInvocation,setTimeout,clearTimeout,AbortController,AbortSignal,Promise,Error};
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+methods+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,globals);
 const replace=extract('src/extension/PlanRunHost.ts',['replace']);
 const Run=vm.runInNewContext(ts.transpileModule('class Run { constructor(host,root){this.host=host;this.root=root} async save(){} '+replace+'};Run',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,globals);
 for(const caller of ['submission','replacement'])for(const revoked of [false,true]){
  let granted=true,sends=0,release,entered;const waiting=new Promise(r=>release=r),ready=new Promise(r=>entered=r),context={root},h=new Host();
  const assertCurrent=()=>{if(!granted)throw Error('AUTHORIZATION_REVOKED')};
  Object.assign(h,{client:{clients:new Map(),getWorkerTasks:async()=>{sends++;return{queryComplete:true,capabilities:{declaredResultQuery:1},declaredResults:[{index:0,outputDir:'work/0'}],tasks:[]}}},
   workerTaskRequests:new Map(),taskLifecycleProtocol:2,lastCodeSyncState:{fingerprint:'code'},loadDistributedQueue:async()=>{entered();await waiting;return{plans:[]}},
   captureProjectContext:()=>context,projectContextIsCurrent:c=>c===context,workerActionTargets:()=>[{id:'w',host:'h',port:22,user:'u',project_dir:'/p'}],
   effectiveConnectionMode:()=> 'workers',submissionWorkerProbes:async()=>({w:{capabilities:{endpoints:{declaredCommand:1,declaredJobPaths:true,formalJobIdentityEnv:1,taskShellEnvironment:1,taskManualShell:1,projectManagedValidation:1}}}}),
   assertExecutionWorkersReady(){},assertExecutionCondaEnvReady(){},planCleanupHost:()=>({service:{}})});
  const validation={execution_mode:'train',jobs:[{index:0,output_dir:'work/0',command:'python fixture.py'}]},body={planFile:'plans/p.yaml',planRevision:'r',options:{}};
  const invoke=()=>caller==='submission'?h.assertPlanSubmissionWorkers(body,{validation},assertCurrent):new Run(h,root).replace({id:'p',planFile:body.planFile},body,validation,assertCurrent);
  const pending=mcpInvocation.run({permission:assertCurrent,workers:()=>[]},invoke);await ready;if(revoked)granted=false;release();
  if(revoked)await assert.rejects(pending,/AUTHORIZATION_REVOKED/);else await pending;
  assert.equal(sends,revoked?0:1,caller);
 }
});
test('busy transfer followed by fresh absence automatically requeues only the unstarted job, including across reload',async()=>{
 const f=fixture(),done=structuredClone(f.queue.plans[0].jobs[1]);
 await R.refreshOutputIsolation(f.ports);assert.deepEqual(f.calls,['busy']);
 assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked.recovery.state,'waiting_transfer');
 const restored=Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(f.queue)));
 assert.ok(restored.plans[0].jobs[0].outputIsolationBlocked);
 f.idle();f.advance();const outcomes=await R.refreshOutputIsolation(f.ports);
 assert.equal(outcomes[0].state,'resumed');assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked,undefined);
 assert.equal(f.queue.plans[0].jobs[0].status,'pending');assert.equal(f.queue.plans[0].jobs[0].localQueueOnly,true);
 assert.deepEqual(f.queue.plans[0].jobs[1],done);assert.deepEqual(f.calls,['busy','busy','inspect']);
});
test('existing outputs require review; unknown filesystem answers preserve the dispatch gate and retry',async()=>{
 for(const [state,expected] of [['present','review_required'],['unknown','unknown']]){
  const f=fixture();f.idle();f.state(state);await R.refreshOutputIsolation(f.ports);
  assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked.recovery.state,expected);
  assert.equal(Q.allocateAvailable(f.queue,[{workerId:'w',online:true,codeFingerprint:'code',declaredJobPaths:true,idleGpuIds:['0']}]).dispatches.length,0);
  assert.deepEqual(f.calls,['busy','inspect']);await R.refreshOutputIsolation(f.ports);assert.deepEqual(f.calls,['busy','inspect']);
  f.advance();f.state('absent');await R.refreshOutputIsolation(f.ports);assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked,undefined);
 }
});
test('completion, a new command or changed declarations during recheck cannot be overwritten by late absence',async()=>{
 for(const mutate of [j=>j.status='completed',j=>j.commandId='new-command',j=>j.outputDir='work/changed']){
  const f=fixture();f.idle();f.onInspect(()=>mutate(f.queue.plans[0].jobs[0]));
  const result=await R.refreshOutputIsolation(f.ports);assert.equal(result.length,0);assert.ok(f.queue.plans[0].jobs[0].outputIsolationBlocked);
 }
});
test('permanent path conflicts and mixed blockers never enter automatic transfer-busy recovery',async()=>{
 const f=fixture(),j=f.queue.plans[0].jobs[0];j.outputIsolationBlocked.code='PREVIEW_EXPIRED';
 await R.refreshOutputIsolation(f.ports);assert.deepEqual(f.calls,[]);
 j.outputIsolationBlocked.code='ACTIVE_TRANSFER';j.outputIsolationBlocked.codes=['ACTIVE_TRANSFER','PROTECTED'];
 await R.refreshOutputIsolation(f.ports);assert.deepEqual(f.calls,[]);
});
test('the native presence verifier requires explicit absence for every enabled node and external CSV',async()=>{
 const nodes=[{id:'local',kind:'local',root:'/local'},{id:'w',kind:'remote',root:'/remote'}],calls=[];
 const ctx={assertWorkspace(){},currentNode:id=>nodes.find(n=>n.id===id),host:{simpleSftpApiCall:async(method,p)=>{
  assert.equal(method,'files.cleanup.inspect');assert.equal(p.presenceOnly,true);calls.push(p.node.id+':'+p.target.relativePath);
  return {target:p.node.id==='w'&&p.target.type==='file'?{missing:false}:{missing:true}};
 }}};
 const result=await verifyDeclaredTargetsOnNodes(ctx,{nodes,declared:[{relativePath:'work/0',type:'directory'},{relativePath:'results/0.csv',type:'file'}]});
 assert.equal(result.verdicts.length,4);assert.equal(result.verdicts.filter(r=>r.state==='present').length,1);
 assert.deepEqual(calls,['local:work/0','local:results/0.csv','w:work/0','w:results/0.csv']);
 ctx.host.simpleSftpApiCall=async()=>({target:{}});
 assert.ok((await verifyDeclaredTargetsOnNodes(ctx,{nodes,declared:[{relativePath:'work/0',type:'directory'}]})).verdicts.every(r=>r.state==='error'));
 ctx.host.simpleSftpApiCall=async(_method,p)=>{
   assert.equal(p.target.type,'file');
   throw Object.assign(Error('type changed'),{code:'TYPE_CHANGED'});
 };
 const frozen=await verifyDeclaredTargetsOnNodes(ctx,{nodes,declared:[{relativePath:'results/0.csv',type:'file'}]});
 assert.ok(frozen.verdicts.every(row=>row.state==='error'&&row.error==='type changed'));
});
test('pending declaration observes all external outputs on every node, including directories and active writers',async()=>{
 const Module=require('node:module'),original=Module._load;
 let inspect;
 try{
  Module._load=function(name,...args){return name==='vscode'?{window:{},workspace:{}}:original.call(this,name,...args);};
  inspect=require('../../src/extension/PlanCleanupHost.ts').PlanCleanupHost.prototype.inspectPendingOutputTargets;
 }finally{Module._load=original;}
 const nodes=[{id:'local',kind:'local',root:'/local'},{id:'w',kind:'remote',root:'/remote'}];
 const job={outputDir:'work/0',outputs:['work/0/nested','reports/metrics.json','reports/plots','reports/plots']};
 for(const mode of ['absent','file','directory','race','failed','executor','writer','csv']){
  const calls=[];
  const snapshot={queryComplete:true,capabilities:{taskLifecycle:2},tasks:[],cleanupExecutors:[]};
  if(mode==='writer')snapshot.tasks.push({status:'running',outputDir:'other',outputs:['reports/plots/new']});
  if(mode==='csv')snapshot.tasks.push({status:'running',outputDir:'other',collectionResultCsv:'reports/metrics.json'});
  if(mode==='executor')snapshot.cleanupExecutors.push({relativePath:'reports'});
  const ctx={assertWorkspace(){},currentNode:id=>nodes.find(n=>n.id===id),managedNodes:()=>nodes,host:{
    readWorkerTaskSnapshot:async()=>snapshot,
    simpleSftpApiCall:async(method,p)=>{
      assert.equal(method,'files.cleanup.inspect');assert.equal(p.presenceOnly,true);
      const {relativePath,type}=p.target;
      calls.push([p.node.id,relativePath,type]);
      if(p.node.id==='local'&&mode==='file'&&relativePath==='reports/metrics.json')return{target:{missing:false,type}};
      if(p.node.id==='w'&&relativePath==='reports/plots'){
        if(mode==='failed')throw Object.assign(Error('not readable'),{code:'NODE_UNREACHABLE'});
        if(mode==='directory'||mode==='race'){
          if(type==='file')throw Object.assign(Error('directory'),{apiData:{code:'TYPE_CHANGED'}});
          return {target:{missing:mode==='race',type}};
        }
      }
      return {target:{missing:true,type}};
    },
  }};
  const result=await inspect.call(ctx,job);
  assert.equal(result.state,mode==='absent'?'absent':['file','directory'].includes(mode)?'present':'unknown',mode);
  if(['writer','csv','executor'].includes(mode))assert.deepEqual(calls,[]);
  else{
   for(const node of nodes)assert.deepEqual(calls.filter(c=>c[0]===node.id).map(c=>c.slice(1)),[
    ['work/0','directory'],['reports/metrics.json','file'],['reports/plots','file'],
    ...(node.id==='w'&&['directory','race'].includes(mode)?[['reports/plots','directory']]:[]),
   ],mode);
  }
 }
});
test('real background host shares an in-flight check and does not replay any cleanup mutation',async()=>{
 const f=fixture(),root=process.cwd();f.queue.plans[0].projectId=Q.canonicalProjectId(root);
 let unblock;const wait=new Promise(r=>unblock=r),calls=[];
 const h={captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,workerCodeSyncTargets:()=>[{id:'w',remotePath:'/project'}],
  loadDistributedQueue:f.ports.load,saveDistributedQueue:async(_root,_q,options)=>f.ports.save(options.mutateLatest),postState(){},requestDistributedQueueRefresh(){calls.push('wake')},
  simpleSftpApiCall:async(method)=>{calls.push(method);await wait;return{ok:true,instanceId:'active',busy:{schemaVersion:1,busy:false}}},
  planCleanupHost:()=>({inspectPendingOutputTargets:async()=>{calls.push('inspect');return{state:'absent'}}})};
 const first=queueOutputIsolationRecovery(h,root),second=queueOutputIsolationRecovery(h,root);assert.equal(first,second);unblock();await first;
 assert.deepEqual(calls,['transfers.list','inspect','wake']);assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked,undefined);
});

test('review of a pending output retires earlier owners without retiring the future run or restoring old artifacts',async()=>{
 const {PlanRunHost}=require('../../src/extension/PlanRunHost.ts');
 const {newestJobOutputs}=require('../../src/features/LatestJobArtifacts.ts');
 const source=require('node:fs').readFileSync(require.resolve('../../src/extension/legacy.ts'),'utf8');
 const start=source.indexOf('if (!options.artifactMutation) {',source.indexOf('async saveDistributedQueue(root, queue'));
 const end=source.indexOf('if (!options.publicationMutation)',start);
 assert.ok(start>0&&end>start);
 const merge=new Function('current','queue','options',source.slice(start,end)+'\nreturn queue;');
 const Module=require('node:module'),original=Module._load;
 try{for(const mode of ['accepted','changed-outputs','preexisting-hold']){
  const f=fixture(),root=process.cwd(),p=f.queue.plans[0],j=p.jobs[0];p.projectId=Q.canonicalProjectId(root);
  Object.assign(j,{lifecycleProtocol:2,attempt:0,command:'python run.py',outputs:['other/out.txt'],
    history:[{commandId:'past',outputRetiredAt:'past-retirement'}],
    outputIsolationBlocked:{reason:'dirty editor',stage:'preview',code:'DIRTY_EDITOR_TARGET',declarationKey:j.outputDir}});
  if(mode==='preexisting-hold')Object.assign(j,{cleanup:{operationId:'prior-hold'},outputRetiredAt:'prior-hold'});
  const previous={...j,commandId:'old-command',status:'completed',outputIsolationBlocked:undefined,artifacts:{old:true}};
  f.queue.plans.unshift({...p,id:'earlier',jobs:[previous]});
  const other=structuredClone(p.jobs[1]);
  Module._load=function(request,parent,...args){
   if(request==='./ManualDispatchHost'&&parent?.filename.endsWith('OutputIsolationRecoveryHost.ts'))return{ManualDispatchHost:class{
    async review(plan,selected){
     assert.equal(plan.id,'plan');assert.deepEqual(selected.map(row=>row.index),[0]);
     await f.ports.save(queue=>PlanRunHost.normalizeHoldTargets([{output_dir:j.outputDir,result_csv:j.collectionResultCsv}],queue).queue);
     const held=f.queue.plans[1].jobs[0];assert.ok(held.outputRetiredAt);
     held.cleanup={operationId:'isolated',state:'archived'};
     if(mode==='changed-outputs')held.outputs=['replaced/path'];
     return {accepted:[0]};
    }
   }};
   return original.call(this,request,parent,...args);
  };
  const h={captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,workerCodeSyncTargets:()=>[{id:'w',remotePath:'/project'}],
    loadDistributedQueue:f.ports.load,postState(){},requestDistributedQueueRefresh(){},
    saveDistributedQueue:async(_root,_q,options)=>f.ports.save(current=>{
     const next=options.mutateLatest(structuredClone(current));
     assert.equal(options.controlMutation,true);assert.ok(!options.artifactMutation);
     return merge(current,next,options);
    })};
  const result=await new OutputIsolationRecoveryHost(h,root).fromUi({planId:'plan',planFile:p.planFile,jobIndex:0});
  const [prior,active]=f.queue.plans,job=active.jobs[0];
  assert.ok(prior.jobs[0].outputRetiredAt);assert.equal(prior.jobs[0].artifacts,undefined);
  assert.deepEqual(job.history,j.history);assert.deepEqual(active.jobs[1],other);
  if(mode==='changed-outputs'){
   assert.equal(result.status,'changed');assert.ok(job.outputIsolationBlocked);assert.ok(job.outputRetiredAt);
   assert.equal(job.cleanup.operationId,'isolated');
  }else{
   assert.equal(result.status,'queued');assert.equal(job.outputIsolationBlocked,undefined);assert.equal(job.localQueueOnly,true);
   assert.equal(job.outputRetiredAt,j.outputRetiredAt);assert.deepEqual(job.cleanup,j.cleanup);
   assert.equal(newestJobOutputs(f.queue).some(owner=>owner.job===job),mode==='accepted');
  }
 }}finally{Module._load=original;}
});
test('explicit review owns the job until confirmation ends; background rechecks and stale approvals cannot release it',async()=>{
 const Module=require('node:module'),original=Module._load;
 try { for(const interrupted of [false,true])for(const outcome of ['accepted','changed','cancelled','replaced-before-review']){
  const f=fixture(),root=process.cwd(),calls=[];f.queue.plans[0].projectId=Q.canonicalProjectId(root);
  if(interrupted)f.queue.plans[0].jobs[0].manualDispatch={workerId:'w',gpuId:'0',stage:'preparing',origin:'server_queue',batchId:'old-window'};
  let entered,approve;const ready=new Promise(r=>entered=r),approval=new Promise(r=>approve=r);
  Module._load=function(request,parent,...args){
   if(request==='./ManualDispatchHost'&&parent?.filename.endsWith('OutputIsolationRecoveryHost.ts'))return {ManualDispatchHost:class{
    async review(plan,jobs,scoped,assertCurrent){
     assert.equal(jobs.length,1);assert.equal(jobs[0].index,0);entered();await approval;
     if(outcome==='replaced-before-review')await assertCurrent();
     return outcome==='cancelled'?false:{accepted:[0]};
    }
   }};
   return original.call(this,request,parent,...args);
  };
  const h={captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,workerCodeSyncTargets:()=>[{id:'w',remotePath:'/project'}],
   loadDistributedQueue:f.ports.load,saveDistributedQueue:async(_root,_q,options)=>f.ports.save(options.mutateLatest),postState(){},requestDistributedQueueRefresh(){calls.push('wake')},
   simpleSftpApiCall:async()=>{calls.push('busy');return{ok:true,instanceId:'active',busy:{schemaVersion:1,busy:false}}},
   planCleanupHost:()=>({inspectPendingOutputTargets:async()=>({state:'present'})})};
  const pending=new OutputIsolationRecoveryHost(h,root).fromUi({planId:'plan',planFile:'plans/p.yaml',jobIndex:0});await ready;
  await queueOutputIsolationRecovery(h,root);assert.deepEqual(calls,['busy']);assert.ok(f.queue.plans[0].jobs[0].outputIsolationBlocked);
  if(outcome==='changed')f.queue.plans[0].jobs[0].commandId='replaced-command';
  if(outcome==='replaced-before-review'){
   f.queue.plans[0].jobs[0].outputIsolationBlocked.observedAt='replacement';
   approve();await assert.rejects(pending,/审核目标已变化/);
   assert.deepEqual(calls,['busy']);assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked.observedAt,'replacement');
   continue;
  }
  approve();const result=await pending;
  assert.equal(result.status,outcome==='accepted'?'queued':outcome);
  if(outcome==='accepted'){assert.equal(f.queue.plans[0].jobs[0].outputIsolationBlocked,undefined);assert.deepEqual(calls,['busy','wake']);}
  else assert.ok(f.queue.plans[0].jobs[0].outputIsolationBlocked);
  assert.equal(f.queue.plans[0].jobs[1].status,'completed');
 }}finally{Module._load=original;}
});
