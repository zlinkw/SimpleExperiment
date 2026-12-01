const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {ProjectGateway}=require('../../src/mcp/ProjectGateway.ts');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const {mcpInvocation}=require('../../src/mcp/Invocation.ts');

function fixture(){
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const method=cls.members.find(n=>n.name?.getText(tree)==='apiAgentLifecycle'),api=cls.members.find(n=>n.name?.getText(tree)==='createLocalApiMethods');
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
 const Host=vm.runInNewContext(ts.transpileModule(`class Host{${method.getText(tree)} methods(){return {${props.join(',')}}}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,scope);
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
 const method=cls.members.find(n=>n.name?.getText(tree)==='agentLifecycleForTarget');
 const calls=[],binding={hostname:'example',user:'ssh-default',port:22};let cancel=true,missing=false;
 const observed={ok:true,bound:false,window:{server:'31',session:'worker',windowId:'@12',windowName:'agent'},contract:{projectDir:'/real/project',installDir:'/real/install',stateDir:'/real/state'}};
 const scope={structuredClone,isDeepStrictEqual:require('node:util').isDeepStrictEqual,SIMPLE_SFTP_EXTENSION_ID:'sftp',
  require:()=>({compareSemanticVersions:()=>1}),sharedConnectionProfile:()=>({values:{}}),workspaceRoot:()=>'/workspace',
  effectiveWorkerCondaEnv:()=>'',RuntimeManifest_1:{CURRENT_RUNTIME_VERSION:'1'},
  AgentTmuxPolicy_1:{defaultAgentTmuxSessionName:()=> 'worker',defaultAgentTmuxWindowName:()=> 'agent'},
  SshTransportIdentity_1:{resolveOpenSshBinding:async()=>binding,assertOpenSshBinding:async value=>assert.equal(value,binding)},
  vscode:{extensions:{getExtension:()=>({packageJSON:{version:'1'}})},commands:{executeCommand:async(_name,request)=>{
   if(request.action==='inspectWindow')return missing?{ok:true,bound:false,window:{},contract:observed.contract}:observed;
   assert.equal(request.expectedWindow,observed.window);assert.equal(request.projectDir,'/real/project');assert.equal(request.server.sshBinding,binding);
   if(cancel)throw Error('AGENT_WINDOW_SELECTION_CANCELLED');
   await request.assertCurrent();await request.beforeAgentMutation();calls.push('remote');return {ok:true,status:'stopped'};
  }}}};
 const Host=vm.runInNewContext(ts.transpileModule(`class Host{${method.getText(tree)}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,scope);
 const host=new Host(),config={id:'w',agentProjectDir:'/project',agentInstallDir:'/install'};
 Object.assign(host,{context:{},setupConfig:{workerTunnels:[config]},tunnelConfig:{},captureProjectContext:()=>({root:'/workspace'}),projectContextIsCurrent:()=>true,
  simpleSftpCapability:async()=>({methodOptions:{'agents.lifecycle':{rootMapping:1,windowBinding:1}}}),agentRuntimeDirs:()=>({workDir:'/project',installDir:'/install'}),
  agentLifecycleServer:async()=>({host:'example',user:'',port:22}),invalidateProjectFileIndexes:async()=>calls.push('invalidate')});
 await assert.rejects(host.agentLifecycleForTarget({id:'w'},'stop'),/CANCELLED/);assert.deepEqual(calls,[]);
 cancel=false;await host.agentLifecycleForTarget({id:'w'},'stop');assert.deepEqual(calls,['invalidate','remote','invalidate']);
 calls.length=0;missing=true;const absent=await host.agentLifecycleForTarget({id:'w'},'stop');assert.equal(absent.status,'absent');assert.deepEqual(calls,[]);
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
 const validate=new (require('@modelcontextprotocol/sdk/validation/ajv').AjvJsonSchemaValidator)().getValidator(require('../../src/mcp/ToolResults.ts').toolOutputSchema('worker_configure'));
 assert.equal(validate(result).valid,true);
 await f.gateway.call('worker_configure',{workerId:'w',patch:{gpuCardOverrides:{}}});
 assert.deepEqual(f.calls[1],{gpuCardOverrides:{}});
 await assert.rejects(f.gateway.call('worker_configure',{workerId:'w',patch:{gpuCardOverrides:{'0':{unexpected:1}}}}),/Unknown/);
});
