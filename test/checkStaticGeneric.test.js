const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { inspectCommandPlan } = require('../scripts/command-plan-static');

function check(plan) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'se-static-command-'));
  return inspectCommandPlan(plan, root);
}

test('static check accepts a declared command without research-specific fields', () => {
  const findings = check('plan_id: demo\nname: demo\ncommand: echo hello\noutput_dir: outputs/demo\noutputs: []\n');
  assert.deepEqual(findings, []);
});

test('configured PLAN directory excludes other YAML and archived plans', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'se-static-dir-'));
  const plans = path.join(root, 'custom', 'jobs');
  fs.mkdirSync(path.join(plans, '_archived'), { recursive: true });
  fs.writeFileSync(path.join(plans, 'active.yaml'), 'name: active\n', 'utf8');
  fs.writeFileSync(path.join(plans, '_archived', 'old.yaml'), 'name: old\n', 'utf8');
  fs.mkdirSync(path.join(root, 'experiments'), { recursive: true });
  fs.writeFileSync(path.join(root, 'experiments', 'config.yaml'), 'learning_rate: 1\n', 'utf8');
  const source = fs.readFileSync(path.resolve('scripts/check-static.js'), 'utf8');
  const start = source.indexOf('const EXCLUDE_DIR_NAMES =');
  const end = source.indexOf('\nfunction main()', start);
  assert.ok(start >= 0 && end > start);
  const find = vm.runInNewContext(source.slice(start, end) + '\nfindPlanFiles', { fs, path });
  assert.deepEqual(Array.from(find(root, 'custom/jobs'), file => path.relative(root, file)), [path.join('custom', 'jobs', 'active.yaml')]);
  assert.throws(() => find(root, '../outside'), /越出项目/);
});

test('static check reports malformed declarations and unsafe output paths', () => {
  for (const plan of [
    'plan_id: demo\nname: demo\ncommand: echo hello\noutput_dir: ../outside\noutputs: []\n',
    'plan_id: demo\nname: demo\ncommand: echo hello\noutput_dir: "..\\\\outside"\noutputs: []\n',
    'plan_id: demo\nname: demo\ncommand: echo hello\noutput_dir: outputs/demo\nmatrix: {x: []}\n',
    'plan_id: demo\nname: demo\ncommand: echo hello\noutput_dir: outputs/demo\nworking_dir: missing\n',
    'plan_id: demo\nname: demo\ncommand: echo hello\noutput_dir: outputs/demo\ngpu: 1.5\n',
  ]) {
    const findings = check(plan);
    assert.ok(findings.length);
  }
});
