const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const Q = require('../../src/features/DistributedPlanQueue.ts');
const { changeJobAvailabilityFromUi } = require('../../src/features/JobAvailability.ts');
const { mcpInvocation } = require('../../src/mcp/Invocation.ts');
const { trustedTerminalProofFor } = require('../../src/features/VerifiedCompletion.ts');

test('mark and undo retain the original exact failure proof across disk writes without promoting an unverified receipt', () => {
  const queue = Q.enqueuePlan(Q.emptyDistributedQueue(), {projectId:Q.canonicalProjectId('D:/fixture-project-a'),
    planFile:'plans/a.yaml', revision:'r', codeFingerprint:'c', resultPathPolicy:'declared',
    jobs:[{index:0, case:'case', outputDir:'work_dirs/case', command:'sleep 8 && false', workingDirectory:'.', outputs:[]}]}, 'wf');
  const plan = queue.plans[0], job = plan.jobs[0];
  Object.assign(job, {workerId:'a', commandId:'cmd', status:'failed'});
  const receipt = {...job, projectId:plan.projectId, workflowId:plan.id, experimentIndex:0, planFile:plan.planFile,
    planRevision:'r', codeFingerprint:'c', runKey:'cmd', planJobCount:plan.planJobCount, exitCode:1};
  const original = trustedTerminalProofFor(plan, job, 'failed', Date.parse('2026-01-01T00:00:00Z'), true);
  const identity = Q.jobAvailabilityIdentity(plan,job);
  for (const initial of [original, undefined]) {
    job.trustedTerminalProof = initial;
    const marked = Q.markJobUnavailable(queue, plan.id, 0, identity, 'review', '2026-01-01T00:01:00Z', receipt);
    const loaded = Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(marked)));
    const undo = Q.restoreJobAvailability(loaded, plan.id, 0, identity);
    const result = Q.restoreFormalJobQueue(JSON.parse(Q.serializeDistributedQueue(undo))).plans[0].jobs[0];
    assert.equal(result.status, initial ? 'failed' : 'unknown');
    if (initial) assert.deepEqual(result.trustedTerminalProof, original);
    else assert.notEqual(result.trustedTerminalProof.exactPane, true);
  }
});

function fixture(mode, seed = 1) {
  const root = 'D:/fixture-project-a', context = { root };
  const plan = { id: 'fixture-plan', projectId: Q.canonicalProjectId(root), planFile: 'plans/a.yaml',
    revision: 'r', codeFingerprint: 'c', executionMode: 'train', enqueuedAt: '2026-01-01T00:00:00Z', planJobCount: 1,
    jobs: [{ index: 0, case: 'case', ...(seed === null ? {} : {seed}), attempt: 1, status: 'pending', outputDir: 'work/a', lifecycleProtocol: 2, command: 'python fixture.py' }] };
  const queue = { schemaVersion: 1, plans: [plan] };
  const marked = Q.markJobUnavailable(queue, plan.id, 0, Q.jobAvailabilityIdentity(plan, plan.jobs[0]),
    '不适用', '2026-01-01T00:00:00Z');
  let disk = Q.serializeDistributedQueue(mode === 'mark' ? queue : marked), active = true, granted = true, writes = 0, posts = 0, ticks = 0, reads = 0;
  const initialDisk = disk, bCache = { sentinel: 'B' }, bDiagnostics = { status: 'B' };
  const source = fs.readFileSync(path.resolve(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let member;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'saveDistributedQueue') member = node; ts.forEachChild(node, visit); }
  visit(tree); assert.ok(member);
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + member.getText(tree) + '}; Host',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    DistributedPlanQueue: Q, path, fs: { readFile: async () => {
      reads++;
      if (mode === 'read-error') { switchProject(); throw Error('fixture read failed'); }
      if (mode === 'reread-conflict' && reads === 2) { switchProject(); return disk + ' '; }
      return disk;
    }, mkdir: async () => {} },
    compactSensitiveText: String, errorMessage: error => error.message,
    atomicWriteText: async (_file, text, options) => {
      if (mode === 'before') switchProject();
      if (mode === 'revoke-before') granted = false;
      await options.beforeRename();
      disk = text; writes++;
      if (mode === 'after') switchProject();
      if (mode === 'revoke-after') granted = false;
    },
  });
  const host = new Host();
  function switchProject() {
    active = false; host.client = {}; host.distributedQueueRoot = 'D:/fixture-project-b';
    host.distributedQueueCache = bCache; host.distributedQueueDiskSignature = 'B';
    host.distributedQueueStorageDiagnostics = bDiagnostics;
  }
  Object.assign(host, {
    client: {}, context: { globalStorageUri: { fsPath: 'D:/fixture-storage' } },
    captureProjectContext: () => context, projectContextIsCurrent: value => active && value === context,
    loadDistributedQueue: async () => Q.restoreFormalJobQueue(JSON.parse(disk)),
    withQueueWriteResource: async (_root, work) => work(), distributedQueueWritePromise: Promise.resolve(),
    distributedQueueGeneration: 0, distributedPlanStopEpoch: 0, distributedQueueRoot: root,
    distributedQueueCache: marked, distributedQueueDiskSignature: '', distributedQueueStorageDiagnostics: { status: 'ready' },
    detachStaleDistributedTick() {}, declaredTaskCompletionMessages: () => [], postState() { posts++; }, tickDistributedQueue: async () => { ticks++; }, recordActionError() {},
  });
  const message = { command: 'restoreJobAvailability', planId: plan.id, planFile: plan.planFile,
    jobIndex: 0, attempt: 1, commandId: '' };
  return { host, message, root, bCache, bDiagnostics, initialDisk, revoke() { granted = false; },
    invocation: { permission() { if (!granted) throw Error('AUTHORIZATION_REVOKED'); }, workers: () => [] },
    get disk() { return disk; }, get writes() { return writes; }, get posts() { return posts; }, get ticks() { return ticks; } };
}

test('availability review identifies the exact job even when a declaration has no seed field', async () => {
  for (const seed of [null, 0, 42]) {
    const f = fixture('mark', seed);
    f.message.command = 'markJobUnavailable';
    let page;
    await changeJobAvailabilityFromUi(f.host, f.message, async () => 'review', async detail => { page = detail; return false; });
    assert.match(page, /job 0 · case/);
    if (seed === null) assert.doesNotMatch(page, /seed|undefined/);
    else assert.ok(page.includes('seed ' + seed));
    assert.equal(f.writes, 0);
  }
});

test('availability save fences publication and preserves a later project cache', async () => {
  const before = fixture('before');
  await assert.rejects(changeJobAvailabilityFromUi(before.host, before.message, async () => '', async () => true), /项目已切换/);
  assert.equal(before.writes, 0); assert.equal(before.disk, before.initialDisk);
  assert.equal(before.host.distributedQueueCache, before.bCache); assert.equal(before.host.distributedQueueStorageDiagnostics, before.bDiagnostics);
  assert.equal(before.posts, 0); assert.equal(before.ticks, 0);

  for (const mode of ['read-error', 'reread-conflict']) {
    const failure = fixture(mode);
    await assert.rejects(changeJobAvailabilityFromUi(failure.host, failure.message, async () => '', async () => true));
    assert.equal(failure.writes, 0); assert.equal(failure.disk, failure.initialDisk);
    assert.equal(failure.host.distributedQueueCache, failure.bCache);
    assert.equal(failure.host.distributedQueueStorageDiagnostics, failure.bDiagnostics);
    assert.equal(failure.posts, 0); assert.equal(failure.ticks, 0);
  }

  const after = fixture('after');
  const result = await changeJobAvailabilityFromUi(after.host, after.message, async () => '', async () => true);
  assert.equal(result.status, 'partial'); assert.match(result.message, /原项目.*已保存/);
  assert.equal(after.writes, 1); assert.equal(JSON.parse(after.disk).plans[0].jobs[0].status, 'pending');
  assert.equal(after.host.distributedQueueRoot, 'D:/fixture-project-b');
  assert.equal(after.host.distributedQueueCache, after.bCache); assert.equal(after.host.distributedQueueDiskSignature, 'B');
  assert.equal(after.host.distributedQueueStorageDiagnostics, after.bDiagnostics); assert.equal(after.posts, 0); assert.equal(after.ticks, 0);

  const normal = fixture('normal');
  const completed = await changeJobAvailabilityFromUi(normal.host, normal.message, async () => '', async () => true);
  assert.equal(completed.status, 'completed'); assert.equal(normal.writes, 1);
  assert.equal(normal.host.distributedQueueRoot, normal.root); assert.equal(normal.posts, 1); assert.equal(normal.ticks, 1);
});

test('MCP availability preserves a local pending job and fences queued publication and cancellation', async () => {
  for (const mode of ['revoke-before', 'revoke-after', 'normal']) {
    const f = fixture(mode);
    const action = () => changeJobAvailabilityFromUi(f.host, f.message, async () => '', async () => true);
    if (mode === 'revoke-before') {
      await assert.rejects(mcpInvocation.run(f.invocation, action), /AUTHORIZATION_REVOKED/);
      assert.equal(f.writes, 0); assert.equal(f.disk, f.initialDisk); assert.equal(f.ticks, 0);
    } else {
      const result = await mcpInvocation.run(f.invocation, action);
      assert.equal(result.status, mode === 'normal' ? 'completed' : 'partial');
      assert.equal(f.writes, 1); assert.equal(JSON.parse(f.disk).plans[0].jobs[0].status, 'pending');
      assert.equal(f.ticks, 0);
    }
  }
  const cancelled = fixture('normal'), controller = new AbortController();
  await assert.rejects(mcpInvocation.run(cancelled.invocation, () => changeJobAvailabilityFromUi(cancelled.host, cancelled.message,
    async () => '', async () => { controller.abort(Error('request cancelled')); return true; }, controller.signal)), /request cancelled/);
  assert.equal(cancelled.writes, 0); assert.equal(cancelled.ticks, 0);
  const mark = fixture('mark'); mark.message.command = 'markJobUnavailable';
  const marked = await mcpInvocation.run(mark.invocation, () => changeJobAvailabilityFromUi(mark.host, mark.message, async () => 'not applicable', async () => true));
  assert.equal(marked.status, 'completed'); assert.equal(mark.writes, 1);
  assert.ok(JSON.parse(mark.disk).plans[0].jobs[0].unavailable); assert.equal(mark.ticks, 0);
  for (const missing of ['worker', 'command']) {
    const f = fixture('mark'), queue = JSON.parse(f.initialDisk), job = queue.plans[0].jobs[0];
    f.message.command = 'markJobUnavailable'; let reads = 0;
    if (missing === 'worker') { job.commandId = 'cmd'; f.message.commandId = 'cmd'; } else job.workerId = 'worker';
    f.host.loadDistributedQueue = async () => queue;
    f.host.client.getWorkerTasks = async () => { reads++; return { tasks: [] }; };
    await assert.rejects(mcpInvocation.run(f.invocation, () => changeJobAvailabilityFromUi(f.host, f.message, async () => 'reason', async () => true)), /身份缺失/);
    assert.equal(reads, 0); assert.equal(f.writes, 0);
  }
});
