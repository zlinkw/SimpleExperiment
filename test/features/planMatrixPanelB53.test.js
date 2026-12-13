const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
require('../_helpers/registerTsRequire');
const { readPlanMatrix } = require('../../src/mcp/query/Plans.ts');
const { queryProject } = require('../../src/mcp/ProjectQueries.ts');

function fixtures() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'g005-b53-'));
  fs.mkdirSync(path.join(root, 'plans'));
  fs.writeFileSync(path.join(root, 'plans', 'a.yaml'), 'command: run\nmatrix:\n  x: [1, 1, 1.0]\n  y: [a]\n  y: [a, b]\n', 'utf8');
  fs.writeFileSync(path.join(root, 'plans', 'b.yaml'), 'command: run\nmatrix:\n  y: [a]\n  x: [1, 1.0, "1"]\n', 'utf8');
  return root;
}

test('matrix shares the query parser and distinguishes numeric types and repeated combinations', async () => {
  const root = fixtures(), a = readPlanMatrix(path.join(root, 'plans', 'a.yaml'), true), b = readPlanMatrix(path.join(root, 'plans', 'b.yaml'), true);
  const output = await queryProject(root, async () => { throw Error('unexpected RPC'); }, 'plan_matrix', { planFile: 'plans/a.yaml' });
  assert.deepEqual(JSON.parse(JSON.stringify(output)), a.preview);
  assert.equal(a.preview.count, 6);
  assert.equal(readPlanMatrix(path.join(root, 'plans', 'a.yaml')).identities, undefined);
  assert.deepEqual(a.preview.duplicateKeys[0].locations, [{line: 4, column: 3}, {line: 5, column: 3}]);
  assert.equal(a.identities[0], b.identities[0]);
  assert.notEqual(a.identities[0], a.identities[4]);
  assert.deepEqual(a.typedCombinations[4].x, { yamlType: 'float', value: '1' });
});

test('host compares saved PLANs with multiplicity, jumps to exact duplicate location, and copies', async () => {
  const root = fixtures(), source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const start = source.indexOf('    async planMatrixFromUi(message) {'), end = source.indexOf('    async openWorkspacePlanFromUi(message)', start);
  assert.ok(start >= 0 && end > start);
  let sent, copied, selection, revealed, dirty = false, pickHook;
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Selection { constructor(start, end) { this.start = start; this.end = end; } }
  class Range extends Selection {}
  const vscode = { Position, Selection, Range, ViewColumn: { Active: 1 }, Uri: {}, env: {clipboard: {writeText: async text => { copied = text; }}},
    workspace: {openTextDocument: async () => ({isDirty: dirty})}, window: {
      showQuickPick: async items => { if (pickHook) pickHook(); return items[0]; }, showInformationMessage: () => {},
      showTextDocument: async () => ({set selection(value) { selection = value; }, revealRange(value) { revealed = value; }}) } };
  const sandbox = { fs: fs.promises, path, vscode, require: name => { assert.equal(name, '../mcp/query/Plans'); return {readPlanMatrix}; },
    safeWorkspacePlanPath: (base, file) => path.join(base, file), safeResultOutputPath: async () => {}, planDirSafe: () => 'plans',
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), workspaceEditorUriForFile: file => file, UiCommandCancelled: Error };
  const fn = vm.runInNewContext('({'+source.slice(start,end)+'}).planMatrixFromUi', sandbox);
  const host = { captureProjectContext: () => ({root}), projectContextIsCurrent: () => true, planFileInput: 'plans/a.yaml', resolveSelectedPlanFile: hint => hint, projectContextGeneration: 1,
    localPlanMetadata: {plans: [{planFile:'plans/a.yaml'}, {planFile:'plans/b.yaml'}]},
    view: {webview: {postMessage: async value => { sent = value; }}} };
  await fn.call(host, {command: 'planMatrixCompare', planFile: 'plans/a.yaml'});
  assert.deepEqual(JSON.parse(JSON.stringify(sent.comparison.totals)), {common: 2, removed: 4, added: 1});
  assert.equal(sent.comparison.firstCount, 6); assert.equal(sent.comparison.secondCount, 3);
  await fn.call(host, {command: 'planMatrixOpenLocation', planFile: 'plans/a.yaml', line: 5, column: 3});
  assert.equal(selection.start.line, 4); assert.equal(selection.start.character, 2); assert.equal(revealed.start, selection.start);
  dirty = true;
  await assert.rejects(fn.call(host, {command: 'planMatrixOpenLocation', planFile: 'plans/a.yaml', line: 5, column: 3}), /未保存/);
  await fn.call(host, {command: 'planMatrixCopy', planFile: 'plans/a.yaml', text: 'x\tvalue\n1\t a '});
  assert.equal(copied, 'x\tvalue\n1\t a ');
  host.planFileInput = 'plans/b.yaml';
  await assert.rejects(fn.call(host, {command:'planMatrixCopy', planFile:'plans/a.yaml', text:'x'}), /变化/);
  await assert.rejects(fn.call(host, {command:'planMatrixOpenLocation', planFile:'plans/a.yaml', line:5, column:3}), /变化/);
  host.planFileInput = 'plans/a.yaml'; pickHook = () => { host.planFileInput = 'plans/b.yaml'; };
  await assert.rejects(fn.call(host, {command:'planMatrixCompare', planFile:'plans/a.yaml'}), /变化/);
  fs.writeFileSync(path.join(root, 'plans', 'a.yml'), 'command: run\nmatrix: {x: [9]}\n', 'utf8');
  host.localPlanMetadata.plans.push({planFile:'plans/a.yml'}); host.planFileInput = 'plans/a.yml'; pickHook = undefined;
  await fn.call(host, {command:'planMatrixPreview', planFile:'plans/a.yml'});
  assert.equal(sent.file, 'plans/a.yml'); assert.equal(sent.preview.combinations[0].x, 9);
});

test('archive actions stay folded and an archived PLAN is recoverable without a current selection', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const section = (first, next) => {
    const start = source.indexOf('    function ' + first + '('), end = source.indexOf('    function ' + next + '(', start);
    assert.ok(start >= 0 && end > start);
    return source.slice(start, end);
  };
  const render = vm.runInNewContext(section('renderPlanArchiveControls', 'planVisibleRows')
    + section('renderArchivedPlanCard', 'renderTraceCard') + 'renderPlanArchiveControls', {
    asArray: value => value || [], detailsOpenAttr: (_, open) => open ? ' open' : '', treeAnchorId: (_, file) => file,
    esc: String, escAttr: String, compactPath: String, debugModeDisableReason: () => '',
  });
  assert.equal(render({}, undefined), '');
  const archive = { plans: [{ archiveBundle: true, archivedFile: 'plans/_archived/old/plan.yaml' }] };
  assert.match(render(archive), /data-command="restoreArchivedPlan" data-file="plans\/_archived\/old\/plan.yaml"/);
  assert.doesNotMatch(render(archive), /data-command="archivePlan"/);
  const html = render(archive, {file: 'plans/current.yaml'});
  assert.match(html, /data-details-key="plan-archive">/);
  assert.match(html, /data-command="archivePlan" data-plan-file="plans\/current.yaml"/);
});

test('panel renders actual rows and copies selected TSV and JSON with column names', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const start = source.indexOf('    let displayedPlanMatrix = null;'), end = source.indexOf('    window.addEventListener("message"', start);
  assert.ok(start >= 0 && end > start);
  const nodes = new Map(), messages = [], selected = [{dataset:{matrixRow:'0'}}];
  const el = id => { if (!nodes.has(id)) nodes.set(id, {value:'plans/a.yaml', addEventListener(type, fn) {this[type] = fn;}, querySelectorAll(selector) {return selector.includes(':checked') ? selected : [];}}); return nodes.get(id); };
  const sandbox = {el, vscode:{postMessage: value => messages.push(value)}, esc: value => String(value), escAttr: value => String(value)};
  vm.runInNewContext(source.slice(start,end), sandbox);
  sandbox.renderPlanMatrix({file:'plans/a.yaml', preview:{matrix:{x:[]}, count:1, note:'preview'}, typedCombinations:[{x:' a '}]});
  assert.match(el('planMatrixResult').innerHTML, /<th>x<\/th>/);
  el('planMatrixCopyTsv').click(); assert.equal(messages.at(-1).text, 'x\n a ');
  el('planMatrixCopyJson').click(); assert.deepEqual(JSON.parse(messages.at(-1).text), [{x:' a '}]);
  assert.equal(sandbox.acceptPlanMatrixResult({file:'plans/a.yaml', projectGeneration:1}, {planFileInput:'plans/b.yaml', planMatrixProjectGeneration:1}, 'plans/a.yaml'), false);
  Object.assign(sandbox, {document:{activeElement:null}, refreshPlanFileOptions:()=>{}, refreshRunModeNote:()=>{}, setHtmlIfChanged:()=>false, renderPlanRunWorkbench:()=>'', renderPlanCards:()=>''});
  const renderStart = source.indexOf('    function renderPlanSection(state) {'), renderEnd = source.indexOf('    function refreshPlanActionButtons(state, scope)', renderStart);
  vm.runInNewContext(source.slice(renderStart, renderEnd), sandbox);
  sandbox.renderPlanSection({planFileInput:'plans/b.yaml', planMatrixProjectGeneration:1});
  assert.equal(el('planFileInput').value, 'plans/b.yaml');
  assert.equal(el('planMatrixResult').textContent, '');
});
