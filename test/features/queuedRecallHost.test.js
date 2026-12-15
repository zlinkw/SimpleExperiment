const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const legacyMethod = require('../_helpers/legacyMethod');
const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
const previous = require.extensions['.ts'];
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, file);
const control = require('../../src/features/PulledTaskControl.ts');
const queueApi = require('../../src/features/DistributedPlanQueue.ts');
if (previous) require.extensions['.ts'] = previous; else delete require.extensions['.ts'];

const plan = { id: 'plan', projectId: 'project', planFile: 'plans/a.yaml', jobs: [{ index: 0 }] };
const job = { index: 0, lifecycleProtocol: 2, command: 'echo ok', outputDir: 'work/a', workerId: 'worker', commandId: 'command' };
function fixture(capable = true) {
  let phase = 'queued', cancelled = false, proof, writes = 0, posts = 0;
  const client = {
    getWorkerTasks: async () => ({ queryComplete: true, socketPath: '/tmp/tmux/fixture', capabilities: { taskLifecycle: 2, ...(capable ? { queuedRecallExact: 1 } : {}) }, tasks: [{
      observation: { lifecycleProtocol: 2, commandId: 'command', projectId: 'project', workerId: 'worker', observedAt: new Date().toISOString(),
        executionContract: 'declared-command-v1', observedManagedWindow: !cancelled,
        cancelled, queuedRecall: proof, tmux: cancelled ? null : { windowId: '@1', paneId: '%1', socketPath: '/tmp/tmux/fixture', dead: false, phase } },
    }] }),
    postWorkerAction: async (_worker, _action, request) => { posts++; assert.equal(request.queuedRecallOnly, true); assert.equal(request.socketPath, '/tmp/tmux/fixture'); cancelled = true;
      proof = { phase: 'completed', operationId: request.operationId, commandId: 'command', workerId: 'worker', projectId: 'project', workflowId: 'plan', experimentIndex: 0 }; },
  };
  return { client, before: async socketPath => { assert.equal(socketPath, '/tmp/tmux/fixture'); writes++; }, changePhase: value => { phase = value; }, changeProof: value => { proof = value; cancelled = true; }, get writes() { return writes; }, get posts() { return posts; } };
}

test('queued recall requires capability and current queued state before intent or POST', async () => {
  let f = fixture(false);
  await assert.rejects(control.recallQueuedTask(f.client, plan, job, 'recall-1', f.before, () => {}), /QUEUED_RECALL_UNSUPPORTED/);
  assert.equal(f.writes, 0); assert.equal(f.posts, 0);
  f = fixture(); f.changePhase('running');
  await assert.rejects(control.recallQueuedTask(f.client, plan, job, 'recall-1', f.before, () => {}), /不在排队状态/);
  assert.equal(f.writes, 0); assert.equal(f.posts, 0);
});

test('queued recall saves intent before one POST and subsequently only observes', async () => {
  const f = fixture();
  assert.equal(await control.recallQueuedTask(f.client, plan, job, 'recall-1', f.before, () => {}), true);
  assert.equal(f.writes, 1); assert.equal(f.posts, 1);
  assert.equal(await control.observeQueuedRecall(f.client, plan, { ...job, recallRequested: true, recallOperationId: 'recall-1', recallSocketPath: '/tmp/tmux/fixture' }), true);
  assert.equal(f.posts, 1);
});

test('intent persistence failure or a changed project prevents POST', async () => {
  const f = fixture();
  await assert.rejects(control.recallQueuedTask(f.client, plan, job, 'recall-1', async () => { throw Error('disk'); }, () => {}), /disk/);
  assert.equal(f.posts, 0);
  let checks = 0;
  await assert.rejects(control.recallQueuedTask(f.client, plan, job, 'recall-2', f.before, () => { if (++checks === 2) throw Error('changed'); }), /changed/);
  assert.equal(f.posts, 0);
});

test('lost response keeps the original request and recheck only observes', async () => {
  const f = fixture(), send = f.client.postWorkerAction;
  f.client.postWorkerAction = async (...args) => { await send(...args); throw Error('lost response'); };
  await assert.rejects(control.recallQueuedTask(f.client, plan, job, 'recall-1', f.before, () => {}), /lost response/);
  assert.equal(f.posts, 1); assert.equal(await control.observeQueuedRecall(f.client, plan, { ...job, recallRequested: true, recallOperationId: 'recall-1', recallSocketPath: '/tmp/tmux/fixture' }), true); assert.equal(f.posts, 1);
});

test('submitted transfer can confirm the exact recall despite a lost POST response', async () => {
  const f = fixture(), send = f.client.postWorkerAction;
  f.client.postWorkerAction = async (...args) => {
    f.client.recallSubmitted = true;
    await send(...args);
    throw Error('lost transfer response');
  };
  assert.equal(await control.recallQueuedTask(f.client, plan, job, 'recall-1', f.before, () => {}), true);
  assert.equal(f.posts, 1);
});

test('recall identity retains its socket across queue serialization', () => {
  const native = { ...job, lifecycleProtocol: 2, command: 'echo ok', workingDirectory: '.', outputs: [], outputDir: 'work/a',
    recallRequested: true, recallOperationId: 'recall-1', recallSocketPath: '/tmp/tmux/fixture', recallWorkerBinding: 'worker-binding' };
  const input = { schemaVersion: 1, plans: [{ ...plan, resultPathPolicy: 'declared', jobs: [native] }] };
  const restored = queueApi.restoreFormalJobQueue(JSON.parse(queueApi.serializeDistributedQueue(input)));
  assert.equal(restored.plans[0].jobs[0].recallSocketPath, '/tmp/tmux/fixture');
  assert.equal(restored.plans[0].jobs[0].recallOperationId, 'recall-1');
  assert.equal(restored.plans[0].jobs[0].recallWorkerBinding, 'worker-binding');
});

test('ordinary cancellation and mismatched or incomplete recall proofs do not release the job', async () => {
  const f = fixture(), observedJob = { ...job, recallRequested: true, recallOperationId: 'recall-1', recallSocketPath: '/tmp/tmux/fixture' };
  const proof = { phase: 'completed', operationId: 'recall-1', commandId: 'command', workerId: 'worker', projectId: 'project', workflowId: 'plan', experimentIndex: 0 };
  for (const candidate of [undefined, { ...proof, operationId: 'other' }, { ...proof, commandId: 'other' },
    { ...proof, workerId: 'other' }, { ...proof, projectId: 'other' }, { ...proof, workflowId: 'other' },
    { ...proof, experimentIndex: 1 }, { ...proof, phase: 'pending' }]) {
    f.changeProof(candidate); assert.equal(await control.observeQueuedRecall(f.client, plan, observedJob), false);
  }
  assert.equal(f.posts, 0);
});

function hostFixture(jobs) {
  const methods = ['recallPlanToLocalQueueFromUi', 'processDistributedRecall'].map(name => legacyMethod(source, name + '('));
  const root = 'C:/project', projectId = queueApi.canonicalProjectId(root);
  const declared = jobs.map(job => job.lifecycleProtocol === 2 ? { command: 'echo job-' + job.index, ...job } : job);
  let stored = { plans: [{ id: 'plan', projectId, planFile: 'plans/a.yaml', jobs: declared }] }, posts = 0, observations = 0, current = true;
  const workerControl = {
    ...control,
    recallQueuedTask: async (_client, _plan, _job, _id, before, check) => { await before('/tmp/tmux/fixture'); check(); posts++; return true; },
    observeQueuedRecall: async () => { observations++; return true; },
  };
  const box = { workspaceRoot: () => root, DistributedPlanQueue: { ...queueApi },
    PulledTaskControl: workerControl, vscode: { window: { showWarningMessage: async () => '确认召回', showInformationMessage: () => {} } }, makeOpId: () => 'recall-1' };
  vm.createContext(box);
  vm.runInContext(ts.transpileModule(`class Host { ${methods.join('\n')} } this.Host=Host;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, box);
  const host = new box.Host();
  Object.assign(host, { client: {}, captureProjectContext: () => ({ root }), projectContextIsCurrent: () => current,
    workerActionTargets: () => [{ id: 'w', host: 'server', port: 22, user: 'u', project_dir: '/project', local_agent_url: 'http://localhost' }],
    distributedRecallInFlight: new Set(), distributedQueueGeneration: 0,
    loadDistributedQueue: async () => structuredClone(stored), saveDistributedQueue: async (_root, next, options) => {
      options?.recallAssertCurrent?.();
      stored = structuredClone(options?.mutateLatest ? options.mutateLatest(structuredClone(stored)) : next);
    }, postState() {} });
  return { host, box, workerControl, get stored() { return stored; }, set stored(value) { stored = value; }, get posts() { return posts; }, get observations() { return observations; }, changeProject: () => { current = false; } };
}

test('transfer rolls back only its own definitely unsent recall under the queue lease', async () => {
  for (const mode of ['disconnected', 'binding changed', 'other intent', 'lost response']) {
    const f = hostFixture([{ lifecycleProtocol: 2, index: 0, status: 'queued', workerId: 'w', commandId: 'command' }]);
    const source = fixture(), save = f.host.saveDistributedQueue;
    let disconnected = false, posts = 0;
    Object.assign(f.workerControl, control);
    const client = {
      get recallSubmitted() { return posts > 0; },
      getWorkerTasks: async () => {
        const snapshot = await source.client.getWorkerTasks();
        Object.assign(snapshot.tasks[0].observation, { projectId: f.stored.plans[0].projectId, workerId: 'w' });
        return snapshot;
      },
      async postWorkerAction() {
        if (mode === 'binding changed') throw Error(mode);
        posts++; throw Error('lost response');
      },
    };
    f.host.saveDistributedQueue = async (...args) => {
      await save(...args);
      if (args[2].mutateLatest) return;
      const row = f.stored.plans[0].jobs[0];
      assert.equal(row.recallRequested, true);
      row.statusQueryError = 'concurrent observation';
      if (mode === 'other intent') row.recallOperationId = 'other';
      disconnected = mode === 'disconnected' || mode === 'other intent';
    };
    const invoke = () => f.host.recallPlanToLocalQueueFromUi({
      planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 0, expectedWorkerId: 'w', expectedCommandId: 'command',
      _recallClient: client, _assertMcpPermission: () => { if (disconnected) throw Error(mode); },
    }, true);
    await assert.rejects(invoke(), error => error.message === mode);
    const row = f.stored.plans[0].jobs[0];
    assert.equal(row.statusQueryError, 'concurrent observation');
    assert.equal(row.commandId, 'command');
    assert.equal(posts, mode === 'lost response' ? 1 : 0);
    if (mode === 'other intent' || mode === 'lost response') {
      assert.equal(row.recallRequested, true);
      assert.equal(row.recallOperationId, mode === 'other intent' ? 'other' : 'recall-1');
    } else {
      for (const field of ['localQueueOnly', 'recallRequested', 'recallOperationId', 'recallWorkerBinding', 'recallSocketPath'])
        assert.equal(row[field], undefined);
    }
  }
});

test('bulk recall preserves running, completed and unknown siblings', async () => {
  const rows = ['queued', 'running', 'completed', 'unknown'].map((status, index) => ({ lifecycleProtocol: 2, index, status,
    workerId: 'w', commandId: 'c' + index, ...(status === 'completed' ? { completionState: 'verified' } : {}) }));
  const f = hostFixture(rows);
  const siblings = structuredClone(f.stored.plans[0].jobs.slice(1));
  await f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml' });
  assert.equal(f.posts, 1); assert.equal(f.stored.plans[0].jobs[0].status, 'pending');
  assert.deepEqual(f.stored.plans[0].jobs.slice(1), siblings);
});

test('local pending jobs remain local in mixed and local-only selections', async () => {
  for (const jobs of [
    [{ lifecycleProtocol: 2, index: 0, status: 'pending' }],
    [{ lifecycleProtocol: 2, index: 0, status: 'pending' }, { lifecycleProtocol: 2, index: 1, status: 'queued', workerId: 'w', commandId: 'remote' }],
  ]) {
    const f = hostFixture(jobs);
    await f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml' });
    assert.equal(f.stored.plans[0].jobs[0].localQueueOnly, true);
    assert.equal(f.posts, jobs.length - 1);
  }
});

test('bulk confirmation separates remote recall, observation and local scheduling before any write', async () => {
  const f = hostFixture([
    { lifecycleProtocol: 2, index: 2, status: 'queued', workerId: 'w', commandId: 'remote-two' },
    { lifecycleProtocol: 2, index: 7, status: 'unknown', workerId: 'w', commandId: 'remote-seven', recallRequested: true, recallOperationId: 'prior' },
    { lifecycleProtocol: 2, index: 9, status: 'pending' },
    { lifecycleProtocol: 2, index: 11, status: 'running', workerId: 'w', commandId: 'untouched' },
  ]);
  const before = structuredClone(f.stored);
  f.box.vscode.window.showWarningMessage = async (_message, { modal, detail }, action) => {
    assert.equal(modal, true);
    assert.equal(action, '确认召回');
    assert.match(detail, /C:\/project\nPLAN：plans\/a\.yaml · plan/);
    assert.match(detail, /远端排队 1 个.*已有召回请求 1 个.*不重复发送/);
    assert.match(detail, /本机待派 1 个.*本机调度.*任务索引：9/);
    assert.match(detail, /先保存本机调度标记.*远端召回失败不会撤销/);
    assert.match(detail, /Worker：w · u@server:22 · \/project/);
    assert.match(detail, /任务索引：2 · 原 commandId：remote-two/);
    assert.match(detail, /任务索引：7 · 原 commandId：remote-seven · 仅核实 prior/);
    assert.doesNotMatch(detail, /untouched/);
    return undefined;
  };
  f.host.saveDistributedQueue = async () => assert.fail('cancelled bulk recall wrote to the queue');
  assert.equal((await f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml' })).status, 'cancelled');
  assert.equal(f.posts, 0);
  assert.equal(f.observations, 0);
  assert.deepEqual(f.stored, before);
});

test('bulk approval cannot include newly added jobs or a replacement at the same pending index', async () => {
  const pending = { lifecycleProtocol: 2, index: 3, status: 'pending', nextCommandId: 'reserved' };
  const remote = { lifecycleProtocol: 2, index: 5, status: 'queued', workerId: 'w', commandId: 'remote' };
  const request = { planId: 'plan', planFile: 'plans/a.yaml' };
  const f = hostFixture([pending, remote]);
  f.box.vscode.window.showWarningMessage = async () => {
    f.stored.plans[0].jobs.push({ ...pending, command: 'added', index: 9, nextCommandId: 'new' },
      { ...remote, command: 'added', index: 11, commandId: 'new-remote' });
    return '确认召回';
  };
  await f.host.recallPlanToLocalQueueFromUi(request);
  assert.equal(f.posts, 1);
  assert.equal(f.stored.plans[0].jobs[0].localQueueOnly, true);
  assert.equal(f.stored.plans[0].jobs[2].localQueueOnly, undefined);
  assert.equal(f.stored.plans[0].jobs[3].commandId, 'new-remote');
  for (const patch of [{ nextCommandId: 'other' }, { command: 'changed' }, { manualDispatch: { stage: 'preparing', workerId: 'w' } }]) {
    const changed = hostFixture([pending, remote]);
    changed.box.vscode.window.showWarningMessage = async () => {
      Object.assign(changed.stored.plans[0].jobs[0], patch);
      return '确认召回';
    };
    await assert.rejects(changed.host.recallPlanToLocalQueueFromUi(request), /本机排队任务身份已变化/);
    assert.equal(changed.stored.plans[0].jobs[0].localQueueOnly, undefined);
    assert.equal(changed.posts, 0);
  }
});

test('a concurrent recall is not adopted by a different confirmation for the same command', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 5, status: 'queued', workerId: 'w', commandId: 'remote' }]);
  f.box.vscode.window.showWarningMessage = async () => {
    Object.assign(f.stored.plans[0].jobs[0], { recallRequested: true, recallOperationId: 'concurrent' });
    return '确认召回';
  };
  await assert.rejects(f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml' }), /原召回请求身份已变化/);
  assert.equal(f.posts, 0);
  assert.equal(f.observations, 0);
  assert.equal(f.stored.plans[0].jobs[0].recallOperationId, 'concurrent');
});

test('MCP recall and background recovery share one leased reservation without overwriting another job', async () => {
  const jobs = [{ lifecycleProtocol: 2, index: 3, status: 'queued', workerId: 'w', commandId: 'original', outputDir: 'work/a', resultPathPolicy: 'declared' },
    { lifecycleProtocol: 2, index: 4, status: 'pending' }];
  const f = hostFixture(jobs);
  f.stored.plans[0].resultPathPolicy = 'declared';
  f.box.DistributedPlanQueue.distributedQueuePath = () => 'queue.json';
  const methods = ['recallExactTaskFromUi', 'saveDistributedQueue'].map(name => legacyMethod(source, name + '('));
  const provider = vm.runInContext(ts.transpileModule(`class Provider { ${methods.join('\n')} }; Provider.prototype;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, f.box);
  const root = 'C:/project';
  const read = () => queueApi.setDistributedQueueBaseSignature(queueApi.restoreFormalJobQueue(JSON.parse(disk)), queueApi.distributedQueueDiskSignature(disk));
  let disk, writes, recovering, reserved;
  Object.assign(f.box, { path, stringField: (row, key) => row[key], mcpInvocation: { getStore: () => undefined },
    fs: { readFile: async () => disk, mkdir: async () => {} },
    atomicWriteText: async (_file, serialized, options) => { await options.beforeRename(); writes++; disk = serialized; } });
  Object.assign(f.host, { context: { globalStorageUri: { fsPath: root } }, distributedQueueWritePromise: Promise.resolve(),
    loadDistributedQueue: async () => {
      const queue = read(), target = queue.plans[0].jobs[0];
      if (target.commandId && !target.recallRequested) target.status = 'queued';
      return queue;
    }, declaredTaskCompletionMessages: () => [],
    withQueueWriteResource: async (_root, work) => work(),
    saveDistributedQueue: async (...args) => {
      if (writes === 1 && !recovering) {
        recovering = true;
        const latest = read();
        latest.plans[0].jobs[1].nextCommandId = 'other-reservation';
        disk = queueApi.serializeDistributedQueue(latest);
        await f.host.processDistributedRecall(root, 'plan', 3, 0);
        reserved = read().plans[0].jobs[0].nextCommandId;
      }
      return provider.saveDistributedQueue.call(f.host, ...args);
    } });
  for (const transfer of [false, true]) {
    disk = queueApi.serializeDistributedQueue({ ...f.stored, schemaVersion: 1 });
    writes = 0; recovering = false; reserved = undefined;
    const result = transfer
      ? await f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 3, expectedWorkerId: 'w', expectedCommandId: 'original' }, true)
      : await provider.recallExactTaskFromUi.call(f.host, { planId: 'plan', jobIndex: 3, workerId: 'w', commandId: 'original' });
    assert.equal(result.status, 'completed');
    const [pending, other] = read().plans[0].jobs;
    assert.equal(pending.status, 'pending');
    assert.equal(pending.history.length, 1);
    assert.equal(pending.history[0].queuedRecall.operationId, 'recall-1');
    assert.equal(pending.history[0].queuedRecall.nextCommandId, reserved);
    assert.ok(reserved && reserved !== 'original');
    assert.equal(pending.nextCommandId, reserved);
    if (transfer) assert.equal(result.nextCommandId, reserved);
    assert.equal(other.nextCommandId, 'other-reservation');
    assert.equal(writes, 2);
  }
  assert.equal(f.posts, 2);
  assert.equal(f.observations, 2);
});

test('recall settlement rejects replaced intentions, unbound pending rows and changed reservations', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 0, status: 'queued', workerId: 'w', commandId: 'old', outputDir: 'work/a' }]);
  const original = structuredClone(f.stored);
  const save = f.host.saveDistributedQueue;
  const request = { planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 0, expectedCommandId: 'old', expectedWorkerId: 'w' };
  for (const patch of [
    row => { row.commandId = 'different'; }, row => { row.workerId = 'elsewhere'; },
    row => { row.recallOperationId = 'other'; }, row => { row.recallSocketPath = '/other'; },
    row => { row.recallWorkerBinding = 'other'; }, row => { row.stopIntent = {}; },
    row => { row.status = 'running'; }, row => { row.completionState = 'verified'; },
    row => { row.command = 'changed'; }, row => { row.outputDir = 'different'; },
    row => { row.nextCommandId = 'new'; },
  ]) {
    f.stored = structuredClone(original);
    let changed;
    f.host.saveDistributedQueue = async (...args) => {
      if (args[2]?.mutateLatest) {
        patch(f.stored.plans[0].jobs[0]);
        changed = structuredClone(f.stored);
      }
      return save(...args);
    };
    const posts = f.posts;
    await assert.rejects(f.host.recallPlanToLocalQueueFromUi(request, true), /召回.*变化/);
    assert.equal(f.posts, posts + 1);
    assert.deepEqual(f.stored, changed);
  }
  for (const patch of [
    row => { delete row.history[0].queuedRecall; }, row => { row.history[0].commandId = 'other'; },
    row => { row.history[0].queuedRecall.operationId = 'other'; }, row => { row.history[0].queuedRecall.socketPath = '/other'; },
    row => { row.history[0].queuedRecall.workerBinding = 'other'; }, row => { row.nextCommandId = 'a'.repeat(32); },
    row => { row.manualDispatch = { stage: 'preparing' }; }, row => { row.localQueueOnly = false; },
  ]) {
    f.stored = structuredClone(original);
    let changed;
    f.host.saveDistributedQueue = async (...args) => {
      if (args[2]?.mutateLatest && !changed) {
        f.host.saveDistributedQueue = save;
        await f.host.processDistributedRecall('C:/project', 'plan', 0, 0);
        patch(f.stored.plans[0].jobs[0]);
        changed = structuredClone(f.stored);
      }
      return save(...args);
    };
    const posts = f.posts;
    await assert.rejects(f.host.recallPlanToLocalQueueFromUi(request, true), /与原召回请求不匹配/);
    assert.equal(f.posts, posts + 1);
    assert.deepEqual(f.stored, changed);
  }
});

test('mixed old and native queues process eligible native jobs and report the old limit', async () => {
  const f = hostFixture([{ index: 0, status: 'queued', workerId: 'legacy', commandId: 'old' },
    { lifecycleProtocol: 2, index: 1, status: 'queued', workerId: 'w', commandId: 'new' }]);
  let notice = '';
  f.box.vscode.window.showInformationMessage = value => { notice = value; };
  await f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml' });
  assert.equal(f.posts, 1); assert.equal(f.stored.plans[0].jobs[0].commandId, 'old');
  assert.equal(f.stored.plans[0].jobs[1].status, 'pending'); assert.match(notice, /旧协议任务未召回/);
});

test('changed job during confirmation causes no intent or POST', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 0, status: 'queued', workerId: 'w', commandId: 'old' }]);
  f.box.vscode.window.showWarningMessage = async () => { f.stored.plans[0].jobs[0].commandId = 'new'; return '确认召回'; };
  await assert.rejects(f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml' }), /任务身份已变化/);
  assert.equal(f.posts, 0); assert.equal(f.stored.plans[0].jobs[0].recallRequested, undefined);
});

test('changed Worker during confirmation causes no intent or POST', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 0, status: 'queued', workerId: 'w', commandId: 'old' }]);
  let host = 'server';
  f.host.workerActionTargets = () => [{ id: 'w', host, port: 22, user: 'u', project_dir: '/project', local_agent_url: 'http://localhost' }];
  f.box.vscode.window.showWarningMessage = async () => { host = 'other'; return '确认召回'; };
  await assert.rejects(f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml' }), /Worker 目标已变化/);
  assert.equal(f.posts, 0); assert.equal(f.stored.plans[0].jobs[0].recallRequested, undefined);
});

test('a copied queue cannot recall the source project command through a matching Worker', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 7, status: 'queued', workerId: 'w', commandId: 'source-command' }]);
  f.stored.plans[0].projectId = queueApi.canonicalProjectId('C:/other-project');
  const before = structuredClone(f.stored);
  await assert.rejects(f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 7,
    expectedWorkerId: 'w', expectedCommandId: 'source-command' }), /项目|身份|PROJECT|IDENTITY/);
  assert.equal(f.posts, 0);
  assert.equal(f.observations, 0);
  assert.deepEqual(f.stored, before);
});

test('a restored declared branch job requires fresh queued evidence before offering recall', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 7, status: 'queued', workerId: 'w', commandId: 'source-command',
    outputDir: 'work/a', workingDirectory: '.', outputs: [] }]);
  f.stored.schemaVersion = 1;
  f.stored.plans[0].resultPathPolicy = 'declared';
  let sourceQueue = queueApi.serializeDistributedQueue(f.stored);
  const load = () => queueApi.restoreFormalJobQueue(JSON.parse(sourceQueue));
  assert.equal(load().plans[0].jobs[0].status, 'unknown');
  let reads = 0, prompts = 0, phase = 'queued', proof;
  const requests = [];
  const root = 'C:/project', projectId = f.stored.plans[0].projectId;
  const client = { disconnect() {}, async getWorkerTasks(workerId, request) {
    reads++;
    assert.equal(workerId, 'w');
    assert.equal(request.executionOnly, true);
    assert.equal(request.queries.length, 1);
    const target = request.queries[0];
    assert.deepEqual([target.projectId, target.workflowId, target.experimentIndex, target.commandId], [projectId, 'plan', 7, 'source-command']);
    return { queryComplete: true, socketPath: '/tmp/tmux/fixture', capabilities: { taskLifecycle: 2, queuedRecallExact: 1 },
      tasks: [{ ...target, status: phase, observation: { ...target, observedAt: new Date().toISOString(),
        executionContract: 'declared-command-v1', observedManagedWindow: !proof, cancelled: Boolean(proof), queuedRecall: proof,
        tmux: proof ? null : { windowId: '@1', paneId: '%1', socketPath: '/tmp/tmux/fixture', dead: false, phase } } }] };
  }, async postWorkerAction(workerId, action, target) {
    assert.equal(workerId, 'w');
    assert.equal(action, 'stop-worker-task');
    assert.equal(target.queuedRecallOnly, true);
    assert.equal(target.targetCommandId, 'source-command');
    assert.equal(target.socketPath, '/tmp/tmux/fixture');
    assert.equal(load().plans[0].jobs[0].recallOperationId, target.operationId);
    requests.push(target);
    proof = { ...target, phase: 'completed' };
  } };
  const branch = { root, client, assertCurrent() {}, assertScopeCurrent() {}, targets: f.host.workerActionTargets() };
  Object.assign(f.host, { assertBranchDispatchRoot: value => value, openBranchExecutionScope: async () => ({ ...branch }),
    branchManualInFlight: new Map(), branchQueueRounds: new Map(),
    bindBranchSshRound: async () => {}, loadBranchQueueForMutation: load,
    saveBranchQueue: async (_scope, queue, opts) => {
      opts.recallAssertCurrent();
      sourceQueue = queueApi.serializeDistributedQueue(opts.mutateLatest ? opts.mutateLatest(load()) : queue);
    },
    branchCodeSyncTargets: () => [{ id: 'w', remotePath: '/project', sshBinding: { alias: 'server', hostname: 'server', user: 'u', port: 22 } }] });
  Object.assign(f.box, { stringField: (row, key) => row[key], mcpInvocation: { getStore: () => undefined },
    canonicalComparablePath: value => value, UiCommandCancelled: Error, SshTransportIdentity_1: { assertOpenSshBinding: async () => {} } });
  Object.assign(f.workerControl, control);
  f.box.vscode.window.showWarningMessage = async () => { prompts++; return undefined; };
  const recall = legacyMethod(source, 'recallBranchTaskFromUi(');
  const method = vm.runInContext(ts.transpileModule(`class Branch { ${recall} }; Branch.prototype.recallBranchTaskFromUi;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, f.box);
  const recallOnce = () => method.call(f.host, { branchRoot: root, workflowId: 'plan', workerId: 'w', jobIndex: 7, commandId: 'source-command' });
  await assert.rejects(recallOnce(), /已取消召回/);
  assert.equal(reads, 1);
  assert.equal(prompts, 1);
  assert.equal(requests.length, 0);
  phase = 'running';
  await assert.rejects(recallOnce(), /没有可召回/);
  assert.equal(prompts, 1);
  phase = 'queued';
  f.box.vscode.window.showWarningMessage = async () => { phase = 'running'; return '确认召回'; };
  await assert.rejects(recallOnce(), /不在排队状态/);
  assert.equal(requests.length, 0);
  assert.equal(load().plans[0].jobs[0].recallRequested, undefined);
  phase = 'queued';
  f.box.vscode.window.showWarningMessage = async () => '确认召回';
  const result = await recallOnce();
  assert.equal(requests.length, 1);
  assert.equal(result.status, 'completed');
  assert.equal(load().plans[0].jobs[0].status, 'pending');
  assert.ok(result.nextCommandId && result.nextCommandId !== 'source-command');
  assert.equal(result.nextCommandId, load().plans[0].jobs[0].nextCommandId);
});

test('the single-job panel payload includes the displayed Worker, command and prior recall ID', () => {
  const panel = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const eligible = panel.indexOf('function canRecallJob('), eligibleEnd = panel.indexOf('function distributedJobIsActive(', eligible);
  const start = panel.indexOf('const recallButton ='), end = panel.indexOf('const transferButton =', start);
  const click = panel.indexOf('if (button.dataset.jobIndex !== undefined) payload.jobIndex'), stop = panel.indexOf('if (command === "retryDistributedJob")', click);
  assert.ok(start >= 0 && end > start && click >= 0 && stop > click);
  assert.ok(eligible >= 0 && eligibleEnd > eligible);
  const render = new Function('job', 'manualPlan', 'group', 'status', 'escAttr', panel.slice(eligible, eligibleEnd) + panel.slice(start, end) + 'return recallButton;');
  const payloadFor = new Function('button', 'command', 'payload', panel.slice(click, stop) + 'return payload;');
  const job = { index: 7, lifecycleProtocol: 2, status: 'unknown', workerId: 'w', commandId: 'original', recallRequested: true, recallOperationId: 'recall-1' };
  const html = render(job, 'plan', { planFile: 'plans/a.yaml' }, 'unknown', String);
  const dataset = Object.fromEntries([...html.matchAll(/data-([a-z-]+)="([^"]*)"/g)]
    .map(([, name, value]) => [name.replace(/-([a-z])/g, (_match, c) => c.toUpperCase()), value]));
  assert.deepEqual(payloadFor({ dataset }, dataset.command, {}), {
    jobIndex: 7, expectedWorkerId: 'w', expectedCommandId: 'original', expectedRecallId: 'recall-1',
  });
  assert.deepEqual(payloadFor({ dataset: {} }, 'recallPlanToLocalQueue', {}), {});
  assert.equal(render({ ...job, commandId: '' }, 'plan', {}, 'queued', String), '');
});

test('a cancelled native recall is reported as cancelled by the panel without a queue write', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 7, status: 'queued', workerId: 'w', commandId: 'source-command' }]);
  const before = structuredClone(f.stored), statuses = [];
  const methods = ['handleMessageCore', 'withUiCommandStatus'].map(name => legacyMethod(source, name + '('));
  Object.assign(f.box, { RETIRED_GIT_COMMANDS: new Set(), PLAN_SUBMISSION_COMMANDS: new Set(), booleanField: () => false,
    localCommandReleasesAfterTrigger: () => false, OperationOutcome_1: { operationOutcomeFor: (_error, status) => status },
    isUiCommandRemotePending: () => false, isUiCommandCancelled: error => error.name === 'UiCommandCancelled',
    errorMessage: error => error.message, actionErrorSuggestion: () => '' });
  const panel = vm.runInContext(ts.transpileModule(`class Panel { ${methods.join('\n')} }; Panel.prototype;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, f.box);
  let confirmations = 0;
  f.box.vscode.window.showWarningMessage = async () => { confirmations++; return undefined; };
  Object.assign(f.host, { extensionRuntimeVersionState: () => ({ reloadRequired: false }), beginSimpleSftpCapabilityLaunch() {},
    finishPlanSubmissionProgress() {}, recordActionError() {}, postUiCommandStatus: (_id, status) => statuses.push(status),
    saveDistributedQueue: async () => assert.fail('cancelled recall wrote the queue') });
  const command = 'recallPlanToLocalQueue';
  const message = { command, planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 7, expectedWorkerId: 'w', expectedCommandId: 'source-command' };
  for (const changed of [{ expectedWorkerId: '' }, { expectedCommandId: '' }, { expectedWorkerId: 'other' }, { expectedCommandId: 'other' },
    { expectedRecallId: 'lost-original-request' }])
    await assert.rejects(panel.handleMessageCore.call(f.host, { ...message, ...changed }, command), /身份/);
  assert.equal(confirmations, 0);
  await panel.withUiCommandStatus.call(f.host, 'click', command, message,
    () => panel.handleMessageCore.call(f.host, message, command));
  assert.equal(confirmations, 1);
  assert.equal(f.posts, 0);
  assert.deepEqual(f.stored, before);
  assert.deepEqual(statuses, ['running', 'cancelled']);
});

test('existing unknown recall only observes its original request', async () => {
  const binding = JSON.stringify([['w', 'server', 22, 'u', '/project', 'http://localhost']]);
  const f = hostFixture([{ lifecycleProtocol: 2, index: 0, status: 'unknown', workerId: 'w', commandId: 'old', recallRequested: true, recallOperationId: 'original', recallWorkerBinding: binding, recallSocketPath: '/tmp/tmux/fixture' }]);
  await f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 0 });
  assert.equal(f.posts, 0); assert.equal(f.observations, 1); assert.equal(f.stored.plans[0].jobs[0].status, 'pending');
});

test('old unknown recall without a target binding stays unresolved', async () => {
  const f = hostFixture([{ lifecycleProtocol: 2, index: 0, status: 'unknown', workerId: 'w', commandId: 'old', recallRequested: true, recallOperationId: 'original' }]);
  await assert.rejects(f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 0 }), /目标无法核实/);
  await f.host.processDistributedRecall('C:/project', 'plan', 0, 0);
  assert.equal(f.posts, 0); assert.equal(f.observations, 0); assert.equal(f.stored.plans[0].jobs[0].recallOperationId, 'original');
});

test('background recovery observes without another POST and preserves verified completion', async () => {
  const binding = JSON.stringify([['w', 'server', 22, 'u', '/project', 'http://localhost']]);
  const rows = [{ lifecycleProtocol: 2, index: 0, status: 'unknown', workerId: 'w', commandId: 'old', recallRequested: true, recallOperationId: 'original', recallWorkerBinding: binding, recallSocketPath: '/tmp/tmux/fixture' }];
  const f = hostFixture(rows);
  f.workerControl.observeQueuedRecall = async () => false;
  await f.host.processDistributedRecall('C:/project', 'plan', 0, 0);
  assert.equal(f.posts, 0); assert.equal(f.stored.plans[0].jobs[0].recallOperationId, 'original');
  f.workerControl.observeQueuedRecall = async () => { throw Error('query failed'); };
  await assert.rejects(f.host.processDistributedRecall('C:/project', 'plan', 0, 0), /query failed/);
  assert.equal(f.host.distributedRecallInFlight.size, 0); assert.equal(f.posts, 0);
  f.stored.plans[0].jobs[0].status = 'completed'; f.stored.plans[0].jobs[0].completionState = 'verified';
  f.workerControl.observeQueuedRecall = async () => { throw Error('must not observe'); };
  await f.host.processDistributedRecall('C:/project', 'plan', 0, 0);
  assert.equal(f.stored.plans[0].jobs[0].completionState, 'verified'); assert.equal(f.posts, 0);
});

test('background recall does not settle after the original Plan identity changes', async () => {
  const binding = JSON.stringify([['w', 'server', 22, 'u', '/project', 'http://localhost']]);
  for (const field of ['planFile', 'projectId']) {
    const f = hostFixture([{ lifecycleProtocol: 2, index: 0, status: 'unknown', workerId: 'w', commandId: 'old', recallRequested: true, recallOperationId: 'original', recallWorkerBinding: binding, recallSocketPath: '/tmp/tmux/fixture' }]);
    f.workerControl.observeQueuedRecall = async () => { f.stored.plans[0][field] = 'changed'; return true; };
    await f.host.processDistributedRecall('C:/project', 'plan', 0, 0);
    assert.equal(f.stored.plans[0].jobs[0].commandId, 'old'); assert.equal(f.stored.plans[0].jobs[0].recallRequested, true); assert.equal(f.posts, 0);
  }
});

test('the original recall identity and target survive queue serialization', () => {
  const job = { lifecycleProtocol: 2, resultPathPolicy: 'declared', index: 0, status: 'unknown',
    workerId: 'w', commandId: 'c', recallRequested: true, recallOperationId: 'original', recallWorkerBinding: 'target' };
  const queue = { schemaVersion: 1, plans: [{ id: 'p', projectId: 'project', resultPathPolicy: 'declared', jobs: [job] }] };
  const restored = queueApi.restoreFormalJobQueue(JSON.parse(queueApi.serializeDistributedQueue(queue))).plans[0].jobs[0];
  assert.equal(restored.recallRequested, true); assert.equal(restored.recallOperationId, 'original');
  assert.equal(restored.recallWorkerBinding, 'target'); assert.equal(restored.commandId, 'c');
});

test('legacy queued requests are not sent or repeated', async () => {
  const f = hostFixture([{ index: 0, status: 'queued', workerId: 'w', commandId: 'old' }]);
  await assert.rejects(f.host.recallPlanToLocalQueueFromUi({ planId: 'plan', planFile: 'plans/a.yaml', jobIndex: 0 }), /旧协议任务不支持/);
  assert.equal(f.posts, 0); assert.equal(f.stored.plans[0].jobs[0].recallRequested, undefined);
  Object.assign(f.stored.plans[0].jobs[0], { status: 'unknown', recallRequested: true, recallOperationId: 'old-request' });
  Object.assign(f.box.DistributedPlanQueue, { hasFreshDurableSnapshot: () => true, remoteTaskMatchesJob: () => true,
    historicalRecallTaskMatchesJob: () => false, isExactQueuedReleaseProof: () => false });
  f.host.readWorkerTaskSnapshot = async () => ({ capabilities: { queuedJobRecall: true }, tasks: [{ status: 'queued' }] });
  await f.host.processDistributedRecall('C:/project', 'plan', 0, 0);
  assert.equal(f.posts, 0); assert.equal(f.stored.plans[0].jobs[0].recallOperationId, 'old-request');
  assert.equal(f.stored.plans[0].jobs[0].recallRequested, true);
});
