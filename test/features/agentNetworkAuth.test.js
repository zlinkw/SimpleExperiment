const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('non-loopback agent requests require a configured matching token', () => {
  const result = spawnSync('python', ['-B', '-X', 'utf8', path.join(__dirname, 'agentNetworkAuth.fixture.py'),
    path.resolve(__dirname, '../../src/clusterAgentRuntime.legacy.ts')], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /ok/);
});
