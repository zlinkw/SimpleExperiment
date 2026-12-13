const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {spawnSync} = require('node:child_process');
test('stop recovery requires the exact absent window and retained cancellation fence', () => {
  const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-B', '-X', 'utf8', path.join(__dirname, 'stopObservationRecovery.fixture.py')],
    {encoding:'utf8', timeout:10000, windowsHide:true});
  assert.equal(result.status, 0, result.stderr || String(result.error || ''));
  assert.deepEqual(JSON.parse(result.stdout), {confirmed:true, unconfirmedRejected:true});
});
