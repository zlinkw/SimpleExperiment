const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
require('../_helpers/registerTsRequire');
const rounds = require('../../src/features/ResearchRounds.ts');

test('the round persists one explicit seed and only unsubmitted items can be reordered or paused', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b69-state-')), file = path.join(root, 'rounds.json'), project = 'project';
  fs.writeFileSync(path.join(root, 'plan.yaml'), 'command: train {matrix.seed}\nmatrix:\n  seed: [0, 1]\n', 'utf8');
  let state = await rounds.changeResearchRounds(file, project, { action: 'createRound', revision: 0, name: 'r' }, () => {}), roundId = state.rounds[0].id;
  state = await rounds.changeResearchRounds(file, project, { action: 'createNode', revision: state.revision, roundId, kind: 'baseline', name: 'base', baselineVersion: { root, commit: 'a'.repeat(40), branch: 'main', dirty: false } }, () => {});
  const nodeId = state.rounds[0].nodes[0].id;
  state = await rounds.changeResearchRounds(file, project, { action: 'selectRows', revision: state.revision, roundId, nodeId, planFile: 'plan.yaml', indices: [0, 1] }, () => {}, root);
  const a = { id: 'a', nodeId, planFile: 'plan.yaml', index: 0, priority: 2, minMemoryMb: 100, cardCount: 1, state: 'pending' };
  const b = { ...a, id: 'b', index: 1, priority: 1 };
  state = await rounds.changeResearchRounds(file, project, { action: 'schedule', revision: state.revision, roundId, seed: 0, budget: 2, items: [a, b] }, () => {});
  state = await rounds.changeResearchRounds(file, project, { action: 'scheduleTransition', revision: state.revision, roundId, itemId: 'a', expectedState: 'pending', state: 'submitting', requestId: 'req' }, () => {});
  state = await rounds.changeResearchRounds(file, project, { action: 'scheduleTransition', revision: state.revision, roundId, itemId: 'a', expectedState: 'submitting', state: 'queued', requestId: 'req' }, () => {});
  state = await rounds.changeResearchRounds(file, project, { action: 'schedule', revision: state.revision, roundId, seed: 0, budget: 1, items: [{ ...b, priority: 4, state: 'paused' }] }, () => {});
  const schedule = state.rounds[0].schedule;
  assert.equal(schedule.seed, 0); assert.equal(schedule.budget, 1); assert.equal(schedule.items.find(item => item.id === 'a').state, 'queued');
  assert.equal(schedule.items.find(item => item.id === 'b').state, 'paused');
  await assert.rejects(rounds.changeResearchRounds(file, project, { action: 'schedule', revision: state.revision, roundId, seed: 1, budget: 1, items: [b] }, () => {}), /seed/);
  await assert.rejects(rounds.changeResearchRounds(file, project, { action: 'schedule', revision: state.revision, roundId, seed: 0, budget: 1, items: [a, b] }, () => {}), /不可修改/);
});
