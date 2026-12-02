const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const inspection = require('../../src/features/LogInspection.ts');

function hostClass(names, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  const methods = {};
  (function visit(node) {
    if (ts.isMethodDeclaration(node) && names.includes(node.name?.getText(tree))) methods[node.name.getText(tree)] = node.getText(tree);
    ts.forEachChild(node, visit);
  })(tree);
  assert.equal(Object.keys(methods).length, names.length);
  const code = ts.transpileModule('class Host {' + names.map(name => methods[name]).join('\n') + '}; Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code, { Buffer, AbortSignal, workspaceRoot: () => 'project', stringField: (o, k) => typeof o[k] === 'string' ? o[k] : '',
    errorMessage: e => String(e.message || e), UiCommandCancelled: Error,
    TunnelEndpointRegistry_1: { buildTunnelEndpointRegistry: () => ({ workers: [{ id: 'w' }] }) },
    require: name => { assert.equal(name, '../features/LogInspection'); return inspection; }, ...globals });
}
function client() { return { liveOutputWorkerId: id => id, liveOutputEndpoint: () => ({ localHost: 'localhost', localPort: 7, resourceServer: 'w', resourceProjectRoot: '/project' }) }; }

test('previous page preserves UTF-8 bytes and rejects a rotated file', async () => {
  const Host = hostClass(['apiLiveOutput']);
  const host = new Host();
  const prefix = Buffer.concat([Buffer.from('中'), Buffer.alloc(262139, 97)]);
  const bytes = Buffer.concat([prefix, Buffer.from('tail')]);
  let identity = 'file', seen;
  Object.assign(host, { projectContextGeneration: 1, client: client(), resolveWorkerEndpointId: id => id,
    queryLiveOutput: async (runKey, since, workerId, options) => {
      seen = { since, options };
      const start = options.resume ? (since === 1 ? 0 : since) : 3;
      const end = Math.min(bytes.length, start + 262144);
      const result = { runKey, startByte: start, offset: end, fileSize: bytes.length, fileIdentity: identity, text: bytes.subarray(start, end).toString('utf8') };
      options.validateResult(result); return result;
    } });
  const initial = await host.apiLiveOutput({ workerId: 'w', runKey: 'cmd' });
  const page = await host.apiLiveOutput({ workerId: 'w', runKey: 'cmd', before: prefix.length, fileIdentity: initial.fileIdentity });
  assert.equal(seen.since, 1);
  assert.equal(seen.options.isolated, true);
  assert.equal(page.startByte, 0);
  assert.equal(page.offset, prefix.length);
  assert.deepEqual(Buffer.from(page.logs[0].text, 'utf8'), prefix);
  identity = 'rotated';
  await assert.rejects(host.apiLiveOutput({ workerId: 'w', runKey: 'cmd', before: prefix.length, fileIdentity: initial.fileIdentity }), /日志文件已变化/);
});

test('task continuation keeps partial lines and zero-length reads distinct', async () => {
  const Host = hostClass(['inspectTaskLogFromUi']);
  const host = new Host(), sent = [], reads = [];
  const owner = { root: 'project', generation: 1, signal: new AbortController().signal };
  const outputs = [
    { startByte: 2, offset: 4, fileSize: 4, fileIdentity: 'id', logs: [{ text: 'he' }] },
    { startByte: 4, offset: 8, fileSize: 8, fileIdentity: 'id', logs: [{ text: 'llo\n' }] },
    { startByte: 8, offset: 8, fileSize: 8, fileIdentity: 'id', logs: [] },
    { startByte: 0, offset: 2, fileSize: 8, fileIdentity: 'id', logs: [{ text: 'ab' }] },
  ];
  Object.assign(host, { view: { webview: { postMessage: value => sent.push(value) } }, setupConfig: {}, client: client(),
    captureProjectContext: () => owner, projectContextIsCurrent: () => true, resolveWorkerEndpointId: id => id,
    createLocalApiMethods: () => ({ 'tasks.list': async args => ({ jobLifecycle: [{ ...args, index: 0 }] }) }),
    apiLiveOutput: async args => { reads.push(args); return outputs.shift(); } });
  const target = { workerId: 'w', workflowId: 'wf', commandId: 'cmd', index: 0 };
  await host.inspectTaskLogFromUi({ ...target, requestId: '1', action: 'open' });
  await host.inspectTaskLogFromUi({ ...target, requestId: '1s', action: 'search', query: 'he', recentMatches: 1, contextLines: 0 });
  const searchRevision = sent.at(-1).result.revision;
  await host.inspectTaskLogFromUi({ ...target, requestId: '1e', action: 'expand', line: 1, column: 1, revision: searchRevision, contextLines: 0 });
  assert.equal(sent.at(-1).result.search.matchCount, 1);
  assert.equal(sent.at(-1).result.expanded.lines[0].text, 'he');
  await host.inspectTaskLogFromUi({ ...target, requestId: '2', action: 'continue' });
  const delta = sent.at(-1).result.continuation;
  assert.equal(delta.boundary, 2); assert.equal(delta.hasNewBytes, true);
  assert.equal(delta.newLines, 0); assert.equal(delta.appendedToPreviousLine, true);
  await host.inspectTaskLogFromUi({ ...target, requestId: '3', action: 'continue' });
  assert.equal(sent.at(-1).result.continuation.newLines, 0);
  assert.equal(sent.at(-1).result.continuation.hasNewBytes, false);
  await host.inspectTaskLogFromUi({ ...target, requestId: '4', action: 'previous' });
  assert.equal(reads.at(-1).before, 2);
  assert.equal(sent.at(-1).result.startByte, 0);
  assert.equal(sent.at(-1).result.offset, 8);
  assert.equal(sent.at(-1).result.previousPage.endByte, 2);
  assert.equal(sent.at(-1).result.previousPage.includesFollowingLineTail, true);
  assert.equal(sent.at(-1).result.recent.lines[0], 'abhello');
  await host.inspectTaskLogFromUi({ ...target, requestId: '5', action: 'previous' });
  assert.match(sent.at(-1).error, /日志开头/);
  outputs.push({ startByte: undefined, offset: 1, fileSize: undefined, logs: [{ text: 'x' }] });
  await host.inspectTaskLogFromUi({ ...target, requestId: '6', action: 'open' });
  await host.inspectTaskLogFromUi({ ...target, requestId: '7', action: 'continue' });
  assert.match(sent.at(-1).error, /未提供日志文件身份/);
});

test('SDK batch search keeps exact tasks, match positions and independent errors', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const Host = hostClass(['searchSelectedTaskLogs']);
  const host = new Host(), reads = [], observations = [];
  const owner = { root: 'project', generation: 1, signal: new AbortController().signal };
  const targets = [{ workerId: 'broken', workflowId: 'wf', commandId: 'bad', index: 2 }, { workerId: 'w', workflowId: 'wf', commandId: 'a', index: 0 }, { workerId: 'w', workflowId: 'wf', commandId: 'b', index: 1 }];
  const configured = client(); configured.liveOutputWorkerId = id => { if (id === 'broken') throw Error('endpoint missing'); return id; };
  Object.assign(host, { client: configured, setupConfig: {}, captureProjectContext: () => owner, projectContextIsCurrent: () => true, resolveWorkerEndpointId: id => id,
    createLocalApiMethods: () => ({ 'tasks.list': async args => { observations.push(args.workerId); return { jobLifecycle: targets }; } }),
    apiLiveOutput: async args => { reads.push(args.runKey); if (args.runKey === 'b') throw Error('denied'); return { startByte: 4, offset: 16, fileSize: 16, fileIdentity: 'file', logs: [{ text: 'hit\n中 hit\n' }] }; } });
  const gateway = new ProjectGateway({ root: () => 'project', workers: () => [{ id: 'w' }], store: { get: () => undefined }, methods: () => ({ 'tasks.logSearch': (params, _server, context) => host.searchSelectedTaskLogs(params, context.signal) }) });
  const server = createProjectMcpServer('fixture', async (method, params) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(params.tool, params.arguments, { signal: new AbortController().signal }));
  const sdk = new Client({ name: 'logs', version: '1' }), [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport); await sdk.connect(clientTransport);
    const schema = (await sdk.listTools()).tools.find(tool => tool.name === 'task_log_search_many').outputSchema;
    const result = await sdk.callTool({ name: 'task_log_search_many', arguments: { targets, query: 'hit', recentMatches: 1 } });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    assert.equal(new AjvJsonSchemaValidator().getValidator(schema)(result.structuredContent).valid, true);
    assert.deepEqual(observations, ['w']); assert.deepEqual(reads, ['a', 'b']);
    assert.equal(result.structuredContent.results[0].workerId, 'broken');
    assert.match(result.structuredContent.results[0].error, /endpoint missing/);
    assert.equal(result.structuredContent.results[1].commandId, 'a');
    assert.equal(result.structuredContent.results[1].matchCount, 2);
    assert.equal(result.structuredContent.results[1].matches[0].line, 2);
    assert.equal(result.structuredContent.results[1].source.startByte, 4);
    assert.match(result.structuredContent.results[2].error, /denied/);
  } finally { await sdk.close(); await server.close(); }
});
