const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const {hasVerifiedCompletion,completionIdentity}=require('../../src/features/VerifiedCompletion.ts');

test('an artifact fence never uses cached execution after a failed or mismatched query', async () => {
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);let method;
 function visit(node){if(ts.isMethodDeclaration(node)&&node.name.getText(tree)==='refreshWorkerTaskSnapshot')method=node.getText(tree);ts.forEachChild(node,visit);}visit(tree);
 const code=ts.transpileModule('class Host {'+method+'};Host.prototype.refreshWorkerTaskSnapshot',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const refresh=vm.runInNewContext(code,{workspaceRoot:()=>'/project',workerTaskSnapshotPayload:value=>value});
 const cached={queryComplete:true,executionOnly:true,capabilities:{taskLifecycle:2},tasks:[{commandId:'old',observation:{tmux:{dead:true,exitCode:0}}}]};
 let response,cacheWrites=0;
 const client={getWorkerTasks:async()=>{if(response instanceof Error)throw response;return response;}};
 const host={client,loadDistributedQueue:async()=>({plans:[]}),cachedWorkerTaskSnapshot:()=>cached,
  storeWorkerTaskSnapshot:()=>{cacheWrites++;},postState:()=>{}};
 const options={executionOnly:true,fenceQueryId:'fresh-fence'};
 response=new Error('connection lost');await assert.rejects(refresh.call(host,'a','/project','key',options),/connection lost/);
 response={...cached,fenceQueryId:'old-fence'};await assert.rejects(refresh.call(host,'a','/project','key',options),/本轮任务窗口核查/);
 response={...cached,fenceQueryId:'fresh-fence',tasks:[]};const fresh=await refresh.call(host,'a','/project','key',options);
 assert.equal(fresh.fenceQueryId,'fresh-fence');assert.equal(fresh.tasks.length,0);assert.equal(cacheWrites,0);
});

test('automatic and manual artifact actions bind the selected paths and exclusions to the active scope', async () => {
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true),methods=new Map();
 function visit(node){if(ts.isMethodDeclaration(node)&&['syncCompletedPlanArtifacts','artifactSyncFromUi'].includes(node.name.getText(tree)))methods.set(node.name.getText(tree),node.getText(tree));ts.forEachChild(node,visit);}visit(tree);
 assert.equal(methods.size,2);
 let scope={paths:['work_dirs'],excluded:['work_dirs/private']}, captured;
 class CompletedJobSyncHost { constructor(_host,_root,current){this.current=current;} async run(paths,options){captured={paths,options,current:this.current};return {synced:1,excluded:0,errors:[]};} }
 const code=ts.transpileModule('class Host {'+[...methods.values()].join('\n')+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const Host=vm.runInNewContext(code,{CompletedJobSyncHost,hasVerifiedCompletion,mcpInvocation:{getStore:()=>undefined},workspaceRoot:()=>'/project',configuredMirrorScope:()=>structuredClone(scope),vscode:{workspace:{getConfiguration:()=>({})},Uri:{file:x=>x}}});
 const job={index:0,command:'run',commandId:'c',workerId:'a',outputDir:'work/a',status:'completed',lifecycleProtocol:2};
 const plan={id:'p',projectId:'/project',jobs:[job]};
 job.verifiedCompletion={schemaVersion:1,identity:completionIdentity(plan,job),verifiedAt:'2026-01-01T00:00:00Z',exitCode:0};
 const host=new Host();Object.assign(host,{client:{},projectContextGeneration:1,taskLifecycleProtocol:2,workerCodeSyncTargets:()=>[{id:'a'},{id:'b'}],projectContextIsCurrent:()=>true,
  loadDistributedQueue:async()=>({plans:[plan]}),postState:()=>{}});
 for(const action of [()=>host.syncCompletedPlanArtifacts({root:'/project'}),()=>host.artifactSyncFromUi({planId:'p',jobIndex:0,commandId:'c'})]){
  scope={paths:['work_dirs'],excluded:['work_dirs/private']};await action();
  assert.deepEqual(Array.from(captured.paths),['work_dirs']);assert.deepEqual(Array.from(captured.options.excluded),['work_dirs/private']);assert.equal(captured.current(),true);
  scope.excluded=[];assert.equal(captured.current(),false,'a changed exclusion invalidates an in-flight round');
 }
});

test('automatic sync ignores legacy completed rows while retaining protocol 2 and selected exclusions', async () => {
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);let method;
 function visit(node){if(ts.isMethodDeclaration(node)&&node.name.getText(tree)==='syncCompletedPlanArtifacts')method=node.getText(tree);ts.forEachChild(node,visit);}visit(tree);
 let calls=[];class CompletedJobSyncHost {async run(paths,options){calls.push({paths,excluded:options.excluded});return {synced:1,excluded:0,errors:[]};}}
 const plans=[{id:'old',projectId:'/project',resultPathPolicy:'declared',jobs:[{status:'completed',outputDir:'work/old'}]},{id:'p',projectId:'/project',jobs:[{lifecycleProtocol:2,command:'run'}]}];
 const code=ts.transpileModule('class Host {'+method+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const Host=vm.runInNewContext(code,{CompletedJobSyncHost,workspaceRoot:()=>'/project',configuredMirrorScope:()=>({paths:['work_dirs'],excluded:['work_dirs/private']}),
  vscode:{workspace:{getConfiguration:()=>({})},Uri:{file:x=>x}},
  PlanArtifactSyncStatus:{pendingCompletedPlanMirrors:()=>plans},DistributedPlanQueue:{canonicalProjectId:x=>x}});
 const host=new Host();Object.assign(host,{client:{},taskLifecycleProtocol:1,workerCodeSyncTargets:()=>[{id:'a'},{id:'b'}],projectContextIsCurrent:()=>true,
  loadDistributedQueue:async()=>({plans}),lastWorkerProbes:{a:{status:'ok'}},syncDistributedJobArtifacts:()=>assert.fail('protocol 2 must never enter legacy sync')});
 await host.syncCompletedPlanArtifacts({root:'/project'});assert.equal(calls.length,1);assert.deepEqual(Array.from(calls[0].paths),['work_dirs']);assert.deepEqual(Array.from(calls[0].excluded),['work_dirs/private']);
});
