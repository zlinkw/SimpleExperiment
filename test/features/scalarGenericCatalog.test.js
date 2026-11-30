const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');

test('scalar catalog keeps explicit log directories as independent runs', () => {
  const rendered = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'g005-agent-render-')), 'agent.py');
  fs.writeFileSync(rendered, require('../../src/clusterAgentRuntime.legacy.ts').CLUSTER_AGENT_RUNTIME, 'utf8');
  const result = spawnSync('python', ['-B', '-X', 'utf8', path.join(__dirname, 'scalarGenericCatalog.fixture.py'),
    rendered], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.equal(result.stdout.trim(), 'ok');
});

test('existing scalar record parser and query consumer work with the rendered runtime', () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'g005-scalar-consumer-'));
  fs.mkdirSync(path.join(root,'dist','runtime'),{recursive:true});fs.mkdirSync(path.join(root,'test','_helpers'),{recursive:true});
  fs.writeFileSync(path.join(root,'dist','runtime','cluster_agent.py'),require('../../src/clusterAgentRuntime.legacy.ts').CLUSTER_AGENT_RUNTIME,'utf8');
  fs.copyFileSync(path.join(__dirname,'../tensorboard_scalar_agent.py'),path.join(root,'test','tensorboard_scalar_agent.py'));
  fs.copyFileSync(path.join(__dirname,'../_helpers/extractRuntimeFunctions.py'),path.join(root,'test','_helpers','extractRuntimeFunctions.py'));
  const result=spawnSync('python',['-B','-X','utf8',path.join(root,'test','tensorboard_scalar_agent.py')],{encoding:'utf8',timeout:10000,windowsHide:true});
  assert.equal(result.status,0,result.stderr||result.error?.message);assert.match(result.stdout,/scalar agent records: pass/);
});

test('viewer keeps same-directory Worker series separate without inferred seed aggregation', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true); let member;
  function find(node) { if (ts.isMethodDeclaration(node) && node.name.getText(ast) === 'scalarViewerQueryScoped') member = node; ts.forEachChild(node, find); }
  find(ast); assert.ok(member);
  const folderUri = { fsPath: 'branch' }, configTargets = []; let configuredLogdir = 'logs';
  const method = vm.runInNewContext(ts.transpileModule('class Host{' + member.getText(ast) + '};Host.prototype.scalarViewerQueryScoped',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    vscode: { workspace: { workspaceFolders: [{ uri: folderUri }], getConfiguration: (_name, uri) => { configTargets.push(uri); return { get: () => configuredLogdir }; } } },
    aggregateSeedScalars: require('../../src/tensorboard/ScalarAggregation.ts').aggregateSeedScalars,
  });
  const host = { scalarEndpoints: () => [['a', {}], ['b', {}]], budget: { run: (_key, work) => work() },
    scalarJson: async (id, verb) => verb === 'GET' ? { catalogMode: 'independent-runs-v1', plans: [], truncated: id === 'b' } : ({ catalogMode: 'independent-runs-v1', groups: [{ planFile: '__unassigned__', case: 'logs/run', expectedSeeds: 0,
      warnings: id === 'a' ? ['只读取最新文件'] : [], seriesByTag: { loss: [{ seed: '', points: [[1, id === 'a' ? 1 : 2]] }] } }] }) };
  configuredLogdir = '  ';
  await assert.rejects(method.call(host, { action: 'catalog' }), /配置实际 TensorBoard 日志目录/);
  configuredLogdir = 'logs';
  const result = await method.call(host, { action: 'series', groups: [{ planFile: '__unassigned__', case: 'logs/run' }], tags: ['loss'] });
  assert.equal(configTargets[0], folderUri);
  assert.equal(result.charts[0].rawOnly, true); assert.equal(result.charts[0].points.length, 0);
  assert.deepEqual(Array.from(result.charts[0].seeds, row => row.serverId), ['a', 'b']);
  assert.match(result.warnings[0],/a logs\/run：只读取最新文件/);
  const originalScalarJson = host.scalarJson;
  host.scalarJson = async (...args) => { const data = await originalScalarJson(...args);
    if (data.groups) data.groups[0].seriesByTag.loss[0].seed = '1'; return data; };
  const ambiguous = await method.call(host, { action: 'series', groups: [{ planFile: '__unassigned__', case: 'logs/run' }], tags: ['loss'] });
  assert.equal(ambiguous.charts[0].rawOnly, true); assert.equal(ambiguous.charts[0].points.length, 0);
  assert.deepEqual(Array.from(ambiguous.charts[0].seeds, row => row.serverId), ['a', 'b']);
  const named = await method.call(host, { action: 'series', groups: [{ planFile: '__unassigned__', case: 'logs/run', serverId: 'a' }], tags: ['loss'] });
  assert.equal(named.charts[0].rawOnly, true); assert.equal(named.charts[0].points.length, 0);
  assert.equal(named.charts[0].seeds[0].seed, 'a 1');
  const namedSource = host.scalarJson;
  host.scalarJson = async (...args) => { const data = await namedSource(...args);
    if (data.groups) data.groups[0].seriesByTag.loss.push({ seed: '1', points: [[1, 3]] }); return data; };
  const duplicate = await method.call(host, { action: 'series', groups: [{ planFile: '__unassigned__', case: 'logs/run', serverId: 'a' }], tags: ['loss'] });
  assert.equal(duplicate.charts[0].seeds.length, 2); assert.equal(duplicate.charts[0].points.length, 0);
  host.scalarJson = namedSource;
  host.scalarJson = originalScalarJson;
  const selected = await method.call(host, { action: 'series', groups: [{ planFile: '__unassigned__', case: 'logs/run', serverId: 'b' }], tags: ['loss'] });
  assert.deepEqual(Array.from(selected.charts[0].seeds, row => row.serverId), ['b']);
  const groups=[{planFile:'__unassigned__',case:'logs/run',serverId:'a'},{planFile:'__unassigned__',case:'logs/run',serverId:'b'}],queries=[];
  const original=host.scalarJson;host.scalarJson=async(id,verb,route,payload)=>{queries.push({id,payload});return original(id,verb,route,payload);};
  const grouped=await method.call(host,{action:'series',groups,tags:['loss'],aggregateRuns:true});
  assert.equal(grouped.charts[0].groupedRuns,true);assert.equal(grouped.charts[0].points[0].mean,1.5);assert.equal(grouped.charts[0].points[0].n,2);
  assert.equal(grouped.charts[0].points[0].std,Math.SQRT1_2);
  for(const query of queries)assert.deepEqual(Array.from(query.payload.groups, row=>row.serverId),[query.id]);
  await assert.rejects(method.call(host,{action:'series',groups:[groups[0],groups[0]],tags:['loss'],aggregateRuns:true}),/至少两个不同/);
  await assert.rejects(method.call(host,{action:'series',groups:Array.from({length:21},(_,i)=>({planFile:'p',case:String(i),serverId:'a'})),tags:['loss']}),/最多查询 20/);
  await assert.rejects(method.call(host,{action:'series',groups:[{...groups[0],serverId:7}],tags:['loss']}),/Worker 标识必须是字符串/);
  const called=[];host.scalarJson=async id=>{called.push(id);return {catalogMode:'independent-runs-v1',tags:['loss']};};
  await method.call(host,{action:'tags',planFile:'__unassigned__',case:'logs/run',serverId:'b'});
  assert.deepEqual(called,['b']);
  host.scalarJson = async (id, verb) => verb === 'GET' ? { catalogMode: 'independent-runs-v1', plans: [{planFile:'p',cases:[{case:'run'}]}], truncated: id === 'b' } : {};
  const catalog = await method.call(host, { action: 'catalog' });
  assert.deepEqual(Array.from(catalog.truncatedServers), ['b']);
  assert.deepEqual(Array.from(catalog.plans, row=>row.cases[0].serverId), ['a','b']);
  host.scalarJson = async id => id === 'a' ? { catalogMode: 'independent-runs-v1', plans: [] } : { plans: [] };
  const partial = await method.call(host, { action: 'catalog' });
  assert.equal(partial.serverErrors[0].serverId, 'b');assert.match(partial.serverErrors[0].message, /尚不支持独立日志运行/);
  host.scalarJson = async () => ({ plans: [] });
  await assert.rejects(method.call(host, { action: 'catalog' }), /Agent 标量接口尚不支持独立日志运行/);
});

test('scalar dashboard parses and reports incomplete catalog scope', () => {
  const html = require('../../src/tensorboard/ScalarDashboardHtml.ts').scalarDashboardHtml;
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace('__SCALAR_VIEWER_SERVER__', '0').replace('__SCALAR_VIEWER_EPOCH__', '"test"');
  assert.doesNotThrow(() => new vm.Script(script));
  assert.match(script, /目录未完整读取/); assert.match(script, /独立运行/);
  const key = script.match(/  function key\(value\)\{[^\n]+/)[0];
  const merge = script.match(/  function mergeCatalog\(data\)\{[^\n]+/)[0];
  const mergeCatalog = vm.runInNewContext(key + '\n' + merge + '\nmergeCatalog');
  const rows = mergeCatalog({plans:['a','b'].map(serverId=>({planFile:'p',suite:'runs',cases:[{case:'same/path',serverId}]}))});
  assert.equal(rows[0].cases.size,2);
});
