const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fixture = require('../_helpers/declaredPlanArchive');

function copyFixture() {
  const f = fixture();
  f.answer('确认复制归档');
  const jobs = ['w1','w2'].map((workerId, index) => ({ index, workerId, commandId: 'cmd-' + index,
    command: 'python train.py', outputDir: 'runs/' + index, status: 'running' }));
  const run = { id: 'run', planFile: f.plan, jobs };
  f.queue({ plans: [run] });
  f.host.client = { postWorkerAction: assert.fail };
  f.host.simpleSftpApiCall = assert.fail;
  return { ...f, run, copy: () => f.host.archivePlanCopyFromUi({ planFile: f.plan }) };
}

test('project switch or changed Worker runs stop a copy before the next archive effect', async () => {
  for (const stage of ['project','worker','source','mkdir','manifest']) {
    const f = copyFixture();
    const text = f.files.get(f.sourcePath);
    if (stage === 'mkdir' || stage === 'manifest') {
      const method = stage === 'mkdir' ? 'mkdir' : 'writeFile';
      const write = f.mem[method];
      f.mem[method] = async (...args) => { await write(...args); f.change(); };
    } else {
      f.window.showWarningMessage = async () => {
        if (stage === 'project') f.change();
        if (stage === 'worker') f.run.jobs[1].workerId = 'w3';
        if (stage === 'source') f.files.set(f.sourcePath, text + '# changed\n');
        return '确认复制归档';
      };
    }
    await assert.rejects(f.copy(), /变化|切换/, stage);
    assert.equal(f.files.get(f.sourcePath), stage === 'source' ? text + '# changed\n' : text);
    assert.deepEqual(f.events.filter(([op]) => op !== 'confirm').map(([op]) => op),
      stage === 'manifest' ? ['mkdir','mkdir','write'] : stage === 'mkdir' ? ['mkdir'] : [], stage);
  }
});

test('copy confirms the exact local paths and snapshots both Workers while preserving the source', async () => {
  const f = copyFixture();
  const text = f.files.get(f.sourcePath);
  const result = await f.copy();
  assert.equal(result.action, 'archive_copy');
  assert.equal(result.destination, 'experiments/plans/_archived/p__archive/plan.yaml');
  const target = path.join(f.root, result.destination);
  const confirmation = f.events.find(([op]) => op === 'confirm')[1];
  assert.ok(confirmation.includes(f.sourcePath) && confirmation.includes(path.dirname(target)));
  assert.match(confirmation, /原 PLAN 保留/);
  assert.equal(f.files.get(f.sourcePath), text);
  assert.equal(f.files.get(target), text);
  const manifest = JSON.parse(f.files.get(path.join(path.dirname(target), 'archive_manifest.json')));
  assert.equal(manifest.copyOnly, true);
  assert.deepEqual(manifest.runs[0].jobs, f.run.jobs);
  assert.deepEqual(f.events.map(([op]) => op), ['confirm','mkdir','mkdir','write','copy','info']);
});
