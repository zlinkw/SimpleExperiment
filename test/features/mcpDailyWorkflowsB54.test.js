const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
require('../_helpers/registerTsRequire');
const { queryProject } = require('../../src/mcp/ProjectQueries.ts');
const { PROJECT_TOOLS, validateToolArguments } = require('../../src/mcp/ToolCatalog.ts');

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'g005-b54-'));
  fs.mkdirSync(path.join(root, 'simple_cluster'));
  const fact = (commandId, workerId, workflowId, index) => ({projectId:'p',workflowId,lifecycleProtocol:2,index,workerId,commandId,planFile:'plans/a.yaml',outputDir:'work_dirs/'+commandId,
    command:'run',outputs:[],status:'running',queryState:'observed'});
  const facts = [fact('first','w1','flow1',0),fact('second','w2','flow2',1),fact('third','w2','flow2',2)];
  const rpc = async (method, params) => {
    if (method === 'tasks.list') return {lifecycleProtocol:2,stateSource:'active_query',projectId:'p',jobLifecycle:facts,workerTasks:[]};
    if (method === 'operations.list') return {records:[]};
    if (method === 'state.get') return {value:{workerTunnels:[]}};
    if (method === 'live.output') return {runKey:params.runKey,text:'before\nneedle.*\nafter\nneedle.* again\nlast\n'};
    if (method === 'mcp.call' && params.tool === 'sftp_inventory') {
      const base = params.arguments.paths[0]; return {ok:true,files:{[base+'/sub/a.csv']:{size:3,modifiedAtMs:1},[base+'/sub/b.txt']:{size:4,modifiedAtMs:1},[base+'/other/c.csv']:{size:5,modifiedAtMs:1}},unverifiedFiles:{}};
    }
    throw Error('unexpected RPC '+method);
  };
  return {root,rpc};
}

test('task list filters exact Worker and parent before limit', async () => {
  const {root,rpc}=fixture();
  const all=await queryProject(root,rpc,'experiment_list',{full:true});
  const rows=await queryProject(root,rpc,'experiment_list',{workerId:'w2',workflowId:'flow2',limit:1,full:true});
  assert.equal(rows.length,1); assert.equal(rows[0].native_state.command_id,'second');
  assert.ok(all.length>rows.length); assert.deepEqual(await queryProject(root,rpc,'experiment_list',{workerId:'w2',workflowId:'other',limit:1}),[]);
  assert.deepEqual(await queryProject(root,rpc,'experiment_list',{workerId:'w2',limit:0}),[]);
});

test('literal log search reports returned Worker tail and relative context', async () => {
  const {root,rpc}=fixture();
  const result=await queryProject(root,rpc,'experiment_log_search',{id:'second',query:'needle.*',contextLines:1});
  assert.equal(result.scope,'worker_tail'); assert.match(result.detail,/256 KiB/); assert.equal(result.searchedLines,5); assert.equal(result.matchCount,2);
  assert.deepEqual(result.lines.map(row=>[row.line,row.match]),[[1,false],[2,true],[3,false],[4,true],[5,false]]);
  assert.equal((await queryProject(root,rpc,'experiment_log_search',{id:'second',query:'needle.+',contextLines:0})).matchCount,0);
  await assert.rejects(queryProject(root,rpc,'experiment_log_search',{id:'second',query:''}),/non-empty/);
  const tool=PROJECT_TOOLS.find(row=>row.name==='experiment_log_search'); validateToolArguments(tool.inputSchema,{id:'second',query:'needle',contextLines:0});
});

test('artifact directory and extension filters retain the original exact IDs', async () => {
  const {root,rpc}=fixture(), all=await queryProject(root,rpc,'artifact_list',{id:'second'});
  const found=await queryProject(root,rpc,'artifact_list',{id:'second',directory:'work_dirs/second/sub',extension:'csv'});
  assert.equal(found.length,1); assert.equal(found[0].path,'work_dirs/second/sub/a.csv'); assert.equal(found[0].id,all.find(row=>row.path===found[0].path).id);
  assert.equal((await queryProject(root,rpc,'artifact_list',{id:'second',directory:'.'})).length,3);
  await assert.rejects(queryProject(root,rpc,'artifact_list',{id:'second',directory:'../outside'}),/DIRECTORY_INVALID/);
});

test('panel log history searches literal text inside its available tail', async () => {
  const vm = require('node:vm'), ts = require('typescript');
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const start = source.indexOf('    async showLogHistoryFromUi(message: any) {'), end = source.indexOf('    async openFullLogFromUi(message: any)', start);
  assert.ok(start >= 0 && end > start);
  let displayed, options, copied;
  const vscode = {env:{clipboard:{writeText:async text=>{copied=text;}}},window:{showInputBox:async()=>'.*',showInformationMessage:()=>{},
    showQuickPick:async (items, opts)=>{displayed=items;options=opts;return items.find(item=>item.description==='匹配');}}};
  const code = ts.transpileModule('class Host {'+source.slice(start,end)+'}; Host', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const Host = vm.runInNewContext(code,{vscode,UiCommandCancelled:Error});
  const host = new Host(); Object.assign(host,{captureProjectContext:()=>({}),projectContextIsCurrent:()=>true,
    operationLogSource:()=>({operationId:'c',tail:'one\na.*b\nthree\nfour',tailRedacted:false})});
  await host.showLogHistoryFromUi({operationId:'c'});
  assert.equal(copied,'a.*b'); assert.equal(displayed.length,4); assert.match(options.placeHolder,/未检索完整远端日志/);
});

test('actual panel log source preserves whitespace and copies an empty line', async () => {
  const vm = require('node:vm'), ts = require('typescript');
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const start = source.indexOf('    operationLogSource(message: any) {'), end = source.indexOf('    async openFullLogFromUi(message: any)', start);
  assert.ok(start >= 0 && end > start);
  let tail = '   ', copied, selectedIndex = 0, messages = 0;
  const vscode = {env:{clipboard:{writeText:async text=>{copied=text;}}},window:{showInputBox:async()=>'',showInformationMessage:()=>{messages++;},
    showQuickPick:async items=>items[selectedIndex]}};
  const Host = vm.runInNewContext(ts.transpileModule('class Host {'+source.slice(start,end)+'}; Host', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{vscode,UiCommandCancelled:Error});
  const host = new Host(); Object.assign(host,{captureProjectContext:()=>({}),projectContextIsCurrent:()=>true,buildState:()=>({operations:{one:{operationId:'one',evidence:{liveLogTail:tail}}}})});
  await host.showLogHistoryFromUi({operationId:'one'}); assert.equal(copied,'   '); assert.equal(messages,0);
  tail = 'before\n\nafter'; selectedIndex = 1;
  await host.showLogHistoryFromUi({operationId:'one'}); assert.equal(copied,'');
});
