"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
require("../_helpers/registerTsRequire");
const {PlanCleanup}=require("../../src/features/PlanCleanup.ts");
const absent=(params)=>({ok:true,observationId:params.observationId,rootIdentity:params.rootIdentity,
 capabilities:{batchCleanupObservation:1},observations:params.targets.map(target=>({...target,status:"gone",executorsChecked:true,executors:[],executorScope:"local_managed_cleanup_and_pending"}))});
function fixture(count=2){
 let current=true,record,calls=[],flipAfterFirst=false,flipAtParent=false;
 const node=i=>({id:"w"+i,kind:"remote",root:"/root",host:"fake",port:22,user:"u"});
 const rows=Array.from({length:count},(_,i)=>({id:"r"+i,node:node(i),disposition:"isolate",backendToken:"token"+i,backendDigest:"digest"+i,
  backendIndex:0,relativePath:"out/"+i,destination:"clean/"+i,type:"directory",isolationReceipt:{renamed:true,sourceMissingAtMove:true,registered:true}}));
 record={id:"operation",preview:{action:"isolate",autoDeleteCapability:1,rows},targets:Object.fromEntries(rows.map(row=>[row.id,{state:"completed"}]))};
 const parents=rows.map(row=>({token:"parent-"+row.node.id,digest:"parent-digest",node:row.node,sourceIsolationTokens:[row.backendToken],confirmations:2,confirmationPaths:[],targets:[],confirmationTargets:[]}));
 const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:"unused",sftp:async(method,params,guard)=>{guard?.();calls.push({method,token:params.token});
  if(method==="files.cleanup.isolatedMaintenanceDelete"){if(flipAfterFirst&&calls.length===1)current=false;return {state:"accepted",operationId:"accepted"};}
  return {state:"completed",receipt:{emptyDirectoriesRemoved:0}};},currentNode:async id=>{if(flipAtParent)current=false;return rows.find(row=>row.node.id===id).node;}});
 service.status=async()=>structuredClone(record);service.save=async value=>{record=structuredClone(value);};
 return {service,parents,calls,guard:()=>{if(!current)throw Error("context changed");},setCurrent:value=>{current=value;},
  flipAfterFirst:()=>{flipAfterFirst=true;},flipAtParent:()=>{flipAtParent=true;},clearParentFlip:()=>{flipAtParent=false;},get record(){return record;}};
}
test("permanent deletion requires the native review bridge even for one batch",async()=>{
 const service=new PlanCleanup({storageRoot:"unused",sftp:async()=>{throw Error("unexpected RPC");}});
 assert.equal(service.needsNativeReview({action:"delete",scope:{authorizationMode:"confirmed_paths"},rows:[]}),true);
 await assert.rejects(service.reviewEmptyParentCleanup([]),error=>error.apiData?.code==="HUMAN_REVIEW_REQUIRED");
});
test("accepted groups persist while unsent groups remain available under their original token",async()=>{
 const f=fixture();f.flipAfterFirst();
 for(const row of f.record.preview.rows){row.rootIdentity={path:"/root"};row.node.sshBinding={hostname:"fake"};}
 for(const parent of f.parents)parent.nativeBackendGroup="same";
 await assert.rejects(f.service.autoDeleteIsolated("operation",f.parents,f.guard),/context changed/);
 assert.equal(f.calls.length,1);assert.equal(f.record.autoDeleteGroups[0].state,"accepted");assert.equal(f.record.autoDeleteState,undefined);
 f.setCurrent(true);const first=f.record.preview.rows[0];
 f.service.ports.sftp=async(method,params)=>{f.calls.push({method,token:params.token});
  if(method==="files.cleanup.status")return {token:"token0",digest:"digest0",operationId:"accepted",node:first.node,rootIdentity:first.rootIdentity,
   isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"accepted",verifiedBy:"active_absence",executorExitCode:0}};
  if(method==="files.cleanup.observeBatch")return absent(params);
  if(method==="files.cleanup.isolatedMaintenanceDelete")return {state:"accepted",operationId:"accepted-token1"};
  throw Error("unexpected RPC");};
 const outcome=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(outcome.state,"accepted");assert.equal(f.calls.filter(call=>call.method==="files.cleanup.isolatedMaintenanceDelete").length,2);
 assert.deepEqual(f.calls.filter(call=>call.method==="files.cleanup.isolatedMaintenanceDelete").map(call=>call.token),["token0","token1"]);
});
test("accepted child cleanup records parent identity without sending it early",async()=>{
 const f=fixture(1);f.parents[0].targets=[{absolutePath:"/root/clean",type:"directory"}];const result=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(result.state,"unknown");assert.match(result.message,/用户继续处理/);
 assert.deepEqual(f.calls.map(call=>call.method),["files.cleanup.isolatedMaintenanceDelete"]);
 assert.deepEqual(JSON.parse(JSON.stringify(f.record.parentCleanupOperations)),[{token:"parent-w0",digest:"parent-digest",nodeId:"w0",targets:f.parents[0].targets,sourceIsolationTokens:["token0"],state:"waiting"}]);
});
test("a changed context during parent lookup prevents the unsent parent request",async()=>{
 const f=fixture(1),node=f.record.preview.rows[0].node,rootIdentity={path:"/root"};
 const operation={id:"operation",preview:{rows:[{node,rootIdentity,disposition:"isolate",backendToken:"token0"}]},
  autoDeleteGroups:[{token:"token0",nodeId:"w0",state:"accepted",targetsAbsent:true}],
  parentCleanupOperations:[{token:"parent-w0",digest:"parent-digest",operationId:"op",nodeId:"w0",state:"waiting",
   nativeBackendGroup:"backend",sourceIsolationTokens:["token0"],targets:[{absolutePath:"/root/clean",type:"directory"}]}]};
 f.flipAtParent();
 await assert.rejects(f.service.continueReviewedParents(operation,f.guard),/context changed/);
 assert.deepEqual(f.calls,[]);assert.equal(operation.parentCleanupOperations[0].state,"waiting");
});
test("explicit continuation sends only a never submitted parent after all source exits",async()=>{
 const node={id:"w",kind:"local",root:"/root"},rootIdentity={path:"/root"},calls=[];
 const operation={preview:{rows:[{node,rootIdentity,disposition:"isolate",backendToken:"source"}]},
  autoDeleteGroups:[{token:"source",nodeId:"w",state:"accepted",targetsAbsent:true}],
  parentCleanupOperations:[{token:"parent",digest:"digest",operationId:"op",nodeId:"w",state:"waiting",
   sourceIsolationTokens:["source"],nativeBackendGroup:"backend",targets:[{absolutePath:"/root/clean",type:"directory"}]}]};
 let reviewed=true;
 const service=new PlanCleanup({storageRoot:"unused",sftp:async(method,params)=>{
  calls.push(method);if(method==="files.cleanup.status")return {token:"parent",digest:"digest",operationId:"op",node,rootIdentity};
  assert.equal(method,"files.cleanup.execute");if(!reviewed)throw Error("HUMAN_REVIEW_REQUIRED");return {state:"accepted",token:"parent",operationId:"op"};
 }});service.save=async()=>{};
 operation.autoDeleteGroups[0].targetsAbsent=false;await service.continueReviewedParents(operation);assert.deepEqual(calls,[]);
 operation.autoDeleteGroups[0].targetsAbsent=true;
 operation.parentCleanupOperations.push({...operation.parentCleanupOperations[0],token:"later",state:"unknown"});
 await service.continueReviewedParents(operation);assert.deepEqual(calls,[]);
 operation.parentCleanupOperations.pop();
 operation.autoDeleteGroups[0].targetsAbsent=true;await service.continueReviewedParents(operation);
 assert.deepEqual(calls,["files.cleanup.status","files.cleanup.execute"]);assert.equal(operation.parentCleanupOperations[0].state,"accepted");
 await service.continueReviewedParents(operation);assert.equal(calls.length,2);
 operation.parentCleanupOperations[0].state="waiting";reviewed=false;await service.continueReviewedParents(operation);
 assert.equal(operation.parentCleanupOperations[0].state,"unknown");await service.continueReviewedParents(operation);assert.equal(calls.length,4);
  operation.parentCleanupOperations[0].state="waiting";
  service.ports.sftp=async(method)=>method==="files.cleanup.status"?{token:"parent",digest:"digest",operationId:"op",node,rootIdentity}
    :Promise.reject(Object.assign(Error("review expired"),{apiData:{code:"PREVIEW_EXPIRED",notStarted:true}}));
  await service.continueReviewedParents(operation);assert.equal(operation.parentCleanupOperations[0].state,"review_required");
});
test("each submission is fenced before send without dropping earlier group state",async()=>{
 const f=fixture();let calls=0;
 f.service.ports.sftp=async(method,params)=>{
  assert.equal(method,"files.cleanup.isolatedMaintenanceDelete");
  const rows=f.record.autoDeleteGroups;
  assert.equal(rows.find(row=>row.token===params.token).state,"unknown");
  if(calls++) assert.ok(["unknown","accepted"].includes(rows.find(row=>row.token==="token0").state));
  return {state:"accepted",operationId:"accepted-"+params.token};
 };
 const result=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(result.state,"accepted");assert.equal(calls,2);
 assert.deepEqual(f.record.autoDeleteGroups.map(row=>row.state),["accepted","accepted"]);
});
test("cancellation after the local intent prevents an unsent isolation request",async()=>{
 const f=fixture(1),save=f.service.save;
 f.service.save=async operation=>{await save(operation);if(operation.autoDeleteGroups?.some(group=>group.state==="unknown"))f.service.cancelled.add("operation");};
 const result=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(f.calls.length,0);assert.equal(result.state,"failed");assert.match(result.message,/已取消/);
});
test("a recorded failed group does not suppress an independent unsent group",async()=>{
 const f=fixture();const sent=[];
 f.service.ports.sftp=async(method,params)=>{
  sent.push(params.token);
  if(params.token==="token0")return {state:"failed",reason:"refused"};
  return {state:"accepted",operationId:"accepted-token1"};
 };
 const result=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(result.state,"unknown");assert.deepEqual(sent,["token0","token1"]);
 assert.deepEqual(f.record.autoDeleteGroups.map(group=>group.state),["failed","accepted"]);
});
test("a proven pre-send refusal preserves its fence while independent groups continue",async()=>{
 const f=fixture();const sent=[];
 f.service.ports.sftp=async(method,params)=>{sent.push(params.token);
  if(params.token==="token0")throw Object.assign(Error("review changed"),{sftpNotStarted:true});
  return {state:"accepted",operationId:"accepted-token1"};};
 const result=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(result.state,"unknown");assert.deepEqual(sent,["token0","token1"]);
 assert.deepEqual(f.record.autoDeleteGroups.map(group=>group.state),["failed","accepted"]);
 await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.deepEqual(sent,["token0","token1"]);
});
test("an unreviewed group is never sent while another reviewed group proceeds",async()=>{
 const f=fixture();
 const result=await f.service.autoDeleteIsolated("operation",[f.parents[1]],f.guard);
 assert.equal(result.state,"unknown");
 assert.deepEqual(f.calls.filter(call=>call.method==="files.cleanup.isolatedMaintenanceDelete").map(call=>call.token),["token1"]);
 assert.deepEqual(f.record.autoDeleteGroups.map(group=>group.state),["failed","accepted"]);
 assert.match(f.record.autoDeleteGroups[0].error,/没有匹配的两次路径确认/);
});
test("old isolation state and receipts do not authorize or veto a newly reviewed exact target",async()=>{
 for(const reviewed of [false,true]){
  const f=fixture(1),row=f.record.preview.rows[0];
  delete f.record.preview.autoDeleteCapability;delete row.isolationReceipt;
  f.record.targets[row.id]={state:"pending"};f.record.continuedBy="old-operation";
  const result=await f.service.autoDeleteIsolated("operation",reviewed?f.parents:[],f.guard);
  assert.equal(result.state,reviewed?"accepted":"failed");
  assert.equal(f.calls.filter(call=>call.method==="files.cleanup.isolatedMaintenanceDelete").length,reviewed?1:0);
 }
});
test("isolation delete preview uses current executor evidence instead of old isolation state",async()=>{
 for(const live of [false,true]){
  const node={id:"w",kind:"remote",root:"/root",host:"fake",port:22,user:"u"},rootIdentity={path:"/root"};
  const destination="clean_dir/job-"+"a".repeat(48)+"/out";
  const source={id:"row",node,nodeId:"w",disposition:"isolate",relativePath:"out",destination,type:"directory",evidence:[],rootIdentity};
  const operation={id:"op",executionRequestedAt:"old",preview:{action:"isolate",scope:{},rows:[source]},targets:{row:{state:"pending"}}};
  const calls=[];const service=new PlanCleanup({storageRoot:"unused",validateNewIsolationReview:async()=>{},sftp:async(method,params)=>{
   calls.push(method);
   if(method==="files.cleanup.inspect")return {ok:true,rootIdentity,executorsChecked:true,executors:live?[{kind:"running"}]:[]};
   if(method==="files.cleanup.preview"){assert.equal(params.isolationSource,undefined);return {token:"token",digest:"digest",rootIdentity,node,
    safety:{registeredIsolationDeletion:1,subtreeSingleWriter:1,confirmedPathDeletion:1,entryIdentityBind:1,batchedFastDelete:1,
     directoryTreeDirectDelete:1,contentHash:1,descendantFingerprint:1,fastDeleteBatchLimit:5000},
    targets:[{absolutePath:"/root/"+destination,type:"directory",missing:false,fingerprint:"snapshot"}]};}
   throw Error("unexpected method");
  }});service.status=async()=>structuredClone(operation);
  if(live){await assert.rejects(service.isolatedDeletePreview("op"),/执行器仍在运行或状态未知/);assert.deepEqual(calls,["files.cleanup.inspect"]);}
  else{const preview=await service.isolatedDeletePreview("op");assert.equal(preview.rows[0].relativePath,destination);
   assert.deepEqual(calls,["files.cleanup.inspect","files.cleanup.preview"]);}
 }
});
test("an old unscoped unknown request is observed without resending",async()=>{
 const f=fixture(1);f.record.autoDeleteState="unknown";
 const result=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(result.state,"unknown");assert.equal(f.calls.length,0);
});
test("an older partial ledger cannot establish that another group was never sent",async()=>{
 const f=fixture();f.record.autoDeleteGroups=[{nodeId:"w0",token:"token0",digest:"digest0",state:"accepted",destinations:["clean/0"]}];
 f.record.autoDeleteState="accepted";
 const result=await f.service.autoDeleteIsolated("operation",f.parents,f.guard);
 assert.equal(result.state,"unknown");assert.equal(f.calls.length,0);
});
test("a token with a different recorded digest is never resubmitted",async()=>{
 const f=fixture(1);f.record.autoDeleteGroups=[{nodeId:"w0",token:"token0",digest:"old",state:"unknown",destinations:["clean/0"]}];
 await assert.rejects(f.service.autoDeleteIsolated("operation",f.parents,f.guard),/身份不一致/);
 assert.equal(f.calls.length,0);
});
test("active observation retires absent isolated paths while retaining executor failure",async()=>{
 const node={id:"w0",kind:"remote",root:"/root",host:"fake",port:22,user:"u",sshBinding:{hostname:"fake"}},identity={path:"/root",inode:"1"};
 const operation={preview:{rows:[{node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:0,destination:"clean/job/file",type:"directory"}]},
  autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"accepted",operationId:"op",destinations:["clean/job/file"]}]};
 const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:"unused",currentNode:async()=>node,sftp:async(method,params)=>method==="files.cleanup.observeBatch"?absent(params):({token:"token",digest:"digest",node,rootIdentity:identity,
  operationId:"op",isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"op",verifiedBy:"active_absence",
   executorFailure:{code:"REMOTE_EXECUTOR_FAILED",exitCode:9,endProof:"remote_window_exit"}}})});
 await service.observeAutoDeletes(operation);
 assert.equal(operation.autoDeleteGroups[0].state,"failed");assert.equal(operation.autoDeleteGroups[0].targetsAbsent,true);
 assert.deepEqual(operation.autoDeleteGroups[0].destinations,[]);assert.equal(operation.autoDeleteGroups[0].digest,undefined);
 assert.equal(operation.executionOutcome,"failed");assert.equal(operation.executionFailures.token.failure.exitCode,9);
});
test("verified successful absence resolves an unknown group",async()=>{
 const node={id:"w0",kind:"remote",root:"/root",host:"fake",port:22,user:"u",sshBinding:{hostname:"fake"}},identity={path:"/root",inode:"1"};
 const operation={preview:{rows:[{node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:0,destination:"clean/job/file",type:"directory",disposition:"isolate"}]},
  autoDeleteState:"unknown",autoDeleteError:"待核实",autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"unknown",destinations:["clean/job/file"]}]};
 const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:"unused",sftp:async(method,params)=>method==="files.cleanup.observeBatch"?absent(params):({token:"token",digest:"digest",node,rootIdentity:identity,
  operationId:"op",isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"op",verifiedBy:"active_absence",executorExitCode:0}})});
 await service.observeAutoDeletes(operation);
 assert.equal(operation.autoDeleteState,"accepted");assert.equal(operation.autoDeleteError,undefined);
 assert.equal(operation.autoDeleteGroups[0].targetsAbsent,true);assert.deepEqual(operation.autoDeleteGroups[0].destinations,[]);
});
test("a finalized isolation receipt cannot hide a path that reappeared",async()=>{
 const node={id:"w0",kind:"remote",root:"/root",sshBinding:{hostname:"fake"}},identity={path:"/root"};
 const operation={preview:{rows:[{node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:0,destination:"clean/job/file",type:"directory",disposition:"isolate"}]},
  autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"unknown",destinations:["clean/job/file"]}]};
 const service=new PlanCleanup({storageRoot:"unused",sftp:async(method,params)=>method==="files.cleanup.observeBatch"
  ?{...absent(params),observations:absent(params).observations.map(row=>({...row,status:"present"}))}
  :{token:"token",digest:"digest",node,rootIdentity:identity,operationId:"op",isolatedFinalized:true,
    isolatedDelete:{phase:"completed",operationId:"op",verifiedBy:"active_absence",executorExitCode:0}}});
 await service.observeAutoDeletes(operation);
 assert.notEqual(operation.autoDeleteGroups[0].targetsAbsent,true);
 assert.equal(operation.autoDeleteState,"unknown");
 assert.deepEqual(operation.autoDeleteGroups[0].destinations,["clean/job/file"]);
 assert.match(operation.autoDeleteGroups[0].error,/当前状态未核实/);
});
test("a finalized remote isolation without the frozen SSH binding stays unknown",async()=>{
 const node={id:"w0",kind:"remote",root:"/root"},identity={path:"/root"};
 const operation={preview:{rows:[{node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:0,destination:"clean/job/file",type:"directory",disposition:"isolate"}]},
  autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"unknown",destinations:["clean/job/file"]}]};
 const calls=[];const service=new PlanCleanup({storageRoot:"unused",sftp:async(method)=>{calls.push(method);return {token:"token",digest:"digest",node,rootIdentity:identity,
  operationId:"op",isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"op",verifiedBy:"active_absence",executorExitCode:0}};}});
 await service.observeAutoDeletes(operation);
 assert.deepEqual(calls,["files.cleanup.status"]);assert.notEqual(operation.autoDeleteGroups[0].targetsAbsent,true);
 assert.match(operation.autoDeleteGroups[0].error,/原 SSH 目标未冻结/);
});
test("one absent group cannot complete an unrecorded independent group",async()=>{
 const node={id:"w0",kind:"remote",root:"/root",host:"fake",port:22,user:"u",sshBinding:{hostname:"fake"}},identity={path:"/root",inode:"1"};
 const operation={preview:{rows:[{node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:0,destination:"clean/0",type:"directory",disposition:"isolate"},
  {node:{...node,id:"w1"},rootIdentity:identity,backendToken:"other",backendIndex:0,destination:"clean/1",disposition:"isolate"}]},
  autoDeleteState:"accepted",autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"unknown",destinations:["clean/0"]}]};
 const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:"unused",sftp:async(method,params)=>method==="files.cleanup.observeBatch"?absent(params):({token:"token",digest:"digest",node,rootIdentity:identity,
  operationId:"op",isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"op",verifiedBy:"active_absence",executorExitCode:0}})});
 await service.observeAutoDeletes(operation);
 assert.equal(operation.autoDeleteState,"unknown");assert.match(operation.autoDeleteError,/其他批次仍待核实/);
});
test("a stopped partial failure keeps only unresolved isolated targets",async()=>{
 const node={id:"w0",kind:"remote",root:"/root",host:"fake",port:22,user:"u"},identity={path:"/root",inode:"1"};
 const operation={preview:{rows:[0,1].map(index=>({node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:index,destination:"clean/"+index}))},
  autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"accepted",operationId:"op",destinations:["clean/0","clean/1"]}]};
 const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:"unused",currentNode:async()=>node,sftp:async()=>({token:"token",digest:"digest",node,rootIdentity:identity,
  operationId:"op",targets:[{missing:true,retiredAbsent:true},{destination:"clean/1"}],
  isolatedDelete:{phase:"unknown",executorStopped:true,endProof:"remote_window_exit",error:{code:"FAILED",exitCode:7}}})});
 await service.observeAutoDeletes(operation);
 assert.deepEqual(operation.autoDeleteGroups[0].destinations,["clean/1"]);assert.equal(operation.autoDeleteGroups[0].state,"failed");
 assert.equal(operation.executionFailures.token.failure.exitCode,7);assert.match(operation.autoDeleteError,/剩余目标须重新审核/);
});
test("managed isolation is observed after reload without resubmitting deletion",async()=>{
 for(const kind of ["local","remote"]){
  const node={id:"w0",kind,root:kind==="local"?"C:/root":"/root",...(kind==="remote"?{sshBinding:{hostname:"fake"}}:{})},identity={path:node.root,inode:"1"};
  const operation={preview:{rows:[{node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:0,destination:"clean/job/file",type:"directory",disposition:"isolate"}]},
   autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"unknown",operationId:"op",destinations:["clean/job/file"]}]};
  const calls=[];
  const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:"unused",currentNode:async()=>node,sftp:async(method,params)=>{
   calls.push({method,settle:params.settleIsolatedDelete});
   if(method==="files.cleanup.observeBatch")return absent(params);
   return {token:"token",digest:"digest",node,rootIdentity:identity,operationId:"op",
    ...(params.settleIsolatedDelete?{isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"op",verifiedBy:"active_absence",executorExitCode:0}}
     :{[kind==="local"?"localControlSpec":"controlSpec"]:{},isolatedDelete:{phase:"unknown",managedEntries:[{relativePath:"clean/job/file"}]}})};
  }});
  await service.observeAutoDeletes(operation);
  assert.deepEqual(calls.map(call=>call.method),["files.cleanup.status","files.cleanup.status","files.cleanup.observeBatch"]);
  assert.equal(calls[1].settle,true);assert.equal(operation.autoDeleteGroups[0].targetsAbsent,true);
 }
});
test("terminal isolation matches its frozen identity after recovery binding is pruned",async()=>{
 const node={id:"w0",kind:"remote",root:"/root",host:"fake",sshBinding:{hostname:"fake",user:"u",port:22}},identity={path:"/root",inode:"1"};
 const operation={preview:{rows:[{node,rootIdentity:identity,backendToken:"token",backendDigest:"digest",backendIndex:0,destination:"clean/job/file",type:"directory",disposition:"isolate"}]},
  autoDeleteGroups:[{nodeId:"w0",token:"token",digest:"digest",state:"unknown",operationId:"op",destinations:["clean/job/file"]}]};
 const {sshBinding,...completedNode}=node;
 const service=new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease,storageRoot:"unused",sftp:async(method,params)=>method==="files.cleanup.observeBatch"?absent(params):({token:"token",digest:"digest",node:completedNode,rootIdentity:identity,
  operationId:"op",isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"op",verifiedBy:"active_absence",executorExitCode:0}})});
 await service.observeAutoDeletes(operation);
 assert.equal(operation.autoDeleteGroups[0].targetsAbsent,true);
});
test("reviewed batches wait for the same backend while an independent backend proceeds",async()=>{
 for(const finished of [true,false]){
  const identity={path:"/root"},node={id:"a",kind:"remote",root:"/root",sshBinding:{hostname:"fake"}},other={...node,id:"b"};
  const rows=[0,1,2].map(i=>({id:"r"+i,node:i===2?other:node,rootIdentity:identity,disposition:"isolate",backendToken:"t"+i,
   backendDigest:"d"+i,backendIndex:0,relativePath:"out/"+i,destination:"clean/"+i,type:"directory"}));
  let record={id:"op",preview:{action:"isolate",rows},targets:{}},sent=[],releaseIndependent,settled=finished;
  const independent=new Promise(resolve=>{releaseIndependent=resolve;});
  const parents=[{token:"pa",digest:"pda",node,sourceIsolationTokens:["t0","t1"],confirmations:2,nativeBackendGroup:"a",targets:[]},
   {token:"pb",digest:"pdb",node:other,sourceIsolationTokens:["t2"],confirmations:2,nativeBackendGroup:"b",targets:[]}];
  const service=new PlanCleanup({storageRoot:"unused",sftp:async(method,params)=>{
   if(method==="files.cleanup.isolatedMaintenanceDelete"){sent.push(params.token);if(params.token==="t2")releaseIndependent();
    if(params.token==="t0")await independent;return {state:"accepted",operationId:"op-"+params.token};}
   if(method==="files.cleanup.status"){
    assert.ok(sent.includes("t2"),"independent backend is submitted before waiting");
    return {token:"t0",digest:"d0",operationId:"op-t0",node,rootIdentity:identity,
     ...(settled?{isolatedFinalized:true,isolatedDelete:{phase:"completed",operationId:"op-t0",verifiedBy:"active_absence",executorExitCode:0}}
      :{statusQueryError:"unknown",isolatedDelete:{phase:"unknown"}})};
   }
   if(method==="files.cleanup.observeBatch")return absent(params);
   throw Error("unexpected method "+method);
  }});
  service.status=async()=>structuredClone(record);service.save=async value=>{record=structuredClone(value);};
  const result=await service.autoDeleteIsolated("op",parents);
  assert.ok(sent.includes("t0")&&sent.includes("t2"));
  assert.equal(sent.includes("t1"),finished);
  assert.equal(result.state,finished?"accepted":"unknown");
  if(!finished){
   assert.match(result.message,/未发送、待继续：a：clean\/1/);
   assert.deepEqual(sent.sort(),["t0","t2"]);
   settled=true;
   const continued=await service.autoDeleteIsolated("op",parents);
   assert.equal(continued.state,"accepted");
   assert.deepEqual(sent.sort(),["t0","t1","t2"]);
  }
 }
});
