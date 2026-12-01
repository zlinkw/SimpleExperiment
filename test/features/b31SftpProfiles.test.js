const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
require('../_helpers/registerTsRequire');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'g004-sftp-gateway-'));
const vscode={workspace:{workspaceFolders:[{uri:{fsPath:root}}]},window:{showWarningMessage:async()=> '确认执行'}};
const original=Module._load;let mcpGateway;
try{Module._load=function(id,...args){return id==='vscode'?vscode:original.call(this,id,...args)};({mcpGateway}=require('../../src/extension/McpHost.ts'))}finally{Module._load=original}
function fixture({failureMethod,responses={}}={}){
 const workers=[{id:'w1',host:'host1',port:22,user:'user',remotePath:'/project/one'},{id:'w2',host:'host2',port:22,user:'user',remotePath:'/project/two'}],calls=[];
 const grant=createProjectAuthorization(root);grant.workers=workers.map(({id,host,port,user,remotePath})=>({id,host,port,user,projectRoot:remotePath}));
 const methods=['status','servers.list','servers.save','servers.delete','sync.projectInventory','sync.projectTree','sync.projectTreeState','sync.planLogPaths','sync.projectFileStats','remote.listDirs','sync.fromRemote','sync.downloadPaths','sync.downloadMappedPaths','sync.serverToServerFpsync','sync.serverToServer','sync.serverToServerBatch','transfers.list','transfers.reconcile','transfers.cancel','files.cleanup.preview','files.cleanup.status','files.cleanup.observeBatch','target.update','upload.files','upload.workspace','downloadScope.configure','downloadScope.read','handoff.markReady'];
 const host={context:{workspaceState:{get:()=>grant}},captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,refreshSharedConnectionSettings(){},workerCodeSyncTargets:()=>workers,createLocalApiMethods:()=>({}),
  readSimpleSftpCapabilities:async()=>({methods}),simpleSftpCapability:async()=>({methodOptions:{'sync.downloadMappedPaths':{memoryGeneralFiles:1},'sync.projectInventory':{declaredEnvAndTbLock:1}}}),sftpServerOptions:row=>({...row}),simpleSftpApiCall:async(method,params)=>{calls.push({method,params});if(method===failureMethod)throw Error('远端项目清单无效。');return responses[method]??(method==='downloadScope.read'?{ok:true,scope:{paths:['work/a'],extensions:['*'],maxFileSizeMB:64}}:method==='transfers.list'?{ok:true,operations:[{operationId:'op-9',operationInstanceId:'instance-1',origin:{localPath:root,host:'host1',port:22,remotePath:'/project/one',username:'user'}}]}:method==='transfers.reconcile'?{status:'notFound',settled:false}:method==='transfers.cancel'?{status:'cancelling'}:{ok:true})}};
 return {gateway:mcpGateway(host),calls,grant,workers,host};
}

const vm=require('node:vm');
const {PROJECT_TOOLS}=require('../../src/mcp/ToolCatalog.ts');
const {AjvJsonSchemaValidator}=require('@modelcontextprotocol/sdk/validation/ajv');
function backendFixture(){
 const file=path.join(process.env.B31_SFTP_ROOT,'test/b24ProfilesAndTargets.test.js');
 const src=fs.readFileSync(file,'utf8');const boundary=src.indexOf("test('shared profile writes");assert.ok(boundary>0);
 const mod=new Module(file,module);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
 mod._compile(src.slice(0,boundary)+'\nmodule.exports=fixture;',file);return mod.exports();
}
test('MCP profile and target updates preserve supported settings through the real SFTP handlers',async()=>{
 const b=backendFixture(),f=fixture(),old=vscode.window.showWarningMessage;let answer;
 f.host.readSimpleSftpCapabilities=async()=>({methods:['servers.list','servers.save','servers.setActive','target.update']});
 f.host.simpleSftpApiCall=async(method,params)=>b.methods[method](params);
 const validator=new AjvJsonSchemaValidator(),tool=name=>PROJECT_TOOLS.find(x=>x.name===name);
 async function call(name,args){assert.equal(validator.getValidator(tool(name).inputSchema)(args).valid,true);const result=await f.gateway.call(name,args);const v=validator.getValidator(tool(name).outputSchema)(result);assert.equal(v.valid,true,JSON.stringify(v.errors));return result;}
 const profile={id:'w1',enabled:false,sshConfigAlias:'alias-one',privateKeyPath:'C:/fixture/key'};
 vscode.window.showWarningMessage=async()=>answer;
 try{
  const before=b.state.writes.length;await assert.rejects(f.gateway.call('sftp_server_save',{server:profile}),/USER_APPROVAL_REQUIRED/);assert.equal(b.state.writes.length,before);
  answer='确认执行';let saved=await call('sftp_server_save',{server:profile});assert.equal(saved.server.enabled,false);assert.equal(saved.server.sshConfigHost,'alias-one');assert.equal(saved.server.privateKeyPath,'C:/fixture/key');
  let listed=await call('sftp_servers',{});assert.equal(listed.servers.find(x=>x.id==='other').label,'w1');assert.equal(listed.servers.find(x=>x.id==='off').enabled,false);
  await assert.rejects(call('sftp_server_activate',{id:'w1'}),/未找到指定服务器/);
  const prior=b.state.writes.length;await assert.rejects(call('sftp_server_save',{server:{id:'w1',enabled:false},setActive:true}),/停用/);assert.equal(b.state.writes.length,prior);
  saved=await call('sftp_server_save',{server:{id:'w1',enabled:true,sshConfigHost:'alias-two'},setActive:true});assert.equal(saved.activeServerId,'w1');assert.equal(saved.server.sshConfigHost,'alias-two');assert.equal(saved.server.privateKeyPath,'C:/fixture/key');
  assert.equal(b.box.sharedServerForOptions({server:{id:'w1'}},{id:'w1'}).host,'worker');
  saved=await call('sftp_server_save',{server:{id:'w1',enabled:false}});assert.notEqual(saved.activeServerId,'w1');
  const alias=await call('sftp_server_save',{server:{id:'alias-only',sshConfigAlias:'ssh-alias',remotePath:'/alias'}});assert.equal(alias.server.host,'ssh-alias');assert.equal(alias.server.sshConfigHost,'ssh-alias');assert.equal(alias.server.privateKeyPath,'');
  const initial={host:'project-c',username:'carol',port:2203,remotePath:'/c'};
  b.box.readSftpConfig=()=>{const v=b.state.files.get(path.join(root,'.vscode','sftp.json'));return v?JSON.parse(v):initial;};
  const patch={privateKeyPath:'C:/fixture/project-key',remotePath:'/updated'};
  const target=await call('sftp_target_update',{patch});assert.equal(target.host,'project-c');assert.equal(target.remotePath,'/updated');
  const config=b.box.readSftpConfig();assert.equal(config.privateKeyPath,patch.privateKeyPath);assert.equal(config.host,'project-c');assert.equal(b.state.confirmed.at(-1).sftp.privateKeyPath,patch.privateKeyPath);
  const source=fs.readFileSync(path.join(process.env.B31_SFTP_ROOT,'extension.js'),'utf8');const start=source.indexOf('function getSshTarget('),end=source.indexOf('function upsertAgentsFile(',start);assert.ok(start>=0&&end>start);
  const ssh=vm.runInNewContext(source.slice(start,end)+'\ngetSshArgs',{defaultConnectTimeoutSeconds:0});const args=Array.from(ssh(config,'echo fixture'));assert.equal(args[args.indexOf('-i')+1],patch.privateKeyPath);
  const aliasArgs=Array.from(ssh({host:alias.server.host,port:22},'echo fixture'));assert.ok(aliasArgs.includes('ssh-alias'));assert.equal(aliasArgs.includes('-i'),false);
  assert.equal(validator.getValidator(tool('sftp_server_save').inputSchema)({server:{id:'w1',unknown:true}}).valid,false);
  b.state.cancel=true;const writes=b.state.writes.length;await assert.rejects(call('sftp_server_save',{server:{id:'w1',enabled:true}}),/cancelled/);assert.equal(b.state.writes.length,writes);b.state.cancel=false;
  b.state.files.set('servers.json',JSON.stringify({version:1,activeServerId:'',servers:[]}));
  const disabled=await call('sftp_server_save',{server:{id:'new-disabled',host:'disabled-host',enabled:false}});assert.equal(disabled.activeServerId,'');assert.equal(disabled.server.enabled,false);
 }finally{vscode.window.showWarningMessage=old}
});
