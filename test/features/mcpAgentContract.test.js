const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {ProjectGateway}=require('../../src/mcp/ProjectGateway.ts');
const {createProjectAuthorization}=require('../../src/mcp/ProjectAuthorization.ts');
const {mcpInvocation}=require('../../src/mcp/Invocation.ts');
const root=path.resolve(__dirname,'../..'),digest='a'.repeat(64);
const workers=[{id:'n1',host:'host1',port:22,user:'user',projectRoot:'/project1'},{id:'n2',host:'host2',port:22,user:'user',projectRoot:'/project2'}];
const src=fs.readFileSync(path.resolve('src/extension/legacy.ts'),'utf8');
const start=src.indexOf('    async apiAgentLifecycle(params = {}) {'),end=src.indexOf('    async agentLifecycleServer(',start);assert.ok(start>=0&&end>start);
const expression=src.slice(start,end).trim().replace('async apiAgentLifecycle(params = {})','async function(params = {})');
const projectionStart=src.indexOf('    agentLifecycleObservationTarget(target, action) {'),projection=src.slice(projectionStart,start).trim().replace('agentLifecycleObservationTarget(target, action)','function(target, action)');assert.ok(projectionStart>=0);
function fixture({review=async()=> '确认执行',preview}={}){
 const calls=[];let grant=createProjectAuthorization(root);grant.workers=workers;
 const context={root},deps={stringArrayField:(obj,key)=>Array.isArray(obj[key])?[...new Set(obj[key].filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))]:[],
  AgentRuntimeScope_1:{selectAgentRuntimeTargets:(targets,ids)=>ids.map(id=>{const row=targets.find(t=>t.id===id);if(!row)throw Error('unknown target');return row})},
  mcpInvocation,isDeepStrictEqual:require('node:util').isDeepStrictEqual,confirmationRequired:preview=>Object.assign(Error('CONFIRM_REQUIRED'),{apiCode:2001,apiData:preview}),
  normalizeRemoteWriteTargets:x=>x,AgentTmuxPolicy_1:{defaultAgentTmuxSessionName:()=>'',defaultAgentTmuxWindowName:()=>''},path,__dirname:root,
  fs:{readFile:async()=>''},RuntimeManifest_1:{CURRENT_RUNTIME_VERSION:'fixture',sha256Text:()=>''},workspaceRoot:()=>root,sharedConnectionProfile:()=>({values:{}}),UiCommandCancelled:class extends Error{},SshTransportIdentity_1:{resolveOpenSshBinding:async target=>({hostname:target.host,user:target.user,port:target.port})},vscode:{window:{showWarningMessage:review}}};
 const compiled=ts.transpileModule(`const captured=(${expression});`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const method=new Function(...Object.keys(deps),`${compiled}\nreturn captured;`)(...Object.values(deps));
 const host={setupConfig:{workerTunnels:workers,remoteTmuxSessionPrefix:'fixture',condaEnv:'fixture'},tunnelConfig:{},
  agentRuntimeUploadTargets:()=>workers,agentLifecycleServer:async target=>target,agentRuntimeDirs:()=>({workDir:'/project',installDir:'/agent'}),agentLifecycleObservationTarget:new Function(`return (${projection})`)(),captureProjectContext:()=>context,projectContextIsCurrent:c=>c===context,
  agentLifecycleForTarget:async(target,action,_manifest,confirmed,echo,_guard,_binding,_absent,socket,closed)=>{
   calls.push({id:target.id,action,confirmed,echo,...(socket?{socket}:{}),...(closed?{closed}:{})});
   return action==='inspect'?{status:'legacy',legacyMigration:preview||{digest}}:{status:'migrated'};}};
 const gateway=new ProjectGateway({root:()=>root,workers:()=>workers,store:{get:()=>grant},methods:()=>({'agents.lifecycle':method.bind(host)})});
 return {gateway,calls,revoke:()=>{grant.permissions=[]}};
}

test('MCP Agent inspect and authorized mutation preserve explicit target identity',async()=>{
 const f=fixture();const inspected=await f.gateway.call('agent_inspect',{serverIds:['n1','n2']});assert.equal(inspected.results.length,2);
 assert.deepEqual(f.calls.map(x=>[x.id,x.action]),[['n1','inspect'],['n2','inspect']]);
 await f.gateway.call('agent_stop',{serverIds:['n1']});assert.deepEqual(f.calls.at(-1),{id:'n1',action:'stop',confirmed:true,echo:undefined});
 f.revoke();await assert.rejects(f.gateway.call('agent_stop',{serverIds:['n1']}),/AUTHORIZATION_REQUIRED/);assert.equal(f.calls.length,3);
});

test('MCP migration demands the exact digest before the mock mutation',async()=>{
 const f=fixture();
 for(const migrationDigests of [undefined,{n1:'b'.repeat(64)},{n1:''},{n1:'not-a-digest'}]){
  await assert.rejects(f.gateway.call('agent_migrate',{serverIds:['n1'],...(migrationDigests?{migrationDigests}:{})}),e=>e.apiCode===2001&&e.apiData.params.migrationDigests.n1===digest);
 }
 assert.ok(f.calls.every(x=>x.action==='inspect'));
 const result=await f.gateway.call('agent_migrate',{serverIds:['n1'],migrationDigests:{n1:digest}});
 assert.equal(result.results[0].status,'migrated');assert.deepEqual(f.calls.at(-1),{id:'n1',action:'migrate',confirmed:true,echo:digest});
 await assert.rejects(f.gateway.call('agent_migrate',{serverIds:['n1'],confirm:true}),/Unknown/);
});

test('isolated inspections and migration approval remain bound to one private socket',async()=>{
 const f=fixture(),isolatedTmuxSocket='/project/private/service.sock',args={serverIds:['n1'],isolatedTmuxSocket};
 await assert.rejects(f.gateway.call('agent_inspect',{...args,serverIds:['n1','n2']}),/AGENT_ISOLATION_INVALID/);
 await assert.rejects(f.gateway.call('agent_inspect',{...args,isolatedTmuxSocket:''}),/AGENT_ISOLATION_INVALID/);
 await assert.rejects(f.gateway.call('agent_restart',args),/Unknown/);
 assert.equal(f.calls.length,0);
 await f.gateway.call('agent_inspect',args);
 await assert.rejects(f.gateway.call('agent_migrate',args),e=>e.apiCode===2001&&e.apiData.params.isolatedTmuxSocket===isolatedTmuxSocket);
 await f.gateway.call('agent_migrate',{...args,migrationDigests:{n1:digest}});
 assert.deepEqual(f.calls.map(row=>row.action),['inspect','inspect','inspect','migrate']);
 assert.ok(f.calls.every(row=>row.socket===isolatedTmuxSocket&&row.id==='n1'));
});

test('MCP Agent targets must be explicit and match an enabled Worker',async()=>{
 const f=fixture();
 await assert.rejects(f.gateway.call('agent_stop',{}),/serverIds is required/);
 await assert.rejects(f.gateway.call('agent_stop',{serverIds:[]}),/AGENT_TARGET_REQUIRED/);
 await assert.rejects(f.gateway.call('agent_stop',{serverIds:['unknown']}),/MCP_WORKER_UNKNOWN/);
 await assert.rejects(f.gateway.call('agent_migrate',{serverIds:['n1'],migrationDigests:'bad'}),/must be an object/);
 assert.equal(f.calls.length,0);
});

test('only a single isolated migration can resume using the original reviewed digest and window',async()=>{
 const socket='/project/private/service.sock',closed={server:'4',session:'w-agent',windowName:'agent',windowId:'@1',paneId:'%1',cwd:'/project',socket,socketIdentity:[21,57]};
 const args={serverIds:['n1'],isolatedTmuxSocket:socket,isolatedClosedWindow:closed,migrationDigests:{n1:digest}};
 const f=fixture();
 for(const action of ['inspect','restart','ensure','stop'])
  await assert.rejects(f.gateway.call('agent_'+action,{serverIds:['n1'],isolatedClosedWindow:closed}),/Unknown/);
 for(const patch of [{serverIds:['n1','n2']},{isolatedTmuxSocket:'/project/private/other.sock'},{isolatedClosedWindow:{}}])
  await assert.rejects(f.gateway.call('agent_migrate',{...args,...patch}),/AGENT_ISOLATION_INVALID/);
 await assert.rejects(f.gateway.call('agent_migrate',{serverIds:['n1'],isolatedClosedWindow:closed,migrationDigests:{n1:digest}}),/AGENT_ISOLATION_INVALID/);
 for(const migrationDigests of [{},{n2:digest},{n1:'invalid'},{n1:[digest]}])
  await assert.rejects(f.gateway.call('agent_migrate',{...args,migrationDigests}),/AGENT_MIGRATION_CONFIRM_REQUIRED/);
 assert.deepEqual(f.calls,[]);
 for(const preview of [{digest:'b'.repeat(64),tmuxWindow:closed},{digest,tmuxWindow:{...closed,socketIdentity:[21,58]}}]){
  const changed=fixture({preview,review:()=>assert.fail('changed proof reached review')});
  await assert.rejects(changed.gateway.call('agent_migrate',args),/AGENT_MIGRATION_PREVIEW_CHANGED/);
  assert.deepEqual(changed.calls.map(c=>c.action),['inspect']);
 }
 const preview={digest,tmuxWindow:structuredClone(closed),runningVersion:null};
 let decision;
 const resumed=fixture({preview,review:async(title,options)=>{
  assert.match(title,/原 Agent 迁移/);assert.equal(options.modal,true);
  assert.ok(options.detail.includes(socket));assert.match(options.detail,/@1/);assert.match(options.detail,/不会再次关闭窗口/);
  if(decision==='revoke')resumed.revoke();
  return decision?'确认执行':undefined;
 }});
 await assert.rejects(resumed.gateway.call('agent_migrate',args),/取消/);
 decision='confirm';await resumed.gateway.call('agent_migrate',args);
 decision='revoke';await assert.rejects(resumed.gateway.call('agent_migrate',args),/AUTHORIZATION_REQUIRED/);
 assert.deepEqual(resumed.calls.map(row=>[row.action,row.confirmed]),[['inspect',false],['inspect',false],['migrate',true],['inspect',false]]);
 for(const row of resumed.calls){assert.equal(row.id,'n1');assert.equal(row.socket,socket);assert.equal(row.echo,digest);assert.deepEqual(row.closed,closed);}
});
