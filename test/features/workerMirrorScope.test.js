const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { configuredMirrorScope, filterInventoryByScope, mirrorScopeIncludes, normalizeMirrorScope } = require('../../src/features/ProjectMirror.ts');

test('saved worker selection keeps excluded descendants and selected siblings', () => {
 const selected=normalizeMirrorScope(['.'],['work_dirs/run/private']);
 assert.equal(mirrorScopeIncludes('work_dirs/run/private/new',selected),false);
 assert.equal(mirrorScopeIncludes('work_dirs/run/private-other/new',selected),true);
 assert.deepEqual(filterInventoryByScope({'work_dirs/run/private/a':1,'work_dirs/run/public':2},selected.paths,selected.excluded),{'work_dirs/run/public':2});
 assert.deepEqual(configuredMirrorScope({get:key=>key==='serverSync.scope'?selected:undefined}),selected);
 assert.deepEqual(configuredMirrorScope({get:(key,fallback)=>key==='serverSync.paths'?['work_dirs']:fallback}),{paths:['work_dirs'],excluded:[]});
 assert.throws(()=>normalizeMirrorScope(['.'],['../outside']),/不安全/);
});

test('worker output selection accepts names excluded from ordinary code scopes', () => {
 const scope=normalizeMirrorScope(['work_dirs/job/env','work_dir/job/node_modules','tmp/result']);
 assert.deepEqual(scope.paths,['tmp/result','work_dir/job/node_modules','work_dirs/job/env']);
 assert.throws(()=>normalizeMirrorScope(['env/python']),/机器状态/);
});

test('scope editor explains why a child of an excluded directory cannot be selected alone', () => {
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../../src/features/SyncScopeTree.ts'),'utf8');
 const start=source.indexOf('function setSelection('),end=source.indexOf('function versionTime(',start);
 const view={selected:new Set(['.']),excluded:new Set(['work/private'])},status={textContent:''};
 const select=vm.runInNewContext(source.slice(start,end)+';setSelection',{
  state:()=>view,status,active:{excludable:false},renderTree:()=>{},selected:path=>!Array.from(view.excluded).some(item=>path===item||path.startsWith(item+'/'))
 });
 select('work/private/file',true);
 assert.deepEqual([...view.selected],['.']);assert.deepEqual([...view.excluded],['work/private']);assert.match(status.textContent,/上级目录已排除/);
 select('work/private',true);assert.deepEqual([...view.excluded],[]);
});

test('late default discovery does not replace a user-edited selection', () => {
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../../src/features/SyncScopeTree.ts'),'utf8');
 const start=source.indexOf('function applyScopeSelected('),end=source.indexOf('\n',start);
 const view={selected:new Set(['chosen.py']),scopeTouched:true,defaultsPending:true};
 const apply=vm.runInNewContext(source.slice(start,end)+';applyScopeSelected',{
  views:new Map([['local',view]]),active:{id:'local'},status:{},renderTree:()=>{}
 });
 apply({rootId:'local',paths:['late.py']});
 assert.deepEqual([...view.selected],['chosen.py']);assert.equal(view.defaultsPending,false);
});
