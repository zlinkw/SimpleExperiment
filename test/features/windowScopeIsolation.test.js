const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
require('../_helpers/registerTsRequire');
const P=require('../../src/core/ProjectConnectionProfiles.ts');
const {currentWindowSftpDiscovery}=require('../../src/core/SimpleSftpWindow.ts');
const memo=(initial={})=>{const values=structuredClone(initial),writes=[];return {values,writes,get:key=>values[key],update:async(key,value)=>{writes.push(key);values[key]=structuredClone(value);}};};
test('read-only branch profile lookup does not persist a legacy migration',()=>{
 const key='simpleExperiment.xshellRealtimeTunnelConfig',setup={workerTunnels:[{id:'w',agentProjectDir:'/srv'}]};
 const global=memo({[key]:setup}),context={globalState:global,workspaceState:memo()};
 assert.deepEqual(P.peekProjectConnectionValue(context,'C:/branch',key),setup);
 assert.deepEqual(global.writes,[]);
});
test('offline branch connection reads require an owned profile and never borrow shared credentials',async()=>{
 const setupKey='simpleExperiment.xshellRealtimeTunnelConfig',tunnelKey='simpleExperiment.tunnelGatewayConfig';
 const shared={workerTunnels:[{id:'w',workerHost:'shared',workerUser:'other'}]};
 const global=memo({'simpleExperiment.sharedConnections.v1':{schemaVersion:1,values:{[setupKey]:shared,[tunnelKey]:{token:'shared-secret'}}}});
 const context={globalState:global,workspaceState:memo()},branch='C:/branch-own';
 assert.throws(()=>P.readOwnedProjectConnectionValue(context,branch,setupKey),/分支项目保存连接设置/);
 assert.deepEqual(global.writes,[]);
 const own={workerTunnels:[{id:'w',workerHost:'branch',workerUser:'branch-user'}]};
 await P.saveProjectConnectionValues(context,branch,{[setupKey]:own});
 assert.equal(P.readOwnedProjectConnectionValue(context,branch,tunnelKey),undefined);
 await P.saveProjectConnectionValues(context,branch,{[tunnelKey]:{token:'branch-secret'}});
 assert.deepEqual(P.readOwnedProjectConnectionValue(context,branch,setupKey),own);
 assert.equal(P.readOwnedProjectConnectionValue(context,branch,tunnelKey).token,'branch-secret');
 assert.throws(()=>P.readOwnedProjectConnectionValue(context,'C:/other',tunnelKey),/分支项目保存连接设置/);
 assert.equal(P.peekOwnedProjectConnectionValue(context,'C:/other',setupKey),undefined);
 await P.saveProjectConnectionValues(context,'C:/other',{[tunnelKey]:{token:'other'}});
 assert.equal(P.peekOwnedProjectConnectionValue(context,'C:/other',setupKey),undefined);
});
test('shared connection saves can retry after a failed migration or save',async()=>{
 const setupKey='simpleExperiment.xshellRealtimeTunnelConfig',sharedKey='simpleExperiment.sharedConnections.v1';
 const initial={workerTunnels:[{id:'synthetic',enabled:false}],condaEnv:'/env/original'};
 for(const migrating of [true,false]){
  const global=memo(migrating?{[setupKey]:initial}:{[sharedKey]:{schemaVersion:1,values:{[setupKey]:initial}}});
  const update=global.update;let fail=true;global.update=async(...args)=>{if(fail){fail=false;throw Error('storage unavailable');}return update(...args);};
  const context={globalState:global,workspaceState:memo()};
  if(migrating){assert.deepEqual(P.readProjectConnectionValue(context,'C:/synthetic',setupKey),initial);await assert.rejects(P.flushSharedConnections(context,'C:/synthetic'),/storage unavailable/);}
  else await assert.rejects(P.saveProjectConnectionValues(context,'C:/synthetic',{[setupKey]:{...initial,condaEnv:'/env/failed'}}),/storage unavailable/);
  await P.saveProjectConnectionValues(context,'C:/synthetic',{[setupKey]:{...initial,condaEnv:'/env/retried'}});
  const restarted={globalState:global,workspaceState:memo()};
  assert.deepEqual(P.readProjectConnectionValue(restarted,'C:/synthetic',setupKey),{...initial,condaEnv:'/env/retried'});
  if(migrating)assert.deepEqual(global.values[setupKey],initial);
 }
});
test('explicit log reads surface transport failures instead of empty cached success',async()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method(source,'apiLiveOutput(')+'}; Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{stringField:(p,k)=>p[k]||''});
  const host=new Host();host.queryLiveOutput=async()=>{throw new Error('endpoint unavailable');};host.buildState=()=>{throw new Error('must not hide read failure');};
 await assert.rejects(host.apiLiveOutput({runKey:'command',workerId:'worker'}),/endpoint unavailable/);
});
test('server defaults can be reused while project saves stay isolated across windows',async()=>{
 const setupKey='simpleExperiment.xshellRealtimeTunnelConfig',tunnelKey='simpleExperiment.tunnelGatewayConfig';
 const root='C:/project-A',owner=path.resolve(root).replaceAll('\\','/').toLowerCase();
 const oldKey='simpleExperiment.projectConnections.v1.'+require('node:crypto').createHash('sha256').update(owner).digest('hex');
 const setup={workerTunnels:[{id:'rjj8',workerHost:'worker.example',workerSshPort:22,agentProjectDir:'/research',enabled:true}],condaEnv:'/env/shared'};
 const local=memo({[oldKey]:{schemaVersion:1,root:owner,values:{[setupKey]:setup,[tunnelKey]:{localPort:1234}}}}),global=memo();
 const empty={globalState:global,workspaceState:memo()};
 assert.equal(P.readProjectConnectionValue(empty,'C:/empty',setupKey),undefined,'an empty project must not freeze an empty global migration');
 const a={globalState:global,workspaceState:local};
 assert.deepEqual(P.readProjectConnectionValue(a,root,setupKey),setup);
 await P.saveProjectConnectionValues(a,root,{[setupKey]:{...setup,condaEnv:'/env/updated'}});
 const b={globalState:global,workspaceState:memo()};
 assert.equal(P.readProjectConnectionValue(b,'C:/project-B',setupKey).condaEnv,'/env/shared');
 assert.equal(P.readProjectConnectionValue(empty,'C:/empty',setupKey).condaEnv,'/env/shared');
 assert.equal(P.readProjectConnectionValue(b,'',tunnelKey).localPort,1234);
 await P.saveProjectConnectionValues(b,'C:/project-B',{[setupKey]:{...setup,workerTunnels:[]}});
 assert.deepEqual(P.readProjectConnectionValue(a,root,setupKey).workerTunnels,setup.workerTunnels,'another project cannot overwrite this project');
 assert.deepEqual(P.readProjectConnectionValue({globalState:global,workspaceState:memo()},root,setupKey).condaEnv,'/env/updated','the same project is shared across windows');
 assert.equal(local.writes.length,0,'legacy project configuration is retained without rewriting');
 await P.saveProjectConnectionValues(b,'',{[setupKey]:setup});
 assert.equal(P.readProjectConnectionValue(a,root,setupKey).condaEnv,'/env/updated','global defaults do not overwrite an owned project profile');
 await Promise.all([
  P.saveProjectConnectionValues(a,root,{[setupKey]:{...setup,condaEnv:'/env/a'}}),
  P.saveProjectConnectionValues(b,'C:/project-B',{[setupKey]:{...setup,condaEnv:'/env/b'}}),
 ]);
 assert.equal(P.readProjectConnectionValue(a,root,setupKey).condaEnv,'/env/a');
 assert.equal(P.readProjectConnectionValue(b,'C:/project-B',setupKey).condaEnv,'/env/b');
});
test('same-named project directories retain separate saved connection settings',async()=>{
 const key='simpleExperiment.xshellRealtimeTunnelConfig',global=memo();
 const context={globalState:global,workspaceState:memo()};
 await P.saveProjectConnectionValues(context,'C:/one/project',{[key]:{workerTunnels:[{id:'w',agentProjectDir:'/one'}]}});
 await P.saveProjectConnectionValues(context,'C:/two/project',{[key]:{workerTunnels:[{id:'w',agentProjectDir:'/two'}]}});
 assert.equal(P.readProjectConnectionValue(context,'C:/one/project',key).workerTunnels[0].agentProjectDir,'/one');
 assert.equal(P.readProjectConnectionValue(context,'C:/two/project',key).workerTunnels[0].agentProjectDir,'/two');
});
test('created branches persist independent remote bindings without changing existing profiles',async()=>{
 const key='simpleExperiment.xshellRealtimeTunnelConfig',global=memo(),context={globalState:global,workspaceState:memo()};
 const ancestor='C:/one/project',branch='C:/one/project--feature',other='C:/two/project--feature',id='a'.repeat(32);
 const setup={agentProjectDir:'/srv',projectWorkDir:'/srv/kept',agentInstallDir:'/srv/kept/agent',agentStateDir:'/srv/kept/state',workerStateDir:'/machine/state',privateKeyPath:'/ancestor/key',
  workerTunnels:[{id:'w',agentProjectDir:'/srv',projectWorkDir:'/srv/kept',agentInstallDir:'/srv/kept/agent',agentStateDir:'/srv/kept/state',workerStateDir:'/machine/state',privateKeyPath:'/ancestor/worker-key'}]};
 await P.saveProjectConnectionValues(context,ancestor,{[key]:setup,['simpleExperiment.tunnelGatewayConfig']:{token:'ancestor-secret'}});
 assert.equal(await P.initializeCreatedBranchConnections(context,ancestor,branch,id),true);
 assert.equal(await P.initializeCreatedBranchConnections(context,ancestor,other,'b'.repeat(32)),true);
 assert.equal(P.readProjectConnectionValue(context,branch,key).workerTunnels[0].projectWorkDir,'/srv/branch-'+id);
 assert.equal(P.readProjectConnectionValue(context,branch,key).workerTunnels[0].agentStateDir,'/machine/state/branches/'+id+'/worker-1/state');
 assert.equal(P.readOwnedProjectConnectionValue(context,branch,key).workerTunnels[0].privateKeyPath,undefined);
 assert.equal(P.readOwnedProjectConnectionValue(context,branch,'simpleExperiment.tunnelGatewayConfig').token,undefined);
 assert.equal(P.readProjectConnectionValue(context,branch,key).workerTunnels[0].agentInstallDir,'/machine/state/branches/'+id+'/worker-1/agent');
 assert.equal(P.readProjectConnectionValue(context,branch,key).workerTunnels[0].workerStateDir,'/machine/state');
 assert.notEqual(P.readProjectConnectionValue(context,branch,key).projectWorkDir,P.readProjectConnectionValue(context,other,key).projectWorkDir);
 assert.deepEqual(P.readProjectConnectionValue(context,ancestor,key),setup);
 await P.saveProjectConnectionValues(context,branch,{[key]:{...setup,projectWorkDir:'/srv/explicit'}});
 assert.equal(await P.initializeCreatedBranchConnections(context,ancestor,branch,id),false);
 assert.equal(P.readProjectConnectionValue(context,branch,key).projectWorkDir,'/srv/explicit');
 const bad={globalState:memo(),workspaceState:memo()};
 await P.saveProjectConnectionValues(bad,ancestor,{[key]:{workerTunnels:[{agentProjectDir:'/srv/../escape'}]}});
 await assert.rejects(P.initializeCreatedBranchConnections(bad,ancestor,branch,id),/父目录无效/);
 await P.saveProjectConnectionValues(bad,ancestor,{[key]:{workerTunnels:[{agentProjectDir:'/'}]}});
 await assert.rejects(P.initializeCreatedBranchConnections(bad,ancestor,branch,id),/父目录无效/);
 await P.saveProjectConnectionValues(bad,ancestor,{[key]:{workerTunnels:[{id:'w',agentProjectDir:'/srv',workerStateDir:'/srv/branch-'+id+'/state'}]}});
 await assert.rejects(P.initializeCreatedBranchConnections(bad,ancestor,branch,id),/状态根与项目代码目录重叠/);
 const empty={globalState:memo(),workspaceState:memo()};
 await P.saveProjectConnectionValues(empty,ancestor,{[key]:{agentProjectDir:'/srv',projectWorkDir:'/srv/kept',agentStateDir:'/srv/kept/state'}});
 await P.initializeCreatedBranchConnections(empty,ancestor,branch,id);
 assert.equal(P.readProjectConnectionValue(empty,branch,key).projectWorkDir,'/srv/branch-'+id);
 assert.equal(P.readProjectConnectionValue(empty,branch,key).agentStateDir,undefined);
});
test('new branch resolves a missing account state root without overwriting a changed profile',async()=>{
 const key='simpleExperiment.xshellRealtimeTunnelConfig',context={globalState:memo(),workspaceState:memo()};
 const ancestor='C:/ancestor',branch='C:/branch',id='c'.repeat(32);
 await P.saveProjectConnectionValues(context,ancestor,{[key]:{workerTunnels:[{id:'w',agentProjectDir:'/srv'}]}});
 await P.initializeCreatedBranchConnections(context,ancestor,branch,id);
 const initial=structuredClone(P.readProjectConnectionValue(context,branch,key));
 const binding={index:0,installDir:'/account/branches/'+id+'/worker-1/agent',stateDir:'/account/branches/'+id+'/worker-1/state',workerStateDir:'/account'};
 await P.saveProjectConnectionValues(context,branch,{[key]:{...initial,condaEnv:'changed'}});
 await assert.rejects(P.bindCreatedBranchRuntime(context,branch,id,initial,[binding]),/已变化/);
 const current=structuredClone(P.readProjectConnectionValue(context,branch,key));
 await P.bindCreatedBranchRuntime(context,branch,id,current,[binding]);
 assert.equal(P.readProjectConnectionValue(context,branch,key).workerTunnels[0].agentStateDir,binding.stateDir);
 assert.equal(P.readProjectConnectionValue(context,branch,key).workerTunnels[0].workerStateDir,'/account');
 assert.equal(P.readProjectConnectionValue(context,branch,'simpleExperiment.createdBranchRuntimeBinding'),undefined);
 const branch2='C:/branch-two',id2='d'.repeat(32);
 await P.initializeCreatedBranchConnections(context,ancestor,branch2,id2);
 const explicit=structuredClone(P.readProjectConnectionValue(context,branch2,key));
 explicit.workerTunnels[0].agentStateDir='/chosen/state';
 await P.saveProjectConnectionValues(context,branch2,{[key]:explicit});
 await P.bindCreatedBranchRuntime(context,branch2,id2,explicit,[{...binding,installDir:'/account/branch-two/agent'}]);
 assert.equal(P.readProjectConnectionValue(context,branch2,key).workerTunnels[0].agentStateDir,'/chosen/state');
});

test('branch creation inherits resolved settings and can repair its previously empty profile',async()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const setupKey='simpleExperiment.xshellRealtimeTunnelConfig',tunnelKey='simpleExperiment.tunnelGatewayConfig';
 const context={globalState:memo(),workspaceState:memo()},ancestor='C:/settings-ancestor',branch='C:/settings-branch',id='f'.repeat(32);
 await P.initializeCreatedBranchConnections(context,ancestor,branch,id);
 assert.throws(()=>P.readOwnedProjectConnectionValue(context,branch,setupKey),/独立 Worker 设置/);
 const setup={workerTunnels:[{id:'settings-worker',agentProjectDir:'/srv',projectWorkDir:'/srv/ancestor'}]};
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method(source,'initializeBranchConnections(')+'}; Host',{
  compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  initializeCreatedBranchConnections:P.initializeCreatedBranchConnections,keys:{setupConfig:setupKey,tunnelConfig:tunnelKey},
  persistedTunnelGatewayConfig:value=>value,persistedXshellSetupConfig:value=>value
 });
 const h=new Host();Object.assign(h,{context,loadTunnelConfig:root=>{assert.equal(root,ancestor);return {localPort:32145};},
  loadSetupConfig:(root,tunnel)=>{assert.equal(root,ancestor);assert.equal(tunnel.localPort,32145);return setup;}});
 assert.equal(await h.initializeBranchConnections(ancestor,branch,id),true);
 assert.equal(P.readOwnedProjectConnectionValue(context,branch,setupKey).workerTunnels[0].projectWorkDir,'/srv/branch-'+id);
 assert.equal(P.peekOwnedProjectConnectionValue(context,ancestor,setupKey),undefined,'inheriting must not save or modify the ancestor');
 await P.saveProjectConnectionValues(context,branch,{[setupKey]:{workerTunnels:[]}});
 assert.equal(await h.initializeBranchConnections(ancestor,branch,id),false,'an explicitly empty Worker list is still owned configuration');
 assert.deepEqual(P.readOwnedProjectConnectionValue(context,branch,setupKey).workerTunnels,[]);
});
test('branch Agent preparation checks the physical location of an explicitly chosen state directory',async()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),id='e'.repeat(32),root='C:/branch';
 const setup={workerTunnels:[{id:'w',agentStateDir:'/chosen/state'}]},profile={values:{
  'simpleExperiment.createdBranchRuntimeBinding':{branchId:id},setup}};
 let saved=0,physical='/chosen/state';
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method(source,'resolveCreatedBranchAgentBindings(')+'}; Host',
  {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  workspaceRoot:()=>root,sharedConnectionProfile:()=>profile,keys:{setupConfig:'setup'},samePath:(a,b)=>a===b,
  path,structuredClone,errorMessage:error=>error.message,bindCreatedBranchRuntime:async()=>{saved++;},
  SshTransportIdentity_1:{resolveOpenSshBinding:async()=>({user:'fixture',hostname:'server',port:22}),assertOpenSshBinding:async()=>{}},
  vscode:{window:{showWarningMessage:async(_text,_options,choice)=>choice}},UiCommandCancelled:Error
 });
 const h=new Host(); Object.assign(h,{context:{},setupConfig:setup,tunnelConfig:{},
  branchProjectService:()=>({registeredBranch:()=>({workspaceRoot:root}),registeredRootId:()=>id}),
  workerCodeSyncTarget:()=>({id:'w',remotePath:'/srv/branch',host:'server',port:22}),
  sftpServerOptions:target=>target,agentLifecycleServer:async target=>target,
  simpleSftpApiCall:async (_method,request)=>{assert.equal(request.protectedPaths[0],'/chosen/state');return {
   root:'/account/branch-runtimes/'+id+'/worker-1',stateRoot:'/account',anchor:{path:'/account'},machine:'host',user:'1000',
   protectedPaths:[{path:'/chosen/state',physical,state:'missing'}]};},
  loadTunnelConfig:()=>({}),loadSetupConfig:()=>setup,resetClient:()=>{},postState:()=>{} });
 physical='/srv/branch/state'; await assert.rejects(h.resolveCreatedBranchAgentBindings(),/实际位置未核实或与分支目录重叠/);
 assert.equal(saved,0);
 physical='/chosen/state'; await h.resolveCreatedBranchAgentBindings(); assert.equal(saved,1);
});
test('created branch UI binds the selected ancestor and created root',async()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),calls=[],notices=[];
 const preview={ancestorRoot:'C:/actual-ancestor',ancestorLabel:'A',branch:'feature',baseRef:'main',baseCommit:'123',targetPath:'C:/new-branch',warnings:[],digest:'fixed'};
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method(source,'createBranchFromAncestorFromUi(')+'}; Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  vscode:{window:{showInputBox:async()=> 'feature',showWarningMessage:async message=>{notices.push(message);return '确认创建';},showInformationMessage:message=>notices.push(message)}},
  initializeCreatedBranchConnections:async(...args)=>calls.push(args),workspaceRoot:()=>{throw Error('unexpected global workspace');},UiCommandCancelled:Error,
  mcpInvocation:{getStore:()=>undefined}
 });
 const h=new Host();h.context={id:'context'};h.initializeBranchConnections=async(...args)=>calls.push([h.context,...args]);h.pickBranchProject=async()=>({id:'ancestor'});h.pickBranchProjectDirectory=async()=> 'C:/parent';
 h.validateBranchConnections=()=>{};
 h.branchProjectService=()=>({previewCreateBranch:()=>preview,confirmCreateBranch:async()=>({message:'created',record:{workspaceRoot:'C:/new-branch',id:'a'.repeat(32)}})});
 h.withUnifiedAdmissionLease=async(_label,run)=>run();h.scheduleBranchProjectsVerify=()=>{};h.refreshUnifiedDispatchPolicyAfterRegistryChange=()=>{};
 await h.createBranchFromAncestorFromUi();assert.deepEqual(calls,[[h.context,'C:/actual-ancestor','C:/new-branch','a'.repeat(32)]]);
 h.validateBranchConnections=()=>{throw Error('PROJECT_BRANCH_BINDING_INVALID')};
 await assert.rejects(h.createBranchFromAncestorFromUi(),/PROJECT_BRANCH_BINDING_INVALID/);assert.equal(calls.length,1,'invalid binding must not create another worktree');
 assert.ok(notices.every(message=>/监听端口/.test(message)));
});
test('connection refresh isolates projects while same-project windows share changes and reminders',async()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 let root='C:/project-A',choice;const global=memo(),messages=[],opened=[],actions=[];
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+['refreshSharedConnectionSettings','remindSharedConnectionSettings'].map(n=>method(source,n+'(')).join('\n')+'}; Host',{
  compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  sharedConnectionProfile:P.sharedConnectionProfile,workspaceRoot:()=>root,path,
  canonicalComparablePath:require('../../src/project/BranchProjectStore.ts').canonicalComparablePath,
  vscode:{window:{state:{focused:true},showInformationMessage:async(message,...options)=>{messages.push(message);actions.push(options);return choice;},showErrorMessage:error=>{throw Error(error);}}},
 });
 const context={globalState:global,workspaceState:memo()},h=new Host();h.context=context;
 h.loadSetupConfig=()=>P.readProjectConnectionValue(context,root,'simpleExperiment.xshellRealtimeTunnelConfig')||{workerTunnels:[]};
 h.loadTunnelConfig=()=>P.readProjectConnectionValue(context,root,'simpleExperiment.tunnelGatewayConfig')||{};
 h.enabledWorkerConfigs=()=>h.setupConfig.workerTunnels.filter(w=>w.enabled!==false);h.resetClient=()=>{};h.postState=()=>{};h.openPanelAt=(...args)=>opened.push(args);
 const queue=h.queue={jobs:[{commandId:'running-original'}]},grant={workspace:'C:/project-A'};await context.workspaceState.update('simpleExperiment.mcp.authorization.v1',grant);
 await P.saveProjectConnectionValues(context,root,{'simpleExperiment.xshellRealtimeTunnelConfig':{workerTunnels:[{id:'worker-one',enabled:true}],condaEnv:'/first'}});
 h.refreshSharedConnectionSettings();assert.equal(h.setupConfig.condaEnv,'/first');
 const other={globalState:global,workspaceState:memo()};await P.saveProjectConnectionValues(other,'C:/project-B',{'simpleExperiment.xshellRealtimeTunnelConfig':{workerTunnels:[{id:'worker-one',enabled:true}],condaEnv:'/changed'}});
 h.refreshSharedConnectionSettings();assert.equal(h.setupConfig.condaEnv,'/first');assert.equal(h.queue,queue);
 await P.saveProjectConnectionValues(other,'C:/project-A',{'simpleExperiment.xshellRealtimeTunnelConfig':{workerTunnels:[{id:'worker-one',enabled:true}],condaEnv:'/same-project'}});
 h.refreshSharedConnectionSettings();assert.equal(h.setupConfig.condaEnv,'/same-project');
 assert.deepEqual(context.workspaceState.get('simpleExperiment.mcp.authorization.v1'),grant);
 await h.remindSharedConnectionSettings();await h.remindSharedConnectionSettings();assert.equal(messages.length,1);assert.equal(opened.length,0);
 const second=new Host();second.context=other;second.enabledWorkerConfigs=()=>[{id:'worker-one',enabled:true}];second.openPanelAt=(...args)=>opened.push(args);
 root='C:/project-B';await second.remindSharedConnectionSettings();assert.equal(messages.length,2);assert.match(messages[1],/project-B.*服务器和隧道设置/);assert.match(messages[1],/Conda.*项目父目录.*隧道端口/);assert.equal(opened.length,0);
 root='C:/project-A';await h.remindSharedConnectionSettings();assert.equal(messages.length,2,'returning focus from another project cannot repeat its existing reminder');
 const reloaded=new Host();reloaded.context=context;reloaded.enabledWorkerConfigs=h.enabledWorkerConfigs;await reloaded.remindSharedConnectionSettings();
 assert.equal(messages.length,2,'reloading the same project retains the reminder decision');
 root='C:/project-C';await h.remindSharedConnectionSettings();assert.equal(messages.length,3,'a genuinely different project still receives its first reminder');
 assert.deepEqual(Array.from(actions[2]),['检查项目差异','已确认，此后不再通知']);
 choice='已确认，此后不再通知';root='C:/project-D';await h.remindSharedConnectionSettings();
 await new Promise(resolve=>setImmediate(resolve));
 const acknowledged=new Host();acknowledged.context={globalState:global,workspaceState:memo()};acknowledged.enabledWorkerConfigs=second.enabledWorkerConfigs;
 root='c:/PROJECT-d/';await acknowledged.remindSharedConnectionSettings();
 assert.equal(messages.length,4,'explicit acknowledgement survives a fresh workspace identity and Windows path spelling changes');
 choice=undefined;root='C:/project-E';await acknowledged.remindSharedConnectionSettings();assert.equal(messages.length,5,'acknowledgement only applies to the chosen project');
 const dismissed=new Host();dismissed.context={globalState:global,workspaceState:memo()};dismissed.enabledWorkerConfigs=second.enabledWorkerConfigs;
 await dismissed.remindSharedConnectionSettings();assert.equal(messages.length,6,'closing a notification does not persist explicit acknowledgement');
});
test('server save feedback identifies project scope and shared defaults accurately',()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 let root='C:/project-A';
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method(source,'serverConfigSavedMessage(')+'}; Host',{
  compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{workspaceRoot:()=>root});
 const h=new Host();h.agentRuntimeDirs=()=>({workDir:'/remote/project',installDir:'/remote/project/runtime'});
 assert.match(h.serverConfigSavedMessage('Worker','/remote'),/已保存到当前项目/);
 root='';h.agentRuntimeDirs=()=>({});
 assert.match(h.serverConfigSavedMessage('Worker',''),/已保存为共享默认/);
});
test('explicit Worker project directory is used consistently and confined to its parent',()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+['agentRuntimeDirs','agentRuntimeDeployTargets','workerCodeSyncTarget','workerActualWorkRootTarget','expectedWorkerAgentProjectRoot'].map(n=>method(source,n+'(')).join('\n')+'}; Host',{
  compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  path, workspaceRoot:()=> 'C:/fixture', remoteProjectName:()=>{throw Error('explicit binding must not need the current workspace');},
  normalizeRemoteWorkRoot:value=>String(value||'').replace(/\/+$/,''),
  firstNonEmpty:(...items)=>items.find(Boolean)||'',
  AgentTmuxPolicy_1:{remoteAgentDirectoryName:()=>'.agent'}
 });
 const h=new Host();h.setupConfig={remoteTmuxSessionPrefix:'se',workerTunnels:[{id:'w',agentProjectDir:'/parent',projectWorkDir:'/parent/branch'}]};
 h.sshTransportIdentity=()=>({transportHost:'worker',networkHost:'worker'});
 h.assertTopologyReady=()=>({});h.workerActualWorkRootTargets=()=>h.setupConfig.workerTunnels.map(row=>h.workerActualWorkRootTarget(row));
 assert.equal(h.workerCodeSyncTarget(h.setupConfig.workerTunnels[0]).remotePath,'/parent/branch');
 assert.equal(h.expectedWorkerAgentProjectRoot('w'),'/parent/branch');
 assert.equal(h.agentRuntimeDeployTargets()[0].remotePath,'/parent/branch/.agent');
 assert.throws(()=>h.agentRuntimeDirs('/parent',undefined,'/elsewhere/branch'),/项目父目录内/);
 assert.throws(()=>h.agentRuntimeDirs('/parent',undefined,'/parent/../escape'),/项目父目录内/);
 assert.throws(()=>h.agentRuntimeDirs('/parent',undefined,'/parent\\..\\escape'),/项目父目录内/);
 assert.throws(()=>h.agentRuntimeDirs('/parent',undefined,'/'),/项目父目录内/);
 assert.throws(()=>h.workerActualWorkRootTarget({...h.setupConfig.workerTunnels[0],projectWorkDir:'/parent'}),/父目录之下/);
 assert.equal(h.agentRuntimeDirs('/parent/branch',undefined,'/parent/branch').workDir,'/parent/branch');
});
test('project directory binding survives Worker configuration normalization',()=>{
 const T=require('../../src/tunnel/XshellTunnelSetup.legacy.ts');
 const worker=T.normalizeXshellWorkerTunnelConfig({id:'w',workerHost:'worker',agentProjectDir:'/parent',projectWorkDir:'/parent/branch'},0);
 assert.equal(worker.projectWorkDir,'/parent/branch');
});
test('invalid old directories only block their related endpoint',()=>{
 const B=require('../../src/project/ProjectRemoteBindings.ts');
 const target={id:'w',host:'current',port:22,remotePath:'/srv/current'};
 const old={id:'w',workerHost:'different',agentProjectDir:'relative',projectWorkDir:'../invalid'};
 assert.equal(B.projectRemoteBindingConflict('C:/current',[target],[{root:'C:/old',workers:[old]}]),undefined);
 assert.equal(B.projectRemoteBindingConflict('C:/current',[target],[{root:'C:/old',workers:[{...old,workerHost:'current',workerSshPort:2222}]}]),undefined);
 assert.throws(()=>B.projectRemoteBindingConflict('C:/current',[target],[{root:'C:/old',workers:[{...old,workerHost:'current'}]}]),/目录无效/);
 assert.throws(()=>B.projectRemoteBindingConflict('C:/current',[target],[{root:'C:/old',workers:[{...old,workerHost:'current',agentProjectDir:''}]}]),/目录无效/);
});
test('code sync rejects overlapping registered project bindings before starting writes',async()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const B=require('../../src/project/ProjectRemoteBindings.ts');
 const root='C:/one/project',other='C:/two/project';
 const workers=[{id:'w',workerHost:'worker',workerUser:'u',workerSshPort:22,agentProjectDir:'/srv'}];
 const target={id:'w',host:'worker',user:'u',port:22,remotePath:'/srv/project'};
 assert.match(B.projectRemoteBindingConflict(root,[target],[{root:other,workers}]),/\/srv\/project/);
 assert.match(B.projectRemoteBindingConflict(root,[{...target,host:'alias',networkHost:'worker'}],[{root:other,workers}]),/重叠/);
 assert.equal(B.projectRemoteBindingConflict(root,[target],[{root:other,workers:[{...workers[0],projectWorkDir:'/srv/other'}]}]),undefined);
 assert.equal(B.projectRemoteBindingConflict(root,[{...target,host:'other-worker'}],[{root:other,workers}]),undefined);
 assert.match(B.projectRemoteBindingConflict(root,[target],[{root:other,workers:[{...workers[0],projectWorkDir:'/srv/project/sub'}]}]),/重叠/);
 assert.match(B.projectRemoteBindingConflict(root,[target],[{root:'C:/branches/feature',workers:[{...workers[0],projectWorkDir:'/srv/project'}]}]),/重叠/);
 assert.equal(B.projectRemoteBindingConflict(root,[{...target,remotePath:'/srv/kept'}],[{root:other,workers}]),undefined,'an existing distinct explicit directory stays unchanged');
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+['assertKnownProjectBindingConflicts','syncCodeTargets'].map(n=>method(source,n+'(')).join('\n')+'}; Host',{
  compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  canonicalComparablePath:require('../../src/project/BranchProjectStore.ts').canonicalComparablePath,
  projectRemoteBindingConflict:B.projectRemoteBindingConflict,peekOwnedProjectConnectionValue:(_ctx,r)=>{assert.equal(r,other);return {agentProjectDir:'/srv',workerTunnels:workers.map(({agentProjectDir,...worker})=>worker)};},
  keys:{setupConfig:'setup'},workspaceRoot:()=>{throw Error('must use the explicit target project');},Error,Set
 });
 const h=new Host();h.context={};h.branchProjectService=()=>({registryInventory:()=>({ancestors:[root],branches:[other]})});
 await assert.rejects(h.syncCodeTargets([target],'run',{projectContext:{root}}),error=>error.code==='PROJECT_REMOTE_BINDING_CONFLICT' && /\/srv\/project.*重叠/.test(error.message));
 assert.equal(h.codeSyncInFlight,undefined,'conflict is rejected before the write handoff');
});
test('same-window SFTP exports ignore a foreign global default and reject wrong PID/project or missing project',async()=>{
 let legacy=0,activated=0;const root='C:/project-A',descriptor={pid:process.pid,workspace:root,baseUrl:'http://127.0.0.1:1234'};
 const registry={getExtension:()=>({isActive:false,activate:async()=>{activated++;return {getLocalApiDiscovery:async()=>descriptor};}})};
 const readLegacy=async()=>{legacy++;return {pid:process.pid+1,workspace:'C:/other'};};
 assert.equal(await currentWindowSftpDiscovery(registry,root,readLegacy),descriptor);assert.equal(activated,1);assert.equal(legacy,0);
 descriptor.workspace='C:/other';await assert.rejects(currentWindowSftpDiscovery(registry,root,readLegacy),/WORKSPACE_MISMATCH/);
 descriptor.workspace=root;descriptor.pid++;await assert.rejects(currentWindowSftpDiscovery(registry,root,readLegacy),/WINDOW_MISMATCH/);
 await assert.rejects(currentWindowSftpDiscovery(registry,'',readLegacy),/PROJECT_REQUIRED/);
});
test('configuration APIs use the workspace resource and read the saved value after updates',async()=>{
 const vm=require('node:vm'),ts=require('typescript'),method=require('../_helpers/legacyMethod');
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const uri={fsPath:'C:/configuration-project'},values={'planDir':'plans'},writes=[];
 const vscode={Uri:{file:root=>{assert.equal(root,uri.fsPath);return uri;}},ConfigurationTarget:{Workspace:2,WorkspaceFolder:3,Global:1},workspace:{workspaceFolders:[{uri}],getConfiguration:(namespace,resource)=>{
  assert.equal(namespace,'simpleExperiment');assert.equal(resource,uri);
  const snapshot=structuredClone(values);return {get:(key,fallback)=>snapshot[key]??fallback,update:async(key,value,target)=>{writes.push({key,value,target});values[key]=value;}};
 }}};
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+['apiConfigSchema','apiConfigDefinition','apiConfigValue','apiConfigUpdateTarget','apiConfigList','apiConfigGet','apiConfigSet','apiConfigReset'].map(n=>method(source,n+'(')).join('\n')+'}; Host',{
  compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{vscode,API_CONFIG_NAMESPACE:'simpleExperiment',API_CONFIG_PREFIX:'simpleExperiment.',API_SECRET_CONFIG_KEYS:new Set(),stringField:(p,k)=>p[k]||'',validateApiConfigValue:()=>{}});
 const host=new Host();host.context={extension:{packageJSON:{contributes:{configuration:{properties:{'simpleExperiment.planDir':{type:'string',scope:'resource'}}}}}}};host.postState=()=>{};host.captureProjectContext=()=>({root:uri.fsPath});host.projectContextIsCurrent=context=>context.root===uri.fsPath;
 assert.equal((await host.apiConfigGet({key:'simpleExperiment.planDir'})).value,'plans');
 const saved=await host.apiConfigSet({key:'simpleExperiment.planDir',value:'experiments/plans',scope:'workspaceFolder',confirm:true});
 assert.equal(saved.scope,'workspaceFolder');assert.deepEqual(saved.value,'experiments/plans');assert.equal(writes[0].target,3);
 assert.deepEqual((await host.apiConfigList()).keys[0].value,'experiments/plans');
 await host.apiConfigReset({key:'simpleExperiment.planDir',scope:'workspaceFolder',confirm:true});assert.equal(writes[1].value,undefined);
});
test('real Experiment APIs refuse cross-window and changed-workspace RPCs before invoking handlers',async()=>{
 const {LocalApiServer}=require('../../dist/api/LocalApiServer');let workspace=path.join(os.tmpdir(),'scope-A'),calls=0;
 const api=new LocalApiServer({name:'SimpleExperiment',version:'fixture',preferredPort:23990,workspace,getWorkspace:()=>workspace,methods:{mark:()=>++calls}});
 await api.start();const d=api.discovery();
 const rpc=async(root,instance=d.instanceId)=>{
  const response=await fetch(d.baseUrl+'/api/v1/rpc',{method:'POST',headers:{Authorization:'Bearer '+d.token,'Content-Type':'application/json','X-Simple-Api-Instance':instance,'X-Simple-Api-Workspace':encodeURIComponent(root)},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'mark',params:{}})});
  return response.json();
 };
 try{
  assert.equal((await rpc(workspace)).result,1);
  assert.match((await rpc(workspace,'other-window')).error.message,/INSTANCE_MISMATCH/);
  const original=workspace;workspace=path.join(os.tmpdir(),'scope-B');
  assert.match((await rpc(original)).error.message,/WORKSPACE_MISMATCH/);assert.equal(calls,1);
  assert.equal(api.capabilities().workspace,workspace);
 }finally{await api.dispose();}
});
test('CLI default cannot mutate a foreign window, and explicit workspace routing ignores the overwritten alias',async()=>{
 const {LocalApiServer}=require('../../dist/api/LocalApiServer'),{callPluginRpc}=require('../../dist/api/LocalApiClient');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'simple-window-scope-')),dir=path.join(root,'SimpleExperiment');fs.mkdirSync(dir);
 const names=['APPDATA','SIMPLE_EXPERIMENT_API_FILE','SIMPLE_CLI_INSTANCE_ID'],saved=Object.fromEntries(names.map(n=>[n,process.env[n]]));
 process.env.APPDATA=root;delete process.env.SIMPLE_EXPERIMENT_API_FILE;delete process.env.SIMPLE_CLI_INSTANCE_ID;
 let callsA=0,callsB=0;const a=new LocalApiServer({name:'SimpleExperiment',version:'fixture',preferredPort:23991,workspace:path.join(root,'A'),discoveryPath:path.join(dir,'api.json'),methods:{mark:()=>++callsA}});
 const b=new LocalApiServer({name:'SimpleExperiment',version:'fixture',preferredPort:23992,workspace:path.join(root,'B'),discoveryPath:path.join(dir,'api.json'),methods:{mark:()=>++callsB}});
 try{
  await a.start();await b.start();
  await assert.rejects(callPluginRpc('experiment','mark',{}),/WORKSPACE_MISMATCH/);assert.equal(callsA+callsB,0);
  assert.equal(await callPluginRpc('experiment','mark',{},undefined,{workspace:path.join(root,'A')}),1);
  assert.equal(callsA,1);assert.equal(callsB,0);
  await a.dispose();const alias=JSON.parse(fs.readFileSync(path.join(dir,'api.json'),'utf8'));assert.equal(alias.instanceId,b.discovery().instanceId);
 }finally{await a.dispose();await b.dispose();for(const name of names){if(saved[name]===undefined)delete process.env[name];else process.env[name]=saved[name];}}
});
