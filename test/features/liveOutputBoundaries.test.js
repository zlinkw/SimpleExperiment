const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { spawnSync } = require('node:child_process');
const method = require('../_helpers/legacyMethod');
require('../_helpers/registerTsRequire');
const { MultiEndpointRealtimeClient } = require('../../src/tunnel/MultiEndpointRealtimeClient.legacy.ts');

test('UTF-8 log pages preserve byte cursors across boundaries and appended characters', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'g005-b13-utf8-'));
  const script = path.join(dir, 'check.py');
  fs.writeFileSync(script, String.raw`import ast, os, sys
source = open(sys.argv[1], encoding='utf-8').read()
start = source.index('def read_utf8_log_page(')
end = source.index('\ndef ', start + 1)
module = ast.parse(source[start:end])
scope = {'os': os}
exec(compile(module, '<log-page>', 'exec'), scope)
read = scope['read_utf8_log_page']
name = os.path.join(os.path.dirname(__file__), 'sample.log')
limit = 256 * 1024
with open(name, 'wb') as f: f.write(b'a' * (limit - 1) + '中文'.encode() + b'z')
offset, first = read(name, 0)
assert offset == limit - 1 and first == 'a' * (limit - 1)
offset2, second = read(name, offset)
assert second == '中文z' and offset2 == limit + 6
assert first + second == 'a' * (limit - 1) + '中文z'
with open(name, 'wb') as f: f.write(b'x' + '中'.encode() + b'b' * (limit - 2))
offset, tail = read(name, 0, True)
assert tail.startswith('中') and tail.endswith('b') and '\ufffd' not in tail and offset == limit + 2
offset2, rest = read(name, offset, True)
assert rest == '' and offset2 == offset
with open(name, 'wb') as f: f.write(b'pre' + '中😀'.encode() + b'end')
assert read(name, 4) == (13, '中😀end')
assert read(name, 7) == (13, '😀end')
with open(name, 'wb') as f: f.write(b'pre' + '中'.encode()[:2])
offset, text = read(name, 3)
assert (offset, text) == (3, '')
with open(name, 'ab') as f: f.write('中'.encode()[2:] + b'!')
assert read(name, offset) == (7, '中!')
with open(name, 'wb') as f: f.write(b'X\xffY')
assert read(name, 0) == (3, 'X\ufffdY')
offset, text, meta = read(name, 0, True, True)
assert (offset, text, meta['startByte'], meta['fileSize']) == (3, 'X\ufffdY', 0, 3)
assert meta['fileIdentity'] == '%s:%s' % (os.stat(name).st_dev, os.stat(name).st_ino)
with open(name, 'ab') as f: f.write('中'.encode())
offset2, text2, meta2 = read(name, offset, True, True)
assert text2 == '中' and offset2 == 6 and meta2['startByte'] == offset and meta2['fileIdentity'] == meta['fileIdentity']
with open(name, 'wb') as f: pass
empty_offset, _, empty_meta = read(name, 0, True, True)
assert empty_offset == 0 and empty_meta['startByte'] == 0
with open(name, 'ab') as f: f.write(b'A' * (limit + 8))
offset3, text3, meta3 = read(name, 0, True, True, True)
assert offset3 == limit and len(text3) == limit and meta3['startByte'] == 0 and meta3['fileIdentity'] == empty_meta['fileIdentity']
offset4, text4, meta4 = read(name, 2, True, True, True, 7)
assert (offset4, text4, meta4['startByte']) == (7, 'AAAAA', 2)
try: read(name, 2, True, True, True, limit + 100)
except ValueError as exc: assert str(exc) == 'LOG_RANGE_UNAVAILABLE'
else: raise AssertionError('unavailable range accepted')
with open(name, 'wb') as f: f.write(b'Traceback (most recent call last):\nValueError: bad input\n')
start = source.index('def worker_task_failure_diagnostic(')
end = source.index('\ndef ', start + 1)
scope.update({'worker_task_console_log': lambda command_id: 'logs/' + command_id + '.log', 'safe_project_path': lambda root, relative: name})
exec(compile(ast.parse(source[start:end]), '<failure-diagnostic>', 'exec'), scope)
diagnostic = scope['worker_task_failure_diagnostic']('project', {'commandId':'cmd', 'runKey':'cmd', 'logPath':'logs/cmd.log'})['failureDiagnostic']
assert diagnostic['commandId'] == 'cmd' and diagnostic['runKey'] == 'cmd' and diagnostic['logPath'] == 'logs/cmd.log'
assert diagnostic['message'] == 'ValueError: bad input' and 'Traceback' in diagnostic['traceback']
`, 'utf8');
  const runtime = path.join(__dirname, '../../src/clusterAgentRuntime.legacy.ts');
  const result = spawnSync('python', ['-X', 'utf8', script, runtime], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});

test('live output rejects late project, connection, Worker and cancellation results before caching', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const code = 'class Host {' + method(source, 'queryLiveOutput(') + method(source, 'reloadProjectContextAfterWorkspaceChange(') + '}; Host';
  const Host = vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    { AbortSignal, isDeepStrictEqual: require('node:util').isDeepStrictEqual, UiCommandCancelled: Error,
      TunnelEndpointRegistry_1: { buildTunnelEndpointRegistry: setup => ({ workers: setup.workerTunnels.map(row => ({
        id: row.id, enabled: row.enabled !== false, ssh: { host: row.workerHost, user: row.workerUser, port: row.workerSshPort, sshConfigAlias: row.sshConfigAlias },
        tunnel: { localHost: row.localForwardHost, localPort: row.localForwardPort, remoteHost: row.remoteAgentHost, remotePort: row.remoteAgentPort },
      })) }) } });
  async function scenario(change) {
    let resolve, sent, updates = 0;
    const pending = new Promise(r => { resolve = r; });
    const client = Object.create(MultiEndpointRealtimeClient.prototype);
    client.endpoints = [{ id: 'w', role: 'worker' }, { id: 'other', role: 'worker' }];
    client.endpointById = new Map(client.endpoints.map(row => [row.id, row]));
    client.clients = new Map([['w', { getLiveOutput: async (...args) => { sent = args; return pending; }, disconnect: async () => {} }], ['other', { disconnect: async () => {} }]]);
    client.mergedState = { logs: {}, lastSeq: 0 };
    client.protectedLogKeys = [];
    client.liveOutputGeneration = 0;
    client.onState = () => { updates++; };
    client.updateMergedState = () => {};
    const host = new Host(), controller = new AbortController();
    host.client = client;
    host.setupConfig = { workerTunnels: [{ id: 'w', workerHost: 'one' }, { id: 'other', workerHost: 'two' }] };
    host.realtimeEndpoints = () => client.endpoints.map(row => ({ ...row, token: host.token }));
    host.captureProjectContext = () => ({ root: 'old', generation: 1, signal: controller.signal });
    let current = true;
    host.projectContextIsCurrent = () => current;
    host.resolveWorkerEndpointId = id => id;
    const incoming = new AbortController();
    const result = host.queryLiveOutput('run', 4, 'w', { signal: incoming.signal,
      validateResult: change === 'identity' ? () => { throw Error('file identity changed'); } : undefined });
    assert.equal(sent[0], 'run'); assert.equal(sent[1], 4);
    let workspaceChange, releaseRefresh;
    if (change === 'workspace') {
      host.resetProjectContextInMemory = () => { current = false; controller.abort(); };
      host.loadTunnelConfig = () => ({}); host.loadSetupConfig = () => host.setupConfig;
      host.invalidateSimpleSftpCapability = () => {}; host.projectTopologyAssessment = () => ({ mode: 'worker' });
      host.localApiServer = { refreshWorkspace: () => new Promise(r => { releaseRefresh = r; }) };
      host.resetClient = () => { host.client = {}; };
      host.bootstrapProjectLocalUiState = async () => {}; host.refreshLocalPlanMetadata = async () => {};
      host.ensureSelectedPlanFileWatchers = () => {}; host.isRealtimeMode = () => false; host.postState = () => {};
      workspaceChange = host.reloadProjectContextAfterWorkspaceChange();
      assert.equal(host.client, client, 'refreshWorkspace is still waiting before client reset');
    }
    if (change === 'disconnect') await client.disconnect('test');
    if (change === 'worker') host.setupConfig.workerTunnels[0].workerHost = 'changed';
    if (change === 'alias') host.resolveWorkerEndpointId = () => 'other';
    if (change === 'connection') host.token = 'changed';
    if (change === 'presentation') { host.setupConfig.workerTunnels[0].displayName = 'renamed'; host.setupConfig.workerTunnels[0].gpuCardOverrides = { '0': 2 }; }
    if (change === 'cancel') incoming.abort();
    resolve({ text: 'visible', offset: 11 });
    if (change && change !== 'presentation') { await assert.rejects(result); assert.equal(updates, 0); assert.deepEqual(client.mergedState.logs, {}); }
    else { assert.equal((await result).text, 'visible'); assert.equal(updates, 1); assert.equal(client.mergedState.logs.run.offset, 11); }
    if (workspaceChange) { releaseRefresh(); await workspaceChange; }
  }
  for (const change of ['', 'workspace', 'disconnect', 'worker', 'alias', 'connection', 'cancel', 'presentation', 'identity']) await scenario(change);
});

test('explicit resume from byte zero and original byte end reach the Worker HTTP query', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/tunnel/TunnelClient.legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('tunnel.ts', source, ts.ScriptTarget.Latest, true); let implementation;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'getLiveOutput' && node.body) implementation = node.getText(tree); ts.forEachChild(node, visit); })(tree); assert.ok(implementation);
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + implementation + '}; Host', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText, { URLSearchParams });
  const host = new Host(); let request;
  host.requestJson = async (url) => { request = url; return {}; };
  await host.getLiveOutput('task', 0, {resume:true, until:5});
  const query = new URLSearchParams(request.split('?')[1]); assert.equal(query.get('since'),'0'); assert.equal(query.get('resume'),'1'); assert.equal(query.get('until'),'5');
});
