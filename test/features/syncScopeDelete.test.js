const test = require('node:test');
const assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { deleteConfirmedScopeCopy } = require('../../src/features/SyncScopeDelete.ts');

test('local branch identity compares Windows volume serials without changing the cleanup snapshot', () => {
 const {matchesLocalCleanupEntry}=require('../../src/features/SyncScopeDelete.ts');
 // Observed on the same NTFS directory through Node and Python during the live MCP preview.
 const local={device:'1611411853',inode:'2251799820399423'};
 const snapshot=Object.freeze({device:'9970983028447261069',inode:'2251799820399423'});
 assert.equal(matchesLocalCleanupEntry(snapshot,local,'win32'),true);
 assert.equal(matchesLocalCleanupEntry(local,local,'win32'),true);
 assert.equal(snapshot.device,'9970983028447261069');
 for(const platform of ['linux','darwin']){
  assert.equal(matchesLocalCleanupEntry(snapshot,local,platform),false);
  assert.equal(matchesLocalCleanupEntry(snapshot,snapshot,platform),true);
 }
 for(const changed of [{...snapshot,device:'9970983028447261070'},{...snapshot,inode:'2251799820399424'},
  {...snapshot,device:undefined},{...snapshot,device:'-1'},{...snapshot,inode:undefined}])
  assert.equal(matchesLocalCleanupEntry(changed,local,'win32'),false);
});
const node = { id:'worker',kind:'remote',host:'fixture',user:'user',port:22,root:'/project',sshBinding:{hostname:'fixture',user:'user',port:22} };
const CONSUMER='D:/local/consumer-project';
const FAST={confirmedPathDeletion:1,entryIdentityBind:1,batchedFastDelete:1,directoryTreeDirectDelete:1,contentHash:1,descendantFingerprint:1,fastDeleteBatchLimit:5000};
const presence=(relativePath,missing)=>({ok:true,rootIdentity:{path:node.root},executorsChecked:true,executors:[],target:{relativePath,absolutePath:node.root+'/'+relativePath,type:'directory',missing}});
function engine(options={}) {
 const calls=[];let starts=0,inspections=0,reviewed=false;
 const rpc=async(method,params)=>{
  calls.push({method,params});
  if(method==='files.cleanup.inspect') {
   inspections++;
   if(options.inspect)return options.inspect(params,inspections,starts);
   return presence(params.target.relativePath,starts>0);
  }
  if(method==='files.cleanup.preview') {
   if(options.previewError)throw options.previewError;
   return {token:'same',digest:'approved',node,rootIdentity:{path:node.root},safety:options.safety||FAST,
    targets:params.targets.map(t=>({...t,absolutePath:node.root+'/'+t.relativePath}))};
  }
  if(method==='files.branchCleanup.review') {
   assert.deepEqual(params.requests,[{token:'same',digest:'approved',consumerRoot:CONSUMER}]);
   reviewed=true;return options.cancel?{cancelled:true}:{ok:true,reviewed:1,references:[]};
  }
  if(method==='files.cleanup.execute') {
   assert.equal(reviewed,true);assert.equal(params.token,'same');assert.equal(params.digest,'approved');
   starts++;if(options.lost)throw Error('response lost');return {ok:true,state:'requested'};
  }
  if(method==='files.cleanup.status') {
   if(options.statusError)throw Error('offline');
   const state=options.state||'completed',operationId='operation';
   return {token:'same',digest:'approved',rootIdentity:{path:node.root},operationId,batchExecuting:state==='executing',
    batchReceipt:{operationId,action:'delete-fast',phase:'completed',exitCode:0},
    ...(params.finalizeCompleted?{finalized:true}:{states:[state],observations:[{state,status:state==='completed'?'gone':state==='changed'?'replaced':'present'}]})};
  }
  throw Error('unexpected RPC '+method);
 };
 return {rpc,calls,get starts(){return starts},get inspections(){return inspections}};
}
const run=(f,timing={})=>deleteConfirmedScopeCopy(f.rpc,node,'work_dirs/job',true,CONSUMER,()=>{},timing);

test('local deletion refuses directories and uses no force for identity-bound files',()=>{
 const {localDeleteScript}=require('../../src/features/SyncResolution.ts');
 const file = {type:'file',size:'1',modifiedTicks:'1'};
 assert.throws(()=>localDeleteScript('D:/project','comparison_methods/_repos/cpsc',{...file,type:'directory'}),/安全检查/);
 assert.throws(()=>localDeleteScript('D:/project','comparison_methods/_repos/cpsc'),/安全检查/);
 const script = localDeleteScript('D:/project','comparison_methods/_repos/file.txt',file);
 assert.match(script,/Remove-Item -LiteralPath '.\/file.txt'/);
 assert.doesNotMatch(script,/-Force|-Recurse/);
 for(const rel of ['.git','.git/config','comparison_methods/_repos/cpsc/.git','clean_dir','clean_dir/file'])assert.throws(()=>localDeleteScript('D:/project',rel),/PROTECTED_PATH.*阻拦路径/);
 for(const rel of ['.','../',''])assert.throws(()=>localDeleteScript('D:/project',rel),/不安全/);
});

test('cleanup failure displays the exact blocking descendant and reason through the tree deletion chain',async()=>{
 const { cleanupApiErrorMessage }=require('../../src/core/SimpleSftpProgressWait.ts');
 const payload={message:'/project/repos/cpsc/clean_dir',data:{code:'PROTECTED_DESCENDANT',blockingPath:'/project/repos/cpsc/clean_dir',reason:'归档区受保护，不能随父目录删除'}};
 let mutations=0;
 await assert.rejects(deleteConfirmedScopeCopy(async method=>{
  if(method.endsWith('.inspect'))return presence('repos/cpsc',false);
  if(method.endsWith('.preview'))throw Object.assign(Error(cleanupApiErrorMessage('files.cleanup.preview',payload)),{apiData:payload.data});
  mutations++;
 },node,'repos/cpsc',true,CONSUMER),error=>{assert.match(error.message,/PROTECTED_DESCENDANT/);assert.match(error.message,/归档区受保护/);assert.match(error.message,/阻拦路径：\/project\/repos\/cpsc\/clean_dir/);assert.equal(error.apiData.blockingPath,payload.data.blockingPath);return true;});
 assert.equal(mutations,0);
 assert.match(cleanupApiErrorMessage('files.cleanup.preview',{message:'/old/parent',data:{code:'PROTECTED_DESCENDANT'}}),/PROTECTED_DESCENDANT.*受保护.*\/old\/parent/);
});

test('actual cleanup RPC parser publishes guard evidence and retains structured failure data',async()=>{
 const transport=require('../../src/core/ProgressRpcTransport.ts'),originalPost=transport.postProgressRpc,originalFetch=global.fetch;
 const data={code:'PROTECTED_DESCENDANT',blockingPath:'/project/repos/cpsc/clean_dir',reason:'归档区受保护'};
 transport.postProgressRpc=async()=>Response.json({error:{code:2010,message:'/project/repos/cpsc/clean_dir',data}});
 global.fetch=async()=>new Response(null,{status:204});
 try{await assert.rejects(require('../../src/core/SimpleSftpProgressWait.ts').callSftpWithProgress('files.cleanup.preview',{},async()=>({endpoint:new URL('http://127.0.0.1:1'),headers:{}})),error=>{assert.match(error.message,/PROTECTED_DESCENDANT.*归档区受保护.*阻拦路径/);assert.deepEqual(error.apiData,data);return true;});}
 finally{transport.postProgressRpc=originalPost;global.fetch=originalFetch;}
});

test('presence reads recover from invalidation before and after deletion without replay',async()=>{
 const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
 const {ProjectFileIndex,sftpFileIndexQuery}=require('../../src/features/ProjectFileIndex.ts');
 const storage=await fs.mkdtemp(path.join(os.tmpdir(),'cleanup-index-race-'));
 const index=new ProjectFileIndex({workspace:storage,endpointId:'worker',projectRoot:'/project',connection:'fixture'},storage);
 const f=engine({inspect:async(params,n,starts)=>index.read(sftpFileIndexQuery('files.cleanup.inspect',params),async()=>{
  if(n===1||n===3)await index.invalidate('current observation changed',['work_dirs/job']);return presence(params.target.relativePath,starts>0);
 })});let waits=0;
 await run(f,{wait:async()=>{waits++}});
 assert.equal(f.inspections,4);assert.equal(f.starts,1);assert.equal(waits,2);
 assert.equal(index.snapshot().entries['work_dirs/job'].presence,'absent');
});

test('only invalidated inspect reads retry; connection failures and recreated paths never resend deletion',async()=>{
 for(const [kind,after,count] of [['invalidated',false,3],['invalidated',true,4],['offline',true,2],['FILE_INDEX_CONNECTION_REPLACED',false,1],['recreated',true,3]]){
  const f=engine({inspect:async(params,n,starts)=>{
   if(!after||starts){if(kind!=='recreated'||n===2)throw Error(kind==='invalidated'||kind==='recreated'?'FILE_INDEX_INVALIDATED_DURING_READ':kind);}
   return presence(params.target.relativePath,false);
  }});
  await assert.rejects(run(f,{wait:async()=>{}}),/INVALIDATED|offline|CONNECTION_REPLACED|删除后.*核实/);
  assert.equal(f.starts,after?1:0);assert.equal(f.inspections,count);
 }
 const f=engine({previewError:Error('FILE_INDEX_INVALIDATED_DURING_READ')});
 await assert.rejects(run(f),/INVALIDATED/);assert.equal(f.inspections,1);assert.equal(f.starts,0);
});

test('lost execution response settles from current status and final absence without resend',async()=>{
 const f=engine({lost:true});await run(f);assert.equal(f.starts,1);assert.equal(f.inspections,2);
 assert.equal(f.calls.filter(c=>c.method==='files.branchCleanup.review').length,1);
 assert.equal(f.calls.filter(c=>c.method==='files.cleanup.status').length,2);
 assert.equal(f.calls.at(-1).method,'files.cleanup.inspect');
 assert.ok(!f.calls.some(c=>/transfers|sync.deletePath|cleanup.check/.test(c.method)));
});

test('accepted deletion never proves absence; pending, changed, partial and unknown remain unresolved',async()=>{
 for(const state of ['pending','changed','partial','unknown']){
  const f=engine({state});await assert.rejects(run(f),/未核实|变化|unknown/);assert.equal(f.starts,1);
 }
 const f=engine({statusError:true});await assert.rejects(run(f),/offline/);assert.equal(f.starts,1);
});

test('live cleanup window prevents a second executor and an already absent target needs no deletion',async()=>{
 const live=engine({inspect:async p=>({...presence(p.target.relativePath,false),executors:[{windowId:'@7'}]})});
 await assert.rejects(run(live),/仍在处理/);assert.equal(live.starts,0);
 const absent=engine({inspect:async p=>presence(p.target.relativePath,true)});await run(absent);
 assert.equal(absent.starts,0);assert.equal(absent.calls.length,1);
});

test('a live or uncertain executor returns an unresolved round without polling or replay',async()=>{
 for(const lost of [false,true]){
  const f=engine({state:'executing',lost});let waits=0;
  await assert.rejects(run(f,{wait:async()=>{waits++}}),/不会自动重发/);
  assert.equal(f.starts,1);assert.equal(waits,0);assert.equal(f.calls.filter(c=>c.method==='files.cleanup.status').length,1);
 }
});

test('a completed executor is not retried when the final path query fails or observes recreation',async()=>{
 for(const fail of [false,true]){
  const f=engine({inspect:async(p,n)=>{if(n>1&&fail)throw Error('offline');return presence(p.target.relativePath,false)}});
  await assert.rejects(run(f),/offline|删除后.*核实/);assert.equal(f.inspections,2);assert.equal(f.starts,1);
 }
});

test('missing fast-chain capabilities and UNKNOWN_ACTION fail closed before review or execution',async()=>{
 for(const options of [{safety:{confirmedPathDeletion:1}},{previewError:Object.assign(Error('UNKNOWN_ACTION'),{apiData:{code:'UNKNOWN_ACTION'}})}]){
  const f=engine(options);await assert.rejects(run(f),e=>{assert.equal(e.apiData?.code,'SFTP_FAST_DELETE_UPGRADE_REQUIRED');return true});
  assert.equal(f.starts,0);assert.ok(!f.calls.some(c=>/\.(review|execute|status)$/.test(c.method)));
 }
});

test('all cleanup requests retain the frozen consumer and unusable roots send nothing',async()=>{
 const f=engine();await run(f);
 assert.ok(f.calls.every(c=>c.method==='files.branchCleanup.review'?c.params.requests.every(r=>r.consumerRoot===CONSUMER):c.params.consumerRoot===CONSUMER));
 for(const bad of [undefined,'','.','relative/project','D:/bad\rproject']){
  const requests=[];await assert.rejects(deleteConfirmedScopeCopy(async()=>{requests.push(1)},node,'work_dirs/job',true,bad),/消费项目的绝对路径/);assert.equal(requests.length,0);
 }
 const cancelled=engine({cancel:true});await assert.rejects(run(cancelled),/审核已取消/);assert.equal(cancelled.starts,0);
});
