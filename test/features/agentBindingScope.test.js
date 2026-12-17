const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),crypto=require('node:crypto');
require('../_helpers/registerTsRequire');
const profiles=require('../../src/core/ProjectConnectionProfiles.ts');
const setupModule=require('../../src/tunnel/XshellTunnelSetup.legacy.ts');
const {ProjectGateway}=require('../../src/mcp/ProjectGateway.ts'),{createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts'),{mcpInvocation}=require('../../src/mcp/Invocation.ts');
const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
function hostFor(names,scope){const methods=names.map(name=>{const node=cls.members.find(n=>n.name?.getText(tree)===name);assert.ok(node,name);return node.getText(tree)}).join('\n');return vm.runInNewContext(ts.transpileModule(`class Host{${methods}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,scope)}

test('branch Agent binding asks first and remains scoped to the selected Worker',async()=>{
 const root=path.resolve('fixture-project'),id='a'.repeat(32),key='simpleExperiment.projectConnectionProfile.v2.'+crypto.createHash('sha256').update(process.platform==='win32'?root.replace(/\\/g,'/').toLowerCase():root.replace(/\\/g,'/')).digest('hex');
 const workers=[{id:'one',enabled:true},{id:'two',enabled:true}],setup={workerTunnels:workers};
 const state=new Map([[key,{schemaVersion:1,values:{'simpleExperiment.createdBranchRuntimeBinding':{branchId:id},'simpleExperiment.xshellRealtimeTunnelConfig':structuredClone(setup)}}]]);
 const calls=[],answers=[];let allowed=true,sshCurrent=true,onDialog=()=>{},onSsh=()=>{};
 const context={globalState:{get:k=>state.get(k),update:async(k,v)=>{calls.push('save');state.set(k,v)}},workspaceState:{get:()=>undefined}};
 const ssh={resolveOpenSshBinding:async server=>({alias:server.host,hostname:server.host,user:'user',port:22}),assertOpenSshBinding:async()=>{await Promise.resolve();onSsh();if(!sshCurrent)throw Error('SSH_CHANGED')}};
 const scope={path,structuredClone,workspaceRoot:()=>root,sharedConnectionProfile:profiles.sharedConnectionProfile,bindCreatedBranchRuntime:profiles.bindCreatedBranchRuntime,
  keys:{setupConfig:'simpleExperiment.xshellRealtimeTunnelConfig'},samePath:(a,b)=>a===b,errorMessage:e=>e.message,SshTransportIdentity_1:ssh,
  UiCommandCancelled:class extends Error{},vscode:{window:{showWarningMessage:async()=>{onDialog();return answers.shift()}}}};
 const Host=hostFor(['resolveCreatedBranchAgentBindings'],scope),host=new Host();
 Object.assign(host,{context,setupConfig:structuredClone(setup),tunnelConfig:{},branchProjectService:()=>({registeredBranch:()=>({workspaceRoot:root}),registeredRootId:()=>id}),
  workerCodeSyncTarget:worker=>({id:worker.id,host:worker.id,port:22,user:'user',remotePath:'/remote/branch/'+worker.id}),agentLifecycleServer:async target=>target,
  simpleSftpApiCall:async(_method,params)=>{calls.push(params.node.id);assert.equal(params.node.sshBinding.alias,'one');return {root:'/state/branch-runtimes/'+id+'/worker-1',stateRoot:'/state',anchor:'a',machine:'m',user:'u'}},
  loadTunnelConfig:()=>({}),loadSetupConfig:()=>profiles.sharedConnectionProfile(context,root).values['simpleExperiment.xshellRealtimeTunnelConfig'],resetClient:()=>{},postState:()=>{}});
 const guard=()=>{if(!allowed)throw Error('REVOKED')};
 await assert.rejects(host.resolveCreatedBranchAgentBindings(['one'],guard),/取消/);assert.deepEqual(calls,[]);
 answers.push('确认查询');await assert.rejects(host.resolveCreatedBranchAgentBindings(['one'],guard),/取消/);assert.deepEqual(calls,['one']);calls.length=0;
 answers.push('确认查询','保存目录');sshCurrent=false;await assert.rejects(host.resolveCreatedBranchAgentBindings(['one'],guard),/SSH_CHANGED/);assert.deepEqual(calls,[]);sshCurrent=true;answers.length=0;
 answers.push('确认查询');onSsh=()=>{host.setupConfig.workerTunnels[0].workerHost='changed'};await assert.rejects(host.resolveCreatedBranchAgentBindings(['one'],guard),/变化/);assert.deepEqual(calls,[]);host.setupConfig=structuredClone(setup);onSsh=()=>{};
 let count=0;onDialog=()=>{if(++count===2)allowed=false};answers.push('确认查询','保存目录');await assert.rejects(host.resolveCreatedBranchAgentBindings(['one'],guard),/REVOKED/);assert.deepEqual(calls,['one']);calls.length=0;allowed=true;onDialog=()=>{};
 answers.push('确认查询','保存目录');await host.resolveCreatedBranchAgentBindings(['one'],guard);assert.deepEqual(calls,['one','save']);
 const saved=profiles.sharedConnectionProfile(context,root).values['simpleExperiment.xshellRealtimeTunnelConfig'].workerTunnels;
 assert.equal(saved[0].agentInstallDir,'/state/branch-runtimes/'+id+'/worker-1/agent');assert.equal(saved[1].agentInstallDir,undefined);
});

test('project preparation target uses the saved project and Agent roots without a Conda gate',async()=>{
 const scope={remoteRootPolicyConfig:()=>({}),firstNonEmpty:(...v)=>v.find(Boolean)||'',ApiWorkflow_1:{resolveApiRemoteRootWithPolicy:p=>p,serverTestRow:t=>({serverId:t.id})},stringArrayField:(v,k)=>v[k]||[],effectiveWorkerCondaEnv:()=>'/missing-env',errorMessage:e=>e.message,confirmationRequired:()=>Error('confirmation')};
 const Host=hostFor(['apiPrepareServerTargets','apiServerTestAll'],scope),host=new Host(),worker={id:'one',enabled:true,projectWorkDir:'/srv/project/code',agentInstallDir:'/srv/agent',agentStateDir:'/srv/state',workerStateDir:'/srv/machine',remoteAgentHost:'0.0.0.0'};
 Object.assign(host,{setupConfig:{workerTunnels:[worker]},apiMergedWorkerConfigs:()=>[worker],workerActualWorkRootTarget:()=>({host:'host',port:22,user:'',remotePath:'/srv/project',...worker}),
  agentRuntimeDirs:(root,install,work)=>({workDir:work||root,installDir:install}),apiPublicTopology:()=>({})});
 const [target]=host.apiPrepareServerTargets({mode:'worker'},['one'],undefined,host.setupConfig);
 assert.equal(target.workDir,'/srv/project/code');assert.equal(target.agentInstallDir,'/srv/agent');assert.equal(target.agentStateDir,'/srv/state');assert.equal(target.workerStateDir,'/srv/machine');
 let queried;Object.assign(host,{projectTopologyAssessment:()=>({valid:true,mode:'worker'}),testTunnel:async(_ui,ids)=>{queried=ids},enabledWorkerConfigs:()=>[worker,{...worker,id:'two'}],lastWorkerProbes:{}});
 const result=await host.apiServerTestAll({refresh:true,serverIds:['one']});assert.deepEqual(Array.from(queried),['one']);assert.deepEqual(Array.from(result.rows,row=>row.serverId),['one']);
});

test('Worker configuration persists SSH alias, default user and authentication through real normalization',async()=>{
 const patchValue=(p,k,old)=>Object.prototype.hasOwnProperty.call(p,k)?p[k]:old;
 const scope={stringField:(m,k)=>m[k],recordField:(m,k)=>m[k]||{},preservedOptionalStringPatch:patchValue,clearableOptionalStringPatch:patchValue,
  preservedStringPatch:patchValue,stringPatch:patchValue,numberPatch:patchValue,boolishPatch:patchValue,forwardIndexPatch:patchValue,
  optionalNumberRangePatch:patchValue,autoOrNumberRangePatch:patchValue,sessionScopedOptionalStringPatch:patchValue,
  assertActualWorkRoot:()=>{},normalizeRemoteWorkRoot:x=>x,confirmActualWorkRootAmbiguity:async x=>x,sessionPathChanged:(a,b)=>a!==b,
  condaEnvPatch:patchValue,GpuMemoryScheduling:{memorySchedulingOverrides:()=>({})},GpuQuotaScheduling:{quotaOverrides:()=>({})},
  XshellTunnelSetup_1:setupModule,mcpInvocation:{getStore:()=>({permission:()=>{}})},vscode:{window:{showWarningMessage:async()=>{}}}};
 const Host=hostFor(['saveWorkerConfigCore'],scope),host=new Host();
 const initial=setupModule.normalizeXshellSetupConfig({workerTunnels:[{id:'one',workerHost:'host',workerUser:'previous',agentProjectDir:'/srv/project'}]});
 Object.assign(host,{setupConfig:initial,agentRuntimeDirs:(root,install,work)=>({workDir:work||root,installDir:install}),ensureXshellSessionLoaded:async()=>{},withImportedXshellFields:x=>x,
  applySetupDraft:async config=>{host.setupConfig=config}});
 const result=await host.saveWorkerConfigCore({endpointId:'one',apiMode:true,patch:{workerUser:'',sshConfigAlias:'my-alias',authMethod:'key',privateKeyPath:'C:/keys/id_ed25519'}});
 assert.equal(result.ok,true);const saved=host.setupConfig.workerTunnels[0];assert.equal(saved.workerUser,'');assert.equal(saved.hubUser,'');assert.equal(saved.sshConfigAlias,'my-alias');
 assert.equal(saved.authMethod,'key');assert.equal(saved.privateKeyPath,'C:/keys/id_ed25519');assert.equal(result.worker.authMethod,'key');
});

test('MCP project preparation confirms before binding and forwards exact Worker roots',async()=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'agent-prepare-')),events=[];let approved=false,mutate=false,host;
 const worker={id:'one',enabled:true,workerHost:'host',agentProjectDir:'/srv/project',projectWorkDir:'/srv/project/code',agentInstallDir:'/srv/agent',agentStateDir:'/srv/state'};
 const setup={workerTunnels:[worker]},binding={hostname:'host',user:'user',port:22};
 const scope={structuredClone,isDeepStrictEqual:(a,b)=>require('node:util').isDeepStrictEqual(structuredClone(a),structuredClone(b)),workspaceRoot:()=>root,assertSingleProjectWorkspace:()=>{},samePath:(a,b)=>a===b,firstNonEmpty:(...v)=>v.find(Boolean)||'',
  mcpInvocation,stringArrayField:(v,k)=>v[k]||[],TopologyMode_1:{normalizeTopologyMode:()=>''},simpleSftpIntegrationReadiness:()=>({ready:true}),
  ApiWorkflow_1:{selectWorkflowPlan:()=>({missing:[],count:0,total:0}),structuredMissingInventory:()=>[],resolveApiRemoteRootWithPolicy:p=>p},
  remoteRootPolicyConfig:()=>({}),effectiveWorkerCondaEnv:()=>'',errorMessage:e=>e.message,confirmationRequired:()=>Error('CONFIRM_REQUIRED'),UiCommandCancelled:class extends Error{},
  sharedConnectionProfile:()=>({values:{}}),SshTransportIdentity_1:{resolveOpenSshBinding:async()=>binding,assertOpenSshBinding:async()=>{if(mutate)host.setupConfig.workerTunnels.push({id:'extra',enabled:true})}},
  vscode:{window:{showWarningMessage:async()=>approved?'确认准备':undefined}}};
 const Host=hostFor(['apiProjectPrepare','apiPrepareServerTargets','apiMergedWorkerConfigs'],scope);host=new Host();
 Object.assign(host,{context:{},setupConfig:setup,localPlanMetadata:{plans:[]},captureProjectContext:()=>({root}),projectContextIsCurrent:o=>o.root===root,
  refreshLocalPlanMetadata:async()=>{},refreshLocalSshConfig:async()=>{},apiMergedSetupConfig:()=>host.setupConfig,apiPrepareTopology:()=>({mode:'worker'}),apiPublicTopology:()=>({}),
  workerActualWorkRootTarget:w=>({id:w.id,host:'host',port:22,user:'',remotePath:w.agentProjectDir,projectWorkDir:w.projectWorkDir,agentInstallDir:w.agentInstallDir,agentStateDir:w.agentStateDir}),
  agentRuntimeDirs:(r,i,w)=>({workDir:w||r,installDir:i}),agentLifecycleServer:async target=>target,apiSetupConfigChanged:()=>false,
  resolveCreatedBranchAgentBindings:async ids=>{events.push('bind:'+ids.join(','));host.setupConfig={workerTunnels:[{...worker,agentInstallDir:'/branch/agent',agentStateDir:'/branch/state'}]}},writeSftpManagerServerProfiles:async()=>{events.push('profiles');return {targetCount:1}},
  deployLatestAgentRuntime:async(_a,_b,ids,_d,opts)=>{events.push('deploy:'+ids.join(','));assert.equal(opts.approvedBindings.one,binding);return {targets:ids.map(id=>({id})),manifest:{runtimeVersion:'test'}}},
  verifyDeployedAgentRuntime:async(targets,_manifest,assertCurrent)=>{assertCurrent();events.push('verify:'+targets[0].id);return {fatal:[],warnings:[]}},
  startAllXshellConnections:async()=>{},apiServerTestAll:async()=>({ok:true,rows:[{serverId:'one',status:'ok'}]})});
 const grant=createProjectAuthorization(root),gateway=new ProjectGateway({root:()=>root,workers:()=>[{id:'one',host:'host',port:22,user:'',projectRoot:'/srv/project/code'}],store:{get:()=>grant},methods:()=>({'project.prepare':p=>host.apiProjectPrepare(p)}),approve:async()=>true});
 await assert.rejects(gateway.call('project_prepare',{}),/取消/);assert.deepEqual(events,[]);
 approved=true;mutate=true;await assert.rejects(gateway.call('project_prepare',{}),/TARGET_CHANGED/);assert.deepEqual(events,[]);mutate=false;host.setupConfig={workerTunnels:[worker]};
 const result=await gateway.call('project_prepare',{});assert.equal(result.ok,true);assert.equal(result.servers[0].workDir,'/srv/project/code');assert.equal(result.servers[0].agentInstallDir,'/branch/agent');assert.equal(result.servers[0].agentStateDir,'/branch/state');assert.deepEqual(events,['bind:one','profiles','deploy:one','verify:one']);
});

test('Agent deployment forwards the approved SSH binding and exact runtime root to SFTP',async()=>{
 const calls=[],binding={alias:'host',requestedUser:'',requestedPort:22,hostname:'host',user:'default',port:22},target={id:'one',host:'host',port:22,user:'',remotePath:'/srv/agent/simple_cluster/runtime'};
 const scope={path,__dirname:path.resolve('fixture-extension'),fs:{readFile:async()=> 'runtime'},console:{log(){},warn(){}},
  AgentRuntimeScope_1:{selectAgentRuntimeTargets:rows=>rows},RuntimeManifest_1:{CURRENT_RUNTIME_VERSION:'1',buildExpectedRuntimeManifest:()=>({}),sha256Text:()=> 'hash'},
  mcpInvocation:{getStore:()=>undefined},
  mapLimited:async(groups,_limit,fn)=>{for(const group of groups)await fn(group)},SshTransportIdentity_1:{assertOpenSshBinding:async value=>assert.equal(value,binding)},
  sftpUploadFilesSucceeded:r=>r.ok===true,stringFromRecord:()=>'',vscode:{commands:{executeCommand:async(_name,options)=>{calls.push(options);return {ok:true}}}}};
 const Host=hostFor(['deployLatestAgentRuntime'],scope),host=new Host();
 const pre=[];Object.assign(host,{context:{extension:{packageJSON:{version:'1'}}},resolveCreatedBranchAgentBindings:async()=>{pre.push('bind')},prepareSftpTargets:async()=>{pre.push('prepare')},sftpSharedTargets:()=>[target],agentRuntimeUploadTargets:()=>[target],
  agentLifecycleForTarget:async(_target,action,_manifest,_confirm,_digest,_guard,approved)=>{assert.equal(approved,binding);return action==='inspect'?{status:'absent'}:{ok:true}},
  agentLifecycleServer:async()=>({host:'host',user:'',port:22})});
 await assert.rejects(host.deployLatestAgentRuntime(false,true,['one'],true,{assertCurrent:()=>{throw Error('changed')},approvedBindings:{one:binding}}),/changed/);assert.deepEqual(pre,[]);
 await host.deployLatestAgentRuntime(false,true,['one'],true,{assertCurrent:()=>{},approvedBindings:{one:binding}});
 assert.equal(calls.length,1);assert.equal(calls[0].server.sshBinding,binding);assert.equal(calls[0].projectBinding.remoteRoot,target.remotePath);assert.equal(calls[0].projectBinding.localRoot,calls[0].localBase);
});
