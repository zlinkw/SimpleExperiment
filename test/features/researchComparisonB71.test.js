const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { readComparisonMetric, compareResearchPairs } = require('../../src/features/ResearchComparison.ts');

test('exact JSON and CSV metric selectors preserve numeric and location errors', () => {
  assert.equal(readComparisonMetric('{"metrics":{"dice":0.8}}', { format: 'json', path: ['metrics', 'dice'] }), 0.8);
  assert.equal(readComparisonMetric('epoch,dice\n1,0.7\n2,0.8\n', { format: 'csv', column: 'dice', row: 1 }), 0.8);
  assert.throws(() => readComparisonMetric('{"dice":"0.8"}', { format: 'json', path: ['dice'] }));
  assert.throws(() => readComparisonMetric('dice,dice\n1,2', { format: 'csv', column: 'dice', row: 0 }));
  assert.throws(() => readComparisonMetric('dice\n', { format: 'csv', column: 'dice', row: 0 }));
});

test('different complete conditions never yield a difference; missing pairs stay explicit', () => {
  const rows = [{ nodeId: 'base', status: 'observed', seed: 0, parameters: { lr: 0.1, batch: 8 }, metric: { value: 0.7 } },
    { nodeId: 'a', status: 'observed', seed: 0, parameters: { lr: 0.1, batch: 8 }, metric: { value: 0.8 } },
    { nodeId: 'ab', status: 'observed', seed: 0, parameters: { lr: 0.1, batch: 16 }, metric: { value: 0.9 } },
    { nodeId: 'b', status: 'missing' }];
  const [good, different, missing] = compareResearchPairs(rows, [{ left: 'base', right: 'a' }, { left: 'base', right: 'ab' }, { left: 'a', right: 'b' }]);
  assert.equal(good.status, 'comparable'); assert.ok(Math.abs(good.difference - 0.1) < 1e-9);
  assert.equal(different.status, 'incomparable'); assert.equal(Object.hasOwn(different, 'difference'), false);
  assert.equal(missing.status, 'missing'); assert.equal(missing.reasons[0].nodeId, 'b');
  assert.equal(compareResearchPairs([{ nodeId: 'base', status: 'observed' }, { nodeId: 'b', status: 'unavailable', reason: 'read failed' }], [{ left: 'base', right: 'b' }])[0].status, 'unavailable');
});
