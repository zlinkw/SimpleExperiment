const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
test('new submissions require matching non-login Agent and live Scheduler, without blocking old cancellation', () => {
  const result = spawnSync('python', ['-B','-X','utf8',path.join(__dirname,'manualShellCapability.fixture.py')], {encoding:'utf8',timeout:10000,windowsHide:true});
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(JSON.parse(result.stdout).mixedRuntimeRejected, true);
});
