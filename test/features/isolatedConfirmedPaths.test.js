const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function source(file) { return fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8'); }
function cut(text, a, b) { const i = text.indexOf(a), j = text.indexOf(b, i); assert.ok(i >= 0 && j > i); return text.slice(i, j); }
function compile(text) { return ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText; }
function methodSource(text, name) {
  const ast = ts.createSourceFile('fixture.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS), matches = [];
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === name) matches.push(node); ts.forEachChild(node, visit); }
  visit(ast); assert.equal(matches.length, 1); return matches[0].getText(ast);
}
const original = 'a'.repeat(48), review = 'b'.repeat(48), another = 'c'.repeat(48);
const node = { id: 'worker', kind: 'remote', root: '/project', host: 'host', port: 22, user: 'user' };
const target = { node, path: 'clean/item', type: 'directory', backendToken: 'token', backendDigest: 'digest', rootIdentity: { inode: '1' } };

test('old review registration failure is visible without blocking the confirmed action',async()=>{
  const method=methodSource(source('extension/PlanCleanupHost.ts'),'isolatedReviewEvent'),warnings=[];
  const box={recordIsolatedReviewEventFor:async()=>{throw Error('ledger unavailable')},
    vscode:{window:{showWarningMessage:message=>warnings.push(message)}}};
  vm.runInNewContext(compile('class Subject {'+method+'} this.Subject=Subject;'),box);
  const subject=new box.Subject();subject.isolatedReviewContext=()=>({});
  await subject.isolatedReviewEvent('id','executing','review');
  assert.match(warnings[0],/ledger unavailable/);
});

test('replacement only settles a separately observed isolation tree', () => {
  const method = methodSource(source('features/PlanCleanup.ts'), 'roundVerdict'), box = {};
  vm.runInNewContext(compile('class Subject {' + method + '} this.Subject=Subject;'), box);
  const subject = new box.Subject(), entry = { status: 'replaced', state: 'completed', target: { missing: false },
    executorsChecked: true, executors: [], isolationChecked: true, isolationStatus: 'gone' };
  assert.equal(subject.roundVerdict(entry, false, false), 'present');
  assert.equal(subject.roundVerdict(entry, true, false), 'present');
  assert.equal(subject.roundVerdict({ ...entry, isolationStatus: 'replaced' }, true, false), 'present');
  assert.equal(subject.roundVerdict({ ...entry, state: 'unknown' }, true, false), 'present');
});

test('pending parent cleanup needs exit proof and a current absence query', async () => {
  const method = methodSource(source('features/PlanCleanup.ts'), 'observeParentCleanups');
  let status, absent = false;
  const box = { cleanupDigest: value => JSON.stringify(value), completedCleanupNode: value => value,
    cleanupError: code => { throw Error(code); }, clone: value => structuredClone(value), currentParentsAbsent: async () => absent };
  vm.runInNewContext(compile('class Subject {' + method + '} this.Subject=Subject;'), box);
  const subject = new box.Subject(); subject.executorFailureMessage = () => ''; subject.ports = { sftp: async () => status };
  const op = { preview: { rows: [{ node, rootIdentity: { inode: '1' } }] },
    parentCleanupOperations: [{ token: 't', digest: 'd', nodeId: 'worker', operationId: 'op', targets: [{ absolutePath: '/project/out', type: 'directory' }] }] };
  status = { token: 't', digest: 'd', operationId: 'op', node, rootIdentity: { inode: '1' }, isolationParentsCompleted: true,
    parentOutcome: 'completed', parentReceipt: { operationId: 'op', action: 'prune-isolation-parents', phase: 'completed' } };
  await subject.observeParentCleanups(op); assert.equal(op.parentCleanupOperations.length, 1);
  status.parentReceipt.exitCode = 0; await subject.observeParentCleanups(op); assert.equal(op.parentCleanupOperations[0].state, 'unknown');
  absent = true; await subject.observeParentCleanups(op); assert.equal(op.parentCleanupOperations.length, 0);
});

test('failed partial cleanup retires only actively confirmed absent rows', async () => {
  const method = methodSource(source('features/PlanCleanup.ts'), 'retireFailedAbsentRows');
  const box = {};
  vm.runInNewContext(compile('class Subject {' + method + '} this.Subject=Subject;'), box);
  const subject = new box.Subject();
  subject.ports = { freezeDeclarationJobs: async () => [{ planId: 'plan', index: 0, commandId: 'command' }] };
  const rows = ['gone', 'remaining'].map((relativePath, index) => ({ id: String(index), nodeId: 'worker', relativePath,
    backendToken: 'token', backendDigest: 'digest', rootIdentity: { inode: '1' } }));
  const op = { state: 'partial', executionRequestedAt: 'now', executionFailures: { token: { failure: { code: 'FAILED', exitCode: 4 } } },
    preview: { action: 'delete', rows, scope: { authorizationMode: 'confirmed_paths', candidates: rows.map(row => ({ nodeId: row.nodeId, relativePath: row.relativePath })),
      references: { gone: ['owner'], remaining: ['owner'] }, nativeDeclarations: [{ output_dir: 'gone' }], job: { manifest: {} } } },
    targets: { '0': { state: 'completed', receipt: { source: 'active_query', verifiedBy: 'path_absence' } }, '1': { state: 'pending' } },
    nodeChecks: { worker: { targets: [{ id: '0' }, { id: '1' }] } } };
  await subject.retireFailedAbsentRows(op);
  assert.deepEqual(Array.from(op.preview.rows, row => row.relativePath), ['remaining']);
  assert.deepEqual(Array.from(op.preview.scope.candidates, row => row.relativePath), ['remaining']);
  assert.equal(op.preview.scope.references.gone, undefined);assert.equal(op.targets['0'], undefined);
  assert.equal(op.preview.scope.nativeDeclarations, undefined);assert.equal(op.preview.scope.nativeDeclarationIdentities[0].commandId, 'command');
  assert.equal(op.preview.scope.job.manifest, undefined);
  assert.equal(op.pendingBackendFinalizations, undefined);assert.deepEqual(Array.from(op.nodeChecks.worker.targets, row => row.id), ['1']);
  op.targets['1'] = { state: 'completed', receipt: { source: 'active_query', verifiedBy: 'path_absence' } };
  await subject.retireFailedAbsentRows(op);
  assert.equal(op.pendingBackendFinalizations[0].token, 'token');assert.equal(op.executionFailures.token.failure.exitCode, 4);
});

test('completed cleanup finalizes each backend once after partial retirement', async () => {
  const file=source('features/PlanCleanup.ts'), save=methodSource(file,'save'), finalize=methodSource(file,'finalizeCompletedBackends');
  let writes=0, calls=0,disk;
  const box={path,ledgerBaseline:Symbol('baseline'),fs:{mkdir:async()=>{},readFile:async()=>{if(!disk)throw Object.assign(Error('missing'),{code:'ENOENT'});return disk}},clone:value=>JSON.parse(JSON.stringify(value)),atomicWriteText:async(_file,text)=>{writes++;disk=text;},
    cleanupDigest:value=>JSON.stringify(value),cleanupError:code=>{throw Error(code);},failedFastExecutorStopped:()=>false};
  vm.runInNewContext(compile('class Subject {'+save+'\n'+finalize+'} this.Subject=Subject;'),box);
  const subject=new box.Subject();subject.file=()=>'/unused';subject.executorFailureMessage=()=>'';subject.captureExecutorFailure=()=>{};
  subject.ports={ledgerLease:async()=>({assertHeld:async()=>{},release:async()=>{}}),sftp:async()=>{calls++;return {token:'token',digest:'digest',operationId:'op',finalized:true,batchExecuting:false,
    rootIdentity:{inode:'1'},batchReceipt:{operationId:'op',action:'delete-fast',phase:'completed',exitCode:0}};}};
  const op={id:'op',state:'completed',pendingNodes:[],targets:{},preview:{action:'delete',rows:[{disposition:'delete',backendToken:'token',backendDigest:'digest',rootIdentity:{inode:'1'}}],
    scope:{authorizationMode:'confirmed_paths',nodes:[],candidates:[],references:{},blockers:[],notices:[]},blockers:[]}};
  await subject.save(op);await subject.finalizeCompletedBackends(op);
  assert.equal(calls,1);assert.equal(op.pendingBackendFinalizations.length,0);assert.ok(writes>=2);
});

test('a changed target found during finalization invalidates completion', async () => {
  const finalize = methodSource(source('features/PlanCleanup.ts'), 'finalizeCompletedBackends');
  const box = { cleanupDigest: value => JSON.stringify(value), cleanupError: code => { throw Error(code); } };
  vm.runInNewContext(compile('class Subject {' + finalize + '} this.Subject=Subject;'), box);
  const subject = new box.Subject(); let writes = 0;
  subject.save = async () => { writes++; };
  subject.ports = { sftp: async () => ({ token: 'token', digest: 'digest', operationId: 'op', finalized: true,
    targetChanged: true, batchExecuting: false, rootIdentity: { inode: '1' },
    batchReceipt: { operationId: 'op', action: 'delete-fast', phase: 'completed', exitCode: 0 } }) };
  const op = { state: 'completed', preview: { rows: [{ id: 'row', backendToken: 'token' }] },
    targets: { row: { state: 'completed' } }, pendingBackendFinalizations: [{ token: 'token', digest: 'digest', rootIdentity: { inode: '1' } }] };
  await subject.finalizeCompletedBackends(op);
  assert.equal(op.state, 'partial'); assert.equal(op.targets.row.error, 'SOURCE_RECREATED_OR_CHANGED');
  assert.equal(op.targets.row.executorStopped, true); assert.equal(op.pendingBackendFinalizations.length, 0); assert.equal(writes, 1);
  op.pendingBackendFinalizations = [{ token: 'token', digest: 'digest', rootIdentity: { inode: '1' } }];
  let failOnce = true;
  subject.save = async () => { if (failOnce) { failOnce = false; throw Error('save failed'); } };
  await subject.finalizeCompletedBackends(op);
  assert.equal(op.pendingBackendFinalizations.length, 1); assert.match(op.finalizationError, /save failed/);
  assert.match(op.error, /原审核已失效/); assert.match(op.error, /清理记录结算未确认/);
});

test('isolated reservations survive stale snapshot and reject concurrent requests', async () => {
  const text = source('extension/legacy.ts');
  const helpers = cut(text, 'function normalizeLocalOperationsState(', 'function normalizeLocalPlanMetadataState(');
  const methods = cut(text, '    async withLocalOperationsLease(', '    async clearCacheFromUi(');
  let disk = null, chain = Promise.resolve(), valid = true, inject;
  const fakeFs = { async readFile() { if (disk === null) throw Object.assign(Error('missing'), { code: 'ENOENT' }); return disk; }, async mkdir() {} };
  const box = { fs: fakeFs, path, process, samePath: (a,b) => a === b, PROJECT_LOCAL_OPERATIONS_PATH: 'state.json', Date, Object, Error,
    async atomicWriteText(_file, data, options) { if (inject) { const fn = inject; inject = undefined; fn(); } await options.beforeRename(); disk = data; } };
  vm.createContext(box);
  vm.runInContext(compile(helpers + '\nclass Host {\n' + methods + '\n}\nthis.Host=Host; this.writeState=writeProjectLocalOperationsState;'), box);
  function host() { const h = new box.Host(); h.hostOperationLease = { async acquire() { const prior = chain; let release; chain = new Promise(r => release = r); await prior;
    return { async assertHeld() { if (!valid) throw Error('lease lost'); }, async release() { release(); } }; } }; return h; }
  const a = host(), b = host(), root = '/fixture';
  const entry = { originalId: original, reviewId: review, settled: false, open: true, uncertain: false, targets: [target, { ...target, backendToken: 'second' }],
    groups: [{ token: 'token', state: 'unsent' }, { token: 'second', state: 'unsent' }] };
  const results = await Promise.allSettled([a.isolatedDeleteState(root, 'reserve', entry), b.isolatedDeleteState(root, 'reserve', { ...entry, reviewId: another })]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected').length, 1);
  await b.withLocalOperationsLease(root, lease => box.writeState(root, { stale: { status: 'running' } }, () => lease.assertHeld()));
  assert.equal((await host().isolatedDeleteState(root, 'get', { originalId: original })).reviewId, review);
  await b.cacheCleanupState(root, 'reserve', [{ operationId: 'cache', root, workerId: 'worker', paths: ['tmp/a'], settled: false }]);
  assert.equal((await host().isolatedDeleteState(root, 'get', { originalId: original })).reviewId, review);
  await assert.rejects(b.isolatedDeleteState(root, 'reserve', { ...entry, originalId: another, reviewId: another }), /原删除请求/);
  const saved = disk;
  inject = () => { valid = false; };
  await assert.rejects(a.isolatedDeleteState(root, 'close', entry), /lease lost/);
  assert.equal(disk, saved);
  valid = true;
  await a.isolatedDeleteState(root, 'admit', { ...entry, token: 'token', operationId: 'op' });
  await a.isolatedDeleteState(root, 'close', entry);
  await assert.rejects(a.isolatedDeleteState(root, 'settle', entry), /ISOLATED_DELETE_QUERY_REQUIRED/);
  await assert.rejects(a.isolatedDeleteState(root, 'admit', { ...entry, token: 'second', operationId: 'op-2' }), /IDENTITY_CHANGED/);
  await host().isolatedDeleteState(root, 'ack', { ...entry, token: 'token', operationId: 'op' });
  await a.isolatedDeleteState(root, 'settle', entry);
  assert.deepEqual(JSON.parse(disk).pendingIsolatedDeletes[original], { originalId: original, reviewId: review, settled: true });
  assert.equal(JSON.parse(disk).pendingCacheCleanups.cache.operationId, 'cache');
  disk = '{'; await assert.rejects(a.isolatedDeleteState(root, 'reserve', entry));
});

test('old queue changes do not replace frozen isolation identity', async () => {
  const file = source('features/PlanIsolatedReview.ts');
  const digest = value => JSON.stringify(value);
  let batch = { projectRoot: '/project', canonicalProjectId: 'project-id', plans: [{ planFile: 'p.yaml', cleanup: [{ cleanupOperationId: original,
    targets: [{ nodeId: 'worker', host: 'host', sourceRelativePath: 'out/item', isolationRelativePath: 'clean/item', archiveBatch: '' }] }] }] };
  const operation = { id: original, state: 'partial', continuedBy: 'historic', preview: { action: 'isolate', scope: { planFile: 'p.yaml' }, rows: [{ disposition: 'isolate', node,
    type: 'directory', relativePath: 'out/item', destination: 'clean/item', archiveBatch: '' }] }, targets: {} };
  const module = { exports: {} };
  vm.runInNewContext(compile(file), { module, exports: module.exports, require(id) {
    if (id === './DistributedPlanQueue') return { canonicalProjectId: () => 'project-id' };
    if (id === './PlanCleanup') return { cleanupDigest: digest, cleanupRelative: value => value };
    if (id === './PlanIsolatedBatchLedger') return { loadIsolatedBatchLedger: async () => [batch] };
    return require(id);
  } });
  const resolve = module.exports.resolveIsolatedBatchReview;
  assert.ok(await resolve('ledger', '/project', original, { plans: [] }, async () => operation));
  operation.preview.rows[0].destination = 'clean/other';
  await assert.rejects(resolve('ledger', '/project', original, { plans: [] }, async () => operation), /TARGET_CHANGED/);
  operation.preview.rows[0].destination = 'clean/item'; batch.projectRoot = '/other';
  await assert.rejects(resolve('ledger', '/project', original, { plans: [] }, async () => operation), /IDENTITY_CHANGED/);
  batch.projectRoot = '/project'; operation.preview.rows[0].type = 'unknown';
  await assert.rejects(resolve('ledger', '/project', original, { plans: [] }, async () => operation), /UNVERIFIED/);
});

test('unknown send keeps its original reservation and cannot be sent from another host', async () => {
  const file = source('extension/PlanCleanupHost.ts');
  const method = methodSource(file, 'execute');
  const digest = value => JSON.stringify(value);
  const box = { cleanupDigest: digest, cleanupError: code => { throw Error(code); }, Set, Error };
  vm.createContext(box); vm.runInContext(compile('class Host {\n' + method + '\n}\nthis.Host = Host;'), box);
  let pending, sends = 0;
  const state = async (_root, mode, entry, check) => {
    if (mode === 'get') return pending;
    if (mode === 'reserve') { if (pending && !pending.settled) throw Error('ISOLATED_DELETE_QUERY_REQUIRED'); await check(); pending = structuredClone(entry); return; }
    if (mode === 'admit' || mode === 'ack') { const group = pending.groups.find(g => g.token === entry.token); group.state = mode === 'admit' ? 'admitted' : 'ended'; group.operationId = entry.operationId; return; }
    if (mode === 'close') { pending.open = false; pending.uncertain = Boolean(entry.uncertain); return; }
    if (mode === 'settle') { pending = { originalId: entry.originalId, reviewId: entry.reviewId, settled: true }; return; }
    throw Error('unexpected mode');
  };
  const row = { ...target, id:'row', disposition: 'delete', relativePath: target.path };
  const operation = { id: review, state: 'ready', targets:{row:{state:'pending'}}, preview: { registeredIsolationOperationId: original, rows: [row] } };
  function host(id, result) {
    const h = new box.Host(); h.root = '/fixture'; h.host = { isolatedDeleteState: state };
    h.runningOperations = new Set(); h.activePaths = new Map(); h.conflictingPath = () => undefined; h.retainUnfinishedPaths = () => {};
    h.ensureOperationRecordsMigrated = h.assertIsolatedReview = h.isolatedReviewEvent = h.verifyIsolatedAbsence = async () => {};
    h.assertWorkspace = () => {}; h.currentNode = () => node;
    h.service = { registeredIsolationSource: async () => original, status: async () => ({ ...operation, id }), assertNoPriorUnsettledIsolation: async () => {},
      async execute(_id, callbacks) { const snapshot = { token: 'token', digest: 'digest', rootIdentity: { inode: '1' }, operationId: 'op' };
        if (result === 'live') { await callbacks.alreadyRunning('token', snapshot); return { ...operation, state: 'running', executionRequestedAt: 'earlier' }; }
        await callbacks.before('token', snapshot); sends++; if (result === 'ack') await callbacks.acknowledged('token', snapshot, { receipt: { operationId: 'op', action: 'delete-fast', phase: 'completed',exitCode:0 } });
        if (result === 'invalid') await callbacks.acknowledged('token', snapshot, { status: 'unknown' }); return { ...operation, state: 'partial' }; } };
    return h;
  }
  await host(review, 'unknown').execute(review);
  assert.equal(sends, 1); assert.equal(pending.settled, false); assert.equal(pending.reviewId, review);
  await assert.rejects(host(another, 'ack').execute(another), /ISOLATED_DELETE_QUERY_REQUIRED/);
  assert.equal(sends, 1);
  pending = undefined;
  await host(review, 'ack').execute(review);
  assert.equal(pending.settled, true); assert.equal(sends, 2);
  pending = undefined;
  await host(review, 'live').execute(review);
  assert.equal(pending.settled, false); assert.equal(sends, 2);
  pending = undefined;
  await host(review, 'invalid').execute(review);
  assert.equal(pending.settled, false); assert.equal(sends, 3);
});

test('isolated preview checks live executor and root before exposing frozen target', async () => {
  const file = source('features/PlanCleanup.ts');
  const method = cut(file, '  async isolatedDeletePreview(', '\n}');
  const digest = value => JSON.stringify(value), calls = [];
  const box = { cleanupDigest: digest, cleanupError: code => { throw Object.assign(Error(code), { code }); }, clone: x => structuredClone(x), path, process,
    assertFastDeletePreviewSafety: () => {},
    randomBytes: () => ({ toString: () => review }), Date, Set, Map };
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + method + '\n}\nthis.Service = Service;'), box);
  const originalRow = { id: 'one', node, relativePath: 'out/item', destination: 'clean/item', type: 'directory', disposition: 'isolate', evidence: [], rootIdentity: { inode: '1' } };
  const originalOp = { state: 'partial', preview: { action: 'isolate', scope: {}, rows: [originalRow] }, targets: {} };
  let running = false, rootChanged = false, nodeChanged = false;
  const service = new box.Service(); service.previews = new Map(); service.busy = new Set(); service.status = async () => originalOp;
  service.assertNoPriorUnsettledIsolation = async () => {};
  service.ports = { currentNode:async()=>nodeChanged?{...node,host:'other'}:node, async sftp(method, args) { calls.push([method, args]);
    if (method === 'files.cleanup.inspect') return { ok: true, executorsChecked: true, executors: running ? [{}] : [], rootIdentity: { inode: rootChanged ? '2' : '1' } };
    assert.equal(method, 'files.cleanup.preview'); assert.equal(args.authorizationMode, 'confirmed_paths');
    return { token: 'backend', digest: 'digest', node, rootIdentity: { inode: '1' }, safety: { registeredIsolationDeletion: 1, subtreeSingleWriter: 1 },
      targets: [{ absolutePath: '/project/clean/item', type: 'directory', missing: false, fingerprint: 'frozen' }] };
  } };
  const preview = await service.isolatedDeletePreview(original);
  assert.equal(preview.rows[0].relativePath, 'clean/item'); assert.equal(preview.confirmations, 0);
  running = true; await assert.rejects(service.isolatedDeletePreview(original), /ISOLATED_EXECUTOR_UNVERIFIED/);
  running = false; rootChanged = true; await assert.rejects(service.isolatedDeletePreview(original), /ISOLATED_ROOT_IDENTITY_CHANGED/);
  rootChanged=false;nodeChanged=true;const before=calls.length;
  await assert.rejects(service.isolatedDeletePreview(original), /SERVER_IDENTITY_CHANGED/);assert.equal(calls.length,before);
  assert.equal(calls.filter(([method]) => method === 'files.cleanup.preview').length, 1);
  assert.equal(calls.some(([method]) => method === 'files.cleanup.execute'), false);
});

test('lost send reply remains unknown even when the target later looks absent', async () => {
  const file = source('features/PlanCleanup.ts');
  const methods = cut(file, '  private async executeConfirmedFastBatches(', '  async list()');
  const box = { cleanupDigest:x=>JSON.stringify(x),cleanupError: code => { throw Error(code); }, setTimeout, Date, Map, Set, Error, clone: x => structuredClone(x) };
  const pendingMethod = cut(file, '  private async isolatedDeletePending(', '  private newObservationRound(');
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + pendingMethod + methods + '\n}\nthis.Service = Service;'), box);
  const service = new box.Service(), calls = []; let sent = 0, acknowledged = 0;
  service.busy = new Set(); service.cancelled = new Set(); service.preflightConfirmed = async () => {};
  service.save = async () => {}; service.applyBatchObservations = () => {};
  service.retireFailedAbsentRows = async()=>{}; service.observeManaged = async operation => ({ ...operation, state: 'completed' });
  service.ports = { pendingIsolationDelete: async () => true, updateIndexes: async () => { throw Error('must not index unknown'); },
    async sftp(method) { calls.push(method); if (method === 'files.cleanup.execute') throw Error('reply lost'); return { token: 'backend', digest: 'digest', rootIdentity:{inode:'1'},states: ['pending'], batchExecuting: false }; } };
  const row = { id: 'row', disposition: 'delete', backendToken: 'backend', backendDigest: 'digest', backendIndex: 0, type: 'file',rootIdentity:{inode:'1'} };
  const operation = { id: review, state: 'ready', preview: { action: 'delete', registeredIsolationOperationId: original,
    confirmations: 2, scope: { authorizationMode: 'confirmed_paths' }, rows: [row] }, targets: { row: { state: 'pending' } }, pendingNodes: [] };
  const result = await service.executeManaged(operation, { before: async () => { sent++; }, acknowledged: async () => { acknowledged++; }, alreadyRunning: async () => {} });
  assert.equal(result.state, 'partial'); assert.match(result.error, /结束状态尚未确认/);
  assert.equal(sent, 1); assert.equal(acknowledged, 0);
  assert.equal(calls.filter(method => method === 'files.cleanup.execute').length, 1);
});

test('recheck settles only the same backend receipt and keeps unknown on failed query', async () => {
  const file = source('extension/PlanCleanupHost.ts');
  const method = cut(file, '  async recheckIsolatedDelete(', '  async isolatedReviewEvent(');
  const digest = value => JSON.stringify(value); let response, settled = 0;
  const pending = { originalId: original, reviewId: review, settled: false, open: false, uncertain: false,
    targets: [target, { ...target, backendToken: 'never-sent' }], groups: [{ token: 'token', state: 'admitted', operationId: 'op' }, { token: 'never-sent', state: 'unsent' }] };
  const box = { cleanupDigest: digest, cleanupError: code => { throw Error(code); }, failedFastExecutorStopped: () => false,
    guardCleanupSftpCall: async () => { if (response instanceof Error) throw response; return response; } };
  vm.createContext(box); vm.runInContext(compile('class Host {\n' + method + '\n}\nthis.Host = Host;'), box);
  const host = new box.Host(); host.root = '/fixture'; host.assertWorkspace = () => {}; host.currentNode = () => node;
  host.host = { isolatedDeleteState: async (_root, mode) => { if (mode === 'get') return pending; if (mode === 'settle') settled++; } };
  pending.open = true; await assert.rejects(host.recheckIsolatedDelete(original), /ISOLATED_DELETE_QUERY_REQUIRED/); assert.equal(settled, 0); pending.open = false;
  response = Error('offline'); await assert.rejects(host.recheckIsolatedDelete(original), /offline/); assert.equal(settled, 0);
  response = { token: 'token', digest: 'digest', operationId: 'op', rootIdentity: { inode: '1' }, batchExecuting: false };
  await assert.rejects(host.recheckIsolatedDelete(original), /ISOLATED_DELETE_QUERY_REQUIRED/); assert.equal(settled, 0);
  response.batchReceipt = { operationId: 'other', action: 'delete-fast', phase: 'completed' };
  await assert.rejects(host.recheckIsolatedDelete(original), /ISOLATED_DELETE_QUERY_REQUIRED/); assert.equal(settled, 0);
  response.batchReceipt.operationId = 'op'; response.batchReceipt.exitCode = 0; await host.recheckIsolatedDelete(original); assert.equal(settled, 1);
  host.currentNode = () => ({ ...node, root: '/other' });
  await assert.rejects(host.recheckIsolatedDelete(original), /SERVER_IDENTITY_CHANGED/); assert.equal(settled, 1);
});

test('actual confirmation requires exact selected paths and the native two-page review', async () => {
  const file = source('features/PlanCleanup.ts');
  const method = cut(file, '  async confirm(params:', '  private async revalidate(');
  let disk;
  const box = { cleanupError: code => { throw Error(code); }, cleanupDigest: x => JSON.stringify(x), clone: x => structuredClone(x), Date, Map, Set, Object,
    fs: { async readFile() { if (!disk) throw Object.assign(Error('missing'), { code: 'ENOENT' }); return JSON.stringify(disk); } } };
  const pendingMethod = cut(source('features/PlanCleanup.ts'), '  private async isolatedDeletePending(', '  private newObservationRound(');
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + method + pendingMethod + '\n}\nthis.Service=Service;'), box);
  const service = new box.Service(), calls = [];
  const row = { id: 'row', disposition: 'delete', node, absolutePath: '/project/clean/item', backendToken: 'backend', backendDigest: 'digest' };
  const preview = { token: review, digest: 'frozen', action: 'delete', rows: [row], scope: { authorizationMode: 'confirmed_paths' }, blockers: [], confirmations: 0, expiresAt: Date.now()+60000 };
  service.previews = new Map([[review, preview]]); service.file = () => 'memory'; service.assertAllowed = () => {}; service.revalidate = async () => {};
  service.save = async operation => { disk = structuredClone(operation); }; service.ports = { async branchHumanReview(requests, _guard, onGroups) {
    calls.push(['native-review', requests]); onGroups([['backend']], 'a'.repeat(32)); return [];
  }, async sftp(method, args) {
    calls.push([method, args]); return method === 'files.cleanup.status' ? { token: 'backend', digest: 'digest', targets: [{ absolutePath: row.absolutePath }] } : {};
  } };
  const params = { token: review, digest: 'frozen', confirm: true, exactTargets: ['worker:/project/clean/item'] };
  await assert.rejects(service.confirm({ ...params, phase: 2 }), /CONFIRM_REQUIRED/);
  await assert.rejects(service.confirm({ ...params, phase: 1, exactTargets: ['worker:/project/other'] }), /CONFIRM_REQUIRED/);
  const approved = await service.confirm({ ...params, phase: 1 });
  assert.equal(approved.preview.confirmations, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.filter(([method]) => method === 'native-review').map(([, args]) => args.map(row => row.token)))), [['backend']]);
  assert.equal(calls.some(([method]) => method === 'files.cleanup.confirm'), false);
  assert.equal(calls.some(([method]) => method === 'files.cleanup.execute'), false);
});

test('older locally persisted unknown request is discovered without replay', async () => {
  const method = cut(source('features/PlanCleanup.ts'), '  async assertNoPriorUnsettledIsolation(', '  async history(');
  let stored = { preview: { registeredIsolationOperationId: original }, executionRequestedAt: 'sent', state: 'partial' };
  const box = { path, cleanupError: code => { throw Error(code); }, fs: { readdir: async () => [review + '.json'], readFile: async () => JSON.stringify(stored) } };
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + method + '\n}\nthis.Service=Service;'), box);
  const service = new box.Service(); service.ports = { storageRoot: '/memory' };
  service.status = async () => ({ ...stored, preview: { ...stored.preview, rows: [] }, targets: {} });
  await assert.rejects(service.assertNoPriorUnsettledIsolation(original, another), /ISOLATED_DELETE_QUERY_REQUIRED/);
  stored.preview.registeredIsolationOperationId = another;
  await service.assertNoPriorUnsettledIsolation(original, another);
});

test('first observation of an old request without a pointer preserves unknown and paths', async () => {
  const method = cut(source('features/PlanCleanup.ts'), '  async status(id:', '  private newObservationRound(');
  const old = { id: review, state: 'partial', executionRequestedAt: 'sent', preview: { action: 'delete', registeredIsolationOperationId: original,
    scope: { observationMode: 'managed_tmux' }, rows: [{ id: 'row', relativePath: 'clean/item' }] }, targets: { row: { state: 'pending' } } };
  let disk = JSON.stringify(old), stored;
  const box = { fs: { readFile: async () => disk }, clone: x => structuredClone(x), trackedOperation: x => x, cleanupError: code => { throw Error(code); }, Map, Set, Error };
  const pendingMethod = cut(source('features/PlanCleanup.ts'), '  private async isolatedDeletePending(', '  private newObservationRound(');
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + method + pendingMethod + '\n}\nthis.Service=Service;'), box);
  const service = new box.Service(); service.file = () => '/memory'; service.busy = new Set(); service.observing = new Map();
  service.retireFailedAbsentRows=async()=>{}; service.newObservationRound = () => ({}); service.observeDeletion = async op => ({ ...op, state: 'completed' });
  service.ports = { updateIndexes: async () => { throw Error('must not finalize'); } };
  service.save = async op => { stored = structuredClone(op); disk = JSON.stringify(stored); };
  const result = await service.status(review);
  assert.equal(result.state, 'partial'); assert.equal(stored.executionRequestedAt, 'sent');
  assert.equal(stored.preview.rows[0].relativePath, 'clean/item');
});

test('real managed path settles when node changes before any send', async () => {
  const cleanup = cut(source('features/PlanCleanup.ts'), '  private async executeConfirmedFastBatches(', '  async list()');
  const hostMethod = methodSource(source('extension/PlanCleanupHost.ts'), 'execute');
  const box = { cleanupError: code => { throw Error(code); }, cleanupDigest: x => JSON.stringify(x), clone: x => structuredClone(x), setTimeout, Date, Map, Set, Error };
  const pendingMethod = cut(source('features/PlanCleanup.ts'), '  private async isolatedDeletePending(', '  private newObservationRound(');
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + pendingMethod + cleanup + '\n}\nclass Host {\n' + hostMethod + '\n}\nthis.Service=Service;this.Host=Host;'), box);
  let pending, sends = 0;
  const row = { id: 'row', ...target, relativePath: target.path, disposition: 'delete', backendIndex: 0 };
  const op = { id: review, state: 'ready', preview: { registeredIsolationOperationId: original, action: 'delete', confirmations: 2,
    scope: { authorizationMode: 'confirmed_paths' }, rows: [row] }, targets: { row: { state: 'pending' } }, pendingNodes: [] };
  const service = new box.Service(); service.busy = new Set(); service.cancelled = new Set(); service.preflightConfirmed = async () => {};
  service.save = async () => {}; service.applyBatchObservations = () => {}; service.retireFailedAbsentRows = async()=>{}; service.observeManaged = async operation => ({ ...operation, state: 'partial' });
  service.ports = { pendingIsolationDelete: async () => true, async sftp(method) { if (method === 'files.cleanup.execute') sends++;
    return { token: 'token', digest: 'digest', rootIdentity: { inode: '1' }, operationId: 'op', states: ['pending'], batchExecuting: false }; } };
  service.registeredIsolationSource = async () => original; service.status = async () => structuredClone(op); service.assertNoPriorUnsettledIsolation = async () => {};
  service.execute = async (_id, dispatch) => service.executeManaged(structuredClone(op), dispatch);
  const host = new box.Host(); host.root = '/fixture'; host.ensureOperationRecordsMigrated = host.assertIsolatedReview = host.isolatedReviewEvent = async () => {};
  host.runningOperations = new Set(); host.activePaths = new Map(); host.conflictingPath = () => undefined; host.retainUnfinishedPaths = () => {};
  let currentNode = { ...node, root: '/changed' }, changeDuringAdmission = false;
  host.assertWorkspace = () => {}; host.currentNode = () => currentNode; host.service = service;
  host.host = { isolatedDeleteState: async (_root, mode, entry, check) => { if (mode === 'get') return pending;
    if (mode === 'reserve') { await check(); pending = structuredClone(entry); } else if (mode === 'close') { pending.open = false; pending.uncertain = Boolean(entry.uncertain); }
    else if (mode === 'admit') { pending.groups[0].state = 'admitted'; if (changeDuringAdmission) currentNode = { ...node, root: '/changed' }; }
    else if (mode === 'unadmit') pending.groups[0].state = 'unsent';
    else if (mode === 'settle') pending = { originalId: original, reviewId: review, settled: true }; else throw Error('unexpected ' + mode); } };
  await host.execute(review); assert.equal(sends, 0); assert.equal(pending.settled, true);
  pending = undefined; currentNode = node; changeDuringAdmission = true;
  await host.execute(review); assert.equal(sends, 0); assert.equal(pending.settled, true);
});

test('cancellation after admission releases the unsent group', async () => {
  const method = methodSource(source('features/PlanCleanup.ts'), 'executeConfirmedFastBatches');
  const box = { cleanupDigest: x => JSON.stringify(x), Map, Promise, Error };
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + method + '\n}\nthis.Service=Service;'), box);
  const service = new box.Service(), calls = [];
  service.cancelled = new Set(); service.save = async () => {}; service.applyBatchObservations = () => {};
  const identity = { inode: '1' };
  service.ports = { async sftp(method) { calls.push(method); return { token: 'backend', digest: 'digest', rootIdentity: identity,
    operationId: 'op', states: ['pending'], batchExecuting: false }; } };
  const row = { id: 'row', disposition: 'delete', backendToken: 'backend', backendDigest: 'digest', backendIndex: 0, rootIdentity: identity };
  const operation = { id: review, preview: { action: 'delete', scope: {}, rows: [row] }, targets: { row: { state: 'pending' } } };
  let released = 0;
  await service.executeConfirmedFastBatches(operation, { async before() { service.cancelled.add(review); },
    async notStarted() { released++; }, async alreadyRunning() {}, async acknowledged() {} });
  assert.equal(released, 1); assert.equal(operation.state, 'paused');
  assert.equal(operation.targets.row.state, 'pending'); assert.equal(operation.submittedBatches.backend, undefined);
  assert.equal(calls.includes('files.cleanup.execute'), false);
});

test('lost first group and unsent second group recover without sending either again', async () => {
  const methods = cut(source('features/PlanCleanup.ts'), '  private async executeConfirmedFastBatches(', '  async list()');
  const recheck = cut(source('extension/PlanCleanupHost.ts'), '  async recheckIsolatedDelete(', '  async isolatedReviewEvent(');
  const box = { cleanupError: code => { throw Error(code); }, cleanupDigest: x => JSON.stringify(x), clone: x => structuredClone(x), setTimeout, Date, Map, Set, Error,
    failedFastExecutorStopped: () => false,
    guardCleanupSftpCall: async (_host, _root, _method, args) => ({ token: args.token, digest: 'digest', operationId: 'op-1',
      rootIdentity: { inode: '1' }, batchExecuting: false, batchReceipt: { operationId: 'op-1', action: 'delete-fast', phase: 'completed', exitCode: 0 } }) };
  const pendingMethod = cut(source('features/PlanCleanup.ts'), '  private async isolatedDeletePending(', '  private newObservationRound(');
  vm.createContext(box); vm.runInContext(compile('class Service {\n' + pendingMethod + methods + '\n}\nclass Host {\n' + recheck + '\n}\nthis.Service=Service;this.Host=Host;'), box);
  const pending = { originalId: original, reviewId: review, settled: false, open: true, uncertain: false, targets: [target, { ...target, backendToken: 'second' }],
    groups: [{ token: 'token', state: 'unsent' }, { token: 'second', state: 'unsent' }] };
  const calls = []; const service = new box.Service(); service.busy = new Set(); service.cancelled = new Set(); service.preflightConfirmed = async () => {};
  service.save = async () => {}; service.applyBatchObservations = () => {}; service.retireFailedAbsentRows = async()=>{}; service.observeManaged = async op => op;
  service.ports = { pendingIsolationDelete: async () => true, async sftp(method, args) { calls.push([method, args.token]);
    if (args.token === 'second') throw Error('second status unavailable');
    if (method === 'files.cleanup.execute') throw Error('lost');
    return { token: 'token', digest: 'digest', rootIdentity: { inode: '1' }, operationId: 'op-1', states: ['pending'], batchExecuting: false };
  } };
  const rows = ['token','second'].map((backendToken, i) => ({ id: String(i), disposition: 'delete', backendToken, backendDigest: 'digest', backendIndex: 0, type: 'file',rootIdentity:{inode:'1'} }));
  const operation = { id: review, state: 'ready', preview: { action: 'delete', registeredIsolationOperationId: original, confirmations: 2,
    scope: { authorizationMode: 'confirmed_paths' }, rows }, targets: { '0': { state: 'pending' }, '1': { state: 'pending' } }, pendingNodes: [] };
  const dispatch = { async before(token, snapshot) { const group = pending.groups.find(g => g.token === token); assert.equal(pending.open, true); group.state = 'admitted'; group.operationId = snapshot.operationId; },
    async acknowledged() { throw Error('not expected'); }, async alreadyRunning() { throw Error('not expected'); } };
  await service.executeManaged(operation, dispatch); pending.open = false;
  assert.deepEqual(pending.groups.map(g => g.state), ['admitted','unsent']);
  assert.equal(calls.filter(([method]) => method === 'files.cleanup.execute').length, 1);
  let settled = false; const host = new box.Host(); host.root = '/fixture'; host.assertWorkspace = () => {}; host.currentNode = () => node;
  host.host = { async isolatedDeleteState(_root, mode, entry) { if (mode === 'get') return pending;
    if (mode === 'ack') { pending.groups.find(g => g.token === entry.token).state = 'ended'; return; }
    if (mode === 'settle') { assert.equal(pending.groups.some(g => g.state === 'admitted'), false); settled = true; } } };
  await host.recheckIsolatedDelete(original); assert.equal(settled, true);
  assert.equal(calls.filter(([method]) => method === 'files.cleanup.execute').length, 1);
});

test('standalone real service honors actual completion receipt and keeps missing reply unknown', async () => {
  require('../_helpers/registerTsRequire');
  const { createRequire } = require('node:module');
  const localRequire = createRequire(path.join(__dirname, '../../src/features/PlanCleanup.ts'));
  for (const loseReply of [false, true]) {
    const files = new Map(), present = new Set(['clean/item']), calls = [];
    const fakeFs = { async readFile(file) { if (!files.has(file)) throw Object.assign(Error('missing'), { code: 'ENOENT' }); return files.get(file); },
      async readdir() { return [...files.keys()].map(file => path.basename(file)); }, async mkdir() {} };
    let backend, confirmation = 0;
    const root = '/fixture', local = { id: 'local', kind: 'local', root }, identity = { path: root, inode: '1' };
    const module = { exports: {} };
    const box = { module, exports: module.exports, Buffer, process, setTimeout, clearTimeout, AbortController, console,
      require(name) {
        if (name === 'node:fs/promises') return fakeFs;
        if (name === '../state/StateStore') return { atomicWriteText: async (file, text) => { files.set(file, text); } };
        if (name === './ObservationRound') return { createObservationRound: () => ({}), observeRound: async (_round, _node, targets) => ({ rootIdentity: identity,
          missingKeys: [], byKey: new Map(targets.map(t => [t.key, { status: present.has(t.relativePath) ? 'present' : 'gone',
            state: present.has(t.relativePath) ? 'pending' : 'completed', executorsChecked: true, executors: [], executorScope: 'local_managed_cleanup_and_pending' }])) }) };
        return localRequire(name);
      } };
    vm.runInNewContext(compile(source('features/PlanCleanup.ts')), box);
    const { PlanCleanup } = module.exports;
    const originalRow = { id: 'old', nodeId: 'local', node: local, relativePath: 'out/item', destination: 'clean/item', type: 'directory',
      disposition: 'isolate', evidence: [], rootIdentity: identity };
    const originalOp = { id: original, state: 'completed', preview: { token: original, action: 'isolate', scope: { planFile: 'p.yaml', nodes: [local] }, rows: [originalRow] },
      targets: { old: { state: 'completed' } }, pendingNodes: [] };
    files.set(path.join(root, original + '.json'), JSON.stringify(originalOp));
    const sftp = async (method, args) => { calls.push(method);
      if (method === 'files.cleanup.inspect') return { ok: true, rootIdentity: identity, executorsChecked: true, executors: [],
        executorScope: 'local_managed_cleanup_and_pending', target: { missing: false } };
      if (method === 'files.cleanup.preview') { backend = { token: review, digest: 'digest', operationId: 'op', node: local, rootIdentity: identity, confirmations: 0,
        targets: [{ relativePath: 'clean/item', absolutePath: path.join(root,'clean/item'), type: 'directory', missing: false, fingerprint: 'fp' }], states: ['pending'] };
        return { ...backend, safety: { registeredIsolationDeletion: 1, subtreeSingleWriter: 1, confirmedPathDeletion: 1, entryIdentityBind: 1,
          batchedFastDelete: 1, directoryTreeDirectDelete: 1, contentHash: 1, descendantFingerprint: 1, fastDeleteBatchLimit: 5000 } }; }
      if (method === 'files.cleanup.status') return { ...backend, batchExecuting: false, observations: [{ state: backend.states[0],status:present.size?'present':'gone' }],...(args.finalizeCompleted?{finalized:true}:{}) };
      if (method === 'files.cleanup.execute') { present.delete('clean/item'); backend.states[0] = 'completed';
        if (loseReply) throw Error('reply lost'); backend.batchReceipt = { operationId: 'op', action: 'delete-fast', phase: 'completed', exitCode: 0 }; return { receipt: backend.batchReceipt }; }
      throw Error('unexpected ' + method);
    };
    const service = new PlanCleanup({ledgerLease:require('../_helpers/cleanupLedgerLease').ledgerLease, storageRoot: root, sftp,
      branchHumanReview: async (_requests, _guard, groups) => { confirmation = 2; backend.confirmations = 2; groups([[review]], 'a'.repeat(32)); return []; },
      collect: async () => { throw Error('not used'); }, updateIndexes: async () => {}, restoreGate: async () => {} });
    const preview = await service.isolatedDeletePreview(original), exactTargets = ['local:'+path.join(root,'clean/item')];
    await service.confirm({ token: preview.token, digest: preview.digest, phase: 1, confirm: true, exactTargets });
    const result = await service.execute(preview.token);
    assert.equal(confirmation, 2); assert.equal(result.state, loseReply ? 'partial' : 'completed');
    assert.equal(calls.filter(method => method === 'files.cleanup.execute').length, 1);
    if (loseReply) { const again = await service.status(preview.token); assert.equal(again.state, 'partial');
      await assert.rejects(service.isolatedDeletePreview(original), error => error.apiData?.code === 'ISOLATED_DELETE_QUERY_REQUIRED'); }
  }
});
