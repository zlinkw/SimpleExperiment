const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run, script } = require('./check-static-contract.cjs');

const reportRel = 'simple_cluster/check_reports/check-static-latest.md';
const good = 'plan_id: demo\nname: demo\ncommand: echo hello\noutput_dir: outputs/demo\noutputs: []\n';
function fixture() { return fs.mkdtempSync(path.join(os.tmpdir(), 'se-static-contract-')); }
function write(root, rel, value) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value, 'utf8');
}
function json(root, args = []) {
  const result = run(root, ['--json', ...args]);
  return { ...result, report: JSON.parse(result.stdout) };
}

test('empty project, warning policy, text and JSON exit status', () => {
  const root = fixture();
  const result = json(root);
  assert.equal(result.status, 0);
  assert.equal(result.report.overall, 'passed');
  assert.ok(result.report.warnings.some(item => item.id === 'no_plan_files'));
  assert.equal(result.report.reportWritten, false);
  assert.match(run(root).stdout, /overall=passed/);
  const strict = json(root, ['--fail-on-warning']);
  assert.equal(strict.status, 1);
  assert.equal(strict.report.overall, 'failed');
  assert.equal(strict.report.reportWritten, true);
});

test('configured PLAN directory selects active files and excludes other YAML', () => {
  const root = fixture();
  write(root, 'custom/jobs/active.yaml', good);
  write(root, 'custom/jobs/_archived/old.yaml', 'not a plan\n');
  write(root, 'experiments/config.yaml', 'learning_rate: 0.1\n');
  write(root, 'work_dirs/plans/ignored.yaml', 'bad\n');
  const result = json(root, ['--plan-dir', 'custom/jobs']);
  assert.equal(result.status, 0);
  assert.deepEqual(result.report.planFiles, ['custom/jobs/active.yaml']);
  assert.equal(result.report.summary.plans, 1);
  assert.throws(() => run(root, ['--plan-dir', '../outside']), /越出项目/);
  const discovered = json(root);
  assert.equal(discovered.report.summary.plans, 0);
});

test('invalid declarations and unsafe output paths produce visible failures', () => {
  const root = fixture();
  write(root, 'experiments/plans/bad.yaml', good.replace('outputs/demo', '../outside'));
  const result = json(root);
  assert.equal(result.status, 1);
  assert.equal(result.report.overall, 'failed');
  assert.ok(result.report.errors.some(item => item.id === 'command_path_invalid'));
  assert.equal(result.report.reportWritten, true);
  write(root, 'experiments/plans/bad.yaml', 'plan_id: [unterminated\n');
  const malformed = json(root);
  assert.equal(malformed.status, 1);
  assert.ok(malformed.report.errors.some(item => /无法解析/.test(item.message)));
  for (const unsafe of ['.', 'C:/outside', '..\\outside']) {
    write(root, 'experiments/plans/bad.yaml', good.replace('outputs/demo', JSON.stringify(unsafe)));
    const rejected = json(root);
    assert.equal(rejected.status, 1);
    assert.ok(rejected.report.errors.some(item => item.id === 'command_path_invalid'));
  }
});

test('a linked path cannot escape the project boundary', () => {
  const root = fixture(), outside = fixture();
  fs.symlinkSync(outside, path.join(root, 'jump'), 'junction');
  write(root, 'experiments/plans/bad.yaml', good.replace('outputs/demo', 'jump/result'));
  const result = json(root);
  assert.equal(result.status, 1);
  assert.ok(result.report.errors.some(item => item.id === 'command_path_invalid' && /链接越出/.test(item.message)));
  assert.throws(() => run(root, ['--plan-dir', 'jump']), /链接越出/);
});

test('report preserves findings, source and location; repeated findings are represented', () => {
  const root = fixture();
  write(root, 'experiments/plans/a.yaml', good.replace('outputs/demo', '/outside'));
  write(root, 'experiments/plans/b.yaml', good.replace('outputs/demo', '/outside'));
  const result = json(root);
  const md = fs.readFileSync(path.join(root, reportRel), 'utf8');
  assert.equal(result.report.errors.filter(row => row.id === 'command_path_invalid').length, 2);
  assert.equal(result.report.checkerSource, 'scripts/check-static.js');
  assert.ok(md.includes('- checkerSource: scripts/check-static.js'));
  assert.ok(md.includes(`summary: errors=${result.report.summary.errors} warnings=${result.report.summary.warnings} infos=${result.report.summary.infos} plans=${result.report.summary.plans}`));
  assert.ok(md.includes('- reportWritten: true'));
  assert.ok(md.includes('## errors (' + result.report.errors.length + ')'));
  assert.ok(md.includes('command_path_invalid'));
  assert.ok(md.includes('scripts/command-plan-static.js:'));
  assert.ok(md.includes('experiments/plans/a.yaml'));
  assert.ok(md.includes('experiments/plans/b.yaml'));
  assert.ok(md.includes('experiments/plans/a.yaml#L4'));
  assert.ok(md.includes('[NEW]') && md.includes('[DUP]'));
  assert.ok(!md.includes('#L0'));
  assert.match(md, /矩阵展开.*远端/);
  assert.ok(!md.includes('附录A1'));
});

test('report flags create or overwrite only the expected report and expose write failure', () => {
  const root = fixture();
  write(root, 'experiments/plans/demo.yaml', good);
  const plain = json(root);
  assert.equal(plain.report.reportWritten, false);
  const one = json(root, ['--write-md']);
  assert.equal(one.report.reportWritten, true);
  write(root, reportRel, 'previous report');
  const two = json(root, ['--report-md']);
  assert.equal(two.report.reportWritten, true);
  assert.notEqual(fs.readFileSync(path.join(root, reportRel), 'utf8'), 'previous report');
  const blocked = fixture();
  write(blocked, 'experiments/plans/demo.yaml', good);
  write(blocked, 'simple_cluster/check_reports', 'not a directory');
  const failed = json(blocked, ['--write-md']);
  assert.equal(failed.report.reportWritten, false);
  assert.match(failed.stderr, /report write failed/);
});

test('project and checker source failures are not silently converted to success', () => {
  const root = fixture();
  assert.throws(() => run(path.join(root, 'missing')), /ENOENT/);
  assert.throws(() => run(root, ['--plan-dir']), /需要路径参数/);
  const source = fs.readFileSync(script, 'utf8');
  const host = fs.readFileSync(path.resolve(__dirname, '../src/extension/legacy.ts'), 'utf8');
  assert.ok(source.includes('CHECKER_SOURCE = "scripts/check-static.js"'));
  assert.ok(host.includes('CHECK_STATIC_CHECKER_SOURCE = "scripts/check-static.js"'));
  assert.ok(source.includes('CHECK_STATIC_REPORT_REL = "' + reportRel + '"'));
  assert.ok(host.includes('CHECK_STATIC_REPORT_REL_PATH = "' + reportRel + '"'));
});
