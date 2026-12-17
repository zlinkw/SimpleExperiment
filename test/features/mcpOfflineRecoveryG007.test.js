'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { createProjectMcpServer, hostUnavailable } = require('../../src/mcp/Server.ts');
const { validateDiscovery } = require('../../src/api/LocalApiClient.ts');
const { asCliError } = require('../../src/api/LocalApiErrors.ts');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { ToolListChangedNotificationSchema } = require('@modelcontextprotocol/sdk/types.js');

test('stopped discovery and wrapped reset are offline; invalid and identity failures remain errors', () => {
  const valid={baseUrl:'http://127.0.0.1:1234',token:'fixture',status:'stopped'};
  assert.throws(() => validateDiscovery(valid), e => e.code === 'LOCAL_API_STOPPED' && hostUnavailable(e));
  assert.throws(() => validateDiscovery({...valid,baseUrl:'http://example.com:1234'}), e => !hostUnavailable(e));
  assert.equal(hostUnavailable(asCliError(Object.assign(Error('socket hang up'),{code:'ECONNRESET'}),2)),true);
  assert.equal(hostUnavailable(Error('identity mismatch')),false);
  assert.equal(hostUnavailable(Error('identity mismatch ECONNREFUSED')),false);
  assert.equal(hostUnavailable(asCliError(Object.assign(Error('timed out'),{code:'ETIMEDOUT'}),2)),false);
});

test('an offline MCP connection announces tools when its host returns without replaying calls', async () => {
  let online = false, calls = 0;
  const server = createProjectMcpServer('fixture', async method => {
    if (method !== 'mcp.catalog') { calls++; return { ok: true }; }
    if (!online) throw Object.assign(Error('offline'), { code: 'ECONNREFUSED' });
    return [{ name: 'project_status', description: 'status', inputSchema: { type: 'object' } }];
  }, undefined, e => e.code === 'ECONNREFUSED');
  const client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  let notify;
  const changed = new Promise(resolve => { notify = resolve; });
  client.setNotificationHandler(ToolListChangedNotificationSchema, () => notify());
  try {
    await Promise.all([server.connect(a), client.connect(b)]);
    assert.deepEqual((await client.listTools()).tools, []);
    online = true;
    await changed;
    assert.equal((await client.listTools()).tools[0].name, 'project_status');
    assert.equal(calls, 0);
  } finally { await client.close(); await server.close(); }
});

test('an identity failure remains visible instead of appearing offline', async () => {
  const server = createProjectMcpServer('fixture', async () => { throw Error('identity mismatch'); }, undefined, e => e.code === 'ECONNREFUSED');
  const client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(a), client.connect(b)]);
    await assert.rejects(client.listTools(), /identity mismatch/);
  } finally { await client.close(); await server.close(); }
});

test('slow recovery probes never overlap and closure suppresses late notifications', async () => {
  let calls = 0, release, notify = 0;
  const pending = new Promise(resolve => { release = resolve; });
  const server = createProjectMcpServer('fixture', async () => {
    calls++;
    if (calls === 1) throw Object.assign(Error('offline'), { code: 'ECONNREFUSED' });
    return pending;
  }, undefined, hostUnavailable);
  const client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  client.setNotificationHandler(ToolListChangedNotificationSchema, () => { notify++; });
  try {
    await Promise.all([server.connect(a), client.connect(b)]);
    assert.deepEqual((await client.listTools()).tools, []);
    await new Promise(resolve => setTimeout(resolve, 10600));
    assert.equal(calls, 2);
    await client.close();
    release([]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notify, 0);
  } finally { release([]); await client.close(); await server.close(); }
});
