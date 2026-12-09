const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { allocateResearchCards, researchScheduledRow, previewResearchCommand, submitResearchSchedule } = require('../../src/features/ResearchScheduling.ts');

const card = (workerId, gpuId, gpuUuid, freeMb = 16000) => ({ machine: workerId, workerId, gpuId, gpuUuid, freeMb });
const item = (id, priority, overrides = {}) => ({ id, nodeId: id, planFile: 'plan.yaml', index: 0, priority, minMemoryMb: 8000, cardCount: 1, state: 'pending', ...overrides });

test('seed zero is explicit; physical GPU identities cannot be allocated twice', () => {
  const node = { codeBinding: {}, selections: [{ planFile: 'plan.yaml', index: 0, parameters: { seed: 0 } }] };
  assert.equal(researchScheduledRow(node, item('a', 1), undefined).missing, '尚未选择本轮 seed');
  assert.equal(researchScheduledRow(node, item('a', 1), 0).missing, undefined);
  assert.ok(researchScheduledRow(node, item('a', 1), 1).missing);
  const fixed = { codeBinding: {}, selections: [{ planFile: 'plan.yaml', index: 0, parameters: { rate: 1 } }] };
  assert.equal(researchScheduledRow(fixed, item('a', 1), 0, 'python train.py --seed 0').missing, undefined);
  assert.ok(researchScheduledRow(fixed, item('a', 1), 0, 'python train.py').missing);
  const allocated = allocateResearchCards([
    { ...item('a', 2), cards: [card('w1', '0', 'GPU-A')] },
    { ...item('b', 1), cards: [card('alias', '0', 'GPU-A'), card('w2', '0', 'GPU-B')] },
    { ...item('c', 0), cards: [card('unknown', '0', undefined)] },
  ]);
  assert.equal(allocated[0].cards[0].gpuUuid, 'GPU-A'); assert.equal(allocated[1].cards[0].gpuUuid, 'GPU-B');
  assert.equal(allocated[2].cards.length, 1);
  const split = allocateResearchCards([{ ...item('two', 1), cardCount: 2, cards: [card('w1', '0', 'GPU-A'), card('w2', '0', 'GPU-B')] }]);
  assert.equal(split[0].cards.length, 0);
  const together = allocateResearchCards([{ ...item('two', 1), cardCount: 2, cards: [card('w1', '0', 'GPU-A'), card('w1', '1', 'GPU-B')] }]);
  assert.deepEqual(together[0].cards.map(value => value.gpuId), ['0', '1']);
  const command = previewResearchCommand('command: python train.py --seed {matrix.seed}\nworking_dir: .\noutput_dir: runs/{matrix.seed}\n', { seed: 0 });
  assert.equal(command.working_dir, '.');
  assert.equal(command.command, 'python train.py --seed 0'); assert.equal(command.output_dir, 'runs/0');
});

test('batch cancellation writes nothing, and a repeat reconciles without submitting again', async () => {
  const a = item('a', 3), b = item('b', 2), schedule = { seed: 0, budget: 1, items: [a, b] }, states = new Map(), writes = [];
  const ports = { inspect: async item => ({ preview: { item, cards: [card(item.id, item.id, 'GPU-' + item.id)] } }),
    confirm: async () => false, transition: async (item, from, to, id) => { writes.push([item.id, from, to]); states.set(item.id, { status: to, requestId: id }); },
    submit: async preview => ({ status: 'queued', operationId: 'op-' + preview.item.id, workflowId: 'wf-' + preview.item.id }),
    reconcile: async item => ({ status: states.get(item.id)?.status || 'unknown' }) };
  const cancelled = await submitResearchSchedule('round', schedule, ports); assert.equal(cancelled.cancelled, true); assert.equal(writes.length, 0);
  ports.confirm = async () => true;
  const first = await submitResearchSchedule('round', schedule, ports); assert.equal(first.results.find(row => row.itemId === 'a').workflowId, 'wf-a');
  assert.equal(first.results.find(row => row.itemId === 'b').status, 'budget'); assert.equal(writes.length, 2);
  const retry = await submitResearchSchedule('round', { ...schedule, items: [{ ...a, state: 'queued', requestId: states.get('a').requestId }, b] }, ports);
  assert.equal(retry.results.find(row => row.itemId === 'a').reused, true); assert.equal(writes.length, 2);
});

test('a lost scheduling lease cannot mutate or repeat another request', async () => {
  const calls = [], request = item('a', 1), ports = { inspect: async () => ({ preview: { item: request, cards: [card('w', '0', 'GPU-A')] } }),
    confirm: async () => true, transition: async () => { calls.push('transition'); throw Error('changed'); },
    submit: async () => { calls.push('submit'); }, reconcile: async () => { calls.push('reconcile'); } };
  const result = await submitResearchSchedule('r', { seed: 0, budget: 1, items: [request] }, ports);
  assert.deepEqual(calls, ['transition']); assert.equal(result.results[0].status, 'unknown');
});
