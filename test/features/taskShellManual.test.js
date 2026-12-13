const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {spawnSync} = require('node:child_process');
test('protocol 2 uses a non-login shell and requires real Conda activation', () => {
  const file = path.resolve(__dirname, 'taskShellManual.fixture.py');
  const linux = p => '/mnt/' + p[0].toLowerCase() + p.slice(2).replace(/\\/g, '/');
  const command = process.platform === 'win32' ? 'wsl.exe' : 'python3';
  const args = process.platform === 'win32' ? ['--distribution', process.env.SIMPLE_TEST_WSL_DISTRO || 'Ubuntu-Codex', '--exec', 'python3', linux(file)] : [file];
  const result = spawnSync(command, args, {encoding:'utf8', timeout:10000, windowsHide:true});
  assert.equal(result.status, 0, result.stderr || String(result.error || ''));
  assert.deepEqual(JSON.parse(result.stdout), {nonLogin:true, activated:true, missingCondaRejected:true});
});
