'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('bundled dependency notices resolve through a junction and skip type-only package metadata', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'g007-mcp-notices-'));
  const project = path.join(root, 'project'), modules = path.join(root, 'real', 'node_modules');
  const pkg = path.join(modules, 'sample-dependency');
  fs.mkdirSync(path.join(pkg, 'dist', 'cjs'), { recursive: true });
  fs.mkdirSync(path.join(project, 'src', 'mcp'), { recursive: true });
  fs.mkdirSync(path.join(project, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(project, 'dist', 'mcp'), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: 'sample-dependency', version: '1.2.3', license: 'MIT', main: 'dist/cjs/index.js' }));
  fs.writeFileSync(path.join(pkg, 'LICENSE'), 'fixture license text\n');
  fs.writeFileSync(path.join(pkg, 'dist', 'cjs', 'package.json'), '{"type":"commonjs"}');
  fs.writeFileSync(path.join(pkg, 'dist', 'cjs', 'index.js'), 'module.exports = 7;\n');
  for (const entry of ['Server.ts', 'ChatConfirmationEndpoint.ts']) fs.writeFileSync(path.join(project, 'src', 'mcp', entry), 'console.log(require("sample-dependency"));\n');
  fs.copyFileSync(path.join(__dirname, '../../scripts/bundle-mcp.js'), path.join(project, 'scripts', 'bundle-mcp.js'));
  fs.symlinkSync(modules, path.join(project, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const result = spawnSync(process.execPath, ['scripts/bundle-mcp.js'], { cwd: project, encoding: 'utf8', windowsHide: true,
    timeout: 10000, env: { ...process.env, NODE_PATH: path.resolve(__dirname, '../../node_modules') } });
  assert.equal(result.status, 0, result.stderr);
  const notices = fs.readFileSync(path.join(project, 'dist', 'mcp', 'THIRD-PARTY-NOTICES.txt'), 'utf8');
  assert.match(notices, /sample-dependency 1\.2\.3 \(MIT\)/);
  assert.match(notices, /fixture license text/);
  assert.doesNotMatch(notices, /undefined/);
});
