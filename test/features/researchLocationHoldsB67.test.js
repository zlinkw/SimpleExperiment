const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { addLocationHold, removeAddedLocationHold, isSyncHeld, filterHeldFiles, recordResolvedSync } = require('../../src/features/SyncResolution.ts');
const { planProjectMirror } = require('../../src/features/ProjectMirror.ts');
test('location holds merge without widening or replacing older broad holds and mirror only to unheld Workers', () => {
  const file = 'work_dirs/a.pt', holds = {};
  assert.equal(addLocationHold(holds, file, 'local', false), true); assert.equal(addLocationHold(holds, file, 'w1', false), true);
  assert.equal(addLocationHold(holds, file, 'w1', false), false);
  assert.equal(isSyncHeld(file, holds, 'local'), true); assert.equal(isSyncHeld(file, holds, 'w1'), true);
  assert.equal(isSyncHeld(file, holds, 'w2'), false); assert.equal(isSyncHeld(file, holds), false);
  assert.deepEqual(Object.keys(filterHeldFiles({ [file]: {} }, holds)), [file]);
  const digest = 'a'.repeat(64), plan = planProjectMirror({ w0: { [file]: { sha256: digest, size: 1 } }, w1: {}, w2: {} }, {}, { entries: {} }, holds);
  assert.deepEqual(plan.copies.map(row => row.destinationWorkerId), ['w2']);
  removeAddedLocationHold(holds, file, 'local'); assert.equal(isSyncHeld(file, holds, 'w1'), true); assert.equal(isSyncHeld(file, holds, 'local'), false);
  const broad = { [file]: { endpointId: 'allWorkers', deletedAt: '2020', directory: false } };
  assert.equal(addLocationHold(broad, file, 'w2', false), false); assert.equal(isSyncHeld(file, broad, 'w2'), true);
  const resolved = { [file]: { endpointId: 'local', deletedAt: '2020', directory: false, status: 'resolved', sha256: digest } };
  addLocationHold(resolved, file, 'w1', false); removeAddedLocationHold(resolved, file, 'w1');
  assert.equal(resolved[file].sha256, digest); assert.equal(resolved[file].status, 'resolved');
});

test("resolving selected locations retains unselected holds", () => {
  const holds = {};
  addLocationHold(holds, "weights/a.bin", "local", false);
  addLocationHold(holds, "weights/a.bin", "w1", false);
  recordResolvedSync(holds, "weights/a.bin", { endpointId: "w2", deletedAt: "now", directory: false, status: "resolved", sha256: "a".repeat(64) }, ["w2"]);
  assert.equal(isSyncHeld("weights/a.bin", holds, "local"), true);
  assert.equal(isSyncHeld("weights/a.bin", holds, "w1"), true);
  assert.equal(isSyncHeld("weights/a.bin", holds, "w2"), false);
});
