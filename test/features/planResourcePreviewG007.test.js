const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const {emptyDistributedQueue}=require('../../src/features/DistributedPlanQueue.ts');
const {previewPlanResources}=require('../../src/features/PlanResourcePreview.ts');
const job=(index,worker,gpu)=>({index,case:'case',command:'run',workingDirectory:'.',outputs:[],outputDir:'out/'+index,
  ...(worker?{automaticWorkerId:worker}:{}),...(gpu?{requestedGpuId:gpu}:{})});
const worker=(id,known,slots)=>({id,known,slots:{workerId:id,online:known,idleGpuIds:slots,gpuSlots:slots,
  declaredJobPaths:true,codeFingerprint:'code'}});
const plan=jobs=>({projectId:'p',planFile:'plan.yaml',revision:'r',codeFingerprint:'code',jobs});
test('expanded pinned jobs use their target regardless of worker order; mixed jobs consume slots once',()=>{
 const workers=[worker('a',true,['0']),worker('b',true,['2'])];
 let r=previewPlanResources(emptyDistributedQueue(),plan([job(0,'b','2')]),workers);
 assert.deepEqual(r.assignments,[{jobIndex:0,workerId:'b',gpuId:'2'}]);assert.equal(r.complete,true);
 r=previewPlanResources(emptyDistributedQueue(),plan([job(0,'a','0'),job(1,'b','2'),job(2)]),workers);
 assert.deepEqual(r.assignments.map(x=>x.jobIndex),[0,1]);assert.deepEqual(r.queuedIndices,[2]);assert.equal(r.unknownCount,0);
 r=previewPlanResources(emptyDistributedQueue(),plan([job(0,'a'),job(1,'a'),job(2,'a')]),[worker('a',true,['0','0'])]);
 assert.equal(r.dispatchableCount,2);assert.deepEqual(r.queuedIndices,[2]);
 r=previewPlanResources(emptyDistributedQueue(),plan([job(0),job(1,'a','0')]),workers);
 assert.equal(r.dispatchableCount,2);assert.deepEqual(r.assignments,[{jobIndex:1,workerId:'a',gpuId:'0'},{jobIndex:0,workerId:'b',gpuId:'2'}]);
 r=previewPlanResources(emptyDistributedQueue(),plan([job(0,'a'),job(1,'a','0')]),[worker('a',true,['0','1'])]);
 assert.equal(r.dispatchableCount,2);assert.deepEqual(r.assignments,[{jobIndex:1,workerId:'a',gpuId:'0'},{jobIndex:0,workerId:'a',gpuId:'1'}]);
});
test('offline, missing targets and subsets remain unknown rather than false queue counts',()=>{
 const workers=[worker('a',true,['0']),worker('b',false,[])],p=plan([job(0,'a'),job(1,'b'),job(2),job(3,'absent')]);
 const r=previewPlanResources(emptyDistributedQueue(),p,workers,[1,2,3]);
 assert.equal(r.totalJobs,3);assert.deepEqual(r.unknownIndices,[1,3]);
 assert.deepEqual(r.assignments,[{jobIndex:2,workerId:'a',gpuId:'0'}]);assert.deepEqual(r.queuedIndices,[]);assert.equal(r.complete,false);
 assert.throws(()=>previewPlanResources(emptyDistributedQueue(),p,workers,[7]),/索引/);
 assert.equal(emptyDistributedQueue().plans.length,0);
});
