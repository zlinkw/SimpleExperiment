const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const source=fs.readFileSync('src/extension/legacy.ts','utf8'),ast=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);
const cls=ast.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
function host(names,globals={}){const code='class Host{'+cls.members.filter(n=>names.includes(n.name?.getText(ast))).map(n=>n.getText(ast)).join('\n')+'};Host;';
 return new(vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,globals))();}
test('actual preflight synchronizes every Worker and never consults the old Hub target',async()=>{
 const h=host(['ensureWorkerCodeReadyForPlanCheck'],{mcpInvocation:{getStore:()=>({permission:scope=>assert.equal(scope,'experiment')})},UiCommandCancelled:class extends Error{}});let sync;const projectContext={root:'project'};
 Object.assign(h,{captureProjectContext:()=>projectContext,projectContextIsCurrent:value=>value===projectContext,prepareSftpTargets:async()=>{},assertPlanTopologyReady:()=>({mode:'worker_pool'}),planSchedulerWorkerId:()=> 'b',
  workerCodeSyncTargets:()=>[{id:'a'},{id:'b'}],syncCodeTargets:async (targets,_scope,options)=>{assert.strictEqual(options.projectContext,projectContext);options.assertCurrent();sync=targets;return targets},stampWorkerPoolManualTarget(){throw Error('unexpected fallback')},hubCodeSyncTarget(){throw Error('Hub contacted')}});
 await h.ensureWorkerCodeReadyForPlanCheck({});assert.deepEqual(Array.from(sync,x=>x.id),['b','a']);
});
test('preflight code sync stops when the project changes during preparation',async()=>{
 const h=host(['ensureWorkerCodeReadyForPlanCheck'],{UiCommandCancelled:class extends Error{}});let current=true,syncs=0;const context={root:'project'};
 Object.assign(h,{captureProjectContext:()=>context,projectContextIsCurrent:()=>current,prepareSftpTargets:async()=>{current=false},syncCodeTargets:async()=>syncs++});
 await assert.rejects(h.ensureWorkerCodeReadyForPlanCheck({}),/工作区已切换/);assert.equal(syncs,0);
});
test('preflight does not treat a completed takeover upload as verified code',async()=>{
 const h=host(['ensureWorkerCodeReadyForPlanCheck'],{UiCommandCancelled:class extends Error{}}),context={root:'project'};let stamped=false;
 Object.assign(h,{captureProjectContext:()=>context,projectContextIsCurrent:()=>true,prepareSftpTargets:async()=>{},assertPlanTopologyReady(){},
  planSchedulerWorkerId:()=> 'w',workerCodeSyncTargets:()=>[{id:'w'}],syncCodeTargets:async targets=>Object.assign(targets,{unverifiedWorkerIds:['w']}),
  stampWorkerPoolManualTarget(){stamped=true}});
 await assert.rejects(h.ensureWorkerCodeReadyForPlanCheck({}),/代码就绪仍待核实/);assert.equal(stamped,false);
});
test('manual upload reports takeover as uploaded but does not count it as verified',async()=>{
 const h=host(['syncManualWorkerCode']);
 Object.assign(h,{workerCodeSyncTargets:()=>[{id:'w',role:'worker'}],syncCodeTargets:async targets=>Object.assign(targets,{unverifiedWorkerIds:['w']})});
 const result=await h.syncManualWorkerCode();assert.equal(result.syncedWorkerIds.length,0);assert.match(result.message,/已上传 1 台.*待核实/);
});
test('retired Hub API requests reject but saved Hub modes migrate to the Worker inventory',()=>{
 const h=host(['apiPrepareTopology','apiTopologyAssessmentForConfig'],{TopologyMode_1:require('../../dist/features/TopologyMode'),topologyModeLabel:()=> 'Worker 模式'});
 h.setupConfig={workerTunnels:[{id:'a',enabled:true}],savedSessionPath:'old',agentProjectDir:'/old'};
 assert.throws(()=>h.apiPrepareTopology('hub_worker',[]),/HUB_REMOVED/);assert.throws(()=>h.apiPrepareTopology('', ['hub']),/HUB_REMOVED/);
 assert.equal(h.apiPrepareTopology('',[]).mode,'worker_pool');assert.equal(h.apiTopologyAssessmentForConfig('single_worker').mode,'worker_pool');
});
test('shared Agent defaults save both selected values without changing Worker connections or validating Conda',async()=>{
 const h=host(['saveAgentDefaultsFromUi'],{recordField:(m,k)=>m[k],normalizeCondaEnvSetting:value=>String(value||'').trim()});let patch;
 h.setupConfig={remoteTmuxSessionPrefix:'old',condaEnv:'/old/env',workerTunnels:[{id:'a'}]};h.applySetupDraft=async p=>patch=p;
 await h.saveAgentDefaultsFromUi({patch:{remoteTmuxSessionPrefix:'chosen',condaEnv:'/user/chosen environment'}});
 assert.equal(patch.remoteTmuxSessionPrefix,'chosen');assert.equal(patch.condaEnv,'/user/chosen environment');assert.ok(!('workerTunnels' in patch));
});
test('editing a Worker label preserves project, session, address and quota fields',async()=>{
 const body=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='promptWorkerTunnel').getText(ast);
 const prompt=vm.runInNewContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+';promptWorkerTunnel',{
  input:async(title,value)=>title==='Worker 显示名称'?'edited':value,inputPort:async(_,value)=>value,pickAuthMethod:async value=>value
 });
 const seed=Object.freeze({id:'test',displayName:'old',workerHost:'test.invalid',workerUser:'user',workerSshPort:2222,
  hubHost:'test.invalid',hubUser:'user',hubSshPort:2222,localForwardHost:'127.0.0.2',localForwardPort:31000,
  remoteAgentHost:'127.0.0.3',remoteAgentPort:31001,remoteTelemetryPort:31001,authMethod:'password',enabled:false,
  agentProjectDir:'/home/user/test',projectWorkDir:'/home/user',condaEnv:'demo',gpuJobsPerCard:2,gpuQuotaConfigured:true,
  savedSessionPath:'sessions/demo.xsh',savedSessionForwardIndex:1,gpuCardOverrides:[{gpuId:'0',jobsPerCard:1}]});
 const edited=await prompt(seed,0,{});
 assert.equal(edited.displayName,'edited');
 for(const key of Object.keys(seed)) if(key!=='displayName')assert.deepEqual(edited[key],seed[key],key);
});
test('tunnel dialogs cannot publish a stale project selection',async()=>{
 const h=host(['saveTunnelDialog','configureTunnelPorts'],{UiCommandCancelled:class extends Error{},inputPort:async(_,value)=>{active='other';return value}});
 let active='one',writes=0;
 h.setupConfig={ports:{workerLocalPortRange:{start:30000,end:30100}}};
 h.captureProjectContext=()=>({root:active});
 h.projectContextIsCurrent=owner=>owner.root===active;
 h.applySetupDraft=async(_,options)=>{
  assert.equal(options.projectRoot,'one');assert.equal(options.isSaveOwnerCurrent(),true);
  writes++;active='other';options.assertSaveCurrent({},true);
 };
 await assert.rejects(h.configureTunnelPorts(),/未保存隧道配置/);
 assert.equal(writes,0);
 active='one';
 await assert.rejects(h.saveTunnelDialog({root:'one'},{}),/原项目核对/);
 assert.equal(writes,1);
});
test('Worker tunnel configuration saves only on explicit completion',async()=>{
 async function run(actions,entry='configureWorkerTunnels'){
  const writes=[],notices=[],remaining=[...actions];
  const vscode={window:{showQuickPick:async items=>{const action=remaining.shift();return action===null?undefined:items.find(item=>item.action===action)},showInformationMessage:message=>notices.push(message)}};
  const h=host(['configureWorkerTunnels','configureXshellSavedSessions','configureXshellRealtimeTunnel','saveTunnelDialog'],{vscode,authMethodLabel:()=> 'auth',promptWorkerTunnel:async current=>current?{...current,displayName:'edited'}:{id:'new',enabled:true}});
  h.captureProjectContext=()=>({root:'active'});h.projectContextIsCurrent=owner=>owner.root==='active';
  h.setupConfig={workerTunnels:[{id:'existing',enabled:true}]};h.applySetupDraft=async patch=>writes.push(patch);
  assert.equal(await h[entry](),actions.at(-1)==='done');assert.equal(remaining.length,0);return {writes,notices};
 }
 for(const [entry,actions] of [
  ['configureWorkerTunnels',[null]],
  ['configureWorkerTunnels',['add',null]],
  ['configureWorkerTunnels',['worker','edit',null]],
  ['configureWorkerTunnels',['worker','toggle',null]],
  ['configureWorkerTunnels',['worker',null,null]],
  ['configureXshellSavedSessions',[null]],
  ['configureXshellRealtimeTunnel',[null]],
 ]){const result=await run(actions,entry);assert.equal(result.writes.length,0,`${entry} ${actions}`);assert.equal(result.notices.length,0);}
 const result=await run(['add','done']);assert.equal(result.writes.length,1);assert.equal(result.notices.length,1);
 assert.equal(result.writes[0].workerRealtimeMode,'hub_plus_workers');assert.equal(result.writes[0].workerTelemetryMode,'hub_plus_worker_telemetry');
 assert.deepEqual(Array.from(result.writes[0].workerTunnels,w=>w.id),['existing','new']);
 for(const entry of ['configureXshellSavedSessions','configureXshellRealtimeTunnel']){
  const completed=await run(['done'],entry);assert.equal(completed.writes.length,1);assert.equal(completed.notices.length,1);
  assert.deepEqual(Array.from(completed.writes[0].workerTunnels,w=>w.id),['existing']);
 }
});
