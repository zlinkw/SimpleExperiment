const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {ProjectGateway}=require('../../src/mcp/ProjectGateway.ts');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const {mcpInvocation}=require('../../src/mcp/Invocation.ts');

function fixture(){
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const method=cls.members.find(n=>n.name?.getText(tree)==='apiAgentLifecycle'),projection=cls.members.find(n=>n.name?.getText(tree)==='agentLifecycleObservationTarget'),api=cls.members.find(n=>n.name?.getText(tree)==='createLocalApiMethods');
 const props=[];function visit(n){if(ts.isPropertyAssignment(n)&&['"agents.lifecycle"','"workers.configure"'].includes(n.name.getText(tree)))props.push(n.getText(tree));ts.forEachChild(n,visit)}visit(api);assert.equal(props.length,2);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'agent-mcp-')),calls=[];let answer,change=()=>{};
 const scope={path,structuredClone,isDeepStrictEqual:(a,b)=>require('node:util').isDeepStrictEqual(structuredClone(a),structuredClone(b)),mcpInvocation,
  sharedConnectionProfile:()=>({values:{}}),workspaceRoot:()=>root,
  stringArrayField:(v,k)=>v[k]||[],AgentRuntimeScope_1:{selectAgentRuntimeTargets:(rows,ids)=>rows.filter(row=>ids.includes(row.id))},
  AgentTmuxPolicy_1:{defaultAgentTmuxSessionName:(_r,id)=>'simple-worker-'+id+'-agent',defaultAgentTmuxWindowName:()=> 'agent'},
  RuntimeManifest_1:{CURRENT_RUNTIME_VERSION:'1',sha256Text:()=> 'digest'},fs:{readFile:async()=>''},__dirname:root,
  SshTransportIdentity_1:{resolveOpenSshBinding:async()=>({hostname:'example',user:'default-user',port:22})},
  normalizeRemoteWriteTargets:x=>x,confirmationRequired:()=>Error('confirmation required'),UiCommandCancelled:class extends Error{},
  vscode:{window:{showWarningMessage:async()=>{change();return answer}}}};
 const Host=vm.runInNewContext(ts.transpileModule(`class Host{${projection.getText(tree)} ${method.getText(tree)} methods(){return {${props.join(',')}}}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,scope);
 const host=new Host(),worker={id:'w',workerHost:'example',workerUser:'',workerSshPort:22,agentProjectDir:'/srv/project',agentInstallDir:'/srv/agent',remoteAgentHost:'127.0.0.1',remoteAgentPort:18765};
 Object.assign(host,{setupConfig:{workerTunnels:[worker],remoteTmuxSessionPrefix:'simple',condaEnv:''},tunnelConfig:{token:''},
  captureProjectContext:()=>({root}),projectContextIsCurrent:owner=>owner.root===root&&!host.changed,
  agentRuntimeUploadTargets:()=>[{id:'w',host:'example',port:22,user:'',remotePath:'/srv/agent/simple_cluster/runtime'}],
  agentRuntimeDirs:()=>({workDir:'/srv/project/code',installDir:'/srv/agent'}),
  agentLifecycleServer:async()=>({host:'example',user:'',port:22}),
  agentLifecycleForTarget:async(_target,action)=>{calls.push(action);return {ok:true,status:'stopped'}},
  saveWorkerConfigFromUi:async message=>{message._assertApiCurrent();calls.push(message.patch);return {ok:true,workerId:'w',worker:message.patch,gpuQuotaPolicy:{status:'not_sent'}}}});
 const grant=createProjectAuthorization(root),workers=()=>[{id:'w',host:'example',port:22,user:'',projectRoot:'/srv/project/code'}];
 const gateway=new ProjectGateway({root:()=>root,workers,store:{get:()=>grant},methods:()=>host.methods(),approve:async()=>true});
 return {host,gateway,calls,grant,setAnswer:v=>answer=v,setChange:v=>change=v};
}

test('MCP Agent lifecycle uses native confirmation and preserves selected Worker target',async()=>{
 const f=fixture();await assert.rejects(f.gateway.call('agent_stop',{serverIds:['w']}),/取消/);assert.deepEqual(f.calls,[]);
 f.setAnswer('确认执行');const result=await f.gateway.call('agent_stop',{serverIds:['w']});assert.equal(result.results[0].id,'w');assert.deepEqual(f.calls,['stop']);
 f.setChange(()=>{f.host.setupConfig.workerTunnels[0].workerHost='changed'});await assert.rejects(f.gateway.call('agent_stop',{serverIds:['w']}),/MCP_WORKER_TARGET_CHANGED/);assert.deepEqual(f.calls,['stop']);
});

test('MCP Worker configuration requires native confirmation and respects revoked permission',async()=>{
 const f=fixture(),args={workerId:'w',patch:{workerUser:'',workerHost:'new.example',workerSshPort:2222,projectWorkDir:'/srv/project/code'}};
 await assert.rejects(f.gateway.call('worker_configure',args),/取消/);assert.deepEqual(f.calls,[]);
 f.setAnswer('保存配置');await f.gateway.call('worker_configure',args);assert.equal(f.calls.length,1);
 f.setChange(()=>{f.grant.permissions=[]});await assert.rejects(f.gateway.call('worker_configure',args),/AUTHORIZATION_REQUIRED/);assert.equal(f.calls.length,1);
});

test('Agent Host forwards the exact unverified window for native review and preserves SSH binding',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const method=cls.members.find(n=>n.name?.getText(tree)==='agentLifecycleForTarget'),projection=cls.members.find(n=>n.name?.getText(tree)==='agentLifecycleObservationTarget');
 const calls=[],handoffs=[],binding={hostname:'example',user:'ssh-default',port:22};let cancel=true,missing=false;
 const observed={ok:true,bound:false,window:{server:'31',session:'worker',windowId:'@12',windowName:'agent'},contract:{projectDir:'/real/project',installDir:'/real/install',stateDir:'/real/state'}};
 const scope={structuredClone,isDeepStrictEqual:(a,b)=>require('node:util').isDeepStrictEqual(structuredClone(a),structuredClone(b)),UiCommandCancelled:class extends Error{},SIMPLE_SFTP_EXTENSION_ID:'sftp',
  require:()=>({compareSemanticVersions:()=>1,registerChatHandoff:(method,request)=>{
   const handoff={id:'scoped-chat-'+handoffs.length,method,request,disposed:false};handoffs.push(handoff);
   return {id:handoff.id,dispose(){handoff.disposed=true}};
  }}),sharedConnectionProfile:()=>({values:{}}),workspaceRoot:()=>'/workspace',
  effectiveWorkerCondaEnv:()=>'',RuntimeManifest_1:{CURRENT_RUNTIME_VERSION:'1'},
  AgentTmuxPolicy_1:{defaultAgentTmuxSessionName:()=> 'worker',defaultAgentTmuxWindowName:()=> 'agent'},
  SshTransportIdentity_1:{resolveOpenSshBinding:async()=>binding,assertOpenSshBinding:async value=>assert.equal(value,binding)},
  vscode:{extensions:{getExtension:()=>({packageJSON:{version:'1'}})},commands:{executeCommand:async(_name,request)=>{
   if(request.action==='inspectWindow')return missing?{ok:true,bound:false,window:{},contract:observed.contract}:observed;
   assert.equal(request.expectedWindow,observed.window);assert.equal(request.projectDir,'/real/project');assert.equal(request.server.sshBinding,binding);
   const handoff=handoffs.at(-1);assert.equal(request._chatConfirmationId,handoff.id);assert.equal(handoff.method,'agents.lifecycle');
   assert.equal(handoff.request.expectedWindow,observed.window);assert.equal(handoff.disposed,false);
   if(cancel)throw Error('AGENT_WINDOW_SELECTION_CANCELLED');
   await request.assertCurrent();await request.beforeAgentMutation();calls.push('remote');return {ok:true,status:'stopped'};
  }}}};
 const Host=vm.runInNewContext(ts.transpileModule(`class Host{${projection.getText(tree)} ${method.getText(tree)}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,scope);
 const host=new Host(),config={id:'w',agentProjectDir:'/project',agentInstallDir:'/install'};
 Object.assign(host,{context:{},setupConfig:{workerTunnels:[config]},tunnelConfig:{},captureProjectContext:()=>({root:'/workspace'}),projectContextIsCurrent:()=>true,
  simpleSftpCapability:async()=>({methodOptions:{'agents.lifecycle':{rootMapping:1,windowBinding:1}}}),agentRuntimeDirs:()=>({workDir:'/project',installDir:'/install'}),
  agentLifecycleServer:async()=>({host:'example',user:'',port:22}),invalidateProjectFileIndexes:async()=>calls.push('invalidate')});
 await assert.rejects(host.agentLifecycleForTarget({id:'w'},'inspect',undefined,false,undefined,undefined,undefined,false,'/project/private/isolated.sock'),/AGENT_ISOLATION_UNSUPPORTED/);
 assert.equal(handoffs.length,0);assert.deepEqual(calls,[]);
 await assert.rejects(host.agentLifecycleForTarget({id:'w'},'stop'),/CANCELLED/);assert.deepEqual(calls,[]);
 assert.equal(handoffs.length,1);assert.equal(handoffs[0].disposed,true);
 cancel=false;await host.agentLifecycleForTarget({id:'w'},'stop');assert.deepEqual(calls,['invalidate','remote','invalidate']);
 assert.equal(handoffs.length,2);assert.equal(handoffs[1].disposed,true);
 calls.length=0;missing=true;const absent=await host.agentLifecycleForTarget({id:'w'},'stop');assert.equal(absent.status,'absent');assert.deepEqual(calls,[]);
 assert.equal(handoffs.length,2);

 const socket='/project/private/isolated.sock',digest='d'.repeat(64);
 const closed={...observed.window,paneId:'%0',cwd:'/project',socket,socketIdentity:[21,42]};
 const capability={rootMapping:1,windowBinding:1,isolatedTmuxSocket:1};
 host.simpleSftpCapability=async()=>({methodOptions:{'agents.lifecycle':capability}});
 const resume=(action,approved)=>host.agentLifecycleForTarget({id:'w'},action,undefined,action==='migrate',digest,undefined,approved,false,socket,closed);
 for(const action of ['inspect','migrate'])await assert.rejects(resume(action),/AGENT_ISOLATION_UNSUPPORTED/);
 assert.equal(handoffs.length,2);assert.deepEqual(calls,[]);
 capability.isolatedClosedWindow=1;
 await assert.rejects(resume('migrate',{...binding,hostname:'other'}),/MCP_WORKER_TARGET_CHANGED/);
 assert.equal(handoffs.length,2);
 scope.vscode.commands.executeCommand=async(name,request)=>{
  assert.equal(name,'simpleSftp.agentLifecycle');assert.equal(request.server.sshBinding,binding);
  assert.equal(request.isolatedClosedWindow,closed);assert.equal(request.isolatedTmuxSocket,socket);assert.equal(request.migrationDigest,digest);
  assert.equal(request.confirm,request.action==='migrate');assert.equal(request.pathConfirmed,request.confirm);
  assert.equal(request.expectedWindow,undefined);assert.equal(request._chatConfirmationId,handoffs.at(-1).id);
  await request.assertCurrent();calls.push(request.action);
  if(request.action==='inspect')return {ok:false,code:'AGENT_LEGACY_STATE_UNVERIFIED',evidence:{migration:{digest,tmuxWindow:closed,runningVersion:null}}};
  assert.equal(request.action,'migrate');await request.beforeAgentMutation();return {ok:true,status:'migrated',resumedAfterClose:true};
 };
 const before=await resume('inspect');assert.equal(before.status,'legacy');assert.equal(before.legacyMigration.tmuxWindow,closed);
 assert.equal((await resume('migrate',binding)).resumedAfterClose,true);
 assert.deepEqual(calls,['inspect','migrate','invalidate','invalidate']);
 assert.equal(handoffs.length,4);assert.ok(handoffs.every(row=>row.disposed));
});

test('SSH alias keeps its configured default user and port when Worker fields use defaults',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const method=cls.members.find(n=>n.name?.getText(tree)==='agentLifecycleServer');
 const Host=vm.runInNewContext(ts.transpileModule(`class Host{${method.getText(tree)}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {SshTransportIdentity_1:{inspectOpenSshAlias:async()=>({ok:true,hostname:'actual.example',user:'ssh-default',port:'2222'})}});
 const host=new Host();host.setupConfig={workerTunnels:[{id:'w',sshConfigAlias:'alias',workerHost:'',workerUser:'',workerSshPort:22}]};
 host.sftpServerOptions=()=>({host:'alias',user:'',port:22});
 const result=await host.agentLifecycleServer({id:'w',host:'alias',port:22});assert.equal(result.host,'alias');assert.equal(result.networkHost,'actual.example');
});

test('first Agent preparation resolves the current branch without checking research Conda',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const method=cls.members.find(n=>n.name?.getText(tree)==='prepareAgentsForFirstRun').getText(tree);
 assert.match(method,/resolveCreatedBranchAgentBindings\(\[\],\s*\(\)\s*=>\s*\{\}/);assert.doesNotMatch(method,/assertExecutionCondaEnvReady/);
});


test('MCP per-card quota map preserves zero, clear, and native review',async()=>{
 const f=fixture(); f.setAnswer('保存配置');
 const patch={gpuCardOverrides:{'0':{gpuJobsPerCard:0},'1':{gpuMinFreeMemoryGb:''}}};
 const result=await f.gateway.call('worker_configure',{workerId:'w',patch});
 assert.deepEqual(result.worker,patch);assert.deepEqual(f.calls[0],patch);
 const schema=require('../../src/mcp/ToolResults.ts').toolOutputSchema('operation_get').anyOf[0].allOf.find(row=>row.if.properties.tool.const==='worker_configure').then.properties.result;
 const validate=new (require('@modelcontextprotocol/sdk/validation/ajv').AjvJsonSchemaValidator)().getValidator(schema);
 assert.equal(validate(result).valid,true);
 await f.gateway.call('worker_configure',{workerId:'w',patch:{gpuCardOverrides:{}}});
 assert.deepEqual(f.calls[1],{gpuCardOverrides:{}});
 await assert.rejects(f.gateway.call('worker_configure',{workerId:'w',patch:{gpuCardOverrides:{'0':{unexpected:1}}}}),/Unknown/);
});


test('Agent stop and inspect bind only the action target while retaining launch configuration guards',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const methods=['agentLifecycleObservationTarget','apiAgentLifecycle','agentLifecycleForTarget'].map(name=>cls.members.find(n=>n.name?.getText(tree)===name).getText(tree));
 async function scenario(action,phase,change){
  const events=[],binding={hostname:'example',user:'user',port:22};let host,authorized=true,generation=0;
  const worker={id:'w',enabled:true,displayName:'Worker',workerHost:'example',workerUser:'user',workerSshPort:22,sshConfigAlias:'',agentProjectDir:'/parent',projectWorkDir:'/parent/code',agentInstallDir:'/agent',agentStateDir:'/state',workerStateDir:'/machine',remoteAgentHost:'127.0.0.1',remoteAgentPort:18765};
  const mutate=()=>{if(change==='harmless'){worker.displayName='New label';worker.gpuCardOverrides={'0':{gpuJobsPerCard:0}};host.setupConfig.condaEnv='other';host.resetClient();}
   if(change==='ssh')worker.workerHost='other';if(change==='alias')worker.sshConfigAlias='other';
   if(change==='root')worker.agentStateDir='/other';if(change==='window')host.setupConfig.remoteTmuxSessionPrefix='other';
   if(change==='endpoint')worker.remoteAgentPort=18888;if(change==='token')host.tunnelConfig.token='changed';if(change==='disabled')worker.enabled=false;if(change==='permission')authorized=false;if(change==='project')generation++;};
  const scope={path,structuredClone,isDeepStrictEqual:(a,b)=>require('node:util').isDeepStrictEqual(structuredClone(a),structuredClone(b)),
   stringArrayField:(v,k)=>v[k]||[],AgentRuntimeScope_1:{selectAgentRuntimeTargets:(rows,ids)=>rows.filter(row=>ids.includes(row.id))},
   AgentTmuxPolicy_1:{defaultAgentTmuxSessionName:(_r,id,p)=>`${p}-${id}-agent`,defaultAgentTmuxWindowName:()=> 'agent'},
   RuntimeManifest_1:{CURRENT_RUNTIME_VERSION:'1',sha256Text:()=> 'hash'},fs:{readFile:async()=>''},__dirname:'/fixture',
   mcpInvocation:{getStore:()=>({permission:()=>{if(!authorized)throw Error('AUTHORIZATION_REQUIRED')}})},
   sharedConnectionProfile:()=>({values:{}}),workspaceRoot:()=>'/workspace',effectiveWorkerCondaEnv:(_c,v)=>v,
   normalizeRemoteWriteTargets:x=>x,confirmationRequired:()=>Error('confirmation required'),UiCommandCancelled:class extends Error{},
   SIMPLE_SFTP_EXTENSION_ID:'sftp',require:()=>({compareSemanticVersions:()=>1,registerChatHandoff:()=>undefined}),
   SshTransportIdentity_1:{resolveOpenSshBinding:async()=>{if(phase==='ssh')mutate();return binding},assertOpenSshBinding:async()=>{}},
   vscode:{extensions:{getExtension:()=>({packageJSON:{version:'1'}})},window:{showWarningMessage:async()=> '确认执行'},
    commands:{executeCommand:async(_name,request)=>{if(request.action==='inspectWindow'){
     if(phase==='window')mutate();return {ok:true,window:{server:'31',session:'simple-w-agent',windowId:'@12',windowName:'agent'},contract:{projectDir:'/parent/code',installDir:'/agent',stateDir:'/state'}};}
     await request.assertCurrent();if(request.beforeAgentMutation&&request.action!=='inspect')await request.beforeAgentMutation();
     events.push({action:request.action,window:request.expectedWindow,server:request.server});if(phase==='after')mutate();return {ok:true,status:request.action==='stop'?'stopped':'running'};}}}};
  const Host=vm.runInNewContext(ts.transpileModule(`class Host{${methods.join('\n')}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,scope);host=new Host();
  Object.assign(host,{context:{},setupConfig:{workerTunnels:[worker],remoteTmuxSessionPrefix:'simple',condaEnv:'old'},tunnelConfig:{token:'token'},client:{},
   resetClient(){this.client={}},captureProjectContext:()=>({generation}),projectContextIsCurrent:owner=>owner.generation===generation,
   agentRuntimeDirs:(parent,install,work)=>({workDir:work||parent,installDir:install}),
   agentRuntimeUploadTargets:()=>worker.enabled?[{id:'w',label:worker.displayName,host:worker.workerHost,user:worker.workerUser,port:worker.workerSshPort}]:[],
   agentLifecycleServer:async target=>({host:target.host,user:target.user,port:target.port}),
   simpleSftpCapability:async()=>({methodOptions:{'agents.lifecycle':{rootMapping:1,windowBinding:1}}}),invalidateProjectFileIndexes:async()=>{},resolveCreatedBranchAgentBindings:async()=>{}});
  const promise=host.apiAgentLifecycle({serverIds:['w'],action,confirm:true});
  return {promise,events};
 }
 for(const phase of ['ssh','window']){const f=await scenario('stop',phase,'harmless');const result=await f.promise;assert.equal(result.results[0].status,'stopped');assert.equal(f.events.length,1);assert.equal(f.events[0].window.windowId,'@12');assert.equal(f.events[0].server.sshBinding.hostname,'example');}
 const sent=await scenario('stop','after','permission');assert.equal((await sent.promise).results[0].status,'stopped');assert.equal(sent.events.length,1);
 const inspect=await scenario('inspect','ssh','harmless');assert.equal((await inspect.promise).results[0].status,'running');assert.equal(inspect.events.length,1);
 for(const change of ['ssh','alias','root','window','disabled','permission','project']){const f=await scenario('stop','window',change);await assert.rejects(f.promise,/CHANGED|AUTHORIZATION_REQUIRED|变化/);assert.equal(f.events.length,0);}
 for(const change of ['endpoint','token']){const f=await scenario('inspect','ssh',change);await assert.rejects(f.promise,/CHANGED|变化/);assert.equal(f.events.length,0);}
 const launch=await scenario('ensure','ssh','harmless');await assert.rejects(launch.promise,/CHANGED|变化/);assert.equal(launch.events.length,0);
});
