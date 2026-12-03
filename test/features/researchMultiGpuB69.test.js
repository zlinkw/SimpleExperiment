const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { spawnSync } = require('node:child_process');

test('versioned multi-card admission preserves the old scheduler safety boundary', () => {
  const fixture = path.resolve(__dirname, 'b69MultiGpu.fixture.py'), root = path.resolve(__dirname, '../..');
  const result = spawnSync('python', ['-B', '-X', 'utf8', fixture, root], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || String(result.error || ''));
  assert.deepEqual(JSON.parse(result.stdout), { ok: true });
});
