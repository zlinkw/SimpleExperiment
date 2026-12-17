"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),vm=require("node:vm");
const {isDeepStrictEqual}=require("node:util"),{createHash}=require("node:crypto");
require("../_helpers/registerTsRequire");
const {ProjectGateway}=require("../../src/mcp/ProjectGateway.ts");
const {createProjectAuthorization}=require("../../src/mcp/ProjectAuthorization.ts");
const source=name=>fs.readFileSync(path.resolve(__dirname,"../../src",name),"utf8");
const root="D:/synthetic-create-only";
const owner={root},client={};
const worker={id:"worker-a",host:"fake-worker",port:22,user:"test",projectRoot:"/synthetic"};
const qualify=files=>({workerId:worker.id,files});
function liveCaps(marker){
 return {methods:["upload.files"],instanceId:"fake:instance",methodOptions:{"upload.files":{createOnly:marker}}};
}
function select(raw,match){
 const tree=ts.createSourceFile("real.ts",raw,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS), hits=[];
 function visit(node){if(match(node))hits.push(node.getText(tree));ts.forEachChild(node,visit)}
 visit(tree);assert.equal(hits.length,1);return hits[0];
}
const sameName=(node,name)=>node.name?.text===name;
function evaluate(code,env){
 const context=vm.createContext(env,{codeGeneration:{strings:false,wasm:false}});
 vm.runInContext(ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context,{timeout:1200});
 return context.out;
}
function usingHost(marker,{ accept=true,stale=false }={}){
 const calls=[];let current=true;
 const options={id:worker.id,host:worker.host,port:worker.port,username:worker.user,remotePath:worker.projectRoot};
 const host={client,captureProjectContext:()=>owner,projectContextIsCurrent:()=>current,
  workerCodeSyncTargets:()=>[{id:worker.id}],sftpServerOptions:()=>options,
  readSimpleSftpCapabilities:async()=>liveCaps(marker),
  simpleSftpCapability:async method=>{calls.push(["capability",method]);if(stale)current=false;return liveCaps(marker);},
  simpleSftpApiCall:async (method,params,...rest)=>{rest[3]?.();calls.push(["post",method,params]);return {ok:true};},
 };
 const props=select(source("extension/McpHost.ts"),node=>ts.isPropertyAssignment(node)&&sameName(node,"sftp")&&ts.isObjectLiteralExpression(node.initializer)&&node.initializer.properties.some(p=>sameName(p,"uploadFilesCreateOnly")));
 const sftp=evaluate("this.out=({"+props+"}).sftp;",{
  host,path:path.win32,isDeepStrictEqual,structuredClone,
  fs:{realpath:async p=>{calls.push(["realpath",p]);return p;}},
  mcpInvocation:{getStore:()=>({permission(name){calls.push(["permission",name]);}})},
  vscode:{workspace:{workspaceFolders:[{uri:{fsPath:root}}]},window:{showWarningMessage:async (...args)=>{
   calls.push(["review",JSON.parse(args[1].detail)]);
   return accept?args[2]:undefined;
  }}},
 });
 return {sftp,calls};
}
function gateway(sftp,allow=true){
 // Authorization probes only the existing test directory's stat/realpath; never reads settings or grant state.
 const localFixtureRoot=__dirname,grant=createProjectAuthorization(localFixtureRoot);grant.workers=[worker];
 return new ProjectGateway({root:()=>localFixtureRoot,workers:()=>[worker],methods:()=>({}),store:{get:()=>allow?grant:undefined},sftp});
}
test("create-only upload is advertised only by the matched strict live feature and never broadens gateway permissions",async()=>{
 const args=qualify(["isolated/new.txt"]);
 for(const unsupported of [undefined,"1",true,0]){
  const f=usingHost(unsupported),g=gateway(f.sftp);
  const catalog=(await g.catalog()).find(x=>x.name==="sftp_upload_files");
  assert.ok(catalog);assert.equal(catalog.inputSchema.properties.createOnly,undefined);
  await assert.rejects(g.authorize("sftp_upload_files",{...args,createOnly:true}),/SFTP_CREATE_ONLY_UPLOAD_UNAVAILABLE/);
  await assert.doesNotReject(g.authorize("sftp_upload_files",args));
  assert.ok(!f.calls.some(([kind])=>kind==="post"||kind==="review"));
 }
 const f=usingHost(1),g=gateway(f.sftp),t=(await g.catalog()).find(x=>x.name==="sftp_upload_files");
 assert.equal(t.inputSchema.properties.createOnly.type,"boolean");
 assert.ok(!t.inputSchema.required.includes("createOnly"));
 await assert.rejects(g.authorize(t.name,{...args,createOnly:"true"}),/boolean/);
 await assert.rejects(gateway(f.sftp,false).authorize(t.name,{...args,createOnly:true}),/AUTHORIZATION_REQUIRED/);
});
test("actual host never opens a create-only review for unverifiable capability and never sends on cancellation",async()=>{
 const args={...qualify(["isolated/new.txt"]),createOnly:true};
 for(const f of [usingHost("1"),usingHost(1,{stale:true})]){
  await assert.rejects(f.sftp.call("upload.files",args),/SFTP_CREATE_ONLY_UPLOAD_UNAVAILABLE|MCP_WORKSPACE_CHANGED/);
  assert.ok(!f.calls.some(([kind])=>["review","realpath","post"].includes(kind)));
 }
 for(const files of [[],["isolated/new.txt","isolated/new.txt"],["isolated/new.txt","isolated/other.txt"],[root+"/file"],["D:file"]]){
  const f=usingHost(1);
  await assert.rejects(f.sftp.call("upload.files",{...qualify(files),createOnly:true}),/SFTP_CREATE_ONLY_SINGLE_FILE_REQUIRED/);
  assert.deepEqual(f.calls,[],"reject before capability, preview, filesystem probe or send");
 }
 const cancelled=usingHost(1,{accept:false});
 await assert.rejects(cancelled.sftp.call("upload.files",args),/MCP_USER_APPROVAL_REQUIRED/);
 assert.ok(!cancelled.calls.some(([kind])=>kind==="post"));
 assert.deepEqual(cancelled.calls.find(([kind])=>kind==="review")[1].selection,{files:["isolated/new.txt"],createOnly:true});
 const f=usingHost(1);
 await f.sftp.call("upload.files",args);
 const sent=f.calls.find(([kind])=>kind==="post")[2];
 assert.equal(sent.createOnly,true);assert.ok(sent.confirm&&sent.pathConfirmed);
 assert.equal(sent.files[0].remoteName,"isolated/new.txt");
 assert.ok(f.calls.findIndex(([kind])=>kind==="capability")<f.calls.findIndex(([kind])=>kind==="review"));
 const normal=usingHost(undefined);await normal.sftp.call("upload.files",qualify(["isolated/new.txt","isolated/other.txt"]));
 assert.ok(!normal.calls.some(([kind])=>kind==="capability"));
 const legacyRequest=normal.calls.find(([kind])=>kind==="post")[2];
 assert.equal(legacyRequest.createOnly,undefined);
 assert.equal(legacyRequest.files.length,2);
});
test("the actual send path rejects an unsupported final capability before forming a publish request and binds the protected receipt",async()=>{
 const raw=source("core/SimpleSftpProgressWait.ts");
 const names=["sftpRequestKey","callSftpWithProgress"];
 const functions=names.map(name=>select(raw,node=>ts.isFunctionDeclaration(node)&&sameName(node,name)).replace(/^export /,""));
 const api=evaluate(functions.join(String.fromCharCode(10))+";this.out={sftpRequestKey,callSftpWithProgress};",{
  process:{platform:"win32"},createHash,identityOf:()=>undefined,assertRetryRequestCurrent(){},retryRequestSignal:()=>undefined,
  fetch(){assert.fail("zero RPC and stream traffic expected");},
 });
 const args={files:[{localPath:root+"/file",remoteName:"file"}]};
 for(const marker of [undefined,true,"1",0])
  await assert.rejects(api.callSftpWithProgress("upload.files",{...args,createOnly:true},async()=>liveCaps(marker)),
   error=>error.sftpNotStarted===true&&/SFTP_CREATE_ONLY_UPLOAD_UNAVAILABLE/.test(error.message));
 const ordinary=api.sftpRequestKey("upload.files",args),protectedKey=api.sftpRequestKey("upload.files",{...args,createOnly:true});
 assert.notEqual(protectedKey,ordinary);
 assert.equal(ordinary,api.sftpRequestKey("upload.files",{...args,createOnly:false}));
 assert.notEqual(protectedKey,api.sftpRequestKey("upload.files",{createOnly:true,files:[{localPath:root+"/other",remoteName:"other"}]}));
});
test("the actual blocker branch does not reconcile or send a second create-only upload",()=>{
 const raw=source("core/SimpleSftpProgressWait.ts");
 const branch=select(raw,node=>ts.isIfStatement(node)&&node.expression.getText().includes("blocker?.blockedOperationId")&&node.thenStatement.getText().includes("await sendOperation()"));
 const execute=evaluate("this.out=async (params, blocker, requestKey, confirmSftpOperationStopped, sendOperation)=> { const method='upload.files', mappedCancelled=false, reconcileBlocked=true, fileOperation=true, metadataRead=false, discovery={}; const recovery={}; let payload, mappedData; const receive=x=>x, assertRetryRequestCurrent=()=>{}, requestAbort={signal:{throwIfAborted(){}}}; "+branch+"; return payload; };",{});
 let settled=0,sent=0;
 const receipt={blockedOperationId:"synthetic",blockedRequestKey:"scope",operationInstanceId:"synthetic",notStarted:false};
 const args=[receipt,"scope",()=>settled++,()=>++sent];
 return (async()=>{
  assert.equal(await execute({createOnly:true},...args),undefined);
  assert.equal(settled,0);assert.equal(sent,0);
  assert.equal(await execute({},...args),1);
  assert.equal(settled,1);assert.equal(sent,1);
 })();
});
