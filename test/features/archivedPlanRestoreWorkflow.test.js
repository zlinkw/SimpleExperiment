const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { readSource } = require("../_helpers/sourceReader");

const extension = readSource("src/extension.ts");
const panel = readSource("src/ui/PanelHtml.ts");

function restoreWorld(stem='demo') {
  const ts=require('typescript'),vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=ast.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='RealtimeTunnelPanelProvider');
  const method=cls.members.find(node=>node.name?.getText(ast)==='restoreArchivedPlanFromUi').getText(ast);
  const names=['stringField','planDirSafe','safeWorkspacePlanPath','safeWorkspaceChildPath','safeResultOutputPath','existsAt',
    'nextAvailableVersionedPlanFile','safeArchiveBundleChildPath','archiveManifestFileList','safePlanToken','readPlanArchiveBundle','uniqueStrings'];
  const funcs=ast.statements.filter(node=>ts.isFunctionDeclaration(node)&&names.includes(node.name?.text));
  assert.equal(funcs.length,names.length);
  const root=path.resolve('C:/fixture/project'), archive='experiments/plans/_archived/old/plan.yaml';
  const sourceFile=path.join(root,archive), bundleDir=path.dirname(sourceFile), events=[], files=new Map();
  const oldPlan='output_dir: work_dirs/original\nresult_csv: tmp/result/original.csv\nconfig: model.yaml\n';
  files.set(sourceFile,oldPlan);
  files.set(path.join(bundleDir,'archive_manifest.json'),JSON.stringify({schemaVersion:6,originalPlanFile:`experiments/plans/${stem}.yaml`,runs:[]}));
  files.set(path.join(bundleDir,'configs/model.yaml'),'model: original\n');
  const v1=path.join(root,`experiments/plans/_restored/${stem}__v1.yaml`); files.set(v1,'existing version');
  let current=true,answer='确认恢复', switchAt='', statFailure='';
  const memoryFs={constants:fs.constants,
    readFile:async file=>{if(!files.has(file))throw Object.assign(Error('missing'),{code:'ENOENT'});return files.get(file);},
    access:async file=>{if(!files.has(file))throw Object.assign(Error('missing'),{code:'ENOENT'});},
    stat:async file=>{if(file===statFailure)throw Object.assign(Error('access denied'),{code:'EACCES'});if(!files.has(file))throw Object.assign(Error('missing'),{code:'ENOENT'});return {isFile:()=>true};},
    lstat:async file=>{const isFile=files.has(file),isDirectory=[...files.keys()].some(name=>name.startsWith(file+path.sep));if(!isFile&&!isDirectory)throw Object.assign(Error('missing'),{code:'ENOENT'});return {isFile:()=>isFile,isDirectory:()=>isDirectory,isSymbolicLink:()=>false};},
    mkdir:async file=>{events.push(['mkdir',file]);},
    copyFile:async (from,to,flags=0)=>{events.push(['copy',from,to]);if((flags&fs.constants.COPYFILE_EXCL)&&files.has(to))throw Object.assign(Error('already exists'),{code:'EEXIST'});files.set(to,files.get(from));if(switchAt==='copy')current=false;},
  };
  const vscode={workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})},window:{
    showWarningMessage:async text=>{events.push(['confirm',text]);if(switchAt==='confirm')current=false;
      if(switchAt==='manifest')files.set(path.join(bundleDir,'archive_manifest.json'),'changed');return answer;},
    showInformationMessage:async text=>events.push(['info',text]),
  }};
  const code=funcs.map(node=>node.getText(ast)).join('\n')+'\nclass Host {'+method+'}; Host';
  const Host=vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
    path,fs:memoryFs,vscode,PlanBuilder_1:require('../../dist/features/PlanBuilder'),
    restorePlanText:require('../../dist/features/PlanArchive').restorePlanText,
    atomicWriteText:async (file,text,options)=>{assert.equal(options?.noReplace,true);await options.beforeRename();if(files.has(file))throw Object.assign(Error('already exists'),{code:'EEXIST'});events.push(['write',file]);files.set(file,text);if(switchAt==='planWrite')current=false;},
    UiCommandCancelled:class UiCommandCancelled extends Error {},errorMessage:error=>error.message,
  });
  const h=new Host(); Object.assign(h,{captureProjectContext:()=>({root}),projectContextIsCurrent:()=>current,
    refreshExperimentTracesProjectionForCurrentInterest(){},refreshLocalPlanMetadata:async()=>{events.push(['metadata']);if(switchAt==='metadata')current=false;},
    persistProjectPlanSelectionState:async()=>events.push(['persist',h.selectedPlanId]),postState:()=>events.push(['state'])});
  return {h,root,archive,sourceFile,bundleDir,v1,files,events,setAnswer:value=>answer=value,switchAt:value=>switchAt=value,failStat:value=>statFailure=value};
}

test('old archive restores only the original PLAN while preserving the archive and assets',async()=>{
  const f=restoreWorld(); f.files.set(path.join(f.bundleDir,'archive_manifest.json'),JSON.stringify({schemaVersion:5,originalPlanFile:'experiments/plans/demo.yaml'}));
  const original=f.files.get(f.sourceFile),asset=f.files.get(path.join(f.bundleDir,'configs/model.yaml'));
  const result=await f.h.restoreArchivedPlanFromUi({file:f.archive});
  assert.equal(f.files.get(path.join(f.root,result.destination)),original);
  assert.equal(f.files.get(f.sourceFile),original);assert.equal(f.files.get(path.join(f.bundleDir,'configs/model.yaml')),asset);
  assert.equal(f.events.some(row=>row[0]==='copy'),false);assert.match(result.message,/关联资产未复制/);
  assert.equal(f.files.get(f.v1),'existing version');
});

test('changed archive manifest is rejected before restoring',async()=>{
  const f=restoreWorld();f.switchAt('manifest');
  await assert.rejects(f.h.restoreArchivedPlanFromUi({file:f.archive}),/归档清单已变化/);
  assert.equal(f.events.some(row=>row[0]==='write'),false);assert.equal(f.files.get(f.v1),'existing version');
});

test('unsupported archive version and escaping original paths do not write',async()=>{
  for(const manifest of [{schemaVersion:99,originalPlanFile:'experiments/plans/demo.yaml'},
    {schemaVersion:5,originalPlanFile:'../../outside.yaml'}]){
    const f=restoreWorld();f.files.set(path.join(f.bundleDir,'archive_manifest.json'),JSON.stringify(manifest));
    await assert.rejects(f.h.restoreArchivedPlanFromUi({file:f.archive}),/不支持|路径|超出|工作区内文件/);
    assert.equal(f.events.some(row=>row[0]==='write'),false);
  }
});

test('restore uses a new version and actual restoration functions without changing the archive',async()=>{
  const f=restoreWorld(), archiveBefore=f.files.get(f.sourceFile);
  await f.h.restoreArchivedPlanFromUi({file:f.archive});
  const restored='experiments/plans/_restored/demo__v2.yaml', target=path.join(f.root,restored);
  assert.equal(f.files.get(f.v1),'existing version'); assert.equal(f.files.get(f.sourceFile),archiveBefore);
  assert.equal(f.h.selectedPlanId,restored); assert.equal(f.h.planFileInput,restored);
  const output=f.files.get(target); assert.equal(output,archiveBefore);
  assert.match(f.events.find(row=>row[0]==='confirm')[1],/输出路径/);
  assert.ok(f.events.some(row=>row[0]==='persist'&&row[1]===restored));
});

test('restore never overwrites an existing restored PLAN',async()=>{
  const f=restoreWorld(), prior=path.join(f.root,'experiments/plans/_restored/demo__v2.yaml');
  f.files.set(prior,'other Plan data'); await f.h.restoreArchivedPlanFromUi({file:f.archive});
  assert.equal(f.files.get(prior),'other Plan data');
  assert.equal(f.h.selectedPlanId,'experiments/plans/_restored/demo__v3.yaml');
});

test('restore does not touch existing assets or previous restore records',async()=>{
  const f=restoreWorld(), asset=path.join(f.root,'experiments/restored_assets/existing/configs/model.yaml'),
    record=path.join(f.root,'simple_cluster/plan_restores/existing.json');
  f.files.set(asset,'other asset');f.files.set(record,'other record');
  await f.h.restoreArchivedPlanFromUi({file:f.archive});
  assert.equal(f.files.get(asset),'other asset');assert.equal(f.files.get(record),'other record');
  assert.equal(f.events.some(row=>row[0]==='copy'),false);
});

test('two long Plan names keep independent restored files',async()=>{
  const first='shared_very_long_plan_name_with_the_same_prefix_alpha', second='shared_very_long_plan_name_with_the_same_prefix_beta';
  const f=restoreWorld(first);
  await f.h.restoreArchivedPlanFromUi({file:f.archive});
  const firstSelected=f.h.selectedPlanId;
  const firstText=f.files.get(path.join(f.root,firstSelected));
  f.files.set(path.join(f.bundleDir,'archive_manifest.json'),JSON.stringify({schemaVersion:6,originalPlanFile:`experiments/plans/${second}.yaml`,runs:[]}));
  f.events.length=0;await f.h.restoreArchivedPlanFromUi({file:f.archive});
  assert.notEqual(firstSelected,f.h.selectedPlanId);
  assert.equal(f.files.get(path.join(f.root,firstSelected)),firstText);
  assert.equal(f.files.get(path.join(f.root,f.h.selectedPlanId)),firstText);
});

test('restore cancellation and workspace changes stop subsequent writes and selection persistence',async()=>{
  for(const stage of ['cancel','confirm','planWrite','metadata']) {
    const f=restoreWorld(); if(stage==='cancel')f.setAnswer(undefined);else f.switchAt(stage);
    const result=f.h.restoreArchivedPlanFromUi({file:f.archive});
    if(stage==='planWrite') {
      const receipt=await result;
      assert.equal(receipt.ok,true);
      assert.equal(receipt.refreshCompleted,false);
      assert.match(receipt.message,/工作区已切换/);
      assert.equal(f.files.get(path.join(f.root,receipt.destination)),f.files.get(f.sourceFile));
      assert.equal(f.h.selectedPlanId,undefined);
      assert.equal(f.h.planFileInput,undefined);
      assert.equal(f.events.some(row=>row[0]==='metadata'||row[0]==='state'),false);
    } else await assert.rejects(result,/已取消|工作区已切换/);
    const effects=f.events.filter(row=>['mkdir','copy','write','persist'].includes(row[0]));
    if(stage==='cancel'||stage==='confirm')assert.equal(effects.length,0,stage);
    if(stage==='planWrite')assert.equal(effects.filter(row=>row[0]==='write').length,1);
    assert.equal(effects.some(row=>row[0]==='persist'),false,stage);
    assert.equal(f.files.get(f.v1),'existing version');
  }
});

test("archived PLAN restore preserves its original command and requires output conflict checks", () => {
  assert.match(extension, /case "restoreArchivedPlan":/);
  assert.match(extension, /async restoreArchivedPlanFromUi\(message\)/);
  assert.match(extension, /path\.basename\(source\)\.toLowerCase\(\) !== "plan\.yaml"/);
  assert.match(extension, /readPlanArchiveBundle\(source\)/);
  assert.match(extension, /nextAvailableVersionedPlanFile\(path\.join\(planRoot, "_restored", path\.dirname\(originalRelative\)\), parsed\.name, parsed\.ext\)/);
  assert.match(extension, /仅恢复 PLAN 原文/);
  assert.match(extension, /atomicWriteText\(target, planText/);
  assert.match(extension, /const projectContext = this\.captureProjectContext\(\)/);
  assert.match(extension, /工作区已切换，归档 Plan 恢复已取消/);
  assert.match(extension, /await this\.persistProjectPlanSelectionState\(\)/);
});
