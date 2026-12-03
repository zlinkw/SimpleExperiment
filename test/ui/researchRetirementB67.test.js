const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
test('node controls hide and restore without losing a combination, and send separate reference and weight actions', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const start = source.indexOf('    let displayedPlanMatrix = null;'), end = source.indexOf('    function matrixCell(value)', start), sent = [];
  const hide = { dataset: { nodeHide: 'a' }, addEventListener(_e, fn) { this.click = fn; } }, restore = { dataset: { nodeRestore: 'b' }, addEventListener(_e, fn) { this.click = fn; } },
    ref = { dataset: { nodeRetireRef: 'a' }, addEventListener(_e, fn) { this.click = fn; } }, weight = { dataset: { nodeRetireWeight: 'a' }, addEventListener(_e, fn) { this.click = fn; } };
  const target = { innerHTML: '', querySelectorAll(selector) {
    if (selector === '[data-node-hide], [data-node-restore]') return [hide, restore];
    if (selector === '[data-node-retire-ref]') return [ref];
    if (selector === '[data-node-retire-weight]') return [weight]; return [];
  } };
  const controls = { researchRounds: target, researchNotice: { textContent: '' }, researchRefresh: { addEventListener() {} }, researchCreateRound: { addEventListener() {} } };
  const sandbox = { el: id => controls[id], vscode: { postMessage: value => sent.push(value) }, esc: String, escAttr: String, cssEscape: String, requestAnimationFrame() {} };
  vm.createContext(sandbox); vm.runInContext(source.slice(start, end), sandbox);
  vm.runInContext(`researchState = {project:'p',revision:7,rounds:[{id:'r',name:'R',nodes:[{id:'a',name:'A',kind:'innovation',baselineId:'base',innovation:'',resultNote:'',evidenceLinks:[],sources:[],selections:[],weights:[]},{id:'b',name:'B',kind:'innovation',baselineId:'base',innovation:'',resultNote:'',evidenceLinks:[],sources:[],selections:[],hidden:true},{id:'c',name:'A+B',kind:'combination',baselineId:'base',innovation:'',resultNote:'',evidenceLinks:[],sources:['a','b'],selections:[]}]}]}; researchGeneration=2; renderResearchRounds();`, sandbox);
  assert.match(target.innerHTML, /已移出视图的节点/); assert.match(target.innerHTML, /A\+B/); assert.match(target.innerHTML, /组成：A、B/);
  hide.click(); restore.click(); ref.click(); weight.click();
  assert.deepEqual(sent.map(item => item.command), ['researchRoundsChange', 'researchRoundsChange', 'researchRetireReferences', 'researchRetireWeights']);
  assert.equal(sent[0].request.hidden, true); assert.equal(sent[1].request.hidden, false);
});
