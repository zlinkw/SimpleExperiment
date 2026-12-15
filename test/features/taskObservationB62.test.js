const test = require('node:test');
const assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { compareTaskObservations } = require('../../src/features/TaskObservation.ts');
const { businessContext } = require('../../src/mcp/query/ExecutionContext.ts');
const { monitorTask } = require('../../src/mcp/query/TaskMonitor.ts');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');

const row = (commandId, extra = {}) => ({ workerId: 'w', workflowId: 'wf', commandId, index: 0,
  planFile: 'p', status: 'running', queryState: 'observed', executionObservedState: 'running', ...extra });
const round = (rows, extra = {}) => ({ projectId: 'p', queriedAt: 't', queriedWorkerIds: ['w'],
  queryComplete: true, jobLifecycle: rows, ...extra });

test('comparison requires matching scope and never treats unknown as disappearance', () => {
  const before = round([row('a'), row('b')]);
  const after = round([row('a', { status: 'failed', failureObserved: true, observedExitCode: 2 }), row('c')]);
  assert.deepEqual(compareTaskObservations(before, after).changes.map(item => item.kind), ['state_changed', 'first_seen', 'no_longer_visible']);
  assert.deepEqual(compareTaskObservations(before, { ...after, queryComplete: false }).changes.map(item => item.kind), ['state_changed', 'first_seen']);
  assert.deepEqual(compareTaskObservations({ ...before, queryComplete: false }, after).changes.map(item => item.kind), ['state_changed', 'no_longer_visible']);
  assert.throws(() => compareTaskObservations(before, { ...after, projectId: 'other' }), /范围不同/);
  assert.throws(() => compareTaskObservations(before, round([row('a'), row('a')])), /不唯一/);
  assert.equal(compareTaskObservations(before, round([row('a', { queryState: 'unknown', status: 'unknown', executionObservedState: undefined }), row('b')])).changes.length, 0);
  const starting = round([row('a', { status: 'starting', executionObservedState: 'starting' })]);
  assert.equal(compareTaskObservations(starting, round([row('a')])).changes[0].previousState, 'queued');
  assert.equal(compareTaskObservations(starting, round([row('a', { recoveryConflict: true })])).changes.length, 0);
});

test('monitor reads exact task and isolates GPU and log errors including zero lines', async () => {
  const calls = [];
  const rpc = async (method, args) => {
    calls.push([method, args]);
    if (method === 'tasks.list') return { projectId: 'p', queriedAt: 'now', jobLifecycle: [{ ...row('a'), projectId: 'p' }] };
    if (method === 'gpu.list') return { gpu: { w: { source: 'Worker telemetry', updatedAt: 'sample', gpus: [
      { index: 0, processes: [{ submittedByThisClient: true, submittedJobCommandId: 'a' }] },
      { index: 1, processes: [{ submittedByThisClient: false, submittedJobCommandId: 'a' }] }
    ] } } };
    if (method === 'live.output') return { runKey: 'a', logs: [{ key: 'a', text: 'one\ntwo\n' }], startByte: 0, offset: 8, fileIdentity: 'f' };
    throw new Error(method);
  };
  const value = await businessContext.run({ root: 'p', rpc, emit() {} }, () => monitorTask('a', 'w', 0));
  assert.equal(value.gpuObservation.cards.length, 1); assert.equal(value.gpuObservation.sampledAt, 'sample');
  assert.equal(value.logObservation.state, 'not_requested');
  assert.deepEqual(calls.map(call => call[0]), ['tasks.list', 'gpu.list']);
  const failure = await businessContext.run({ root: 'p', rpc: async (method, args) => {
    if (method === 'live.output') throw new Error('denied'); return rpc(method, args);
  }, emit() {} }, () => monitorTask('a', 'w', 1));
  assert.match(failure.logObservation.error, /denied/); assert.equal(failure.taskObservation.task.commandId, 'a');
  const stale = await businessContext.run({ root: 'p', rpc: async (method, args) => {
    if (method === 'gpu.list') return { source: 'offline_import', gpu: { w: { gpus: [{ index: 0, processes: [{ submittedByThisClient: true, submittedJobCommandId: 'a' }, { submittedByThisClient: false, submittedJobCommandId: 'other' }] }] } } };
    return rpc(method, args);
  }, emit() {} }, () => monitorTask('a', 'w', 0));
  assert.equal(stale.gpuObservation.state, 'stale'); assert.equal(stale.gpuObservation.cards[0].processes.length, 1);
});

function hostMethod(name, host) {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let arrow;
  (function visit(node) {
    if (ts.isPropertyAssignment(node) && node.name.getText(tree) === JSON.stringify(name)) arrow = node.initializer.getText(tree);
    ts.forEachChild(node, visit);
  })(tree);
  assert.ok(arrow);
  const js = ts.transpileModule('function make(){return ' + arrow + ';} make;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(js, { require: name => name === '../features/TaskObservation' ? require('../../src/features/TaskObservation.ts') : require(name),
    stringField: (value, key) => typeof value[key] === 'string' ? value[key] : '', errorMessage: error => error.message, UiCommandCancelled: Error }).call(host);
}

function hostCase(name) {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let clause;
  (function visit(node) { if (ts.isCaseClause(node) && node.expression.getText(tree) === JSON.stringify(name)) clause = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  assert.ok(clause);
  const code = ts.transpileModule('async function run(message) { switch (' + JSON.stringify(name) + ') { ' + clause + ' } } run;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code, { Buffer, vscode: { window: { showInformationMessage() {} } },
    stringField: (value, key) => typeof value[key] === 'string' ? value[key] : '', UiCommandCancelled: Error });
}

function logHostClass(names) {
  const otherSource = fs.readFileSync(path.join(__dirname, 'logWorkflowB61.test.js'), 'utf8');
  const otherTree = ts.createSourceFile('other.js', otherSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const hostClassNode = otherTree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'hostClass');
  const hostClass = vm.runInNewContext('(' + hostClassNode.getText(otherTree) + ')', { fs, path, ts, vm, assert, __dirname, Buffer, AbortSignal, inspection: require('../../src/features/LogInspection.ts') });
  return hostClass(names);
}

test('batch log expansion shares only visible lines and invalidated searches preserve that reference', async () => {
  const Host = logHostClass(['searchSelectedTaskLogs', 'inspectTaskLogFromUi']);
  const host = new Host(), sent = [], copy = hostCase('copyTaskLogReference');
  const targets = [row('a'), row('b', { index: 1 })], owner = { root: 'p', generation: 1 };
  let cancelOnSecond = false, active = true;
  Object.assign(host, { captureProjectContext: () => owner, projectContextIsCurrent: () => true,
    view: { webview: { postMessage: message => sent.push(message) } },
    client: { liveOutputWorkerId: id => id, liveOutputEndpoint: () => ({ id: 'w' }) },
    resolveWorkerEndpointId: id => id, createLocalApiMethods: () => ({ 'tasks.list': async () => round(targets) }),
    apiLiveOutput: async ({ runKey }) => {
      if (cancelOnSecond && runKey === 'b') active = false;
      return { startByte: 10, offset: 20, fileIdentity: 'f', logs: [{ text: '前\r\ntwo\r\n' }] };
    } });
  const search = () => host.searchSelectedTaskLogs({ targets, query: 'two' }, undefined,
    () => { if (!active) throw Error('selection changed'); }, true);
  const result = await search();
  const message = { ...targets[0], revision: result.results[0].revision };
  await assert.rejects(copy.call(host, message), /引用已失效/);
  await host.inspectTaskLogFromUi({ ...message, action: 'expand', requestId: '1', line: 2, column: 1, lines: 1 });
  assert.deepEqual(Array.from(sent.at(-1).result.recent.lines), ['two']);
  await copy.call(host, message);
  const reference = host.sharedPanelReference.reference;
  assert.equal(reference.arguments.since, 15);
  assert.equal(reference.arguments.until, 20);
  cancelOnSecond = true;
  await assert.rejects(search(), /selection changed/);
  await copy.call(host, message);
  assert.deepEqual(host.sharedPanelReference.reference, reference);
});

test('SDK exposes on-demand observations while retired failure groups are unavailable', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  let current = round([row('a')]);
  const ActualHost = logHostClass(['apiLiveOutput']), logHost = new ActualHost();
  let logBytes = Buffer.from('0123456789前\r\ntwo\r\n', 'utf8');
  Object.assign(logHost, { projectContextGeneration: 1, client: { liveOutputWorkerId: id => id, liveOutputEndpoint: () => ({ localHost: 'localhost', localPort: 7, resourceServer: 'w', resourceProjectRoot: '/project' }) },
    resolveWorkerEndpointId: id => id, queryLiveOutput: async (runKey, since, workerId, options) => {
      const start = options.resume ? since : 0, end = options.until ?? logBytes.length;
      const result = { runKey, startByte: start, offset: end, fileSize: logBytes.length, fileIdentity: 'inode', text: logBytes.subarray(start, end).toString('utf8') };
      options.validateResult(result); return result;
    } });
  const firstLog = await logHost.apiLiveOutput({ workerId: 'w', runKey: 'a' }, new AbortController().signal);
  let generation = 1;
  const host = { captureProjectContext: () => ({ root: 'p', generation }), projectContextIsCurrent: owner => owner.generation === generation,
    createLocalApiMethods: () => ({ 'tasks.list': async () => current,
      'live.output': async () => ({ runKey: 'a', startByte: 0, offset: 5, fileIdentity: 'f' }) }) };
  const methods = { 'tasks.observeChanges': hostMethod('tasks.observeChanges', host), 'panel.sharedReference': hostMethod('panel.sharedReference', host),
    'tasks.list': async () => ({ ...current, jobLifecycle: current.jobLifecycle.map(task => ({ ...task, projectId: 'p' })) }),
    'gpu.list': async () => ({ gpu: { w: { source: 'Worker telemetry', updatedAt: 'sample', gpus: [{ index: 0, processes: [{ submittedByThisClient: true, submittedJobCommandId: 'a' }] }] } } }),
    'live.output': async (params, _s, context) => logHost.apiLiveOutput(params, context.signal) };
  const gateway = new ProjectGateway({ root: () => 'p', workers: () => [{ id: 'w' }], store: { get: () => undefined }, methods: () => methods });
  const server = createProjectMcpServer('fixture', async (method, params) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(params.tool, params.arguments, { signal: new AbortController().signal }));
  const client = new Client({ name: 'fixture', version: '1' }), [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const tools = (await client.listTools()).tools;
    const first = await client.callTool({ name: 'task_observe_changes', arguments: { workerId: 'w' } });
    assert.notEqual(first.isError, true, JSON.stringify(first));
    const validate = new AjvJsonSchemaValidator().getValidator(tools.find(item => item.name === 'task_observe_changes').outputSchema);
    assert.equal(validate(first.structuredContent).valid, true);
    current = round([row('a', { status: 'failed', failureObserved: true, observedExitCode: 9, structuredError: { code: 'E' } })], { queriedAt: 't2' });
    const next = await client.callTool({ name: 'task_observe_changes', arguments: { workerId: 'w', previous: first.structuredContent.observation } });
    assert.equal(next.structuredContent.comparison.changes[0].kind, 'state_changed');
    assert.equal(tools.some(item => item.name === 'task_failure_groups'), false);
    await assert.rejects(gateway.call('task_failure_groups', { workerId: 'w' }), /MCP_TOOL_UNSUPPORTED/);
    const monitor = await client.callTool({ name: 'experiment_monitor', arguments: { id: 'a', workerId: 'w', includeObservation: true, lines: 0 } });
    assert.notEqual(monitor.isError, true, JSON.stringify(monitor));
    const monitorSchema = tools.find(item => item.name === 'experiment_monitor').outputSchema;
    assert.equal(new AjvJsonSchemaValidator().getValidator(monitorSchema)(monitor.structuredContent).valid, true);
    assert.equal(monitor.structuredContent.gpuObservation.cards[0].index, 0);
    assert.equal(monitor.structuredContent.logObservation.state, 'not_requested');
    let shared = await client.callTool({ name: 'panel_shared_reference', arguments: {} });
    assert.equal(shared.structuredContent.available, false);
    const share = hostCase('copyProjectReference');
    await share.call(host, { reference: { project: 'p', tool: 'gpu_status', arguments: { workerId: 'w' }, gpuId: '0' } });
    shared = await client.callTool({ name: 'panel_shared_reference', arguments: {} });
    assert.equal(shared.structuredContent.reference.gpuId, '0');
    const logKey = JSON.stringify(['p', 1, 'w', 'wf', 'a', 0]);
    host.taskLogWindows = new Map([[logKey, { revision: 2, fileIdentity: firstLog.fileIdentity, startByte: 10, offset: 20, text: '前\r\ntwo\r\n', displayStart: 1, displayEnd: 2 }]]);
    await hostCase('copyTaskLogReference').call(host, { workerId: 'w', workflowId: 'wf', commandId: 'a', index: 0, revision: 2 });
    logBytes = Buffer.concat([logBytes, Buffer.from('追加', 'utf8')]);
    shared = await client.callTool({ name: 'panel_shared_reference', arguments: {} });
    const log = await client.callTool({ name: 'log_read', arguments: shared.structuredContent.reference.arguments });
    assert.equal(log.structuredContent.logs[0].text, 'two\r\n');
    generation = 2;
    shared = await client.callTool({ name: 'panel_shared_reference', arguments: {} });
    assert.equal(shared.structuredContent.available, false);
  } finally { await client.close(); await server.close(); }
});

test('Host copies only the current project log window and rejects stale references', async () => {
  const run = hostCase('copyTaskLogReference');
  const owner = { root: 'p', generation: 1 }, key = JSON.stringify(['p', 1, 'w', 'wf', 'a', 0]);
  const host = { captureProjectContext: () => owner, projectContextIsCurrent: () => true,
    taskLogWindows: new Map([[key, { revision: 2, fileIdentity: 'f', startByte: 10, offset: 20, text: '前\r\ntwo\r\n', displayStart: 1, displayEnd: 2 }]]) };
  const message = { workerId: 'w', workflowId: 'wf', commandId: 'a', index: 0, revision: 2 };
  await run.call(host, message);
  const value = host.sharedPanelReference.reference; assert.equal(value.project, 'p'); assert.equal(value.arguments.since, 15); assert.equal(value.arguments.until, 20); assert.equal(value.arguments.fileIdentity, 'f');
  const actual = Buffer.from('0123456789前\r\ntwo\r\n追加', 'utf8');
  assert.equal(actual.subarray(value.arguments.since, value.arguments.until).toString('utf8'), 'two\r\n');
  host.taskLogWindows.get(key).displayStart = 0; host.taskLogWindows.get(key).displayEnd = 1;
  await run.call(host, message);
  assert.equal(host.sharedPanelReference.reference.arguments.since, 10);
  assert.equal(host.sharedPanelReference.reference.arguments.until, 15);
  await assert.rejects(run.call(host, { ...message, revision: 1 }), /引用已失效/);
  host.projectContextIsCurrent = () => false;
  await assert.rejects(run.call(host, message), /项目已变化/);
});
