const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('the node card binds, runs, observes and opens its own declared files', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const start = source.indexOf('    let displayedPlanMatrix = null;');
  const end = source.indexOf('    function matrixCell(value)', start);
  const sent = [];
  const buttons = Object.fromEntries(['bind', 'run', 'observe', 'file', 'log', 'select-rows'].map(kind => [kind, {
    dataset: { ['node' + kind.split('-').map(value => value[0].toUpperCase() + value.slice(1)).join('')]: 'node', researchRun: 'run' },
    addEventListener(_event, handler) { this.click = handler; }
  }]));
  const target = { innerHTML: '', querySelectorAll(selector) {
    const match = selector.match(/^\[data-node-(bind|run|observe|file|log|select-rows)\]$/);
    return match ? [buttons[match[1]]] : [];
  } };
  const controls = { researchRounds: target, researchNotice: { textContent: '' },
    researchRefresh: { addEventListener() {} }, researchCreateRound: { addEventListener() {} } };
  const sandbox = { el: id => controls[id], vscode: { postMessage: value => sent.push(value) },
    esc: String, escAttr: String, cssEscape: String, requestAnimationFrame() {} };
  vm.createContext(sandbox);
  vm.runInContext(source.slice(start, end), sandbox);
  vm.runInContext(`researchState = { project: 'project', revision: 1, rounds: [{ id: 'round', name: 'Round', nodes: [{ id: 'node',
    kind: 'combination', name: 'Combined', innovation: '', resultNote: '', evidenceLinks: [], sources: [], selections: [],
    codeBinding: { commit: 'target', baselineCommit: 'base', sources: [{ nodeId: 'A', commit: 'A1' }] },
    runs: [{ id: 'run', planFile: 'plan.yaml', status: 'queued', branchRoot: 'branch', commit: 'target' }] }] }] };
    researchGeneration = 7; renderResearchRounds();`, sandbox);
  assert.match(target.innerHTML, /A A1/);
  for (const button of Object.values(buttons)) button.click();
  assert.deepEqual(sent.map(item => item.command), ['researchBind', 'researchRun', 'researchObserve', 'researchFile', 'researchLog', 'researchSelectRows']);
  assert.ok(sent.every(item => item.project === 'project' && item.projectGeneration === 7 && item.nodeId === 'node'));
  assert.equal(sent[2].runId, 'run');
  assert.equal(sent[3].runId, 'run');
});
