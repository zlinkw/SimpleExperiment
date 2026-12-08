const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const {transferPlanArtifacts}=require('../../src/features/PlanArtifactTransfer.ts');
const {queuePlanSync,markPlanSyncComplete,planSyncKey,addPlanTransferIntent,finishPlanTransferIntent}=require('../../src/features/PlanArtifactSync.ts');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');

test('old outputs require review while independent artifacts can transfer',async()=>{
  const entry={planFile:'PLAN.md',runId:'run',artifactPaths:['work_dirs/old/result.csv','reports/new.csv'],directoryPaths:[],
    stalePaths:[{path:'work_dirs/old',directory:true}]};
  const source={id:'a',host:'source',user:'user',port:22,remotePath:'/project/a'};
  const destination={id:'b',host:'destination',user:'user',port:22,remotePath:'/project/b'};
  const calls=[];const rpc=async(method,params)=>{calls.push({method,params});return {ok:true};};
  const first=await transferPlanArtifacts(entry,source,destination,rpc);
  assert.deepEqual(first.cleanupRequired,['work_dirs/old']);assert.deepEqual(first.blockedPaths,['work_dirs/old/result.csv']);
  assert.deepEqual(first.syncedPaths,['reports/new.csv']);assert.equal(calls.length,1);
  assert.equal(calls[0].method,'sync.serverToServerFpsync');assert.deepEqual(calls[0].params.relativePaths,['reports/new.csv']);
  // This argument represents only this round's independently observed absence, never a persisted receipt.
  const freshlyObservedMissing=['work_dirs/old'];
  const second=await transferPlanArtifacts(entry,source,destination,rpc,freshlyObservedMissing,first.syncedPaths);
  assert.deepEqual(second.blockedPaths,[]);assert.deepEqual(second.syncedPaths,['work_dirs/old/result.csv']);
  assert.equal(calls.length,2);assert.ok(calls.every(call=>call.params.deleteOnly!==true));
  const held=await transferPlanArtifacts(entry,source,destination,rpc,freshlyObservedMissing,[],['work_dirs/old/result.csv']);
  assert.deepEqual(held.blockedPaths,['work_dirs/old/result.csv']);assert.deepEqual(held.syncedPaths,['reports/new.csv']);
});

test('each confirmed transfer is recorded before the next transfer can fail',async()=>{
  const entry={planFile:'PLAN.md',runId:'run',artifactPaths:['work_dirs/a','work_dirs/b'],directoryPaths:['work_dirs/a','work_dirs/b']};
  const source={id:'a',host:'source',user:'user',port:22,remotePath:'/project/a'};
  const destination={id:'b',host:'destination',user:'user',port:22,remotePath:'/project/b'};
  const recorded=[];let calls=0;
  await assert.rejects(transferPlanArtifacts(entry,source,destination,async()=>{if(++calls===2)throw Error('transfer failed');},[],[],[],
    async paths=>recorded.push(...paths)),/transfer failed/);
  assert.deepEqual(recorded,['work_dirs/a']);
});

test('adding an artifact and completing sync preserve existing cleanup and transfer facts',()=>{
  const key=planSyncKey('PLAN.md','rev','a','run');
  const cleanupReview={batches:[{token:'token',digest:'digest',paths:['work_dirs/old'],indexes:[0],state:'unknown'}]};
  const ledger={schemaVersion:2,entries:{[key]:{planFile:'PLAN.md',revision:'rev',runId:'run',sourceWorkerId:'a',
    artifactPaths:['work_dirs/a'],directoryPaths:['work_dirs/a'],stalePaths:[{path:'work_dirs/old',directory:true}],
    destinations:{b:{status:'synced',syncedAt:'earlier',syncedPaths:['work_dirs/a'],cleanupReview}}}}};
  const next=queuePlanSync(ledger,'PLAN.md','rev','a',['work_dirs/a','work_dirs/b'],['b'],['work_dirs/a','work_dirs/b'],'run');
  assert.equal(next.entries[key].destinations.b.status,'pending');
  assert.deepEqual(next.entries[key].destinations.b.syncedPaths,['work_dirs/a']);
  assert.deepEqual(next.entries[key].destinations.b.cleanupReview,cleanupReview);
  const done=markPlanSyncComplete(next,key,'b','later');
  assert.deepEqual(done.entries[key].destinations.b.cleanupReview,cleanupReview);
  assert.deepEqual(done.entries[key].destinations.b.syncedPaths,['work_dirs/a']);
  assert.deepEqual(done.entries[key].stalePaths,[{path:'work_dirs/old',directory:true}]);
  const settled=structuredClone(next);settled.entries[key].destinations.b.cleanupReview.batches[0].state='completed';
  delete settled.entries[key].destinations.b.cleanupReview.batches[0].paths;
  delete settled.entries[key].destinations.b.cleanupReview.batches[0].indexes;
  assert.equal(markPlanSyncComplete(settled,key,'b','later').entries[key].stalePaths,undefined);
});

test('transfer intent keeps unknown work fenced and settles only its exact identity',()=>{
  const route={id:'worker',host:'host',user:'user',port:22,root:'/project'};
  const first={operationId:'one',operationInstanceId:'instance',requestKey:'key',paths:['work/a'],directory:true,source:route,destination:route};
  const second={...first,operationId:'two',paths:['work/b']},state={status:'pending'};
  addPlanTransferIntent(state,first);addPlanTransferIntent(state,first);assert.equal(state.pendingTransfers.length,1);
  assert.throws(()=>addPlanTransferIntent(state,{...second,paths:['work/a/x']}),/未结算/);
  addPlanTransferIntent(state,second);const before=structuredClone(state);
  assert.throws(()=>finishPlanTransferIntent(state,{...first,requestKey:'different'},true),/身份|意图/);
  assert.deepEqual(state,before);
  finishPlanTransferIntent(state,first,false);assert.equal(state.syncedPaths,undefined);
  assert.deepEqual(state.pendingTransfers,[second]);
  finishPlanTransferIntent(state,second,true);assert.deepEqual(state.syncedPaths,['work/b']);
  assert.equal(state.pendingTransfers,undefined);
  const malformed={status:'pending',pendingTransfers:null};
  assert.throws(()=>addPlanTransferIntent(malformed,first),/记录无效/);
  assert.equal(malformed.pendingTransfers,null);
});

test('malformed pending transfer state does not expose cleanup candidates',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(ast)==='reviewPlanArtifactCleanup')method=node;ts.forEachChild(node,visit);}visit(ast);
  const context={Array,JSON};vm.createContext(context);
  vm.runInContext(ts.transpile('class Fixture {'+method.getText(ast)+'}; globalThis.Fixture=Fixture;',
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),context);
  const host=new context.Fixture();
  const entry={stalePaths:[{path:'work_dirs/old',directory:true}],destinations:{worker:{status:'pending',pendingTransfers:null}}};
  assert.equal(await host.reviewPlanArtifactCleanup('root',{entry,destinationWorkerId:'worker'},{}),undefined);
  assert.equal(entry.destinations.worker.pendingTransfers,null);
});

test('legacy pending plan records remain unsupported and are not sent',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(ast)==='syncPendingPlanArtifacts')method=node;ts.forEachChild(node,visit);}visit(ast);
  const pending={key:'old',entry:{runId:'historic',destinations:{worker:{status:'pending'}}},destinationWorkerId:'worker'};
  const context={workspaceRoot:()=> 'root',PlanArtifactSync:{pendingPlanSyncs:()=>[pending]},Error};vm.createContext(context);
  vm.runInContext(ts.transpile('class Fixture {'+method.getText(ast)+'}; globalThis.Fixture=Fixture;',
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),context);
  const host=new context.Fixture(),before=structuredClone(pending);
  host.loadPlanSyncLedger=async()=>({});host.workerCodeSyncTargets=()=>assert.fail('old record must not start');
  await assert.rejects(host.syncPendingPlanArtifacts(),/旧 Plan 产物同步记录不支持继续执行/);
  assert.deepEqual(pending,before);
});

test('legacy result records do not rebuild a plan transfer queue',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(ast)==='queueHistoricalPlanArtifactSyncs')method=node;ts.forEachChild(node,visit);}visit(ast);
  const context={Error};vm.createContext(context);
  vm.runInContext(ts.transpile('class Fixture {'+method.getText(ast)+'}; globalThis.Fixture=Fixture;',
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),context);
  const host=new context.Fixture(),registry={plans:{'plan.yaml':{records:[{workerId:'worker'}]}}},before=structuredClone(registry);
  host.updatePlanSyncLedger=()=>assert.fail('legacy input must not write a queue');
  await assert.rejects(host.queueHistoricalPlanArtifactSyncs('root',registry),/不支持重建同步队列/);
  assert.deepEqual(registry,before);
});

test('a settled observation requires the original operation and instance and keeps content unknown',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(ast)==='observePlanArtifactTransfers')method=node;ts.forEachChild(node,visit);}visit(ast);
  const context={Array,JSON};vm.createContext(context);
  vm.runInContext(ts.transpile('class Fixture {'+method.getText(ast)+'}; globalThis.Fixture=Fixture;',
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),context);
  const host=new context.Fixture(),intent={operationId:'op',operationInstanceId:'old',requestKey:'key',paths:['work/a']};
  const ledger={entries:{key:{destinations:{worker:{pendingTransfers:[intent]}}}}};let rows=[];
  host.loadPlanSyncLedger=async()=>ledger;host.updatePlanSyncLedger=async(_root,update)=>update(ledger);
  host.simpleSftpApiCall=async method=>{assert.equal(method,'transfers.list');return {ok:true,settledOperations:rows};};
  await host.observePlanArtifactTransfers('root','key','worker');assert.equal(intent.executorSettledAt,undefined);
  rows=[{operationId:'op',operationInstanceId:'new',requestKey:'key',status:'settled',settledAt:'now'}];
  await host.observePlanArtifactTransfers('root','key','worker');assert.equal(intent.executorSettledAt,undefined);
  rows=[{operationId:'op',operationInstanceId:'old',requestKey:'different',status:'settled',settledAt:'now'}];
  await host.observePlanArtifactTransfers('root','key','worker');assert.equal(intent.executorSettledAt,undefined);
  rows=[{operationId:'op',operationInstanceId:'old',requestKey:'key',status:'settled',settledAt:'now'}];
  await host.observePlanArtifactTransfers('root','key','worker');assert.equal(intent.executorSettledAt,'now');
  assert.equal(ledger.entries.key.destinations.worker.pendingTransfers.length,1);
  assert.equal(ledger.entries.key.destinations.worker.syncedPaths,undefined);
});

test('review records the confirmed request before admission and does not replay it',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(ast)==='reviewPlanArtifactCleanup')method=node;ts.forEachChild(node,visit);}visit(ast);
  assert.ok(method);
  let confirm,execute,entered;const enteredExecute=new Promise(resolve=>{entered=resolve;});
  const preview={token:'token',digest:'digest',node:{kind:'remote'},rows:[{relativePath:'work_dirs/old',directory:true,missing:false,
    absolutePath:'/project/work_dirs/old',isolationAbsolutePath:'/project/work_dirs/old__iso'}]};
  const context={previewConfirmedScopeDeletion:async()=>[preview],loadSyncHolds:async()=>({}),observeMissingScopeRows:async()=>[],
    needsNativeCleanupReview:()=>false,reviewedBackendQueue:()=>{},guardCleanupSftpCall:()=>{},
    scopeInventoryPathAllowed:()=>true,isUnderMachineStatePrefixes:()=>false,
    confirmSyncScopePaths:()=>new Promise(resolve=>{confirm=resolve;}),errorMessage:error=>String(error.message||error),Promise,Map,JSON,Object,Set};
  vm.createContext(context);vm.runInContext(ts.transpile('class Fixture {'+method.getText(ast)+'}; globalThis.Fixture=Fixture;',
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),context);
  const host=new context.Fixture(),destination={id:'worker',host:'host',user:'user',port:22,remotePath:'/project'};
  const entry={stalePaths:[{path:'work_dirs/old',directory:true}],destinations:{worker:{status:'pending'}}};
  const ledger={entries:{key:entry}},item={key:'key',entry,destinationWorkerId:'worker'},calls=[];
  const records=new Map();
  host.context={globalStorageUri:{fsPath:'unused'},globalState:{get:key=>records.get(key),update:async(key,value)=>records.set(key,value)}};
  host.scopeCleanupRecordPrefix=()=> 'scope:';host.captureProjectContext=()=>({root:'root'});host.projectContextIsCurrent=()=>true;
  host.workerCodeSyncTargets=()=>[destination];host.sftpServerOptions=value=>value;
  host.loadPlanSyncLedger=async()=>ledger;host.assertArtifactSyncPathsIdle=()=>{throw Error('unscoped activity must not veto confirmed paths');};host.targetRootGuard=()=>({unknown:false,prefixes:[]});
  host.updatePlanSyncLedger=async(_root,update)=>update(ledger);host.recordActionError=error=>assert.fail(String(error.message));
  host.refreshPlanArtifactCleanup=async()=>{};
  host.completeTrackedScopeCleanup=async(_root,_rpc,batch,_report,humanReviewed)=>{
    assert.equal(humanReviewed,false);assert.equal(entry.destinations.worker.cleanupReview.batches[0].state,'pending');
    calls.push({method:'files.cleanup.confirm'},{method:'files.cleanup.confirm'},{method:'files.cleanup.execute'});
    entered();return new Promise(resolve=>{execute=()=>resolve(batch.rows.map(row=>({relativePath:row.relativePath,state:'completed'})));});
  };
  const review=host.reviewPlanArtifactCleanup('root',item,destination);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,0);
  confirm(true);await review;await enteredExecute;
  assert.deepEqual(calls.map(call=>call.method),['files.cleanup.confirm','files.cleanup.confirm','files.cleanup.execute']);
  await host.reviewPlanArtifactCleanup('root',item,destination);assert.equal(calls.length,3);
  execute();
  await new Promise(resolve=>setImmediate(resolve));
});

test('native review stops unsent members of the same backend after a failed member',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(ast)==='reviewPlanArtifactCleanup')method=node;ts.forEachChild(node,visit);}visit(ast);
  const {reviewedBackendQueue}=require('../../src/features/SyncScopeDelete.ts');
  const rows=['a','b'].map(name=>({token:name,digest:'d'+name,node:{kind:'remote'},rows:[{relativePath:'work_dirs/'+name,
    directory:true,missing:false,absolutePath:'/project/work_dirs/'+name}]}));
  let approve;const calls=[],errors=[];
  const context={previewConfirmedScopeDeletion:async()=>rows,loadSyncHolds:async()=>({}),observeMissingScopeRows:async()=>[],
    needsNativeCleanupReview:()=>true,reviewedBackendQueue,guardCleanupSftpCall:()=>{},scopeInventoryPathAllowed:()=>true,
    isUnderMachineStatePrefixes:()=>false,errorMessage:error=>String(error.message||error),Promise,Map,JSON,Object,Set,
    reviewBranchCleanupBatches:async(_rpc,_rows,_refs,_aliases,_rejected,groups)=>{await new Promise(resolve=>{approve=resolve;});groups([['a','b']]);return true;}};
  vm.createContext(context);vm.runInContext(ts.transpile('class Fixture {'+method.getText(ast)+'}; globalThis.Fixture=Fixture;',
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),context);
  const host=new context.Fixture(),destination={id:'worker',host:'host',user:'user',port:22,remotePath:'/project'};
  const entry={planFile:'PLAN.md',runId:'run',sourceWorkerId:'source',artifactPaths:['reports/new.csv'],directoryPaths:[],
    stalePaths:rows.map(row=>({path:row.rows[0].relativePath,directory:true})),destinations:{worker:{status:'pending'}}};
  const ledger={entries:{key:entry}},records=new Map();
  host.context={globalStorageUri:{fsPath:'unused'},globalState:{get:key=>records.get(key),update:async(key,value)=>records.set(key,value)}};
  host.scopeCleanupRecordPrefix=()=> 'scope:';host.captureProjectContext=()=>({root:'root'});host.projectContextIsCurrent=()=>true;
  host.workerCodeSyncTargets=()=>[destination];host.sftpServerOptions=value=>value;host.loadPlanSyncLedger=async()=>ledger;
  host.updatePlanSyncLedger=async(_root,update)=>update(ledger);host.assertArtifactSyncPathsIdle=()=>{};
  host.targetRootGuard=()=>({unknown:false,prefixes:[]});host.recordActionError=error=>errors.push(error);
  host.completeTrackedScopeCleanup=async(_root,_rpc,batch,_report,humanReviewed)=>{
    assert.equal(humanReviewed,true);calls.push(batch.token);
    records.set('scope:'+batch.token,{state:'unknown'});
    return [{relativePath:batch.rows[0].relativePath,state:'failed',error:'executor unknown'}];
  };
  const review=host.reviewPlanArtifactCleanup('root',{key:'key',entry,destinationWorkerId:'worker'},destination);
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls,[]);approve();await review;
  await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['a']);assert.equal(entry.destinations.worker.cleanupReview.batches[0].state,'unknown');
  assert.equal(entry.destinations.worker.cleanupReview.batches[1].state,'failed');
  assert.equal(entry.destinations.worker.cleanupReview.batches[1].notStarted,true);assert.ok(errors.length);
});

test('a cleanup token becomes complete only after its batch reports a finished receipt',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let method;function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(ast)==='refreshPlanArtifactCleanup')method=node;ts.forEachChild(node,visit);}visit(ast);
  assert.ok(method);let response, present=false;const context={Promise,errorMessage:error=>error.message,isDeepStrictEqual:require('node:util').isDeepStrictEqual,
    endedCleanup:(status,node)=>status.batchExecuting===false && node.kind==='remote' && status.batchExecutorFailed?.endProof==='remote_window_exit' && Number.isInteger(status.batchExecutorFailed.exitCode),
    observeMissingScopeRows:async(_rpc,batch)=>batch.rows.map(row=>({relativePath:row.relativePath,state:present?'failed':'completed',...(present==='changed'?{observedPresent:true}:{})})),
    guardCleanupSftpCall:async()=>response};vm.createContext(context);
  vm.runInContext(ts.transpile('class Fixture {'+method.getText(ast)+'}; globalThis.Fixture=Fixture;',
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}),context);
  const host=new context.Fixture(),batch={token:'token',digest:'digest',paths:['work_dirs/old'],indexes:[0],state:'pending'};
  const ledger={entries:{key:{destinations:{worker:{cleanupReview:{batches:[batch]}}}}}};
  const saved={token:'token',digest:'digest',kind:'remote',sshBinding:{alias:'host',requestedUser:'user',requestedPort:22},requestedRoot:'/project',rootIdentity:{path:'/project'},indexes:[0],rows:[{relativePath:'work_dirs/old',type:'directory'}]};
  const records=new Map([['scope:token',saved]]);host.context={globalState:{get:key=>records.get(key),update:async(key,value)=>records.set(key,value)}};
  host.scopeCleanupRecordPrefix=()=> 'scope:';host.workerCodeSyncTargets=()=>[{id:'worker',host:'host',user:'user',port:22,remotePath:'/project'}];host.sftpServerOptions=value=>value;
  host.captureProjectContext=()=>({root:'root'});host.projectContextIsCurrent=()=>true;host.reportScopeCleanupFailure=()=>'';
  response={token:'token',digest:'digest',rootIdentity:saved.rootIdentity,batchExecuting:true,states:['completed']};
  host.loadPlanSyncLedger=async()=>ledger;
  host.updatePlanSyncLedger=async(_root,update)=>update(ledger);host.postState=()=>{};
  await host.refreshPlanArtifactCleanup('root','key','worker');assert.equal(batch.state,'pending');
  response={token:'token',digest:'digest',rootIdentity:saved.rootIdentity,states:['completed']};
  await host.refreshPlanArtifactCleanup('root','key','worker');assert.equal(batch.state,'pending');
  response={token:'token',digest:'digest',rootIdentity:saved.rootIdentity,batchExecuting:false,states:['completed']};
  await host.refreshPlanArtifactCleanup('root','key','worker');assert.equal(batch.state,'pending');
  response={token:'token',digest:'digest',rootIdentity:{path:'/other'},batchExecuting:false,finalized:true,operationId:'op',
    completionProof:{operationId:'op',phase:'inactive',verifiedBy:'active_absence'}};
  await host.refreshPlanArtifactCleanup('root','key','worker');assert.equal(batch.state,'pending');
  response={token:'token',digest:'digest',rootIdentity:saved.rootIdentity,batchExecuting:false,finalized:true,operationId:'op',
    completionProof:{operationId:'op',phase:'inactive',verifiedBy:'active_absence'},batchExecutorFailed:{code:'FAILED',exitCode:7,endProof:'remote_window_exit'}};
  present=true;await host.refreshPlanArtifactCleanup('root','key','worker');assert.equal(batch.state,'pending');
  present=false;
  const failures=[];host.recordActionError=error=>failures.push(error);
  host.updatePlanSyncLedger=async()=>{throw Error('disk full')};
  await assert.rejects(host.refreshPlanArtifactCleanup('root','key','worker'),/disk full/);
  assert.equal(records.get('scope:token'),saved);assert.equal(batch.state,'pending');assert.match(failures[0].message,/disk full/);
  host.updatePlanSyncLedger=async(_root,update)=>update(ledger);
  await host.refreshPlanArtifactCleanup('root','key','worker');assert.equal(batch.state,'failed');
  assert.equal(batch.executorFailure.exitCode,7);assert.equal(batch.paths,undefined);assert.equal(batch.indexes,undefined);
  Object.assign(batch,{state:'pending',paths:['work_dirs/old'],indexes:[0]});records.set('scope:token',saved);present='changed';
  await host.refreshPlanArtifactCleanup('root','key','worker');assert.equal(batch.state,'failed');assert.match(batch.error,/重新预览/);
});
