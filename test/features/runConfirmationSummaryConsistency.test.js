const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { readSource } = require("../_helpers/sourceReader");

const extension = readSource("src/extension.ts");

test("confirmation summary distinguishes declared commands and legacy case and seed counts", () => {
  const ts=require('typescript'),vm=require('node:vm');
  const tree=ts.createSourceFile('extension.ts',extension,ts.ScriptTarget.ES2022,true);
  const names=['planRunKnownJobCount','planRunScaleSummary'];
  const functions=names.map(name=>{const node=tree.statements.find(item=>ts.isFunctionDeclaration(item)&&item.name?.text===name);assert.ok(node,name);return node.getText(tree)});
  const helpers=vm.runInNewContext(ts.transpileModule(functions.join('\n')+';({planRunKnownJobCount,planRunScaleSummary})',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
  const legacy={cases:['a','b'],seeds:[0,1,2]};
  assert.equal(helpers.planRunKnownJobCount(legacy),6);
  assert.match(helpers.planRunScaleSummary(legacy),/2 个实验项 × 3 个随机种子 = 6 个任务/);
  assert.equal(helpers.planRunKnownJobCount({...legacy,jobCount:4}),4);
  assert.match(helpers.planRunScaleSummary({...legacy,jobCount:4}),/当前记录 4 个任务，运行前校验为准/);
  assert.equal(helpers.planRunKnownJobCount({command:'echo x',cases:['a'],seeds:[0]}),0);
  assert.match(helpers.planRunScaleSummary({command:'echo x'}),/待校验参数组合/);
  assert.match(helpers.planRunScaleSummary({command:'echo x',jobCount:2}),/2 个任务/);
});
