const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const Q = require('../../src/features/DistributedPlanQueue.ts');
const { renderPanelHtml } = require('../../src/ui/PanelHtml.legacy.ts');
const root = path.resolve(__dirname, '../..');
function queue() {
  const q = Q.enqueuePlan(Q.emptyDistributedQueue(), { projectId: Q.canonicalProjectId(root),
    planFile: 'experiments/plans/comparison/aoept.yaml', revision: 'original-revision', codeFingerprint: 'original-code',
    resultPathPolicy: 'declared', executionMode: 'train_test', executionModeSource: 'validation', jobs: [{ index: 2,
      command: 'python train.py', workingDirectory: '.', outputs: ['test_results/job_metrics.csv'],
      case: 'aoept_bus_p100', seed: 44, outputDir: 'work_dirs/aoept/bus_seed44', collectionResultCsv: 'work_dirs/aoept/bus_seed44/test_results/job_metrics.csv' }] }, 'original-workflow');
  Object.assign(q.plans[0].jobs[0], { status: 'failed', workerId: 'worker', commandId: 'original-command', runKey: 'original-command',
    trustedTerminalStatus: 'failed', error: 'FORMAL_JOB_PREFLIGHT_STALLED', finishedAt: new Date().toISOString(),
    admissionRejection: { code: 'FORMAL_JOB_PREFLIGHT_STALLED', message: 'no progress', rejectedAt: new Date().toISOString() } });
  return q;
}
test('rendered panel exposes explicit formal requeue without attempt and keeps running/history tasks protected', () => {
  const script = [...renderPanelHtml().matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  const start = script.indexOf('const failedRecallButton =');
  const end = script.indexOf('const failedCleanup =', start);
  assert.ok(start > 0 && end > start);
  const render = new Function('job', 'group', 'status', 'escAttr', 'isolationRecoveryButton', script.slice(start, end) + ';return failedRecallButton;');
  const job = { ...queue().plans[0].jobs[0], planId: 'original-workflow' };
  const html = render(job, { planFile: 'experiments/plans/comparison/aoept.yaml' }, 'failed', String);
  assert.match(html, /data-command="recallFailedJob"/);
  assert.doesNotMatch(html, /data-attempt|新建 attempt|移走旧目录/);
  assert.equal(render(job, {}, 'running', String), '');
  assert.equal(render({ ...job, resultPathPolicy: undefined, globalJobId: undefined, attempt: 1 }, {}, 'failed', String), '');
  const dispatchStart = script.indexOf('if (["recallFailedJob", "markJobUnavailable", "restoreJobAvailability"].includes(command))');
  const dispatchEnd = script.indexOf('if (button.dataset.file)', dispatchStart);
  const payload = {};
  new Function('command', 'button', 'payload', script.slice(dispatchStart, dispatchEnd))('recallFailedJob', { dataset: { commandId: job.commandId } }, payload);
  assert.equal(payload.commandId, job.commandId);
  assert.equal('attempt' in payload, false);
});
test('explicit retry keeps formal declarations and old rejection audit but clears the previous command terminal fence', () => {
  const original = queue(), before = structuredClone(original);
  const retried = Q.retryVerifiedJob(original, 'original-workflow', 2, 'explicit-requeue-command');
  const plan = retried.plans[0], job = plan.jobs[0];
  assert.deepEqual(original, before);
  assert.equal(plan.id, before.plans[0].id);
  assert.equal(job.outputDir, before.plans[0].jobs[0].outputDir);
  assert.equal(job.collectionResultCsv, before.plans[0].jobs[0].collectionResultCsv);
  assert.equal(job.globalJobId, 'original-workflow:2');
  assert.equal(job.status, 'pending');
  assert.equal(job.trustedTerminalStatus, undefined);
  assert.equal(job.admissionRejection, undefined);
  assert.equal(job.error, undefined);
  assert.equal(job.history[0].commandId, 'original-command');
  assert.deepEqual(job.history[0].admissionRejection, before.plans[0].jobs[0].admissionRejection);
  Object.assign(job, { status: 'queued', workerId: 'worker', commandId: job.nextCommandId, runKey: job.nextCommandId,
    dispatchAcknowledgedAt: new Date().toISOString() });
  const task = { projectId: plan.projectId, workflowId: plan.id, planFile: plan.planFile, planRevision: plan.revision,
    codeFingerprint: plan.codeFingerprint, experimentIndex: job.index, case: job.case, seed: job.seed, outputDir: job.outputDir,
    collectionResultCsv: job.collectionResultCsv, resultPathPolicy: 'declared', globalJobId: job.globalJobId,
    executionMode: plan.executionMode, mode: plan.executionMode, workerId: 'worker', commandId: job.commandId, runKey: job.runKey,
    planJobCount: 1, fullPlanJobCount: 1, status: 'queued', enqueuedAt: plan.enqueuedAt };
  function observe(change = {}) {
    const now = new Date().toISOString();
    const rows = [task, { ...task, commandId: 'original-command', runKey: 'original-command', status: 'failed', ...change }];
    return Q.mergeDurableWorkerSnapshots(retried, [{workerId:'worker', capabilities:{taskLifecycle:2},queryComplete:true,
      generatedAt:now,fetchedAt:now,tasks:rows.map((row,i)=>({...row,command:job.command,workingDirectory:job.workingDirectory,outputs:job.outputs,
        observation:{lifecycleProtocol:2,executionContract:'declared-command-v1',observedManagedWindow:true,observedAt:now,
          projectId:plan.projectId,workerId:row.workerId,commandId:row.commandId,
          tmux:{windowId:'@'+(i+1),paneId:'%'+(i+1),phase:row.status,dead:row.status==='failed',
            ...(row.status==='failed'?{exitCode:1}:{})}}}))}],plan.projectId);
  }
  const merged = observe();
  assert.equal(merged.plans[0].jobs[0].status, 'queued', JSON.stringify(merged));
  assert.equal(merged.plans[0].recoveryConflict, undefined);
  for (const change of [{ status: 'running' }, { collectionResultCsv: 'work_dirs/foreign.csv' },{commandId:'different-command',runKey:'different-command'}]) {
    const unsafe = observe(change);
    assert.equal(unsafe.plans[0].jobs[0].status, 'unknown');
  }
});
const source = fs.readFileSync(path.join(root, 'src/extension/legacy.ts'), 'utf8');
const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
const cls = ast.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === 'RealtimeTunnelPanelProvider');
const methods = ['retryDistributedJobFromUi','retryExactTaskFromUi'].map(name =>
  cls.members.find(n => n.name?.getText(ast) === name).getText(ast)).join('\n');
const code = ts.transpileModule('class Provider {' + methods + '}; Provider;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const {dispatchManualJobs} = require('../../src/features/ManualJobDispatch.ts');
function host(variant) {
  let stored = queue(), ticks = 0;
  const reviews = [], stops = [];
  const load = async () => structuredClone(stored);
  const ports = {
    load, save: async next => {stored = structuredClone(next);}, assertCurrent() {},
    online: () => true, supports: () => true, prepare: async () => {}, newCommandId: () => 'new-command',
    observeOriginal: async (plan,job) => {
      const receipt = {...job, workflowId:plan.id, projectId:plan.projectId, planFile:plan.planFile, planRevision:plan.revision,
        experimentIndex:job.index, codeFingerprint:variant==='identity'?'other':plan.codeFingerprint, planJobCount:plan.planJobCount};
      if (!Q.remoteTaskMatchesJob(plan,job,receipt) || variant==='running') throw Error('原任务终态未核实');
    },
    stop: async (_plan,job) => stops.push(job.commandId),
    review: async (plan,jobs) => {
      reviews.push([plan.planFile, jobs.map(j=>[j.index,j.commandId,j.outputDir])]);
      if (variant === 'artifacts') return {accepted:[],blocked:[{index:2,reason:'occupied',stage:'preview'}]};
      return {accepted:[2]};
    },
    tick:async()=>{ticks++;},
  };
  const Provider = vm.runInNewContext(code, {mcpInvocation:{getStore:()=>undefined},UiCommandCancelled:Error,
    isDeepStrictEqual:require('node:util').isDeepStrictEqual,
    ManualDispatchHost:class {async dispatch(params) {
      assert.equal(params.retryExact,true);assert.equal(params.stopRunning,true);
      assert.equal(params.expectedCommands[2],'original-command');
      await params.assertTransport();
      return dispatchManualJobs(ports,{...params,gpuId:'0'});
    }},
    vscode:{window:{showQuickPick:async rows=>rows[0],showWarningMessage:async(_t,options)=>{
      assert.match(options.detail,/original-command/);
      if (variant==='changed') stored.plans[0].jobs[0].commandId='changed-during-review';
      return variant==='cancel'?undefined:'继续审核';
    }}}
  });
  const p = new Provider();
  Object.assign(p,{client:{},captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true,
    loadDistributedQueue:load,workerCodeSyncTargets:()=>[{id:'worker',host:'fixture',port:22,user:'u',remotePath:'/project'}]});
  return {p,message:{planId:stored.plans[0].id,jobIndex:2,commandId:'original-command'},stored:()=>stored,ticks:()=>ticks,reviews,stops};
}
test('formal retry checks the chosen identity and reviews the exact output before making it pending', async () => {
  const success=host('empty');
  await success.p.retryDistributedJobFromUi(success.message);
  assert.equal(success.stored().plans[0].jobs[0].status,'pending');
  assert.deepEqual(success.stops,['original-command']);
  assert.equal(success.ticks(),1);
  for (const variant of ['identity','running','cancel','stale','legacy']) {
    const h=host(variant);
    if(variant==='legacy')delete h.stored().plans[0].jobs[0].lifecycleProtocol;
    const original=structuredClone(h.stored());
    if(variant==='stale')h.message.commandId='stale-command';
    await assert.rejects(h.p.retryDistributedJobFromUi(h.message), /未核实|已取消|TASK_FORMAT_UNSUPPORTED/);
    assert.deepEqual(h.stored(),original);assert.deepEqual(h.stops,[]);assert.equal(h.ticks(),0);
  }
});
test('occupied output blocks the exact job and preserves original history without dispatch',async()=>{
  const h=host('artifacts'),before=structuredClone(h.stored());
  const result=await h.p.retryDistributedJobFromUi(h.message);
  assert.equal(result.status,'blocked');assert.equal(result.blocked,1);
  assert.deepEqual(h.reviews,[[before.plans[0].planFile,[[2,'original-command',before.plans[0].jobs[0].outputDir]]]]);
  const job=h.stored().plans[0].jobs[0];
  assert.equal(job.outputIsolationBlocked.stage,'preview');
  assert.equal(job.history.at(-1).commandId,'original-command');assert.equal(job.nextCommandId,undefined);assert.equal(h.ticks(),0);
});
test('ownership changing during confirmation blocks requeue; historical registration is not activity evidence', async () => {
  const h=host('changed'),before=structuredClone(h.stored());
  await assert.rejects(h.p.retryDistributedJobFromUi(h.message), /已变化/);
  assert.equal(h.stored().plans[0].jobs[0].commandId,'changed-during-review');
  assert.deepEqual(h.stops,[]);assert.equal(h.ticks(),0);
  const plan = before.plans[0];
  assert.equal(Q.enqueuePlan(before, plan, 'another-workflow').plans.length,2);
  const pending=Q.enqueuePlan(Q.emptyDistributedQueue(),plan,'pending-workflow');
  assert.throws(()=>Q.enqueuePlan(pending,plan,'another-workflow'),/FORMAL_JOB_CONFLICT/);
});
