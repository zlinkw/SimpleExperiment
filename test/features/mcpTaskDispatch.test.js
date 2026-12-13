const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
require('../_helpers/registerTsRequire');
const {ProjectGateway}=require('../../src/mcp/ProjectGateway.ts');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const Queue=require('../../src/features/DistributedPlanQueue.ts');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'g004-dispatch-'));
const vscode={workspace:{workspaceFolders:[{uri:{fsPath:root}}]},window:{showWarningMessage:async()=>"确认准备并派发"}};
const load=Module._load;let ManualDispatchHost,ServerQueueHost;
try{Module._load=function(id,...args){return id==='vscode'?vscode:load.call(this,id,...args)};
 ({ManualDispatchHost}=require('../../src/extension/ManualDispatchHost.ts'));({ServerQueueHost}=require('../../src/extension/ServerQueueHost.ts'));
}finally{Module._load=load}
const worker={id:'w',host:'host',port:22,user:'user',projectRoot:'/project',gpuQuotaConfigured:true,gpuJobsPerCard:1};
function fixture(extra=[]){
 let queue=Queue.enqueuePlan(Queue.emptyDistributedQueue(),{projectId:root,executionMode:'train_test',schedulingMode:'server_prequeue',planFile:'plans/p.yaml',revision:'r',codeFingerprint:'code',jobs:[0,1].map(index=>({index,case:'case',seed:index,outputDir:'work/'+index,command:'echo fixture',workingDirectory:'.',outputs:['result']}))},'p');
 const configured=[{id:'w',host:'host',port:22,user:'user',projectRoot:'/project'},...extra];
 const context={root},sent=[],h={client:{getGpu:async()=>({w:[{index:0,memoryTotalMb:100*1024,memoryUsedMb:0}]})},manualDispatchInFlight:new Set(),distributedPlanStopEpoch:0,
  captureProjectContext:()=>context,projectContextIsCurrent:c=>c===context,effectiveConnectionMode:()=> 'worker_pool',schedulerSettings:()=>({gpuJobsPerCard:1,gpuMinFreeMemoryGb:22}),
   workerActionTargets:()=>configured.map(row=>({id:row.id,host:row.host,port:row.port,user:row.user,project_dir:row.projectRoot,remotePath:row.projectRoot})),enabledWorkerConfigs:()=>[worker,...extra],lastWorkerProbes:Object.fromEntries(configured.map(row=>[row.id,{status:'ok',capabilities:{endpoints:{manualDispatch:1,gpuQuotaScheduling:1,gpuCardQuotaScheduling:1,gpuCardLimitScheduling:1}}}])),
  assertExecutionWorkersReady(){},assertExecutionAgentProjectsReady(){},postState(){},tickDistributedQueue:async()=>{},lastCodeSyncState:{fingerprint:'code'},
  ensureCodeReadyForRun:async()=>{},readWorkerTaskSnapshot:async()=>({queryComplete:true}),loadDistributedQueue:async()=>structuredClone(queue),
  saveDistributedQueue:async(_,value,options)=>{options?.recallAssertCurrent?.();if(options?.mutateLatest){const latest=structuredClone(queue),next=options.mutateLatest(latest);options?.recallAssertCurrent?.();if(next!==latest)queue=next}else queue=structuredClone(value)},
  sendDistributedJob:async(plan,job,selected,gpu,command)=>sent.push({selected,gpu,command,index:job.index})};
 const src=fs.readFileSync(path.resolve('src/extension/legacy.ts'),'utf8');
 const start=src.indexOf('"tasks.dispatch": async (params) => {'),end=src.indexOf('\n            "',start);
 assert.ok(start>=0&&end>start);const expression=src.slice(start,end).replace(/^"tasks\.dispatch":\s*/, '').replace(/,\s*$/, '');
 const dispatch=new Function('ManualDispatchHost','ServerQueueHost','workspaceRoot','confirmationRequired','host',`return (function(){ return (${expression}); }).call(host)`)(ManualDispatchHost,ServerQueueHost,()=>root,()=>Error('confirmation required'),h);
  let grant=createProjectAuthorization(root);grant.workers=structuredClone(configured);
  const gateway=new ProjectGateway({root:()=>root,workers:()=>configured,store:{get:()=>grant},methods:()=>({'tasks.dispatch':dispatch})});
  return {h,gateway,dispatch,sent,grant,configured,get queue(){return queue},set queue(value){queue=value},revoke:()=>{grant.permissions=[]},changeTarget:()=>{configured[0]={...configured[0],host:'changed'}}};
}

test('gateway dispatches automatic and explicit GPUs through the actual manual host',async()=>{
 const old=ManualDispatchHost.prototype.review;ManualDispatchHost.prototype.review=async()=>true;
 try{
  const f=fixture();let result=await f.gateway.call('task_dispatch',{workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w'],gpuSelection:'automatic',expectedCommands:{0:''}});
  assert.equal(result.status,'submitted');assert.equal(f.queue.plans[0].jobs[0].automaticWorkerId,'w');assert.equal(f.sent.length,0);
  const g=fixture();result=await g.gateway.call('task_dispatch',{workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w'],gpuId:'0',stopRunning:false});
  assert.equal(result.status,'submitted');assert.equal(g.sent.length,1);assert.equal(g.sent[0].gpu,'0');
 }finally{ManualDispatchHost.prototype.review=old}
});

test('an offline explicit MCP target cannot fall back or disturb a prior reservation',async()=>{
 const args={workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w'],gpuId:'0'};
 for(const reserved of [false,true]){
  const f=fixture();f.h.lastWorkerProbes.w.status='offline';
  if(reserved)Object.assign(f.queue.plans[0].jobs[0],{nextCommandId:'prior-id',manualDispatch:{workerId:'prior-worker',gpuId:'2',stage:'ready',batchId:'prior'}});
  const before=structuredClone(f.queue);
  await assert.rejects(f.gateway.call('task_dispatch',args),/未连接/);
  assert.deepEqual(f.queue,before);assert.equal(f.sent.length,0);
 }
 const f=fixture();f.h.lastWorkerProbes.w.status='offline';
 const ui=await new ManualDispatchHost(f.h,root).dispatch(args,true);
 assert.equal(ui.fallbackToAutomatic,true);assert.equal(f.sent.length,0);
 await assert.rejects(new ManualDispatchHost(f.h,root).dispatch({...args,retryExact:true},true),/未连接/);
});

test('scoped dispatch retains its target after a disconnect, reload and ordinary scheduler sweep',async t=>{
 const f=fixture(),save=f.h.saveDistributedQueue;
 t.mock.method(ManualDispatchHost.prototype,'review',async()=>true);
 f.h.saveDistributedQueue=async(...args)=>{
  await save(...args);
  if(f.queue.plans[0].jobs[0].manualDispatch?.stage==='ready')f.h.lastWorkerProbes.w.status='offline';
 };
 const result=await f.gateway.call('task_dispatch',{workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w'],gpuId:'0'});
 assert.equal(result.fallbackToAutomatic,false);assert.equal(f.sent.length,0);assert.match(result.message,/未发送 1 个/);
 f.h.saveDistributedQueue=save;
 f.queue=Queue.restoreFormalJobQueue(JSON.parse(Queue.serializeDistributedQueue(f.queue)));
 const reserved=structuredClone(f.queue.plans[0].jobs[0]),ports=new ManualDispatchHost(f.h,root).ports();
 const {dispatchReadyManualJobs}=require('../../src/features/ManualJobDispatch.ts');
 await dispatchReadyManualJobs(ports);
 assert.deepEqual(f.queue.plans[0].jobs[0].manualDispatch,reserved.manualDispatch);
 assert.equal(f.queue.plans[0].jobs[0].nextCommandId,reserved.nextCommandId);assert.equal(f.sent.length,0);
 f.h.lastWorkerProbes.w.status='ok';await dispatchReadyManualJobs(ports);await dispatchReadyManualJobs(ports);
 assert.deepEqual(f.sent,[{selected:'w',gpu:'0',command:reserved.nextCommandId,index:0}]);
});

test('operation_get carries mixed review decisions keyed by their original workflow and job',async t=>{
 const {ProjectMcpOperations}=require('../../src/mcp/ProjectOperations.ts'),{toolOutputSchema}=require('../../src/mcp/ToolResults.ts');
 const validate=new (require('@modelcontextprotocol/sdk/validation/ajv').AjvJsonSchemaValidator)().getValidator(toolOutputSchema('operation_get'));
 const f=fixture(),records={},second=structuredClone(f.queue.plans[0]);
 second.id='second';second.planFile='plans/second.yaml';
 for(const job of second.jobs)job.outputDir='other/'+job.index;
 f.queue.plans.push(second);
 t.mock.method(ManualDispatchHost.prototype,'review',async p=>p.id==='p'?{accepted:[1],blocked:[{index:0,reason:'busy'}]}:{accepted:[0]});
 const gateway=new ProjectGateway({root:()=>root,workers:()=>f.configured,store:{get:()=>f.grant},methods:()=>({'tasks.dispatch':f.dispatch,'mcp.operation':()=>{}})});
 const ops=new ProjectMcpOperations({root:()=>root,gateway:()=>gateway,records:()=>records,changed:()=>{}});
 const receipt=await ops.call('task_dispatch',{distribution:'quota_remaining',all:true});
 await new Promise(resolve=>setImmediate(resolve));
 const view=await ops.call('operation_get',receipt.nextArguments);
 assert.equal(view.businessStatus,'submitted');assert.equal(validate(view).valid,true);
 assert.equal(view.result.blocked,1);assert.equal(view.result.retained,1);
 assert.deepEqual(view.result.results,[{workflowId:'p',indices:[1],blockedIndices:[0],retainedIndices:[]},
   {workflowId:'second',indices:[0],blockedIndices:[],retainedIndices:[1]}]);
 assert.deepEqual(f.sent.map(row=>row.index),[1,0]);
 assert.equal(validate({...view,result:{...view.result,blocked:'1'}}).valid,false);
 assert.equal(validate({...view,result:{...view.result,results:[{indices:['1']}]}}).valid,false);
 const cancellation={...view,tool:'branch_task_dispatch',status:'cancelled',businessStatus:'cancelled',
   result:{status:'cancelled',ok:false,cancelled:true}};
 assert.equal(validate(cancellation).valid,true);
 assert.equal(validate({...view,tool:'branch_task_dispatch',result:{status:'cancelled',cancelled:'yes'}}).valid,false);
});

test('explicit dispatch reviews and authorizes every preparation Worker without sending unrelated jobs',async()=>{
 const oldReview=ManualDispatchHost.prototype.review,oldPrompt=vscode.window.showWarningMessage;
 const extra=[{id:'b',host:'host-b',port:22,user:'user',projectRoot:'/b'},{id:'c',host:'host-c',port:22,user:'user',projectRoot:'/c'}];
 const args={workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w','b','c'],gpuId:'0'};
 try{
  ManualDispatchHost.prototype.review=async()=>true;
  const f=fixture(extra),seen=[],checks=[];let tick=0;
  vscode.window.showWarningMessage=async text=>{seen.push(text);return '确认准备并派发';};
  f.h.ensureCodeReadyForRun=async()=>{const targets=f.h.workerActionTargets();require('../../src/mcp/Invocation.ts').authorizedRemoteTargets(targets);checks.push(...targets.map(row=>row.id));};
  f.h.readWorkerTaskSnapshot=async id=>{checks.push('read:'+id);return {queryComplete:true};};
  f.h.tickDistributedQueue=async()=>{tick++;};
  const q=f.queue;Object.assign(q.plans[0].jobs[1],{manualDispatch:{stage:'ready',workerId:'b',gpuId:'0'}});f.queue=q;
  const result=await f.gateway.call('task_dispatch',args);
  assert.equal(result.taskWorkerId,'w');assert.deepEqual(result.preparationWorkerIds,['w','b','c']);
  assert.match(seen[0],/任务目标：w/);for(const row of ['w','b','c','/b','/c'])assert.ok(seen[0].includes(row));
  assert.deepEqual(checks,['w','b','c','read:w','read:b','read:c']);assert.deepEqual(f.sent.map(row=>row.index),[0]);assert.equal(tick,0);
  assert.equal(require('../../src/mcp/Invocation.ts').mcpInvocation.getStore(),undefined);
  await require('../../src/features/ManualJobDispatch.ts').dispatchReadyManualJobs(new ManualDispatchHost(f.h,root).ports());
  assert.deepEqual(f.sent.map(row=>row.index),[0,1]);
  const missing=fixture(extra);missing.grant.workers=missing.grant.workers.filter(row=>row.id==='w');
  await assert.rejects(missing.gateway.call('task_dispatch',args),/MCP_WORKER_NOT_AUTHORIZED: b, c/);assert.equal(missing.sent.length,0);
  await assert.rejects(f.gateway.call('task_dispatch',{...args,preparationWorkerIds:['w','b']}),/PREPARATION_SCOPE_CHANGED/);
  const revoked=fixture(extra);vscode.window.showWarningMessage=async()=>{revoked.revoke();return '确认准备并派发';};
  await assert.rejects(revoked.gateway.call('task_dispatch',args),/AUTHORIZATION_REQUIRED/);assert.equal(revoked.sent.length,0);
  const cancelled=fixture(extra);vscode.window.showWarningMessage=async()=>undefined;
  assert.equal((await cancelled.gateway.call('task_dispatch',args)).status,'cancelled');assert.equal(cancelled.sent.length,0);
  const local=fixture(extra);let prompts=0,prepares=0,stops=0;
  local.h.ensureCodeReadyForRun=async()=>{prepares++;};
  const originalPorts=ManualDispatchHost.prototype.ports;
  ManualDispatchHost.prototype.ports=function(...params){const ports=originalPorts.apply(this,params);ports.stop=async()=>{stops++;};return ports;};
  try{
   vscode.window.showWarningMessage=async()=>{prompts++;return undefined;};
   const result=await local.dispatch({...args,confirm:true,suppressAutomaticTick:true,retryExact:true,stopRunning:true});
   assert.equal(result.status,'cancelled');assert.equal(prompts,1);assert.equal(prepares,0);assert.equal(stops,0);assert.equal(local.sent.length,0);
  }finally{ManualDispatchHost.prototype.ports=originalPorts;}
 }finally{ManualDispatchHost.prototype.review=oldReview;vscode.window.showWarningMessage=oldPrompt;}
});

test('exact retry authorizes the complete preparation scope while dispatching only the selected job',async()=>{
 const ts=require('typescript'),vm=require('node:vm'),{mcpInvocation,authorizedRemoteTargets}=require('../../src/mcp/Invocation.ts');
 const source=fs.readFileSync(path.resolve('src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);
 let method;function visit(n){if(ts.isMethodDeclaration(n)&&n.name.getText(tree)==='retryExactTaskFromUi')method=n.getText(tree);ts.forEachChild(n,visit)}visit(tree);assert.ok(method);
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {mcpInvocation,ManualDispatchHost,UiCommandCancelled:Error,isDeepStrictEqual:require('node:util').isDeepStrictEqual,vscode});
 const originalPorts=ManualDispatchHost.prototype.ports,originalReview=ManualDispatchHost.prototype.review,originalPrompt=vscode.window.showWarningMessage,originalPick=vscode.window.showQuickPick;
 const codeScope=require('../../src/extension/PlanCodeScopeHost.ts'),originalSupports=codeScope.supportsPlanCodeScope,originalVerify=codeScope.verifyWorkerPlanSource,originalLocal=codeScope.verifyLocalPlanSource;
 try{
  ManualDispatchHost.prototype.review=async()=>({accepted:[0]});
  ManualDispatchHost.prototype.ports=function(...args){const p=originalPorts.apply(this,args);p.observeOriginal=async()=>{};p.stop=async()=>{};return p;};
  for(const capability of ['fallback','plan'])for(const ids of [['w','b'],['w','b','c']])for(const selection of ['w',ids.at(-1)]){
   const extra=ids.slice(1).map(id=>({id,host:'host-'+id,port:22,user:'user',projectRoot:'/'+id})),f=fixture(extra),q=f.queue;
   Object.assign(q.plans[0].jobs[0],{status:'failed',lifecycleProtocol:2,commandId:'original',workerId:'w'});
   Object.assign(q.plans[0].jobs[1],{manualDispatch:{stage:'ready',workerId:'b',gpuId:'0'}});f.queue=q;
   Object.setPrototypeOf(f.h,Host.prototype);const checks=[],prompts=[],observed=[];
   f.h.readWorkerTaskSnapshot=async(id,options)=>{assert.equal(typeof options.assertCurrent,'function');options.assertCurrent();observed.push(id);return {queryComplete:true};};
   f.h.ensureCodeReadyForRun=async()=>{const targets=f.h.workerActionTargets();authorizedRemoteTargets(targets);checks.push(...targets.map(x=>x.id));};
   codeScope.supportsPlanCodeScope=()=>capability==='plan';
   codeScope.verifyWorkerPlanSource=async(_h,id)=>{checks.push('plan:'+id);return {fingerprint:'code'};};codeScope.verifyLocalPlanSource=async()=>{};
   f.h.client.getGpu=async()=>Object.fromEntries(ids.map(id=>[id,[{index:0,memoryTotalMb:100*1024,memoryUsedMb:0}]]));
   vscode.window.showQuickPick=async rows=>rows.find(row=>row.worker?.id===selection)||rows.find(row=>row.id==='0');
   vscode.window.showWarningMessage=async(text,options)=>{prompts.push(options.detail);return '继续审核'};
   const gateway=new ProjectGateway({root:()=>root,workers:()=>f.configured,store:{get:()=>f.grant},methods:()=>({'tasks.retry':(args,_s,ctx)=>f.h.retryExactTaskFromUi({...args,_api:true,_signal:ctx?.signal})})});
   const result=await gateway.call('task_retry',{planId:'p',jobIndex:0,commandId:'original'});
   assert.deepEqual(result.preparationWorkerIds,ids);assert.equal(result.taskWorkerId,selection);assert.deepEqual(checks,capability==='plan'?['plan:'+selection]:ids);
   assert.deepEqual(observed,ids);
   assert.deepEqual(f.sent.map(x=>x.index),[0]);for(const id of ids)assert.ok(prompts[0].includes(id));
   assert.equal(mcpInvocation.getStore(),undefined);
   await require('../../src/features/ManualJobDispatch.ts').dispatchReadyManualJobs(new ManualDispatchHost(f.h,root).ports());
   assert.deepEqual(f.sent.map(x=>x.index),[0,1]);
  }
  const missing=fixture([{id:'b',host:'b',port:22,user:'user',projectRoot:'/b'},{id:'c',host:'c',port:22,user:'user',projectRoot:'/c'}]);
  missing.grant.workers=missing.grant.workers.filter(x=>x.id!=='c');let calls=0;
  const gateway=new ProjectGateway({root:()=>root,workers:()=>missing.configured,store:{get:()=>missing.grant},methods:()=>({'tasks.retry':()=>{calls++}})});
  await assert.rejects(gateway.call('task_retry',{planId:'p',jobIndex:0,commandId:'original'}),/MCP_WORKER_NOT_AUTHORIZED: c/);assert.equal(calls,0);
  const cancelled=fixture([{id:'b',host:'b',port:22,user:'user',projectRoot:'/b'}]),q=cancelled.queue;
  Object.assign(q.plans[0].jobs[0],{status:'failed',lifecycleProtocol:2,commandId:'original',workerId:'w'});cancelled.queue=q;
  Object.setPrototypeOf(cancelled.h,Host.prototype);let prepares=0;cancelled.h.ensureCodeReadyForRun=async()=>{prepares++};
  vscode.window.showQuickPick=async rows=>rows[0];vscode.window.showWarningMessage=async()=>undefined;
  const cancelGateway=new ProjectGateway({root:()=>root,workers:()=>cancelled.configured,store:{get:()=>cancelled.grant},methods:()=>({'tasks.retry':args=>cancelled.h.retryExactTaskFromUi({...args,_api:true})})});
  await assert.rejects(cancelGateway.call('task_retry',{planId:'p',jobIndex:0,commandId:'original'}),/已取消重试/);
  assert.equal(prepares,0);assert.equal(cancelled.sent.length,0);
 }finally{ManualDispatchHost.prototype.ports=originalPorts;ManualDispatchHost.prototype.review=originalReview;vscode.window.showWarningMessage=originalPrompt;vscode.window.showQuickPick=originalPick;
  codeScope.supportsPlanCodeScope=originalSupports;codeScope.verifyWorkerPlanSource=originalVerify;codeScope.verifyLocalPlanSource=originalLocal;}
});

test('gateway quota scope reaches actual queue host and checks all Worker grants',async()=>{
 const old=ManualDispatchHost.prototype.review;ManualDispatchHost.prototype.review=async()=>true;
 try{
  for(const scope of [{workflowId:'p'},{workflowIds:['p']},{all:true}]){
   const f=fixture();let ticks=0;f.h.tickDistributedQueue=async()=>{ticks++;};
   const prior=structuredClone(f.queue.plans[0]);prior.id='other';prior.planFile='plans/other.yaml';
   for(const job of prior.jobs)Object.assign(job,{nextCommandId:'prior-'+job.index,
    manualDispatch:{stage:'ready',workerId:'w',gpuId:'0',origin:'server_queue',batchId:'prior'}});
   f.queue.plans.push(structuredClone(prior));
   const result=await f.gateway.call('task_dispatch',{distribution:'quota_remaining',...scope});
   assert.equal(result.status,'submitted');assert.deepEqual(f.sent.map(row=>row.index),[0,1]);
   assert.equal(ticks,0);assert.deepEqual(f.queue.plans[1],prior);
   assert.match(result.message,/已发起发送 2 个，服务器接收待核实/);
  }
  const f=fixture();f.revoke();await assert.rejects(f.gateway.call('task_dispatch',{distribution:'quota_remaining',all:true}),/AUTHORIZATION_REQUIRED/);assert.equal(f.sent.length,0);
  const second={id:'other',host:'other',port:22,user:'user',projectRoot:'/other'},grant=createProjectAuthorization(root);
  grant.workers=[{id:'w',host:'host',port:22,user:'user',projectRoot:'/project'}];let calls=0;
  const gateway=new ProjectGateway({root:()=>root,workers:()=>[worker,second],store:{get:()=>grant},methods:()=>({'tasks.dispatch':async()=>{calls++}})});
  await assert.rejects(gateway.call('task_dispatch',{distribution:'quota_remaining',all:true}),/WORKER_NOT_AUTHORIZED/);assert.equal(calls,0);
 }finally{ManualDispatchHost.prototype.review=old}
});

test('stop-then-dispatch requires the exact original command and explicit intent',async()=>{
 const oldReview=ManualDispatchHost.prototype.review,oldPorts=ManualDispatchHost.prototype.ports,events=[];
 ManualDispatchHost.prototype.review=async()=>{events.push('review');return true};
 ManualDispatchHost.prototype.ports=function(){const ports=oldPorts.call(this);ports.stop=async(_plan,job)=>{events.push('stop:'+job.commandId+':'+job.workerId)};return ports};
 try{
  const f=fixture(),q=f.queue;Object.assign(q.plans[0].jobs[0],{status:'running',commandId:'original',workerId:'w'});f.queue=q;
  const base={workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w'],gpuId:'0'};
  await assert.rejects(f.gateway.call('task_dispatch',{...base,expectedCommands:{0:'wrong'},stopRunning:true}),/任务已变化/);
  await assert.rejects(f.gateway.call('task_dispatch',{...base,expectedCommands:{0:'original'}}),/停止后派发/);
  assert.deepEqual(events,[]);assert.equal(f.sent.length,0);
  const result=await f.gateway.call('task_dispatch',{...base,expectedCommands:{0:'original'},stopRunning:true});
  assert.equal(result.status,'submitted');assert.deepEqual(events,['stop:original:w','review']);assert.equal(f.sent.length,1);
 }finally{ManualDispatchHost.prototype.review=oldReview;ManualDispatchHost.prototype.ports=oldPorts}
});

test('grant or target changes during review stop manual and quota submission',async()=>{
 const old=ManualDispatchHost.prototype.review;
 try{
  for(const args of [{workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w'],gpuId:'0'},{distribution:'quota_remaining',all:true}])for(const mode of ['revoke','target']){
   const f=fixture();ManualDispatchHost.prototype.review=async()=>{if(mode==='revoke')f.revoke();else f.changeTarget();return true};
   await assert.rejects(f.gateway.call('task_dispatch',args),/AUTHORIZATION_REQUIRED|WORKER_TARGET_CHANGED|项目、连接|项目、GPU 配额或连接已变化/);
   assert.equal(f.sent.length,0);assert.equal(f.h.manualDispatchInFlight.size,0);
   if(args.distribution==='quota_remaining')assert.ok(f.queue.plans[0].jobs.every(job=>!job.manualDispatch));
   else {assert.equal(f.queue.plans[0].jobs[0].manualDispatch?.stage,'preparing');assert.equal(f.queue.plans[0].jobs[1].manualDispatch,undefined);}
  }
 }finally{ManualDispatchHost.prototype.review=old}
});

test('revoked scoped review preserves its preparing reservation for explicit recovery',async()=>{
 const old=ManualDispatchHost.prototype.review;
 try{
  const f=fixture();ManualDispatchHost.prototype.review=async()=>{f.revoke();return true};
  await assert.rejects(f.gateway.call('task_dispatch',{workflowId:'p',indices:[0],workerId:'w',preparationWorkerIds:['w'],gpuId:'0'}),/MCP_AUTHORIZATION_REQUIRED/);
  assert.equal(f.sent.length,0);assert.equal(f.queue.plans[0].jobs[0].manualDispatch?.stage,'preparing');
  f.grant.permissions=['experiment','sync','agents','configuration','results'];
  await require('../../src/features/ManualJobDispatch.ts').dispatchReadyManualJobs(new ManualDispatchHost(f.h,root).ports());
  assert.equal(f.sent.length,0);assert.equal(f.queue.plans[0].jobs[0].manualDispatch?.stage,'preparing');
 }finally{ManualDispatchHost.prototype.review=old}
});

test('gateway rejects ambiguous scope and malformed dispatch before host side effects',async()=>{
 const f=fixture(),bad=[
  {},{workflowId:'p',indices:[],workerId:'w',gpuId:'0'},{workflowId:'p',indices:[-1],workerId:'w',gpuId:'0'},
  {workflowId:'p',indices:[0],workerId:'w',gpuSelection:'automatic',gpuId:'0'},
  {workflowId:'p',indices:[0],workerId:'w',gpuSelection:'automatic',expectedCommands:{0:42}},
  {distribution:'quota_remaining'},{distribution:'quota_remaining',all:true,workflowId:'p'},
  {distribution:'quota_remaining',workflowIds:[]},{distribution:'quota_remaining',all:true,workerId:'w'},
 ];
 for(const args of bad)await assert.rejects(f.gateway.call('task_dispatch',args),/INVALID|required|integer/);
 const explicit={workflowId:'p',indices:[0],workerId:'w',gpuId:'0'};
 await assert.rejects(f.gateway.call('task_dispatch',explicit),/MCP_DISPATCH_PREPARATION_SCOPE_INVALID/);
 await assert.rejects(f.gateway.call('task_dispatch',{...explicit,preparationWorkerIds:['w','w']}),/MCP_DISPATCH_PREPARATION_SCOPE_INVALID/);
 await assert.rejects(f.gateway.call('task_dispatch',{...explicit,preparationWorkerIds:['w','extra']}),/MCP_DISPATCH_PREPARATION_SCOPE_CHANGED/);
 assert.equal(f.sent.length,0);
});

test('MCP job recovery routes exact identity with native approval and current project fencing',async()=>{
 const {mcpInvocation}=require('../../src/mcp/Invocation.ts');let generation=1,calls=0,seen;
 const grant=createProjectAuthorization(root),owner=()=>{const captured=generation;return{signal:new AbortController().signal,assertCurrent(){if(generation!==captured)throw Error('PROJECT_GENERATION_CHANGED')}}};
 const methods={'tasks.availability':async(args)=>{calls++;seen=args;mcpInvocation.getStore().permission('experiment');return{status:'completed'}},
  'tasks.isolationRecheck':async(args)=>{calls++;seen=args;return{status:'blocked',message:'unknown'}}};
 const gateway=new ProjectGateway({root:()=>root,captureQueryContext:owner,workers:()=>[],store:{get:()=>grant},methods:()=>methods});
 const selection={planId:'p',planFile:'plans/p.yaml',jobIndex:0,attempt:1};
 assert.equal((await gateway.call('task_availability',{...selection,action:'mark'})).status,'completed');assert.equal(seen.commandId,undefined);
 assert.equal((await gateway.call('task_isolation_recheck',{planId:'p',planFile:'plans/p.yaml',jobIndex:0})).status,'blocked');
 await assert.rejects(gateway.call('task_availability',{...selection,action:'mark',confirm:true}),/Unknown.*confirm/);
 const authorize=gateway.authorize.bind(gateway);gateway.authorize=async(...args)=>{const value=await authorize(...args);generation++;return value};
 await assert.rejects(gateway.call('task_availability',{...selection,action:'restore'}),/PROJECT_GENERATION_CHANGED/);assert.equal(calls,2);
});

test('actual recovery routes share native prompts and expose validated long operation results',async()=>{
 const ts=require('typescript'),vm=require('node:vm'),{ProjectMcpOperations}=require('../../src/mcp/ProjectOperations.ts');
 const {OutputIsolationRecoveryHost}=require('../../src/extension/OutputIsolationRecoveryHost.ts'),JobAvailability=require('../../src/features/JobAvailability.ts');
 const {toolOutputSchema}=require('../../src/mcp/ToolResults.ts'),validator=new (require('@modelcontextprotocol/sdk/validation/ajv').AjvJsonSchemaValidator)();
 const source=fs.readFileSync(path.resolve('src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);
 let method;function visit(n){if(ts.isMethodDeclaration(n)&&n.name.getText(tree)==='changeJobAvailability')method=n.getText(tree);ts.forEachChild(n,visit)}visit(tree);assert.ok(method);
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{JobAvailability,vscode});
 const route=(host,start,end)=>{const a=source.indexOf('"'+start+'":'),b=source.indexOf('\n            "'+end+'":',a);assert.ok(a>=0&&b>a);
  const expression=source.slice(a,b).replace(/^"[^\"]+":\s*/, '').replace(/,\s*$/, '');
  return new Function('OutputIsolationRecoveryHost','workspaceRoot','host',`return (function(){return (${expression})}).call(host)`)(OutputIsolationRecoveryHost,()=>root,host);};
 const oldWarning=vscode.window.showWarningMessage,oldInput=vscode.window.showInputBox,oldReview=ManualDispatchHost.prototype.review;
 try{
  const f=fixture(),q=f.queue;q.plans[0].projectId=Queue.canonicalProjectId(root);Object.assign(q.plans[0].jobs[0],{lifecycleProtocol:2,attempt:1,status:'pending',command:'python fixture.py'});f.queue=q;
  Object.setPrototypeOf(f.h,Host.prototype);Object.assign(f.h,{distributedQueueGeneration:0,detachStaleDistributedTick(){},workerCodeSyncTargets:()=>f.h.workerActionTargets(),requestDistributedQueueRefresh(){throw Error('unexpected scoped tick')}});
  let approvals=0,reasons=0,review=0,observation='unknown';vscode.window.showInputBox=async()=>{reasons++;return 'fixture reason'};
  vscode.window.showWarningMessage=async(_text,_options,label)=>{approvals++;return label};
  f.h.simpleSftpApiCall=async()=>({ok:true,instanceId:'i',busy:{schemaVersion:1,busy:false}});
  f.h.planCleanupHost=()=>({inspectPendingOutputTargets:async()=>({state:observation})});
  ManualDispatchHost.prototype.review=async()=>{review++;return false};
  const methods={'tasks.availability':route(f.h,'tasks.availability','tasks.isolationRecheck'),
   'tasks.isolationRecheck':route(f.h,'tasks.isolationRecheck','tasks.rerun'),'mcp.operation':()=>{}};
  const gateway=new ProjectGateway({root:()=>root,workers:()=>f.configured,store:{get:()=>f.grant},methods:()=>methods});
  const records={},ops=new ProjectMcpOperations({root:()=>root,gateway:()=>gateway,records:()=>records,changed:()=>{}});
  async function call(name,args){const receipt=await ops.call(name,args);assert.equal(receipt.requestScope,'tool_request');assert.equal(receipt.receiptProvesExperimentCompletion,false);
   assert.equal(validator.getValidator(toolOutputSchema(name))(receipt).valid,true);await new Promise(resolve=>setImmediate(resolve));
   const view=await ops.call('operation_get',receipt.nextArguments);assert.equal(view.status,'succeeded',JSON.stringify(view));assert.equal(validator.getValidator(toolOutputSchema('operation_get'))(view).valid,true);return view.result;}
  const selection={planId:'p',planFile:'plans/p.yaml',jobIndex:0,attempt:1};
  assert.equal((await call('task_availability',{...selection,action:'mark'})).status,'completed');assert.equal(reasons,1);assert.equal(approvals,1);
  assert.equal((await call('task_availability',{...selection,action:'restore'})).status,'completed');assert.equal(approvals,2);
  const blocked=()=>{const q=f.queue,j=q.plans[0].jobs[0];q.plans[0].resultPathPolicy='declared';j.outputIsolationBlocked={reason:'SimpleSFTP files.cleanup.execute：[ACTIVE_TRANSFER]',stage:'execute',declarationKey:j.outputDir,observedAt:'initial'};f.queue=q;};
  blocked();assert.equal((await call('task_isolation_recheck',selection)).status,'blocked');
  blocked();observation='absent';assert.equal((await call('task_isolation_recheck',selection)).status,'queued');
  blocked();observation='present';assert.equal((await call('task_isolation_recheck',selection)).status,'cancelled');assert.equal(review,1);
  assert.equal(f.sent.length,0);
 }finally{vscode.window.showWarningMessage=oldWarning;vscode.window.showInputBox=oldInput;ManualDispatchHost.prototype.review=oldReview;}
});
