const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
const { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
const { mcpInvocation } = require('../../src/mcp/Invocation.ts');
const hostRequire = name => name === '../core/PlanYaml' ? require('../../src/core/PlanYaml.ts')
  : name === '../vendor/yaml' ? require('../../dist/vendor/yaml') : require(name);

function hostMethods() {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === 'RealtimeTunnelPanelProvider');
  const api = cls.members.find(n => n.name?.getText(tree) === 'createLocalApiMethods');
  const save = cls.members.find(n => n.name?.getText(tree) === 'savePlanFromUi');
  const properties = [];
  function visit(n) {
    if (ts.isPropertyAssignment(n) && ['"plans.save"', '"plans.runBatch"', '"projects.branchPreview"'].includes(n.name.getText(tree))) properties.push(n.getText(tree));
    ts.forEachChild(n, visit);
  }
  visit(api); assert.equal(properties.length, 3);
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'mcp-plan-')), contents = new Map(), choices = [], runs = [];
  let answer = '保存', onPrompt = ()=>{}, onMkdir = async()=>{}, onPublish=()=>{}, activeRoot = root;
  const missing = () => Object.assign(Error('missing'), { code: 'ENOENT' });
  const fakefs = { readFile: async file => { if (!contents.has(file)) throw missing(); return contents.get(file); }, mkdir: async()=>onMkdir() };
  const context = {
    path, fs: fakefs, mcpInvocation, workspaceRoot:()=>activeRoot, planDirSafe:()=> 'plans',
    stringField:(value,key)=>typeof value[key] === 'string' ? value[key] : '',
    safeWorkspacePlanPath:(base,file,dir)=> { const full=path.resolve(base,file), planRoot=path.resolve(base,dir); if (!full.startsWith(planRoot+path.sep)) throw Error('outside PLAN'); return full; },
    safeResultOutputPath:async(base,relative)=>path.resolve(base,relative),
    atomicWriteText:async(file,text,options)=>{ await options.beforeRename(); contents.set(file,text); onPublish(); },
    vscode:{window:{showWarningMessage:async(...args)=>{choices.push(args); onPrompt(); return answer;}}},
    UiCommandCancelled:class UiCommandCancelled extends Error {},
    runSelectedPlans:async(_host,params)=>{runs.push(params); return {status:'completed',message:'selected',selectionOnly:true,rows:[],remaining:[]};},
  };
  const code = `class Host { ${save.getText(tree)} methods(){ return {${properties.join(',')}}; } }; Host`;
  const Host = vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
  const host = new Host();
  Object.assign(host,{projectContextGeneration:1,captureProjectContext:()=>({root:activeRoot}),projectContextIsCurrent:owner=>owner.root===activeRoot,
    refreshLocalPlanMetadata:async()=>{},refreshExperimentTracesProjectionForCurrentInterest(){},persistProjectPlanSelectionState:async()=>{},postState(){},
    runAllPlansFromUi:async params=>{runs.push(params);return {status:'completed',message:'all',selectionOnly:false,rows:[],remaining:[]}},
    branchPlanLocalPreview:async(branchRoot,planFile)=>({root:branchRoot,planDir:'plans',plan:{planFile,command:'echo branch',workingDirectory:'scripts',outputDir:'work/b',declaredOutputs:['report.txt']},
      entrypoint:{ok:true,checked:true},workers:[],sshBindings:{},topology:{},queueState:'current',matchingRuns:0}),apiPublicTopology: value=>value});
  const grant = createProjectAuthorization(root);
  const gateway = new ProjectGateway({root:()=>root,workers:()=>[],store:{get:()=>grant},methods:()=>host.methods(),approve:async()=>true});
  return { gateway, host, contents, choices, runs, root, grant, setAnswer:value=>{answer=value;}, setPrompt:value=>{onPrompt=value;},
    setMkdir:value=>{onMkdir=value;}, setPublish:value=>{onPublish=value;}, switchProject:()=>{activeRoot=path.resolve('other-project');host.projectContextGeneration++;} };
}

test('MCP PLAN save uses the real host, exact text and native confirmation', async()=>{
  const f=hostMethods(), file='plans/a.yaml', text='name: example\ncommand: |\n  echo ok\n';
  f.setAnswer(undefined);
  await assert.rejects(f.gateway.call('plan_save',{planFile:file,text}),/取消/);
  assert.equal(f.contents.size,0);
  f.setAnswer('保存');
  const result=await f.gateway.call('plan_save',{planFile:file,text});
  assert.equal(result.ok,true); assert.equal(f.contents.get(path.join(f.root,file)),text);
  assert.match(f.choices.at(-1)[1].detail,/command: \|/);
  await assert.rejects(f.gateway.call('plan_save',{planFile:'../escape.yaml',text}),/outside PLAN/);
  f.setPrompt(()=>f.contents.set(path.join(f.root,file),'other edit'));
  await assert.rejects(f.gateway.call('plan_save',{planFile:file,text}),/已变化/);
  assert.equal(f.contents.get(path.join(f.root,file)),'other edit');
  f.setPrompt(()=>{f.grant.permissions=[]});
  await assert.rejects(f.gateway.call('plan_save',{planFile:file,text}),/AUTHORIZATION_REQUIRED/);
  assert.equal(f.contents.get(path.join(f.root,file)),'other edit');
});

test('MCP branch preview returns that branch declaration and does not claim remote validation', async()=>{
  const f=hostMethods(), result=await f.gateway.call('branch_plan_preview',{branchRoot:'branch',planFile:'plans/b.yaml'});
  assert.equal(result.root,'branch');assert.equal(result.command,'echo branch');assert.equal(result.workingDirectory,'scripts');
  assert.deepEqual(Array.from(result.outputs),['report.txt']);assert.equal(result.remoteValidated,false);
});

test('MCP batch selection reaches the actual host route without widening inputs', async()=>{
  const f=hostMethods();
  for(const args of [{},{all:true,planFiles:['plans/a.yaml']},{planFiles:[]},{all:false}])
    await assert.rejects(f.gateway.call('plan_run_batch',args),/MCP_PLAN_BATCH_SELECTION_INVALID/);
  assert.equal(f.runs.length,0);
  const selected=await f.gateway.call('plan_run_batch',{planFiles:['plans/a.yaml']});
  assert.equal(selected.selectionOnly,true); assert.deepEqual(f.runs[0].planFiles,['plans/a.yaml']);
  const all=await f.gateway.call('plan_run_batch',{all:true});
  assert.equal(all.selectionOnly,false); assert.equal(f.runs.length,2);
  const direct=f.host.methods()['plans.runBatch'];
  for(const args of [{},{all:true,planFiles:['plans/a.yaml']},{planFiles:[]},{all:'true',planFiles:['plans/a.yaml']},{planFiles:['']}])
    await assert.rejects(direct(args),/MCP_PLAN_BATCH_SELECTION_INVALID/);
  assert.equal(f.runs.length,2);
  await direct({all:true}); await direct({planFiles:['plans/a.yaml']});
  assert.equal(f.runs.length,4);assert.deepEqual(f.runs[3].planFiles,['plans/a.yaml']);
});

test('MCP PLAN save cancels before publication when project changes during mkdir',async()=>{
  const f=hostMethods();f.setMkdir(async()=>f.switchProject());
  await assert.rejects(f.gateway.call('plan_save',{planFile:'plans/a.yaml',text:'command: echo ok\n'}),/切换/);
  assert.equal(f.contents.size,0);
});

test('MCP PLAN save reports publication without refreshing a switched project',async()=>{
  const f=hostMethods(),text='command: echo ok\n';f.setPublish(()=>f.switchProject());
  const result=await f.gateway.call('plan_save',{planFile:'plans/a.yaml',text});
  assert.equal(result.ok,true);assert.equal(result.refreshCompleted,false);assert.match(result.message,/已保存/);
  assert.equal(f.contents.get(path.join(f.root,'plans/a.yaml')),text);assert.equal(f.host.planFileInput,undefined);
});

test('batch confirmation freezes declared revision before any intent or preparation',async()=>{
  const {runSelectedPlans}=require('../../src/extension/SelectedPlanBatchHost.ts');
  for(const refresh of [false,true]){
    const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'batch-confirm-')),file='plans/a.yaml',full=path.join(root,file);
    fs.mkdirSync(path.dirname(full),{recursive:true});const original='command: echo old\n',changed='command: echo new\n';fs.writeFileSync(full,original);
    const digest=text=>require('node:crypto').createHash('sha256').update(text).digest('hex'),calls=[];
    const host={localPlanMetadata:{plans:[{planFile:file,command:'echo old',revision:digest(original)}]},localOperations:{},
      captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,refreshLocalPlanMetadataForAction:async()=>{},
      distributedPlanEligible:()=>true,workerActionTargets:()=>[],localDistributedCodeFingerprint:async()=>{calls.push('prepare');return 'code'},
      isolatedReplacementLedgerFileLocal:()=>{calls.push('ledger');return path.join(root,'ledger.json')},
      beginPlanSubmissionProgress:()=>calls.push('intent'),runActionCommand:async()=>calls.push('submit'),
      confirmPlanBatchRunSubmission:async candidates=>{assert.equal(candidates[0].plan.command,'echo old');fs.writeFileSync(full,changed);
        if(refresh){host.localPlanMetadata.plans[0].command='echo new';host.localPlanMetadata.plans[0].revision=digest(changed);
          host.localPlanMetadata.plans.push({planFile:'plans/extra.yaml',revision:digest(changed)});}}};
    await assert.rejects(runSelectedPlans(host,{planFiles:[file]}),/已变化/);
    assert.deepEqual(calls,[]);assert.deepEqual(host.localOperations,{});
  }
});

test('batch review cancellation and project change stop before any submission', async()=>{
  const {runSelectedPlans}=require('../../src/extension/SelectedPlanBatchHost.ts');
  for (const scenario of ['cancel','change']) {
    const context={root:path.resolve('batch-fixture')}, calls=[];
    const host={localPlanMetadata:{plans:[{planFile:'plans/a.yaml'}]},localOperations:{},
      captureProjectContext:()=>context, projectContextIsCurrent:()=>!host.changed,
      refreshLocalPlanMetadataForAction:async()=>{}, distributedPlanEligible:()=>true,
      workerActionTargets:()=>[], confirmPlanBatchRunSubmission:async candidates=>{
        assert.equal(candidates[0].plan.planFile,'plans/a.yaml');
        if(scenario==='cancel')throw Error('user cancelled'); host.changed=true;
      },runActionCommand:async()=>calls.push('submitted')};
    await assert.rejects(runSelectedPlans(host,{planFiles:['plans/a.yaml']}),/cancelled|变化/);
    assert.deepEqual(calls,[]); assert.deepEqual(host.localOperations,{});
  }
});

test('local entry probe uses the selected branch root and parsed YAML command', async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
  const method=cls.members.find(n=>n.name?.getText(tree)==='assertPlanLocalConfigFiles');
  let yaml='', call;
  const context={require:hostRequire,fs:{readFile:async()=>yaml},workspaceRoot:()=>'/main',planDirSafe:()=> 'plans',
    safeWorkspacePlanPath:(root,file)=>path.join(root,file),safeWorkspaceChildPath:(root,file)=>path.join(root,file),
    staticEntrypointProbe:async(root,command)=>{call={root,command};return {ok:true,checked:true}}};
  const Host=vm.runInNewContext(ts.transpileModule(`class Host{${method.getText(tree)}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
  const host=new Host();
  yaml='command: >-\n  python analyze.py\n  --config x.yaml\nworking_dir: scripts\n';
  const report=await host.assertPlanLocalConfigFiles({planFile:'plans/a.yaml'},{root:'/branch',planDir:'plans',plan:{planFile:'plans/a.yaml'}});
  assert.equal(report.checked,true);assert.equal(call.root,path.join('/branch','scripts'));assert.equal(call.command,'python analyze.py --config x.yaml');
  yaml='command: echo ok\nworking_dir: ${matrix.dir}\n'; call=undefined;
  assert.equal((await host.assertPlanLocalConfigFiles({planFile:'plans/a.yaml'},{root:'/branch',planDir:'plans',plan:{planFile:'plans/a.yaml'}})).checked,false);
  assert.equal(call,undefined);
});

test('local PLAN projection retains independent declared outputs and working directory',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const fn=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='parseLocalPlanText');
  const parse=vm.runInNewContext(ts.transpileModule(fn.getText(tree)+';parseLocalPlanText',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
    {require:hostRequire,path,PlanBuilder_1:require('../../src/features/PlanBuilder.ts'),sha256Text:require('../../src/runtime/RuntimeManifest.ts').sha256Text,errorMessage:e=>e.message});
  const result=parse('plans/a.yaml','plan_id: a\nname: a\ncommand: python run.py\nworking_dir: scripts\noutput_dir: work/a\noutputs:\n  - reports/result.txt\n');
  assert.equal(result.outputDir,'work/a');assert.deepEqual(Array.from(result.declaredOutputs),['reports/result.txt']);assert.equal(result.workingDirectory,'scripts');
  assert.equal(parse('plans/a.yaml','command: echo ok\nworking_dir: .\noutput_dir: out\n').workingDirectory,'.');
});

test('ordinary PLAN establishes local project recognition without an adapter',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
  const method=cls.members.find(n=>n.name?.getText(tree)==='projectLocallyRecognized');
  const Host=vm.runInNewContext(ts.transpileModule(`class Host{${method.getText(tree)}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
  const host=new Host(); host.localPlanMetadata={detectedProject:{},plans:[{planFile:'plans/a.yaml'}]};
  assert.equal(host.projectLocallyRecognized(),true);
  host.localPlanMetadata.error='unreadable';assert.equal(host.projectLocallyRecognized(),false);
  host.localPlanMetadata={plans:[]};assert.equal(host.projectLocallyRecognized(),false);
});

test('batch confirmation presents declared PLANs and cancellation is not approval',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
  const method=cls.members.find(n=>n.name?.getText(tree)==='confirmPlanBatchRunSubmission');
  let received,answer;
  const Host=vm.runInNewContext(ts.transpileModule(`class Host{${method.getText(tree)}};Host`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
    {vscode:{window:{showWarningMessage:async detail=>{received=detail;return answer;}}},
      planBatchRunConfirmationDetail:(plans,targets)=>JSON.stringify({plans,targets}),UiCommandCancelled:Error});
  const host=new Host();host.planRunRemoteTargets=()=>[{role:'worker',label:'worker',remotePath:'/project'}];host.planSchedulerWorkerId=()=>'';
  const candidates=[{plan:{planFile:'plans/a.yaml',command:'echo exact',declaredOutputs:['report.txt']},body:{planFile:'plans/a.yaml'}}];
  await assert.rejects(host.confirmPlanBatchRunSubmission(candidates),/取消/);
  assert.match(received,/echo exact/);assert.match(received,/report.txt/);assert.match(received,/\/project/);
  answer='确认批量运行';await host.confirmPlanBatchRunSubmission(candidates);
});
