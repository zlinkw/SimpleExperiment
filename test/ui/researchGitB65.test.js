const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('node card routes comparison, creation and the original integration identity', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const start = source.indexOf('    let displayedPlanMatrix = null;'), end = source.indexOf('    function matrixCell(value)', start);
  const sent = [], buttons = {};
  for (const [selector, dataset] of Object.entries({
    '[data-node-git-compare]': { nodeGitCompare: 'node' }, '[data-node-git-create]': { nodeGitCreate: 'node' },
    '[data-node-git-start], [data-node-git-continue], [data-node-git-apply]': { nodeGitContinue: 'node', gitOperation: 'op' }
  })) buttons[selector] = { dataset, addEventListener(_event, handler) { this.click = handler; } };
  const target = { innerHTML: '', querySelectorAll(selector) { return buttons[selector] ? [buttons[selector]] : []; } };
  const controls = { researchRounds: target, researchNotice: { textContent: '' }, researchRefresh: { addEventListener() {} }, researchCreateRound: { addEventListener() {} } };
  const sandbox = { el: id => controls[id], vscode: { postMessage: value => sent.push(value) }, esc: String, escAttr: String, cssEscape: String, requestAnimationFrame() {} };
  vm.createContext(sandbox); vm.runInContext(source.slice(start, end), sandbox);
  vm.runInContext(`researchState = { project: 'project', revision: 1, rounds: [{ id: 'round', name: 'R', nodes: [{ id: 'node', kind: 'innovation', name: 'N', innovation: '', resultNote: '', evidenceLinks: [], sources: [], selections: [], integrations: [{ id: 'op', phase: 'review', plan: { integrationRoot: 'isolated' } }] }] }] }; researchGeneration = 4; renderResearchRounds();`, sandbox);
  for (const button of Object.values(buttons)) button.click();
  assert.deepEqual(sent.map(row => row.command), ['researchGitCompare', 'researchGitCreate', 'researchGitIntegration']);
  assert.equal(sent[2].action, 'continue'); assert.equal(sent[2].operationId, 'op');
  assert.ok(sent.every(row => row.roundId === 'round' && row.nodeId === 'node' && row.projectGeneration === 4));
});
