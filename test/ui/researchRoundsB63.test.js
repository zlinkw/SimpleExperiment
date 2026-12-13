const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const { renderPanelHtml } = require('../../src/ui/PanelHtml.ts');

function extract(file, name, globals) {
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name);
  assert.ok(node);
  return vm.runInNewContext('(' + node.getText(tree) + ')', globals);
}
const fakeBrowser = extract('../features/panelRenderHealth.test.js', 'fakeBrowser', { assert });
const browser = extract('gpuMissingServerRows.test.js', 'browser', { fakeBrowser, vm, renderPanelHtml });

test('panel renders round notes and sends selected real matrix rows with their identities', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const start = source.indexOf('    let displayedPlanMatrix = null;');
  const end = source.indexOf('    function matrixCell(value)', start);
  assert.ok(start >= 0 && end > start);
  const sent = [], save = { dataset: { nodeSave: 'node' }, addEventListener(_type, fn) { this.click = fn; } },
    choose = { dataset: { nodeMatrix: 'node' }, addEventListener(_type, fn) { this.click = fn; } },
    rebase = { dataset: { nodeRebase: 'node' }, addEventListener(_type, fn) { this.click = fn; } };
  const fields = { name: { value: 'A', defaultValue: 'A' }, innovation: { value: '新创新', defaultValue: '创新摘要' }, result: { value: '结果摘要', defaultValue: '结果摘要' }, links: { value: '', defaultValue: '' } };
  let selected = [{ dataset: { matrixRow: '1' } }];
  const target = { innerHTML: '', querySelectorAll(selector) { return selector === '[data-node-save]' ? [save] : selector === '[data-node-matrix]' ? [choose] : selector === '[data-node-rebase]' ? [rebase] : []; },
    querySelector(selector) { const field = selector.match(/data-node-(\w+)=/)[1]; return fields[field]; }, insertAdjacentText() {} };
  const controls = { researchRounds: target, researchNotice: { textContent: '' }, researchRefresh: { addEventListener() {} }, researchCreateRound: { addEventListener() {} },
    planMatrixResult: { querySelectorAll: () => selected } };
  const sandbox = { el: id => controls[id], vscode: { postMessage: item => sent.push(item) }, esc: String, escAttr: String, cssEscape: String, requestAnimationFrame() {} };
  vm.createContext(sandbox);
  vm.runInContext(source.slice(start, end), sandbox);
  vm.runInContext(`researchState = {project:'p', revision: 2, rounds: [{id:'round', name:'第一轮', nodes: [{id:'node', kind:'innovation', name:'A', innovation:'创新摘要', resultNote:'结果摘要', evidenceLinks:[], sources:[], selections:[]}]}]}; researchGeneration = 1;
    displayedPlanMatrix = {file:'PLAN.yaml', identities:['row0','row1']}; renderResearchRounds();`, sandbox);
  assert.match(target.innerHTML, /创新摘要/); assert.match(target.innerHTML, /结果摘要/);
  save.click(); choose.click();
  assert.equal(sent[0].request.innovation, '新创新');
  assert.equal(Object.hasOwn(sent[0].request, 'resultNote'), false);
  assert.deepEqual(Array.from(sent[1].request.indices), [1]);
  assert.deepEqual(Array.from(sent[1].request.expectedIdentities), ['row1']);
  assert.equal(sent[1].request.planFile, 'PLAN.yaml');
  selected = []; choose.click(); assert.equal(sent[2].request.indices.length, 0);
  vm.runInContext("researchState.rounds[0].nodes[0].innovation = 'MCP 同字段更新';", sandbox);
  save.click(); assert.equal(sent.length, 3); assert.match(controls.researchNotice.textContent, /同一字段/);
  assert.equal(fields.innovation.value, '新创新');
  rebase.click(); save.click(); assert.equal(sent[3].request.innovation, '新创新');
});

test('open and reopened panels show saved MCP changes and reject an old project update', () => {
  const state = { schemaVersion: 1, project: 'p', revision: 1, rounds: [{ id: 'r', name: '轮次', nodes: [{ id: 'a', kind: 'innovation', name: 'A', innovation: '初始创新', resultNote: '初始摘要', baselineId: 'base', sources: [], evidenceLinks: [], selections: [] }] }] };
  const setup = () => {
    const b = browser();
    b.context.handleIncomingWebviewMessage({ type: 'state', seq: 1, state: { workspace: { open: true }, planMatrixProjectGeneration: 1, plans: [], recentPlans: [] } });
    const request = b.sent.find(item => item.command === 'researchRoundsRead');
    assert.ok(request);
    b.context.handleIncomingWebviewMessage({ type: 'researchRoundsResult', requestId: request.requestId, projectGeneration: 1, result: state });
    return b;
  };
  const opened = setup();
  assert.match(opened.element('researchRounds').innerHTML, /初始创新/);
  const readCount = opened.sent.filter(item => item.command === 'researchRoundsRead').length;
  opened.context.handleIncomingWebviewMessage({ type: 'state', seq: 2, state: { workspace: { open: true }, planMatrixProjectGeneration: 1, plans: [], recentPlans: [] } });
  assert.equal(opened.sent.filter(item => item.command === 'researchRoundsRead').length, readCount);
  const changed = structuredClone(state); changed.revision = 2; changed.rounds[0].nodes[0].resultNote = 'MCP 更新';
  opened.context.handleIncomingWebviewMessage({ type: 'researchRoundsChanged', projectGeneration: 1, result: changed });
  assert.match(opened.element('researchRounds').innerHTML, /MCP 更新/);
  const reopened = setup();
  reopened.context.handleIncomingWebviewMessage({ type: 'researchRoundsChanged', projectGeneration: 1, result: changed });
  assert.match(reopened.element('researchRounds').innerHTML, /MCP 更新/);
  reopened.context.handleIncomingWebviewMessage({ type: 'state', seq: 2, state: { workspace: { open: true }, planMatrixProjectGeneration: 2, plans: [], recentPlans: [] } });
  const next = reopened.sent.filter(item => item.command === 'researchRoundsRead').at(-1);
  reopened.context.handleIncomingWebviewMessage({ type: 'researchRoundsResult', requestId: next.requestId, projectGeneration: 2, result: { schemaVersion: 1, project: 'q', revision: 0, rounds: [] } });
  reopened.context.handleIncomingWebviewMessage({ type: 'researchRoundsChanged', projectGeneration: 1, result: changed });
  assert.doesNotMatch(reopened.element('researchRounds').innerHTML, /MCP 更新/);
});

test('empty research edit fields render as empty values rather than display placeholders', () => {
  const b = browser();
  b.context.handleIncomingWebviewMessage({ type: 'state', seq: 1, state: { workspace: { open: true }, planMatrixProjectGeneration: 1, plans: [], recentPlans: [] } });
  const request = b.sent.find(item => item.command === 'researchRoundsRead');
  b.context.handleIncomingWebviewMessage({ type: 'researchRoundsResult', requestId: request.requestId, projectGeneration: 1,
    result: { project: 'p', revision: 1, rounds: [{ id: 'r', name: 'round', nodes: [{ id: 'a', kind: 'innovation', name: 'A', innovation: '', resultNote: '', evidenceLinks: [], sources: [], selections: [] }] }] } });
  const html = b.element('researchRounds').innerHTML;
  for (const field of ['innovation', 'result', 'links']) assert.match(html, new RegExp(`data-node-${field}="a"></textarea>`));
});

test('graph links every combination source and sidebar selection focuses the same card', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const start = source.indexOf('    let displayedPlanMatrix = null;'), end = source.indexOf('    function matrixCell(value)', start);
  const makeCard = (id, left, top) => ({ dataset: { researchCard: id }, style: {}, getBoundingClientRect: () => ({ left, right: left + 100, top, height: 40 }),
    addEventListener(_type, fn) { this.click = fn; }, scrollIntoView() { this.scrolled = true; }, focus() { this.focused = true; } });
  const cards = Object.fromEntries([['base', 0, 0], ['a', 200, 0], ['b', 200, 70], ['c', 200, 140], ['abc', 400, 70]].map(args => [args[0], makeCard(...args)]));
  const paths = [], svg = { setAttribute() {}, replaceChildren() { paths.length = 0; }, appendChild(line) { paths.push(line); } }, canvas = { scrollWidth: 600, scrollHeight: 300, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const graph = { querySelector(selector) { if (selector === '[data-research-canvas]') return canvas; if (selector === '[data-research-edges]') return svg; return cards[selector.match(/="([^"]+)"/)[1]]; } };
  const select = { dataset: { researchSelect: 'abc' }, addEventListener(_type, fn) { this.click = fn; }, setAttribute(key, value) { this[key] = value; } };
  const toggle = { addEventListener(_type, fn) { this.toggle = fn; } };
  const target = { innerHTML: '', querySelectorAll(selector) { if (selector === '[data-research-select]') return [select]; if (selector === '[data-research-card]') return Object.values(cards); return []; },
    querySelector(selector) { return selector.startsWith('[data-research-graph=') ? graph : cards[selector.match(/="([^"]+)"/)[1]]; } };
  const controls = { researchRounds: target, researchRefresh: { addEventListener() {} }, researchCreateRound: { addEventListener() {} } };
  const sandbox = { el: id => controls[id], vscode: { postMessage() {} }, esc: String, escAttr: String, cssEscape: String, requestAnimationFrame: fn => fn(),
    document: { createElementNS: () => ({ attrs: {}, setAttribute(key, value) { this.attrs[key] = value; } }) } };
  vm.createContext(sandbox);
  vm.runInContext(source.slice(start, end), sandbox);
  const nodes = [
    { id: 'base', kind: 'baseline', baselineId: 'base', sources: [] },
    ...['a', 'b', 'c'].map(id => ({ id, kind: 'innovation', baselineId: 'base', sources: [] })),
    { id: 'abc', kind: 'combination', baselineId: 'base', sources: ['a', 'b', 'c'] }
  ].map(node => ({ ...node, name: node.id, innovation: '', resultNote: '', evidenceLinks: [], selections: [] }));
  sandbox.fixture = { revision: 1, rounds: [{ id: 'round', name: '第一轮', nodes }] };
  const originalQueries = target.querySelectorAll;
  target.querySelectorAll = selector => selector === '[data-research-sidebar], [data-node-editor], [data-research-card] details' ? [toggle] : originalQueries(selector);
  vm.runInContext('researchState = fixture; renderResearchRounds();', sandbox);
  assert.equal(paths.length, 6);
  assert.match(target.innerHTML, /data-research-sidebar="round"/);
  assert.match(target.innerHTML, /a \+ b \+ c/);
  select.click();
  assert.equal(cards.abc.focused, true); assert.equal(cards.abc.scrolled, true);
  assert.equal(select['aria-pressed'], 'true');
  assert.match(cards.abc.style.outline, /focusBorder/);
  const before = paths.map(line => line.attrs.d);
  cards.a.getBoundingClientRect = () => ({ left: 200, right: 300, top: 30, height: 40 });
  toggle.toggle();
  assert.equal(paths.length, 6); assert.notDeepEqual(paths.map(line => line.attrs.d), before);
});

 test('comparison renders pair and exact source then clears on project switch', () => {
  const b = browser();
  b.context.handleIncomingWebviewMessage({ type: 'state', seq: 1, state: { workspace: { open: true }, planMatrixProjectGeneration: 1, plans: [], recentPlans: [] } });
  const result = { metric: 'dice', rows: [{ nodeId: 'a', node: 'A', status: 'observed', metric: { selector: { format: 'json', path: ['metrics', 'dice'] } }, source: { runId: 'run1', workerId: 'worker1', path: 'out/a.json', readAt: 'now' } }, { nodeId: 'b', node: 'B', status: 'missing', reason: '待补' }], comparisons: [{ left: 'a', right: 'b', status: 'missing', reasons: [{ nodeId: 'b', reason: '待补' }] }] };
  b.context.handleIncomingWebviewMessage({ type: 'researchComparison', projectGeneration: 1, result });
  assert.match(b.element('researchResultsComparison').innerHTML, /run1.*worker1.*out\/a.json.*metrics/);
  assert.match(b.element('researchResultsComparison').innerHTML, /待补/);
  b.context.handleIncomingWebviewMessage({ type: 'state', seq: 2, state: { workspace: { open: true }, planMatrixProjectGeneration: 2, plans: [], recentPlans: [] } });
  assert.equal(b.element('researchResultsComparison').textContent, '');
  b.context.handleIncomingWebviewMessage({ type: 'researchComparison', projectGeneration: 1, result });
  assert.equal(b.element('researchResultsComparison').textContent, '');
});
