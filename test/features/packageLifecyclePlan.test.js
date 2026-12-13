const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('package entries compile and assemble without scheduling tests or WSL', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../../scripts/test-workflow.json'), 'utf8'));
  for (const name of ['package', 'package:assemble']) {
    const entry = manifest.entries[name];
    assert.equal(entry.phases.compile.gates, '@compile');
    assert.equal(entry.phases.fullCheck, undefined);
    assert.deepEqual(entry.prereq || [], []);
    assert.equal(entry.requiresReceiptForEntry, undefined);
    assert.deepEqual(entry.phases.assemble.gates, [
      'node scripts/package-vsce.js', 'node scripts/verify-vsix-manifest.js', 'npm run verify:package-runtime',
    ]);
  }
  assert.ok(manifest.entries['check:full'].phases.fullCheck.extraFiles.length);
  const runner = fs.readFileSync(path.join(__dirname, '../../scripts/test-workflow.js'), 'utf8');
  const packager = fs.readFileSync(path.join(__dirname, '../../scripts/package-vsce.js'), 'utf8');
  assert.match(packager, /Packaged: \$\{path\.basename\(target\)\}/);
  const verifier = fs.readFileSync(path.join(__dirname, '../../scripts/verify-vsix-runtime.js'), 'utf8');
  for (const source of [packager, verifier]) assert.match(source, /cwd: stagePackageInputs\(root\)/);
  assert.match(runner, /injectedArgs = \[\.\.\.resolved\.args, "--vsix", vsix\]/);
  assert.match(runner, /path\.basename\(vsix\) !== want/);
});

test('VSCE staging preserves runtime inputs and only the selected generated readme under simple_cluster', () => {
  const root = path.resolve(__dirname, '../..');
  const { stagePackageInputs } = require('../../scripts/package-inputs');
  const { ensureGeneratedReadme, GENERATED_README_REL_PATH } = require('../../scripts/package-minimal-readme');
  ensureGeneratedReadme(root);
  const stage = stagePackageInputs(root);
  assert.deepEqual(fs.readdirSync(path.join(stage, 'simple_cluster')), ['packaging']);
  assert.deepEqual(fs.readdirSync(path.join(stage, 'simple_cluster/packaging')), ['minimal-readme.md']);
  for (const file of ['package.json', '.vscodeignore', 'dist/extension.js', 'scripts/check-static.js',
    'scripts/command-plan-static.js', GENERATED_README_REL_PATH]) {
    assert.deepEqual(fs.readFileSync(path.join(stage, file)), fs.readFileSync(path.join(root, file)));
  }
});
