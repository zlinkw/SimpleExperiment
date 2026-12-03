const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
require('../_helpers/registerTsRequire');
const { readResearchRounds, changeResearchRounds } = require('../../src/features/ResearchRounds.ts');
const { readPlanMatrix } = require('../../src/mcp/query/Plans.ts');

test('new PLAN row identity retires only stale unsubmitted items and preserves queued history', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b70-state-')), planFile = 'plan.yaml', sha = 'a'.repeat(40), file = path.join(root, 'rounds.json');
  fs.writeFileSync(path.join(root, planFile), 'command: python train.py --seed {matrix.seed}\noutput_dir: runs\nmatrix:\n  seed: [0]\n  lr: [0.2]\n', 'utf8');
  const matrix = readPlanMatrix(path.join(root, planFile), true), current = matrix.typedCombinations[0], identity = matrix.identities[0], prior = { seed: 0, lr: 0.1 };
  const node = { id: 'n', kind: 'baseline', name: 'n', innovation: '', resultNote: '', evidenceLinks: [], sources: [], baselineId: 'n', baselineVersion: { root, commit: sha, branch: 'master', dirty: false }, codeBinding: { branchRoot: root, commit: sha, baselineCommit: sha, sources: [] }, selections: [{ planFile, index: 0, identity: 'old', parameters: prior }], runs: [{ id: 'run', branchRoot: root, planFile, commit: sha, planRevision: 'oldrev', indices: [0], selectedParameters: [{ index: 0, parameters: prior }], operationId: 'op', workflowId: 'wf', status: 'queued' }] };
  const item = (id, state, extra = {}) => ({ id, nodeId: 'n', planFile, index: 0, priority: 1, minMemoryMb: 0, cardCount: 1, state, ...extra });
  const queued = item('queued', 'queued', { requestId: 'run' });
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, project: root, revision: 0, rounds: [{ id: 'r', name: 'r', nodes: [node], schedule: { seed: 0, budget: 3, items: [queued, item('old-pending', 'pending'), item('old-excluded', 'excluded')] } }] }), 'utf8');
  const entry = { id: 'new', nodeId: 'n', branchRoot: root, commit: sha, planFile, index: 0, planRevision: 'newrev', identity, parameters: current, priority: 1, minMemoryMb: 0, cardCount: 1 };
  const state = await changeResearchRounds(file, root, { action: 'applyTuning', revision: 0, roundId: 'r', requestId: 'request', seed: 0, budget: 3, items: [entry], spec: { selected: ['new'] } }, () => {});
  const schedule = state.rounds[0].schedule;
  assert.deepEqual(schedule.items.find(row => row.id === 'queued'), queued);
  assert.equal(schedule.items.find(row => row.id === 'old-pending').state, 'excluded');
  assert.deepEqual(schedule.items.find(row => row.id === 'old-pending').rowSnapshot.parameters, prior);
  assert.equal(schedule.items.find(row => row.id === 'new').state, 'pending');
  assert.deepEqual(readResearchRounds(file, root).rounds[0].nodes[0].selections[0].parameters, current);
  await assert.rejects(changeResearchRounds(file, root, { action: 'applyTuning', revision: state.revision, roundId: 'r', requestId: 'again', seed: 0, budget: 3, items: [{ ...entry, id: 'duplicate' }], spec: { selected: ['duplicate'] } }, () => {}));
});
