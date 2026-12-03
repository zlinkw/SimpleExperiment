const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
require('../_helpers/registerTsRequire');
const { researchClosurePreview, freezeLocalFile } = require('../../src/features/ResearchClosure.ts');
test('closure follows explicit choices and reports recorded weight sharing without actions', () => {
 const round = { nodes: [{ id:'a', name:'A', kind:'innovation', weights:[{path:'weights/a.bin'}] }, { id:'b', name:'B', kind:'combination', sources:['a'], weights:[{path:'weights/a.bin'}] }] };
 const rows = researchClosurePreview(round, [{nodeId:'a', action:'cleanup'}, {nodeId:'b', action:'retain'}]);
 assert.equal(rows[0].weights[0].sharing.sharedInRound, true); assert.equal(rows[0].next[0].tool, 'research_retire_references'); assert.equal(rows[0].next[1].known.path, 'weights/a.bin'); assert.equal(rows[1].next.length, 0);
 assert.throws(() => researchClosurePreview(round,[{nodeId:'a',action:'cleanup'},{nodeId:'a',action:'retain'}]));
});
test('freeze reads exact local files and rejects escape; changed bytes change identity', async () => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(),'b72-files-')); fs.writeFileSync(path.join(root,'config.yaml'),'x: 1');
 const one = await freezeLocalFile(root,'config.yaml'); fs.writeFileSync(path.join(root,'config.yaml'),'x: 2'); const two = await freezeLocalFile(root,'config.yaml');
 assert.notEqual(one.sha256,two.sha256); assert.equal(one.path,'config.yaml'); await assert.rejects(freezeLocalFile(root,'../outside'));
});
