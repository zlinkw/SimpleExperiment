'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('structural validation cache uses the Agent interpreter even with a stale task environment', () => {
  const result = spawnSync('python', ['-B', '-X', 'utf8', path.join(__dirname, 'agentValidationEnvironmentG007.fixture.py')],
    { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
