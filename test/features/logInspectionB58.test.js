const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const inspection = require('../../src/features/LogInspection.ts');

test('log windows preserve blank lines and latest literal hits use merged original positions', () => {
  const window = inspection.logWindow('before\n\n中 hit\nnear\n中 hit\nafter\n', 5);
  assert.deepEqual(window.lines, ['', '中 hit', 'near', '中 hit', 'after']);
  const found = inspection.searchLogWindow(window.lines, '中 hit', 1, 2);
  assert.equal(found.matchCount, 2); assert.deepEqual(found.matches.map(row => row.line), [4]);
  assert.deepEqual(found.ranges[0].lines.map(row => row.line), [2, 3, 4, 5]);
  assert.equal(inspection.searchLogWindow(window.lines, '中 hit', 0, 0).matches.length, 0);
  const twice = inspection.searchLogWindow(['😀hit hit'], 'hit', 1, 0); assert.equal(twice.matchCount, 2); assert.deepEqual(twice.matches.map(row => [row.line, row.column]), [[1, 7]]);
});

test('actual panel host binds task, byte cursor and search expansion to the original window', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); const found = {};
  (function visit(node) { if (ts.isMethodDeclaration(node) && ['apiLiveOutput', 'inspectTaskLogFromUi'].includes(node.name?.getText(tree))) found[node.name.getText(tree)] = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  assert.ok(found.apiLiveOutput && found.inspectTaskLogFromUi);
  const code = ts.transpileModule('class Host {' + found.apiLiveOutput + found.inspectTaskLogFromUi + '}; Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(code, { workspaceRoot: () => 'project-a', stringField: (o, k) => typeof o[k] === 'string' ? o[k] : '', errorMessage: e => String(e.message || e),
    TunnelEndpointRegistry_1: {buildTunnelEndpointRegistry: () => ({workers:[{id:'w',enabled:true}]})},
    require: name => { assert.equal(name, '../features/LogInspection'); return inspection; }, AbortSignal });
  const sent = [], reads = [], view = { webview: { postMessage: row => sent.push(row) } }, host = new Host();
  const initial = 'first\n\n中 hit\nlast\n', next = 'more\n', size = Buffer.byteLength(initial);
  let rotated = false, current = true, failRead = false;
  Object.assign(host, { view, projectContextGeneration: 1, captureProjectContext: () => ({ root: 'project-a', generation: 1, signal: new AbortController().signal }), projectContextIsCurrent: () => current,
    setupConfig: {},
    resolveWorkerEndpointId: id => id, client: { liveOutputWorkerId: id => id, liveOutputEndpoint: () => ({ localHost:'127.0.0.1', localPort:12345, resourceServer:'w', resourceProjectRoot:'/project' }) },
    createLocalApiMethods: () => ({ 'tasks.list': async args => { assert.equal(args.workerId, 'w'); assert.equal(args.commandId, 'cmd'); return { jobLifecycle: [{ ...args, index: 2, status: 'failed', failureObserved: true, observedExitCode: 7 }] }; } }),
    queryLiveOutput: async (key, since, worker, options) => { reads.push({ key, since, worker }); if (failRead) throw Error('log denied'); const result = since ? { runKey: key, text: next, offset: size + 5, startByte: since, fileSize: size + 5, fileIdentity: rotated ? 'new' : 'file' }
      : { runKey: key, text: initial, offset: size, startByte: 0, fileSize: size, fileIdentity: 'file' }; options.validateResult(result); return result; } });
  const params = { workerId: 'w', workflowId: 'wf', commandId: 'cmd', index: 2, failedOnly: true };
  await host.inspectTaskLogFromUi({ ...params, requestId: '1', action: 'open', lines: 3 });
  assert.deepEqual(Array.from(sent.at(-1).result.recent.lines), ['', '中 hit', 'last']); assert.equal(sent.at(-1).result.exitCode, 7);
  await host.inspectTaskLogFromUi({ ...params, requestId: '2', action: 'search', query: '中 hit', recentMatches: 1, contextLines: 0 });
  const result = sent.at(-1).result; assert.equal(result.search.matches[0].line, 3);
  await host.inspectTaskLogFromUi({ ...params, requestId: '3', action: 'expand', line: 3, column: 1, revision: result.revision, contextLines: 1 });
  assert.deepEqual(Array.from(sent.at(-1).result.expanded.lines, row => row.text), ['', '中 hit', 'last']);
  await host.inspectTaskLogFromUi({ ...params, requestId: '4', action: 'continue' }); assert.equal(reads.at(-1).since, size); assert.equal(sent.at(-1).result.offset, size + 5);
  await host.inspectTaskLogFromUi({ ...params, requestId: '5', action: 'expand', line: 3, column: 1, revision: result.revision, contextLines: 1 }); assert.match(sent.at(-1).error, /命中位置已失效/);
  rotated = true; await host.inspectTaskLogFromUi({ ...params, requestId: '6', action: 'continue' }); assert.match(sent.at(-1).error, /日志文件已变化/);
  rotated = false; failRead = true; await host.inspectTaskLogFromUi({ ...params, requestId: '6b', action: 'open' }); assert.match(sent.at(-1).error, /log denied/); assert.equal(sent.at(-1).result.exitCode, 7);
  const before = reads.length, count = sent.length;
  host.createLocalApiMethods = () => ({'tasks.list': async () => {current = false; return {jobLifecycle:[{...params, status:'failed',failureObserved:true}]};}});
  await host.inspectTaskLogFromUi({ ...params, requestId: '7', action: 'open' }); assert.equal(reads.length, before); assert.equal(sent.length, count);
});

test('selected failed tasks share one Worker observation and keep exit evidence on individual log error', async () => {
  const taskInspection = require('../../src/features/TaskInspection.ts'), source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let arrow, method;
  (function visit(node) { if (ts.isPropertyAssignment(node) && node.name.getText(tree) === '"tasks.list"') arrow = node.initializer.getText(tree);
    if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'inspectFailureLogs') method = node.getText(tree); ts.forEachChild(node, visit); })(tree); assert.ok(arrow && method);
  const code = ts.transpileModule('class Host {' + method + '}; function taskList(){return ' + arrow + ';} ({Host,taskList})', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const globals = { ...taskInspection, freshTaskObservation:require('../../src/features/WorkerProgressEvidence.ts').freshTaskObservation, exactExitedPane:require('../../src/features/TaskLifecycle.ts').exactExitedPane,
    stringField:(o,k)=>typeof o[k] === 'string' ? o[k] : '', errorMessage:e=>String(e.message || e), UiCommandCancelled:Error,
    DistributedPlanQueue:{canonicalProjectId:()=> 'p',mergeDurableWorkerSnapshots:q=>q}, DistributedSchedulingPolicy:{PROGRESS_FRESHNESS_MS:60000}, hasVerifiedCompletion:()=>false,
    PlanArtifactSyncStatus:{projectJobArtifactSync:()=>({})}, configuredMirrorScope:()=>({paths:[],excluded:[]}), vscode:{workspace:{getConfiguration:()=>({})},Uri:{file:x=>x}}, loadSyncHolds:async()=>({}),
    TunnelEndpointRegistry_1:{buildTunnelEndpointRegistry:()=>({workers:[{id:'w',enabled:true}]})}, require:name=>{assert.equal(name,'../features/LogInspection');return inspection;} };
  const {Host,taskList} = vm.runInNewContext(code, globals), now = new Date().toISOString(), host = new Host(), reads = [], calls = [];
  const makeJob = (id,index) => ({commandId:id,workerId:'w',index,status:'failed',lifecycleProtocol:2,command:'run',exitCode:7,observationErrors:[]});
  const makeTask = (id,index) => { const logPath='simple_cluster/logs/'+id+'.log'; return {commandId:id,projectId:'p',workerId:'w',workflowId:'wf',experimentIndex:index,logPath,
    failureDiagnostic:{commandId:id,runKey:id,logPath,message:'actual worker log diagnostic',traceback:''},
    observation:{commandId:id,projectId:'p',workerId:'w',executionContract:'declared-command-v1',observedManagedWindow:true,observedAt:now,
      evidence:{execution:{networkStartedAt:now,receivedAt:now}},tmux:{windowId:'@1',paneId:'%1',dead:true,exitCode:7}}}; };
  Object.assign(host,{ context:{globalStorageUri:{fsPath:'x'}}, setupConfig:{}, client:{liveOutputWorkerId:id=>id,liveOutputEndpoint:()=>({localHost:'localhost',localPort:1})},
    captureProjectContext:()=>({root:'p',signal:new AbortController().signal}),projectContextIsCurrent:()=>true,resolveWorkerEndpointId:id=>id,buildState:()=>({}),
    enabledWorkerConfigs:()=>[{id:'w'}],workerCodeSyncTargets:()=>[],loadDistributedQueue:async()=>({plans:[{id:'wf',projectId:'p',planFile:'a.yaml',jobs:[makeJob('a',0),makeJob('b',1),makeJob('other',2)]}]}),
    readWorkerTaskSnapshot:async id=>{calls.push(id);return {workerId:id,fetchedAt:now,capabilities:{taskLifecycle:2},queryComplete:true,resultQueryError:'unrelated artifact query failed',tasks:[makeTask('a',0),makeTask('b',1)]};},
    apiLiveOutput:async params=>{reads.push(params.runKey);if(params.runKey==='b')throw Error('log denied');return {startByte:0,offset:3,fileSize:3,logs:[{text:'ok\n'}]};}});
  host.createLocalApiMethods=()=>({'tasks.list':taskList.call(host)});
  const result=await host.inspectFailureLogs({targets:[{workerId:'w',workflowId:'wf',commandId:'a',index:0},{workerId:'w',workflowId:'wf',commandId:'b',index:1}],lines:10});
  assert.deepEqual(calls,['w']); assert.deepEqual(reads,['a','b']); assert.equal(result.results[0].recent.lines[0],'ok');
  assert.equal(result.results[1].exitCode,7); assert.match(result.results[1].logError,/log denied/); assert.equal(result.results[1].structuredError.source,'worker_log_diagnostic');
});

test('public MCP log search and window expose the same Worker scope and schema', async () => {
  const os = require('node:os'), { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv'), { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts'), { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'g005-b58-')); fs.mkdirSync(path.join(root, 'simple_cluster'));
  const history = path.join(root, 'experiments', 'runs', 'run-42'); fs.mkdirSync(history, {recursive:true});
  fs.writeFileSync(path.join(history, 'env_snapshot.json'), '{}', 'utf8'); fs.writeFileSync(path.join(history, 'stdout.log'), 'old\n\nlocal\n', 'utf8');
  const job = { projectId:'p', workflowId:'wf', lifecycleProtocol:2, index:0, workerId:'w', commandId:'cmd', planFile:'a.yaml', outputDir:'work_dirs/cmd', command:'run', outputs:[], status:'running', queryState:'observed' };
  const hostSource = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', hostSource, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'apiLiveOutput') method = node.getText(tree); ts.forEachChild(node, visit); })(tree); assert.ok(method);
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + method + '}; Host', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
    { workspaceRoot:()=>root, stringField:(o,k)=>typeof o[k] === 'string' ? o[k] : '' });
  let bytes = Buffer.from('hit\n\n中 hit\nlast\n'), identity = 'file-one';
  const host = new Host(); Object.assign(host, {projectContextGeneration:1, resolveWorkerEndpointId:id=>id,
    client:{liveOutputWorkerId:id=>id,liveOutputEndpoint:()=>({localHost:'localhost',localPort:5,resourceServer:'w',resourceProjectRoot:'/project'})},
    queryLiveOutput:async (runKey,since,workerId,options) => { const start = options.resume ? since : Math.max(0, bytes.length - 256 * 1024), end = options.until === undefined ? bytes.length : options.until;
      const result = {runKey,text:bytes.subarray(start,end).toString('utf8'),offset:end,startByte:start,fileSize:bytes.length,fileIdentity:identity}; options.validateResult(result); return result; }});
  const methods = { 'tasks.list': async params => {
      if (params?.workerId && params?.requireComplete) throw Error('single Worker observation incomplete');
      return { lifecycleProtocol:2, stateSource:'active_query', projectId:'p', jobLifecycle:[job], workerTasks:[] };
    },
    'operations.list': async () => ({records:[]}), 'state.get': async () => ({value:{workerTunnels:[]}}), 'live.output': params => host.apiLiveOutput(params) };
  let failureMethod; (function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'inspectFailureLogs') failureMethod = node.getText(tree); ts.forEachChild(node, visit); })(tree); assert.ok(failureMethod);
  const FailureHost = vm.runInNewContext(ts.transpileModule('class FailureHost {' + failureMethod + '}; FailureHost', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
    { UiCommandCancelled:Error, errorMessage:e=>String(e.message || e), TunnelEndpointRegistry_1:{buildTunnelEndpointRegistry:()=>({workers:[{id:'w',enabled:true}]})}, require:name=>{assert.equal(name,'../features/LogInspection');return inspection;} });
  const failureHost = new FailureHost(); let workerReads = 0;
  Object.assign(failureHost,{setupConfig:{}, client:host.client, resolveWorkerEndpointId:id=>id, captureProjectContext:()=>({root,signal:new AbortController().signal}),projectContextIsCurrent:()=>true,
    createLocalApiMethods:()=>({'tasks.list':async()=>{workerReads++;return {jobLifecycle:[{workerId:'w',workflowId:'wf',commandId:'a',index:0,status:'failed',failureObserved:true,observedExitCode:3},{workerId:'w',workflowId:'wf',commandId:'b',index:1,status:'failed',failureObserved:true,observedExitCode:4}]};}}),
    apiLiveOutput:async params=>{if(params.runKey==='b')throw Error('denied');return {startByte:0,offset:2,logs:[{text:'a\n'}]};}});
  methods['tasks.failureLogs'] = params => failureHost.inspectFailureLogs(params);
  const gateway = new ProjectGateway({ root: () => root, workers: () => [{id:'w'}], store: {get:() => undefined}, methods: () => methods });
  const server = createProjectMcpServer('fixture', async (method, params) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(params.tool, params.arguments, {signal:new AbortController().signal}));
  const client = new Client({name:'logs',version:'1'}), [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport); await client.connect(clientTransport); const catalog = await client.listTools();
    const call = async (name, args) => { const tool = catalog.tools.find(row => row.name === name), result = await client.callTool({name,arguments:args});
      assert.notEqual(result.isError, true, JSON.stringify(result)); assert.equal(new AjvJsonSchemaValidator().getValidator(tool.outputSchema)(result.structuredContent).valid, true); return result.structuredContent; };
    const window = await call('experiment_log_window', {id:'cmd',lines:3}); assert.equal(window.scope,'worker_tail'); assert.equal(window.isWorkerTail,true); assert.deepEqual(window.lines.map(row => row.message), ['', '中 hit', 'last']);
    assert.equal(window.workerId,'w'); assert.equal(window.runKey,'cmd'); assert.equal(window.canContinue,true); assert.equal(window.source.endByte,bytes.length);
    const local = await call('experiment_log_window', {id:'run-42',lines:2}); assert.equal(local.scope,'local_file'); assert.equal(local.isWorkerTail,false); assert.deepEqual(local.lines.map(row => row.message), ['', 'local']);
    const failures = await call('task_failure_logs', {targets:[{workerId:'w',workflowId:'wf',commandId:'a',index:0},{workerId:'w',workflowId:'wf',commandId:'b',index:1}]});
    assert.equal(workerReads,1); assert.equal(failures.results[0].recent.lines[0],'a'); assert.equal(failures.results[1].exitCode,4); assert.match(failures.results[1].logError,/denied/);
    const found = await call('experiment_log_search', {id:'cmd',query:'hit',recentMatches:1,contextLines:1}); assert.equal(found.matchCount,2); assert.equal(found.matches[0].line,3); assert.deepEqual(found.lines.map(row => row.line),[2,3,4]);
    const localHit = await call('experiment_log_search', {id:'run-42',query:'local',recentMatches:1});
    fs.appendFileSync(path.join(history,'stdout.log'),'local again\n','utf8');
    const localContext = await call('experiment_log_context', {id:'run-42',source:localHit.source,line:3,column:1,query:'local'}); assert.deepEqual(localContext.lines.map(row=>row.message),['old','','local']);
    bytes = Buffer.concat([bytes, Buffer.from('hit again\n')]);
    const continued = await call('log_read', {workerId:'w',runKey:'cmd',since:window.offset,fileIdentity:window.source.fileIdentity,resume:true}); assert.equal(continued.logs[0].text,'hit again\n');
    const context = await call('experiment_log_context', {id:'cmd',source:found.source,line:3,column:3,query:'hit',contextLines:1}); assert.deepEqual(context.lines.map(row=>row.message),['','中 hit','last']);
    identity = 'file-two'; const stale = await client.callTool({name:'experiment_log_context',arguments:{id:'cmd',source:found.source,line:3,column:3,query:'hit'}}); assert.equal(stale.isError,true);
    identity = 'file-one'; bytes = Buffer.from('h'); const truncated = await client.callTool({name:'experiment_log_context',arguments:{id:'cmd',source:found.source,line:3,column:3,query:'hit'}}); assert.equal(truncated.isError,true);
  } finally { await client.close(); await server.close(); }
});
