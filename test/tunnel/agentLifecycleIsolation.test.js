const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');

const companion = process.env.SIMPLE_TEST_SFTP_ROOT || process.env.SIMPLE_SFTP_REPO || path.resolve(__dirname, '../../../simple-sftp');
const controller = path.join(companion, 'agent-lifecycle.py');
const { agentPayload, agentRemoteCommand } = require(path.join(companion, 'agent-lifecycle.js'));
const request = {
  action: 'inspect', projectDir: '/project', installDir: '/project/agent', stateDir: '/project/state',
  isolatedTmuxSocket: '/project/private/service', mode: 'worker_telemetry', workerId: 'fixture',
  tmuxSession: 'fixture-agent', tmuxWindow: 'agent', host: '127.0.0.1', port: 24000,
};

test('private lifecycle requests stay on a single explicit socket and require the isolated transport', () => {
  for (const patch of [
    { action: 'stop' }, { action: 'restart' }, { action: 'ensure' }, { action: 'inspectWindow' },
    { tmuxSession: '' }, { tmuxWindow: '' }, { isolatedTmuxSocket: '' }, { isolatedTmuxSocket: null },
    { isolatedTmuxSocket: '/project/private/default' }, { host: '0.0.0.0' },
    { isolatedTmuxSocket: '/project2/private/service' }, { isolatedTmuxSocket: '/project/../other' },
    { stateDir: '/project' }, { installDir: '/elsewhere' }, { workerStateDir: '/outside' },
  ]) assert.throws(() => agentPayload({ ...request, ...patch }), /AGENT_(ISOLATION|PATH|BIND)_INVALID/);
  const source = fs.readFileSync(controller, 'utf8').replace(/\r\n/g, '\n');
  const closed = { socket: request.isolatedTmuxSocket };
  assert.throws(() => agentPayload({ ...request, isolatedClosedWindow: closed }), /AGENT_ISOLATION_INVALID/);
  const resume = { ...request, action: 'migrate', migrationDigest: 'a'.repeat(64), isolatedClosedWindow: closed };
  assert.throws(() => agentPayload({ ...resume, isolatedTmuxSocket: undefined }), /AGENT_ISOLATION_INVALID/);
  assert.equal(agentPayload(resume).isolatedClosedWindow, closed);
  assert.match(agentRemoteCommand(agentPayload(resume)), /AGENT_ISOLATED_CLOSED_WINDOW_PROTOCOL/);
  assert.match(agentRemoteCommand(agentPayload({ ...resume, action: 'inspect' })), /AGENT_ISOLATED_CLOSED_WINDOW_PROTOCOL/);
  const embedded = require('../../dist/runtime/AgentLifecycle').AGENT_LIFECYCLE_PYTHON;
  assert.equal(embedded, source.slice(0, source.indexOf('\nif __name__ == "__main__":')).trimEnd() + '\n');
  for (const action of ['inspect', 'migrate']) {
    const payload = agentPayload({ ...request, action, migrationDigest: 'a'.repeat(64) });
    assert.equal(payload.isolatedTmuxSocket, request.isolatedTmuxSocket);
    const command = agentRemoteCommand(payload);
    assert.match(command, /^exec python3 -I -B -S /);
    assert.match(command, /__name__="simple_sftp_agent_lifecycle"/);
    assert.match(command, /lifecycle_main\(\) if globals\(\)\.get\("AGENT_ISOLATED_TMUX_PROTOCOL"\)==1/);
    const packed = command.match(/base64\.b64decode\("([^"]+)"\)/)[1];
    assert.equal(zlib.inflateSync(Buffer.from(packed, 'base64')).toString('utf8').replace(/\r\n/g, '\n'), source);
  }
});

test('isolated controller binds preview to live service, mount, socket and pane without touching the default server', () => {
  const proc = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-B', '-S', '-X', 'utf8', path.join(__dirname, 'agentLifecycleIsolation.fixture.py'), controller],
    { encoding: 'utf8', windowsHide: true, timeout: 10000, input: JSON.stringify(request) });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout || String(proc.error));
  assert.equal(proc.stdout.trim(), 'ok');
});
