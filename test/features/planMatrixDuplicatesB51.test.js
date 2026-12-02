const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
require('../_helpers/registerTsRequire');
const { queryProject } = require('../../src/mcp/ProjectQueries.ts');

test('duplicate mapping keys report locations and retain scheduler last values', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'g005-b51-matrix-'));
  const file = path.join(root, 'plan.yaml'), rpc = async () => { throw Error('unexpected RPC'); };
  const yaml = 'command: run\nmatrix:\n  seed: [1]\n  seed: [2, 3]\n  variant: [a]\nmetadata:\n  seed: first\n  seed: second\nother:\n  seed: separate\n';
  fs.writeFileSync(file, yaml, 'utf8');
  const output = await queryProject(root, rpc, 'plan_matrix', { planFile: 'plan.yaml' });
  assert.equal(output.count, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(output.matrix)), { seed: [2, 3], variant: ['a'] });
  assert.deepEqual(JSON.parse(JSON.stringify(output.duplicateKeys)), [
    { mapping: '$["matrix"]', key: 'seed', locations: [{ line: 3, column: 3 }, { line: 4, column: 3 }] },
    { mapping: '$["metadata"]', key: 'seed', locations: [{ line: 7, column: 3 }, { line: 8, column: 3 }] },
  ]);
  assert.match(output.note, /最后出现的值/);
  fs.writeFileSync(file, 'command: run\nmatrix: {seed: [1, 2]}\n', 'utf8');
  const valid = await queryProject(root, rpc, 'plan_matrix', { planFile: 'plan.yaml' });
  assert.equal(valid.count, 2); assert.equal(Object.hasOwn(valid, 'duplicateKeys'), false);
  for (const invalid of ['command: [broken\n', 'command: run\n---\ncommand: other\n']) {
    fs.writeFileSync(file, invalid, 'utf8');
    await assert.rejects(queryProject(root, rpc, 'plan_matrix', { planFile: 'plan.yaml' }), /PLAN_YAML_INVALID/);
  }
});
