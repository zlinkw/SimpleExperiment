const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {sftpFileIndexQuery,fileOperationIndexPaths}=require('../../src/features/ProjectFileIndex.ts');

test('SFTP writes refresh and invalidate the actual operation scope on success and failure',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const ast=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);let found;
 function visit(n){if(ts.isMethodDeclaration(n)&&n.name.getText(ast)==='simpleSftpApiCall')found=n;ts.forEachChild(n,visit)}visit(ast);assert.ok(found);
 let fail=false;const events=[];
 const globals={assertRetryRequestCurrent(){},workspaceRoot:()=>'/project',sftpFileIndexQuery,fileOperationIndexPaths,
  callSftpWithProgress:async(name,request)=>{events.push(['send',name,request]);if(fail)throw Error('transport failure');return {ok:true}}};
 const compiled=ts.transpileModule('class Host{'+found.getText(ast)+'};Host.prototype.simpleSftpApiCall',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const call=vm.runInNewContext(compiled,globals);
 const host={assertTransferRootSafety:(...args)=>events.push(['safety',...args]),
  refreshProjectFileIndexesBeforeOperation:async(method,request,phase)=>events.push(['refresh',method,request,phase]),
  invalidateProjectFileIndexes:async(reason,paths)=>events.push(['invalidate',reason,Array.from(paths)]),
  invalidateSimpleSftpCapabilityAfterFailure:()=>events.push(['failure'])};
 for(const [method,scope] of [['sync.fromRemote',{}],['sync.fromRemote',{expectedDownloadScope:{paths:['out/a']}}],['sync.serverToServer',{relativePath:'out/a'}],['sync.serverToServerBatch',{relativePaths:['out/a','out/b']}]]){
  for(const shouldFail of [false,true]){
   fail=shouldFail;events.length=0;
   const request={...scope,source:{id:'w1'},destination:{id:'w2'}};
   if(fail)await assert.rejects(call.call(host,method,request),/transport failure/);else assert.equal((await call.call(host,method,request)).ok,true);
   assert.deepEqual(events.filter(e=>e[0]==='refresh').map(e=>e[3]),['before-operation','after-operation']);
   const invalidations=events.filter(e=>e[0]==='invalidate');assert.equal(invalidations.length,2);
   const paths=scope.relativePaths|| (scope.relativePath?[scope.relativePath]:(scope.expectedDownloadScope?.paths||[]));
   assert.deepEqual(invalidations.map(e=>e[2]),[paths,paths]);assert.equal(events.filter(e=>e[0]==='send').length,1);
   assert.equal(events.find(e=>e[0]==='send')[2].source.id,'w1');assert.equal(events.find(e=>e[0]==='send')[2].destination.id,'w2');
  }
 }
 fail=false;events.length=0;
 await call.call(host,'sync.downloadMappedPaths',{memoryOnly:true,entries:[{remotePath:'out/a',localRelativePath:'out/a'}]});
 assert.equal(events.filter(e=>e[0]==='refresh'||e[0]==='invalidate').length,0);
});

test('direct long business calls wait for results while ordinary queries remain bounded',()=>{
 const {rpcTimeoutMs}=require('../../src/api/LocalApiClient.ts');
 for(const method of ['tasks.rerun','tasks.recall','tasks.transfer','tasks.stop','projects.registerAncestor','projects.registerBranch','projects.createBranch','projects.openBranch',
  'projects.branchRun','projects.branchManualDispatch','projects.branchArtifactSync','projects.branchRecall','projects.branchRetry','projects.branchTransfer','projects.branchStop',
  'projects.branchRemoval','projects.branchRemovalContinue','projects.branchPlanArchive','projects.branchPlanArchiveCopy','projects.branchPlanRestore',
  'projects.branchTensorboardStart','projects.branchTensorboardStop','tensorboard.start','tensorboard.stop','workflow.run','project.bootstrap'])
  assert.equal(rpcTimeoutMs('experiment',method),0,method);
 for(const method of ['state.get','tasks.list','tasks.preflight.status','projects.registry','projects.branchPlans','projects.branchRemovalStatus','config.get'])
  assert.equal(rpcTimeoutMs('experiment',method),15000,method);
 assert.equal(rpcTimeoutMs('experiment','mcp.call'),0);assert.equal(rpcTimeoutMs('sftp','transfers.list'),15000);
});

test('SFTP refresh observes local downloads and both Worker targets for exact scopes',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const ast=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);let found;
 function visit(n){if(ts.isMethodDeclaration(n)&&n.name.getText(ast)==='refreshProjectFileIndexesBeforeOperation')found=n;ts.forEachChild(n,visit)}visit(ast);assert.ok(found);
 const reads=[];
 const globals={workspaceRoot:()=>'/project',fileOperationIndexPaths,sftpFileIndexQuery,path,
  readLocalFileIndexPaths:async(_root,paths)=>{reads.push(['local',Array.from(paths)]);return {files:{}}},
  callSftpWithProgress:async(_method,params)=>{reads.push([params.source.id,Array.from(params.scopePaths||[])]);return {files:{}}}};
 const compiled=ts.transpileModule('class Host{'+found.getText(ast)+'};Host.prototype.refreshProjectFileIndexesBeforeOperation',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const refresh=vm.runInNewContext(compiled,globals);
 const host={projectFileObservationIndex:node=>({file:node?.id||'local',read:async(_query,load)=>load()}),
  simpleSftpCapability:async()=>({methodOptions:{'sync.projectInventory':{metadataOnly:1}}})};
 await refresh.call(host,'sync.fromRemote',{source:{id:'w1'},expectedDownloadScope:{paths:['out/a']}});
 assert.deepEqual(reads,[['local',['out/a']],['w1',['out/a']]]);
 reads.length=0;
 await refresh.call(host,'sync.serverToServerBatch',{source:{id:'w1'},destination:{id:'w2'},relativePaths:['out/b']});
 assert.deepEqual(reads,[['w1',['out/b']],['w2',['out/b']]]);
});
