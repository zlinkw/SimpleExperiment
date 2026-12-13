const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');

function fixture() {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true), methods = new Map();
  function visit(node) { if (ts.isMethodDeclaration(node) && ['releaseJobStageBlockSlotsFromUi', 'isolatedDeleteState'].includes(node.name.getText(tree))) methods.set(node.name.getText(tree), node.getText(tree)); ts.forEachChild(node, visit); }
  visit(tree);
  const identity = 'a'.repeat(64), generation = 'b'.repeat(64), slot = `simple_cluster/.simple-sftp-staging/d-${identity.slice(0, 24)}/0`;
  const block = { identity, incomingGeneration: 'c'.repeat(64), destination: { id: 'w', host: 'worker' }, scope: 'scope', lane: 0, releaseCandidate: true, slots: [{ path: slot, generation, slot: '0' }] };
  const job = { index: 0, commandId: 'c', artifactStageBlock: block }, calls = [], state = { operations: {}, pendingCacheCleanups: {}, pendingIsolatedDeletes: {} };
  let answer = '确认释放此暂存槽', onReview = () => {}, outcome = 'accepted', currentRoot = '/project', onReserve = () => {}, writes = 0, failWrite = 0;
  const ctx = { workspaceRoot: () => currentRoot, mcpInvocation: { getStore: () => undefined }, stagedSlotReleaseEvidenceReady: () => true,
    artifactStageBlockFromError: value => value.stageBlock, errorMessage: error => error.message, crypto: require('node:crypto'), path, process,
    readLocalOperationsEnvelope: async () => state, PROJECT_LOCAL_OPERATIONS_PATH: 'state.json', fs: { mkdir: async () => {} }, atomicWriteText: async () => { if (++writes === 1) onReserve(); if (writes === failWrite) throw Error('ledger write failed'); },
    vscode: { window: { showWarningMessage: async message => { onReview(message); return answer; } } } };
  const code = ts.transpileModule(`class Host { ${[...methods.values()].join('\n')} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(code, ctx), host = new Host();
  Object.assign(host, { client: {}, projectContextGeneration: 1, readSimpleSftpCapabilities: async () => ({}), loadDistributedQueue: async () => ({ plans: [{ id: 'p', jobs: [job] }] }),
    workerCodeSyncTargets: () => [{ id: 'w' }], sftpServerOptions: () => ({ host: 'worker', user: 'u', port: 22, remotePath: '/remote' }),
    withLocalOperationsLease: async (_root, fn) => fn({ assertHeld() {} }), recordActionError: () => {},
    simpleSftpApiCall: async (name, params) => { calls.push(name);
      if (name === 'files.cleanup.stagedSlots') return { expiry: { ms: 86400000 }, candidates: [{ relativePath: slot, generation, status: 'committed', terminalAt: 1704067200, releaseCandidate: true }] };
      if (name === 'files.cleanup.preview') return { token: `token-${calls.length}`, digest: 'digest', rootIdentity: {}, safety: { backgroundIsolatedDelete: 1, isolationCompletionReceipt: 1, userConfirmedSlotRelease: 1 }, targets: [{ ...params.targets[0], absolutePath: '/remote/' + slot }] };
      if (name === 'files.cleanup.execute') { if (outcome === 'unknown') throw Error('connection lost'); if (outcome === 'notStarted') throw Object.assign(Error('request cancelled'), { sftpNotStarted: true }); return { state: 'accepted', token: params.token, operationId: 'op' }; }
      return {};
    } });
  return { host, job, block, slot, state, calls, answer: value => answer = value, onReview: value => onReview = value, outcome: value => outcome = value, onReserve: value => onReserve = value, root: value => currentRoot = value, failWrite: value => failWrite = value };
}

test('a stale staged slot button cannot start review of a replacement transfer', async () => {
  const f = fixture(), args = { planId: 'p', jobIndex: 0, commandId: 'c', stageWorker: 'w',
    stageIdentity: f.block.identity, stageGeneration: f.block.incomingGeneration };
  for (const change of [{ stageWorker: 'other' }, { stageIdentity: 'd'.repeat(64) }, { stageGeneration: 'e'.repeat(64) }]) {
    const result = await f.host.releaseJobStageBlockSlotsFromUi({ ...args, ...change });
    assert.equal(result.status, 'failed');
    assert.match(result.message, /卡点已变化/);
  }
  assert.deepEqual(f.calls, []);
  let prompt;
  f.onReview(message => { prompt = message; });
  f.answer(undefined);
  assert.equal((await f.host.releaseJobStageBlockSlotsFromUi(args)).status, 'cancelled');
  assert.ok(prompt.includes('终态时间：' + new Date('2024-01-01T00:00:00Z').toLocaleString()));
  assert.deepEqual(f.calls, ['files.cleanup.stagedSlots', 'files.cleanup.preview']);
});

test('a fresh observation during review may advance age but may not change the terminal time', async () => {
  for (const changeTime of [false, true]) {
    const f = fixture();
    f.block.slots[0].terminalAt = 1704067200;
    f.onReview(() => {
      f.job.artifactStageBlock = structuredClone(f.block);
      f.job.artifactStageBlock.slots[0].ageMs = 65000;
      if (changeTime) f.job.artifactStageBlock.slots[0].terminalAt++;
    });
    const action = f.host.releaseJobStageBlockSlotsFromUi({planId:'p', jobIndex:0, commandId:'c'});
    if (changeTime) await assert.rejects(action, /卡点已变化/);
    else assert.equal((await action).status, 'submitted');
    assert.equal(f.calls.includes('files.cleanup.execute'), !changeTime);
  }
});

test('staging release freezes the observed slot and retains unknown requests without replay', async () => {
  const f = fixture(), args = { planId: 'p', jobIndex: 0, commandId: 'c' };
  f.answer(undefined); assert.equal((await f.host.releaseJobStageBlockSlotsFromUi(args)).status, 'cancelled');
  assert.equal(f.calls.includes('files.cleanup.execute'), false);
  f.answer('确认释放此暂存槽'); f.outcome('unknown');
  assert.match((await f.host.releaseJobStageBlockSlotsFromUi(args)).message, /结果未知/);
  const saved = Object.values(f.state.pendingIsolatedDeletes)[0];
  assert.equal(saved.targets[0].sourcePath, f.slot); assert.equal(saved.targets[0].sourceGeneration, 'b'.repeat(64));
  await assert.rejects(f.host.releaseJobStageBlockSlotsFromUi(args), /原请求尚未核实/);
  assert.equal(f.calls.filter(name => name === 'files.cleanup.execute').length, 1);
});

test('proven unsent staging requests settle locally and allow a fresh user review', async () => {
  const args = { planId: 'p', jobIndex: 0, commandId: 'c' };
  const switched = fixture(); switched.onReserve(() => switched.root('/other'));
  const stopped = await switched.host.releaseJobStageBlockSlotsFromUi(args);
  assert.match(stopped.message, /未启动.*已结算/); assert.equal(switched.calls.includes('files.cleanup.execute'), false);
  assert.equal(Object.values(switched.state.pendingIsolatedDeletes)[0].settled, true);
  switched.root('/project'); assert.equal((await switched.host.releaseJobStageBlockSlotsFromUi(args)).status, 'submitted');
  const notStarted = fixture(); notStarted.outcome('notStarted');
  assert.match((await notStarted.host.releaseJobStageBlockSlotsFromUi(args)).message, /未启动.*已结算/);
  assert.equal(Object.values(notStarted.state.pendingIsolatedDeletes)[0].settled, true);
  notStarted.outcome('accepted'); assert.equal((await notStarted.host.releaseJobStageBlockSlotsFromUi(args)).status, 'submitted');
  const failure = fixture(); failure.outcome('notStarted'); failure.failWrite(2);
  assert.match((await failure.host.releaseJobStageBlockSlotsFromUi(args)).message, /结算失败.*ledger write failed/);
});

test('staging release rejects a changed job after review and an unbound slot', async () => {
  const f = fixture(), args = { planId: 'p', jobIndex: 0, commandId: 'c' };
  f.onReview(() => { f.job.artifactStageBlock = { ...f.block, incomingGeneration: 'd'.repeat(64) }; });
  await assert.rejects(f.host.releaseJobStageBlockSlotsFromUi(args), /卡点已变化/);
  assert.equal(f.calls.includes('files.cleanup.confirm'), false);
  f.job.artifactStageBlock = { ...f.block, identity: 'e'.repeat(64) }; f.onReview(() => {});
  assert.match((await f.host.releaseJobStageBlockSlotsFromUi(args)).message, /路径与原 identity/);
  assert.equal(f.calls.includes('files.cleanup.execute'), false);
});
