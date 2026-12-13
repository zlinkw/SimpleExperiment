const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const path = require('node:path'), ts = require('typescript'), vm = require('node:vm');
const text = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
const tree = ts.createSourceFile('legacy.ts', text, ts.ScriptTarget.Latest, true);
let method;
(function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'unifiedDispatchReadiness') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
assert.ok(method);
const admission = {
  UNIFIED_POLICY_FILE_NAME:'policy', UNIFIED_SERVER_MAP_FILE_NAME:'map',
  parseUnifiedPolicy: JSON.parse, parseUnifiedServerMap: JSON.parse,
  buildPolicyInputs: (_scheduler, worker) => worker.inputs,
  policyInputsDrift: (a, b) => JSON.stringify(a) !== JSON.stringify(b),
};
const Host = vm.runInNewContext(ts.transpileModule('class Host {' + method + '}; Host', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
  {path, API_DISCOVERY_DIR:'/snapshots', workspaceRoot:()=>'/project', UnifiedDispatchAdmission:admission, errorMessage:e=>e.message});
test('preflight reports missing and changed policy before submission without writing it', async () => {
  const host = new Host(), worker = {id:'w',inputs:{quota:1}};
  let snapshots = {policy:'null',map:'null'}, reads = 0;
  Object.assign(host, {unifiedDomainState:()=>({active:true,blocked:''}),
    readUnifiedSnapshotText:async file=>{reads++;return snapshots[path.basename(file)]},
    unifiedCurrentAliasMap:()=>({w:'server:22'}), enabledWorkerConfigs:()=>[worker], schedulerSettings:()=>({})});
  assert.match((await host.unifiedDispatchReadiness()).join(' '), /缺失/);
  snapshots = {policy:JSON.stringify({servers:{'server:22':{workerId:'w',inputs:{quota:2}}}}),map:'{}'};
  assert.match((await host.unifiedDispatchReadiness()).join(' '), /已变化/);
  snapshots.policy = JSON.stringify({servers:{'server:22':{workerId:'w',inputs:{quota:1}}}});
  assert.deepEqual(Array.from(await host.unifiedDispatchReadiness()), []);
  host.unifiedDomainState = ()=>({active:false,blocked:''});
  const previousReads = reads; assert.deepEqual(Array.from(await host.unifiedDispatchReadiness()), []); assert.equal(reads, previousReads);
});
