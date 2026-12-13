const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {ProjectGateway}=require('../../src/mcp/ProjectGateway.ts');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const {mcpInvocation}=require('../../src/mcp/Invocation.ts');
const {normalizeMirrorScope,normalizeMirrorScopePaths,configuredMirrorScope}=require('../../src/features/ProjectMirror.ts');
const {safeSyncPath}=require('../../src/features/SyncResolution.ts');

function fixture(){
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const names=['syncScopeBinding','syncScopeSettingsSnapshot','previewSyncScopeConfig','saveSyncScopeSetting','apiSyncScopeConfigChange','apiSyncScopeRead','apiSyncScopePreview','apiSyncScopeSave','apiConfigSet','apiConfigReset','listSyncScopeUnion'];
 const members=cls.members.filter(n=>names.includes(n.name?.getText(tree))).map(n=>n.getText(tree));
 const api=cls.members.find(n=>n.name?.getText(tree)==='createLocalApiMethods'),props=[];
 function visit(n){if(ts.isPropertyAssignment(n)&&['"sync.scope.read"','"sync.scope.preview"','"sync.scope.save"','"config.set"','"config.reset"'].includes(n.name.getText(tree)))props.push(n.getText(tree));ts.forEachChild(n,visit)}visit(api);
 assert.equal(members.length,names.length);assert.equal(props.length,5);
 let root=process.cwd();const values={'serverSync.scope':{paths:['.'],excluded:[]},'codeSync.scopePaths':['train.py']},inspections={},writes=[],reads=[];
 const config={get:(key,fallback)=>values[key]??fallback,inspect:key=>inspections[key]||({workspaceFolderValue:values[key]}),update:async(key,value,target)=>{writes.push({key,value,target});values[key]=value;}};
 let answer='',change=()=>{},detail='';
 const normalizePath=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='normalizedExplicitCodePath').getText(tree);
 const globals={mcpInvocation,normalizeMirrorScope,normalizeMirrorScopePaths,configuredMirrorScope,safeSyncPath,path,
  assertSingleProjectWorkspace:()=>{},API_CONFIG_PREFIX:'simpleExperiment.',API_CONFIG_NAMESPACE:'simpleExperiment',
  stringField:(o,k)=>o[k]||'',validateApiConfigValue:()=>{},confirmationRequired:()=>Error('confirmation required'),UiCommandCancelled:class extends Error{},
  errorMessage:e=>String(e.message||e),workspaceRoot:()=>root,ConfigurationSettings_1:{explicitConfigurationValue:(c,k,f)=>c.get(k,f)},
  scopeIndexUnsupported:()=>false,loadSyncHolds:async()=>({}),isSyncHeld:()=>false,
  expandSelectedLocalScope:async(_root,paths,excluded)=>paths.filter(p=>!excluded.includes(p)),collectExplicitCodeFiles:async()=>{},walkCodeFiles:async()=>['default.py'],
  vscode:{Uri:{file:fsPath=>({fsPath})},ConfigurationTarget:{Global:1,Workspace:2,WorkspaceFolder:3},workspace:{getConfiguration:()=>{
   const saved={...values};return {...config,get:(key,fallback)=>saved[key]??fallback};
  }},
   window:{showWarningMessage:async(_message,options)=>{detail=options.detail;change();return answer}}}};
 globals.normalizedExplicitCodePath=vm.runInNewContext(ts.transpileModule(normalizePath+';normalizedExplicitCodePath',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,globals);
 const Host=vm.runInNewContext(ts.transpileModule(`class Host{${members.join('\n')} methods(){return {${props.join(',')}}}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,globals);
 const host=new Host(),worker={id:'w',host:'host',port:22,user:'',remotePath:'/project'};
 Object.assign(host,{client:{},captureProjectContext:()=>({root}),projectContextIsCurrent:c=>c.root===root&&!host.changed,
  workerCodeSyncTargets:()=>[worker],apiConfigDefinition:()=>({schema:{scope:'resource'}}),apiConfigUpdateTarget:(_schema,scope)=>({global:1,workspace:2,workspaceFolder:3})[scope],
  withSyncScopeWriteLease:async(identity,_action,fn)=>{identity.assertCurrent();return fn()},postState:()=>{},
  listSyncScopeUnion:async(_root,targets,relative,local)=>{reads.push({targets:Array.from(targets,x=>x.id),relative,local});return Object.assign([{path:'a',name:'a',directory:false}],{queryErrors:[],observations:{}})}});
 const grant=createProjectAuthorization(root),workers=()=>[{id:'w',host:worker.host,port:worker.port,user:worker.user,projectRoot:worker.remotePath}];
 const gateway=new ProjectGateway({root:()=>root,workers,store:{get:()=>grant},methods:()=>host.methods()});
 return {host,gateway,grant,worker,values,inspections,writes,reads,realUnion:Host.prototype.listSyncScopeUnion,detail:()=>detail,setRoot:v=>root=v,setAnswer:v=>answer=v,setChange:v=>change=v};
}

test('scope MCP saves through native review and rejects changes after review',async()=>{
 const f=fixture(),args={mode:'workers',paths:['work_dirs'],excluded:['work_dirs/private']};
 await assert.rejects(f.gateway.call('sync_scope_save',args),/取消/);assert.equal(f.writes.length,0);
 f.setAnswer('确认保存');let value=await f.gateway.call('sync_scope_save',args);assert.deepEqual(JSON.parse(JSON.stringify(value.paths)),['work_dirs']);assert.equal(f.writes.length,1);
 f.setChange(()=>{f.worker.host='changed'});await assert.rejects(f.gateway.call('sync_scope_save',args),/变化|CHANGED/);assert.equal(f.writes.length,1);
});
test('configuration scope writes and resets cannot bypass review or revoked permission',async()=>{
 const f=fixture(),args={key:'simpleExperiment.serverSync.scope',scope:'workspaceFolder',value:{paths:['.'],excluded:['work_dirs/private']}};
 await assert.rejects(f.gateway.call('configuration_set',args),/取消/);assert.equal(f.writes.length,0);
 f.setAnswer('确认保存');f.setChange(()=>{f.grant.permissions=[]});await assert.rejects(f.gateway.call('configuration_set',args),/AUTHORIZATION_REQUIRED/);assert.equal(f.writes.length,0);
 f.grant.permissions=['sync','configuration'];f.setChange(()=>{});await f.gateway.call('configuration_reset',{key:args.key,scope:args.scope});assert.equal(f.writes.length,1);assert.equal(f.writes[0].value,undefined);
});
test('local exclusion, configuration race and refresh failure keep their real outcomes',async()=>{
 const f=fixture(),args={mode:'local',paths:['a.py','b.py'],excluded:['b.py']};f.setAnswer('确认保存');
 f.setChange(()=>{f.values['serverSync.paths']=['work_dirs']});await assert.rejects(f.gateway.call('sync_scope_save',args),/变化/);assert.equal(f.writes.length,0);
 f.setChange(()=>{});f.host.postState=()=>{throw Error('refresh failed')};const result=await f.gateway.call('sync_scope_save',args);
 assert.deepEqual(JSON.parse(JSON.stringify(result.paths)),['a.py']);assert.equal(result.refreshRequested,false);assert.match(result.refreshError,/refresh failed/);
});
test('scope preview queries only explicitly selected Workers and reads the bound project',async()=>{
 const f=fixture(),value=await f.gateway.call('sync_scope_read',{mode:'workers'});assert.equal(value.root,process.cwd());
 await f.gateway.call('sync_scope_preview',{mode:'local',relativePath:'.',serverIds:[]});assert.deepEqual(f.reads[0],{targets:[],relative:'.',local:true});
 await f.gateway.call('sync_scope_preview',{mode:'workers',relativePath:'work_dirs',serverIds:['w']});assert.deepEqual(f.reads[1],{targets:['w'],relative:'work_dirs',local:false});
 await assert.rejects(f.gateway.call('sync_scope_preview',{mode:'workers',relativePath:'.',serverIds:['unknown']}),/UNKNOWN/);assert.equal(f.reads.length,2);
});
test('legacy local include paths accept project-relative spelling through reviewed configuration',async()=>{
 const f=fixture();f.setAnswer('确认保存');
 const receipt=await f.gateway.call('configuration_set',{key:'simpleExperiment.codeSync.includePaths',scope:'workspaceFolder',value:['./configs/model.yaml']});
 assert.deepEqual(JSON.parse(JSON.stringify(receipt.value)),['./configs/model.yaml']);
 assert.deepEqual(JSON.parse(JSON.stringify(f.writes[0].value)),['./configs/model.yaml']);
 await assert.rejects(f.gateway.call('configuration_set',{key:'simpleExperiment.codeSync.includePaths',scope:'workspaceFolder',value:['../outside']}),/相对路径|根目录/);
 assert.equal(f.writes.length,1);
});
test('scope review shows inherited and overridden effective selection before reset or null',async()=>{
 const f=fixture();f.setAnswer('确认保存');
 f.inspections['serverSync.scope']={globalValue:{paths:['work_dirs'],excluded:['work_dirs/private']},workspaceFolderValue:{paths:['.'],excluded:[]}};
 f.inspections['serverSync.paths']={defaultValue:['.'],workspaceValue:['work_dir']};
 await f.gateway.call('configuration_reset',{key:'simpleExperiment.serverSync.scope',scope:'workspaceFolder'});
 assert.match(f.detail(),/serverSync.scope \(global\)/);assert.match(f.detail(),/work_dirs\/private/);
 await f.gateway.call('configuration_set',{key:'simpleExperiment.serverSync.scope',scope:'workspaceFolder',value:null});
 assert.match(f.detail(),/serverSync.paths \(workspace\)/);assert.match(f.detail(),/work_dir/);
 await f.gateway.call('configuration_set',{key:'simpleExperiment.serverSync.scope',scope:'global',value:{paths:['tmp/result'],excluded:[]}});
 assert.match(f.detail(),/serverSync.scope \(workspaceFolder\)/);assert.match(f.detail(),/生效选择：\["\."\]/);
});
test('saved receipt keeps the original project when refresh switches the window',async()=>{
 const f=fixture(),root=process.cwd();f.setAnswer('确认保存');f.host.postState=()=>f.setRoot(root+'-other');
 const result=await f.gateway.call('sync_scope_save',{mode:'workers',paths:['work_dirs'],excluded:[]});
 assert.equal(result.root,root);assert.equal(f.writes.length,1);
});
test('scope preview rechecks permission and Worker binding after capability wait before any tree RPC',async()=>{
 for(const revoke of [true,false]){
  const f=fixture();let entered,release,calls=0;const waiting=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
  f.host.listSyncScopeUnion=f.realUnion;f.host.simpleSftpCapability=async()=>{entered();await gate;return {methodOptions:{'sync.projectTree':{workerWorkDirsTree:1}}};};
  f.host.simpleSftpApiCall=async()=>{calls++;return {entries:[]}};f.host.sftpServerOptions=x=>x;
  const pending=f.gateway.call('sync_scope_preview',{mode:'workers',relativePath:'.',serverIds:['w']});await waiting;
  if(revoke)f.grant.permissions=[];else f.worker.host='changed';release();
  await assert.rejects(pending,/AUTHORIZATION_REQUIRED|变化|CHANGED/);assert.equal(calls,0);
 }
});
