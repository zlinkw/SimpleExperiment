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

test('explicit native rerun gets one new command even when allocated back to the same Worker and GPU',()=>{
  const oldInput={projectId:'p',planFile:'plans/p.yaml',revision:'r',codeFingerprint:'code',executionMode:'train_test',
    jobs:[{index:0,case:'a',seed:42,outputDir:'work/a',collectionResultCsv:'tmp/a.csv'}]};
  const original=structuredClone(oldInput);
  assert.throws(()=>Q.enqueuePlan(Q.emptyDistributedQueue(),oldInput,'wf'),/Invalid or repeated Plan job/);
  assert.deepEqual(oldInput,original);
  let queue=Q.enqueuePlan(Q.emptyDistributedQueue(),{...oldInput,jobs:[{...oldInput.jobs[0],command:'echo ok',workingDirectory:'.',outputs:[]}]},'wf');
  const worker={workerId:'w',online:true,declaredJobPaths:true,codeFingerprint:'code',idleGpuIds:['0']};
  queue=Q.allocateAvailable(queue,[worker]).queue;
  const old=queue.plans[0].jobs[0].commandId;
  Object.assign(queue.plans[0].jobs[0],{status:'unknown',executionState:'missing',tmuxWindowId:'@old',tmuxPane:'%old',logPath:'old.log',
    verifiedCompletion:{identity:'old'},trustedTerminalProof:{identity:'old'},latestArtifactSync:{identity:'old'},mirroredWorkerIds:['w']});
  const retry=P.returnPulledJobToLocal(queue,'wf',0,old),input=retry.plans[0].jobs[0];
  assert.ok(input.nextCommandId);assert.notEqual(input.nextCommandId,old);
  assert.equal(input.startIntent,undefined);assert.equal(input.tmuxWindowId,undefined);assert.equal(input.logPath,undefined);
  assert.equal(input.verifiedCompletion,undefined);assert.equal(input.trustedTerminalProof,undefined);
  assert.equal(input.latestArtifactSync,undefined);assert.equal(input.mirroredWorkerIds,undefined);
  const restored=Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(retry)));
  const next=Q.allocateAvailable(restored,[worker]);
  assert.equal(next.dispatches.length,1);assert.equal(next.dispatches[0].commandId,input.nextCommandId);
  assert.notEqual(next.dispatches[0].commandId,old,'the old Scheduler cancellation fence must not reject the new explicit run');
  assert.equal(input.history.at(-1).commandId,old);assert.equal(input.outputDir,'work/a');
  assert.equal(Q.durableCommandId(restored.plans[0],restored.plans[0].jobs[0],'w','1'),input.nextCommandId,'allocation does not regenerate a saved request identity');
  assert.equal(input.history.at(-1).logPath,'old.log');
  assert.throws(()=>P.returnPulledJobToLocal(next.queue,'wf',0,old),/身份已变化/);
});

test('the retry entry rejects old input before any worker query or cleanup',async()=>{
  const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);let method='';
  const visit=n=>{if(ts.isMethodDeclaration(n)&&['retryDistributedJobFromUi','retryExactTaskFromUi'].includes(n.name.getText(tree)))method+=n.getText(tree)+'\n';ts.forEachChild(n,visit);};visit(tree);
  assert.ok(method);const Host=vm.runInNewContext(ts.transpileModule(`class Host { ${method} }; Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{workspaceRoot:()=>'/project',mcpInvocation:{getStore:()=>undefined}});
  for(const legacy of [{...job,status:'failed'},{...job,status:'failed',lifecycleProtocol:1,command:'echo ok'}]) {
    let calls=0;const before=structuredClone(legacy),host=new Host();
    Object.assign(host,{client:{getWorkerTasks:async()=>{calls++;}},captureProjectContext:()=>({root:'/project',signal:new AbortController().signal}),projectContextIsCurrent:()=>true,
      workerActionTargets:()=>[],loadDistributedQueue:async()=>({plans:[{...plan,resultPathPolicy:'declared',jobs:[legacy]}]}),
      retryPulledJob:async()=>{calls++;},simpleSftpApiCall:async()=>{calls++;}});
    await assert.rejects(host.retryDistributedJobFromUi({planId:'wf',jobIndex:0,commandId:'c'}),/TASK_FORMAT_UNSUPPORTED/);
    assert.equal(calls,0);assert.deepEqual(legacy,before);
  }
});
