const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
require('../_helpers/registerTsRequire');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'g004-sftp-gateway-'));
const vscode={ViewColumn:{Active:1},workspace:{workspaceFolders:[{uri:{fsPath:root}}],onDidChangeWorkspaceFolders:()=>({dispose(){}})},window:{showWarningMessage:async()=> '确认执行'}};
const original=Module._load;let mcpGateway;
try{Module._load=function(id,...args){return id==='vscode'?vscode:original.call(this,id,...args)};({mcpGateway}=require('../../src/extension/McpHost.ts'))}finally{Module._load=original}
function fixture({failureMethod,responses={}}={}){
 const workers=[{id:'w1',host:'host1',port:22,user:'user',remotePath:'/project/one'},{id:'w2',host:'host2',port:22,user:'user',remotePath:'/project/two'}],calls=[];
 const grant=createProjectAuthorization(root);grant.workers=workers.map(({id,host,port,user,remotePath})=>({id,host,port,user,projectRoot:remotePath}));
 const methods=['status','servers.list','servers.save','servers.delete','sync.projectInventory','sync.projectTree','sync.projectTreeState','sync.planLogPaths','sync.projectFileStats','remote.listDirs','sync.fromRemote','sync.downloadPaths','sync.downloadMappedPaths','sync.serverToServerFpsync','sync.serverToServer','sync.serverToServerBatch','transfers.list','transfers.reconcile','transfers.cancel','files.cleanup.preview','files.cleanup.status','files.cleanup.observeBatch','target.update','upload.files','upload.workspace','downloadScope.configure','downloadScope.read','handoff.markReady'];
 const host={context:{subscriptions:[],workspaceState:{get:key=>key==='simpleExperiment.mcp.authorization.v1'?grant:undefined}},captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,refreshSharedConnectionSettings(){},workerCodeSyncTargets:()=>workers,createLocalApiMethods:()=>({}),
  readSimpleSftpCapabilities:async()=>({methods}),simpleSftpCapability:async()=>({methodOptions:{'sync.downloadMappedPaths':{memoryGeneralFiles:1},'sync.projectInventory':{declaredEnvAndTbLock:1}}}),sftpServerOptions:row=>({...row}),simpleSftpApiCall:async(method,params)=>{calls.push({method,params});if(method===failureMethod)throw Error('远端项目清单无效。');return responses[method]??(method==='downloadScope.read'?{ok:true,scope:{paths:['work/a'],extensions:['*'],maxFileSizeMB:64}}:method==='transfers.list'?{ok:true,operations:[{operationId:'op-9',operationInstanceId:'instance-1',origin:{localPath:root,host:'host1',port:22,remotePath:'/project/one',username:'user'}}]}:method==='transfers.reconcile'?{status:'notFound',settled:false}:method==='transfers.cancel'?{status:'cancelling'}:{ok:true})}};
 return {gateway:mcpGateway(host),calls,grant,workers,host};
}

test('a new Worker can be configured before SFTP has a root without weakening scoped grants', async () => {
  const {gateway,host,grant,calls}=fixture();
  const w={id:'w1',workerHost:'host1',workerSshPort:22,workerUser:'user',enabled:true};
  host.setupConfig={workerTunnels:[w]};
  host.enabledWorkerConfigs=()=>[w];
  host.workerCodeSyncTargets=()=>{throw Error('WORKER_PROJECT_ROOT_MISSING')};
  host.createLocalApiMethods=()=>Object.fromEntries(['config.set','config.reset','workers.configure','workflow.run'].map(method=>[method,async()=>{calls.push(method);return {ok:true}}]));
  const args={workerId:'w1',patch:{agentProjectDir:'/srv/test'}};
  await assert.rejects(gateway.call('worker_configure',args),/MCP_WORKER_NOT_AUTHORIZED/);
  assert.deepEqual(calls,[]);
  delete grant.workers;
  const config={key:'simpleExperiment.showAdvancedCommands',scope:'global'};
  await gateway.call('configuration_set',{...config,value:true});
  await gateway.call('configuration_reset',config);
  await gateway.call('worker_configure',args);
  await assert.rejects(gateway.call('sftp_inventory',{workerId:'w1',paths:['test.yaml']}),/WORKER_PROJECT_ROOT_MISSING/);
  await assert.rejects(gateway.call('plan_run',{planFile:'plans/test.yaml'}),/WORKER_PROJECT_ROOT_MISSING/);
  grant.permissions=[];
  await assert.rejects(gateway.call('worker_configure',args),/MCP_AUTHORIZATION_REQUIRED/);
  assert.deepEqual(calls,['config.set','config.reset','workers.configure']);
});

test('MCP missing-path review requires the scoped local cleanup observation',async()=>{
 const f=fixture(),identity={path:root},token='a'.repeat(48);let scope='current_extension_managed_cleanup';
 const snapshot={token,digest:'d',action:'delete',authorizationMode:'confirmed_paths',confirmations:0,batchExecuting:false,states:['absent'],
  node:{id:'local',kind:'local',root},rootIdentity:identity,targets:[{relativePath:'out',type:'file',missing:true}]};
 f.host.simpleSftpApiCall=async(method,params)=>{
  if(method==='files.cleanup.status')return snapshot;
  if(method==='files.cleanup.observeBatch')return {ok:true,observationId:params.observationId,rootIdentity:identity,
   capabilities:{batchCleanupObservation:1},observations:[{key:'0',relativePath:'out',type:'file',status:'gone',executorsChecked:true,executors:[],executorScope:scope}]};
  throw Error('unexpected request');
 };
 await assert.rejects(f.gateway.call('file_cleanup_review',{location:'local',token}),/CLEANUP_ABSENCE_UNVERIFIED/);
 scope='local_managed_cleanup_and_pending';
 const result=await f.gateway.call('file_cleanup_review',{location:'local',token});
 assert.equal(result.state,'absent');assert.equal(result.requiresUserAction,false);
});

test('file review renders the frozen local source and destination before offering any action', async () => {
 const token='a'.repeat(48), relativePath='work/a&b.yaml', destination='clean_dir/'+relativePath;
 const snapshot={token,digest:'d',action:'move',confirmations:0,node:{id:'local',kind:'local',root},
  targets:[{relativePath,absolutePath:path.join(root,relativePath),destination,type:'file'}]};
 const f=fixture({responses:{'files.cleanup.status':snapshot}});
 const panels=[];
 vscode.window.createWebviewPanel=()=>{
  const panel={webview:{onDidReceiveMessage:()=>({dispose(){}})},onDidDispose(){}};
  panels.push(panel);return panel;
 };
 try {
  const result=await f.gateway.call('file_cleanup_review',{location:'local',token});
  assert.equal(result.requiredConfirmations,1);assert.equal(result.requiresUserAction,true);
  const html=panels[0].webview.html;
  for(const file of [relativePath,destination])assert.ok(html.includes('>'+path.join(root,file).replace('&','&amp;')+'</td>'));
  assert.ok(!html.includes('a&b.yaml'));
  snapshot.targets[0].destination=undefined;
  await assert.rejects(f.gateway.call('file_cleanup_review',{location:'local',token}),/CLEANUP_DESTINATION_REQUIRED/);
  assert.equal(panels.length,1);
  assert.ok(f.calls.every(row=>row.method==='files.cleanup.status'));
 } finally { delete vscode.window.createWebviewPanel; }
});

test('file review binds both Worker paths to the chat request and cancellation leaves it unconfirmed',async()=>{
 const {ChatConfirmations}=require('../../src/mcp/ChatConfirmations.ts');
 const token='b'.repeat(48), batch='job-'+'c'.repeat(48), archived='clean_dir/'+batch+'/work/file';
 const node={id:'w1',kind:'remote',root:'/project/one',host:'host1',port:22,user:'user'};
 for(const [action,relativePath,destination] of [['isolate','work/file',archived],['restore',archived,'work/file']]){
  const absolutePath=node.root+'/'+relativePath;
  const snapshot={token,digest:'d',action,node,confirmations:0,targets:[{relativePath,absolutePath,destination,type:'file',archiveBatch:batch}]};
  const f=fixture({responses:{'files.cleanup.status':snapshot}});
  let prompt;
  const broker=new ChatConfirmations({root:()=>root,get:()=>true,changed(){
   const [pending]=broker.status().pending;
   if(pending){prompt=pending;broker.respond({requestId:pending.requestId,decision:'cancel'});}
  }});
  f.host.chatConfirmations=broker;
  const result=await broker.run('review-'+action,'file_cleanup_review',undefined,
   ()=>f.gateway.call('file_cleanup_review',{location:'worker',workerId:'w1',token}));
  assert.deepEqual(prompt.exactTargets,[{node,path:absolutePath,destination:node.root+'/'+destination,type:'file',missing:false}]);
  assert.equal(result.cancelled,true);assert.equal(snapshot.confirmations,0);
  assert.ok(f.calls.every(row=>row.method==='files.cleanup.status'));
 }
});

test('MCP file cleanup preview preserves explicit managed observation',async()=>{
 const f=fixture(),args={location:'worker',workerId:'w1',action:'move',targets:[{relativePath:'work/a',type:'directory'}]};
 await f.gateway.call('file_cleanup_preview',{...args,observationMode:'managed_tmux'});
 assert.equal(f.calls.at(-1).method,'files.cleanup.preview');assert.equal(f.calls.at(-1).params.observationMode,'managed_tmux');
 assert.equal(f.calls.at(-1).params.consumerRoot,root);assert.equal(f.calls.at(-1).params.node.id,'w1');
 await f.gateway.call('file_cleanup_preview',args);assert.equal(Object.hasOwn(f.calls.at(-1).params,'observationMode'),false);
 const before=f.calls.length;await assert.rejects(f.gateway.call('file_cleanup_preview',{...args,observationMode:'tmux'}),/unsupported value/);assert.equal(f.calls.length,before);
});

test('MCP SFTP inventory routes the exact Worker and refuses unscoped hashes',async()=>{
 const f=fixture();await f.gateway.call('sftp_inventory',{workerId:'w1',paths:['work/a'],includeHashes:true});
 let {method,params}=f.calls.at(-1);assert.equal(method,'sync.projectInventory');assert.deepEqual(params.scopePaths,['work/a']);assert.equal(params.metadataOnly,false);assert.equal(params.inventoryPurpose,'declared-artifacts');assert.equal(params.server.id,'w1');assert.equal(params.localPath,root);
 await f.gateway.call('sftp_inventory',{workerId:'w1'});assert.equal(f.calls.at(-1).params.metadataOnly,true);
 for(const [name,backend] of [['sftp_tree','sync.projectTree'],['sftp_tree_state','sync.projectTreeState']]){
  await f.gateway.call(name,{workerId:'w1',relativePath:'work'});
  assert.equal(f.calls.at(-1).method,backend);assert.equal(f.calls.at(-1).params.relativePath,'work');assert.equal(f.calls.at(-1).params.server.id,'w1');
 }
 await f.gateway.call('sftp_tree_state',{workerId:'w1',relativePath:'work/a',recursiveEmpty:true});
 assert.equal(f.calls.at(-1).params.recursiveEmpty,true);assert.equal(f.calls.at(-1).params.server.id,'w1');
 const before=f.calls.length;await assert.rejects(f.gateway.call('sftp_inventory',{workerId:'w1',includeHashes:true}),/MCP_HASH_PATHS_REQUIRED/);
 await assert.rejects(f.gateway.call('sftp_inventory',{workerId:'w1',paths:['.'],includeHashes:true}),/MCP_HASH_PATHS_REQUIRED/);
 await assert.rejects(f.gateway.call('sftp_tree',{workerId:'missing'}),/MCP_WORKER_UNKNOWN/);assert.equal(f.calls.length,before);
 await f.gateway.call('sftp_plan_logs',{workerId:'w1',planFile:'plans/p.yaml',statePath:'state/p.json'});
 ({method,params}=f.calls.at(-1));assert.equal(method,'sync.planLogPaths');assert.equal(params.planFile,'plans/p.yaml');assert.equal(params.statePath,'state/p.json');
 await f.gateway.call('sftp_file_stats',{workerId:'w1',paths:['work/a']});assert.deepEqual(f.calls.at(-1).params.paths,['work/a']);
 await f.gateway.call('sftp_remote_directories',{workerId:'w1',relativePath:'sub'});assert.equal(f.calls.at(-1).params.remotePath,'/project/one/sub');
 const count=f.calls.length;await assert.rejects(f.gateway.call('sftp_remote_directories',{workerId:'w1',relativePath:'../escape'}),/MCP_PROJECT_DIRECTORY_REQUIRED/);assert.equal(f.calls.length,count);
});

test('remote directory confirmation comes from the current project grant and stable target',async()=>{
 const f=fixture();
 await assert.rejects(f.gateway.call('sftp_remote_directories',{workerId:'w1',confirm:true}),/Unknown/);
 assert.equal(f.calls.length,0);
 f.grant.permissions=[];
 await assert.rejects(f.gateway.call('sftp_remote_directories',{workerId:'w1'}),/AUTHORIZATION_REQUIRED/);
 assert.equal(f.calls.length,0);
 f.grant.permissions=['sync'];
 await f.gateway.call('sftp_remote_directories',{workerId:'w1',relativePath:'sub'});
 const sent=f.calls.at(-1);assert.equal(sent.method,'remote.listDirs');
 assert.equal(sent.params.remotePath,'/project/one/sub');assert.equal(sent.params.confirm,true);assert.equal(sent.params.pathConfirmed,true);
 const before=f.calls.length;
 await assert.rejects(f.gateway.call('sftp_remote_directories',{workerId:'w1',relativePath:'../escape'}),/MCP_PROJECT_DIRECTORY_REQUIRED/);
 assert.equal(f.calls.length,before);
 const oldOptions=f.host.sftpServerOptions;
 f.host.sftpServerOptions=row=>{f.grant.permissions=[];return oldOptions(row)};
 await assert.rejects(f.gateway.call('sftp_remote_directories',{workerId:'w1'}),/AUTHORIZATION_REQUIRED/);
 assert.equal(f.calls.length,before);
 f.grant.permissions=['sync'];
 f.host.sftpServerOptions=row=>{f.host.workerCodeSyncTargets=()=>[{...row,remotePath:'/changed'}];return oldOptions(row)};
 await assert.rejects(f.gateway.call('sftp_remote_directories',{workerId:'w1'}),/WORKER_TARGET_CHANGED/);
 assert.equal(f.calls.length,before);
 const g=fixture(),previous=vscode.workspace.workspaceFolders;
 g.host.sftpServerOptions=row=>{vscode.workspace.workspaceFolders=[{uri:{fsPath:root+'-other'}}];return {...row}};
 try{await assert.rejects(g.gateway.call('sftp_remote_directories',{workerId:'w1'}),/WORKSPACE_CHANGED/);assert.equal(g.calls.length,0)}
 finally{vscode.workspace.workspaceFolders=previous}
});

test('MCP transfer receipts retain unknown and cancelling states without retrying',async()=>{
 const f=fixture();assert.equal((await f.gateway.call('sftp_transfers',{})).ok,true);
 const unknown=await f.gateway.call('sftp_transfer_reconcile',{operationId:'op-9',operationInstanceId:'instance-1'});
 assert.deepEqual(unknown,{status:'notFound',settled:false});
 assert.equal(f.calls.at(-1).params.operationId,'op-9');assert.equal(f.calls.at(-1).params.operationInstanceId,'instance-1');
 const cancelled=await f.gateway.call('sftp_transfer_cancel',{operationId:'op-9',operationInstanceId:'instance-1',transferId:'t-1',reason:'test'});
 assert.deepEqual(cancelled,{status:'cancelling'});assert.equal(f.calls.at(-1).method,'transfers.cancel');
 assert.equal(f.calls.at(-1).params.transferId,'t-1');assert.equal(f.calls.at(-1).params.reason,'test');
 assert.deepEqual(f.calls.map(row=>row.method),['transfers.list','transfers.list','transfers.reconcile','transfers.list','transfers.cancel']);
 f.grant.permissions=[];await assert.rejects(f.gateway.call('sftp_transfer_cancel',{operationId:'op-9',operationInstanceId:'instance-1',transferId:'t-1'}),/AUTHORIZATION_REQUIRED/);
 assert.equal(f.calls.length,5);
});

test('MCP transfer list exposes only rows bound to the current project',async()=>{
 const f=fixture({responses:{'transfers.list':{ok:true,instanceId:'i',busy:{busy:true},
  operations:[{operationId:'ours',operationInstanceId:'i',origin:{localPath:root}},
   {operationId:'other',operationInstanceId:'i',origin:{localPath:root+'-other'}},
   {operationId:'old',operationInstanceId:'prior',origin:{consumerRoot:root}}],
  settledOperations:[{operationId:'done',operationInstanceId:'i',origin:{consumerRoot:root}}],
  transfers:[{operationId:'ours'},{operationId:'other',localPath:root},{operationId:'old'},
   {operationId:'done'},{operationId:'ours',operationInstanceId:'prior'},{operationId:'native',localPath:root}]}}});
 const state=await f.gateway.call('sftp_transfers',{});
 assert.deepEqual(state.operations.map(row=>row.operationId),['ours','old']);
 assert.deepEqual(state.settledOperations.map(row=>row.operationId),['done']);
 assert.deepEqual(state.transfers.map(row=>row.operationId),['ours','native']);
 assert.equal(Object.hasOwn(state,'busy'),false);
});

test('only the assigned runtime inventory can be reconciled against its configured alias',async()=>{
 const args={operationId:'read-1',operationInstanceId:'i'};
 const endpoint={id:'w1',host:'alias',username:'user',port:22,remotePath:'/project/one/.agent/simple_cluster/runtime'};
 const origin={method:'sync.projectInventory',consumerRoot:root,targets:[endpoint]};
 const f=fixture({responses:{'transfers.list':{operations:[{...args,origin}]},'transfers.reconcile':{status:'settled',settled:true}}});
 const runtime={...endpoint,projectWorkDir:'/project/one'};
 f.host.agentRuntimeUploadTargets=()=>[runtime];
 f.host.agentLifecycleObservationTarget=target=>target;
 f.host.agentLifecycleServer=async target=>({...target});
 const read=()=>f.gateway.call('sftp_transfer_reconcile',args);
 assert.equal((await read()).settled,true);
 assert.equal(f.calls.at(-1).params.consumerRoot,root);
 assert.equal((await f.gateway.call('sftp_transfer_cancel',args)).status,'identityMismatch');
 origin.method='upload.files';
 assert.equal((await read()).status,'identityMismatch');
 origin.method='sync.projectInventory';
 for(const [key,bad] of Object.entries({id:'w3',username:'other',port:2200,host:'other',remotePath:'/project/one/arbitrary'})){
  const old=endpoint[key];endpoint[key]=bad;
  assert.equal((await read()).status,'identityMismatch');endpoint[key]=old;
 }
 f.host.agentLifecycleServer=async target=>{const server={...target};runtime.remotePath+='-changed';return server};
 await assert.rejects(read(),/MCP_WORKER_TARGET_CHANGED/);
 assert.equal(f.calls.filter(row=>row.method==='transfers.reconcile').length,1);
 assert.ok(!f.calls.some(row=>row.method==='transfers.cancel'));
});

test('MCP reconciliation refuses a different original Worker without probing it',async()=>{
 const f=fixture({responses:{'transfers.list':{ok:true,operations:[{operationId:'old',operationInstanceId:'i',
  origin:{consumerRoot:root,host:'other',port:22,username:'user',remotePath:'/project/one'}}]}}});
 const result=await f.gateway.call('sftp_transfer_reconcile',{operationId:'old',operationInstanceId:'i'});
 assert.equal(result.status,'identityMismatch');assert.deepEqual(f.calls.map(call=>call.method),['transfers.list']);
});

test('MCP file observation preserves frozen per-target and root identities',async()=>{
 const f=fixture(),target={key:'k1',relativePath:'work_dirs/run1/out',type:'directory',backendToken:'b'.repeat(48),backendIndex:3,
  backendDigest:'digest',device:'42:1',inode:9,isolationRelativePath:'work_dirs/run1/.isolated-out'};
 const schema=require('../../src/mcp/ToolCatalog.ts').PROJECT_TOOLS.find(row=>row.name==='file_cleanup_observe_batch').inputSchema;
 assert.deepEqual(schema.properties.targets.items.properties.inode.type,['string','number']);
 await f.gateway.call('file_cleanup_observe_batch',{location:'worker',workerId:'w1',observationId:'obs-9',rootIdentity:{dev:'42:1',ino:'9'},targets:[target]});
 const call=f.calls.at(-1);assert.equal(call.method,'files.cleanup.observeBatch');assert.deepEqual(call.params.targets,[target]);
 assert.equal(call.params.readConcurrency,1);
 assert.deepEqual(call.params.rootIdentity,{dev:'42:1',ino:'9'});assert.equal(call.params.consumerRoot,root);assert.equal(call.params.node.id,'w1');
 assert.ok(!Object.hasOwn(call.params,'confirm'));
 const before=f.calls.length;
 await assert.rejects(f.gateway.call('file_cleanup_observe_batch',{location:'worker',workerId:'w1',observationId:'obs-9',targets:[{relativePath:'x',type:'file',key:7}]}),/must be string/);
 await assert.rejects(f.gateway.call('file_cleanup_observe_batch',{location:'worker',workerId:'w1',observationId:'obs-9',targets:[{...target,inode:{}}]}),/must be string or number/);
 assert.equal(f.calls.length,before);
});

test('staging isolation status needs the same Worker and never starts deletion review',async()=>{
 const f=fixture(),node={id:'w1',kind:'remote',root:'/project/one',host:'host1',port:22,user:'user'};
 f.host.readSimpleSftpCapabilities=async()=>({methods:['files.cleanup.status']});
 f.host.simpleSftpApiCall=async(method,params)=>{
  assert.equal(method,'files.cleanup.status');assert.equal(params.token,'isolation');
  assert.equal(params.finalizeCompleted,undefined);
  return {token:'isolation',digest:'digest',node:{...node},action:'isolate',states:['completed']};
 };
 const read=()=>f.gateway.call('file_cleanup_status',{location:'worker',workerId:'w1',token:'isolation'});
 assert.deepEqual((await read()).states,['completed']);
 node.id='w2';await assert.rejects(read(),/MCP_FILE_NODE_CHANGED/);
 delete node.id;await assert.rejects(read(),/MCP_FILE_NODE_CHANGED/);
});

test('MCP status finalizes only an observed completed cleanup and exposes failure',async()=>{
 const f=fixture(),node={id:'w1',kind:'remote',root:'/project/one',host:'host1',port:22,user:'user'},identity={path:'/project/one'};
 const status={token:'token',digest:'digest',operationId:'op',node,rootIdentity:identity,action:'delete',authorizationMode:'confirmed_paths',
  batchExecuting:false,batchReceipt:{operationId:'op',action:'delete-fast',phase:'completed',exitCode:0},
  targets:[{relativePath:'out',type:'file'}],observations:[{state:'completed'}]};
 let fail=false,finals=0;
 f.host.readSimpleSftpCapabilities=async()=>({methods:['files.cleanup.status']});
 f.host.simpleSftpApiCall=async(method,params)=>{
  assert.equal(method,'files.cleanup.status');
  if(params.finalizeCompleted){finals++;if(fail)throw Error('offline');return {...status,finalized:true};}
  return structuredClone(status);
 };
 const result=await f.gateway.call('file_cleanup_status',{location:'worker',workerId:'w1',token:'token'});
 assert.equal(result.finalized,true);assert.equal(finals,1);
 fail=true;const failed=await f.gateway.call('file_cleanup_status',{location:'worker',workerId:'w1',token:'token'});
 assert.match(failed.finalizationError,/offline/);assert.equal(finals,2);
 status.batchExecuting=true;await f.gateway.call('file_cleanup_status',{location:'worker',workerId:'w1',token:'token'});
 assert.equal(finals,2);
});

test('MCP status settles a proven stopped local executor without a second delete',async()=>{
 const f=fixture(),node={id:'local',kind:'local',root},identity={path:root};let finals=0;
 const status={token:'token',digest:'digest',operationId:'op',node,rootIdentity:identity,action:'delete',authorizationMode:'confirmed_paths',
  batchExecuting:false,batchExecutorFailed:{code:'EXITED',exitCode:1,endProof:'local_managed_exit'},targets:[{relativePath:'out',type:'file'}],observations:[{state:'completed'}]};
 f.host.reportScopeCleanupFailure=()=>'';
 f.host.readSimpleSftpCapabilities=async()=>({methods:['files.cleanup.status']});
 f.host.simpleSftpApiCall=async(method,params)=>{
  assert.equal(method,'files.cleanup.status');
  if(params.finalizeCompleted){finals++;return {...status,batchExecuting:false,finalized:true,
    completionProof:{operationId:'op',phase:'inactive',verifiedBy:'active_absence'}};}
  return structuredClone(status);
 };
 const result=await f.gateway.call('file_cleanup_status',{location:'local',token:'token'});
 assert.equal(result.finalized,true);assert.equal(finals,1);
});

test('MCP refuses a finalized response without an executor exit',async()=>{
 const f=fixture(),node={id:'local',kind:'local',root},identity={path:root};
 const status={token:'token',digest:'digest',operationId:'op',node,rootIdentity:identity,action:'delete',authorizationMode:'confirmed_paths',
  batchExecuting:false,targets:[{relativePath:'out',type:'file'}],observations:[{state:'completed'}]};
 f.host.simpleSftpApiCall=async(_method,params)=>params.finalizeCompleted ? {...status,finalized:true,
  completionProof:{operationId:'op',phase:'inactive',verifiedBy:'active_absence'}} : status;
 const result=await f.gateway.call('file_cleanup_status',{location:'local',token:'token'});
 assert.match(result.finalizationError,/CLEANUP_FINALIZATION_UNVERIFIED/);
});

test('MCP status distinguishes a structured response from a remote window exit',async()=>{
 const f=fixture(),node={id:'w1',kind:'remote',root:'/project/one',host:'host1',port:22,user:'user'};
 const status={token:'token',digest:'digest',operationId:'op',node,action:'delete',authorizationMode:'confirmed_paths',
  batchExecuting:false,batchExecutorFailed:{code:'EXITED',exitCode:1,endProof:'structured_response'},targets:[]};
 f.host.reportScopeCleanupFailure=()=>'';
 f.host.simpleSftpApiCall=async(method)=>{assert.equal(method,'files.cleanup.status');return structuredClone(status)};
 assert.equal((await f.gateway.call('file_cleanup_status',{location:'worker',workerId:'w1',token:'token'})).executionOutcome,'unknown');
 status.batchExecutorFailed.endProof='remote_window_exit';
 assert.equal((await f.gateway.call('file_cleanup_status',{location:'worker',workerId:'w1',token:'token'})).executionOutcome,'failed');
});

test('MCP SFTP preserves backend inventory refusal',async()=>{
 const f=fixture({failureMethod:'sync.projectInventory'});
 await assert.rejects(f.gateway.call('sftp_inventory',{workerId:'w1'}),/远端项目清单无效/);
 assert.deepEqual(f.calls.map(row=>row.method),['sync.projectInventory']);
});

test('MCP SFTP status and server list preserve only observed metadata',async()=>{
 const status={ok:true,serverConfigFile:'C:/fixture/servers.json'},servers={ok:true,activeServerId:'s1',servers:[{id:'s1',label:'gpu1'}]};
 const f=fixture({responses:{status,'servers.list':servers}});
 assert.deepEqual(await f.gateway.call('sftp_status',{}),status);assert.deepEqual(await f.gateway.call('sftp_servers',{}),servers);
 const missing=fixture({responses:{status:{ok:true}}});assert.deepEqual(await missing.gateway.call('sftp_status',{}),{ok:true});
});

test('MCP target update requires human approval before forwarding a scoped patch',async()=>{
 const f=fixture(),old=vscode.window.showWarningMessage;let answer;
 vscode.window.showWarningMessage=async()=>answer;
 try{
  await assert.rejects(f.gateway.call('sftp_target_update',{patch:{host:'gpu1'}}),/USER_APPROVAL_REQUIRED/);
  assert.equal(f.calls.length,0);
  answer='确认执行';await f.gateway.call('sftp_target_update',{patch:{host:'gpu1'}});
  assert.equal(f.calls[0].method,'target.update');assert.deepEqual(f.calls[0].params.patch,{host:'gpu1'});
  assert.equal(f.calls[0].params.localPath,root);assert.equal(f.calls[0].params.confirm,true);assert.equal(f.calls[0].params.pathConfirmed,true);
  await assert.rejects(f.gateway.call('sftp_target_update',{patch:{unknown:'x'}}),/Unknown/);
  assert.equal(f.calls.length,1);
 }finally{vscode.window.showWarningMessage=old}
});

test('MCP target update preserves the backend decision on an empty patch',async()=>{
 const f=fixture({failureMethod:'target.update'}),old=vscode.window.showWarningMessage;
 vscode.window.showWarningMessage=async()=>'确认执行';
 try{
  await assert.rejects(f.gateway.call('sftp_target_update',{patch:{}}),/远端项目清单无效/);
  assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].params.patch,{});
  assert.equal(f.calls[0].params.localPath,root);assert.equal(f.calls[0].params.pathConfirmed,true);
 }finally{vscode.window.showWarningMessage=old}
});

test('MCP server save requires approval and preserves activation and profile',async()=>{
 const f=fixture(),old=vscode.window.showWarningMessage;let answer;
 const server={label:'fixture',host:'host1',port:22,username:'user',remotePath:'/project/one'};
 vscode.window.showWarningMessage=async()=>answer;
 try{
  await assert.rejects(f.gateway.call('sftp_server_save',{server,setActive:true}),/USER_APPROVAL_REQUIRED/);
  assert.equal(f.calls.length,0);
  answer='确认执行';await f.gateway.call('sftp_server_save',{server,setActive:true});
  assert.equal(f.calls[0].method,'servers.save');assert.deepEqual(f.calls[0].params.server,server);
  assert.equal(f.calls[0].params.setActive,true);assert.equal(f.calls[0].params.confirm,true);
  await assert.rejects(f.gateway.call('sftp_server_save',{server:{...server,unknown:'x'}}),/Unknown/);
  assert.equal(f.calls.length,1);
 }finally{vscode.window.showWarningMessage=old}
});

test('MCP server removal exposes approval cancellation and backend refusal',async()=>{
 const f=fixture({failureMethod:'servers.delete'}),old=vscode.window.showWarningMessage;let answer;
 vscode.window.showWarningMessage=async()=>answer;
 try{
  await assert.rejects(f.gateway.call('sftp_server_delete',{id:'profile-1'}),/USER_APPROVAL_REQUIRED/);
  assert.equal(f.calls.length,0);
  answer='确认执行';await assert.rejects(f.gateway.call('sftp_server_delete',{id:'profile-1'}),/远端项目清单无效/);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].params.id,'profile-1');
 }finally{vscode.window.showWarningMessage=old}
});

test('MCP SFTP transfers preserve both targets and project authorization',async()=>{
 const f=fixture();
 await f.gateway.call('sftp_from_remote',{workerId:'w1'});
 assert.equal(f.calls.at(-1).method,'sync.fromRemote');assert.equal(f.calls.at(-1).params.localPath,root);
 assert.equal(f.calls.at(-1).params.server.id,'w1');assert.equal(f.calls.at(-1).params.confirm,true);assert.equal(f.calls.at(-1).params.pathConfirmed,true);
 await assert.rejects(f.gateway.call('sftp_from_remote',{}),/workerId is required/);
 await f.gateway.call('sftp_download_paths',{workerId:'w1',paths:['work/a']});
 let {method,params}=f.calls.at(-1);assert.equal(method,'sync.downloadPaths');assert.deepEqual(params.paths,['work/a']);assert.equal(params.server.id,'w1');assert.equal(params.confirm,true);assert.equal(params.pathConfirmed,true);
 const entries=[{remotePath:'work/a.csv',localRelativePath:'tmp/a.csv',bytes:3,sha256:'a'.repeat(64)}];
 await f.gateway.call('sftp_download_mapped',{workerId:'w1',entries});params=f.calls.at(-1).params;assert.deepEqual(params.entries,entries);assert.equal(params.memoryOnly,true);assert.equal(params.kind,'files');assert.equal(params.metricsOnly,undefined);
 await f.gateway.call('sftp_worker_sync',{sourceWorkerId:'w1',destinationWorkerId:'w2',paths:['work_dirs/run'],compression:'none'});
 params=f.calls.at(-1).params;assert.equal(params.source.id,'w1');assert.equal(params.destination.id,'w2');assert.deepEqual(params.relativePaths,['work_dirs/run']);
 f.grant.workers=f.grant.workers.filter(row=>row.id!=='w2');const before=f.calls.length;
 await assert.rejects(f.gateway.call('sftp_worker_sync',{sourceWorkerId:'w1',destinationWorkerId:'w2',paths:['work_dirs/run']}),/WORKER_NOT_AUTHORIZED/);assert.equal(f.calls.length,before);
 f.grant.permissions=[];await assert.rejects(f.gateway.call('sftp_from_remote',{workerId:'w1'}),/AUTHORIZATION_REQUIRED/);assert.equal(f.calls.length,before);
});

test('MCP transfer tools reject missing and extra fields before business calls',async()=>{
 const f=fixture();
 for(const [name,args] of [
  ['sftp_from_remote',{}],
  ['sftp_download_paths',{workerId:'w1'}],
  ['sftp_download_mapped',{workerId:'w1'}],
  ['sftp_upload_files',{workerId:'w1'}],
  ['sftp_upload_workspace',{}],
  ['sftp_worker_sync',{sourceWorkerId:'w1',paths:['work']}],
  ['sftp_worker_sync',{sourceWorkerId:'w1',destinationWorkerId:'w2'}],
  ['sftp_download_scope',{paths:['work']}],
  ['sftp_handoff',{}],
  ['sftp_handoff',{workerId:'w1',unexpected:true}],
 ]) await assert.rejects(f.gateway.call(name,args));
 assert.equal(f.calls.length,0);
});

test('MCP Worker directory and batch variants retain targets and authorization',async()=>{
 const f=fixture();
 await f.gateway.call('sftp_worker_directory',{sourceWorkerId:'w1',destinationWorkerId:'w2',relativePath:'work_dirs/run'});
 let call=f.calls.at(-1);assert.equal(call.method,'sync.serverToServer');assert.equal(call.params.directory,true);
 assert.equal(call.params.relativePath,'work_dirs/run');assert.equal(call.params.source.id,'w1');assert.equal(call.params.destination.id,'w2');
 assert.equal(call.params.confirm,true);assert.equal(call.params.pathConfirmed,true);
 await f.gateway.call('sftp_worker_batch',{sourceWorkerId:'w1',destinationWorkerId:'w2',relativePaths:['work_dirs/run/a']});
 call=f.calls.at(-1);assert.equal(call.method,'sync.serverToServerBatch');assert.deepEqual(call.params.relativePaths,['work_dirs/run/a']);
 assert.equal(call.params.source.id,'w1');assert.equal(call.params.destination.id,'w2');
 assert.equal(call.params.confirm,true);assert.equal(call.params.pathConfirmed,true);
 f.grant.workers=f.grant.workers.filter(row=>row.id!=='w2');const before=f.calls.length;
 for(const [name,args] of [['sftp_worker_directory',{relativePath:'work_dirs/run'}],['sftp_worker_batch',{relativePaths:['work_dirs/run/a']}]])
  await assert.rejects(f.gateway.call(name,{sourceWorkerId:'w1',destinationWorkerId:'w2',...args}),/WORKER_NOT_AUTHORIZED/);
 assert.equal(f.calls.length,before);
});

test('MCP exact-path downloads cannot select the project root',async()=>{
 const f=fixture();
 for(const paths of [[],[''],['.'],['./'],['/'],['work/..'],['../outside'],['work/../../outside'],['/absolute/file'],['C:\\outside']])
  await assert.rejects(f.gateway.call('sftp_download_paths',{workerId:'w1',paths}),/MCP_PROJECT_PATH_REQUIRED/);
 assert.equal(f.calls.length,0);
});

test('MCP file uploads bind exact workspace paths',async()=>{
 const f=fixture(),file=path.join(root,'fixture-upload.txt');fs.writeFileSync(file,'fixture','utf8');
 await f.gateway.call('sftp_upload_files',{workerId:'w1',files:['fixture-upload.txt']});
 let call=f.calls.at(-1);assert.equal(call.method,'upload.files');
 assert.deepEqual(call.params.files,[{localPath:file,remoteName:'fixture-upload.txt'}]);
 assert.equal(call.params.server.id,'w1');assert.equal(call.params.localBase,root);
 const before=f.calls.length;
 await assert.rejects(f.gateway.call('sftp_upload_files',{workerId:'w1',files:['../outside']}),/MCP_PROJECT_FILE_REQUIRED/);
 assert.equal(f.calls.length,before);
});

test('MCP workspace upload forwards the scoped manifest without pruning',async()=>{
 const f=fixture(),manifest={'model.py':{size:7}},builds=[];
 f.host.buildDistributedJobCodeManifest=async(...args)=>{builds.push(args);return manifest};
 await f.gateway.call('sftp_upload_workspace',{workerId:'w1'});
 const call=f.calls.at(-1);assert.equal(call.method,'upload.workspace');
 assert.deepEqual(builds,[[root,false]]);assert.deepEqual(call.params.manifest,manifest);
 assert.equal(call.params.server.id,'w1');assert.equal(call.params.pruneManagedFiles,false);assert.equal(call.params.transientManifest,true);
 f.grant.permissions=[];await assert.rejects(f.gateway.call('sftp_upload_workspace',{workerId:'w1'}),/AUTHORIZATION_REQUIRED/);
 assert.equal(f.calls.length,1);
});

test('MCP remote download requests the selected saved scope',async()=>{
 const f=fixture();await f.gateway.call('sftp_from_remote',{workerId:'w1'});
 const call=f.calls.at(-1);assert.equal(call.method,'sync.fromRemote');
 assert.equal(call.params.server.id,'w1');assert.equal(call.params.localPath,root);
 assert.equal(call.params.requireSavedScope,true);assert.equal(call.params.confirm,true);assert.equal(call.params.pathConfirmed,true);
 assert.deepEqual(call.params.expectedDownloadScope,{paths:['work/a'],extensions:['*'],maxFileSizeMB:64});
});

test('MCP transfer review stops before sending when cancelled or authorization changes',async()=>{
 const old=vscode.window.showWarningMessage;
 try{
  const f=fixture(),args={workerId:'w1',paths:['work/a']};
  vscode.window.showWarningMessage=async()=>undefined;
  await assert.rejects(f.gateway.call('sftp_download_paths',args),/MCP_USER_APPROVAL_REQUIRED/);
  assert.equal(f.calls.length,0);
  vscode.window.showWarningMessage=async()=>{f.grant.permissions=[];return '确认执行'};
  await assert.rejects(f.gateway.call('sftp_download_paths',args),/AUTHORIZATION_REQUIRED/);
  assert.equal(f.calls.length,0);
 }finally{vscode.window.showWarningMessage=old}
});

test('MCP saved download review freezes the selected scope and Worker',async()=>{
 const old=vscode.window.showWarningMessage,f=fixture();let detail='';
 try{
  vscode.window.showWarningMessage=async(_message,options)=>{detail=options.detail;f.workers[0].remotePath='/changed';return '确认执行'};
  await assert.rejects(f.gateway.call('sftp_from_remote',{workerId:'w1'}),/WORKER_TARGET_CHANGED/);
  assert.match(detail,/work\/a/);assert.deepEqual(f.calls.map(call=>call.method),['downloadScope.read']);
 }finally{vscode.window.showWarningMessage=old}
});

test('MCP handoff requests upload to the selected Worker',async()=>{
 const f=fixture();await f.gateway.call('sftp_handoff',{workerId:'w1'});
 const call=f.calls.at(-1);assert.equal(call.method,'handoff.markReady');
 assert.equal(call.params.server.id,'w1');assert.equal(call.params.localPath,root);
 assert.equal(call.params.upload,true);assert.equal(call.params.confirm,true);assert.equal(call.params.pathConfirmed,true);
});

test('MCP scope and handoff remain bound to the authorized Worker',async()=>{
 const f=fixture();
 await f.gateway.call('sftp_download_scope',{workerId:'w1',paths:['experiments/results'],extensions:['.csv'],maxFileSizeMB:64});
 let call=f.calls.at(-1);assert.equal(call.method,'downloadScope.configure');
 assert.deepEqual(call.params.paths,['experiments/results']);assert.deepEqual(call.params.extensions,['.csv']);
 assert.equal(call.params.maxFileSizeMB,64);assert.equal(call.params.server.id,'w1');assert.equal(call.params.localPath,root);
 assert.equal(call.params.confirm,true);assert.equal(call.params.pathConfirmed,true);
 await f.gateway.call('sftp_handoff',{workerId:'w1'});call=f.calls.at(-1);
 assert.equal(call.method,'handoff.markReady');assert.equal(call.params.server.id,'w1');assert.equal(call.params.localPath,root);
 f.grant.permissions=[];await assert.rejects(f.gateway.call('sftp_handoff',{workerId:'w1'}),/AUTHORIZATION_REQUIRED/);
 assert.equal(f.calls.length,3);
});

test('MCP generic memory reads require companion support and current authorization',async()=>{
 const f=fixture(),args={workerId:'w1',entries:[{remotePath:'work/model.pt',localRelativePath:'work/model.pt',bytes:3,sha256:'a'.repeat(64)}]};
 f.host.simpleSftpCapability=async()=>({methodOptions:{'sync.downloadMappedPaths':{}}});
 await assert.rejects(f.gateway.call('sftp_download_mapped',args),/不支持普通文件/);assert.equal(f.calls.length,0);
 f.host.simpleSftpCapability=async()=>{f.grant.permissions=[];return {methodOptions:{'sync.downloadMappedPaths':{memoryGeneralFiles:1}}};};
 await assert.rejects(f.gateway.call('sftp_download_mapped',args),/AUTHORIZATION_REQUIRED/);assert.equal(f.calls.length,0);
});

test('workspace upload Worker identity disambiguates same-connection transfer review',async()=>{
 const f=fixture();Object.assign(f.workers[1],{host:'host1',port:22,user:'user',remotePath:'/project/one'});
 f.grant.workers=f.workers.map(({id,host,port,user,remotePath})=>({id,host,port,user,projectRoot:remotePath}));
 f.host.buildDistributedJobCodeManifest=async()=>({'model.py':{size:7}});
 let origin;
 f.host.simpleSftpApiCall=async(method,params)=>{
  f.calls.push({method,params});
  if(method==='upload.workspace') {origin={id:params.server.id,targetId:params.server.id,localPath:root,host:params.server.host,port:params.server.port,username:params.server.user,remotePath:params.server.remotePath};return {ok:true}}
  if(method==='transfers.list')return {operations:[{operationId:'op-1',operationInstanceId:'instance-1',origin}]};
  if(method==='transfers.reconcile')return {status:'outcomeUnknown',settled:false};
  if(method==='transfers.cancel')return {status:'cancelling'};
  throw Error('unexpected '+method);
 };
 await f.gateway.call('sftp_upload_workspace',{workerId:'w2'});assert.equal(origin.id,'w2');
 const args={operationId:'op-1',operationInstanceId:'instance-1'};
 assert.equal((await f.gateway.call('sftp_transfer_reconcile',args)).status,'outcomeUnknown');
 assert.equal((await f.gateway.call('sftp_transfer_cancel',args)).status,'cancelling');
 assert.deepEqual(f.calls.map(call=>call.method),['upload.workspace','transfers.list','transfers.reconcile','transfers.list','transfers.cancel']);
 delete origin.id;const count=f.calls.length;
 assert.equal((await f.gateway.call('sftp_transfer_reconcile',args)).status,'outcomeUnknown');
 assert.deepEqual(f.calls.slice(count).map(call=>call.method),['transfers.list']);
 origin={method:'upload.files',id:'w2',localPath:root,host:'host1',port:22,username:'user',remotePath:'/project/one'};
 const start=f.calls.length;
 assert.equal((await f.gateway.call('sftp_transfer_reconcile',args)).status,'outcomeUnknown');
 assert.equal((await f.gateway.call('sftp_transfer_cancel',args)).status,'cancelling');
 assert.deepEqual(f.calls.slice(start).map(call=>call.method),['transfers.list','transfers.reconcile','transfers.list','transfers.cancel']);
 delete origin.id;const ambiguous=f.calls.length;
 assert.equal((await f.gateway.call('sftp_transfer_cancel',args)).status,'outcomeUnknown');
 assert.deepEqual(f.calls.slice(ambiguous).map(call=>call.method),['transfers.list']);
});
