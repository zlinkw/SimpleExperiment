const test = require('node:test');
const assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { previewEmptyParents, confirmEmptyParents, executeEmptyParents } = require('../../src/features/IsolationEmptyParents.ts');

test('empty-parent review rechecks the exact destinations of finished and active isolation requests', async () => {
  const batch = 'job-' + 'a'.repeat(48), node = { id: 'w', kind: 'remote', host: 'worker', root: '/project' };
  const old = `clean_dir/${batch}/old`, active = `clean_dir/${batch}/active`, rootIdentity = { inode: '1' };
  const rows = ['old', 'active'].map((token, index) => ({ disposition: 'isolate', backendToken: token, node, rootIdentity,
    destination: index ? active : old, type: 'directory' }));
  const calls = [], parent = `/project/clean_dir/${batch}`; let observedStatus = 'gone';
  const ports = { sftp: async (method, params) => {
    calls.push({ method, params });
    if (method === 'files.cleanup.isolationParentsPreview') return { eligible: true, isolationParentCleanup: true,
      safety: { emptyDirectoriesOnly: 1, doubleConfirmation: 1, parentCwdRequired: 1 }, rootIdentity,
      recoverySshBinding: { hostname: 'worker', user: 'user', port: 22 },
      sourceIsolationTokens: ['old', 'active'], token: 'parent', digest: 'digest', operationId: 'op',
      targets: [{ absolutePath: parent, type: 'directory' }], confirmationPaths: [parent] };
    if (method === 'files.cleanup.execute') return { state: 'completed', receipt: { operationId: 'op', action: 'prune-isolation-parents', phase: 'completed', exitCode: 0, emptyDirectoriesRemoved: 1 } };
    if (method === 'files.cleanup.observeBatch') return { ok: true, observationId: params.observationId, rootIdentity, capabilities: { batchCleanupObservation: 1 },
      observations: params.targets.map(row => ({ ...row, status: observedStatus, executorsChecked: true, executors: [] })) };
    return {};
  } };
  const reviews = await previewEmptyParents(ports, { action: 'isolate', rows }, false);
  assert.deepEqual(calls[0].params.finalizedDestinations, [{ token: 'old', destination: old }, { token: 'active', destination: active }]);
  assert.deepEqual(reviews[0].confirmationPaths, [parent]);
  await confirmEmptyParents(ports, reviews, 1); await confirmEmptyParents(ports, reviews, 2);
  assert.deepEqual(calls.slice(1, 3).map(call => call.params.exactTargets), [[parent], [parent]]);
  assert.equal((await executeEmptyParents(ports, reviews))[0].state, 'completed');
  observedStatus = 'present'; const changed = (await executeEmptyParents(ports, reviews))[0];
  assert.equal(changed.state, 'unknown'); assert.match(changed.error, /重新预览/);
});

test('replacement review supplies typed destinations for finished requests', async () => {
  const batch = 'job-' + 'b'.repeat(48), node = { id: 'w', kind: 'remote', host: 'worker', root: '/project' };
  const destination = `clean_dir/${batch}/old`, rootIdentity = { inode: '1' };
  const rows = [{ disposition: 'isolate', backendToken: 'old', node, rootIdentity, destination, type: 'directory' }];
  const ports = { sftp: async (_method, params) => {
    assert.deepEqual(params.finalizedDestinations, [{ token: 'old', destination, type: 'directory' }]);
    return { eligible: true, isolationParentCleanup: true, safety: { emptyDirectoriesOnly: 1, doubleConfirmation: 1, parentCwdRequired: 1 },
      rootIdentity, sourceIsolationTokens: ['old'], token: 'parent', digest: 'digest', operationId: 'op', targets: [], confirmationPaths: ['/project/' + destination] };
  } };
  assert.equal((await previewEmptyParents(ports, { action: 'isolate', rows }, true)).length, 1);
});
