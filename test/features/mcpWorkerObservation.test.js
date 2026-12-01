const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
require('../_helpers/registerTsRequire');
const {queryProject}=require('../../src/mcp/ProjectQueries.ts');
const {businessContext}=require('../../src/mcp/query/ExecutionContext.ts');
const {observeRunningExperiments}=require('../../src/mcp/query/Runtime.ts');

test('MCP observes only a running window and reads its configured progress from a synthetic endpoint',async(t)=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'g004-mcp-observation-')),requests=[];
 const server=http.createServer((req,res)=>{
  requests.push(req.url);res.writeHead(200,{'content-type':req.url.startsWith('/api/files/download')?'text/plain':'application/json'});
  if(req.url==='/api/tmux/list')res.end(JSON.stringify({sessions:[{name:'fixture-gpu-0',windows:[
   {name:'run-1790237001150',windowId:'@11',target:'fixture-gpu-0:1',task:{commandId:'run3-998997-687',status:'running',gpuId:'0',case:'sample',seed:0,planFile:'plans/p.yaml',configPath:'work_dirs/run/job_config.yaml'}},
   {name:'run-1790231236812',target:'fixture-gpu-0:2',task:{commandId:'run0-228782-829',status:'completed'}}
  ]}]}));
  else if(req.url.startsWith('/api/tmux/capture'))res.end(JSON.stringify({text:'Epoch 15: Val Loss = 1.3842'}));
  else if(req.url.startsWith('/api/files/download'))res.end('train:\n  epochs: 300\n');
  else {res.writeHead(404);res.end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve))});
 const rpc=async method=>{
  if(method==='tasks.list')return {lifecycleProtocol:2,stateSource:'active_query',projectId:'project-a',workerTasks:[],jobLifecycle:[{
   lifecycleProtocol:2,projectId:'project-a',workflowId:'workflow-a',index:3,workerId:'fixture-worker',commandId:'run3-998997-687',
   planFile:'plans/p.yaml',outputDir:'work_dirs/run',status:'running',executionState:'running',queryState:'observed'
  }]};if(method==='operations.list')return {records:[]};
  if(method==='state.get')return {value:{workerTunnels:[{id:'fixture-worker',localForwardHost:'127.0.0.1',localForwardPort:server.address().port}]}};
  throw Error('unexpected RPC '+method);
 };
 const observed=await businessContext.run({root,rpc,emit(){}},()=>observeRunningExperiments());
 assert.equal(observed.length,1);assert.equal(observed[0].worker_task.id,'run3-998997-687');
 assert.equal(observed[0].progress.epoch,15);assert.equal(observed[0].progress.max_epoch,300);assert.equal(observed[0].progress.percent,5);
 assert.equal(requests.filter(url=>url.startsWith('/api/tmux/capture')).length,1);
 assert.match(requests.find(url=>url.startsWith('/api/tmux/capture')),/window=%4011/);
 assert.equal(requests.filter(url=>url.startsWith('/api/files/download')).length,1);
 const beforeNative=requests.length;
 const active=await queryProject(root,rpc,'experiment_active',{full:true});
 assert.equal(active.runs.length,1);assert.equal(active.runs[0].id,'run3-998997-687');
 const run=active.runs[0],native=run.native_state;
 assert.equal(run.status,'running');assert.equal(run.worker.id,'fixture-worker');assert.equal(run.plan,'plans/p.yaml');assert.equal(run.progress,null);
 assert.equal(native.project_id,'project-a');assert.equal(native.worker_id,'fixture-worker');assert.equal(native.command_id,'run3-998997-687');
 assert.equal(native.workflow_id,'workflow-a');assert.equal(native.index,3);assert.equal(native.output_dir,'work_dirs/run');
 assert.equal(requests.length,beforeNative,'native query does not read tmux or download config');
});
