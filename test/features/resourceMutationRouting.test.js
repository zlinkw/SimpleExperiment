const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs/promises'), syncFs=require('node:fs'), path=require('node:path'), os=require('node:os'), vm=require('node:vm'), crypto=require('node:crypto');
const queueApi=require('../../dist/features/DistributedPlanQueue');
const {HostOperationLeaseManager}=require('../../dist/core/HostOperationLease');
const source=syncFs.readFileSync(require.resolve('../../dist/extension/legacy.js'),'utf8');
function methods(from,to) { const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a);return source.slice(a,b); }
const method=marker=>require('../_helpers/legacyMethod')(source,marker);

test('connection dialogs retain shared exclusion while experiment queue writes can proceed',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'connection-resource-evidence-'));
  const shared=path.join(root,'shared'),project=path.join(root,'experiment');await fs.mkdir(project);
  const context={path,DistributedPlanQueue:queueApi,HostOperationLease_1:require('../../dist/core/HostOperationLease'),
    currentHostOperationLeaseContext:()=>({workspaceUri:project,hostProjectPath:project}),
    require:()=>({assertBusinessAllowed(){}}),console:{log(){}},vscode:{window:{showErrorMessage:async()=>undefined}}};
  vm.createContext(context);
  vm.runInContext('this.operations={'+method('withHostOperationLease(')+','+method('withQueueWriteResource(')+'};',context);
  const manager=id=>new HostOperationLeaseManager({leasePath:path.join(root,'leases.json'),windowId:id,heartbeatMs:0});
  const host=id=>{const lease=manager(id);return {...context.operations,context:{globalStorageUri:{fsPath:shared}},
    // Waiting is irrelevant to resource independence; reject a wrong scope immediately.
    hostOperationLease:{run:(input,work)=>lease.run({...input,waitForConflict:false},work)}};};
  const left=host('left'),right=host('right');
  for (const action of ['startTunnelEndpoint', 'configure-tunnel-ports',
    'simpleExperiment.configureTunnelPorts', 'simpleExperiment.configureWorkerTunnels',
    'simpleExperiment.configureXshellSavedSessions', 'simpleExperiment.configureXshellRealtimeTunnel',
    'simpleExperiment.startWorkerTunnel', 'simpleExperiment.startXshellRealtimeTunnel',
    'simpleExperiment.startAllXshellRealtimeTunnels', 'simpleExperiment.startAllXshellConnections']) {
  let release,enter;
  const entered=new Promise(resolve=>enter=resolve),held=new Promise(resolve=>release=resolve);
  const prompt=left.withHostOperationLease(action,'连接配置或隧道',async()=>{enter();await held;});
  await entered;
  try {
    let wrote=false;await right.withQueueWriteResource(project,async()=>{wrote=true;});
    assert.equal(wrote,true,action+': human connection prompt must not block the experiment queue');
    await assert.rejects(right.withHostOperationLease('startTunnelEndpoint','启动另一隧道',async()=>{}),/正在由另一个操作修改/);
  } finally {release();await prompt;}
  assert.equal(await right.withHostOperationLease('startTunnelEndpoint','启动隧道',async()=>42),42);
  }
});
test('cross-window queue writes merge fresh disk state and reject duplicate Plans',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'queue-resource-evidence-'));
  const context={DistributedPlanQueue:queueApi,fs,fsNode:syncFs,path,process,crypto,workspaceRoot:()=> 'D:/project',UiCommandRemotePending:class extends Error {},
    StateStore_1:require('../../dist/state/StateStore'),errorMessage:error=>String(error?.message||error),compactSensitiveText:value=>String(value||'').slice(0,240)};
  vm.createContext(context);
  vm.runInContext('this.operations={'+method('withQueueWriteResource(')+','+method('saveDistributedQueue(')+'};',context);
  const host=id=>({ ...context.operations,declaredTaskCompletionMessages:()=>[],hostOperationLease:new HostOperationLeaseManager({leasePath:path.join(root,'legacy.json'),windowId:id}),
    context:{globalStorageUri:{fsPath:root}},distributedQueueWritePromise:Promise.resolve(),distributedQueueRoot:'D:/project',distributedQueueCache:queueApi.emptyDistributedQueue(),
    distributedQueueGeneration:0,detachStaleDistributedTick:()=>undefined });
  const input=(name,id)=>queueApi.enqueuePlan(queueApi.emptyDistributedQueue(),{planFile:'plans/'+name+'.yaml',revision:'r',codeFingerprint:'c',jobs:[{index:0,case:'bus',seed:1,command:'python train.py',workingDirectory:'.',outputs:[],outputDir:'work/'+name}]},id);
  const a=host('a'),b=host('b');await Promise.all([a.saveDistributedQueue('D:/project',input('a','a'),{appendPlanId:'a'}),b.saveDistributedQueue('D:/project',input('b','b'),{appendPlanId:'b'})]);
  const file=queueApi.distributedQueuePath(root,'D:/project');const disk=JSON.parse(await fs.readFile(file,'utf8'));
  assert.deepEqual(disk.plans.map(row=>row.planFile).sort(),['plans/a.yaml','plans/b.yaml']);
  await assert.rejects(b.saveDistributedQueue('D:/project',input('a','duplicate'),{appendPlanId:'duplicate'}),/阻止重复提交/);
  assert.equal(JSON.parse(await fs.readFile(file,'utf8')).plans.length,2);
  await assert.rejects(a.saveDistributedQueue('D:/project',a.distributedQueueCache),/另一窗口已更新/);
});
test('preflight and stop bypass locks; start guards every declared output',async()=>{
  require('../_helpers/registerTsRequire');
  const {safeSyncPath}=require('../../src/features/SyncResolution.ts');
  const context={path,safeSyncPath,workspaceRoot:()=> 'D:/project',operationResultPlanFile:body=>body.planFile};vm.createContext(context);
  const sourceTs=syncFs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const extracted=require('../_helpers/legacyMethod')(sourceTs,'withRemoteActionResource(');
  const admission=require('../_helpers/legacyMethod')(sourceTs,'artifactAdmissionResources(');
  const codeRead=require('../_helpers/legacyMethod')(sourceTs,'taskCodeReadResource(');
  const js=require('typescript').transpile('class Subject {'+extracted+'\n'+admission+'\n'+codeRead+'}');
  vm.runInContext(js+';this.operations={withRemoteActionResource:Subject.prototype.withRemoteActionResource,artifactAdmissionResources:Subject.prototype.artifactAdmissionResources,taskCodeReadResource:Subject.prototype.taskCodeReadResource};',context);
  let calls=0,record;
  const host={...context.operations,setupConfig:{workerTunnels:[{id:'worker',workerHost:'EXAMPLE.COM',workerSshPort:2222}]},workerCodeSyncTarget:()=>({host:'EXAMPLE.COM',port:2222,remotePath:'/remote/project'}),
    hostOperationLease:{run:async(input,work)=>{calls++;record=input;return work();}}};
  for(const action of ['validate-plan','dry-run-plan','stop-scheduler-operation','stop-worker-task','cancel-operation']) assert.equal(await host.withRemoteActionResource('worker',action,{},async()=>42),42);
  assert.equal(calls,0);
  await host.withRemoteActionResource('worker','start-worker-task',{planFile:'plans/a.yaml',outputDir:'work/a',outputs:['exports/a'],collectionResultCsv:'results/a.csv'},async()=>42,['src/train.py']);
  assert.equal(record.resources[0].server,'example.com:2222');
  assert.deepEqual(Array.from(record.resources.slice(0,4), item=>item.target),['/remote/project/work/a','/remote/project/exports/a','/remote/project/results/a.csv','/remote/project']);
  assert.equal(record.resources[3].access,'read');
  assert.deepEqual(Array.from(record.resources[3].codeScope.scopes),['src/train.py']);
  const leaseRoot=await fs.mkdtemp(path.join(os.tmpdir(),'launch-resource-lease-'));
  const manager=id=>new HostOperationLeaseManager({leasePath:path.join(leaseRoot,'lease.json'),windowId:id,heartbeatMs:0});
  const left=manager('left'),right=manager('right');
  const resourceHost=manager=>({...host,hostOperationLease:manager});
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  let entered=0;
  const first=resourceHost(left).withRemoteActionResource('worker','start-worker-task',{planFile:'plans/a.yaml',outputDir:'work/a'},async()=>{entered++;await held;});
  try {
    await new Promise(setImmediate);
    const second=resourceHost(right).withRemoteActionResource('worker','start-worker-task',{planFile:'plans/a.yaml',outputDir:'work/b'},async()=>{entered++;});
    await second;assert.equal(entered,2,'same Plan with distinct outputs must start concurrently');
    await assert.rejects(resourceHost(right).withRemoteActionResource('worker','start-worker-task',{planFile:'plans/a.yaml',outputDir:'work/a/child'},async()=>{}),/正在由另一个操作修改/);
    assert.equal(await resourceHost(right).withRemoteActionResource('worker','stop-worker-task',{planFile:'plans/a.yaml',outputDir:'work/a'},async()=>42),42);
  } finally { release();await first; }
  require('../_helpers/registerTsRequire');
  const {HostOperationLeaseManager:SourceLease}=require('../../src/core/HostOperationLease.ts');
  const sharedPath=path.join(leaseRoot,'shared.json'),registry=sharedPath+'.resources-v2';
  await fs.mkdir(registry);
  const resources=[{server:'example.com:2222',project:'/remote/project',target:'/remote/project/exports'}];
  await fs.writeFile(path.join(registry,'a'.repeat(64)+'.json'),JSON.stringify({schemaVersion:2,windowId:'old-sftp',processId:1234,
    pendingCleanupKey:'fixture-unknown-cleanup',ticket:0,choosing:false,admissionExpiresAt:0,
    leases:[{pendingCleanup:true,leaseId:'fixture-unknown-cleanup',windowId:'old-sftp',processId:1234,resources,expiresAt:'2000-01-01T00:00:00.000Z'}]}),'utf8');
  const restored=new SourceLease({leasePath:sharedPath,windowId:'reloaded-se',heartbeatMs:0,ownerAlive:()=>false});
  const restoredHost=resourceHost({run:(input,work)=>restored.run({...input,waitForConflict:false},work)});
  await assert.rejects(restoredHost.withRemoteActionResource('worker','start-worker-task',{outputDir:'work/new',outputs:['exports/a']},async()=>{}),/未结算操作/);
  assert.equal(await restoredHost.withRemoteActionResource('worker','start-worker-task',{outputDir:'work/new'},async()=>42),42);
  assert.equal(await restoredHost.withRemoteActionResource('worker','stop-worker-task',{outputDir:'exports/a'},async()=>42),42);
});

test('dispatch admits read-only transfers but rejects writes to its synchronized code',async()=>{
  require('../_helpers/registerTsRequire');
  const {safeSyncPath}=require('../../src/features/SyncResolution.ts');
  const resourceLease=require('../../src/core/ResourceOperationLease.ts');
  const context={path,safeSyncPath,workspaceRoot:()=> 'D:/project',require:()=>resourceLease};vm.createContext(context);
  const sourceTs=syncFs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const method=require('../_helpers/legacyMethod')(sourceTs,'assertPendingTransfersOutsideTaskPaths(');
  const codeRead=require('../_helpers/legacyMethod')(sourceTs,'taskCodeReadResource(');
  const js=require('typescript').transpile('class Subject {'+method+'\n'+codeRead+'}');
  vm.runInContext(js+';this.check=Subject.prototype.assertPendingTransfersOutsideTaskPaths;this.codeRead=Subject.prototype.taskCodeReadResource;',context);
  let resource;
  const host={taskCodeReadResource:context.codeRead,setupConfig:{workerTunnels:[{id:'worker'}]},workerCodeSyncTarget:()=>({host:'example.com',port:22,remotePath:'/project'}),
    assertTaskTransferAdmissionCapabilities:async()=>{},
    simpleSftpApiCall:async()=>({ok:true,scopeProjectionVersion:1,scopeComplete:true,pendingScopes:[{operationId:'transfer',resources:[resource]}]})};
  resource={server:'example.com:22',path:'/project/src/train.py'};
  await assert.rejects(context.check.call(host,'worker',['work/run'],['src/train.py']),/代码路径/);
  resource={...resource,access:'read'};
  await context.check.call(host,'worker',['work/run'],['src/train.py']);
  resource={server:'example.com:22',path:'/project/src/other.py'};
  await context.check.call(host,'worker',['work/run'],['src/train.py']);
});
