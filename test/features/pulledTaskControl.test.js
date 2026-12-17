const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const P=require('../../src/features/PulledTaskControl.ts'),Q=require('../../src/features/DistributedPlanQueue.ts');
const plan={id:'wf',projectId:'p',planFile:'plans/p.yaml',revision:'a',codeFingerprint:'b',jobs:[],enqueuedAt:new Date().toISOString()};
const job={index:0,workerId:'w',commandId:'c',status:'running',outputDir:'work/job',collectionResultCsv:'tmp/result/job.csv',lifecycleProtocol:2};
test('an observed native socket remains part of the exact stop query',()=>{
  assert.equal(P.taskQuery(plan,{...job,socketPath:'/tmp/tmux-1/s'}).socketPath,'/tmp/tmux-1/s');
  assert.equal(P.taskQuery(plan,{...job,observation:{tmux:{socketPath:'/tmp/tmux-2/s'}}}).socketPath,'/tmp/tmux-2/s');
  assert.equal(P.taskQuery(plan,job).socketPath,undefined);
});
function snapshot(cancelled,live=false){return {queryComplete:true,socketPath:'/tmp/tmux-1/s',capabilities:{taskLifecycle:2},tasks:[{observation:{lifecycleProtocol:2,commandId:'c',projectId:'p',workerId:'w',observedAt:new Date().toISOString(),cancelled,
  ...(live?{tmux:{socketPath:'/tmp/tmux-1/s',dead:false,phase:'running'}}:{})}}]};}
test('legacy control observes its command without inventing an output path',async()=>{
  const old={...job,lifecycleProtocol:1,outputDir:undefined};
  const result=await P.queryTask({getWorkerTasks:async(_,options)=>{
    assert.equal(options.executionOnly,true);assert.equal(options.queries[0].executionControlOnly,true);
    assert.equal(options.queries[0].outputDir,undefined);return snapshot(false,true);
  }},plan,old,8000,{executionOnly:true});
  assert.equal(result.task.observation.commandId,'c');
});
test('lost stop response and no pushed events still settle from a fresh native query',async()=>{
  let reads=0,posts=0;
  const client={postWorkerAction(){posts++;return new Promise(()=>{});},async getWorkerTasks(worker,options){
    assert.equal(worker,'w');assert.equal(options.queries[0].commandId,'c');assert.equal(options.executionOnly,true);
    return snapshot(++reads>1,reads===1);}};
  const result=await P.stopPulledTask(client,plan,job,'stop-one');
  assert.equal(result.status,'completed');assert.equal(result.source,'pull');assert.equal(posts,1);assert.equal(reads,2);
});
test('a transient busy observation retains one stop request and requires a fresh fence and absent window',async()=>{
  let reads=0,posts=0;
  const client={postWorkerAction:async()=>{posts++;throw Error('HTTP 400: [Errno 11] Resource temporarily unavailable');},
    getWorkerTasks:async()=>{reads++;if(reads===1)throw Error('[Errno 11] Resource temporarily unavailable');return snapshot(true);}};
  const result=await P.stopPulledTask(client,plan,{...job,socketPath:'/tmp/tmux-1/s'},'stop-one');
  assert.equal(posts,1);assert.equal(reads,2);assert.equal(result.status,'completed');
  assert.match(result.priorObservationError,/Errno 11/);assert.match(result.stopRequestError,/Errno 11/);
  let permanentPosts=0;
  await assert.rejects(P.stopPulledTask({postWorkerAction:async()=>{permanentPosts++},getWorkerTasks:async()=>{throw Error('permission denied')}},
    plan,{...job,socketPath:'/tmp/tmux-1/s'},'stop-two'),/permission denied/);
  assert.equal(permanentPosts,1);
});
test('result observations keep full verification while stop verification falls back only on an explicit old endpoint rejection',async()=>{
 assert.equal(P.taskQuery(plan,{...job,workingDirectory:'scripts'}).workingDirectory,'scripts');
 let reads=0,posts=0;
 const client={postWorkerAction:async()=>{posts++;},getWorkerTasks:async(_,options)=>{
  reads++;if(options.executionOnly)throw Error('EXECUTION_INVENTORY_SELECTION_INVALID');return snapshot(true);
 }};
 await P.queryTask(client,plan,job);assert.equal(reads,1);
 await P.stopPulledTask(client,plan,{...job,socketPath:'/tmp/tmux-1/s'},'original-stop');assert.equal(reads,3);assert.equal(posts,1);
});
test('a failed query ends this round; old protocols and foreign identities never release a job',async()=>{
  await assert.rejects(P.queryTask({getWorkerTasks:()=>new Promise(()=>{})},plan,job,20),/查询超时/);
  await assert.rejects(P.queryTask({getWorkerTasks:async()=>{throw Error('offline');}},plan,job),/offline/);
  await assert.rejects(P.queryTask({getWorkerTasks:async()=>({capabilities:{}})},plan,job),/PROTOCOL_REQUIRED/);
  await assert.rejects(P.queryTask({getWorkerTasks:async()=>({...snapshot(true),queryComplete:false})},plan,job),/查询未完成/);
  const foreign=snapshot(true);foreign.tasks[0].observation.projectId='other';
  await assert.rejects(P.queryTask({getWorkerTasks:async()=>foreign},plan,job),/commandId/);
});
test('an unknown original socket cannot be settled by a different empty server',async()=>{
 let posts=0;const client={postWorkerAction:async()=>{posts++;},getWorkerTasks:async()=>snapshot(true)};
 await assert.rejects(P.stopPulledTask(client,plan,job,'original-stop'),/TASK_SOCKET_IDENTITY_UNKNOWN/);
 assert.equal(posts,0);
 const mismatched={...job,socketPath:'/tmp/tmux/original'};
 await assert.rejects(P.queryTask(client,plan,mismatched,100,{executionOnly:true}),/TASK_SOCKET_IDENTITY_UNKNOWN/);
});
test('a retained missing start can be fenced only by its exact all-socket cancellation lookup',async()=>{
 const target={...job,status:'unknown',command:'sleep 12',startIntent:{workerId:'w',commandId:'c'},
  stopIntent:{workerId:'w',commandId:'c',state:'pending',retainTask:true}};
 const inventory=cancelled=>{
  const s={...snapshot(cancelled),executionOnly:true,queryScope:'all-sockets'};
  const row=s.tasks[0];
  Object.assign(row,{executionState:'missing',workflowId:plan.id,experimentIndex:0,outputDir:job.outputDir,command:target.command});
  Object.assign(row.observation,{executionContract:'declared-command-v1',tmux:null});
  return s;
 };
 for(const already of [false,true]){
  const posts=[],reads=[];
  const result=await P.stopPulledTask({
    async getWorkerTasks(_,options){reads.push(options.queries[0].socketPath);return reads.length===1?inventory(already):snapshot(true);},
    async postWorkerAction(worker,action,body){posts.push([worker,action,body.targetCommandId,body.socketPath]);}
  },plan,target,'stop-missing');
  assert.equal(result.status,'completed');
  assert.deepEqual(reads,[undefined,'/tmp/tmux-1/s']);
  assert.deepEqual(posts,already?[]:[['w','stop-worker-task','c','/tmp/tmux-1/s']]);
 }
 for(const change of [
  s=>s.queryScope='socket',s=>s.executionOnly=false,s=>s.tasks.push({...s.tasks[0]}),
  s=>delete s.tasks[0].observation.cancelled,s=>s.tasks[0].observation.cancelQueryError='unreachable',
  s=>s.tasks[0].workflowId='other',s=>s.tasks[0].experimentIndex=1,s=>s.tasks[0].outputDir='other',
  (_,t)=>t.startIntent.commandId='other',(_,t)=>delete t.stopIntent
 ]){
  const s=inventory(false),t=structuredClone(target);change(s,t);let posts=0;
  await assert.rejects(P.stopPulledTask({getWorkerTasks:async()=>s,postWorkerAction:async()=>{posts++;}},plan,t,'stop-missing'),/TASK_SOCKET_IDENTITY_UNKNOWN/);
  assert.equal(posts,0);
 }
});
test('retry accepts an exact confirmed stop only with fresh matching cancellation on the unique socket',async()=>{
 const stopped={...job,command:'sleep 12'};
 Q.confirmRetainedTaskStop(plan,stopped);
 const inventory=()=>{
  const s={...snapshot(true),executionOnly:true,queryScope:'all-sockets'};
  Object.assign(s.tasks[0],{executionState:'missing',workflowId:plan.id,experimentIndex:0,outputDir:job.outputDir,command:stopped.command});
  Object.assign(s.tasks[0].observation,{executionContract:'declared-command-v1',tmux:null});return s;
 };
 let reads=0,posts=0;
 const result=await P.stopPulledTask({getWorkerTasks:async()=>++reads===1?inventory():snapshot(true),postWorkerAction:async()=>{posts++;}},plan,stopped,'retry-fence');
 assert.equal(result.status,'completed');assert.equal(posts,0);assert.equal(reads,2);
 for(const alter of [s=>s.tasks[0].observation.cancelled=false,s=>s.queryScope='socket',s=>s.tasks[0].workflowId='other',s=>s.tasks[0].observation.cancelQueryError='offline']){
  const s=inventory();alter(s);let n=0;
  await assert.rejects(P.stopPulledTask({getWorkerTasks:async()=>s,postWorkerAction:async()=>{n++;}},plan,stopped,'retry-fence'),/TASK_SOCKET_IDENTITY_UNKNOWN/);assert.equal(n,0);
 }
 const foreign={...stopped,commandId:'another'};let n=0;
 await assert.rejects(P.stopPulledTask({getWorkerTasks:async()=>inventory(),postWorkerAction:async()=>{n++;}},plan,foreign,'retry-fence'),/commandId|TASK_SOCKET_IDENTITY_UNKNOWN/);assert.equal(n,0);
});
test('only declared tasks return locally; unproven running projections are not persisted as truth',()=>{
  const legacy={schemaVersion:1,plans:[{...plan,resultPathPolicy:'declared',jobs:[{...job,executionState:'running',error:'old'}]}]};
  const old=JSON.parse(JSON.stringify(legacy));
  assert.throws(()=>P.returnPulledJobToLocal(legacy,'wf',0,'c'),/旧任务.*不支持/);
  assert.deepEqual(JSON.parse(Q.serializeDistributedQueue(legacy)),old);assert.deepEqual(legacy,old);
  const native={...job,command:'echo ok',workingDirectory:'.',outputs:[],attempt:0,socketPath:'/tmp/tmux/old'};
  const next=P.returnPulledJobToLocal({schemaVersion:1,plans:[{...plan,resultPathPolicy:'declared',jobs:[{...native,executionState:'running',resultState:'unverified'}]}]},'wf',0,'c');
  assert.equal(next.plans[0].jobs[0].workerId,undefined);assert.equal(next.plans[0].jobs[0].commandId,undefined);
  assert.equal(next.plans[0].jobs[0].socketPath,undefined);
  assert.equal(next.plans[0].jobs[0].status,'pending');assert.equal(next.plans[0].jobs[0].outputDir,'work/job');
  assert.equal(next.plans[0].jobs[0].attempt,0);
  const disk=JSON.parse(Q.serializeDistributedQueue({schemaVersion:1,plans:[{...plan,resultPathPolicy:'declared',jobs:[{...native,executionState:'running',error:'old'}]}]}));
  assert.equal(disk.plans[0].jobs[0].status,'unknown');assert.equal(disk.plans[0].jobs[0].executionState,undefined);
  assert.equal(disk.plans[0].jobs[0].error,undefined);
});
