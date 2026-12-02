const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
require('../_helpers/registerTsRequire');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'g005-b40-sftp-'));
const vscode={workspace:{workspaceFolders:[{uri:{fsPath:root}}]},window:{showWarningMessage:async()=>{throw Error('unexpected confirmation')}}};
const original=Module._load;let mcpGateway;
try{Module._load=function(id,...args){return id==='vscode'?vscode:original.call(this,id,...args)};({mcpGateway}=require('../../src/extension/McpHost.ts'))}finally{Module._load=original}

test('MCP project reads reject stale project client and Worker responses while preserving permissions',async()=>{
 const workers=[{id:'w1',host:'fixture.invalid',port:22,user:'user',remotePath:'/fixture'}];
 const grant=createProjectAuthorization(root);grant.permissions=[];
 grant.workers=workers.map(({id,host,port,user,remotePath})=>({id,host,port,user,projectRoot:remotePath}));
 let current=true,resolveRequest,rejectRequest,started,calls=0;
 const host={context:{workspaceState:{get:()=>grant}},client:{},captureProjectContext:()=>({root}),projectContextIsCurrent:()=>current,
  refreshSharedConnectionSettings(){},workerCodeSyncTargets:()=>workers,createLocalApiMethods:()=>({}),sftpServerOptions:row=>({...row}),
  readSimpleSftpCapabilities:async()=>({methods:['sync.projectTree','sync.projectTreeState','sync.projectInventory','sync.projectFileStats','sync.planLogPaths','remote.listDirs']}),
  simpleSftpApiCall:()=>{calls++;started();return new Promise((resolve,reject)=>{resolveRequest=resolve;rejectRequest=reject})}};
 const gateway=mcpGateway(host);
 const cases=[['sftp_tree',{}],['sftp_tree_state',{}],['sftp_inventory',{}],['sftp_file_stats',{paths:['a']}],
  ['sftp_plan_logs',{planFile:'plans/p.yaml',statePath:'state/p.json'}],['sftp_remote_directories',{relativePath:'sub'}]];
 for(const [name,extra] of cases){
  if(name==='sftp_remote_directories'){
   const before=calls;await assert.rejects(gateway.call(name,{workerId:'w1',...extra}),/AUTHORIZATION_REQUIRED/);assert.equal(calls,before);
  }
  grant.permissions=name==='sftp_remote_directories'?['sync']:[];
  for(const change of ['none','root','owner','client','worker','error']){
   current=true;host.client={};workers[0].host='fixture.invalid';vscode.workspace.workspaceFolders[0].uri.fsPath=root;
   const ready=new Promise(resolve=>{started=resolve});const pending=gateway.call(name,{workerId:'w1',...extra});await ready;
   if(change==='root')vscode.workspace.workspaceFolders[0].uri.fsPath=root+'-other';
   if(change==='owner')current=false;
   if(change==='client')host.client={};
   if(change==='worker')workers[0].host='changed.invalid';
   if(change==='error')rejectRequest(Error('original SFTP failure'));else resolveRequest({ok:true});
   if(change==='none')assert.deepEqual(await pending,{ok:true});
   else if(change==='error')await assert.rejects(pending,/original SFTP failure/);
   else await assert.rejects(pending,/MCP_WORKSPACE_CHANGED|MCP_WORKER_TARGET_CHANGED/);
  }
 }
 vscode.workspace.workspaceFolders[0].uri.fsPath=root;
});
