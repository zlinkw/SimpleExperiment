"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),vm=require("node:vm");
require('../_helpers/registerTsRequire');
const Gate=require('../../src/features/DispatchHandoffGate.ts');
const Invocation=require('../../src/mcp/Invocation.ts');
const source=fs.readFileSync(path.resolve(__dirname,"../../src/extension/legacy.ts"),"utf8");
const tree=ts.createSourceFile("legacy.ts",source,ts.ScriptTarget.Latest,true);let method;
function visit(node){if(ts.isMethodDeclaration(node)&&node.name.getText(tree)==="syncCodeTargets")method=node;ts.forEachChild(node,visit);}visit(tree);
const gateNames=new Set(['dispatchHandoffGate','codeUploadHandoffSeq','gateStateLocal','beginCodeUploadHandoffLocal','endCodeUploadHandoffLocal','awaitDispatchHandoffSafeLocal','markCodeUploadWorkerReadyLocal','markCodeUploadWorkerFailedLocal','noteCodeUploadTargetLocal']);
const classNode=tree.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='RealtimeTunnelPanelProvider');
const gateMembers=classNode.members.filter(node=>gateNames.has(node.name?.getText(tree))).map(node=>node.getText(tree));
assert.equal(gateMembers.length,gateNames.size);
class Cancelled extends Error {}
for(const stage of ["lease","inventory","write","proof","normal","stale","cancel","scope-change","pending","grant-revoked","target-revoked","send-grant-revoked","send-target-revoked"]){
 test("code sync retains original context at lease, inventory, write and proof boundaries: "+stage,async()=>{
  let current=true,scopeChanged=false,grant=true,targetGrant=true,uploads=0,sendCalls=0,inventories=0,releases=0,releaseCleanup;const events=[];const target={id:"w",role:"worker",label:"w",host:"host",port:22,user:"user",remotePath:"/fake"},manifest={"train.py":{sha256:"a"}};
  const flip=()=>{current=false;host.lastCodeSyncState={sentinel:"B"};};
  const Host=vm.runInNewContext(ts.transpileModule("class Host{"+gateMembers.join("\n")+method.getText(tree)+"};Host",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
   DispatchHandoffGate:Gate,setInterval,clearInterval,UiCommandCancelled:Cancelled,isUiCommandCancelled:e=>e instanceof Cancelled,assertRetryRequestCurrent:()=>{},workspaceRoot:()=>"A",path,
   mcpInvocation:Invocation.mcpInvocation,authorizedRemoteTargets:Invocation.authorizedRemoteTargets,
   vscode:{workspace:{getConfiguration:()=>({get:()=>scopeChanged?['changed']:[]})},Uri:{file:x=>x}},ConfigurationSettings_1:{explicitConfigurationValue:()=>[]},
   loadSyncHolds:async()=>({}),isSyncHeld:()=>false,buildLocalCodeManifest:async()=>({manifest,stats:{}}),filterHeldFiles:x=>x.manifest,
   pendingWorkerCodeSyncBinding:async()=>undefined,
   PlanCodeScopeHost:{runSourceManifest:x=>x,codeInventoryBatches:()=>[["train.py"]]},isUnderMachineStatePrefixes:()=>false,
   fingerprintFromManifest:()=>"fp",syncRoleStatus:()=>({hubSuccess:"ok",workersSuccess:"ok",workersRunning:"running"}),
   codeSyncConfirmationLabel:()=>"run",mapLimited:async(rows,_n,fn)=>Promise.all(rows.map(fn)),
   inventoryFilesByPath:()=>({}),changedManifestFiles:()=>stage==="proof"||uploads?{}:manifest,sftpUploadSucceeded:()=>true,
   resultError:x=>String(x),errorMessage:e=>String(e?.message||e),
   previewConfirmedScopeDeletion:async()=>{events.push('preview');return [{token:'token',digest:'digest',rootIdentity:{path:'/fake'},node:{kind:'remote',id:'w',root:'/fake'},recoverySshBinding:{alias:'worker'},rows:[{relativePath:'old.py',type:'file',missing:false,absolutePath:'/fake/old.py'}]}];},
   needsNativeCleanupReview:()=>true,
   reviewBranchCleanupBatches:async(_rpc,_batches,_refs,_aliases,_rejected,groups)=>{events.push('confirm');if(stage==='scope-change')scopeChanged=true;groups([['token']]);return stage!=='cancel';},
   reviewedBackendQueue:()=>async(_token,work)=>work(),
   guardCleanupSftpCall:async(_host,_root,_method,_params,guard)=>{guard?.();return {ok:true};},
   confirmSyncScopePaths:async()=>{events.push('confirm');if(stage==='scope-change')scopeChanged=true;return stage!=='cancel';},
   completeConfirmedScopeDeletion:async(rpc,batch)=>{events.push('cleanup');if(stage==='scope-change'){assert.deepEqual(Array.from(batch.rows,row=>row.relativePath),['old.py']);await rpc('files.cleanup.confirm',{});await rpc('files.cleanup.execute',{});}if(stage==='pending')await new Promise(resolve=>releaseCleanup=resolve);return [{state:'completed'}];}});
  const records=new Map(),store={keys:()=>[...records.keys()],get:key=>records.get(key),update:async(key,value)=>{records.set(key,value);}};
  const host=new Host();Object.assign(host,{context:{globalStorageUri:{fsPath:"storage"},globalState:store},codeSyncInFlight:0,codeSyncAgentProofs:new Map(),assertKnownProjectBindingConflicts:()=>{},
   workerActionTargets:()=>[target],dispatchTargetKeyLocal:()=>"key",lastCodeSyncState:{workerVersions:{}},lastWorkerProbes:{w:{status:"ok"}},projectContextIsCurrent:()=>current,
   boundedPromise:async fn=>fn(),ensureSftpManagerCommand:async()=>{},readWorkerTaskSnapshot:async()=>({queryComplete:true,executionOnly:true,capabilities:{taskLifecycle:2},socketPath:"/tmp/tmux/default"}),prepareCodeSyncRootGuards:async()=>({guards:new Map([[target,{prefixes:[]}]]),assertBindingsCurrent:()=>{}}),
   planSubmissionManifestKey:()=>"key",localMachineStateGuard:()=>({prefixes:[]}),localCodeManifestCacheFile:()=>"cache",
   checkRunCodeWithoutUploadLocal:async()=>undefined,safeWorkerCodeSyncTargets:async rows=>rows,confirmRemoteWriteTargets:async(_operation,targets)=>{assert.equal(Invocation.authorizedRemoteTargets(targets),true);},assertTaskTransferAdmissionCapabilities:async()=>{},
   inspectManagedCodeState:async()=>({stale:!uploads&&['stale','cancel','scope-change','pending'].includes(stage)?['old.py']:[],preserved:['unselected.py'],changed:stage==='stale'&&!uploads}),
   inspectManagedCodeStateGuarded:async()=>({changed:false}),
   withManagedCodeReadLease:async(_target,_includes,_scopes,_holds,guard,work)=>{guard();return work(async()=>guard());},
   recoverManagedCodeCleanups:async()=>{},hasPendingManagedCodeCleanup:()=>false,managedCodeCleanupPrefix:()=>"prefix:",
   settleManagedCodeOutcomes:async(_target,key,saved,outcomes,sent)=>{if(stage==='scope-change'){assert.equal(sent,true);assert.deepEqual(Array.from(saved.paths),['old.py']);assert.equal(outcomes[0].state,'completed');await store.update(key,undefined);}},
   writeSftpManagerServerProfiles:async()=>{if(stage==='grant-revoked')grant=false;},persistProjectCodeSyncState:async()=>{},postState:()=>{},resolveCodeUploadTargetIdentityLocal:()=>({key:"key"}),
   pendingCodeUploadUnknownWriteLocal:()=>undefined,takeoverCodeUploadTargetLocal:async()=>({quiescent:true}),acquireCodeUploadTargetLeaseLocal:async()=>{if(stage==="lease")flip();return {token:"lease",key:"key"};},
   releaseCodeUploadTargetLeaseLocal:()=>{releases++;},codeSyncProofBinding:()=>({workerId:"w"}),codeSyncWarmProofKey:()=>"proof",rememberCodeSyncWarmProof:()=>{},sftpServerOptions:()=>({}),
   verifiedSftpProjectInventory:async()=>{inventories++;if(stage==="inventory")flip();return {};},
   withCodeUploadRoundWriteLocal:async(_id,_key,send)=>{if(stage==="write")flip();if(stage==='target-revoked')targetGrant=false;return send();},
   simpleSftpApiCall:async(_method,params,_timeout,_progress,_observation,guard)=>{sendCalls++;await Promise.resolve();if(stage==='send-grant-revoked')grant=false;if(stage==='send-target-revoked')targetGrant=false;try{guard();}catch(error){error.sftpNotStarted=true;throw error;}uploads++;events.push('upload');if(stage==='stale'){assert.equal(params.transientManifest,false);assert.equal(params.managedScopedManifest,true);assert.deepEqual(Array.from(params.managedExcludedPaths),['unselected.py']);}return {ok:true,status:"completed"};},
   ensureWorkerCodeSyncProof:async()=>{if(stage==="proof")flip();return {proofId:"p"};},markProjectOnboardingComplete:async()=>{}});
  const invocation={permission:()=>{if(!grant)throw Error('grant revoked');},workers:()=>targetGrant?[{id:'w',host:'host',port:22,user:'user',projectRoot:'/fake'}]:[]};
  const work=Invocation.mcpInvocation.run(invocation,()=>host.syncCodeTargets([target],"run",{projectContext:{root:"A"},hashCompare:true,assertCurrent:()=>{if(!current)throw new Cancelled("context changed");}}));
  if(stage==="normal"){await work;assert.equal(uploads,1);assert.equal(sendCalls,1);}
  else if(stage==='stale'){await assert.rejects(work,/转入后台/);await new Promise(setImmediate);assert.deepEqual(events,['preview','confirm','cleanup']);assert.equal(uploads,0);}
  else if(stage==='cancel'){await assert.rejects(work,/取消/);assert.deepEqual(events,['preview','confirm']);assert.equal(uploads,0);}
  else if(stage==='scope-change'){await assert.rejects(work,/转入后台/);await new Promise(setImmediate);assert.deepEqual(events,['preview','confirm','cleanup']);assert.equal(uploads,0);assert.equal([...records.values()][0],undefined);}
  else if(stage==='pending'){await assert.rejects(work,/转入后台/);await new Promise(setImmediate);assert.equal(typeof releaseCleanup,'function');assert.equal(host.codeSyncInFlight,0);assert.equal(uploads,0);releaseCleanup();await new Promise(setImmediate);}
  else if(['grant-revoked','target-revoked','send-grant-revoked','send-target-revoked'].includes(stage)){await assert.rejects(work,/grant revoked|MCP_REMOTE_TARGET_NOT_AUTHORIZED/);assert.equal(uploads,0);if(stage.startsWith('send-'))assert.equal(sendCalls,1);}
  else{await assert.rejects(work,/context changed/);assert.equal(uploads,0);assert.equal(host.lastCodeSyncState.sentinel,"B");}
  assert.equal(releases,stage==='grant-revoked'?0:1);if(stage==="lease")assert.equal(inventories,0);
 });
}
test("takeover keeps its caller through queued projection and individual cancellations",async()=>{
 const names=new Set(["takeoverCodeUploadTargetLocal","takeoverCodeUploadTargetLockedLocal","verifyCodeUploadTargetQuiescentLocal","cancelCodeUploadTargetWriteLocal"]),methods=[];
 function collect(node){if(ts.isMethodDeclaration(node)&&names.has(node.name.getText(tree)))methods.push(node.getText(tree));ts.forEachChild(node,collect);}collect(tree);
 assert.equal(methods.length,4);
 const Host=vm.runInNewContext(ts.transpileModule("class Host{"+methods.join("\n")+"};Host",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{setTimeout,errorMessage:e=>String(e.message||e),DispatchHandoffGate:{recordUnknownCodeWrite:(gate,row)=>gate.unknownWrites.set(row.uploadId,row)}});
 for(const stage of ["tail","projection","accepted"]){
  let current=true,cancels=0,release;const rows=[{transferId:"one",operationId:"op-one",operationInstanceId:"instance",targetScoped:true},{transferId:"two",operationId:"op-two",operationInstanceId:"instance",targetScoped:true}];
  const host=new Host();host.codeUploadTakeoverTails=new Map();host.codeUploadTargetLeases={held:new Map()};host.gateStateLocal=()=>gate;const gate={unknownWrites:new Map()};
  host.codeUploadTargetRowsLocal=()=>({rows,blocked:[],protectedRows:[],pendingOperations:0});
  host.codeUploadCurrentRoundTargetKeysLocal=()=>new Set();host.codeUploadRoundWriteFloorLocal=()=>0;
  host.simpleSftpApiCall=async(method,_params,_timeout,_progress,_observation,guard)=>{
   guard?.();if(method==="transfers.list"){if(stage==="projection")current=false;return {ok:true,transfers:[],operations:[],instanceId:"fake",busy:{schemaVersion:1,busy:true}};}
   cancels++;if(stage==="accepted"&&cancels===1)current=false;return {ok:true,cancelled:true,status:"accepted"};
  };
  if(stage==="tail")host.codeUploadTakeoverTails.set("key",new Promise(resolve=>{release=resolve;}));
  const guard=()=>{if(!current)throw new Cancelled("context changed");};
  const work=host.takeoverCodeUploadTargetLocal({id:"w"},"key","sync",guard);
  if(stage==="tail"){current=false;release();}
  let failure;try{await work;}catch(error){failure=error;}assert.match(failure.message,/context changed/);
  assert.equal(cancels,stage==="accepted"?1:0);if(stage==="accepted")assert.match(failure.message,/此前已受理取消：one/);
 }
});
