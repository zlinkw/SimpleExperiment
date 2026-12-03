const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { researchTuningDraft, researchTuningPlan, researchTuningDifferences } = require('../../src/features/ResearchTuning.ts');

test('matches saved values by type, reports missing and ambiguous rows without spending the selection budget', () => {
  const target = (nodeId, rows) => ({ nodeId, planFile: 'plan.yaml', commit: nodeId, planRevision: 'r', rows: rows.map((parameters, index) => ({ index, identity: String(index), parameters })) });
  const targets = [target('a', [{ seed: 0, lr: 0.1 }, { seed: 0, lr: '0.1' }, { seed: 0, lr: 0.1 }]), target('b', [{ seed: 0, lr: 0.2 }])];
  const result = researchTuningDraft(targets, { seed: 0, fixed: { seed: 0 }, vary: { lr: [0.1, '0.1', 0.2] }, budget: 1 });
  assert.equal(result.find(row => row.nodeId === 'a' && row.condition.lr === 0.1).status, 'ambiguous');
  assert.equal(result.find(row => row.nodeId === 'a' && row.condition.lr === '0.1').rows[0].index, 1);
  assert.equal(result.find(row => row.nodeId === 'b' && row.condition.lr === 0.1).status, 'missing');
  assert.equal(result.find(row => row.nodeId === 'b' && row.condition.lr === 0.2).status, 'ready');
  assert.equal(researchTuningDraft([target('c', [{ seed: 9, lr: 0.1 }])], { seed: 9, fixed: { seed: 9 }, vary: { lr: [0.1] }, budget: 1 })[0].status, 'ready');
  assert.throws(() => researchTuningDraft(targets, { seed: 0, fixed: { seed: 1 }, vary: {}, budget: 1 }));
  assert.throws(() => researchTuningDraft(targets, { seed: 0, fixed: {}, vary: { lr: [null] }, budget: 1 }));
});

test('budget proposes only new runs and exposes unrequested cross-node differences', () => {
  const target = (nodeId, parameters) => ({ nodeId, planFile: 'p', commit: nodeId, planRevision: 'v', rows: [{ index: 0, identity: nodeId, parameters }] });
  const rows = researchTuningDraft([target('a', { lr: 0.1, batch: 8 }), target('b', { lr: 0.1, batch: 16 }), target('c', { lr: 0.1, batch: 16 })],
    { seed: 9, fixed: { seed: 9 }, vary: { lr: [0.1] }, budget: 1, perNodeBudget: { b: 0 } });
  rows[0].reusable = [{ runId: 'known' }];
  const plan = researchTuningPlan(rows, 1, { b: 0 });
  assert.equal(plan.reusable[0].nodeId, 'a'); assert.equal(plan.selected[0].nodeId, 'c'); assert.equal(plan.alternatives[0].nodeId, 'b');
  const diff = researchTuningDifferences(rows, ['seed', 'lr']);
  assert.equal(diff[0].dimensions[0].key, 'batch'); assert.deepEqual(diff[0].dimensions[0].values.map(row => row.value), [8, 16, 16]);
});
