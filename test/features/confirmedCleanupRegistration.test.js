const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const {assertIsolatedReviewBinding}=require('../../src/extension/PlanCleanupIsolatedReviews.ts');

test('isolated cleanup reads its operation without requiring old registration',async()=>{
  const node={id:'w',kind:'remote',host:'worker',port:22,root:'/project'},operation={preview:{action:'isolate',rows:[{node,disposition:'isolate'}]}};
  let current=node;
  const ctx={host:{isolatedReplacementLedgerFileLocal(){throw Error('old registration is unavailable')}},
    root:'project',assertWorkspace(){},currentNode:()=>current,service:{status:async()=>operation}};
  assert.equal((await assertIsolatedReviewBinding(ctx,'old')).operation,operation);
  current={...node,host:'other'};
  assert.equal((await assertIsolatedReviewBinding(ctx,'old')).operation,operation);
});
