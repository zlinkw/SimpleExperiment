const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const {ProjectMcpOperations}=require('../../src/mcp/ProjectOperations.ts');
const {LONG_TOOLS,toolOutputSchema}=require('../../src/mcp/ToolResults.ts');
const {AjvJsonSchemaValidator}=require('@modelcontextprotocol/sdk/validation/ajv');

test('scope and configuration requests return operation receipts with their actual outcomes',async()=>{
 const results={sync_scope_read:{root:'/project',mode:'workers',paths:['work_dirs'],excluded:[]},
  sync_scope_preview:{root:'/project',mode:'workers',relativePath:'.',serverIds:['w'],entries:[],queryErrors:[],observations:{}},
  sync_scope_save:{ok:true,root:'/project',mode:'workers',paths:['work_dirs'],excluded:[],refreshRequested:true},
  configuration_set:{ok:true,key:'simpleExperiment.serverSync.scope'},configuration_reset:{ok:true,key:'simpleExperiment.serverSync.scope',reset:true}};
 const validator=new AjvJsonSchemaValidator(),validateOperation=validator.getValidator(toolOutputSchema('operation_get'));
 for(const name of Object.keys(results)){
  assert.ok(LONG_TOOLS.has(name));let release;const gate=new Promise(resolve=>release=resolve),records={};
  const gateway={authorize:async()=>{},call:async()=>{await gate;return results[name]}};
  const ops=new ProjectMcpOperations({root:()=>'/project',gateway:()=>gateway,records:()=>records,changed:()=>{}});
  const receipt=await ops.call(name,{});assert.equal(receipt.status,'running');assert.equal(receipt.nextTool,'operation_get');
  assert.equal(validator.getValidator(toolOutputSchema(name))(receipt).valid,true);release();
  await new Promise(resolve=>setImmediate(resolve));const result=await ops.call('operation_get',{operationId:receipt.operationId});
  assert.equal(result.status,'succeeded');assert.deepEqual(result.result,results[name]);assert.equal(validateOperation(result).valid,true);
 }
});
test('scope request cancellation stays a failed operation with its real error',async()=>{
 const records={},gateway={authorize:async()=>{},call:async()=>{throw Error('已取消同步范围修改。')}};
 const ops=new ProjectMcpOperations({root:()=>'/project',gateway:()=>gateway,records:()=>records,changed:()=>{}});
 const receipt=await ops.call('sync_scope_save',{});await new Promise(resolve=>setImmediate(resolve));
 const result=await ops.call('operation_get',{operationId:receipt.operationId});assert.equal(result.status,'failed');assert.match(result.result.error,/取消/);
});
