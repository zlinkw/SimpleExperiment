const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { executeEmptyParents } = require("../../src/features/IsolationEmptyParents.ts");

test("independent parent requests report acceptance and uncertainty separately", async () => {
  const node = { id: "worker", kind: "remote", root: "/project" }, entered = [];
  let finish, fail;
  const ports = { sftp: async (_method, { token }) => {
    entered.push(token);
    return new Promise((resolve, reject) => { if (token === "a") finish = resolve; else fail = reject; });
  } };
  const pending = executeEmptyParents(ports, ["a", "b"].map(token => ({ token, digest: "d", operationId: "op-" + token, node, confirmations: 2 })));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(entered, ["a", "b"]);
  finish({ state: "accepted", token: "a", operationId: "op-a" }); fail(Error("connection lost"));
  const results = await pending;
  assert.equal(results[0].state, "accepted"); assert.equal(results[1].state, "unknown");
  assert.match(results[1].error, /connection lost/);
});

test("a completed response without its operation receipt stays unknown", async () => {
  const node = { id: "worker", kind: "remote", root: "/project" };
  const ports = { sftp: async () => ({ state: "completed" }) };
  const [result] = await executeEmptyParents(ports, [{ token: "a", digest: "d", operationId: "op", node, confirmations: 2 }]);
  assert.equal(result.state, "unknown");
  ports.sftp = async () => ({ state: "completed", receipt: { phase: "completed", action: "prune-isolation-parents", operationId: "other" } });
  assert.equal((await executeEmptyParents(ports, [{ token: "a", digest: "d", operationId: "op", node, confirmations: 2 }]))[0].state, "unknown");
  ports.sftp = async () => ({ state: "completed", receipt: { phase: "completed", action: "prune-isolation-parents", operationId: "op", exitCode: 0 } });
  assert.equal((await executeEmptyParents(ports, [{ token: "a", digest: "d", operationId: "op", node, targets: [], confirmations: 2 }]))[0].state, "completed");
  ports.sftp = async () => { throw Object.assign(Error('not started'), { sftpNotStarted: true }); };
  assert.equal((await executeEmptyParents(ports, [{ token: "a", digest: "d", operationId: "op", node, confirmations: 2 }]))[0].state, "failed");
});

test("reviewed empty-parent requests wait for the same backend and keep others independent", async () => {
  const node = { id: "worker", kind: "remote", root: "/project" }, identity = { path: "/project" }, calls = [];
  let finish;
  const ports = { sftp: async (method, { token }) => {
    calls.push(method + ':' + token);
    if (method === 'files.cleanup.status' && token === 'a') return new Promise(resolve => { finish = resolve; });
    if (method === 'files.cleanup.status') return { token, digest: 'd', operationId: 'op-' + token, rootIdentity: identity,
      isolationParentsCompleted: true, parentReceipt: { operationId: 'op-' + token, action: 'prune-isolation-parents', phase: 'completed', exitCode: 0, emptyDirectoriesRemoved: 1 } };
    return { state: 'accepted', token, operationId: 'op-' + token };
  } };
  const pending = executeEmptyParents(ports, ['a', 'b', 'c'].map(token => ({ token, digest: 'd', operationId: 'op-' + token,
    node, rootIdentity: identity, targets: [], nativeBackendGroup: token === 'c' ? 'two' : 'one', confirmations: 2 })));
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(calls.includes('files.cleanup.execute:c'));
  assert.ok(!calls.includes('files.cleanup.execute:b'));
  finish({ token: 'a', digest: 'd', operationId: 'op-a', rootIdentity: identity, isolationParentsCompleted: true,
    parentReceipt: { operationId: 'op-a', action: 'prune-isolation-parents', phase: 'completed', exitCode: 0 } });
  const results = await pending;
  assert.ok(calls.includes('files.cleanup.execute:b'));
  assert.deepEqual(results.map(row => row.state), ['completed', 'accepted', 'accepted']);
});

test("an executing parent returns promptly and leaves the next same backend unsent", async () => {
  const node={id:'worker',kind:'remote',root:'/project'},rootIdentity={path:'/project'},calls=[];
  const ports={sftp:async(method,{token})=>{
    calls.push(method+':'+token);
    if(method==='files.cleanup.status')return {token,digest:'d',operationId:'op-'+token,rootIdentity,parentOutcome:'executing'};
    return {state:'accepted',token,operationId:'op-'+token};
  }};
  const results=await executeEmptyParents(ports,['a','b','c'].map(token=>({token,digest:'d',operationId:'op-'+token,node,rootIdentity,
    targets:[],nativeBackendGroup:token==='c'?'other':'same',confirmations:2})));
  assert.deepEqual(results.map(row=>row.state),['accepted','unsent','accepted']);
  assert.equal(calls.includes('files.cleanup.execute:b'),false);assert.equal(calls.includes('files.cleanup.execute:c'),true);
});

test("explicit empty-parent continuation observes prior work and sends only unsent independent groups", async () => {
  const {reviewEmptyIsolationParents}=require('../../src/extension/PlanCleanupEmptyParents.ts');
  const rows=['a','b','c'].map(token=>({token,nativeBackendGroup:token==='c'?'other':'same'}));
  let pending={previews:rows,results:[{token:'a',state:'accepted'},{token:'b',state:'unsent'},{token:'c',state:'unsent'}]},finished=false;
  const sent=[];const host={pendingReview:()=>pending,setPendingReview:value=>{pending=value;},notifyWarn:()=>{},notifyInfo:()=>{}};
  const service={observeEmptyParentCleanup:async row=>({state:row.token==='a'&&!finished?'unknown':'completed'}),
    executeEmptyParentCleanup:async selected=>{sent.push(...selected.map(row=>row.token));return selected.map(row=>({token:row.token,state:'accepted'}));}};
  assert.equal((await reviewEmptyIsolationParents(host,service,()=>{})).status,'unknown');assert.deepEqual(sent,['c']);
  finished=true;assert.equal((await reviewEmptyIsolationParents(host,service,()=>{})).status,'submitted');assert.deepEqual(sent,['c','b']);
  assert.equal((await reviewEmptyIsolationParents(host,service,()=>{})).status,'completed');assert.equal(pending,undefined);
});

test("continuation blocks unsent targets even when an unknown same-backend request follows them", async () => {
  const {reviewEmptyIsolationParents}=require('../../src/extension/PlanCleanupEmptyParents.ts');
  const previews=[{token:'unsent',nativeBackendGroup:'same'},{token:'unknown',nativeBackendGroup:'same'},
    {token:'other',nativeBackendGroup:'other'}];
  let pending={previews,results:[{token:'unsent',state:'unsent'},{token:'unknown',state:'unknown'},{token:'other',state:'unsent'}]};
  const sent=[];const host={pendingReview:()=>pending,setPendingReview:value=>{pending=value;},notifyWarn:()=>{},notifyInfo:()=>{}};
  const service={observeEmptyParentCleanup:async()=>({state:'unknown'}),executeEmptyParentCleanup:async rows=>{
    sent.push(...rows.map(row=>row.token));return rows.map(row=>({token:row.token,state:'accepted'}));}};
  await reviewEmptyIsolationParents(host,service,()=>{});
  assert.deepEqual(sent,['other']);
});

test("a failed group keeps its unknown request until observation settles", async () => {
  const {reviewEmptyIsolationParents}=require('../../src/extension/PlanCleanupEmptyParents.ts');
  const previews=['failed','unknown','unsent'].map(token=>({token,nativeBackendGroup:'same'}));
  let pending={previews,results:[{token:'failed',state:'failed'},{token:'unknown',state:'unknown'},{token:'unsent',state:'unsent'}]}, settled=false;
  const sent=[];const host={pendingReview:()=>pending,setPendingReview:value=>{pending=value;},notifyWarn:()=>{},notifyInfo:()=>{}};
  const service={observeEmptyParentCleanup:async()=>({state:settled?'completed':'unknown'}),executeEmptyParentCleanup:async rows=>{sent.push(...rows);return [];}};
  await reviewEmptyIsolationParents(host,service,()=>{});
  assert.deepEqual(pending.previews.map(row=>row.token),['failed','unknown','unsent']);
  settled=true;assert.equal((await reviewEmptyIsolationParents(host,service,()=>{})).status,'failed');
  assert.equal(pending,undefined);assert.deepEqual(sent,[]);
});

for (const scenario of ['initial', 'continuation']) test(`empty-parent ${scenario} revokes the old review on context loss without replay`, async () => {
  const {reviewEmptyIsolationParents}=require('../../src/extension/PlanCleanupEmptyParents.ts');
  const row={token:'parent',digest:'d',nativeReviewId:'a'.repeat(32),nativeBackendGroup:'parent',node:{id:'worker',kind:'remote',host:'h',user:'u',port:22},confirmationPaths:['/project/p']};
  let current=true, pending=scenario==='continuation'?{previews:[row],results:[{token:'parent',state:'unsent'}]}:undefined, sends=0;
  const revoked=[],host={pendingReview:()=>pending,setPendingReview:value=>{pending=value;},notifyWarn:()=>{},notifyInfo:()=>{}};
  const service={list:async()=>[{id:'i',action:'isolate'}],status:async()=>({preview:{}}),prepareEmptyParentCleanup:async()=>[row],
    reviewEmptyParentCleanup:async()=>({native:true,rejected:[]}),executeEmptyParentCleanup:async()=>{sends++;current=false;return [{token:'parent',state:'unknown'}];},
    cancelEmptyParentReview:async rows=>{revoked.push(rows[0].nativeReviewId);}};
  await assert.rejects(reviewEmptyIsolationParents(host,service,()=>{if(!current)throw Error('context changed');}),/context changed/);
  assert.equal(sends,1);assert.deepEqual(revoked,['a'.repeat(32)]);
  assert.equal(pending.results[0].state,'unknown');
});
