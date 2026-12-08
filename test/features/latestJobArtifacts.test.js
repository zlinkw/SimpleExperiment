const test=require('node:test'),assert=require('node:assert/strict');require('../_helpers/registerTsRequire');
const {newestJobOutputs,jobArtifactScopes,latestJobSyncKey}=require('../../src/features/LatestJobArtifacts.ts');
const {normalizeMirrorScope,mirrorScopeIncludes,configuredMirrorScope,filterInventoryByScope}=require('../../src/features/ProjectMirror.ts');
const job=(index,status='completed')=>({index,case:'case'+index,seed:42,status,lifecycleProtocol:2,workerId:'a',commandId:'c'+index,outputDir:'work_dirs/p/job'+index,collectionResultCsv:'tmp/result/p/job'+index+'.csv'});
test('each newest job is available immediately; a partial rerun never restores its previous results',()=>{
 const old={id:'old',projectId:'project',planFile:'p.yaml',enqueuedAt:'2026-10-14T01:00:00Z',jobs:[job(0),job(1)]};
 const next={...old,id:'new',enqueuedAt:'2026-10-14T02:00:00Z',jobs:[{...job(0,'running'),commandId:'new'}]};
 const rows=newestJobOutputs({plans:[old,next]});assert.deepEqual(rows.map(r=>[r.plan.id,r.job.index]),[['new',0],['old',1]]);
 next.cleanup={};assert.deepEqual(newestJobOutputs({plans:[old,next]}).map(r=>r.job.index),[1]);
});
test('job scope honors exact checkbox intersection, excludes other jobs and train-only CSV',()=>{
 const j=job(0);assert.deepEqual(jobArtifactScopes(j,['.']),['tmp/result/p/job0.csv','work_dirs/p/job0']);
 assert.deepEqual(jobArtifactScopes(j,['work_dirs/p/job0/weights','work_dirs/p/job1','tmp/result']),['tmp/result/p/job0.csv','work_dirs/p/job0/weights']);
 assert.deepEqual(jobArtifactScopes({...j,actualExecutionMode:'train'},['.']),['work_dirs/p/job0']);
 assert.deepEqual(jobArtifactScopes(j,['models']),[]);assert.throws(()=>jobArtifactScopes(j,['../wrong']),/不安全/);
 const p={id:'p',projectId:'project'},t=[{id:'a',host:'h',remotePath:'/safe'}];
 assert.notEqual(latestJobSyncKey(p,j,['.'],t),latestJobSyncKey(p,{...j,commandId:'next'},['.'],t));
 assert.notEqual(latestJobSyncKey(p,j,['.'],t),latestJobSyncKey(p,j,['.'],[{...t[0],remotePath:'/new'}]));
 const bound=[{...t[0],sshBinding:{alias:'worker',hostname:'host-a',user:'user',port:2222,authentication:[['identityfile','a']]}}];
 assert.notEqual(latestJobSyncKey(p,j,['.'],bound),latestJobSyncKey(p,j,['.'],[{...bound[0],sshBinding:{...bound[0].sshBinding,hostname:'host-b'}}]));
 assert.notEqual(latestJobSyncKey(p,j,['.'],bound),latestJobSyncKey(p,j,['.'],[{...bound[0],sshBinding:{...bound[0].sshBinding,authentication:[['identityfile','b']]}}]));
});
test('declared command matrix outputs stay distinct and respect selected paths',()=>{
 const first={...job(0),case:'analysis',seed:undefined,command:'run 1',outputs:['reports/one']};
 const second={...job(1),case:'analysis',seed:undefined,command:'run 2',outputs:['reports/two']};
 const old={id:'old',projectId:'project',planFile:'p.yaml',enqueuedAt:'2026-10-14T01:00:00Z',jobs:[first,second]};
 const next={...old,id:'new',enqueuedAt:'2026-10-14T02:00:00Z',jobs:[{...first,status:'running',commandId:'new'}]};
 assert.deepEqual(newestJobOutputs({plans:[old,next]}).map(row=>[row.plan.id,row.job.index]),[['new',0],['old',1]]);
 assert.deepEqual(jobArtifactScopes(first,['work_dirs/p/job0/logs','reports/one/figures','reports/two']),['reports/one/figures','work_dirs/p/job0/logs']);
 assert.deepEqual(jobArtifactScopes(first,['.']),['reports/one','tmp/result/p/job0.csv','work_dirs/p/job0']);
 assert.deepEqual(jobArtifactScopes({...first,actualExecutionMode:'train'},['tmp/result']),['tmp/result/p/job0.csv']);
 const p={id:'p',projectId:'project'},targets=[{id:'a'}],scopes=jobArtifactScopes(first,['.']);
 assert.notEqual(latestJobSyncKey(p,first,scopes,targets),latestJobSyncKey(p,{...first,outputs:['reports/one','work_dirs/p/job0/new']},scopes,targets));
 assert.notEqual(latestJobSyncKey(p,first,scopes,targets),latestJobSyncKey(p,{...first,command:'different'},scopes,targets));
});
test('artifact metadata cannot erase a current completion or revive a stale observation',()=>{
 const {keepCurrentObservations}=require('../../src/features/DistributedPlanQueue.ts'),now=Date.now();
 const live={schemaVersion:1,plans:[{id:'p',projectId:'project',jobs:[{...job(0),command:'run',lastObservedAt:new Date(now).toISOString()}]}]},disk=structuredClone(live);disk.plans[0].jobs[0].status='unknown';
 assert.equal(keepCurrentObservations(structuredClone(disk),live,now).plans[0].jobs[0].status,'completed');
 assert.equal(keepCurrentObservations(structuredClone(disk),live,now+31000).plans[0].jobs[0].status,'unknown');
 disk.plans[0].jobs[0].commandId='different';assert.equal(keepCurrentObservations(disk,live,now).plans[0].jobs[0].status,'unknown');
});
test('worker scope preserves excluded descendants without excluding sibling or future files',()=>{
 const scope=normalizeMirrorScope(['.'],['work_dirs/job/private']);
 assert.equal(mirrorScopeIncludes('work_dirs/job/private/new.bin',scope),false);
 assert.equal(mirrorScopeIncludes('work_dirs/job/private-other/new.bin',scope),true);
 assert.equal(mirrorScopeIncludes('work_dirs/job/new.bin',scope),true);
 assert.throws(()=>normalizeMirrorScope(['.'],['../outside']),/不安全/);
 assert.deepEqual(normalizeMirrorScope(['work_dir/job/.tb_mean.lock']).paths,['work_dir/job/.tb_mean.lock']);
 assert.throws(()=>normalizeMirrorScope(['work_dirs/job/.simple-sftp-staging']),/机器状态/);
});

test('saved worker exclusions constrain inventories, job scopes and completion receipts',()=>{
 const legacy={get:(key)=>key==='serverSync.scope'?null:['work_dirs']};
 assert.deepEqual(configuredMirrorScope(legacy),{paths:['work_dirs'],excluded:[]});
 const chosen={paths:['.'],excluded:['work_dirs/p/job0/private']};
 const restored=configuredMirrorScope({get:(key)=>key==='serverSync.scope'?chosen:undefined});
 const inventory={'work_dirs/p/job0/private/secret':1,'work_dirs/p/job0/other':2};
 assert.deepEqual(filterInventoryByScope(inventory,restored.paths,restored.excluded),{'work_dirs/p/job0/other':2});
 const j=job(0),p={id:'p',projectId:'project'},targets=[{id:'a'}];
 const scopes=jobArtifactScopes(j,restored.paths,restored.excluded);
 assert.ok(scopes.includes(j.outputDir));
 assert.deepEqual(jobArtifactScopes(j,restored.paths,[j.outputDir]),['tmp/result/p/job0.csv']);
 assert.notEqual(latestJobSyncKey(p,j,scopes,targets),latestJobSyncKey(p,j,scopes,targets,restored.excluded));
});

test('worker scope view reloads saved exclusions and saves include/exclude together',async()=>{
 const Module=require('node:module'),original=Module._load,messages=[];let handler;
 const panel={webview:{html:'',postMessage:async value=>messages.push(value),onDidReceiveMessage:fn=>handler=fn}};
 Module._load=function(name,...args){return name==='vscode'?{ViewColumn:{Active:1},window:{createWebviewPanel:()=>panel}}:original.call(this,name,...args)};
 let open;try{({openSyncScopeTree:open}=require('../../src/features/SyncScopeTree.ts'));}finally{Module._load=original;}
 let saved;open('scope',[{id:'workers',label:'Workers',selected:['.'],excluded:['work_dirs/private'],list:async()=>[],refresh:async()=>({}),save:async(paths,excluded)=>{saved={paths,excluded};}}]);
 await handler({type:'ready'});assert.deepEqual(messages.at(-1).roots[0].excluded,['work_dirs/private']);
 await handler({type:'save',id:'1',rootId:'workers',paths:['.'],excluded:['work_dirs/private']});
 assert.deepEqual(saved,{paths:['.'],excluded:['work_dirs/private']});
 await handler({type:'ready'});assert.deepEqual(messages.at(-1).roots[0].excluded,['work_dirs/private']);
});

test('partial worker exclusion cannot reuse a full artifact completion receipt',()=>{
 const {reusableJobArtifactSync}=require('../../src/features/PlanArtifactSyncStatus.ts');
 const p={id:'p',projectId:'project'},j={...job(0),lifecycleProtocol:1},targets=[{id:'a'},{id:'b'}],selected=['.'];
 const excluded=['work_dirs/p/job0/private'],scopes=jobArtifactScopes(j,selected,excluded);
 j.latestArtifactSync={state:'synced',checkedAt:new Date().toISOString(),scopes,workerIds:['a','b'],key:latestJobSyncKey(p,j,scopes,targets,excluded)};
 assert.equal(reusableJobArtifactSync(p,j,targets,selected,{},excluded),false);
});
