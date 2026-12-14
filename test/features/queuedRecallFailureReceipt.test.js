const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const previous = require.extensions['.ts'];
let observeQueuedRecall;
try {
  require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, file);
  ({ observeQueuedRecall } = require('../../src/features/PulledTaskControl.ts'));
} finally {
  if (previous) require.extensions['.ts'] = previous;
  else delete require.extensions['.ts'];
}

const plan = { id: 'plan', projectId: 'project', jobs: [{ index: 0 }] };
const job = { index: 0, workerId: 'worker', commandId: 'command', recallRequested: true,
  recallOperationId: 'recall-1', recallSocketPath: '/tmp/tmux/fixture' };
const receipt = { terminal: true, status: 'failed', latestType: 'operation_failed',
  operationId: job.recallOperationId, opId: job.recallOperationId,
  latestEvent: { type: 'operation_failed', operationId: job.recallOperationId, workerId: job.workerId,
    payload: { action: 'stop-worker-task', opId: job.recallOperationId, status: 'failed' } } };

function fixture({ completion = false, socketPath = job.recallSocketPath } = {}) {
  const calls = [];
  const client = {
    async getWorkerTasks(worker, request) {
      calls.push('task');
      assert.equal(worker, job.workerId);
      assert.equal(request.queries[0].socketPath, job.recallSocketPath);
      assert.equal(request.queries[0].recallOperationId, job.recallOperationId);
      return { queryComplete: true, socketPath, capabilities: { taskLifecycle: 2 }, tasks: [{ observation: {
        lifecycleProtocol: 2, commandId: job.commandId, projectId: plan.projectId, workerId: job.workerId,
        cancelled: completion, tmux: completion ? null : { socketPath },
        queuedRecall: completion ? { phase: 'completed', operationId: job.recallOperationId, commandId: job.commandId,
          projectId: plan.projectId, workerId: job.workerId, workflowId: plan.id, experimentIndex: job.index } : null,
      } }] };
    },
    async getWorkerOperation(worker, operation) {
      calls.push('receipt');
      assert.equal(worker, job.workerId);
      assert.equal(operation, job.recallOperationId);
      return receipt;
    },
    async postWorkerAction() { calls.push('post'); throw new Error('must not send a POST'); },
  };
  return { client, calls };
}

test('manual recheck reports the exact failed operation and does not release or resend it', async () => {
  const { client, calls } = fixture();
  const before = { ...job };
  await assert.rejects(observeQueuedRecall(client, plan, job, () => {}), /QUEUED_RECALL_ORIGINAL_FAILED/);
  assert.deepEqual(job, before);
  assert.deepEqual(calls, ['task', 'receipt']);
});

test('background recheck, or exact successful task proof, does not read a failure receipt', async () => {
  let f = fixture();
  assert.equal(await observeQueuedRecall(f.client, plan, job), false);
  assert.deepEqual(f.calls, ['task']);
  f = fixture({ completion: true });
  assert.equal(await observeQueuedRecall(f.client, plan, job, () => {}), true);
  assert.deepEqual(f.calls, ['task']);
});

test('missing, unreadable or mismatched receipts stay unknown', async () => {
  const { client, calls } = fixture();
  for (const variant of [undefined, { ...receipt, terminal: false }, { ...receipt, operationId: 'other' },
    { ...receipt, opId: 'other' }, { ...receipt, latestType: 'operation_progress' },
    { ...receipt, latestEvent: { ...receipt.latestEvent, workerId: 'other' } },
    { ...receipt, latestEvent: { ...receipt.latestEvent, operationId: 'other' } },
    { ...receipt, latestEvent: { ...receipt.latestEvent, payload: { ...receipt.latestEvent.payload, opId: 'other' } } },
    { ...receipt, latestEvent: { ...receipt.latestEvent, payload: { ...receipt.latestEvent.payload, action: 'other' } } }]) {
    client.getWorkerOperation = async () => variant;
    assert.equal(await observeQueuedRecall(client, plan, job, () => {}), false);
  }
  client.getWorkerOperation = async () => { throw new Error('transport unavailable'); };
  assert.equal(await observeQueuedRecall(client, plan, job, () => {}), false);
  client.getWorkerOperation = undefined;
  assert.equal(await observeQueuedRecall(client, plan, job, () => {}), false);
  assert.ok(calls.every(call => call === 'task'));
});

test('different socket or invalidated authorization stops before using a receipt', async () => {
  let f = fixture({ socketPath: '/tmp/other' });
  await assert.rejects(observeQueuedRecall(f.client, plan, job, () => {}), /TASK_SOCKET_IDENTITY_UNKNOWN/);
  assert.deepEqual(f.calls, ['task']);
  for (const [failAt, expected] of [[1, []], [2, ['task']], [3, ['task', 'receipt']]]) {
    f = fixture();
    let checks = 0;
    await assert.rejects(observeQueuedRecall(f.client, plan, job, () => {
      if (++checks === failAt) throw new Error('scope changed');
    }), /scope changed/);
    assert.deepEqual(f.calls, expected);
  }
});
