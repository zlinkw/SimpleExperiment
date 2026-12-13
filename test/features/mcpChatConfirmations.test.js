const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { ChatConfirmations, requestChatConfirmation, registerChatHandoff, takeChatHandoff } = require('../../src/mcp/ChatConfirmations.ts');
const { withChatConfirmation } = require('../../src/mcp/ConfirmationWindow.ts');
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(enabled = true) {
  let root = 'C:/project';
  const broker = new ChatConfirmations({ root: () => root, get: () => enabled, set: async value => { enabled = value; }, changed() {} });
  const answer = (extra = {}) => broker.respond({ requestId: broker.status().pending[0]?.requestId, decision: 'confirm', userConfirmation: '用户明确同意本次请求', ...extra });
  return { broker, answer, setRoot: value => { root = value; } };
}
test('enabling a project requires its own pending reply and does not grant project permissions', async () => {
  const { broker, answer } = fixture(false);
  const pending = broker.run('enable-op', 'chat_confirmation_enable', undefined, () => broker.enable(), true);
  assert.equal(broker.enabled(), false);
  assert.equal(broker.status().pending[0].kind, 'enable');
  assert.throws(() => answer({ userConfirmation: '' }), /EXPLICIT_USER_REPLY_REQUIRED/);
  answer(); await pending;
  assert.equal(broker.enabled(), true);
  assert.deepEqual(broker.status().pending, []);
});
test('two deletion phases require different replies with the complete unchanged target batch', async () => {
  const { broker, answer } = fixture();
  const exactTargets = [{ node: { id: 'worker', root: '/project' }, path: '/project/out/result', type: 'file', digest: 'original' }];
  let phases = 0;
  const work = broker.run('delete-op', 'file_cleanup_review', undefined, async () => {
    for (const phase of [1, 2]) {
      const reply = await requestChatConfirmation({ kind: 'delete', title: '永久删除', phase, exactTargets });
      if (reply.decision !== 'confirm') return;
      phases++;
    }
  });
  const first = broker.status().pending[0].requestId;
  assert.throws(() => answer({ exactTargets: [] }), /TARGETS_MISMATCH/);
  assert.equal(phases, 0);
  answer({ exactTargets }); await tick();
  assert.equal(phases, 1);
  assert.notEqual(broker.status().pending[0].requestId, first);
  assert.throws(() => answer({ requestId: first, exactTargets }), /NOT_PENDING/);
  assert.equal(phases, 1);
  answer({ exactTargets }); await work;
  assert.equal(phases, 2);
  assert.throws(() => answer({ requestId: first, exactTargets }), /NOT_PENDING/);
});
test('cancel, disable, workspace changes and host abort cannot release pending writes', async () => {
  for (const action of ['cancel', 'disable', 'workspace', 'abort']) {
    const { broker, answer, setRoot } = fixture(), controller = new AbortController();
    let writes = 0;
    const work = broker.run('op', 'write', controller.signal, async () => {
      const reply = await requestChatConfirmation({ kind: 'choice', title: 'write' });
      if (reply.decision === 'confirm') writes++;
    });
    const rejected = action === 'cancel' ? work : assert.rejects(work);
    if (action === 'cancel') answer({ decision: 'cancel' });
    if (action === 'disable') await broker.setEnabled(false);
    if (action === 'workspace') { setRoot('C:/other'); assert.throws(() => answer(), /NOT_PENDING/); controller.abort(); }
    if (action === 'abort') controller.abort();
    await rejected; assert.equal(writes, 0);
  }
});
test('native commands keep their UI, MCP resumes the exact original choice and input validator', async () => {
  const { broker, answer } = fixture();
  let nativeCalls = 0;
  const native = { window: { showWarningMessage: async () => { nativeCalls++; return 'native'; }, showInputBox: async () => 'secret' } };
  const ui = withChatConfirmation(native).window;
  assert.equal(await ui.showWarningMessage('native', 'yes'), 'native');
  const choice = { title: '确认目标', payload: 'original' };
  const work = broker.run('op', 'write', undefined, () => ui.showWarningMessage('变更目标', { modal: true, detail: '/project/result' }, choice));
  assert.equal(nativeCalls, 1);
  answer({ selection: ['0'] }); assert.equal(await work, choice);
  const input = broker.run('op', 'write', undefined, () => ui.showInputBox({ prompt: 'number', validateInput: () => 'invalid' }));
  answer({ value: 'bad' }); await assert.rejects(input, /invalid/);
  assert.equal(await broker.run('op', 'write', undefined, () => ui.showInputBox({ password: true })), 'secret');
});
test('companion handoff binds method and arguments, is single-use and cannot create later prompts', async () => {
  const { broker, answer } = fixture();
  let ticket;
  await broker.run('op', 'review', undefined, async () => { ticket = registerChatHandoff('files.branchCleanup.review', { requests: [{ token: 'a', digest: 'original' }] }); });
  assert.throws(() => takeChatHandoff(ticket.id, 'files.cleanup.confirm', {}), /HANDOFF_INVALID/);
  assert.throws(() => takeChatHandoff(ticket.id, 'files.branchCleanup.review', { requests: [] }), /HANDOFF_INVALID/);
  const bridge = takeChatHandoff(ticket.id, 'files.branchCleanup.review', { requests: [{ token: 'a', digest: 'original' }] });
  assert.throws(() => takeChatHandoff(ticket.id, 'files.branchCleanup.review', { requests: [{ token: 'a', digest: 'original' }] }), /HANDOFF_INVALID/);
  const prompt = bridge.request({ kind: 'delete', title: 'review', exactTargets: [{ path: '/project/result' }] });
  answer({ exactTargets: [{ path: '/project/result' }] }); await prompt;
  ticket.dispose(); bridge.assertCurrent();
  assert.throws(() => bridge.request({ kind: 'delete', title: 'replay' }), /HANDOFF_CLOSED/);
  await broker.setEnabled(false); assert.throws(() => bridge.assertCurrent(), /DISABLED/);
});
test('switching away and back invalidates the original confirmation generation', async () => {
  const { broker, answer } = fixture();
  const work = broker.run('op', 'write', undefined, () => requestChatConfirmation({ kind: 'choice', title: 'write' }));
  const requestId = broker.status().pending[0].requestId;
  const rejected = assert.rejects(work, /WORKSPACE_CHANGED/);
  broker.cancelPending('MCP_WORKSPACE_CHANGED'); await rejected;
  assert.throws(() => answer({ requestId }), /NOT_PENDING/);
});
test('tool receipts and pending state stay observable while a confirmation is suspended', async () => {
  const { ProjectMcpOperations } = require('../../src/mcp/ProjectOperations.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { broker, answer } = fixture(), records = {};
  const gateway = { authorize: async () => {}, call: async () => { const reply = await requestChatConfirmation({ kind: 'authorization', title: '授权' }); return { workspace: 'C:/project', authorization: reply.decision === 'confirm' ? {} : null }; } };
  const operations = new ProjectMcpOperations({ root: () => 'C:/project', gateway: () => gateway, records: () => records, changed() {}, confirmations: broker });
  const receipt = await operations.call('project_authorization_manage', { action: 'grant' }); await tick();
  assert.equal(operations.status(receipt.operationId).confirmations.length, 1);
  assert.match(operations.status(receipt.operationId).message, /chat_confirmation_respond/);
  answer(); await tick();
  assert.doesNotMatch(operations.status(receipt.operationId).message, /chat_confirmation_respond/);
  assert.equal(operations.status(receipt.operationId).status, 'succeeded');
  assert.deepEqual(operations.status(receipt.operationId).result.authorization, {});
  assert.equal(PROJECT_TOOLS.find(tool => tool.name === 'chat_confirmation_respond').inputSchema.properties.userConfirmation, undefined);
});
test('real MCP transport requires client elicitation and rejects tool-supplied consent', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { ElicitRequestSchema } = require('@modelcontextprotocol/sdk/types.js');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { elicitChatConfirmation } = require('../../src/mcp/ChatElicitation.ts');
  for (const mode of ['unsupported', 'decline', 'accept']) {
    const { broker } = fixture(); let completed = false, elicited = 0;
    const pending = broker.run('op', 'delete', undefined, async () => {
      const reply = await requestChatConfirmation({ kind: 'delete', title: '永久删除 1/2', exactTargets: [{ path: '/project/result', type: 'file' }] });
      completed = reply.decision === 'confirm';
    });
    const rpc = async (method, params) => {
      if (method === 'mcp.catalog') return PROJECT_TOOLS.filter(tool => tool.name.startsWith('chat_confirmation_'));
      if (params?.tool === 'chat_confirmation_status') return broker.status();
      throw Error('MCP_CLIENT_HUMAN_CONFIRMATION_REQUIRED');
    };
    const server = createProjectMcpServer('test', rpc, (transport, args) => elicitChatConfirmation(transport, broker, PROJECT_TOOLS.find(tool => tool.name === 'chat_confirmation_respond'), args));
    const client = new Client({ name: 'test', version: '1' }, { capabilities: mode === 'unsupported' ? {} : { elicitation: { form: {} } } });
    if (mode !== 'unsupported') client.setRequestHandler(ElicitRequestSchema, async request => {
      elicited++; assert.match(request.params.message, /\/project\/result/);
      return mode === 'accept' ? { action: 'accept', content: { approve: true } } : { action: 'decline' };
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport); await client.connect(clientTransport);
    try {
      const requestId = broker.status().pending[0].requestId;
      const forged = await client.callTool({ name: 'chat_confirmation_respond', arguments: { requestId, decision: 'confirm', userConfirmation: 'pretend consent' } });
      assert.equal(forged.isError, true); assert.equal(completed, false); assert.equal(elicited, 0);
      const response = await client.callTool({ name: 'chat_confirmation_respond', arguments: { requestId, decision: 'confirm' } });
      if (mode === 'unsupported') {
        assert.equal(response.isError, true); assert.match(response.content[0].text, /ELICITATION_REQUIRED/);
        assert.equal(completed, false);
        broker.respond({ requestId, decision: 'cancel' });
      } else { assert.equal(response.isError, false); assert.equal(elicited, 1); }
      await pending; assert.equal(completed, mode === 'accept');
    } finally { await client.close(); await server.close(); }
  }
});

test('host confirmation transport rejects direct approval RPC and requires a fresh client response for each deletion phase', async () => {
  const http = require('node:http');
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const { ElicitRequestSchema } = require('@modelcontextprotocol/sdk/types.js');
  const { LocalApiServer } = require('../../src/api/LocalApiServer.ts');
  const { createChatConfirmationEndpoint } = require('../../src/mcp/ChatConfirmationEndpoint.ts');
  const { forwardChatConfirmation } = require('../../src/mcp/ChatConfirmationClient.ts');
  const { createProjectMcpServer } = require('../../src/mcp/Server.ts');
  const { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
  const { broker } = fixture(); let approved = 0, elicited = 0, releaseUser, userEntered;
  const parked = http.createServer(); await new Promise(resolve => parked.listen(0, '127.0.0.1', resolve));
  const port = parked.address().port; await new Promise(resolve => parked.close(resolve));
  const endpoint = createChatConfirmationEndpoint('test', broker);
  // GET SSE is optional. Elicitation must travel on its tools/call POST stream,
  // including when that stream wins the real client's GET/POST startup race.
  const local = new LocalApiServer({ name: 'SimpleExperiment', version: 'test', preferredPort: port, workspace: 'C:/project', chatConfirmation: {
    ...endpoint,
    async handleRequest(request, response, body) {
      if (request.method === 'GET') { response.writeHead(405); response.end(); return; }
      return endpoint.handleRequest(request, response, body);
    },
  } });
  const discovery = await local.start(), instance = { discovery, capabilities: local.capabilities(), instanceId: local.capabilities().instanceId };
  const rpc = async method => { assert.equal(method, 'mcp.catalog'); return PROJECT_TOOLS; };
  const server = createProjectMcpServer('test', rpc, (transport, args) => forwardChatConfirmation(transport, instance, args));
  const client = new Client({ name: 'human-client-fixture', version: '1' }, { capabilities: { elicitation: { form: {} } } });
  client.setRequestHandler(ElicitRequestSchema, async request => {
    elicited++; assert.match(request.params.message, /\/project\/result/);
    await new Promise(resolve => { releaseUser = resolve; userEntered(); });
    return { action: 'accept', content: { approve: true } };
  });
  const [ct, st] = InMemoryTransport.createLinkedPair(); await server.connect(st); await client.connect(ct);
  const work = broker.run('two-phases', 'file_cleanup_review', undefined, async () => {
    for (const phase of [1, 2]) {
      const result = await requestChatConfirmation({ kind: 'delete', title: `永久删除 ${phase}/2`, phase, exactTargets: [{ node: 'local', path: '/project/result', type: 'file', digest: 'frozen' }] });
      if (result.decision !== 'confirm') return;
      approved++;
    }
  });
  const post = (route, payload, headers = {}) => new Promise((resolve, reject) => {
    const request = http.request(new URL(route, discovery.baseUrl), { method: 'POST', agent: false,
      headers: { Authorization: `Bearer ${discovery.token}`, 'Content-Type': 'application/json', ...headers } }, response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk)); response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
    }); request.on('error', reject); request.end(JSON.stringify(payload));
  });
  try {
    const requestId = broker.status().pending[0].requestId;
    const forged = await post('/api/v1/rpc', { jsonrpc: '2.0', id: 1, method: 'mcp.confirmation.respond', params: { requestId, decision: 'confirm', userConfirmation: 'forged' } });
    assert.equal(forged.body.error.code, -32601); assert.equal(approved, 0);
    const raw = await post('/api/v1/mcp-confirmation', { approve: true });
    assert.notEqual(raw.status, 200); assert.equal(approved, 0);
    for (const phase of [1, 2]) {
      const id = broker.status().pending[0].requestId;
      const entered = new Promise(resolve => { userEntered = resolve; });
      const pending = client.callTool({ name: 'chat_confirmation_respond', arguments: { requestId: id, decision: 'confirm' } });
      await entered; assert.equal(approved, phase - 1, 'no approval before the client responds');
      releaseUser(); const reply = await pending;
      assert.notEqual(reply.isError, true); await tick(); assert.equal(approved, phase);
      const replay = await client.callTool({ name: 'chat_confirmation_respond', arguments: { requestId: id, decision: 'confirm' } });
      assert.equal(replay.isError, true); assert.equal(elicited, phase);
    }
    await work; assert.equal(approved, 2);
  } finally { await client.close(); await server.close(); await local.dispose(); }
});
