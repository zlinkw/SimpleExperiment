const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const Q = require('../../src/features/DistributedPlanQueue.ts');
const P = require('../../src/features/DistributedSchedulingPolicy.ts');
const { hasVerifiedCompletion, completionIdentity } = require('../../src/features/VerifiedCompletion.ts');
const { summarizePlanStatuses } = require('../../src/features/PanelPlanStatusSummary.ts');
const now = Date.now(), iso = n => new Date(n).toISOString();
function fixture() {
 const job = { index: 0, lifecycleProtocol: 2, status: 'unknown', workerId: 'w', commandId: 'c', command: 'echo ok', workingDirectory: '.', outputs: ['work/c/report.txt'], outputDir: 'work/c', collectionResultCsv: 'work/c/test.csv' };
 const queue = { schemaVersion: 1, plans: [{ id: 'plan', projectId: 'p', planFile: 'p.yaml', resultPathPolicy: 'declared', jobs: [job] }] };
 const timing = { networkStartedAt: iso(now), receivedAt: iso(now) };
 const observation = { lifecycleProtocol: 2, commandId: 'c', projectId: 'p', workerId: 'w', observedAt: iso(now), executionContract: 'declared-command-v1', observedManagedWindow: true,
  evidence: { execution: timing, artifacts: timing, logs: timing }, tmux: { windowId: '@1', paneId: '%1', dead: true, exitCode: 0, phase: 'running' },
  result: { runId: 'c', identityMatches: true, status: 'completed', present: true, verified: true, artifactsComplete: true },
  runtimeDiagnostics: { schemaVersion: 1, commandId: 'c', runId: 'c', state: 'clear', count: 0, scanComplete: true } };
 const snapshot = { workerId: 'w', fetchedAt: iso(now), queryComplete: true, capabilities: { taskLifecycle: 2 },
  tasks: [{ ...job, projectId: 'p', observation }] };
 return { queue, snapshot };
}
const project = (queue, snapshots, time = now) => ({ ...queue, plans: P.serverAuthoritativeProgress(queue, snapshots, 'p', time) });
test('an absent command is not evidence of a Worker protocol mismatch', () => {
 const {queue, snapshot} = fixture();
 const read = row => project(queue, [row]).plans[0].jobs[0];
 const absent = read({...snapshot, tasks: []});
 assert.equal(absent.status, 'unknown');
 assert.equal(absent.commandId, 'c');
 assert.match(absent.statusQueryError, /本轮未返回该命令/);
 delete snapshot.tasks[0].observation.executionContract;
 assert.match(read(snapshot).statusQueryError, /未确认声明命令的执行协议/);
 assert.equal(read({...snapshot, tasks: [], error: 'transport failed'}).statusQueryError, 'transport failed');
});
test('generic command identity does not require a seed or metrics CSV', () => {
 const job = { index: 0, case: 'analysis', command: 'python main.py', commandId: 'c', workerId: 'w',
  runKey: 'c', globalJobId: 'plan:0', outputDir: 'work/c', attempt: 0 };
 const plan = { id: 'plan', projectId: 'p', planFile: 'p.yaml', revision: 'r', codeFingerprint: 'f',
  resultPathPolicy: 'declared', planJobCount: 1, jobs: [job] };
 const task = { ...job, projectId: 'p', workflowId: 'plan', planFile: 'p.yaml', planRevision: 'r',
  codeFingerprint: 'f', resultPathPolicy: 'declared', planJobCount: 1, experimentIndex: 0 };
 assert.equal(Q.remoteTaskMatchesJob(plan, job, task), true);
 assert.equal(Q.remoteTaskMatchesJob(plan, job, { ...task, outputDir: 'work/other' }), false);
 assert.equal(Q.remoteTaskMatchesJob(plan, job, { ...task, globalJobId: 'plan:1' }), false);
});
test('old task records are kept without creating a new completion or rebuilding a queue entry', () => {
 const f = fixture(), old = f.queue.plans[0].jobs[0];
 delete old.command; delete old.outputs;
 old.verifiedCompletion = { schemaVersion: 1, identity: completionIdentity(f.queue.plans[0], old), verifiedAt: iso(now), exitCode: 0 };
 old.status = 'completed'; old.completionState = 'verified';
 assert.equal(hasVerifiedCompletion(f.queue.plans[0], old), false);
 const [summary] = summarizePlanStatuses({ plans: [{ file: 'p.yaml', jobCount: 1 }], distributedPlans: f.queue.plans, topologyMode: 'worker_pool' });
 assert.equal(summary.completedCount, 0); assert.equal(summary.status, 'unknown');
 const original = structuredClone(f.queue);
 const task = f.snapshot.tasks[0];
 delete task.command; delete task.outputs;
 Object.assign(task, { workflowId: 'plan', globalJobId: 'plan:0', experimentIndex: 0, planFile: 'p.yaml',
  planRevision: 'r', codeFingerprint: 'f', resultPathPolicy: 'declared' });
 assert.deepEqual(Q.mergeDurableWorkerSnapshots(f.queue, [f.snapshot], 'p', now), original);
 assert.deepEqual(Q.mergeDurableWorkerSnapshots({ schemaVersion: 1, plans: [] }, [f.snapshot], 'p', now).plans, []);
 const legacy = { workerId: 'w', generatedAt: iso(now), fetchedAt: iso(now),
  capabilities: { durablePlanQueue: true, schemaVersion: 1 }, tasks: [{ projectId: 'p', workerId: 'w',
   workflowId: 'plan', planFile: 'p.yaml', planRevision: 'r', codeFingerprint: 'f', planJobCount: 1,
   enqueuedAt: iso(now), experimentIndex: 0, case: 'case', seed: 1, attempt: 1, outputDir: 'work/old',
   runKey: 'c', commandId: 'c', status: 'completed' }] };
 assert.deepEqual(Q.mergeDurableWorkerSnapshots(f.queue, [legacy], 'p', now), original);
 assert.deepEqual(Q.mergeDurableWorkerSnapshots({ schemaVersion: 1, plans: [] }, [legacy], 'p', now).plans, []);
 const oldWithCommand = structuredClone(f.queue);
 delete oldWithCommand.plans[0].jobs[0].lifecycleProtocol;
 oldWithCommand.plans[0].jobs[0].command = 'echo old';
 const retained = structuredClone(oldWithCommand);
 assert.deepEqual(Q.mergeDurableWorkerSnapshots(oldWithCommand, [fixture().snapshot], 'p', now), retained);
 const retryInput = structuredClone(oldWithCommand);
 retryInput.plans[0].jobs[0].status = 'failed';
 const retryOriginal = structuredClone(retryInput);
 assert.deepEqual(Q.scheduleAutomaticJobRetries(retryInput, [legacy], 'p', {
  now, selectedPlanFile: 'p.yaml', makeAttemptId: () => { throw new Error('legacy retry must not create an attempt'); }
 }), retryOriginal);
 assert.deepEqual(retryInput, retryOriginal);
 assert.deepEqual(Q.disableAutomaticJobRetries(retryInput, 'p.yaml', iso(now)), retryOriginal);
 const mixed = fixture().queue, historic = structuredClone(retryInput.plans[0].jobs[0]);
 historic.automaticRetry = { failureCount: 1, retryAt: iso(now) };
 mixed.plans[0].jobs.push(historic);
 const retainedHistoric = structuredClone(historic);
 const disabled = Q.disableAutomaticJobRetries(mixed, 'p.yaml', iso(now));
 assert.deepEqual(disabled.plans[0].jobs[1], retainedHistoric);
 assert.equal(disabled.plans[0].automaticRetry.disabledAt, iso(now));
 retryInput.deferred = [{ id: 'old-deferred', planFile: 'p.yaml', status: 'pending' }];
 const stopTargets = Q.distributedStopTargets(retryInput, 'p.yaml');
 assert.ok(stopTargets.some(target => target.commandId === retryInput.plans[0].jobs[0].commandId));
 assert.equal(stopTargets.some(target => target.kind === 'deferred'), false);
 assert.equal(retryInput.deferred[0].status, 'pending');
 assert.deepEqual(Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(f.queue))).plans[0].jobs[0].verifiedCompletion, old.verifiedCompletion);
 const currentWithHistory = fixture().queue;
 currentWithHistory.plans[0].jobs[0].history = [{ status: 'failed', outputDir: 'work/old', attempt: 0 },
  { status: 'cancelled', outputDir: 'work/older' }];
 const originalHistory = structuredClone(currentWithHistory.plans[0].jobs[0].history);
 assert.deepEqual(Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(currentWithHistory))).plans[0].jobs[0].history, originalHistory);
 old.status = 'failed';
 assert.throws(() => Q.retryVerifiedJob(f.queue, 'plan', 0, 'new-run-123'), /verified stopped job/);
});
test('declared command exit is not counted as complete until exact output evidence is confirmed', () => {
 const f=fixture(), job=f.queue.plans[0].jobs[0], task=f.snapshot.tasks[0];
 Object.assign(job,{command:'echo ok',outputs:['work/c/report.txt'],collectionResultCsv:undefined});
 Object.assign(task,{command:job.command,outputs:job.outputs,collectionResultCsv:undefined});
 Object.assign(task.observation,{executionContract:'declared-command-v1',observedManagedWindow:true,result:undefined,runtimeDiagnostics:undefined});
 let next=project(f.queue,[f.snapshot]), current=next.plans[0].jobs[0];
 assert.equal(current.status,'unknown');assert.equal(current.executionState,'exited');assert.equal(current.exitCode,0);
 assert.equal(current.completionState,'unverified');assert.equal(current.verifiedCompletion,undefined);
 assert.equal(current.trustedTerminalProof.outcome,'completed');
 const legacy=structuredClone(f.snapshot);delete legacy.tasks[0].observation.observedManagedWindow;
 legacy.tasks[0].observation.result={runId:'c',status:'completed',present:true,verified:true,identityMatches:true,artifactsComplete:true};
 const legacyResult=project(f.queue,[legacy]).plans[0].jobs[0];
 assert.equal(legacyResult.verifiedCompletion,undefined);assert.equal(legacyResult.trustedTerminalProof,undefined);
 const oldProtocol=structuredClone(f.snapshot);delete oldProtocol.tasks[0].observation.executionContract;
 oldProtocol.tasks[0].observation.result=legacy.tasks[0].observation.result;
 assert.equal(project(f.queue,[oldProtocol]).plans[0].jobs[0].verifiedCompletion,undefined);
 const stored=Q.updateVerifiedCompletions(f.queue,f.snapshot,'p',now);
 assert.equal(stored.plans[0].jobs[0].trustedTerminalProof.outcome,'completed');
 assert.equal(Q.updateVerifiedCompletions(stored,f.snapshot,'p',now+1000),undefined);
 stored.plans[0].resultPathPolicy='declared';
 const restored=Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(stored))).plans[0].jobs[0];
 assert.equal(restored.executionState,'exited');assert.equal(restored.status,'unknown');assert.equal(restored.completionState,'unverified');
 const offline=project(stored,[],now+3600000).plans[0].jobs[0];
 assert.equal(offline.status,'unknown');assert.equal(offline.executionState,'exited');assert.equal(offline.completionState,'unverified');
 assert.ok(offline.statusQueryError);
 const unreadable=structuredClone(f.snapshot);unreadable.tasks[0].observation.resultQueryError='offline';
 assert.equal(project(f.queue,[unreadable]).plans[0].jobs[0].trustedTerminalProof.outcome,'completed');
 const mismatch=structuredClone(f.snapshot);mismatch.tasks[0].outputs=['work/c/other.txt'];
 assert.equal(project(f.queue,[mismatch]).plans[0].jobs[0].trustedTerminalProof,undefined);
 const artifactLater=structuredClone(f.snapshot), laterArtifact=iso(now+2000), laterObs=artifactLater.tasks[0].observation;
 artifactLater.fetchedAt=laterArtifact;laterObs.tmux=null;
 laterObs.evidence.artifacts={networkStartedAt:laterArtifact,receivedAt:laterArtifact};
 laterObs.result={runId:'c',status:'completed',present:true,verified:true,identityMatches:true,artifactsComplete:true};
 const oldProof=structuredClone(stored);delete oldProof.plans[0].jobs[0].trustedTerminalProof.exactPane;
 assert.equal(project(oldProof,[artifactLater],now+2000).plans[0].jobs[0].verifiedCompletion,undefined,
  'an older unscoped terminal record cannot prove a declared command exit');
 assert.ok(project(stored,[artifactLater],now+2000).plans[0].jobs[0].verifiedCompletion,
  'a later artifact observation combines with the persisted exact exit proof');
 const confirmedLater=Q.updateVerifiedCompletions(stored,artifactLater,'p',now+2000);
 assert.ok(Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(confirmedLater))).plans[0].jobs[0].verifiedCompletion,
  'the independent completion remains confirmed after reload');
 const oldArtifact=structuredClone(artifactLater);
 oldArtifact.tasks[0].observation.evidence.artifacts={networkStartedAt:iso(now-1000),receivedAt:iso(now-1000)};
 assert.equal(project(stored,[oldArtifact],now+2000).plans[0].jobs[0].verifiedCompletion,undefined,
  'an artifact observation from before the exit proof cannot confirm final output');
 const failed=structuredClone(f.snapshot), failedAt=iso(now+1000);
 failed.fetchedAt=failedAt;failed.tasks[0].observation.tmux.exitCode=7;
 failed.tasks[0].observation.evidence.execution={networkStartedAt:failedAt,receivedAt:failedAt};
 const failedQueue=project(f.queue,[failed],now+1000);
 const olderExit=structuredClone(artifactLater);olderExit.tasks[0].observation.tmux=structuredClone(f.snapshot.tasks[0].observation.tmux);
 const afterOldExit=project(failedQueue,[olderExit],now+2000).plans[0].jobs[0];
 assert.equal(afterOldExit.verifiedCompletion,undefined,'older exit zero cannot override a newer nonzero exit');
 assert.equal(afterOldExit.trustedTerminalProof.outcome,'failed');
 let [summary]=summarizePlanStatuses({plans:[{file:'p.yaml',jobCount:1}],distributedPlans:next.plans,topologyMode:'worker_pool'});
 assert.equal(summary.completedCount,0);
 task.observation.result={runId:'c',status:'completed',present:true,verified:true,identityMatches:true,artifactsComplete:true};
 next=project(f.queue,[f.snapshot]);current=next.plans[0].jobs[0];
 assert.equal(current.completionState,'verified');assert.ok(current.verifiedCompletion);
 const missingRun=structuredClone(f.snapshot), later=iso(now+1000);
 missingRun.fetchedAt=later;
 missingRun.tasks[0].observation.evidence.artifacts={networkStartedAt:later,receivedAt:later};
 delete missingRun.tasks[0].observation.result.runId;
 assert.equal(project(f.queue,[missingRun],now+1000).plans[0].jobs[0].verifiedCompletion,undefined);
 const unknownRecheck=project(next,[missingRun],now+1000).plans[0].jobs[0];
 assert.deepEqual(unknownRecheck.verifiedCompletion,current.verifiedCompletion);
 assert.match(unknownRecheck.verificationQueryError,/未完整核实/);
 [summary]=summarizePlanStatuses({plans:[{file:'p.yaml',jobCount:1}],distributedPlans:next.plans,topologyMode:'worker_pool'});
 assert.equal(summary.completedCount,1);
});
test('only exact clean completion creates a compact persistent confirmation', () => {
 const f = fixture(), complete = project(f.queue, [f.snapshot]);
 const proof = complete.plans[0].jobs[0].verifiedCompletion;
 assert.equal(proof.schemaVersion, 1); assert.equal(proof.verifiedAt, iso(now));
 const serialized = Q.serializeDistributedQueue(complete), restored = Q.restoreFormalJobQueue(JSON.parse(serialized));
 assert.equal(restored.plans[0].jobs[0].status, 'completed'); assert.deepEqual(restored.plans[0].jobs[0].verifiedCompletion, proof);
 assert.equal(restored.plans[0].jobs[0].lastObservedAt, undefined, 'confirmation never invents a fresh observation');
 assert.equal(serialized.includes('evidence'), false); assert.equal(serialized.includes('tmux'), false);
});
test('expiry, disconnect, failed rechecks, empty inventories and missing responses keep confirmed completion and PLAN counts', () => {
 const f = fixture(), complete = project(f.queue, [f.snapshot]);
 const proof = structuredClone(complete.plans[0].jobs[0].verifiedCompletion);
 for (const snapshots of [[f.snapshot], [{ ...f.snapshot, error: 'offline' }], [], [{ ...f.snapshot, tasks: [] }]]) {
  const next = project(complete, snapshots, now + 3600000), job = next.plans[0].jobs[0];
  assert.equal(job.status, 'completed'); assert.equal(job.resultState, 'complete'); assert.equal(job.completionState, 'verified');
  assert.equal(job.statusQueryError, undefined); assert.deepEqual(job.verifiedCompletion, proof);
  const [summary] = summarizePlanStatuses({ plans: [{ file: 'p.yaml', jobCount: 1 }], distributedPlans: next.plans, topologyMode: 'worker_pool' });
  assert.equal(summary.completedCount, 1); assert.equal(summary.failedCount, 0);
 }
});
test('unverified artifacts, failed exit and an unrelated run cannot establish confirmation', () => {
 for (const alter of [o => o.result.verified = false, o => o.result.artifactsComplete = false,
  o => delete o.result.artifactsComplete, o => delete o.result.identityMatches, o => delete o.result.runId,
  o => o.tmux.exitCode = 7, o => o.result.runId = 'other']) {
  const f = fixture(); alter(f.snapshot.tasks[0].observation);
  assert.equal(project(f.queue, [f.snapshot]).plans[0].jobs[0].verifiedCompletion, undefined);
 }
});
test('a newer exact live window revokes the old terminal facts; an older observation does not', () => {
 const f=fixture(), complete=project(f.queue,[f.snapshot]);
 const live=structuredClone(f.snapshot), obs=live.tasks[0].observation;
 obs.tmux={windowId:'@1',paneId:'%1',dead:false,phase:'running'};
 assert.ok(project(complete,[live],now+1000).plans[0].jobs[0].verifiedCompletion);
 const at=iso(now+1000);live.fetchedAt=at;obs.evidence.execution={networkStartedAt:at,receivedAt:at};
 const result=Q.mergeDurableWorkerSnapshots(complete,[live],'p',now+1000).plans[0].jobs[0];
 assert.equal(result.status,'running');assert.equal(result.verifiedCompletion,undefined);assert.equal(result.trustedTerminalProof,undefined);
 const saved=Q.updateVerifiedCompletions(complete,live,'p',now+1000).plans[0].jobs[0];
 assert.equal(saved.verifiedCompletion,undefined);assert.equal(saved.trustedTerminalProof,undefined);
});

test('a confirmed stop yields to a newer matching live window but survives an unknown recheck', () => {
 const f=fixture(), plan=f.queue.plans[0], stopped=plan.jobs[0];
 Q.confirmRetainedTaskStop(plan,stopped,now);
 const unknown=structuredClone(f.snapshot);unknown.error='offline';
 assert.equal(Q.mergeDurableWorkerSnapshots(f.queue,[unknown],'p',now+1000).plans[0].jobs[0].status,'cancelled');
 const live=structuredClone(f.snapshot), at=iso(now+1000), obs=live.tasks[0].observation;
 live.fetchedAt=at;obs.evidence.execution={networkStartedAt:at,receivedAt:at};
 obs.tmux={windowId:'@1',paneId:'%1',dead:false,phase:'running'};
 const current=Q.mergeDurableWorkerSnapshots(f.queue,[live],'p',now+1000).plans[0].jobs[0];
 assert.equal(current.status,'running');assert.equal(current.stopReason,undefined);assert.equal(current.trustedTerminalProof,undefined);
 const saved=Q.updateVerifiedCompletions(f.queue,live,'p',now+1000);
 assert.equal(saved.plans[0].jobs[0].trustedTerminalProof,undefined);
 assert.equal(saved.plans[0].jobs[0].status,'unknown');
 assert.equal(saved.plans[0].jobs[0].stopReason,undefined);
});

test('manual pane inventory retains an exact Scheduler cancellation without fabricating user intent', () => {
 const {queue,snapshot}=fixture(), plan=queue.plans[0], job=plan.jobs[0];
 const proof=require('../../src/features/VerifiedCompletion.ts').trustedTerminalProofFor(plan,job,'cancelled',now);
 job.trustedTerminalProof=proof;
 const empty={...snapshot,executionOnly:true,tasks:[]};
 const read=s=>Q.mergeDurableWorkerSnapshots(queue,[s],'p',now+1000).plans[0].jobs[0];
 assert.equal(read(empty).status,'cancelled');
 assert.equal(read(empty).stopReason,undefined);
 assert.deepEqual(read(empty).trustedTerminalProof,proof);
 const row=structuredClone(snapshot.tasks[0]);
 row.observation={projectId:'p',commandId:'c',workerId:'w',lifecycleProtocol:2,observedAt:iso(now)};
 assert.equal(read({...empty,tasks:[row]}).status,'cancelled');
 row.observation.cancelled=false;
 assert.equal(read({...empty,tasks:[row]}).status,'unknown');
 const live=structuredClone(snapshot);
 live.tasks[0].observation.tmux={windowId:'@3',paneId:'%3',dead:false,phase:'running'};
 live.tasks[0].observation.evidence.execution.networkStartedAt=iso(now+500);
 assert.equal(read(live).status,'running');
 job.outputDir='different';
 assert.equal(read(empty).status,'unknown');
});
test('a fresh inventory supersedes stale diagnostics only for the exact retained user stop', () => {
 const {queue,snapshot}=fixture(), plan=queue.plans[0], job=plan.jobs[0];
 job.observationErrors=['状态查询已过期','本轮尚未取得产物观察'];
 Q.confirmRetainedTaskStop(plan,job,now);
 const proof=structuredClone(job.trustedTerminalProof);
 const read=s=>Q.mergeDurableWorkerSnapshots(queue,[s],'p',now+1000).plans[0].jobs[0];
 const empty={...snapshot,tasks:[]};
 const refreshed=read(empty);
 assert.equal(refreshed.status,'cancelled');
 assert.deepEqual(refreshed.trustedTerminalProof,proof);
 assert.deepEqual(refreshed.observationErrors,[]);
 assert.equal(job.observationErrors.length,2);
 for(const partial of [{queryComplete:false},{pending:true},{error:'offline'},{fetchedAt:iso(now-300000)},{tasks:undefined}]){
   assert.deepEqual(read({...empty,...partial}).observationErrors,job.observationErrors);
 }
 snapshot.tasks[0].observation.resultQueryError='current failure';
 assert.deepEqual(read(snapshot).observationErrors,['current failure']);
 job.commandId='other';
 assert.deepEqual(read(empty).observationErrors,job.observationErrors);
});

test('cold or pending Worker rounds expose an unknown recheck without changing the saved completion', () => {
 const f = fixture(), complete = project(f.queue, [f.snapshot]);
 const original = structuredClone(complete.plans[0].jobs[0].verifiedCompletion);
 for (const snapshots of [[], [{workerId:'w',tasks:[],error:'cold offline'}], [{workerId:'w',tasks:[],pending:true}]]) {
  const next = Q.mergeDurableWorkerSnapshots(complete, snapshots, 'p', now + 1000), job = next.plans[0].jobs[0];
  assert.equal(job.status,'completed'); assert.equal(job.completionState,'verified');
  assert.deepEqual(job.verifiedCompletion,original); assert.ok(job.verificationQueryError);
  const restored=Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(next)));
  assert.deepEqual(restored.plans[0].jobs[0].verifiedCompletion,original);
  assert.equal(restored.plans[0].jobs[0].verificationQueryError,undefined,'round diagnostics are not persisted as current observation');
  const rechecked=Q.mergeDurableWorkerSnapshots(next,[f.snapshot],'p',now+1000).plans[0].jobs[0];
  assert.equal(rechecked.verificationQueryError,undefined);assert.deepEqual(rechecked.verifiedCompletion,original);
 }
 const stopped=structuredClone(complete);stopped.plans[0].jobs[0].stopIntent={commandId:'c',workerId:'w',requestedAt:iso(now),state:'pending'};
 const restored=Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(stopped)));
 assert.deepEqual(restored.plans[0].jobs[0].stopIntent,stopped.plans[0].jobs[0].stopIntent);
 assert.equal(Q.allocateAvailable(restored,[{workerId:'w',idleGpuIds:['0'],online:true,declaredJobPaths:true}]).dispatches.length,0);
});
test('new positive artifact defects revoke confirmation; failed or ambiguous reads do not', () => {
 const f = fixture(), complete = project(f.queue, [f.snapshot]);
 for (const defect of ['missing', 'bad-size', 'bad-flag', 'wrong-run', 'failed-read', 'ambiguous-null', 'missing-run', 'missing-identity', 'missing-verification']) {
  const fresh = structuredClone(f.snapshot), t = iso(now + 1000), obs = fresh.tasks[0].observation;
  fresh.fetchedAt = t; for (const lane of Object.keys(obs.evidence)) obs.evidence[lane] = { networkStartedAt: t, receivedAt: t };
  if (defect === 'missing') { obs.result = null; obs.artifactIssue = 'missing_or_invalid_manifest'; }
  if (defect === 'bad-size') { obs.result.present = false; obs.result.artifactsComplete = false; }
  if (defect === 'bad-flag') obs.result.artifactsComplete = false;
  if (defect === 'wrong-run') obs.result.runId = 'other';
  if (defect === 'failed-read') { obs.result = undefined; obs.resultQueryError = 'NFS unavailable'; }
  if (defect === 'ambiguous-null') obs.result = null;
  if (defect === 'missing-run') { delete obs.result.runId; obs.result.present = false; }
  if (defect === 'missing-identity') delete obs.result.identityMatches;
  if (defect === 'missing-verification') delete obs.result.verified;
  const job = project(complete, [fresh], now + 1000).plans[0].jobs[0];
  if (['failed-read', 'ambiguous-null', 'missing-run', 'missing-identity', 'missing-verification'].includes(defect)) {
   assert.equal(job.status, 'completed'); assert.ok(job.verifiedCompletion);assert.ok(job.verificationQueryError);
  }
  else { assert.equal(job.status, 'unknown', defect); assert.equal(job.executionState, 'exited', defect); assert.equal(job.completionState, 'unverified'); assert.equal(job.verifiedCompletion, undefined); }
  if (defect === 'missing') {
   const persisted=Q.updateVerifiedCompletions(complete,fresh,'p',now+1000).plans[0].jobs[0];
   assert.equal(persisted.verifiedCompletion,undefined);assert.equal(persisted.completionState,'unverified');
  }
 }
});
test('a new nonzero exit revokes confirmation but log keywords do not', () => {
 for (const kind of ['exit', 'exception']) {
  const f = fixture(), complete = project(f.queue, [f.snapshot]), fresh = structuredClone(f.snapshot), t = iso(now + 1000);
  fresh.fetchedAt = t; const obs = fresh.tasks[0].observation;
  for (const lane of Object.keys(obs.evidence)) obs.evidence[lane] = { networkStartedAt: t, receivedAt: t };
  if (kind === 'exit') obs.tmux.exitCode = 7;
  else { obs.runtimeDiagnostics.count = 1; obs.runtimeDiagnostics.state = 'anomalous'; }
  const projected = project(complete, [fresh], now + 1000), job = projected.plans[0].jobs[0];
  if (kind === 'exception') { assert.ok(job.verifiedCompletion); assert.equal(job.status, 'completed'); continue; }
  assert.equal(job.verifiedCompletion, undefined); assert.equal(job.status, 'failed');
  const persisted=Q.updateVerifiedCompletions(complete,fresh,'p',now+1000).plans[0].jobs[0];
  assert.equal(persisted.status,'failed');assert.equal(persisted.exitCode,7);assert.equal(persisted.completionState,'unverified');
  const offline=structuredClone(complete);offline.plans[0].jobs[0]=persisted;
  assert.equal(project(offline,[],now+3600000).plans[0].jobs[0].status,'failed');
  const missingPane=structuredClone(fresh);delete missingPane.tasks[0].observation.tmux.paneId;
  assert.ok(project(complete,[missingPane],now+1000).plans[0].jobs[0].verifiedCompletion);
  const [summary]=summarizePlanStatuses({plans:[{file:'p.yaml',jobCount:1}],distributedPlans:projected.plans,topologyMode:'worker_pool'});
  assert.equal(summary.status,'failed');assert.equal(summary.completedCount,0);assert.equal(summary.failedCount,1);
 }
});
test('confirmed facts do not cross command, Worker or output boundaries, and late old defects cannot revoke them', () => {
 const f = fixture(), complete = project(f.queue, [f.snapshot]);
 for (const [field, value] of [['commandId', 'other'], ['workerId', 'other'], ['outputDir', 'work/new']]) {
  const changed = structuredClone(complete); changed.plans[0].jobs[0][field] = value;
  const restored = Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(changed)));
  assert.equal(restored.plans[0].jobs[0].verifiedCompletion, undefined); assert.equal(restored.plans[0].jobs[0].status, 'unknown');
 }
 const late = structuredClone(f.snapshot); late.tasks[0].observation.result.present = false;
 assert.equal(project(complete, [late], now + 1000).plans[0].jobs[0].status, 'completed');
});
test('confirmation updates touch only existing exact jobs and have a stable no-op path', () => {
 const f = fixture(), next = Q.updateVerifiedCompletions(f.queue, f.snapshot, 'p', now);
 assert.ok(next.plans[0].jobs[0].verifiedCompletion); assert.equal(Q.updateVerifiedCompletions(next, f.snapshot, 'p', now + 1000), undefined);
 assert.equal(Q.updateVerifiedCompletions({ schemaVersion: 1, plans: [] }, f.snapshot, 'p', now), undefined);
});
test('low traffic is quiet for explicit local exclusions but retains every unresolved execution and control intent',()=>{
 for(const exclusion of [{retainExistingOutputs:true},{unavailable:{reason:'user excluded'}}]){
  const q={schemaVersion:1,plans:[{id:'p',jobs:[{index:0,status:'cancelled',...exclusion}]}]};
  assert.equal(P.lowTrafficQueueNeedsObservation(q),false);
  assert.equal(P.lowTrafficQueueNeedsObservation(Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(q)))),false);
  for(const patch of [{commandId:'old',workerId:'w'},{startIntent:{commandId:'c'}},{dispatchConsent:{commandId:'c'}},
   {manualDispatch:{stage:'preparing'}},{stopIntent:{state:'pending'}},{recallRequested:true},{status:'pending'},{status:'unknown'}]){
   const changed=structuredClone(q);Object.assign(changed.plans[0].jobs[0],patch);assert.equal(P.lowTrafficQueueNeedsObservation(changed),true);
  }
 }
 const f=fixture();assert.equal(P.lowTrafficQueueNeedsObservation(f.queue),true);
 assert.equal(P.lowTrafficQueueNeedsObservation(project(f.queue,[f.snapshot])),false);
});
test('a fresh response for the same command cannot confirm different declared artifact paths', () => {
 for (const field of ['outputDir', 'collectionResultCsv']) {
  const f = fixture(); f.queue.plans[0].jobs[0][field] = 'work/other';
  const job = project(f.queue, [f.snapshot]).plans[0].jobs[0];
  assert.equal(job.status, 'unknown'); assert.equal(job.verifiedCompletion, undefined);
 }
});
test('working directory conflicts cannot borrow execution or completion evidence', () => {
 const f=fixture(), complete=project(f.queue,[f.snapshot]), original=structuredClone(complete.plans[0].jobs[0].verifiedCompletion);
 const missing=structuredClone(f.snapshot);delete missing.tasks[0].workingDirectory;
 assert.deepEqual(project(complete,[missing],now+1000).plans[0].jobs[0].verifiedCompletion,original);
 for(const cwd of ['other',null]) {
  const changed=structuredClone(f.snapshot), t=iso(now+1000), task=changed.tasks[0];
  changed.fetchedAt=t;task.workingDirectory=cwd;task.observation.evidence.execution={networkStartedAt:t,receivedAt:t};
  const initial=project(f.queue,[changed],now+1000).plans[0].jobs[0];
  assert.equal(initial.status,'unknown');assert.equal(initial.verifiedCompletion,undefined);
  const newer=project(complete,[changed],now+1000).plans[0].jobs[0];
  assert.equal(newer.verifiedCompletion,undefined);
  const unknown=structuredClone(changed);unknown.error='offline';
  assert.deepEqual(project(complete,[unknown],now+1000).plans[0].jobs[0].verifiedCompletion,original);
 }
});
