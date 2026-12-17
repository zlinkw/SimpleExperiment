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

test('plan validation exposes original manifest wait without completing, retrying or persisting the request',async()=>{
 const records={};let root='/project',launches=0,updates=0,report,finish;
 const completion=new Promise(resolve=>{finish=resolve});
 const gateway={authorize:async()=>{},call:async(name,_,context)=>{
  assert.equal(name,'plan_validate');launches++;report=context.reportPlanValidationProgress;return completion;
 }};
 const ops=new ProjectMcpOperations({root:()=>root,gateway:()=>gateway,records:()=>records,changed(){updates++;}});
 const validate=new AjvJsonSchemaValidator().getValidator(toolOutputSchema('operation_get'));
 const receipt=await ops.call('plan_validate',{planFile:'fixture/plan.yaml'});
 await new Promise(setImmediate);
 const observe=()=>ops.call('operation_get',{operationId:receipt.operationId});
 report({stage:'preparing_code'});
 const one={workerId:'fixture-worker-1',operationId:'sftp-10-100-abc',operationInstanceId:'10:2026-12-17T04:19:16Z'};
 const two={workerId:'fixture-worker-2',operationId:'sftp-10-101-def',operationInstanceId:one.operationInstanceId};
 report({stage:'reading_managed_manifest',...one});
 report({stage:'reading_managed_manifest',...two});
 report({stage:'reading_managed_manifest',...one,operationInstanceId:'wrong-instance',stalled:true});
 assert.equal((await observe()).planValidationProgress.manifestReads[0].observation,'waiting');
 report({stage:'reading_managed_manifest',...one,stalled:true});
 const pending=await observe();
 assert.equal(pending.status,'running');
 assert.equal(pending.resultAvailable,false);
 assert.equal(pending.requestScope,'tool_request');
 assert.equal(pending.receiptProvesExperimentCompletion,false);
 assert.equal(pending.planValidationProgress.stage,'reading_managed_manifest');
 assert.ok(Number.isFinite(Date.parse(pending.planValidationProgress.updatedAt)));
 assert.deepEqual(pending.planValidationProgress.manifestReads,[{...one,observation:'stalled'},{...two,observation:'waiting'}]);
 assert.equal(validate(pending).valid,true);
 assert.match(pending.message,/停滞.+未进入结构校验/);
 assert.equal(records[receipt.operationId].planValidationProgress,undefined);
 assert.equal(updates,1);
 assert.equal(launches,1);
 report({stage:'managed_manifest_finished',...one,operationId:'wrong-operation'});
 assert.equal((await observe()).planValidationProgress.manifestReads.length,2);
 report({stage:'managed_manifest_finished',...one});
 assert.deepEqual((await observe()).planValidationProgress.manifestReads,[{...two,observation:'waiting'}]);
 root='/other-project';assert.equal((await observe()).planValidationProgress,undefined);root='/project';
 report({stage:'validating_structure'});
 report({stage:'reading_managed_manifest',...two,stalled:true});
 assert.deepEqual((await observe()).planValidationProgress.manifestReads,[]);
 assert.equal((await observe()).planValidationProgress.stage,'validating_structure');
 finish({ok:false,error:'synthetic structural failure'});await new Promise(setImmediate);
 report({stage:'preparing_code'});
 const terminal=await observe();
 assert.equal(terminal.status,'failed');
 assert.equal(terminal.planValidationProgress,undefined);
 assert.equal(terminal.result.error,'synthetic structural failure');
 assert.equal(updates,2);assert.equal(launches,1);
});
