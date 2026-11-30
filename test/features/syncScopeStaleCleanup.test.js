const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const { previewConfirmedScopeDeletion, completeConfirmedScopeDeletion, needsNativeCleanupReview, reviewBranchCleanupBatches } = require('../../src/features/SyncScopeDelete.ts');
const root = path.resolve('virtual-project');

const source = fs.readFileSync(path.resolve(__dirname, '../../src/extension/legacy.ts'), 'utf8');
const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.ES2022, true);
const names = ['assertLocalStaleCleanupAllowed', 'previewLocalStaleCleanup', 'completeLocalStaleCleanup'];
const members = [];
function visit(node) { if (ts.isMethodDeclaration(node) && names.includes(node.name.getText(ast))) members.push(node.getText(ast)); ts.forEachChild(node, visit); }
visit(ast);
assert.equal(members.length, names.length);
const Host = vm.runInNewContext(ts.transpileModule('class Host {' + members.join('\n') + '}; Host',
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
  { previewConfirmedScopeDeletion, completeConfirmedScopeDeletion, needsNativeCleanupReview, workspaceRoot: () => root,
    guardCleanupSftpCall: async (host, _root, method, params, guard) => { guard(); return host.simpleSftpApiCall(method, params); },
    scopeInventoryPathAllowed: () => true, isUnderMachineStatePrefixes: () => false });

function fixture() {
  const host = new Host(), calls = [];
  let done = false;
  host.localMachineStateGuard = () => ({ unknown: false, prefixes: [] });
  host.completeTrackedScopeCleanup = async (_root, rpc, batch, report, humanReviewed) =>
    completeConfirmedScopeDeletion(rpc, batch, report, { humanReviewed });
  host.simpleSftpApiCall = async (method, params) => {
    calls.push({ method, params });
    if (method.endsWith('.preview')) return { token: 't', digest: 'd', node: params.node, humanReviewRequired: true, safety: { confirmedPathDeletion: 1, entryIdentityBind: 1, batchedFastDelete: 1, directoryTreeDirectDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 },
      rootIdentity: { path: params.node.root },
      targets: params.targets.map(row => ({ ...row, absolutePath: path.resolve(params.node.root, ...row.relativePath.split('/')), device: 1, inode: 2 })) };
    if (method === 'files.branchCleanup.review') return { ok: true, reviewed: 1, references: [], rejected: [], backendGroups: [['t']], reviewId: 'a'.repeat(32) };
    if (method.endsWith('.execute')) { done = true; return {}; }
    if (method.endsWith('.status')) return params.finalizeCompleted
      ? { token: 't', digest: 'd', rootIdentity: { path: root }, operationId: 'op', finalized: true, batchExecuting: false,
        batchReceipt: { operationId: 'op', action: 'delete-fast', phase: 'completed', exitCode: 0 } }
      : { token: 't', digest: 'd', rootIdentity: { path: root }, operationId: 'op', batchExecuting: false,
        batchReceipt: { operationId: 'op', action: 'delete-fast', phase: 'completed', exitCode: 0 }, states: [done ? 'completed' : 'pending'],
        observations: [{ state: done ? 'completed' : 'pending', status: done ? 'gone' : 'present' }] };
    throw Error(method);
  };
  return { host, calls };
}

test('local stale cleanup freezes before confirmation and executes the exact reviewed target once', async () => {
  const { host, calls } = fixture(), files = ['results/old.bin'];
  const batches = await host.previewLocalStaleCleanup(root, files, () => {});
  assert.deepEqual(calls.map(call => call.method), ['files.cleanup.preview']);
  assert.equal(await reviewBranchCleanupBatches((method, params) => host.simpleSftpApiCall(method, params), batches), true);
  await host.completeLocalStaleCleanup(root, files, batches, () => {});
  assert.deepEqual(calls.map(call => call.method), ['files.cleanup.preview', 'files.branchCleanup.review', 'files.cleanup.execute', 'files.cleanup.status', 'files.cleanup.status']);
  assert.deepEqual(calls[1].params.requests.map(row => row.token), ['t']);
  assert.equal(batches[0].rows[0].absolutePath, path.resolve(root, 'results', 'old.bin'));
});

test('changed reviewed paths or protection prevent confirmation and execution', async () => {
  for (const changedGuard of [false, true]) {
    const { host, calls } = fixture();
    const batches = await host.previewLocalStaleCleanup(root, ['results/old.bin'], () => {});
    if (changedGuard) host.localMachineStateGuard = () => ({ unknown: true, prefixes: [] });
    await assert.rejects(host.completeLocalStaleCleanup(root, changedGuard ? ['results/old.bin'] : ['results/other.bin'], batches, () => {}));
    assert.deepEqual(calls.map(call => call.method), ['files.cleanup.preview']);
  }
});
