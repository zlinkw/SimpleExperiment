const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const P=require('../../src/features/PulledTaskControl.ts'),Q=require('../../src/features/DistributedPlanQueue.ts');
const plan={id:'wf',projectId:'p',planFile:'plans/p.yaml',revision:'a',codeFingerprint:'b',jobs:[],enqueuedAt:new Date().toISOString()};
const job={index:0,workerId:'w',commandId:'c',status:'running',outputDir:'work/job',collectionResultCsv:'tmp/result/job.csv',lifecycleProtocol:2};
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
