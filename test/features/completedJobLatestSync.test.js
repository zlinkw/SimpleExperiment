const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {CompletedJobSyncHost}=require('../../src/extension/CompletedJobSyncHost.ts'),{canonicalProjectId}=require('../../src/features/DistributedPlanQueue.ts');
const {buildScopeStatuses,scopeInventoryPathAllowed}=require('../../src/features/SyncScopeStatus.ts');
const {planLatestWorkerMerge}=require('../../src/features/SyncLatestMerge.ts'),{runSyncScopeBatch}=require('../../src/features/SyncScopeBatch.ts');
test('one enabled Worker skips artifact synchronization before joining any old run or reading queue state',async()=>{
 const h={workerCodeSyncTargets:()=>[{id:'current'}],completedJobSyncRuns:new Map([['/fixture',{key:'old',promise:Promise.resolve({synced:99,errors:['old']})}]]),
  loadDistributedQueue:()=>assert.fail('single-Worker mode must not inspect the artifact synchronization queue')};
 const host=new CompletedJobSyncHost(h,'/fixture',()=>true);
 const report=await host.run(['.']);
 assert.deepEqual(report,{synced:0,excluded:0,errors:[]});assert.equal(h.completedJobSyncRuns.size,1,'another active record remains untouched');
 await assert.rejects(host.run(['.'],{force:true,jobs:[{planId:'p',index:0,commandId:'c'}]}),/至少需要两台已启用 Worker/);
 assert.equal(h.completedJobSyncRuns.size,1,'force refusal leaves the old run untouched');
});
test('an ended command with unverified artifacts cannot start synchronization',async()=>{
 const f=fixture();f.jobs[0].completionState='unverified';
 assert.deepEqual(await f.run(),{synced:0,excluded:0,errors:[]});assert.equal(f.transfers.length,0);
 await assert.rejects(new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]}),/所选任务未完成/);
 assert.equal(f.transfers.length,0);
});
test('stale queue data cannot start a new artifact transfer',async()=>{
 const f=fixture();f.h.distributedQueueStorageDiagnostics={status:'stale'};
 await assert.rejects(f.run(),/任务队列读取未完成/);
 assert.equal(f.transfers.length,0);assert.equal(f.jobs[0].latestArtifactSync,undefined);
});
test('a changed sync scope cancels the old round without a failure notice',async()=>{
 const f=fixture();let current=true;
 f.h.mergeLatestWorkerVersions=async(...args)=>{current=false;await args[5].assertCurrent();};
 await assert.rejects(new CompletedJobSyncHost(f.h,f.root,()=>current).run(['.']),error=>
  error instanceof require('../../src/core/UiCommandCancelled.ts').UiCommandCancelled);
 assert.equal(f.transfers.length,0);assert.equal(f.nativeNotes.length,0);assert.equal(f.jobs[0].latestArtifactSync,undefined);
});
test('active jobs sharing selected outputs stop the copy, while excluded paths remain independent',async()=>{
 const f=fixture();Object.assign(f.jobs[1],{executionState:'running',outputs:['work_dirs/p/job0/model.pth']});delete f.jobs[1].verifiedCompletion;
 const blocked=await f.run();assert.equal(blocked.synced,0);assert.equal(f.transfers.length,0);
 assert.match(blocked.errors.join(' '),/其他运行中的任务/);
 for(const [status,executionState] of [['queued',undefined],['dispatching',undefined],['unknown','unknown']]){
  const pending=fixture();Object.assign(pending.jobs[1],{status,executionState,outputs:['work_dirs/p/job0/model.pth']});delete pending.jobs[1].verifiedCompletion;
  const result=await pending.run();assert.equal(result.synced,0);assert.equal(pending.transfers.length,0);assert.match(result.errors.join(' '),/其他运行中的任务/);
 }
 const uncertain=fixture();Object.assign(uncertain.jobs[1],{status:'unknown',executionState:'unknown',outputs:['work_dirs/p/job0/model.pth']});
 const uncertainResult=await uncertain.run();assert.equal(uncertainResult.synced,0);assert.equal(uncertain.transfers.length,0);
 assert.match(uncertainResult.errors.join(' '),/其他运行中的任务/);
 const g=fixture();Object.assign(g.jobs[1],{executionState:'running',outputs:['work_dirs/p/job0/model.pth']});delete g.jobs[1].verifiedCompletion;
 const allowed=await new CompletedJobSyncHost(g.h,g.root,()=>true).run(['.'],{excluded:['work_dirs/p/job0/model.pth']});
 assert.equal(allowed.synced,1);assert.ok(g.transfers.every(row=>!row.relativePaths.includes('work_dirs/p/job0/model.pth')));
 const h=fixture(),older={...h.jobs[0],commandId:'older',status:'running',executionState:'running'};
 h.queue.plans.unshift({...h.queue.plans[0],id:'older-plan',enqueuedAt:'2026-10-13T00:00:00Z',jobs:[older]});
 const stillRunning=await h.run();assert.equal(stillRunning.synced,0);assert.equal(h.transfers.length,0);
 assert.match(stillRunning.errors.join(' '),/其他运行中的任务/);
 const independent=fixture(),foreign={...independent.jobs[0],commandId:'other-project',status:'running',executionState:'running'};
 independent.queue.plans.push({...independent.queue.plans[0],id:'other-plan',projectId:'/another-project',jobs:[foreign]});
 assert.equal((await independent.run()).synced,1,'another project does not hold this project’s output path');
});
test('a hold under an excluded path does not block selected sibling artifacts',async()=>{
 const f=fixture(),file='work_dirs/p/job0/model.pth';
 await require('../../src/features/SyncResolution.ts').saveSyncHolds(f.root,f.root,
  {[file]:{endpointId:'b',deletedAt:'2099-01-01T00:00:00Z',directory:false,status:'pending'}});
 const report=await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{excluded:[file]});
 assert.equal(report.synced,1);assert.deepEqual(report.errors,[]);
 assert.ok(f.transfers.every(row=>!row.relativePaths.includes(file)));
});
test('a hold predating the job still prevents its deleted path from being restored',async()=>{
 const f=fixture(),file='work_dirs/p/job0/model.pth';
 await require('../../src/features/SyncResolution.ts').saveSyncHolds(f.root,f.root,
  {[file]:{endpointId:'b',deletedAt:'2020-01-01T00:00:00Z',directory:false,status:'pending'}});
 const report=await f.run();
 assert.equal(report.synced,0);assert.match(report.errors.join(' '),/暂停.*同步/);
 assert.ok(f.transfers.length>0);assert.ok(f.transfers.every(row=>!row.relativePaths.includes(file)));
 assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
});
test('a local-only hold does not block Worker to Worker artifact synchronization',async()=>{
 const f=fixture(),file='work_dirs/p/job0/model.pth';
 await require('../../src/features/SyncResolution.ts').saveSyncHolds(f.root,f.root,
  {[file]:{endpointId:'local',deletedAt:'2020-01-01T00:00:00Z',directory:false,status:'pending'}});
 const report=await f.run();
 assert.equal(report.synced,1);assert.deepEqual(report.errors,[]);
});
test('a wholly paused selection stays partial and resumes after the hold is resolved',async()=>{
 const f=fixture(),file='work_dirs/p/job0/model.pth',store=require('../../src/features/SyncResolution.ts');
 await store.saveSyncHolds(f.root,f.root,{[file]:{endpointId:'b',deletedAt:'2020-01-01T00:00:00Z',directory:false,status:'pending'}});
 const blocked=await f.run([file]);assert.equal(blocked.synced,0);assert.equal(f.transfers.length,0);assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 await store.saveSyncHolds(f.root,f.root,{[file]:{endpointId:'b',deletedAt:'2020-01-01T00:00:00Z',directory:false,status:'resolved',sha256:'a'.repeat(64)}});
 const resumed=await f.run([file]);assert.equal(resumed.synced,1);assert.equal(f.inventory.b[file].sha256,'a'.repeat(64));
});
test('a verified label without its exact completion proof cannot start synchronization',async()=>{
 const f=fixture();f.jobs[0].verifiedCompletion.identity='old identity';
 assert.deepEqual(await f.run(),{synced:0,excluded:0,errors:[]});assert.equal(f.transfers.length,0);
});
test('revoked artifact confirmation stops remaining targets and never reports sync success',async()=>{
 const f=fixture(), transfer=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async(...args)=>{await transfer(...args);f.jobs[0].completionState='unverified';};
 await f.run();assert.equal(f.transfers.length,1);assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 assert.match(f.jobs[0].artifactError,/完成确认已失效/);
});
test('a changed completed-job source identity stops remaining copies and cannot receive the old receipt',async()=>{
 const f=fixture(), transfer=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async(...args)=>{await transfer(...args);f.jobs[0].workerId='b';};
 const report=await f.run();assert.equal(f.transfers.length,1);assert.equal(report.synced,0);
 assert.equal(f.jobs[0].latestArtifactSync,undefined);assert.equal(f.jobs[0].workerId,'b');
});
test('withdrawn completion proof stops the remaining copies without writing a stale receipt',async()=>{
 const f=fixture(), transfer=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async(...args)=>{await transfer(...args);delete f.jobs[0].verifiedCompletion;};
 const report=await f.run();assert.equal(f.transfers.length,1);assert.equal(report.synced,0);
 assert.equal(f.jobs[0].latestArtifactSync,undefined);
});
test('new artifact evidence stops the old copy and is not overwritten by its receipt',async()=>{
 const f=fixture(), transfer=f.h.simpleSftpApiCall, file='work_dirs/p/job0/model.pth';
 f.h.simpleSftpApiCall=async(...args)=>{await transfer(...args);f.jobs[0].artifacts={[file]:'e'.repeat(64)};};
 const report=await f.run();
 assert.equal(report.synced,0);assert.equal(f.transfers.length,1);
 assert.equal(f.jobs[0].artifacts[file],'e'.repeat(64));assert.equal(f.jobs[0].latestArtifactSync,undefined);
});
function jobQueueMutation(tree){
 let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name.getText(tree)==='patchDistributedJob')method=node;ts.forEachChild(node,visit);}visit(tree);
 const {completionIdentity,hasVerifiedCompletion}=require('../../src/features/VerifiedCompletion.ts');
 const PlanArtifactSyncStatus=require('../../src/features/PlanArtifactSyncStatus.ts');
 return vm.runInNewContext(ts.transpileModule('class Host{'+method.getText(tree)+'};Host.prototype.patchDistributedJob',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{completionIdentity,hasVerifiedCompletion,PlanArtifactSyncStatus});
}
test('the queue mutation rejects a receipt when the same command now belongs to another worker',async()=>{
 const {completionIdentity}=require('../../src/features/VerifiedCompletion.ts');
 const PlanArtifactSyncStatus=require('../../src/features/PlanArtifactSyncStatus.ts');
 const patch=jobQueueMutation(ast);
 const job={index:0,attempt:0,workerId:'a',commandId:'c',command:'run',lifecycleProtocol:2,outputDir:'out',status:'completed',completionState:'verified'},plan={id:'p',projectId:'x',jobs:[job]};
 const expectedCompletionIdentity=completionIdentity(plan,job);let queue={plans:[plan]};
 const host={saveDistributedQueue:async(_root,_unused,options)=>{queue=options.mutateLatest(queue);}};
 job.workerId='b';assert.equal(await patch.call(host,'root','p',0,0,{expectedCommandId:'c',expectedCompletionIdentity,artifacts:{'out/a':'old'}}),false);
 assert.equal(queue.plans[0].jobs[0].artifacts,undefined);
 job.workerId='a';
 assert.equal(await patch.call(host,'root','p',0,0,{expectedCommandId:'c',expectedCompletionIdentity,requireVerifiedCompletion:true,artifacts:{'out/a':'old'}}),false);
 job.verifiedCompletion={schemaVersion:1,identity:expectedCompletionIdentity,verifiedAt:'2026-10-14T01:00:00Z',exitCode:0};
 assert.equal(await patch.call(host,'root','p',0,0,{expectedCommandId:'c',expectedCompletionIdentity,requireVerifiedCompletion:true,artifacts:{'out/a':'current'}}),true);
 assert.equal(queue.plans[0].jobs[0].artifacts['out/a'],'current');
 const expectedArtifactDigest=PlanArtifactSyncStatus.jobArtifactSyncDigest(queue.plans[0].jobs[0]);
 queue.plans[0].jobs[0].artifacts={'out/a':'new evidence'};
 assert.equal(await patch.call(host,'root','p',0,0,{expectedCommandId:'c',expectedCompletionIdentity,expectedArtifactDigest,requireVerifiedCompletion:true,artifacts:{'out/a':'stale'}}),false);
 assert.equal(queue.plans[0].jobs[0].artifacts['out/a'],'new evidence');
});
test('a source identity change at receipt publication is not reported as synchronized',async()=>{
 const f=fixture(),patch=f.h.patchDistributedJob;let changed=false;
 f.h.patchDistributedJob=async(...args)=>{if(!changed){changed=true;f.jobs[0].workerId='b';}return patch(...args);};
 const report=await f.run();assert.equal(report.synced,0);assert.equal(report.errors.length,1);
 assert.equal(f.jobs[0].latestArtifactSync,undefined);
});
test('single-Worker background entries skip follow-up; manual entry verifies its selected job',async()=>{
 const text=fs.readFileSync(path.resolve(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('legacy.ts',text,ts.ScriptTarget.Latest,true);
 const names=['artifactSyncFromUi','syncCompletedPlanArtifacts','refreshPlanArtifactSyncStatus','syncDistributedJobArtifacts'],methods=new Map();
 function visit(node){if(ts.isMethodDeclaration(node)&&names.includes(node.name.getText(tree)))methods.set(node.name.getText(tree),node.getText(tree));ts.forEachChild(node,visit);}visit(tree);
 for(const name of names.filter(name=>name!=='artifactSyncFromUi')){
  const method=vm.runInNewContext(ts.transpileModule('class Host{'+methods.get(name)+'};Host.prototype.'+name,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
  const host=new Proxy({workerCodeSyncTargets:()=>[{id:'only'}]},{get(target,key){if(key in target)return target[key];assert.fail(name+' unexpectedly accessed '+String(key));}});
  await method.call(host,{});
 }
 const {completionIdentity,hasVerifiedCompletion}=require('../../src/features/VerifiedCompletion.ts');
 const job={index:0,command:'run',workingDirectory:'.',outputs:['out/a'],commandId:'c',workerId:'only',outputDir:'out',status:'completed',lifecycleProtocol:2};
 const plan={id:'p',projectId:canonicalProjectId('/fixture'),jobs:[job]};
 job.verifiedCompletion={schemaVersion:1,identity:completionIdentity(plan,job),verifiedAt:'2026-10-14T01:00:00Z',exitCode:0};
 const manual=vm.runInNewContext(ts.transpileModule('class Host{'+methods.get('artifactSyncFromUi')+'};Host.prototype.artifactSyncFromUi',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {workspaceRoot:()=>'/fixture',hasVerifiedCompletion,mcpInvocation:{getStore:()=>undefined},configuredMirrorScope:()=>({paths:['work_dirs'],excluded:[]}),vscode:{workspace:{getConfiguration:()=>({})},Uri:{file:x=>x}}});
 const host=new Proxy({client:{},projectContextGeneration:1,distributedPlanStopEpoch:0,workerCodeSyncTargets:()=>[{id:'only'}],loadDistributedQueue:async()=>({plans:[plan]})},
  {get(target,key){if(key in target)return target[key];assert.fail('manual entry unexpectedly accessed '+String(key));}});
 const result=await manual.call(host,{planId:'p',jobIndex:0,commandId:'c'});
 assert.equal(result.status,'completed');assert.match(result.message,/无需 Worker 间产物同步；未重新核实文件状态/);
 await assert.rejects(manual.call(host,{planId:'missing',jobIndex:0,commandId:'c'}),/PLAN 身份已变化/);
 delete job.verifiedCompletion;await assert.rejects(manual.call(host,{planId:'p',jobIndex:0,commandId:'c'}),/尚未确认/);
});
test('two completed Plans use one archive per Worker pair and keep independent job results',async()=>{
 const f=fixture();f.jobs[1].status='completed';
 for(const file of ['work_dirs/p/job1/model.pth','work_dirs/p/job1/artifact_manifest.json','tmp/result/job1.csv'])f.inventory.a[file]={sha256:'c'.repeat(64),size:3,modifiedAtMs:1};
 const first=f.queue.plans[0];first.jobs=[f.jobs[0]];f.queue.plans.push({...first,id:'second-plan',planFile:'plans/second.yaml',jobs:[f.jobs[1]]});
 f.jobs[1].verifiedCompletion.identity=require('../../src/features/VerifiedCompletion.ts').completionIdentity(f.queue.plans[1],f.jobs[1]);
 const report=await f.run();assert.equal(report.synced,2);assert.deepEqual(report.errors,[]);
 assert.equal(f.transfers.length,2,'one compressed transfer for each of a→b and a→c');
 assert.ok(f.transfers.every(row=>row.relativePaths.some(file=>file.includes('job0'))&&row.relativePaths.some(file=>file.includes('job1'))));
 for(const job of f.jobs){assert.equal(job.latestArtifactSync.state,'synced');assert.ok(Object.keys(job.artifacts).every(file=>file.includes('job'+job.index)));}
 assert.ok(f.transfers.every(row=>row.retentionKey.startsWith('job-artifacts-batch:')));
 assert.equal(f.h.activeArtifactSyncScopes.size,0);
});

function completedPair(){const f=fixture();f.jobs[1].status='completed';giveJob1Source(f);return f;}

test('single artifact transfer rechecks the current context at the actual send boundary',async()=>{
 const normal=fixture();await normal.run();assert.equal(normal.transfers.length,2);
 const cancelled=fixture();cancelled.setPrepareSend(async()=>{await Promise.resolve();cancelled.setCurrent(false);});
 await assert.rejects(cancelled.run(),/同步已停止|项目、连接或同步范围已变化/);
 assert.equal(cancelled.transfers.length,0);
 const sent=fixture();sent.setAfterSend(async()=>{sent.setCurrent(false);});
 await assert.rejects(sent.run(),/同步已停止|项目、连接或同步范围已变化/);
 assert.equal(sent.transfers.length,1,'a completed send remains recorded when the context changes afterwards');
});

test('prepared artifact transfer rechecks every contributing job inside beforeSend',async()=>{
 const normal=completedPair();await normal.run();assert.equal(normal.transfers.length,2);
 const changed=completedPair();changed.setPrepareSend(async()=>{
  await Promise.resolve();const load=changed.h.loadDistributedQueue;let checks=0;
  changed.h.loadDistributedQueue=async(...args)=>{if(++checks===3)changed.jobs[1].verifiedCompletion=undefined;return load(...args);};
 });
 const result=await changed.run();
 const evidence=JSON.stringify({transfers:changed.transfers,errors:result.errors,jobs:changed.jobs.map(job=>({commandId:job.commandId,verifiedCompletion:job.verifiedCompletion,latestArtifactSync:job.latestArtifactSync}))});
 assert.deepEqual(changed.transfers.map(row=>row.destination.id),['c'],evidence);
 assert.ok(changed.transfers.every(row=>row.source.id==='a'&&row.relativePaths.length>0&&row.relativePaths.every(file=>file.includes('job0')&&!file.includes('job1')&&row.expectedSourceHashes[file]===changed.inventory.a[file].sha256)),evidence);
 assert.ok(result.errors.length>0&&!changed.jobs[1].verifiedCompletion&&changed.jobs[1].latestArtifactSync?.state!=='synced',evidence);
 const cancelled=completedPair();cancelled.setPrepareSend(async()=>{await Promise.resolve();cancelled.setCurrent(false);});
 await assert.rejects(cancelled.run(),/同步已停止|项目、连接或同步范围已变化/);
 assert.equal(cancelled.transfers.length,0);
});
function confirmFixture(f){const {completionIdentity}=require('../../src/features/VerifiedCompletion.ts');for(const plan of f.queue.plans)for(const job of plan.jobs)job.verifiedCompletion.identity=completionIdentity(plan,job);}
test('declared commands synchronize each selected ordinary output without scientific result files',async()=>{
 const f=fixture();
 for(const job of f.jobs) Object.assign(job,{case:'analysis',seed:undefined,command:`run ${job.index}`,outputs:[`reports/job${job.index}`],collectionResultCsv:undefined,status:'completed'});
 confirmFixture(f);
 for(const file of Object.keys(f.inventory.a)) delete f.inventory.a[file];
 for(const id of ['b','c']) for(const file of Object.keys(f.inventory[id])) delete f.inventory[id][file];
 for(const index of [0,1]) f.inventory.a[`reports/job${index}/report.txt`]={sha256:String(index+1).repeat(64),size:3,modifiedAtMs:1};
 const result=await f.run(['reports']);
 assert.equal(result.synced,2);assert.deepEqual(result.errors,[]);
 assert.ok(f.transfers.every(row=>row.relativePaths.every(file=>file.startsWith('reports/'))));
 for(const job of f.jobs) assert.equal(job.latestArtifactSync.state,'synced');
});
test('artifact sync respects explicit code scopes without blocking an unselected sibling',async()=>{
 const f=fixture(),job=f.jobs[0];
 Object.assign(job,{command:'run',outputs:['reports/job0'],collectionResultCsv:undefined});confirmFixture(f);
 f.config.inspect=()=>({workspaceFolderValue:['src']});
 f.inventory.a['reports/job0/ordinary.txt']={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
 assert.equal((await f.run(['reports'])).synced,1);
 const g=fixture(),other=g.jobs[0];
 Object.assign(other,{command:'run',outputs:['reports/job0'],collectionResultCsv:undefined});confirmFixture(g);
 g.config.inspect=()=>({workspaceFolderValue:['reports/job0/code.py']});
 g.inventory.a['reports/job0/code.py']={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
 const blocked=await g.run(['reports']);assert.equal(blocked.synced,0);assert.match(blocked.errors.join(' '),/代码以本机为准/);assert.equal(g.transfers.length,0);
});
test('a declared command synchronizes an explicitly selected result file without marking excluded paths mirrored',async()=>{
 const f=fixture(),job=f.jobs[0];Object.assign(job,{command:'run',outputs:[],actualExecutionMode:'train'});
 confirmFixture(f);
 const report=await f.run(['tmp/result']);assert.equal(report.synced,1);assert.deepEqual(report.errors,[]);
 for(const id of ['b','c'])assert.equal(f.inventory[id]['tmp/result/job0.csv'].sha256,'a'.repeat(64));
 assert.deepEqual(job.mirroredWorkerIds,[]);
 const g=fixture(),other=g.jobs[0];Object.assign(other,{command:'run',outputs:[],actualExecutionMode:'train'});
 confirmFixture(g);
 const scoped=await g.run(['work_dirs/p/job0']);assert.equal(scoped.synced,1);assert.deepEqual(scoped.errors,[]);
 assert.deepEqual(other.mirroredWorkerIds,[],'an unchecked declared file is not marked mirrored');
 const h=fixture(),partial=h.jobs[0];Object.assign(partial,{command:'run',outputs:['reports/job0'],collectionResultCsv:undefined});
 confirmFixture(h);
 const partialResult=await h.run(['work_dirs/p/job0']);assert.equal(partialResult.synced,1);assert.deepEqual(partial.mirroredWorkerIds,[],'an unchecked declared output is not marked mirrored');
 const i=fixture(),nested=i.jobs[0];Object.assign(nested,{command:'run',outputs:[],collectionResultCsv:'work_dirs/p/job0/result.csv'});
 confirmFixture(i);
 i.inventory.a[nested.collectionResultCsv]={sha256:'d'.repeat(64),size:3,modifiedAtMs:1};
 const nestedResult=await i.run(['work_dirs/p/job0']);assert.equal(nestedResult.synced,1);assert.deepEqual(nested.mirroredWorkerIds,['a','b','c']);
});
test('declared ordinary output names are not treated as machine state solely by suffix',async()=>{
 const f=fixture(),job=f.jobs[0];
 Object.assign(job,{command:'run',outputs:['reports/job0'],collectionResultCsv:undefined});
 confirmFixture(f);
 for(const id of ['a','b','c']) for(const file of Object.keys(f.inventory[id])) delete f.inventory[id][file];
 const files=['report.lock','worker.pid','run.exit_code','draft.writing','run.pending','data.tmp','data.upload.part','.env','.tb_mean.lock','.cache/result','env/result'].map(name=>'reports/job0/'+name);
 for(const file of files) f.inventory.a[file]={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
 const refresh=f.h.refreshSyncScopeStatus,verify=f.h.verifiedSftpProjectInventory;
 f.h.refreshSyncScopeStatus=async(...args)=>{assert.equal(args[7],true);return refresh(...args);};
 f.h.verifiedSftpProjectInventory=async args=>{assert.equal(args.inventoryPurpose,'declared-artifacts');return verify(args);};
 const result=await f.run(['reports']);
 assert.equal(result.synced,1);assert.deepEqual(result.errors,[]);
 for(const id of ['b','c']) for(const file of files) assert.equal(f.inventory[id][file].sha256,'a'.repeat(64));
 assert.equal(job.latestArtifactSync.state,'synced');
 assert.equal(scopeInventoryPathAllowed('reports/job0/draft.writing'),false,'普通文件树仍排除临时后缀');
 assert.equal(scopeInventoryPathAllowed('reports/job0/draft.writing',false,['reports/job0'],true),false,'机器状态根仍受保护');
 assert.equal(scopeInventoryPathAllowed('reports/job0/.env',false,['reports/job0'],true),false,'声明产物不能覆盖实际机器状态根');
 assert.equal(scopeInventoryPathAllowed('reports/job0/.git/config',false,[],true),false,'版本控制状态仍受保护');
 assert.equal(scopeInventoryPathAllowed('simple_cluster/results/project_mirror_state.json',false,[],true),false,'固定机器状态仍受保护');
});
test('combined transport retains both exact scope guards through transfer and fresh verification, with independent corruption results',async()=>{
 const f=completedPair(),transfer=f.h.simpleSftpApiCall,inventory=f.h.verifiedSftpProjectInventory;
 const guards=()=>assert.equal(f.h.activeArtifactSyncScopes.size,2,'both job scopes remain protected until the batch finishes');
 f.h.simpleSftpApiCall=async(...args)=>{guards();await transfer(...args);const p=args[1];if(p.destination.id==='b')f.inventory.b['work_dirs/p/job0/model.pth'].sha256='e'.repeat(64);};
 f.h.verifiedSftpProjectInventory=async(...args)=>{guards();return inventory(...args);};
 await f.run();
 assert.equal(f.jobs[0].latestArtifactSync.state,'partial');assert.match(f.jobs[0].artifactError,/文件内容与本次最新产物不符/);
 assert.deepEqual(f.transfers.map(row=>row.destination.id),['b','c']);
 assert.equal(f.inventory.b['work_dirs/p/job0/model.pth'].sha256,'e'.repeat(64));
 assert.equal(f.inventory.c['work_dirs/p/job0/model.pth'].sha256,'a'.repeat(64));
 assert.equal(f.jobs[1].latestArtifactSync.state,'synced','a sibling is not failed by another member’s corrupt output');
 assert.equal(f.h.activeArtifactSyncScopes.size,0);assert.equal(f.jobs[0].status,'completed');
});
function refusedArtifactBatch(overrides={}){
 return Object.assign(Error('reserved by old-id'),{sftpNotStarted:true,sftpBlockedOperationId:'old-id',
  sftpBlockedInstanceId:'old-instance'},overrides);
}

test('a refused combined archive isolates the busy PLAN and commits only the independently verified sibling',async()=>{
 const f=completedPair(),[blocked,free]=f.jobs,first=f.queue.plans[0];
 first.jobs=[blocked];f.queue.plans.push({...first,id:'second',planFile:'plans/second.yaml',jobs:[free]});confirmFixture(f);
 const proofs=f.jobs.map(job=>structuredClone(job.verifiedCompletion));
 const files=f.jobs.map(job=>job.outputDir+'/artifact_manifest.json');
 const {jobArtifactRetentionKey,jobArtifactBatchIdentity}=require('../../src/features/JobArtifactSyncIdentity.ts');
 const members=f.queue.plans.map((plan,i)=>({planId:plan.id,commandId:f.jobs[i].commandId,
  retentionKey:jobArtifactRetentionKey(plan.planFile,f.jobs[i].index,f.jobs[i].case,f.jobs[i].seed),
  files:{[files[i]]:f.inventory.a[files[i]].sha256}}));
 const attempts=[],verified=[],leases=[],acquire=f.h.hostOperationLease.acquire;
 f.h.hostOperationLease.acquire=async input=>{
  const lease=await acquire(input),record={resources:input.resources,releases:0};leases.push(record);
  return {...lease,release:async()=>{record.releases++;assert.equal(f.h.activeArtifactSyncScopes.size,0);await lease.release();}};
 };
 const transfer=f.h.simpleSftpApiCall,inventory=f.h.verifiedSftpProjectInventory;
 f.h.simpleSftpApiCall=async(...args)=>{
  const [method,p,,,,assertCurrent,,beforeSend]=args;
  attempts.push({method,p,guards:f.h.activeArtifactSyncScopes.size,reconcileBlocked:args[8]});
  if(p.destination.id==='b'&&p.relativePaths.includes(files[0])){
   assertCurrent();await beforeSend();assertCurrent();
   throw refusedArtifactBatch();
  }
  return transfer(...args);
 };
 f.h.verifiedSftpProjectInventory=async input=>{
  verified.push([input.source.id,[...input.scopePaths],f.h.activeArtifactSyncScopes.size]);
  return inventory(input);
 };
 const report=await f.run(files);
 assert.equal(report.synced,1);assert.equal(report.excluded,0);assert.equal(report.errors.length,1);
 assert.match(report.errors[0],/plans\/p\.yaml job 0.*reserved by old-id/);
 assert.equal(attempts.length,4);assert.ok(attempts.every(row=>row.method==='sync.serverToServerFpsync'&&row.guards===2));
 assert.ok(attempts.every(row=>row.reconcileBlocked===false),'never reconcile or take over the blocking operation');
 const calls=id=>attempts.filter(({p})=>p.destination.id===id).map(({p})=>[...p.relativePaths]);
 const [batch,...parts]=calls('b');
 assert.deepEqual(batch,files);assert.deepEqual(parts.sort(),[[files[0]],[files[1]]]);
 assert.deepEqual(calls('c'),[files],'the other destination keeps its original combined request');
 for(const {p} of attempts){
  const selected=members.filter((_,index)=>p.relativePaths.includes(files[index]));
  assert.deepEqual({retentionKey:p.retentionKey,generation:p.generation},jobArtifactBatchIdentity(selected));
  assert.deepEqual({...p.expectedSourceHashes},Object.assign({},...selected.map(row=>row.files)));
  assert.equal(p.source.id,'a');assert.equal(p.confirm,true);assert.equal(p.pathConfirmed,true);
 }
 assert.deepEqual(verified.sort(),[['b',[files[1]],2],['c',files,2]]);
 assert.equal(f.transfers.length,2);assert.equal(f.inventory.b[files[0]],undefined);
 assert.deepEqual(f.inventory.b[files[1]],f.inventory.a[files[1]]);
 for(const file of files)assert.deepEqual(f.inventory.c[file],f.inventory.a[file]);
 assert.equal(blocked.latestArtifactSync.state,'partial');assert.match(blocked.artifactError,/reserved by old-id/);
 assert.deepEqual(blocked.latestArtifactSync.scopes,[files[0]]);assert.ok(blocked.latestArtifactSync.retryAfter);
 assert.equal(free.latestArtifactSync.state,'synced');assert.equal(free.artifactError,undefined);
 assert.deepEqual(free.latestArtifactSync.scopes,[files[1]]);assert.deepEqual(free.artifacts,members[1].files);
 assert.deepEqual(free.latestArtifactSync.workerIds,['a','b','c']);assert.deepEqual(free.mirroredWorkerIds,[]);
 assert.deepEqual(f.jobs.map(job=>job.verifiedCompletion),proofs);assert.ok(f.jobs.every(job=>job.status==='completed'));
 assert.equal(f.h.activeArtifactSyncScopes.size,0);assert.equal(f.h.completedJobSyncRuns.size,0);
 assert.equal(leases.length,2);assert.ok(leases.every(lease=>lease.releases===1));
 assert.deepEqual(leases.flatMap(lease=>lease.resources.map(r=>[r.worker,r.scope])).sort(),
  files.flatMap(file=>['a','b','c'].map(id=>[id,file])).sort());
});

test('a sibling losing its completion identity after refusal cannot enter the next send',async()=>{
 const f=completedPair(),transfer=f.h.simpleSftpApiCall,issued=[];
 let refused=false;
 f.h.simpleSftpApiCall=async(...args)=>{
  const [,p,,,,assertCurrent,,beforeSend]=args;
  if(!refused){
   assertCurrent();await beforeSend();assertCurrent();refused=true;
   f.jobs[1].verifiedCompletion=undefined;
   throw refusedArtifactBatch();
  }
  const result=await transfer(...args);issued.push([...p.relativePaths]);return result;
 };
 const report=await f.run();
 assert.equal(refused,true);assert.ok(report.errors.length>0);
 assert.equal(f.transfers.length,2);assert.equal(issued.length,2);
 assert.ok(issued.every(files=>files.length>0&&files.every(file=>file.includes('job0'))));
 assert.deepEqual(f.transfers.map(row=>row.destination.id),['b','c']);
 assert.equal(f.jobs[0].latestArtifactSync.state,'synced');assert.equal(f.jobs[1].latestArtifactSync,undefined);
 assert.equal(f.h.activeArtifactSyncScopes.size,0);
});

test('combined transport lost response retries only remaining deltas with the same full-member identity',async()=>{
 const f=completedPair();try { f.setLost();await f.run();
 assert.ok(f.jobs.every(job=>job.latestArtifactSync.state==='partial'));const first=f.transfers[0];
 assert.deepEqual(f.transfers.map(row=>row.destination.id),['b','c']);
 for(const id of ['b','c'])for(const file of first.relativePaths)assert.equal(f.inventory[id][file].sha256,f.inventory.a[file].sha256);
 for(const job of f.jobs)job.latestArtifactSync.retryAfter='';
 await f.run();assert.ok(f.jobs.every(job=>job.latestArtifactSync.state==='partial'));assert.equal(f.transfers.length,2,'unknown writer is not retried');
 f.settleLost();for(const job of f.jobs)job.latestArtifactSync.retryAfter='';
 await f.run();assert.ok(f.jobs.every(job=>job.latestArtifactSync.state==='synced'));
 assert.equal(f.transfers.length,2,'both already copied destinations are verified, never copied again');
 assert.equal(f.transfers[1].generation,first.generation);assert.equal(f.transfers[1].retentionKey,first.retentionKey);
 assert.deepEqual(f.jobs.map(job=>job.commandId),['command0','command1']);assert.equal(f.h.activeArtifactSyncScopes.size,0);
 } catch(error) { console.error('lost-response evidence',JSON.stringify({jobs:f.jobs,transfers:f.transfers}));throw error; }
});
test('read-only verification of multiple completed jobs never prepares roots or dispatches a combined transfer',async()=>{
 const f=completedPair();f.h.prepareCodeSyncRootGuards=()=>assert.fail('read-only verification must not prepare roots');
 await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,verifyOnly:true});
 assert.equal(f.transfers.length,0);assert.ok(f.jobs.every(job=>job.latestArtifactSync.state==='partial'));
 assert.equal(f.h.activeArtifactSyncScopes.size,0);
});
test('conflicting batch ownership fails before transfer and releases every prepared scope',async()=>{
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');let released=0;
 const rows=['a','b'].map((id,index)=>({member:{retentionKey:id,planId:id,commandId:id,files:{'work_dirs/shared/model':id.repeat(64)}},
  files:{'work_dirs/shared/model':id.repeat(64)},foreignOnly:[],assertCurrent:async()=>{},release:()=>released++,
  requests:[{source:{id:'source'},destination:{id:'target'},paths:['work_dirs/shared/model'],guard:async()=>{},
   transfer:async()=>assert.fail('conflicting ownership cannot create an archive'),inventory:async()=>assert.fail('no transfer to verify')}]}));
 const results=await transferPreparedArtifacts(rows);assert.equal(released,2);
 for(const result of results){assert.equal(result.completed.length,0);assert.match(result.errors.join(' '),/ARTIFACT_BATCH_PATH_CONFLICT/);}
});
test('combined transfer binds each sent path to its frozen source content',async()=>{
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');let sent;
 const rows=['a','b'].map((id,index)=>{const file=`reports/${id}.csv`,hash=id.repeat(64);return {
  member:{retentionKey:id,planId:id,commandId:id,files:{[file]:hash}},files:{[file]:hash},foreignOnly:[],assertCurrent:async()=>{},release:()=>{},
  requests:[{source:{id:'source'},destination:{id:'target'},paths:[file],guard:async()=>{},
   transfer:async(paths,_identity,_jobs,expected)=>{sent={paths,expected};},
   inventory:async()=>({'reports/a.csv':{sha256:'a'.repeat(64)},'reports/b.csv':{sha256:'b'.repeat(64)}})}]};});
 const result=await transferPreparedArtifacts(rows);
 assert.deepEqual(sent.paths,['reports/a.csv','reports/b.csv']);
 assert.deepEqual(sent.expected,{'reports/a.csv':'a'.repeat(64),'reports/b.csv':'b'.repeat(64)});
 assert.ok(result.every(row=>row.errors.length===0&&row.completed.length===1));
});
async function runRefusedCopies(pathSets,refuse,inventoryFailure){
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');
 const attempted=[],checked=[],released=[],guards=[],current=[],sync=[],hash='d'.repeat(64);
 const rows=pathSets.map((paths,index)=>{
  const files=Object.fromEntries(paths.map(file=>[file,hash]));
  return {member:{retentionKey:'key'+index,planId:'p'+index,commandId:'c'+index,files},files,foreignOnly:[],
   release:()=>released.push(index),assertCurrent:async()=>{current.push(index);},assertCurrentSync:()=>sync.push(index),
   requests:[{source:{id:'a'},destination:{id:'b'},paths,
    guard:async selected=>guards.push([index,[...selected]]),
    transfer:async(batch,identity,jobs,expected,assertCurrentSync,beforeSend)=>{
     guards.length=current.length=sync.length=0;
     await beforeSend();assertCurrentSync();
     attempted.push({batch,identity,jobs,expected,guards:guards.slice(),current:current.slice(),sync:sync.slice()});
     const error=refuse(batch);if(error)throw error;
    },
    inventory:async batch=>{
     checked.push(batch);
     if(inventoryFailure)throw inventoryFailure;
     return Object.fromEntries(batch.map(file=>[file,{sha256:hash}]));
    }}]};
 });
 const result=await transferPreparedArtifacts(rows);
 assert.deepEqual(released.sort(),rows.map((_,index)=>index),'each prepared copy releases once');
 return {rows,attempted,checked,result};
}

test('refusal partitions transitive path owners only once and repeats all exact send guards for each component',async()=>{
 const {jobArtifactBatchIdentity}=require('../../src/features/JobArtifactSyncIdentity.ts');
 const paths=[['reports/a','reports/ab'],['reports/ab','reports/bc'],['reports/bc','reports/c'],['reports/d']];
 const refusal=refusedArtifactBatch();
 const {rows,attempted,checked,result}=await runRefusedCopies(paths,batch=>batch.includes('reports/a')?refusal:undefined);
 const shared=['reports/a','reports/ab','reports/bc','reports/c'];
 assert.deepEqual(attempted.map(call=>call.batch),[[...shared,'reports/d'],shared,['reports/d']]);
 assert.deepEqual(checked,[['reports/d']]);
 for(const call of attempted){
  const indexes=paths.flatMap((files,index)=>files.some(file=>call.batch.includes(file))?[index]:[]);
  assert.equal(call.jobs,indexes.length);
  assert.deepEqual(call.identity,jobArtifactBatchIdentity(indexes.map(index=>rows[index].member)));
  assert.deepEqual(call.expected,Object.assign({},...indexes.map(index=>rows[index].files)));
  assert.deepEqual(call.guards,indexes.map(index=>[index,paths[index]]));
  assert.deepEqual(call.current,indexes);assert.deepEqual(call.sync,indexes);
 }
 for(const failed of result.slice(0,3)){
  assert.equal(failed.failure,refusal);assert.deepEqual(failed.errors,[refusal.message]);assert.deepEqual(failed.completed,[]);
 }
 assert.deepEqual(result[3].errors,[]);assert.deepEqual(result[3].completed,['reports/d']);
 for(const connected of [paths.slice(0,3),paths.slice(3)]){
  const one=await runRefusedCopies(connected,()=>refusal);
  assert.equal(one.attempted.length,1,'an indivisible group cannot repeat the refused request');
  assert.equal(one.checked.length,0);assert.ok(one.result.every(row=>row.failure===refusal));
 }
});

test('uncertain start, missing blocker identity, cancellation and source changes never authorize smaller archives',async()=>{
 const {UiCommandCancelled}=require('../../src/core/UiCommandCancelled.ts');
 const paths=[['reports/one'],['reports/two']];
 for(const failure of [
  Error('reserved by old-id'),
  Object.assign(Error('response lost'),{sftpOperationId:'this-id',sftpOperationInstanceId:'this-instance'}),
  refusedArtifactBatch({sftpNotStarted:false}),refusedArtifactBatch({sftpNotStarted:undefined}),
  refusedArtifactBatch({sftpBlockedOperationId:undefined}),refusedArtifactBatch({sftpBlockedInstanceId:undefined}),
  Object.assign(Error('only raw RPC fields'),{apiData:{notStarted:true,blockedOperationId:'old-id',operationInstanceId:'old-instance'}}),
  Object.assign(new UiCommandCancelled('cancelled'),refusedArtifactBatch()),
  refusedArtifactBatch({artifactContextChanged:true}),refusedArtifactBatch({code:'REQUEST_REPLACED'}),
  refusedArtifactBatch({code:'ARTIFACT_SOURCE_CHANGED'}),refusedArtifactBatch({code:'ARTIFACT_SOURCE_UNVERIFIED'}),
  refusedArtifactBatch({code:'ARTIFACT_SOURCE_IDENTITY_CHANGED'}),refusedArtifactBatch({apiData:{stageBlock:{}}}),
 ]){
  const {attempted,checked,result}=await runRefusedCopies(paths,()=>failure);
  assert.equal(attempted.length,1,failure.message);assert.deepEqual(attempted[0].batch,paths.flat());
  assert.equal(checked.length,0);assert.ok(result.every(row=>row.failure===failure&&row.completed.length===0));
 }
});

test('verification RPC refusal after an accepted archive is never a refusal of the transfer',async()=>{
 const failure=refusedArtifactBatch(),paths=[['reports/one'],['reports/two']];
 const {attempted,checked,result}=await runRefusedCopies(paths,()=>undefined,failure);
 assert.equal(attempted.length,1);assert.deepEqual(checked,[paths.flat()]);
 assert.ok(result.every(row=>row.failure===failure&&row.completed.length===0));
});

test('each transfer chunk guards its owners while retaining the full transport identity',async()=>{
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');
 const first=Array.from({length:500},(_,i)=>`reports/a${String(i).padStart(3,'0')}`), last=['reports/z'];
 const calls=[], hash='a'.repeat(64);
 const rows=[first,last].map((paths,index)=>{
  const files=Object.fromEntries(paths.map(file=>[file,hash]));
  return {member:{retentionKey:`r${index}`,planId:`p${index}`,commandId:`c${index}`,files},files,foreignOnly:[],assertCurrent:async()=>{},release:()=>{},
   requests:[{source:{id:'source'},destination:{id:'target'},paths,guard:async selected=>{assert.ok(selected.length);calls.push(['guard',index,selected.length]);},
    transfer:async(_paths,_identity,jobs)=>calls.push(['transfer',jobs]),
    inventory:async selected=>Object.fromEntries(selected.map(file=>[file,{sha256:hash}]))}]};
 });
 const result=await transferPreparedArtifacts(rows);
 assert.deepEqual(calls,[['guard',0,500],['transfer',2],['guard',1,1],['transfer',2]]);
 assert.ok(result.every(row=>row.errors.length===0));
 assert.deepEqual(result.map(row=>row.completed.length),[500,1]);
});
test('combined transfer stops remaining destinations on cancellation or source identity change',async()=>{
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');
 const {UiCommandCancelled}=require('../../src/core/UiCommandCancelled.ts');
 for(const failure of [new UiCommandCancelled(),Object.assign(Error('source changed'),{code:'ARTIFACT_SOURCE_IDENTITY_CHANGED'}),Object.assign(Error('source unavailable'),{code:'ARTIFACT_SOURCE_UNVERIFIED'}),Object.assign(Error('replaced'),{code:'REQUEST_REPLACED'})]){
  const sent=[],file='reports/a.csv',hash='a'.repeat(64);
  const row={member:{retentionKey:'a',planId:'a',commandId:'a',files:{[file]:hash}},files:{[file]:hash},foreignOnly:[],assertCurrent:async()=>{},release:()=>{},
   requests:['b','c'].map(id=>({source:{id:'a'},destination:{id},paths:[file],guard:async()=>{},
    transfer:async()=>{sent.push(id);throw failure;},inventory:async()=>assert.fail('failed transfer is not verified')}))};
  const [result]=await transferPreparedArtifacts([row]);
  assert.deepEqual(sent,['b']);assert.equal(result.failure,failure);
 }
});
test('a cancellation after a destination failure remains visible and stops later destinations',async()=>{
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');
 const {UiCommandCancelled}=require('../../src/core/UiCommandCancelled.ts');
 const sent=[],file='reports/a.csv',hash='a'.repeat(64),cancelled=new UiCommandCancelled();
 const row={member:{retentionKey:'a',planId:'a',commandId:'a',files:{[file]:hash}},files:{[file]:hash},foreignOnly:[],assertCurrent:async()=>{},release:()=>{},
  requests:['b','c','d'].map(id=>({source:{id:'a'},destination:{id},paths:[file],guard:async()=>{},
   transfer:async()=>{sent.push(id);throw id==='b'?Error('destination failed'):cancelled;},inventory:async()=>assert.fail('failed transfer is not verified')}))};
 const [result]=await transferPreparedArtifacts([row]);
 assert.deepEqual(sent,['b','c']);assert.equal(result.failure,cancelled);assert.ok(result.errors.includes('destination failed'));
});
test('a source binding conflict cannot be treated as an independent destination conflict',async()=>{
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');
 const checked=[],file='reports/a.csv',hash='a'.repeat(64),error=Object.assign(Error('source binding changed'),{code:'PROJECT_REMOTE_BINDING_CONFLICT',artifactContextChanged:true});
 const row={member:{retentionKey:'a',planId:'a',commandId:'a',files:{[file]:hash}},files:{[file]:hash},foreignOnly:[],assertCurrent:async()=>{},release:()=>{},
  requests:['b','c'].map(id=>({source:{id:'a'},destination:{id},paths:[file],guard:async()=>{checked.push(id);throw error;},
   transfer:async()=>assert.fail('source conflict must not send'),inventory:async()=>assert.fail('no transfer')}))};
 const [result]=await transferPreparedArtifacts([row]);assert.deepEqual(checked,['b']);assert.equal(result.failure,error);
});
test('conflicting versions from different Worker sources stop every owner before transfer',async()=>{
 const {transferPreparedArtifacts}=require('../../src/features/ArtifactBatchTransfer.ts');let released=0;
 const rows=['a','b','a'].map((hash,index)=>({member:{retentionKey:'r'+index,planId:'p'+index,commandId:'c'+index,files:{'reports/shared':hash.repeat(64)}},
  files:{'reports/shared':hash.repeat(64)},foreignOnly:[],assertCurrent:async()=>{},release:()=>released++,
  requests:[{source:{id:'source'+index},destination:{id:'target'},paths:['reports/shared'],guard:async()=>{},
   transfer:async()=>assert.fail('conflicting versions must not be sent'),inventory:async()=>assert.fail('no transfer to verify')}]}));
 const results=await transferPreparedArtifacts(rows);assert.equal(released,3);
 for(const result of results){assert.deepEqual(result.completed,[]);assert.match(result.errors.join(' '),/ARTIFACT_BATCH_PATH_CONFLICT/);}
});
test('completed jobs on different Workers cannot overwrite a shared declared output',async()=>{
 const create=()=>{const f=fixture();
  for(const job of f.jobs) Object.assign(job,{command:'run',outputs:['reports/shared'],collectionResultCsv:undefined,status:'completed'});
  f.jobs[1].workerId='b';confirmFixture(f);
  f.inventory.a['reports/shared']={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
  f.inventory.b['reports/shared']={sha256:'b'.repeat(64),size:3,modifiedAtMs:1};return f;};
 const single=create(),proof=structuredClone(single.jobs[0].verifiedCompletion),other=structuredClone(single.jobs[1]);
 const rejected=await new CompletedJobSyncHost(single.h,single.root,()=>true).run(['reports'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]});
 assert.equal(rejected.synced,0);assert.match(rejected.errors.join(' '),/其他已完成任务/);assert.equal(single.transfers.length,0);
 assert.equal(single.jobs[0].latestArtifactSync.state,'partial');assert.notEqual(single.jobs[0].latestArtifactSync.state,'synced');
 assert.deepEqual(single.jobs[0].mirroredWorkerIds||[],[]);assert.deepEqual(single.jobs[0].verifiedCompletion,proof);
 assert.deepEqual(single.jobs[1],other);
 const f=create();
 const report=await f.run(['reports']);
 assert.equal(report.synced,0);assert.equal(report.errors.length,2);assert.equal(f.transfers.length,0);
 for(const job of f.jobs)assert.match(job.artifactError,/ARTIFACT_BATCH_PATH_CONFLICT/);
});
test('manual exact-file sync checks another completed Worker without transferring its other files',async()=>{
 const create=()=>{const f=fixture(),file='reports/shared/first.txt';
  Object.assign(f.jobs[0],{command:'run',outputs:[file],collectionResultCsv:undefined,status:'completed'});
  Object.assign(f.jobs[1],{command:'run',outputs:['reports/shared'],collectionResultCsv:undefined,status:'completed',workerId:'b'});
  confirmFixture(f);f.inventory.a[file]={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
  f.inventory.b['reports/shared/other.txt']={sha256:'b'.repeat(64),size:3,modifiedAtMs:1};return {f,file};};
 const {f,file}=create(),options={force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]};
 const result=await new CompletedJobSyncHost(f.h,f.root,()=>true).run([file],options);
 assert.equal(result.synced,1);assert.ok(f.transfers.every(row=>row.relativePaths.every(name=>name===file)));
 assert.equal(f.jobs[1].latestArtifactSync,undefined);
 const nested=create();nested.f.jobs[0].outputDir='reports/shared';nested.f.jobs[0].outputs=[];confirmFixture(nested.f);
 const nestedResult=await new CompletedJobSyncHost(nested.f.h,nested.f.root,()=>true).run([nested.file],options);
 assert.equal(nestedResult.synced,1);assert.ok(nested.f.transfers.every(row=>row.relativePaths.every(name=>name===nested.file)));
 const conflict=create();conflict.f.inventory.b[conflict.file]={sha256:'b'.repeat(64),size:3,modifiedAtMs:1};
 const blocked=await new CompletedJobSyncHost(conflict.f.h,conflict.f.root,()=>true).run([conflict.file],options);
 assert.equal(blocked.synced,0);assert.match(blocked.errors.join(' '),/来源版本不同/);assert.equal(conflict.f.transfers.length,0);
 const disconnected=create();disconnected.f.jobs[1].workerId='offline';confirmFixture(disconnected.f);
 const unknown=await new CompletedJobSyncHost(disconnected.f.h,disconnected.f.root,()=>true).run([disconnected.file],options);
 assert.equal(unknown.synced,0);assert.match(unknown.errors.join(' '),/Worker 未连接/);assert.equal(disconnected.f.transfers.length,0);
 const changed=create(),send=changed.f.h.simpleSftpApiCall;
 changed.f.h.simpleSftpApiCall=async(...args)=>{await send(...args);changed.f.jobs[1].artifacts={[changed.file]:'c'.repeat(64)};};
 const interrupted=await new CompletedJobSyncHost(changed.f.h,changed.f.root,()=>true).run([changed.file],options);
 assert.equal(interrupted.synced,0);assert.equal(changed.f.transfers.length,1);assert.match(interrupted.errors.join(' '),/完成任务发生变化/);
 const directory=create();directory.f.jobs[0].outputs=['reports/shared'];confirmFixture(directory.f);
 const rejected=await new CompletedJobSyncHost(directory.f.h,directory.f.root,()=>true).run(['reports/shared'],options);
 assert.equal(rejected.synced,0);assert.match(rejected.errors.join(' '),/精确文件|相同产物范围/);
 assert.equal(directory.f.transfers.length,0);
});
test('a newly completed overlapping job rechecks the older synchronized source',async()=>{
 const f=fixture();
 for(const job of f.jobs) Object.assign(job,{command:'run',outputs:['reports/shared'],collectionResultCsv:undefined});
 f.jobs[1].workerId='b';f.jobs[1].status='failed';confirmFixture(f);
 f.inventory.a['reports/shared']={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
 assert.equal((await f.run(['reports'])).synced,1);
 f.transfers.length=0;
 f.jobs[1].status='completed';f.inventory.b['reports/shared']={sha256:'b'.repeat(64),size:3,modifiedAtMs:1};
 const report=await f.run(['reports']);
 assert.equal(report.synced,0);assert.equal(report.errors.length,2);assert.equal(f.transfers.length,0);
});
test('an unverified overlapping source prevents the other source from being copied',async()=>{
 const f=fixture();
 for(const job of f.jobs) Object.assign(job,{command:'run',outputs:['reports/shared'],collectionResultCsv:undefined,status:'completed'});
 f.jobs[1].workerId='b';confirmFixture(f);
 f.inventory.a['reports/shared']={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
 f.inventory.b['reports/shared']={sha256:'b'.repeat(64),size:3,modifiedAtMs:1};
 const merge=f.h.mergeLatestWorkerVersions;
 f.h.mergeLatestWorkerVersions=async(...args)=>{
  if(args[5].completedJob.sourceId==='b') throw Error('source unavailable');
  return merge.apply(f.h,args);
 };
 const report=await f.run(['reports']);
 assert.equal(report.synced,0);assert.equal(report.errors.length,2);assert.equal(f.transfers.length,0);
 assert.match(f.jobs[0].artifactError,/其他来源未核实/);
 assert.match(f.jobs[1].artifactError,/source unavailable/);
});
test('completed-job result verification does not inspect unrelated panes while broad discovery stays complete',()=>{
 const {spawnSync}=require('node:child_process');
 const result=spawnSync('python',['-X','utf8',path.join(__dirname,'selectedTaskQuery.fixture.py'),path.join(__dirname,'../../src/runtime/TmuxTaskLifecycle.ts')],{encoding:'utf8',timeout:10000,windowsHide:true});
 assert.equal(result.status,0,result.stderr||result.stdout);
 assert.deepEqual(JSON.parse(result.stdout),{ok:true,selected:1,discovered:180});
});
const source=fs.readFileSync(path.resolve(__dirname,'../../src/extension/legacy.ts'),'utf8'),ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);let member;function visit(n){if(ts.isMethodDeclaration(n)&&n.name.getText(ast)==='mergeLatestWorkerVersions')member=n;ts.forEachChild(n,visit);}visit(ast);
test('declared inventory checks companion capability and forwards scoped purpose',async()=>{
 let node;function find(n){if(ts.isMethodDeclaration(n)&&n.name.getText(ast)==='refreshSyncScopeStatus')node=n;ts.forEachChild(n,find);}find(ast);
 const refresh=vm.runInNewContext(ts.transpileModule('class Host{'+node.getText(ast)+'};Host.prototype.refreshSyncScopeStatus',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {buildScopeStatuses,syncScopeIssueSignature:()=>'',loadSyncHolds:async()=>({}),UiCommandCancelled:Error});
 const calls=[],h={context:{globalStorageUri:{fsPath:'unused'}},enabledWorkerConfigs:()=>[{id:'w'}],sftpServerOptions:x=>x,
  simpleSftpCapability:async()=>({methodOptions:{'sync.projectInventory':{declaredEnvAndTbLock:1,declaredExcludedScope:1}}}),
  simpleSftpApiCall:async(_method,args)=>{calls.push(args);return {ok:true,files:{}};},loadPlanSyncLedger:async()=>({entries:{}}),loadDistributedQueue:async()=>({})};
 await refresh.call(h,'root',[{id:'w'}],'server-server',['work_dirs/run'],'.',undefined,undefined,true,['work_dirs/run/paused']);
 assert.equal(calls[0].inventoryPurpose,'declared-artifacts');assert.deepEqual([...calls[0].scopePaths],['work_dirs/run']);
 assert.deepEqual([...calls[0].excludedPaths],['work_dirs/run/paused']);
 h.simpleSftpCapability=async()=>({methodOptions:{'sync.projectInventory':{declaredEnvAndTbLock:1}}});
 await assert.rejects(refresh.call(h,'root',[{id:'w'}],'server-server',['work_dirs/run'],'.',undefined,undefined,true,['work_dirs/run/paused']),/排除范围/);
 h.simpleSftpCapability=async()=>({methodOptions:{}});await assert.rejects(refresh.call(h,'root',[{id:'w'}],'server-server',['work_dirs/run'],'.',undefined,undefined,true),/缺少声明产物中的/);
 assert.equal(calls.length,1,'older companion does not return a misleading empty inventory');
 h.simpleSftpCapability=async()=>({methodOptions:{'sync.projectInventory':{workerWorkDirsInventory:1}}});
 await refresh.call(h,'root',[{id:'w'}],'server-server',['.'],'.');
 assert.equal(calls[1].inventoryPurpose,'worker-sync');
 h.simpleSftpCapability=async()=>({methodOptions:{}});
 await assert.rejects(refresh.call(h,'root',[{id:'w'}],'server-server',['.'],'.'),/缺少 Worker 输出目录完整清单能力/);
 await assert.rejects(refresh.call(h,'root',[{id:'w'}],'server-server',[],'.'),/缺少 Worker 输出目录完整清单能力/);
 h.simpleSftpCapability=async()=>assert.fail('code-only inventory does not require the new output capability');
 await refresh.call(h,'root',[{id:'w'}],'server-server',['configs'],'.');
 assert.equal(calls[2].inventoryPurpose,undefined);
 h.enabledWorkerConfigs=()=>[{id:'a'},{id:'b'},{id:'c'}];
 h.simpleSftpCapability=async()=>({methodOptions:{'sync.projectInventory':{declaredEnvAndTbLock:1}}});
 h.simpleSftpApiCall=async(_method,args)=>{if(args.source.id==='b')throw Error('old writer exit unknown');
  return {ok:true,files:{'reports/a':{sha256:(args.source.id==='a'?'a':'c').repeat(64),modifiedAtMs:1}}};};
 const failures=new Map();
 const partial=await refresh.call(h,'root',[{id:'a'},{id:'b'},{id:'c'}],'server-server',['reports'],'.',undefined,undefined,true,[],undefined,undefined,failures);
 assert.match(failures.get('b'),/old writer exit unknown/);assert.equal(partial['reports/a'].versions.b,undefined);
 assert.equal(partial['reports/a'].versions.a.sha256,'a'.repeat(64));assert.equal(partial['reports/a'].versions.c.sha256,'c'.repeat(64));
});
test('worker merge retains ordinary output names while preserving machine state boundaries',async()=>{
 const f=fixture(),calls=[];
 f.h.assertArtifactSyncPathsIdle=async()=>{};
 for(const id of ['a','b','c'])for(const file of Object.keys(f.inventory[id]))delete f.inventory[id][file];
 for(const file of ['work_dirs/job/.env','work_dirs/job/.cache/result','work_dirs/job/run.pid','work_dirs/job/state/private','work_dir/job/.tb_mean.lock','work_dirs/job/plan_sync_ledger.json'])
  f.inventory.a[file]={sha256:'a'.repeat(64),size:1,modifiedAtMs:1};
 f.h.machineStatePrefixesById=()=>['work_dirs/job/state'];
 f.h.retainSyncScopeVersion=async(_root,_targets,file)=>{calls.push(file);};
 await f.h.mergeLatestWorkerVersions(f.root,f.h.workerCodeSyncTargets(),['work_dirs','work_dir'],'.');
 assert.deepEqual(calls.sort(),['work_dir/job/.tb_mean.lock','work_dirs/job/.cache/result','work_dirs/job/.env','work_dirs/job/plan_sync_ledger.json','work_dirs/job/run.pid']);
});
test('worker output retain uses scoped inventory and rejects a protected source',async()=>{
 let method;function find(n){if(ts.isMethodDeclaration(n)&&n.name.getText(ast)==='retainSyncScopeVersion')method=n;ts.forEachChild(n,find);}find(ast);
 const retain=vm.runInNewContext(ts.transpileModule('class Host{'+method.getText(ast)+'};Host.prototype.retainSyncScopeVersion',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {workspaceRoot:()=>'root',scopeInventoryPathAllowed,safeSyncPath:require('../../src/features/SyncResolution.ts').safeSyncPath,
   isUnderMachineStatePrefixes:require('../../src/features/ProjectRootMap.ts').isUnderMachineStatePrefixes,
   loadSyncHolds:async()=>({}),vscode:{workspace:{getConfiguration:()=>({get:(_k,f)=>f,inspect:()=>({})})},Uri:{file:x=>x}},
   ConfigurationSettings_1:require('../../src/tunnel/ConfigurationSettings.ts'),isLocalCodeOwnedPath:()=>false,
   path,syncScopeStagingIdentity:()=>({}),workerFpsyncTaskLabel:()=>''});
 const targets=[{id:'a',remotePath:'/project'},{id:'b',remotePath:'/project'}],inventories=[],transfers=[],file='work_dirs/job/.env';
 let protectedSource=false;
 const h={revokeScopeReviewOnError:async(_identity,error)=>{throw error;},captureProjectContext:()=>({root:'root'}),projectContextIsCurrent:()=>true,assertArtifactSyncPathsIdle:async()=>{},context:{globalStorageUri:{fsPath:'unused'}},sftpServerOptions:x=>x,targetRootGuard:x=>({prefixes:protectedSource&&x.id==='a'?['work_dirs/job']:[]}),
  verifiedSftpProjectInventory:async args=>{inventories.push(args);return {files:{[file]:{sha256:'a'.repeat(64)}}};},
  assertSshTransportIdentities:async()=>{},simpleSftpApiCall:async(method,args)=>{transfers.push({method,args});},updateSyncScopeHolds:async()=>{}};
 await retain.call(h,'root',targets,file,'a',false,()=>{},true,['b']);
 assert.equal(transfers.length,1);assert.ok(inventories.every(row=>row.inventoryPurpose==='worker-sync'&&row.scopePaths[0]===file));
 protectedSource=true;await assert.rejects(retain.call(h,'root',targets,file,'a',false,()=>{},true,['b']),/机器状态/);
 assert.equal(transfers.length,1);
});
function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'se-job-latest-')),targets=['a','b','c'].map(id=>({id,host:id+'.invalid',port:2222,user:'u',remotePath:'/safe/project'}));
 const jobs=[0,1].map(index=>({index,case:'case'+index,seed:42,attempt:0,status:index?'running':'completed',completionState:'verified',lifecycleProtocol:2,command:'run',workerId:'a',commandId:'command'+index,outputDir:'work_dirs/p/job'+index,collectionResultCsv:'tmp/result/job'+index+'.csv',actualExecutionMode:'train_test'}));
 const plan={id:'plan',projectId:canonicalProjectId(root),planFile:'plans/p.yaml',enqueuedAt:'2026-10-14T00:00:00Z',executionMode:'train_test',jobs},queue={plans:[plan]},inventory={a:{},b:{},c:{}},transfers=[],reads={sync:0,inventory:0},errors=[];
 for(const job of jobs)job.verifiedCompletion={schemaVersion:1,identity:require('../../src/features/VerifiedCompletion.ts').completionIdentity(plan,job),verifiedAt:'2026-10-14T01:00:00Z',exitCode:0};
 for(const file of ['work_dirs/p/job0/model.pth','work_dirs/p/job0/artifact_manifest.json','tmp/result/job0.csv'])inventory.a[file]={sha256:'a'.repeat(64),size:3,modifiedAtMs:1};
 inventory.b['work_dirs/p/job0/model.pth']={sha256:'b'.repeat(64),size:3,modifiedAtMs:999};
 const config={get:(_k,fallback)=>fallback,inspect:()=>({})};let lost=false,pendingWriter='',unavailableBinding='',current=true,prepareSend=async()=>{},afterSend=async()=>{};const nativeNotes=[];
 const h={context:{globalStorageUri:{fsPath:root}},workerCodeSyncTargets:()=>targets,enabledWorkerConfigs:()=>targets,loadDistributedQueue:async()=>structuredClone(queue),
  artifactAdmissionResources:(worker,scopes,excluded)=>scopes.map(scope=>({worker,scope,excluded})),
  hostOperationLease:{acquire:async({resources})=>{assert.ok(resources.length);let held=true;return {assertHeld:async()=>assert.equal(held,true),release:async()=>{held=false;}};}},
  readWorkerTaskSnapshot:async(worker,options)=>{
   assert.equal(options.fresh,true);assert.equal(options.executionOnly,true);assert.equal(options.afterArtifactFence,true);
   return {queryComplete:true,executionOnly:true,socketPath:'/tmp/tmux-fixture/socket',capabilities:{taskLifecycle:2},inventoryRoot:'/safe/project',legacyUnscoped:[],
    foreignActivePaths:queue.plans.filter(plan=>plan.projectId!==canonicalProjectId(root)).flatMap(plan=>plan.jobs.filter(job=>job.workerId===worker&&job.status==='running').map(job=>'/other-project/'+job.outputDir)),
    tasks:queue.plans.filter(plan=>plan.projectId===canonicalProjectId(root)).flatMap(plan=>plan.jobs.filter(job=>job.workerId===worker).map(job=>({...job,projectId:plan.projectId,
     observation:{tmux:{windowId:'@'+job.index,paneId:'%'+job.index,dead:['completed','failed','cancelled'].includes(job.status),
      ...(job.status==='completed'?{exitCode:0}:job.status==='failed'?{exitCode:1}:{})}}})))};
  },
  showNativePanelMessage:m=>nativeNotes.push(structuredClone(m)),
  // Endpoint machine-state guards: fixture endpoints carry no state mapping.
  localMachineStateGuard:()=>({prefixes:[],unknown:false}),targetRootGuard:()=>null,machineStatePrefixesById:()=>[],machineStatePrefixesForTarget:()=>[],
  // r8 最小依赖补全：本夹具端点无状态映射，prepare 呈现"已可绑定、零 GET"冻结形态。
  prepareCodeSyncRootGuards:async(rows)=>({guards:new Map(rows.map(t=>[t,{prefixes:[],unknown:false}])),assertBindingsCurrent:()=>{}}),
 client:{getWorkerTasks:async()=>{reads.sync++;throw Error('产物同步不得查询 job 状态');}},
 sftpServerOptions:row=>row,recordActionError:r=>errors.push(r),assertSshTransportIdentities:async()=>{},assertKnownProjectBindingConflicts:()=>{},
 simpleSftpCapability:async()=>({methodOptions:{'sync.serverToServerFpsync':{projectBoundTarget:1,resolvedSshBinding:1,expectedSourceHashes:1},
  'sync.projectInventory':{projectBoundTarget:1,resolvedSshBinding:1,contentIdentity:1}}}),
 refreshSyncScopeStatus:async(_root,_targets,_mode,scopes,_relative,_signal,_report,_declared,_excluded,_branch,_bound,failures)=>{reads.inventory++;if(pendingWriter)failures.set(pendingWriter,'old writer exit unknown: '+pendingWriter);return buildScopeStatuses({local:{},workers:Object.fromEntries(Object.entries(inventory).filter(([id])=>id!==pendingWriter&&_targets.some(target=>target.id===id)).map(([id,files])=>[id,Object.fromEntries(Object.entries(files).filter(([file])=>scopes.some(scope=>file===scope||file.startsWith(scope+'/'))))]))},'server-server',scopes,new Set(),{entries:{}});},
 verifiedSftpProjectInventory:async({source,scopePaths})=>({files:Object.fromEntries(Object.entries(inventory[source.id]).filter(([file])=>scopePaths.some(scope=>file===scope||file.startsWith(scope+'/'))))}),
 simpleSftpApiCall:async(method,p,_timeout,_progress,_cleanup,assertCurrent,_branch,beforeSend)=>{assert.equal(method,'sync.serverToServerFpsync');assert.equal(p.directory,undefined);assert.equal(p.manualRetain,undefined);assert.equal(p.destination.id==='local',false);
  await prepareSend();assertCurrent();await beforeSend();assertCurrent();transfers.push(p);
  if(p.expectedSourceHashes&&p.relativePaths.some(file=>inventory[p.source.id][file]?.sha256!==p.expectedSourceHashes[file]))throw Object.assign(Error('来源产物在传输前已变化'),{code:'ARTIFACT_SOURCE_CHANGED'});
  for(const file of p.relativePaths)inventory[p.destination.id][file]=structuredClone(inventory[p.source.id][file]);await afterSend();if(lost){lost=false;pendingWriter=p.destination.id;throw Error('transport response lost');}},
 patchDistributedJob:async(_root,id,index,_attempt,patch)=>{const owner=queue.plans.find(row=>row.id===id),j=owner?.jobs.find(row=>row.index===index),proof=require('../../src/features/VerifiedCompletion.ts');if(!j||j.commandId!==patch.expectedCommandId||patch.expectedCompletionIdentity!==proof.completionIdentity(owner,j)||patch.expectedArtifactDigest!==require('../../src/features/PlanArtifactSyncStatus.ts').jobArtifactSyncDigest(j)||patch.requireVerifiedCompletion&&!proof.hasVerifiedCompletion(owner,j))return false;const {expectedCommandId,expectedCompletionIdentity,expectedArtifactDigest,expectedArtifactStageBlock,requireVerifiedCompletion,replaceMirroredWorkerIds,...fields}=patch;Object.assign(j,fields);return true;}};
 h.mergeLatestWorkerVersions=vm.runInNewContext(ts.transpileModule('class Host{'+member.getText(ast)+'};Host.prototype.mergeLatestWorkerVersions',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
 {ConfigurationSettings_1:require("../../src/tunnel/ConfigurationSettings.ts"),vscode:{workspace:{getConfiguration:()=>config},Uri:{file:x=>x}},scopeInventoryPathAllowed,planLatestWorkerMerge,runSyncScopeBatch,confirmSyncScopePaths:async()=>true,loadSyncHolds:async()=>({}),isSyncHeld:require('../../src/features/SyncResolution.ts').isSyncHeld,isLocalCodeOwnedPath:()=>false,safeSyncPath:require('../../src/features/SyncResolution.ts').safeSyncPath,path,workerFpsyncTaskLabel:()=>'',UiCommandCancelled:require('../../src/core/UiCommandCancelled.ts').UiCommandCancelled,jobArtifactRunGeneration:require('../../src/features/JobArtifactSyncIdentity.ts').jobArtifactRunGeneration,isUnderMachineStatePrefixes:require('../../src/features/ProjectRootMap.ts').isUnderMachineStatePrefixes,
  SshTransportIdentity_1:{resolveOpenSshBinding:async({host,user,port})=>{if(host===unavailableBinding)throw Error('binding unavailable');return {alias:host,requestedUser:user,requestedPort:Number(port||22),hostname:host,user,port:Number(port||22)===22?2222:Number(port),authentication:[]};}}});
 // r46 A：最小队列提交成功尾复刻——真实 save 只在提交成功时发布最新 cache 并在锁外同步通知订阅者；
 // 失败/围栏路径不发布不通知（观察者绝不在提交内 await 载入，避免重入写锁）。
 const observers=new Set();
 h.distributedQueueCommitObservers=observers;
 const commit=()=>{h.distributedQueueCache=structuredClone(queue);for(const o of [...observers]){try{o(root);}catch{/* 观察者失败不影响提交 */}}};
 return {h,root,queue,jobs,inventory,transfers,reads,errors,nativeNotes,config,setLost:()=>lost=true,setPendingWriter:id=>{pendingWriter=id;},setUnavailableBinding:host=>{unavailableBinding=host;},settleLost:()=>{pendingWriter='';},setCurrent:value=>{current=value;},setPrepareSend:fn=>{prepareSend=fn;},setAfterSend:fn=>{afterSend=fn;},commit,run:(scope=['.'])=>new CompletedJobSyncHost(h,root,()=>current).run(scope)};
}
test('artifact synchronization rejects a conflicting observed working directory',async()=>{
 for(const [observed,shouldSync] of [['training',true],[undefined,true],['other',false],[null,false]]){
  const f=fixture();f.jobs[0].workingDirectory='training';const read=f.h.readWorkerTaskSnapshot;
  f.h.readWorkerTaskSnapshot=async(...args)=>{const snapshot=await read(...args);for(const task of snapshot.tasks)if(task.commandId==='command0'){
   if(observed===undefined)delete task.workingDirectory;else task.workingDirectory=observed;
  }return snapshot;};
  await f.run();
  if(shouldSync){assert.equal(f.transfers.length,2);assert.equal(f.jobs[0].latestArtifactSync.state,'synced');}
  else{assert.equal(f.transfers.length,0);assert.equal(f.jobs[0].latestArtifactSync.state,'partial');assert.match(f.jobs[0].latestArtifactSync.error,/身份或声明已变化/);}
 }
});
test('destination binding failure remains partial while an independent destination continues',async()=>{
 const f=fixture();f.setUnavailableBinding('b.invalid');await f.run();
 assert.deepEqual(f.transfers.map(row=>row.destination.id),['c']);assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 assert.match(f.jobs[0].latestArtifactSync.error,/b: binding unavailable/);
 const g=fixture();g.setUnavailableBinding('a.invalid');await g.run();assert.equal(g.transfers.length,0);
 assert.equal(g.jobs[0].latestArtifactSync.state,'partial');
});
test('an unverified source inventory blocks every destination',async()=>{
 const f=fixture();f.setPendingWriter('a');await f.run();
 assert.equal(f.transfers.length,0);assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 assert.match(f.jobs[0].latestArtifactSync.error,/来源产物清单未核实/);
});
test('first completed job merges latest files to every Worker while its sibling is running; old timestamps never win',async()=>{
 const f=fixture();await f.run();assert.equal(f.transfers.length,2);assert.ok(f.transfers.every(p=>p.relativePaths.every(file=>file.includes('job0'))));
 assert.ok(f.transfers.every(p=>p.source.projectBoundTarget&&p.destination.projectBoundTarget
  &&p.source.sshBinding.alias===p.source.host&&p.destination.sshBinding.alias===p.destination.host
  &&p.relativePaths.every(file=>p.expectedSourceHashes[file]===f.inventory.a[file].sha256)));
 assert.equal(f.inventory.b['work_dirs/p/job0/model.pth'].sha256,'a'.repeat(64));assert.equal(f.jobs[0].latestArtifactSync.state,'synced');assert.equal(f.jobs[1].latestArtifactSync,undefined);
 const proofAt=f.jobs[0].latestArtifactSync.checkedAt,inventoryReads=f.reads.inventory;await f.run();assert.equal(f.transfers.length,2);assert.equal(f.reads.inventory,inventoryReads,'已确认轮不再读取来源清单');assert.equal(f.jobs[0].latestArtifactSync.checkedAt,proofAt,'完成证明时间不被刷新');assert.equal(f.reads.sync,0,'同步全程不查询 job 状态');assert.deepEqual(f.errors,[]);
});
test('completed sync uses the actual destination route and preserves requested and effective ports',async()=>{
 const f=fixture(),target=f.h.workerCodeSyncTargets().find(row=>row.id==='b');
 target.networkHost='actual-route.invalid';target.port=22;
 await f.run();const request=f.transfers.find(row=>row.destination.id==='b');
 assert.ok(request);assert.equal(request.destination.host,'actual-route.invalid');
 assert.equal(request.destination.sshBinding.alias,'actual-route.invalid');
 assert.equal(request.destination.sshBinding.requestedPort,22);assert.equal(request.destination.port,2222);
 assert.equal(request.destination.taskObservationRoot,'/safe/project');
});
test('a legacy sync receipt without an artifact digest is rechecked without changing completion proof',async()=>{
 const f=fixture();await f.run();const proof=structuredClone(f.jobs[0].verifiedCompletion),reads=f.reads.inventory;
 const plan=f.queue.plans[0],job=f.jobs[0],status=require('../../src/features/PlanArtifactSyncStatus.ts');job.globalJobId=plan.id+':'+job.index;
 assert.equal(status.projectJobArtifactSync(plan,job,f.h.workerCodeSyncTargets(),['.']).state,'synced');
 delete f.jobs[0].latestArtifactSync.artifactDigest;
 assert.equal(status.projectJobArtifactSync(plan,job,f.h.workerCodeSyncTargets(),['.']).state,'partial');
 f.jobs[0].latestArtifactSync.retryAfter=new Date(Date.now()+60000).toISOString();
 await f.run();assert.ok(f.reads.inventory>reads);assert.ok(f.jobs[0].latestArtifactSync.artifactDigest);
 assert.deepEqual(f.jobs[0].verifiedCompletion,proof);assert.equal(f.jobs[0].completionState,'verified');
});
test('completed-job destination binding conflict rejects that target while an independent target proceeds',async()=>{
 const f=fixture();let checked=false;
 f.h.assertKnownProjectBindingConflicts=(root,targets)=>{assert.equal(root,f.root);assert.equal(targets.length,1);checked=true;if(targets[0].id==='b')throw Object.assign(Error('项目目录重叠'),{code:'PROJECT_REMOTE_BINDING_CONFLICT'});};
 await f.run();assert.equal(checked,true);assert.deepEqual(f.transfers.map(row=>row.destination.id),['c']);assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 assert.match(f.jobs[0].latestArtifactSync.error,/项目目录重叠/);
});
test('batched jobs retain failure for a conflicting destination while an independent destination proceeds',async()=>{
 const f=completedPair();f.h.assertKnownProjectBindingConflicts=(_root,targets)=>{
  if(targets[0].id==='b')throw Object.assign(Error('项目目录重叠'),{code:'PROJECT_REMOTE_BINDING_CONFLICT'});
 };
 await f.run();assert.deepEqual(f.transfers.map(row=>row.destination.id),['c']);
 for(const job of f.jobs){assert.equal(job.latestArtifactSync.state,'partial');assert.match(job.latestArtifactSync.error,/项目目录重叠/);}
});
test('newly observed artifact hashes invalidate the old content confirmation without rerunning the task',async()=>{
 const f=fixture();await f.run();const receipt=structuredClone(f.jobs[0].latestArtifactSync),file='work_dirs/p/job0/model.pth';
 assert.equal(typeof receipt.artifactDigest,'string');f.inventory.a[file].sha256='c'.repeat(64);f.jobs[0].artifacts[file]='c'.repeat(64);
 await f.run();assert.equal(f.jobs[0].status,'completed');assert.equal(f.jobs[0].commandId,'command0');
 assert.equal(f.inventory.b[file].sha256,'c'.repeat(64));assert.equal(f.inventory.c[file].sha256,'c'.repeat(64));
 assert.notEqual(f.jobs[0].latestArtifactSync.artifactDigest,receipt.artifactDigest);
 assert.equal(f.jobs[0].latestArtifactSync.state,'synced');
});
test('sync permission reuses the confirmed queue fact with zero job-state queries; a row replaced mid-copy fails honestly and the same error is not logged twice',async()=>{
 const f=fixture();await f.run();assert.equal(f.reads.sync,0,'开始许可与复制全程不查询 job 状态');assert.equal(f.jobs[0].latestArtifactSync.state,'synced');
 const g=fixture();const transfer=g.h.simpleSftpApiCall;let flipped=false;
 g.h.simpleSftpApiCall=async(...args)=>{await transfer(...args);if(!flipped){flipped=true;g.queue.plans[0].jobs[0].outputRetiredAt=new Date().toISOString();}};
 await g.run();
 assert.equal(g.transfers.length,1,'退役行不进入下一个传输分组');
 assert.equal(g.jobs[0].latestArtifactSync.state,'partial');assert.match(g.jobs[0].latestArtifactSync.error,/替代/);assert.equal(g.reads.sync,0);
 g.jobs[0].latestArtifactSync.retryAfter='';await g.run();assert.equal(g.errors.length,1,'同一同步身份的相同错误不逐轮追加');
 assert.equal(g.nativeNotes.length,0,'r49：已证在途替换（outputRetiredAt 清退）经复核确认静默，不弹失败通知');
});
test('a local stop during the copy halts remaining transfers without writing a completion proof',async()=>{
 const f=fixture();let allow=true;const transfer=f.h.simpleSftpApiCall;let flipped=false;
 f.h.simpleSftpApiCall=async(...args)=>{await transfer(...args);if(!flipped){flipped=true;allow=false;}};
 await assert.rejects(new CompletedJobSyncHost(f.h,f.root,()=>allow).run(['.']),/同步已停止/);
 assert.equal(f.transfers.length,1,'停止在下一分组发送前生效');
 assert.equal(f.jobs[0].latestArtifactSync,undefined,'被停止的轮次不写完成证明');assert.equal(f.reads.sync,0);
});
test('source bytes changed after the frozen manifest are rejected before target copy',async()=>{
 const f=fixture();const refresh=f.h.refreshSyncScopeStatus;let mutated=false;
 f.h.refreshSyncScopeStatus=async(...args)=>{const s=await refresh(...args);if(!mutated){mutated=true;f.inventory.a['work_dirs/p/job0/model.pth']={sha256:'e'.repeat(64),size:3,modifiedAtMs:2};}return s;};
 const before=structuredClone({b:f.inventory.b,c:f.inventory.c});
 await f.run();
 assert.equal(f.transfers.length,1,'来源漂移后停止该批');assert.deepEqual({b:f.inventory.b,c:f.inventory.c},before);
 assert.equal(f.jobs[0].latestArtifactSync.state,'partial');assert.match(f.jobs[0].latestArtifactSync.error,/来源产物在传输前已变化/);
 assert.equal(f.jobs[0].artifacts,undefined,'未通过核对的字节不记为已确认产物');assert.equal(f.reads.sync,0);
});
test('synthetic real bytes are verified end to end and pre-transfer source drift is rejected',async()=>{
 const crypto=require('node:crypto'),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
 const f=fixture();
 const dirs=Object.fromEntries(['a','b','c'].map(id=>[id,path.join(f.root,'remote',id)]));
 for(const id of Object.keys(dirs))fs.mkdirSync(dirs[id],{recursive:true});
 const files={'work_dirs/p/job0/model.pth':'weights-v1','work_dirs/p/job0/artifact_manifest.json':'{"ok":true}','tmp/result/job0.csv':'seed,acc\n42,0.9\n'};
 for(const [rel,bytes] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(dirs.a,rel)),{recursive:true});fs.writeFileSync(path.join(dirs.a,rel),bytes);}
 f.h.refreshSyncScopeStatus=async(_r,_t,_m,scopes)=>{f.reads.inventory++;const workers={};for(const id of Object.keys(dirs)){workers[id]={};for(const rel of Object.keys(files)){const p=path.join(dirs[id],rel);if(fs.existsSync(p))workers[id][rel]={sha256:sha(p),size:fs.statSync(p).size,modifiedAtMs:1};}}return buildScopeStatuses({local:{},workers},'server-server',scopes,new Set(),{entries:{}});};
 f.h.verifiedSftpProjectInventory=async({source,scopePaths})=>{const out={};for(const rel of scopePaths){const p=path.join(dirs[source.id],rel);if(fs.existsSync(p))out[rel]={sha256:sha(p)};}return {files:out};};
 f.h.simpleSftpApiCall=async(method,p)=>{f.transfers.push(p);
  if(p.relativePaths.some(rel=>sha(path.join(dirs[p.source.id],rel))!==p.expectedSourceHashes?.[rel]))throw Object.assign(Error('来源产物在传输前已变化'),{code:'ARTIFACT_SOURCE_CHANGED'});
  for(const rel of p.relativePaths){const to=path.join(dirs[p.destination.id],rel);fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(path.join(dirs[p.source.id],rel),to);}};
 const report=await f.run();assert.equal(report.synced,1);assert.equal(f.reads.sync,0);
 for(const id of ['b','c'])for(const [rel,bytes] of Object.entries(files))assert.equal(fs.readFileSync(path.join(dirs[id],rel),'utf8'),bytes,'目标 '+id+' 实际字节与来源一致');
 fs.writeFileSync(path.join(dirs.b,'work_dirs/p/job0/model.pth'),'stale');
 const before=Object.fromEntries(['b','c'].map(id=>[id,Object.fromEntries(Object.keys(files).map(rel=>[rel,fs.readFileSync(path.join(dirs[id],rel),'utf8')]))]));
 const refresh=f.h.refreshSyncScopeStatus;let tampered=false;
 f.h.refreshSyncScopeStatus=async(...args)=>{const s=await refresh(...args);if(!tampered){tampered=true;fs.writeFileSync(path.join(dirs.a,'work_dirs/p/job0/model.pth'),'weights-v2-TAMPERED');}return s;};
 await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]});
 assert.equal(f.jobs[0].latestArtifactSync.state,'partial');assert.match(f.jobs[0].latestArtifactSync.error,/来源产物在传输前已变化/);
 for(const id of ['b','c'])for(const rel of Object.keys(files))assert.equal(fs.readFileSync(path.join(dirs[id],rel),'utf8'),before[id][rel]);
 assert.equal(fs.readFileSync(path.join(dirs.b,'work_dirs/p/job0/model.pth'),'utf8'),'stale');
});
test('an excluded selection syncs nothing, and a new run identity is never covered by the old proof',async()=>{
 const f=fixture();await f.run(['models']);assert.equal(f.reads.inventory,0,'无同步工作不发生清单读取');assert.equal(f.jobs[0].latestArtifactSync.state,'excluded');
 await f.run(['.']);const oldKey=f.jobs[0].latestArtifactSync.key,readsBefore=f.reads.inventory;
 f.jobs[0].commandId='command0-new';confirmFixture(f);await f.run(['.']);
 assert.ok(f.reads.inventory>readsBefore,'新运行身份不被旧完成证明冒充跳过，仍实际核对');
 assert.notEqual(f.jobs[0].latestArtifactSync.key,oldKey,'新身份得到自己的证明而不是旧凭据');
 assert.equal(f.jobs[0].latestArtifactSync.state,'synced');assert.equal(f.reads.sync,0);
});
test('checkbox scope limits transfers; excluded jobs do not expand scope, a changed selection permits their results',async()=>{
 const f=fixture();await f.run(['work_dirs']);assert.ok(f.transfers.every(p=>p.relativePaths.every(file=>file.startsWith('work_dirs/'))));assert.equal(f.inventory.b['tmp/result/job0.csv'],undefined);
 const excluded=fixture();await excluded.run(['models']);assert.equal(excluded.transfers.length,0);assert.equal(excluded.jobs[0].latestArtifactSync.state,'excluded');
 await excluded.run(['.']);assert.equal(excluded.transfers.length,2);
});
test('lost transfer response keeps training completed and retries only remaining content after an active query',async()=>{
 const f=fixture();f.setLost();await f.run();assert.equal(f.jobs[0].status,'completed');assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 assert.deepEqual(f.transfers.map(row=>row.destination.id),['b','c']);
 for(const id of ['b','c'])for(const file of f.transfers[0].relativePaths)assert.equal(f.inventory[id][file].sha256,f.inventory.a[file].sha256);
 f.inventory.c['work_dirs/p/job0/model.pth']={sha256:'c'.repeat(64),size:3,modifiedAtMs:1};
 f.jobs[0].latestArtifactSync.retryAfter='';await f.run();assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 assert.equal(f.transfers.length,3);assert.equal(f.transfers[2].destination.id,'c','independent target continues while b writer is unknown');
 f.settleLost();f.jobs[0].latestArtifactSync.retryAfter='';await f.run();assert.equal(f.jobs[0].latestArtifactSync.state,'synced');assert.equal(f.transfers.length,3,'already copied destinations need no repeated transfer');
});

// r47 B：自动轮真实同步失败按既有同签名去重经原生通知恰一次；后台重试同故障、手动轮与正常轮全部静默。
test('automatic round surfaces a real sync failure once through the native notice; same-failure retries, manual runs and normal rounds stay quiet',async()=>{
 const f=fixture();f.setLost();await f.run();
 assert.equal(f.nativeNotes.length,1,'自动轮真实失败恰好一条原生错误通知');
 assert.equal(f.nativeNotes[0].tone,'error');
 assert.match(f.nativeNotes[0].message,/产物同步 plans\/p\.yaml job 0 未完成：transport response lost/,'完整真实原因+plan/job 标识');
 assert.match(f.nativeNotes[0].message,/运行完成状态不变，可在该 Job 行重新同步/,'明示完成状态不变并指向手动重试');
 f.settleLost();f.inventory.b['work_dirs/p/job0/model.pth']={sha256:'b'.repeat(64),size:3,modifiedAtMs:1};
 f.setLost();f.jobs[0].latestArtifactSync.retryAfter='';await f.run();
 assert.equal(f.nativeNotes.length,1,'相同故障的后台重试不重复刷屏（同 key 同 error 签名去重）');
 assert.equal(f.jobs[0].latestArtifactSync.state,'partial');assert.ok(f.jobs[0].latestArtifactSync.retryAfter,'30s 自动恢复保留，未被通知改动');
 f.settleLost();f.inventory.b['work_dirs/p/job0/model.pth']={sha256:'b'.repeat(64),size:3,modifiedAtMs:1};
 f.setLost();await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]});
 assert.equal(f.nativeNotes.length,1,'手动 force 轮走 withUiCommandStatus 唯一通知漏斗，Host 不再弹第二次');
 const g=fixture();await g.run();assert.deepEqual(g.nativeNotes,[],'正常自动轮全程静默');
});

test('artifact transfer and code upload have independent activity while exact artifact paths remain protected',async()=>{
 const f=fixture();
 f.h.codeSyncInFlight=1;
 let release,started;
 const active=new Promise(resolve=>{started=resolve;});
 const transfer=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async(...args)=>{started();await new Promise(resolve=>{release=resolve;});f.h.simpleSftpApiCall=transfer;return transfer(...args);};
 const mirror=f.run();await active;
 assert.equal(f.h.syncScopeMutationInFlight,undefined,'artifact copy must not take the project code mutation gate');
 assert.equal(f.h.codeSyncInFlight,1);
 assert.equal(f.h.activeArtifactSyncScopes.size,1);
 const ts=require('typescript'),ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);let member;
 function visit(n){if(ts.isMethodDeclaration(n)&&n.name.getText(ast)==='assertArtifactSyncPathsIdle')member=n;ts.forEachChild(n,visit);}visit(ast);
 const check=vm.runInNewContext(ts.transpileModule('class H{'+member.getText(ast)+'};H.prototype.assertArtifactSyncPathsIdle',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
 assert.doesNotThrow(()=>check.call(f.h,f.root,['work_dirs/another-job']));
 assert.throws(()=>check.call(f.h,f.root,['work_dirs/p/job0']),/精确产物路径仍在同步/);
 assert.throws(()=>check.call(f.h,f.root,['work_dirs']),/精确产物路径仍在同步/);
 release();await mirror;
 assert.equal(f.h.activeArtifactSyncScopes.size,0);
 assert.equal(f.jobs[0].latestArtifactSync.state,'synced');
});

test('manual retry bypasses a stale success receipt and cooldown, copying only the selected completed job delta',async()=>{
 const f=fixture();await f.run();const identity=f.jobs[0].commandId;
 delete f.inventory.b['work_dirs/p/job0/model.pth'];f.jobs[0].artifactError='FILE_INDEX_INVALIDATED_DURING_READ';
 f.jobs[0].latestArtifactSync.retryAfter=new Date(Date.now()+60000).toISOString();f.jobs[1].status='completed';
 const report=await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:identity}]});
 assert.equal(f.transfers.length,3);assert.deepEqual(Array.from(f.transfers[2].relativePaths),['work_dirs/p/job0/model.pth']);
 assert.equal(f.jobs[0].artifactError,undefined);assert.equal(f.jobs[0].commandId,identity);assert.equal(f.jobs[0].status,'completed');assert.equal(f.jobs[1].latestArtifactSync,undefined);
 assert.equal(report.synced,1);assert.deepEqual(report.errors,[]);
});
test('manual refresh reports remaining differences without transfers, and clears a stale sync error when content already agrees',async()=>{
 const f=fixture(),options={force:true,verifyOnly:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]};
 const first=await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],options);
 assert.equal(f.transfers.length,0);assert.equal(first.errors.length,1);assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
 for(const id of ['b','c'])f.inventory[id]=structuredClone(f.inventory.a);
 const last=await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],options);
 assert.equal(f.transfers.length,0);assert.equal(last.synced,1);assert.equal(f.jobs[0].artifactError,undefined);assert.equal(f.jobs[0].status,'completed');
});
test('manual stale or running job selections never widen to another job or launch work',async()=>{
 for(const selection of [{planId:'plan',index:0,commandId:'old-command'},{planId:'plan',index:1,commandId:'command1'}]){
  const f=fixture();await assert.rejects(new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[selection]}),/所选|完成|变化/);assert.equal(f.transfers.length,0);
 }
});
test('duplicate manual retries share the current job transfer instead of copying twice',async()=>{
 const f=fixture(),merge=f.h.mergeLatestWorkerVersions;let release,entered,calls=0;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 f.h.mergeLatestWorkerVersions=async(...args)=>{calls++;entered();await gate;return merge.call(f.h,...args)};
 const isCurrent=()=>true,options={force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]},a=new CompletedJobSyncHost(f.h,f.root,isCurrent).run(['.'],options);
 await started;const b=new CompletedJobSyncHost(f.h,f.root,isCurrent).run(['.'],options);release();await Promise.all([a,b]);
 assert.equal(calls,1);assert.equal(f.transfers.length,2);assert.equal(f.h.completedJobSyncRuns.size,0);
});
// r5 P2 身份块：completedJob 链的 fpsync 必须携带真实 job 身份（既有 job-artifacts 五元组）与
// 绑定冻结源清单的稳定运行代；错误链此前落在 root 级 project-files 身份且不传 generation。
test("completed-job fpsync carries the real job identity: five-tuple retentionKey plus a run-bound stable generation", async () => {
 const f=fixture();await f.run();
 const expectedKey=JSON.stringify(["job-artifacts","plans/p.yaml",0,"case0",42]);
 assert.equal(f.transfers.length,2);
 assert.ok(f.transfers.every(p=>p.retentionKey===expectedKey),"每个批次共用该 job 的五元组身份，而不是 root 级 project-files");
 const generations=[...new Set(f.transfers.map(p=>p.generation))];
 assert.equal(generations.length,1,"同一冻结源清单的全部目标批次复用一个 generation");
 assert.match(generations[0],/^[0-9a-f]{64}$/);
 f.inventory.b["work_dirs/p/job0/model.pth"]={sha256:"b".repeat(64),size:3,modifiedAtMs:999};
 await new CompletedJobSyncHost(f.h,f.root,()=>true).run(["."],{force:true});
 assert.equal(f.transfers.length,3,"同输入轮对滞后目标发生真实传输");
 assert.equal([...new Set(f.transfers.map(p=>p.generation))].length,1,"相同输入的重试/重载复用自己的 generation");
 // 先造真实 delta（内容一致时 delta-only 同步不传输，属既有正确行为），再验证新派发身份开新代。
 f.inventory.b["work_dirs/p/job0/model.pth"]={sha256:"b".repeat(64),size:3,modifiedAtMs:999};
 f.jobs[0].commandId="command0-retry";
 confirmFixture(f);
 await new CompletedJobSyncHost(f.h,f.root,()=>true).run(["."],{force:true,jobs:[{planId:"plan",index:0,commandId:"command0-retry"}]});
 const after=[...new Set(f.transfers.map(p=>p.generation))];
 assert.equal(after.length,2,"新的派发身份开启新 generation");
 assert.equal(after.includes(generations[0]),true,"旧代保持记录");
 assert.ok(after.find(g=>g!==generations[0]),"新代与旧代不同");
});
test("a changed source hash under the same command opens a new generation instead of reusing the frozen manifest", async () => {
 const f=fixture();await f.run();
 const before=f.transfers[0].generation;
 f.inventory.a["work_dirs/p/job0/model.pth"]={sha256:"c".repeat(64),size:3,modifiedAtMs:2};
 await new CompletedJobSyncHost(f.h,f.root,()=>true).run(["."],{force:true});
 const latest=f.transfers.at(-1);
 assert.notEqual(latest.generation,before,"源清单 SHA 变化必须开新代（即便 commandId 未变）");
 assert.ok(f.transfers.slice(2).every(p=>p.generation===latest.generation),"本轮源清单的全部批次共用新代");
});

// r46 A 红灯：排队等待期间自己的 Job 被本地清退/身份替换，必须及时结束等待者自身（UiCommandCancelled 既有取消通路），
// 不等无关 Job 的在途复制结束；不清/不动他人 active 传输、不写任何同步结果。当前 Host.run:23 无伴跑退出 ⇒ 本用例现为红。
test('a queued refresh/retry ends promptly when its own job is cleared or replaced during the wait, leaving the unrelated copy untouched', async () => {
 const Q=require('../../src/features/DistributedPlanQueue.ts');
 for(const scenario of ['cleared','replaced']){
  const f=fixture();
  f.inventory.a['work_dirs/p/job1/model.pth']={sha256:'f'.repeat(64),size:3,modifiedAtMs:1};
  f.inventory.a['work_dirs/p/job1/artifact_manifest.json']={sha256:'f'.repeat(64),size:3,modifiedAtMs:1};
  f.inventory.a['tmp/result/job1.csv']={sha256:'f'.repeat(64),size:3,modifiedAtMs:1};
  f.jobs[1].status='completed';
  let releaseGate,entered;const started=new Promise(r=>entered=r);
  const merge=f.h.mergeLatestWorkerVersions;
  f.h.mergeLatestWorkerVersions=async(...args)=>{entered();await new Promise(r=>releaseGate=r);return merge.call(f.h,...args);};
  // 无关 Job1 的正常复制挂住在传输阶段
  const active=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{jobs:[{planId:'plan',index:1,commandId:'command1'}]});
  await started;
  const transfersAtEntry=f.transfers.length;
  // 同一目标 Job 的 retry 与 refresh 两个排队者（force 异 key，都在 active 后排队）
  const results=[];
  const retry=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]}).then(()=>results.push('retry:done'),e=>results.push(e));
  const refresh=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,verifyOnly:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]}).then(()=>results.push('refresh:done'),e=>results.push(e));
  await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
  try{
   // 真实清退/身份替换经队列提交成功边界：removeConfirmedDistributedPlan 为生产纯函数；
   // commit() 复刻 save 成功尾——先发布最新 cache，再同步通知订阅者（锁外，观察者不 await 载入）。
   if(scenario==='cleared'){
    const plan=f.queue.plans[0];
    const next=Q.removeConfirmedDistributedPlan(f.queue,plan.planFile,{jobKeys:new Set([Q.distributedJobControlKey(plan,f.jobs[0])]),deferredIds:new Set(),projectId:Q.canonicalProjectId(f.root)});
    Object.assign(f.queue,next);
   }else f.jobs[0].commandId='command0-replaced';
   f.commit();
   await new Promise(r=>setTimeout(r,5));await new Promise(r=>setTimeout(r,5));
   assert.equal(results.length,2,scenario+'：两个等待者在无关复制放行前即结束');
   const {UiCommandCancelled}=require('../../src/core/UiCommandCancelled.ts');
   for(const outcome of results){
    assert.ok(outcome instanceof UiCommandCancelled,scenario+'：等待者以生产真实取消类型结束，不是普通失败');
    assert.equal(outcome.code,'SELECTED_JOB_CLEARED','精确身份失效标记，供 cancelled 静默收拢按类型识别');
    assert.match(outcome.message,/清退|替代/);assert.doesNotMatch(outcome.message,/任务未完成/,'不用宽泛"任务未完成"误导');
   }
   assert.equal(f.nativeNotes.length,0,'清退取消不得产生原生失败通知');
   assert.equal(f.transfers.length,transfersAtEntry,'排队等待期间对目标 Job 零 SFTP 派发');
   assert.equal(f.jobs[0].latestArtifactSync,undefined,'结束的清退等待不写任何同步结果');
   assert.deepEqual(f.errors,[],'取消结束不产生 partial 失败记录');
  }finally{
   releaseGate();await active.catch(()=>{});
   await Promise.all([retry,refresh]).catch(()=>{});
  }
  assert.equal(f.jobs[1].latestArtifactSync.state,'synced','无关复制不被清退取消打断，正常完成');
  assert.equal(f.inventory.b['work_dirs/p/job1/model.pth'].sha256,'f'.repeat(64),'无关复制字节与来源 SHA 一致');
  assert.equal(f.h.completedJobSyncRuns.size,0,'单飞登记最终清空');
  assert.equal(f.h.distributedQueueCommitObservers.size,0,'等待结束后观察订阅全部释放');
 }
});

// r49 返修 1：等待注册必须先接好 abort 拒绝通路，再订阅提交观察者与项目上下文中止，最后立即基于
// 已提交快照与当前上下文复核一次——预检 await 结束后、订阅挂上前的清退/中止不能丢唤醒；
// 上下文取消保留真实原因（工作区切换不谎称清退）；空选择请求时本地拒绝，不无界排在活动轮后。
function gateMerge(f){let release;const started=new Promise(r=>{const enter=f.h.mergeLatestWorkerVersions;
 f.h.mergeLatestWorkerVersions=async(...args)=>{r();await new Promise(res=>release=res);return enter.apply(f.h,args);};});
 return {started,release:()=>release()};}
// 与清退用例同一 job1 来源配方：无关复制轮的前提必须真实成立（缺来源会按既有保护如实 partial）。
function giveJob1Source(f){f.inventory.a['work_dirs/p/job1/model.pth']={sha256:'f'.repeat(64),size:3,modifiedAtMs:1};
 f.inventory.a['work_dirs/p/job1/artifact_manifest.json']={sha256:'f'.repeat(64),size:3,modifiedAtMs:1};
 f.inventory.a['tmp/result/job1.csv']={sha256:'f'.repeat(64),size:3,modifiedAtMs:1};}

test('independent selected job files proceed while another synchronization is waiting', async () => {
 const f=fixture();f.jobs[1].status='completed';giveJob1Source(f);
 const original=f.h.mergeLatestWorkerVersions;let release, entered;
 const started=new Promise(resolve=>{entered=resolve;});
 f.h.mergeLatestWorkerVersions=async(...args)=>{
  if(args[5].completedJob.commandId==='command0'){entered();await new Promise(resolve=>{release=resolve;});}
  return original.apply(f.h,args);
 };
 const host=new CompletedJobSyncHost(f.h,f.root,()=>true);
 const first=host.run(['work_dirs/p/job0/model.pth'],{jobs:[{planId:'plan',index:0,commandId:'command0'}]});
 await started;
 const second=await host.run(['work_dirs/p/job1/model.pth'],{jobs:[{planId:'plan',index:1,commandId:'command1'}]});
 assert.equal(second.synced,1);
 release();assert.equal((await first).synced,1);
 assert.equal(f.h.completedJobSyncRuns.size,0);
});

test('different files of the same job keep their receipt updates serialized', async () => {
 const f=fixture(), original=f.h.mergeLatestWorkerVersions, order=[];let release, entered;
 const started=new Promise(resolve=>{entered=resolve;});
 f.h.mergeLatestWorkerVersions=async(...args)=>{
  order.push(args[2][0]);
  if(order.length===1){entered();await new Promise(resolve=>{release=resolve;});}
  return original.apply(f.h,args);
 };
 const host=new CompletedJobSyncHost(f.h,f.root,()=>true), jobs=[{planId:'plan',index:0,commandId:'command0'}];
 const first=host.run(['work_dirs/p/job0/model.pth'],{jobs});await started;
 const second=host.run(['work_dirs/p/job0/artifact_manifest.json'],{jobs});
 release();assert.equal((await first).synced,1);assert.equal((await second).synced,1);
 assert.deepEqual(order,['work_dirs/p/job0/model.pth','work_dirs/p/job0/artifact_manifest.json']);
 assert.equal(f.h.completedJobSyncRuns.size,0);
});

test('a queue clear committed between the pre-check await and wait registration still ends the waiter promptly as a proven cancellation', async () => {
 const {UiCommandCancelled}=require('../../src/core/UiCommandCancelled.ts');
 const Q=require('../../src/features/DistributedPlanQueue.ts');
 const f=fixture();f.jobs[1].status='completed';giveJob1Source(f);
 const gate=gateMerge(f);
 const active=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{jobs:[{planId:'plan',index:1,commandId:'command1'}]});
 await gate.started;
 // 复现载入/提交竞态窗口：等待者预检拿到旧快照（仍合格），返回前清退已真实提交并先发布新 cache。
 let armed=false,fired=false;const realLoad=f.h.loadDistributedQueue;
 f.h.loadDistributedQueue=async(...args)=>{const snapshot=await realLoad(...args);
  if(armed&&!fired){fired=true;const plan=f.queue.plans[0];
   Object.assign(f.queue,Q.removeConfirmedDistributedPlan(f.queue,plan.planFile,{jobKeys:new Set([Q.distributedJobControlKey(plan,f.jobs[0])]),deferredIds:new Set(),projectId:Q.canonicalProjectId(f.root)}));
   f.commit();}
  return snapshot;};
 armed=true;
 const waiter=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]}).catch(e=>e);
 try{
  const outcome=await Promise.race([waiter,new Promise(r=>setTimeout(()=>r('仍在排队等待'),20))]);
  assert.notEqual(outcome,'仍在排队等待','注册前已提交的清退绝不能丢唤醒、空等到在途轮结束');
  assert.ok(outcome instanceof UiCommandCancelled,'以生产真实取消类型结束');
  assert.equal(outcome.code,'SELECTED_JOB_CLEARED');
  assert.equal(f.nativeNotes.length,0,'清退取消不产生原生失败通知');
 }finally{gate.release();await active.catch(()=>{});await waiter;}
 assert.equal(f.h.distributedQueueCommitObservers.size,0);
 assert.equal(f.h.completedJobSyncRuns.size,0);
});

test('an aborted project context ends the waiter with its real reason, both when aborting during the wait and when already aborted at registration', async () => {
 const {UiCommandCancelled}=require('../../src/core/UiCommandCancelled.ts');
 for(const when of ['during','before']){
  const f=fixture();f.jobs[1].status='completed';giveJob1Source(f);
  const gate=gateMerge(f);
  const active=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{jobs:[{planId:'plan',index:1,commandId:'command1'}]});
  await gate.started;
  f.h.projectContextAbortController=new AbortController();
  const reason=new UiCommandCancelled('工作区已切换，旧项目请求已取消。','WORKSPACE_SWITCHED');
  if(when==='before')f.h.projectContextAbortController.abort(reason);
  const waiter=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]}).catch(e=>e);
  if(when==='during'){await new Promise(r=>setImmediate(r));f.h.projectContextAbortController.abort(reason);}
  const outcome=await Promise.race([waiter,new Promise(r=>setTimeout(()=>r('仍在排队等待'),20))]);
  assert.notEqual(outcome,'仍在排队等待',when+'：项目上下文中止必须能结束等待');
  assert.ok(outcome instanceof UiCommandCancelled,when+'：以上下文真实取消原因结束');
  assert.equal(outcome.code,'WORKSPACE_SWITCHED',when+'：保留真实上下文取消原因');
  assert.match(outcome.message,/工作区已切换/);
  assert.doesNotMatch(outcome.message,/清退/,'工作区切换不得谎称任务被清退');
  assert.equal(f.nativeNotes.length,0);
  gate.release();await active.catch(()=>{});await waiter;
  assert.equal(f.h.distributedQueueCommitObservers.size,0,'等待结束后全部订阅释放');
  assert.equal(f.h.completedJobSyncRuns.size,0);
 }
});

test('an empty selection is rejected at request time and never queues behind the active round', async () => {
 const f=fixture();f.jobs[1].status='completed';giveJob1Source(f);
 const gate=gateMerge(f);
 const active=new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{jobs:[{planId:'plan',index:1,commandId:'command1'}]});
 await gate.started;
 const outcome=await Promise.race([new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[]}).catch(e=>e),
  new Promise(r=>setTimeout(()=>r('仍在排队等待'),20))]);
 assert.notEqual(outcome,'仍在排队等待','空选择必须请求时本地拒绝，绝不无界排在在途轮后');
 assert.match(String(outcome.message),/所选任务未完成或身份已变化/);
 assert.equal(f.h.distributedQueueCommitObservers.size,0,'未进入等待通路，自然无残留订阅');
 gate.release();await active;
 assert.equal(f.jobs[1].latestArtifactSync.state,'synced','在途无关轮照常完成（来源真实，复制实际成功）');
 assert.equal(f.jobs[1].commandId,'command1');assert.equal(f.nativeNotes.length,0,'无关轮成功与空选择拒绝均零通知');
 assert.deepEqual(f.errors,[],'全程零失败记录');
});

// r49 返修 2：身份复核读不到队列＝"无法确认"，绝非已证清退——真实失败仍恰一次弹出，并如实附带复核失败原因。
test('a real automatic sync failure is still surfaced once when the identity re-check cannot read the queue, without rewriting completion state', async () => {
 const f=fixture();f.setLost();
 const realLoad=f.h.loadDistributedQueue,transfer=f.h.simpleSftpApiCall;let transferSeen=false;
 f.h.simpleSftpApiCall=async(...args)=>{try{return await transfer(...args);}catch(error){transferSeen=true;throw error;}};
 f.h.loadDistributedQueue=async(...args)=>{if(transferSeen)throw Error('queue storage unreachable');return realLoad(...args);};
 await f.run();
 assert.equal(f.nativeNotes.length,1,'复核不可用是未知而非已证清退，绝不吞掉真实失败通知');
 assert.match(f.nativeNotes[0].message,/transport response lost/,'完整真实故障原因保留');
 assert.match(f.nativeNotes[0].message,/队列复核暂不可用：queue storage unreachable/,'如实附带复核失败原因');
 assert.equal(f.jobs[0].status,'completed','执行完成状态不被改写');
 assert.equal(f.jobs[0].latestArtifactSync.state,'partial','partial 重试记录与 30s 自动恢复保留');
});

// 0.5.416 配套（se-stage-block-visibility-release）：暂存槽卡点的宿主透传。
// 契约：错误原文逐字保留（含 SFTP 追加的可读卡点后缀）；结构化 stageBlock（含 apiData 位置）
// 净化后随同一 patch 与文本同写同清；成功与"下一次无卡点失败"都不得留下过期释放入口。
const stageBlockShape=()=>({ schemaVersion:1, code:'TRANSFER_STAGE_PENDING',
 destination:{id:'b',profile:'work',host:'nwpu3.invalid'}, scope:JSON.stringify(['job-artifacts','plans/p.yaml',0,'case0',42]),
 lane:0, identity:'a'.repeat(64), incomingGeneration:'b'.repeat(64),
 slots:[{slot:'slot-0',path:'.staged-slots/'+'a'.repeat(64)+'/slot-0',generation:'c'.repeat(64),status:'committed',createdAt:1,terminalAt:2,updatedAt:3,
   timeSource:'journal-terminalAt',ageMs:172800000,locked:false,protectedReason:null,injected:'x'},
  {slot:'slot-1',path:'.staged-slots/'+'a'.repeat(64)+'/slot-1',generation:'d'.repeat(64),status:'running',createdAt:4,terminalAt:0,updatedAt:5,
   timeSource:null,ageMs:null,locked:true,protectedReason:'lock-held'}],
 releaseCandidate:true });
const stageBlockMessage='TRANSFER_STAGE_PENDING: 两代暂存槽均被同一来源的已提交代占用 · 暂存槽卡点：主机 nwpu3.invalid（profile work） · 范围 job-artifacts · 通道 0 · 身份 aaaaaaaaaaaa… · 待进入代 bbbbbbbbbbbb…';

test('staged-slot stage block: readable error kept verbatim, structured slots persisted with full host/scope/lane/two slots, unknown fields dropped',async()=>{
 const f=fixture();const original=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async(...args)=>{await original(...args);const error=new Error(stageBlockMessage);error.stageBlock=stageBlockShape();throw error;};
 await f.run();const job=f.jobs[0];
 assert.equal(job.status,'completed','卡点绝不改写训练完成状态');
 assert.equal(job.latestArtifactSync.state,'partial');
 assert.match(job.artifactError,new RegExp('^最新产物同步未完成：'+stageBlockMessage.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'文本兼容：SFTP 可读卡点后缀逐字保留在 artifactError');
 assert.equal(job.artifactStageBlock.identity,'a'.repeat(64));
 assert.deepEqual(job.artifactStageBlock.destination,{id:'b',profile:'work',host:'nwpu3.invalid'},'主机/profile 全量持久化');
 assert.equal(job.artifactStageBlock.scope,JSON.stringify(['job-artifacts','plans/p.yaml',0,'case0',42]),'范围=调用方声明的稳定 scope，逐字保留');
 assert.equal(job.artifactStageBlock.slots.length,2,'两槽事实全部可见');
 assert.equal(job.artifactStageBlock.slots[0].path,'.staged-slots/'+'a'.repeat(64)+'/slot-0','后台释放绑定必须拿到完整路径');
 assert.equal(job.artifactStageBlock.slots[0].generation,'c'.repeat(64),'完整 64hex 代，不被缩写');
 assert.equal(job.artifactStageBlock.slots[1].locked,true);assert.equal(job.artifactStageBlock.slots[1].protectedReason,'lock-held');
 assert.equal(JSON.stringify(job.artifactStageBlock).includes('"injected"'),false,'白名单外字段不落队列文件');
 assert.equal(f.errors.length,1);assert.match(f.errors[0].message,/TRANSFER_STAGE_PENDING/,'操作日志仍是原可读文本');
 // 成功重试：文本与卡点同一 patch 清除，释放入口不留残影。
 f.h.simpleSftpApiCall=original;f.jobs[0].latestArtifactSync.retryAfter='';
 await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]});
 assert.equal(job.artifactError,undefined);assert.equal(job.artifactStageBlock,undefined,'成功后卡点随错误一并清除');
 assert.equal(job.latestArtifactSync.state,'synced');
});

test('stage block also accepted from error.apiData, and a following blockless failure clears the stale block instead of keeping a stale release entry',async()=>{
 const f=fixture();const original=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async()=>{const error=new Error(stageBlockMessage);error.apiData={stageBlock:stageBlockShape()};throw error;};
 await f.run();assert.ok(f.jobs[0].artifactStageBlock,'apiData.stageBlock 位置同样透传');
 // 下一次失败无结构化字段：文本照常，旧卡点必须被同一次 patch 冲掉（防止对已消失候选保留按钮）。
 f.h.simpleSftpApiCall=async(...args)=>{await original(...args);throw Error('另一链路故障');};
 f.jobs[0].latestArtifactSync.retryAfter='';
 await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{force:true,jobs:[{planId:'plan',index:0,commandId:'command0'}]});
 assert.equal(f.jobs[0].artifactStageBlock,undefined,'无卡点的新失败清掉旧卡点');
 assert.match(f.jobs[0].artifactError,/另一链路故障/);
 assert.equal(f.jobs[0].latestArtifactSync.state,'partial');
});

async function blockedJobVerification(){
 const f=fixture(),job=f.jobs[0],send=f.h.simpleSftpApiCall;
 f.inventory.c=structuredClone(f.inventory.a);
 f.h.simpleSftpApiCall=async(method,p)=>{
  assert.equal(method,'sync.serverToServerFpsync');
  assert.equal(p.destination.id,'b');
  const block=stageBlockShape();
  block.destination.host=p.destination.host;
  block.scope=p.retentionKey;
  block.incomingGeneration=p.generation;
  block.slots=block.slots.map((row,i)=>({...row,slot:String(i),path:'simple_cluster/.simple-sftp-staging/d-'+block.identity.slice(0,24)+'/'+i,
   status:'committed',locked:false,protectedReason:null}));
  throw Object.assign(Error(stageBlockMessage),{stageBlock:block});
 };
 await f.run();
 const prior=job.artifactStageBlock;
 assert.ok(prior?.releaseCandidate);
 const live={identities:[prior.identity],slots:prior.slots.map((slot,i)=>({...slot,identity:prior.identity,role:i?'held':'leaving'})),
  candidates:[{relativePath:prior.slots[0].path,generation:prior.slots[0].generation,logicalKey:prior.identity,
   releaseCandidate:true,status:'committed',locked:false}]};
 const calls=[];
 f.h.simpleSftpApiCall=async(method,p)=>{
  calls.push(method);
  assert.equal(method,'files.cleanup.stagedSlots');
  assert.equal(p.node.host,'b.invalid');assert.equal(p.node.root,'/safe/project');assert.equal(p.node.sshBinding.alias,'b.invalid');
  assert.equal(p.identity,prior.identity);assert.equal(p.generation,prior.incomingGeneration);
  return live;
 };
 const run=(verifyOnly=true,paths=['.'])=>new CompletedJobSyncHost(f.h,f.root,()=>true).run(paths,
  {force:true,verifyOnly,jobs:[{planId:'plan',index:0,commandId:'command0'}]});
 return {f,job,live,calls,run,prior,send};
}

test('automatic retry rechecks blocked slots before sending and survives a disconnected query',async()=>{
 const {f,job,live,calls,send,prior}=await blockedJobVerification();
 const automatic=async()=>{
  job.latestArtifactSync.retryAfter='';
  return new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.']);
 };
 const query=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async method=>{assert.equal(method,'files.cleanup.stagedSlots');throw Error('disconnected');};
 await automatic();
 assert.deepEqual(job.artifactStageBlock,{...prior,releaseCandidate:false});
 assert.match(job.artifactError,/未知.*disconnected/);
 f.h.simpleSftpApiCall=query;
 await automatic();
 assert.equal(job.artifactStageBlock.releaseCandidate,true);
 assert.ok(Date.parse(job.latestArtifactSync.retryAfter)>Date.parse(job.latestArtifactSync.checkedAt));
 live.slots.shift();
 await automatic();
 assert.deepEqual(calls,['files.cleanup.stagedSlots','files.cleanup.stagedSlots']);
 assert.equal(job.artifactStageBlock,undefined);
 assert.equal(f.transfers.length,0);
 f.h.simpleSftpApiCall=send;
 assert.equal((await automatic()).synced,1);
 assert.equal(f.transfers.length,1);
});

test('read-only verification checks the exact still-pending destination and leaves the original retry due',async()=>{
 const {f,job,live,calls,run,prior}=await blockedJobVerification();
 const due=job.latestArtifactSync.retryAfter='2026-10-10T00:00:00.000Z';
 const result=await run();
 assert.equal(result.errors.length,1);assert.equal(result.synced,0);assert.equal(job.latestArtifactSync.state,'partial');
 assert.deepEqual(calls,['files.cleanup.stagedSlots']);assert.equal(job.artifactStageBlock.releaseCandidate,true);
 assert.equal(job.artifactStageBlock.incomingGeneration,prior.incomingGeneration);assert.equal(job.latestArtifactSync.retryAfter,due);
 live.slots[0].locked=true;live.candidates=[];
 await run();assert.equal(job.artifactStageBlock.releaseCandidate,false);assert.equal(job.artifactStageBlock.slots[0].locked,true);
 live.slots.shift();
 await run();assert.equal(job.artifactStageBlock,undefined);assert.equal(f.transfers.length,0);
});

test('a failed read-only inventory or slot query keeps the prior evidence disabled until a fresh recheck',async()=>{
 const {f,job,run,prior}=await blockedJobVerification(),read=f.h.simpleSftpApiCall;
 f.h.simpleSftpApiCall=async()=>{throw Error('slot query disconnected');};
 const unknown=await run();
 assert.match(unknown.errors.join(' '),/未知.*slot query disconnected/);
 assert.deepEqual(job.artifactStageBlock,{...prior,releaseCandidate:false});
 f.h.simpleSftpApiCall=read;
 await run();assert.equal(job.artifactStageBlock.releaseCandidate,true);
 f.setPendingWriter('b');
 await run();assert.match(job.artifactError,/未知/);assert.equal(job.artifactStageBlock.releaseCandidate,false);
 f.settleLost();await run();assert.equal(job.artifactStageBlock.releaseCandidate,true);
 f.inventory.b=structuredClone(f.inventory.a);
 assert.equal((await run()).synced,1);assert.equal(job.artifactStageBlock,undefined);assert.equal(f.transfers.length,0);
});

test('verification discards a replaced slot, changed source generation, changed scope or a difference on another destination',async()=>{
 for(const scenario of ['slot','source','scope','destination']){
  const {f,job,live,calls,run}=await blockedJobVerification();
  if(scenario==='slot')live.slots[0].generation='f'.repeat(64);
  if(scenario==='source')f.inventory.a['work_dirs/p/job0/model.pth'].sha256='e'.repeat(64);
  if(scenario==='destination'){f.inventory.b=structuredClone(f.inventory.a);f.inventory.c={};}
  const result=await run(true,scenario==='scope'?[job.outputDir]:['.']);
  assert.equal(result.errors.length,1,scenario);assert.equal(job.artifactStageBlock,undefined,scenario);
  assert.equal(calls.length,scenario==='slot'?1:0,scenario);assert.equal(f.transfers.length,0);
 }
});

test('a retry queued during the staging check clears the block and a following verification cannot revive it',async()=>{
 const {f,job,run,send}=await blockedJobVerification();
 const read=f.h.simpleSftpApiCall;let retry;
 f.h.simpleSftpApiCall=async(...args)=>{
  f.h.simpleSftpApiCall=send;
  retry=run(false);
  return read(...args);
 };
 await run();assert.ok(retry);assert.equal((await retry).synced,1);
 assert.equal(job.artifactStageBlock,undefined);assert.equal((await run()).synced,1);
 assert.equal(job.artifactStageBlock,undefined);assert.equal(f.transfers.length,1);
});

test('the queue mutation rejects stale verification when another sync clears, replaces or adds a block during the read',async()=>{
 const patch=jobQueueMutation(ast);
 for(const change of ['cleared','replaced','added']){
  const {f,job,run,prior}=await blockedJobVerification();
  if(change==='added'){job.artifactStageBlock=undefined;f.inventory.b=structuredClone(f.inventory.a);}
  const replacement=change==='cleared'?undefined:{...prior,incomingGeneration:'e'.repeat(64)};
  f.h.patchDistributedJob=patch;
  f.h.saveDistributedQueue=async(_root,_unused,{mutateLatest})=>{
   job.artifactStageBlock=replacement;
   const latest=mutateLatest(f.queue);
   assert.equal(latest,f.queue);
  };
  await assert.rejects(run(),/任务或暂存槽状态已变化/);
  assert.equal(job.artifactStageBlock,replacement,change);
 }
});

test('completed job preserves excluded descendants while syncing selected siblings',async()=>{
 const f=fixture(),excluded=['work_dirs/p/job0/model.pth'];f.jobs[0].mirroredWorkerIds=['a','b','c'];
 const report=await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{excluded});
 assert.deepEqual(report.errors,[]);
 assert.ok(f.transfers.length>0);
 assert.ok(f.transfers.every(row=>!row.relativePaths.includes(excluded[0])));
 assert.equal(f.inventory.b[excluded[0]].sha256,'b'.repeat(64));
 assert.equal(f.inventory.c[excluded[0]],undefined);
 assert.equal(f.inventory.c['work_dirs/p/job0/artifact_manifest.json'].sha256,'a'.repeat(64));
 assert.deepEqual(f.jobs[0].mirroredWorkerIds||[],[]);
});

test('declared completion flows from live query through queue proof into scoped artifact synchronization',async()=>{
 const f=fixture(),plan=f.queue.plans[0],job=f.jobs[0],at=new Date().toISOString();
 Object.assign(job,{command:'produce report',outputs:['work_dirs/p/job0/model.pth'],completionState:'unverified',status:'running'});
 delete job.verifiedCompletion;
 delete f.jobs[1].verifiedCompletion;
 const task={...job,projectId:plan.projectId,workflowId:plan.id,experimentIndex:job.index,
  observation:{lifecycleProtocol:2,executionContract:'declared-command-v1',observedManagedWindow:true,projectId:plan.projectId,workerId:'a',commandId:job.commandId,observedAt:at,
   tmux:{windowId:'@1',paneId:'%1',dead:true,exitCode:0},evidence:{execution:{networkStartedAt:at,receivedAt:at}}}};
 const client={getWorkerTasks:async(_worker,request)=>({queryComplete:true,resultsOnly:true,metadataOnly:true,capabilities:{taskLifecycle:2,declaredOutputObservation:1},
  tasks:request.queries.map(q=>({...q,observation:{projectId:q.projectId,workerId:'a',commandId:q.commandId,lifecycleProtocol:2,
   result:{runId:q.commandId,status:'completed',present:true,verified:true,identityMatches:true,artifactsComplete:true}}}))})};
 const {queryWorkerProgress}=require('../../src/features/WorkerProgressQuery.ts');
 const snapshot=await queryWorkerProgress(client,'a',[task],{workerId:'a',fetchedAt:at,queryComplete:true,capabilities:{taskLifecycle:2},tasks:[task]});
 const P=require('../../src/features/DistributedSchedulingPolicy.ts');
 f.queue.plans=P.serverAuthoritativeProgress(f.queue,[snapshot],plan.projectId,Date.now());
 f.jobs[0]=f.queue.plans[0].jobs[0];
 assert.equal(f.jobs[0].completionState,'verified');assert.ok(f.jobs[0].verifiedCompletion);
 const excluded=['work_dirs/p/job0/model.pth'];
 const report=await new CompletedJobSyncHost(f.h,f.root,()=>true).run(['.'],{excluded});
 assert.equal(report.synced,1);assert.deepEqual(report.errors,[]);assert.ok(f.transfers.length>0);
 assert.ok(f.transfers.every(row=>!row.relativePaths.includes(excluded[0])));
 assert.equal(f.inventory.b[excluded[0]].sha256,'b'.repeat(64));assert.deepEqual(f.jobs[0].mirroredWorkerIds,[]);
});
