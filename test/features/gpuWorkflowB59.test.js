const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
require('../_helpers/registerTsRequire');
const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');

test('MCP capacity requires enough observed available cards on one Worker', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gpu-capacity-b59-'));
  const cards = (n, free, extra = {}) => Array.from({length:n}, (_,index) => ({index, memoryTotalMb:32768, memoryUsedMb:32768-free, utilizationPercent:0, processes:[], ...extra}));
  let includeProcesses = false;
  const methods = {'gpu.list':async()=>({source:'realtime', gpu:{a:{source:'Worker telemetry',updatedAt:'sample-a',gpus:cards(2,24576,includeProcesses ? {processes:[{submittedByThisClient:true,submittedJobCommandId:'project-cmd'},{submittedJobCommandId:'external'}]} : {})},b:{source:'Worker telemetry',updatedAt:'sample-b',gpus:cards(1,25000)},c:{source:'Worker telemetry',gpus:cards(3,30000)},d:{source:'Worker telemetry',updatedAt:'old',staleFromCache:true,gpus:cards(3,30000)}}}),
    'tasks.list':async()=>({lifecycleProtocol:2,stateSource:'active_query',projectId:'p',jobLifecycle:[],workerTasks:[]}),
    'operations.list':async()=>({records:[]}), 'state.get':async()=>({value:{workerTunnels:[]}})};
  const gateway = new ProjectGateway({root:()=>root,workers:()=>['a','b','c','d'].map(id=>({id})),store:{get:()=>undefined},methods:()=>methods});
  const server = createProjectMcpServer('gpu', async (method,params)=>method==='mcp.catalog'?PROJECT_TOOLS:gateway.call(params.tool,params.arguments,{signal:new AbortController().signal}));
  const client = new Client({name:'gpu',version:'1'}), [s,c] = InMemoryTransport.createLinkedPair();
  try { await server.connect(s); await client.connect(c); const catalog = await client.listTools();
    const output=await client.callTool({name:'resource_available',arguments:{minCards:2,minFreeGiB:24}});
    assert.notEqual(output.isError,true,JSON.stringify(output));
    const schema=catalog.tools.find(t=>t.name==='resource_available').outputSchema;
    assert.equal(new AjvJsonSchemaValidator().getValidator(schema)(output.structuredContent).valid,true);
    const rows=output.structuredContent.result; assert.equal(rows.find(x=>x.workerId==='a').matches,true); assert.equal(rows.find(x=>x.workerId==='a').cards.length,2);
    assert.equal(rows.find(x=>x.workerId==='b').matches,false); assert.equal(rows.find(x=>x.workerId==='c').cards.length,0); assert.equal(rows.find(x=>x.workerId==='d').cards.length,0);
    includeProcesses=true;const taskOutput=await client.callTool({name:'resource_available',arguments:{workerId:'a',includeTaskQueries:true}});
    assert.notEqual(taskOutput.isError,true,JSON.stringify(taskOutput));assert.equal(new AjvJsonSchemaValidator().getValidator(schema)(taskOutput.structuredContent).valid,true);
    assert.deepEqual(taskOutput.structuredContent.result[0].taskQueries,[{tool:'task_list',arguments:{workerId:'a',commandId:'project-cmd'}}]);
  } finally { await client.close(); await server.close(); }
});

test('MCP compares each exact GPU independently and rejects a project switch', async () => {
  const vm = require('node:vm'), ts = require('typescript'), source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'), tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true); let arrow;
  (function visit(node){if(ts.isPropertyAssignment(node)&&node.name.getText(tree)==='"gpu.compare"')arrow=node.initializer.getText(tree);ts.forEachChild(node,visit);})(tree); assert.ok(arrow);
  const make=vm.runInNewContext(ts.transpileModule('function make(){return '+arrow+';} make;', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{stringField:(o,k)=>typeof o[k]==='string'?o[k]:''});
  const calls=[], owner={}, host={client:{},captureProjectContext:()=>owner,projectContextIsCurrent:()=>true,queryGpuHistory:async q=>{calls.push(q);return {status:'ready',data:{series:[{serverId:q.serverId,gpuId:q.gpuId,points:[{bucketEpoch:q.gpuId==='0'?10:20,gapBefore:true}]}]},coverage:{points:1}};}};
  const invoke=make.call(host), value=await invoke({targets:[{serverId:'w',gpuId:'0'},{serverId:'w',gpuId:'1'}],start:0,end:30});
  assert.equal(value.interpolation,false);assert.deepEqual(calls.map(x=>x.gpuId),['0','1']);assert.equal(value.series[0].data.series[0].points[0].bucketEpoch,10);assert.equal(value.series[1].data.series[0].points[0].bucketEpoch,20);
  host.queryGpuHistory=async()=>{host.projectContextIsCurrent=()=>false;return {};};await assert.rejects(invoke({targets:[{serverId:'w',gpuId:'0'}]}),/项目或连接已切换/);
});

test('GPU task navigation sends the exact Worker and command without collapsing matches', async () => {
  const vm=require('node:vm'), ts=require('typescript'), source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),tree=ts.createSourceFile('host.ts',source,ts.ScriptTarget.Latest,true);let method;
  (function visit(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(tree)==='inspectTaskStatusFromUi')method=node.getText(tree);ts.forEachChild(node,visit);})(tree);assert.ok(method);
  const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method+'}; Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{stringField:(o,k)=>typeof o[k]==='string'?o[k]:'',errorMessage:e=>String(e.message||e)});
  const sent=[],host=new Host(), rows=[{workflowId:'a',index:0,workerId:'w',commandId:'cmd'},{workflowId:'b',index:1,workerId:'w',commandId:'cmd'}];let request;
  Object.assign(host,{view:{webview:{postMessage:value=>sent.push(value)}},captureProjectContext:()=>({}),projectContextIsCurrent:()=>true,projectContextAbortController:new AbortController(),createLocalApiMethods:()=>({'tasks.list':async params=>{request=params;return {jobLifecycle:rows};}})});
  await host.inspectTaskStatusFromUi({requestId:'1',workerId:'w',commandId:'cmd'});assert.equal(request.compact,false);assert.equal(request.workerId,'w');assert.equal(request.commandId,'cmd');assert.equal(sent[0].result.jobLifecycle.length,2);
});
