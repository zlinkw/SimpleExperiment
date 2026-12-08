const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const {PlanCleanup}=require('../../src/features/PlanCleanup.ts');
const {executeEmptyParents}=require('../../src/features/IsolationEmptyParents.ts');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('PLAN cleanup requires native review for every confirmed-path batch',()=>{
  const service=new PlanCleanup({storageRoot:'unused',forceBranchHumanReview:false,branchHumanReview:async()=>[]});
  const row=token=>({disposition:'delete',backendToken:token});
  const preview={action:'delete',scope:{authorizationMode:'confirmed_paths'},rows:[row('a')]};
  assert.equal(service.needsNativeReview(preview),true);
  preview.rows.push(row('a'));assert.equal(service.needsNativeReview(preview),true);
  preview.rows.push(row('b'));assert.equal(service.needsNativeReview(preview),true);
});

test('empty parent requests start independently and report accepted and unknown separately',async()=>{
  const node={id:'worker',kind:'remote',root:'/project'},entered=[];
  let finish, fail;
  const ports={sftp:async(_method,{token})=>{entered.push(token);return new Promise((resolve,reject)=>{
    if(token==='a')finish=resolve;else fail=reject;
  });}};
  const pending=executeEmptyParents(ports,['a','b'].map(token=>({token,digest:'d',operationId:'op-'+token,node,confirmations:2})));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(entered,['a','b']);
  finish({state:'accepted',token:'a',operationId:'op-a'});fail(Error('connection lost'));
  const result=await pending;
  assert.equal(result[0].state,'accepted');assert.equal(result[1].state,'unknown');
  assert.match(result[1].error,/connection lost/);
});

test('one delayed cleanup admission does not prevent an independent batch from starting',async()=>{
  let releaseFirst,startedSecond;const secondStarted=new Promise(resolve=>{startedSecond=resolve;});
  const statuses=new Map(),issued=[];
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method,params)=>{
    if(method==='files.cleanup.status'){
      const count=(statuses.get(params.token)||0)+1;statuses.set(params.token,count);
      return {token:params.token,digest:'d',rootIdentity:{path:'/project'},states:[count===1?'pending':'unknown'],batchExecuting:count>1,
        observations:[{state:count===1?'pending':'unknown'}]};
    }
    assert.equal(method,'files.cleanup.execute');issued.push(params.token);
    if(params.token==='first')return new Promise(resolve=>{releaseFirst=resolve;});
    startedSecond();return {state:'accepted'};
  }});
  service.save=async()=>{};
  const rows=['first','second'].map(token=>({id:token,disposition:'delete',rootIdentity:{path:'/project'},backendToken:token,backendDigest:'d',backendIndex:0}));
  const operation={id:'op',state:'running',targets:{first:{state:'pending'},second:{state:'pending'}},preview:{action:'delete',rows}};
  const work=service.executeConfirmedFastBatches(operation);
  await secondStarted;assert.deepEqual(issued.sort(),['first','second']);
  releaseFirst({state:'accepted'});await work;
  assert.equal(operation.targets.first.error,'CLEANUP_EXECUTOR_OUTCOME_UNKNOWN');
  assert.equal(operation.targets.second.error,'CLEANUP_EXECUTOR_OUTCOME_UNKNOWN');
});

test('independent cleanup batch status queries enter while another query is pending',async()=>{
  let release,secondEntered=false;
  const held=new Promise(resolve=>{release=resolve;});
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(_method,{token})=>{
    if(token==='first')await held; else secondEntered=true;
    return {token,rootIdentity:{path:'/project'},batchExecuting:false,states:['pending'],observations:[{state:'pending'}]};
  }});
  const rows=['first','second'].map(token=>({id:token,rootIdentity:{path:'/project'},backendToken:token,backendIndex:0}));
  const operation={state:'running',pendingNodes:[],targets:{first:{state:'executing'},second:{state:'executing'}},
    preview:{action:'delete',scope:{authorizationMode:'confirmed_paths'},rows}};
  const query=service.observeManaged(operation);
  try { await new Promise(resolve=>setImmediate(resolve));assert.equal(secondEntered,true); }
  finally { release();await query; }
  assert.equal(operation.state,'partial');
  const failing=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(_method,{token})=>{throw Error('offline-'+token);}});
  const result=await failing.observeManaged(structuredClone(operation));
  assert.match(result.error,/offline-first/);assert.match(result.error,/offline-second/);
  const wrong=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async()=>({token:'foreign',batchExecuting:false,states:['completed']})});
  const unverified=await wrong.observeManaged(structuredClone(operation));
  assert.equal(unverified.state,'partial');assert.notEqual(unverified.targets.first.state,'completed');
  assert.match(unverified.error,/身份或目标列表未核实/);
  const stale=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(_method,{token})=>({token,statusQueryError:'offline',states:['completed']})});
  const unknown=await stale.observeManaged(structuredClone(operation));
  assert.equal(unknown.state,'partial');assert.notEqual(unknown.targets.first.state,'completed');
  const prior=structuredClone(operation);prior.targets.first={state:'completed',receipt:{source:'active_query',verifiedBy:'isolation_tree_removed'}};
  const staleResult=await stale.observeManaged(prior);
  assert.equal(staleResult.targets.first.state,'pending');
  assert.deepEqual(staleResult.targets.first.receipt,prior.targets.first.receipt,'本轮未知保留旧回执，不能代替主动查询');
  const missingExecutor=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(_method,{token})=>({token,states:['completed']})});
  assert.notEqual((await missingExecutor.observeManaged(structuredClone(operation))).targets.first.state,'completed');
});

test('cleanup admission does not adopt an unverified refresh as completion',async()=>{
  for(const refresh of [{token:'other',digest:'d',states:['completed']},{token:'token',digest:'wrong',states:['completed']},{token:'token',digest:'d',statusQueryError:'offline',states:['completed']}] ){
    let reads=0;
    const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method)=>{
      if(method==='files.cleanup.execute')return {state:'accepted'};
      return ++reads===1?{token:'token',digest:'d',rootIdentity:{path:'/project'},states:['pending'],batchExecuting:false}:refresh;
    }});
    service.save=async()=>{};
    const operation={id:'op',state:'running',targets:{a:{state:'pending'}},preview:{action:'delete',rows:[{id:'a',disposition:'delete',rootIdentity:{path:'/project'},backendToken:'token',backendDigest:'d',backendIndex:0}]}};
    await service.executeConfirmedFastBatches(operation);
    assert.notEqual(operation.targets.a.state,'completed');assert.match(operation.error,/身份或查询未核实/);
  }
  for(const initial of [{token:'token',digest:'wrong',states:['pending'],batchExecuting:false},
    {token:'token',digest:'d',states:['pending']}]){
    let executed=false;
    const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method)=>{
      if(method==='files.cleanup.execute')executed=true;
      return initial;
    }});
    const operation={id:'op',state:'running',targets:{a:{state:'pending'}},preview:{action:'delete',rows:[{id:'a',disposition:'delete',backendToken:'token',backendDigest:'d',backendIndex:0}]}};
    await service.executeConfirmedFastBatches(operation);
    assert.equal(executed,false);assert.match(operation.error,/状态未核实/);
  }
});

test('an uncertain submitted batch is never resent when the backend still reports pending',async()=>{
  const issued=[],saved=[];
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method,{token})=>{
    if(method==='files.cleanup.execute') { issued.push(token);throw Error('response lost'); }
    return {token,digest:'d',rootIdentity:{path:'/project'},states:['pending'],batchExecuting:false,observations:[{state:'pending'}]};
  }});
  service.save=async operation=>{saved.push(structuredClone(operation));};
  const rows=['first','second'].map(token=>({id:token,disposition:'delete',rootIdentity:{path:'/project'},backendToken:token,backendDigest:'d',backendIndex:0}));
  const operation={id:'op',state:'running',targets:{first:{state:'pending'},second:{state:'pending'}},preview:{action:'delete',rows:[rows[0]]}};
  await service.executeConfirmedFastBatches(operation);
  assert.deepEqual(issued,['first']);
  assert.equal(saved.find(value=>value.submittedBatches?.first).targets.first.state,'executing');
  const resumed=structuredClone(operation);resumed.preview.rows.push(rows[1]);
  await service.executeConfirmedFastBatches(resumed);
  assert.deepEqual(issued,['first','second']);
  assert.match(resumed.error,/此前请求的执行状态尚未确认/);
});

test('a batch known not to have been sent remains eligible for a later attempt',async()=>{
  let calls=0;
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method,{token})=>{
    if(method==='files.cleanup.execute') { calls++;throw Object.assign(Error('not sent'),{sftpNotStarted:true}); }
    return {token,digest:'d',rootIdentity:{path:'/project'},states:['pending'],batchExecuting:false,observations:[{state:'pending'}]};
  }});
  service.save=async()=>{};
  const operation={id:'op',state:'running',targets:{a:{state:'pending'}},preview:{action:'delete',rows:[{id:'a',disposition:'delete',rootIdentity:{path:'/project'},backendToken:'token',backendDigest:'d',backendIndex:0}]}};
  await service.executeConfirmedFastBatches(operation);
  assert.equal(operation.submittedBatches.token,undefined);
  await service.executeConfirmedFastBatches(operation);
  assert.equal(calls,2);
});

test('an observed running batch cannot be resent after its state becomes pending',async()=>{
  let running=true,calls=0;
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method,{token})=>{
    if(method==='files.cleanup.execute') { calls++;return {state:'accepted'}; }
    return {token,digest:'d',rootIdentity:{path:'/project'},states:[running?'executing':'pending'],batchExecuting:running};
  }});
  service.save=async()=>{};
  const operation={id:'op',state:'running',targets:{a:{state:'pending'}},preview:{action:'delete',rows:[{id:'a',disposition:'delete',rootIdentity:{path:'/project'},backendToken:'token',backendDigest:'d',backendIndex:0}]}};
  await service.executeConfirmedFastBatches(operation);
  running=false;
  await service.executeConfirmedFastBatches(operation);
  assert.equal(calls,0);assert.match(operation.error,/此前请求的执行状态尚未确认/);
});

test('a previously excluded review row is never submitted even if an old record contains it',async()=>{
  const issued=[];
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method,{token})=>{
    if(method==='files.cleanup.execute') { issued.push(token);return {state:'accepted'}; }
    return {token,digest:'d',rootIdentity:{path:'/project'},states:['pending'],batchExecuting:false};
  }});
  service.save=async()=>{};
  const rows=['approved','excluded'].map(id=>({id,disposition:id==='approved'?'delete':'unverified',rootIdentity:{path:'/project'},backendToken:id,backendDigest:'d',backendIndex:0}));
  const operation={id:'op',state:'running',targets:{approved:{state:'pending'},excluded:{state:'pending'}},preview:{action:'delete',rows}};
  await service.executeConfirmedFastBatches(operation);
  assert.deepEqual(issued,['approved']);
});

test('status observation does not overwrite the active dispatcher record',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cleanup-active-status-')),id='f'.repeat(48);
  const operation={id,state:'running',executionRequestedAt:'now',pendingNodes:[],targets:{},
    preview:{action:'delete',rows:[],scope:{observationMode:'managed_tmux'}}};
  const file=path.join(root,id+'.json'),before=JSON.stringify(operation);fs.writeFileSync(file,before,'utf8');
  let indexed=0;
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:root,sftp:async()=>{},updateIndexes:async()=>{indexed++;}});
  service.busy.add(id);service.observeManaged=async value=>({...value,state:'completed'});
  const result=await service.status(id);
  assert.equal(result.state,'partial');assert.equal(indexed,0);assert.equal(fs.readFileSync(file,'utf8'),before);
});

test('accepted restore remains running until the backend proves completion',async()=>{
  const operation={id:'op',state:'pending',pendingNodes:[],targets:{a:{state:'pending'}},preview:{action:'restore',confirmations:1,
    scope:{},rows:[{id:'a',backendToken:'token',backendDigest:'digest',backendIndex:0,disposition:'restore'}]}};
  let indexed=0,saved;
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async method=>{
    assert.equal(method,'files.cleanup.execute');return {ok:true,state:'accepted',operationId:'remote-op'};
  },updateIndexes:async()=>{indexed++;}});
  service.status=async()=>structuredClone(operation);
  service.save=async value=>{saved=structuredClone(value);};
  service.revalidate=async()=>{};service.assertReconfirmedTargets=async()=>{};
  const result=await service.execute('op');
  assert.equal(result.state,'running');assert.equal(result.targets.a.state,'executing');
  assert.equal(saved.targets.a.state,'executing');assert.equal(indexed,0);
});

test('absent files cannot mark a still-running deletion batch complete',async()=>{
  const row={id:'a',node:{kind:'remote'},rootIdentity:{path:'/project'},backendToken:'token',backendIndex:0},snapshot={token:'token',rootIdentity:{path:'/project'},batchExecuting:true,
    observations:[{state:'completed',status:'gone'}],states:['unknown']};
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async()=>structuredClone(snapshot)});
  const makeOperation=()=>({state:'running',pendingNodes:[],targets:{a:{state:'executing'}},
    preview:{action:'delete',scope:{authorizationMode:'confirmed_paths'},rows:[row]}});
  const applied=makeOperation();service.applyBatchObservations(applied,[row],snapshot);
  assert.equal(applied.targets.a.error,'CLEANUP_EXECUTOR_OUTCOME_UNKNOWN');
  const observed=await service.observeManaged(makeOperation());
  assert.notEqual(observed.state,'completed');assert.equal(observed.targets.a.error,'CLEANUP_EXECUTOR_OUTCOME_UNKNOWN');
  snapshot.batchExecuting=false;snapshot.batchExecutorFailed={code:'DENIED',message:'fixture refusal',exitCode:1,endProof:'remote_window_exit'};snapshot.observations=[{state:'unknown',status:'missing'}];
  const failed=makeOperation();service.applyBatchObservations(failed,[row],snapshot);
  assert.equal(failed.targets.a.error,'DENIED');
  assert.equal(failed.targets.a.executorStopped,true);
  assert.equal((await service.observeManaged(makeOperation())).targets.a.error,'DENIED');
  snapshot.observations=[{state:'completed',status:'gone'}];
  const absent=makeOperation();service.applyBatchObservations(absent,[row],snapshot);assert.equal(absent.targets.a.state,'completed');
  assert.equal((await service.observeManaged(makeOperation())).targets.a.state,'completed');
  delete snapshot.batchExecuting;delete snapshot.batchExecutorFailed;
  const noExit=makeOperation();service.applyBatchObservations(noExit,[row],snapshot);
  assert.notEqual(noExit.targets.a.state,'completed');
  snapshot.batchExecuting=false;
  assert.equal((await service.observeManaged(makeOperation())).targets.a.state,'completed');
});

test('deletion status checks the backend executor before treating absence as completion',async()=>{
  const node={id:'worker',kind:'remote',root:'/project'},row={id:'a',nodeId:'worker',node,relativePath:'out',type:'directory',
    disposition:'delete',rootIdentity:{path:'/project'},backendToken:'token',backendDigest:'digest',backendIndex:0};
  let failed=false,absent=false,digest='digest';const ports={storageRoot:'unused',sftp:async(method,params)=>{
    if(method==='files.cleanup.status')return {token:'token',digest,operationId:'executor-op',rootIdentity:{path:'/project'},batchExecuting:!failed,...(failed?{batchExecutorFailed:{code:'DENIED',exitCode:1,endProof:'remote_window_exit'}}:{}),observations:[{state:absent?'completed':'unknown'}]};
    if(method==='files.cleanup.observeBatch')return {ok:true,rootIdentity:{path:'/project'},observationId:params.observationId,capabilities:{batchCleanupObservation:1},
      observations:[{key:'a',relativePath:'out',type:'directory',status:absent?'gone':'present',executorsChecked:true,executors:[]}]};
    assert.fail(method);
  }};
  const service=new PlanCleanup({...ports,ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease}),operation={id:'op',state:'running',executionRequestedAt:'now',pendingNodes:[],targets:{a:{state:'executing'}},
    preview:{action:'delete',scope:{authorizationMode:'confirmed_paths',nodes:[node]},rows:[row]}};
  const result=await service.observeDeletion(operation,service.newObservationRound());
  assert.notEqual(result.state,'completed');assert.equal(result.targets.a.error,'CLEANUP_EXECUTOR_OUTCOME_UNKNOWN');
  failed=true;const next=await service.observeDeletion(operation,service.newObservationRound());
  assert.notEqual(next.state,'completed');assert.equal(next.executionOutcome,'failed');
  assert.equal(next.executionFailures.token.failure.exitCode,1);
  absent=true;const resolved=await service.observeDeletion(operation,service.newObservationRound());
  assert.equal(resolved.targets.a.state,'completed');assert.equal(resolved.targets.a.receipt.verifiedBy,'path_absence');
  digest='wrong';const unverified=structuredClone(operation);unverified.targets.a={state:'executing'};
  const mismatch=await service.observeDeletion(unverified,service.newObservationRound());
  assert.notEqual(mismatch.targets.a.state,'completed');assert.equal(mismatch.targets.a.error,'CLEANUP_EXECUTOR_QUERY_UNVERIFIED');
});

test('observing an excluded path as absent does not add it to the authorized targets',async()=>{
  const node={id:'worker',kind:'remote',root:'/project'};
  const row={id:'excluded',nodeId:'worker',node,relativePath:'out',type:'directory',disposition:'unverified',backendToken:'token',backendIndex:0};
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method,params)=>{
    assert.equal(method,'files.cleanup.observeBatch');
    return {ok:true,observationId:params.observationId,capabilities:{batchCleanupObservation:1},
      observations:[{key:'excluded',relativePath:'out',type:'directory',status:'gone',executorsChecked:true,executors:[]}]};
  }});
  const operation={id:'op',state:'partial',pendingNodes:['worker'],targets:{},
    preview:{action:'delete',scope:{authorizationMode:'confirmed_paths',nodes:[node]},rows:[row]}};
  await service.observeDeletion(operation,service.newObservationRound());
  assert.equal(operation.targets.excluded,undefined);
  assert.deepEqual(operation.pendingNodes,[],'已排除目标不保留待执行节点');
});

test('completed cleanup retries backend finalization without retaining finished paths',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cleanup-finalization-')),id='e'.repeat(48),identity={path:'/project',inode:'1'};
  let fail=true,calls=0;
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:root,sftp:async(method,params)=>{
    if(method==='files.cleanup.observeBatch')return {ok:true,observationId:params.observationId,rootIdentity:identity,capabilities:{batchCleanupObservation:1},
      observations:[{key:'a',relativePath:'out',type:'directory',status:'gone',executorsChecked:true,executors:[]}]};
    if(method==='files.cleanup.status'&&!params.finalizeCompleted)return {token:'token',digest:'digest',rootIdentity:identity,operationId:'op',batchExecuting:false,notStarted:true};
    assert.equal(method,'files.cleanup.status');assert.equal(params.finalizeCompleted,true);calls++;
    if(fail)throw Error('offline');
    return {token:'token',digest:'digest',rootIdentity:identity,operationId:'op',finalized:true,batchExecuting:false,notStarted:true,
      completionProof:{operationId:'op',phase:'inactive',verifiedBy:'active_absence'}};
  },updateIndexes:async()=>{}});
  const operation={id,state:'partial',executionRequestedAt:'now',pendingNodes:[],targets:{a:{state:'completed'}},preview:{action:'delete',confirmations:2,
    scope:{authorizationMode:'confirmed_paths',nodes:[],candidates:[],blockers:[]},blockers:[],rows:[{id:'a',disposition:'delete',
      node:{id:'worker',kind:'remote',root:'/project'},nodeId:'worker',type:'directory',backendIndex:0,backendToken:'token',backendDigest:'digest',rootIdentity:identity,relativePath:'out'}]}};
  await service.save(operation);
  const file=path.join(root,id+'.json');
  const first=await service.status(id);assert.match(first.finalizationError,/offline/);
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).preview.rows[0].relativePath,'out');
  fail=false;await service.status(id);
  const done=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.deepEqual(done.preview.rows,[]);assert.deepEqual(done.targets,{});
  assert.equal(done.executionNotStarted,true);
  assert.deepEqual(done.pendingBackendFinalizations,[]);assert.equal(done.finalizationError,undefined);
  await service.status(id);assert.equal(calls,2);
});

test('a finalized backend is rechecked against the original paths after restart',async()=>{
  const identity={path:'/project'},node={id:'worker',kind:'remote',root:'/project'};
  const row={id:'a',nodeId:'worker',node,relativePath:'out',type:'directory',disposition:'delete',
    backendToken:'token',backendDigest:'digest',backendIndex:0,rootIdentity:identity};
  let present=false,notStarted=false;
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:'unused',sftp:async(method,params)=>{
    if(method==='files.cleanup.status')return {token:'token',digest:'digest',operationId:'op',rootIdentity:identity,
      finalized:true,batchExecuting:false,...(notStarted?{notStarted:true,completionProof:{operationId:'op',phase:'inactive',verifiedBy:'active_absence'}}
        :{batchReceipt:{operationId:'op',action:'delete-fast',phase:'completed',exitCode:0}})};
    assert.equal(method,'files.cleanup.observeBatch');assert.equal(params.targets[0].backendToken,'token');
    return {ok:true,observationId:params.observationId,rootIdentity:identity,capabilities:{batchCleanupObservation:1},
      observations:[{key:'a',relativePath:'out',type:'directory',status:present?'present':'gone',executorsChecked:true,executors:[]}]};
  }});
  const make=()=>({id:'op',state:'running',executionRequestedAt:'now',pendingNodes:[],targets:{a:{state:'executing'}},
    preview:{action:'delete',scope:{authorizationMode:'confirmed_paths',nodes:[node]},rows:[row]}});
  assert.equal((await service.observeDeletion(make(),service.newObservationRound())).state,'completed');
  notStarted=true;const absentWithoutExecution=await service.observeDeletion(make(),service.newObservationRound());
  assert.equal(absentWithoutExecution.state,'completed');assert.equal(absentWithoutExecution.executionNotStarted,true);
  assert.equal(absentWithoutExecution.targets.a.receipt.notStarted,true);
  present=true;assert.notEqual((await service.observeDeletion(make(),service.newObservationRound())).state,'completed');
});

test('parent cleanup status keeps unknown requests and drops only a matching completed identity',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cleanup-parent-status-')),id='f'.repeat(48);
  const node={id:'worker',kind:'remote',root:'/project'},identity={path:'/project'};
  let mode='waiting';
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:root,sftp:async(method,params)=>{
    assert.equal(method,'files.cleanup.status');assert.equal(params.token,'parent');
    if(mode==='offline')throw Error('offline');
    return {token:'parent',digest:'digest',node,rootIdentity:identity,operationId:'op',
      ...(mode==='done'||mode==='release-failed'?{isolationParentsCompleted:true,parentOutcome:'completed',...(mode==='release-failed'?{statusQueryError:'lease release failed'}:{}),parentReceipt:{operationId:'op',action:'prune-isolation-parents',phase:'completed',exitCode:0}}
        :{parentOutcome:'unknown',parentScheduleError:'lost'})};
  }});
  const operation={id,state:'completed',pendingNodes:[],targets:{},autoDeleteState:'accepted',autoDeleteError:'waiting',
    parentCleanupOperations:[{token:'parent',digest:'digest',nodeId:'worker',operationId:'op',targets:[]}],
    preview:{action:'isolate',scope:{nodes:[],candidates:[]},rows:[{node,nodeId:'worker',rootIdentity:identity}]}};
  await service.save(operation);
  let result=await service.status(id);assert.equal(result.parentCleanupOperations[0].state,'unknown');assert.equal(result.parentCleanupOperations[0].error,'lost');
  mode='offline';result=await service.status(id);assert.match(result.parentCleanupOperations[0].error,/offline/);
  mode='release-failed';result=await service.status(id);assert.match(result.parentCleanupOperations[0].error,/lease release failed/);
  mode='done';result=await service.status(id);assert.deepEqual(result.parentCleanupOperations,[]);
  assert.equal(result.autoDeleteError,'waiting','空父目录完成不替代隔离产物删除的独立证据');
});
