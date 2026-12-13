const test = require('node:test'), assert = require('node:assert/strict'), Module = require('node:module'), path = require('node:path'), fs = require('node:fs'), ts = require('typescript');
const root = path.resolve('fixture-root');
require('../_helpers/registerTsRequire');
const load = Module._load;
let PlanCleanupHost;
try {
  Module._load = function(name, ...rest) {
    if (name === 'vscode') return { window: {}, workspace: { workspaceFolders: [{ uri: { fsPath: root } }] } };
    return load.call(this, name, ...rest);
  };
  ({ PlanCleanupHost } = require('../../src/extension/PlanCleanupHost.ts'));
} finally { Module._load = load; }

test('branch cleanup freezes its resolved Worker target rather than the active project', () => {
  const sshBinding={alias:'branch-alias',hostname:'branch-host',user:'branch',port:2222,requestedUser:'',requestedPort:22,authentication:[]};
  const branch={root,setup:{workerTunnels:[{id:'worker',enabled:true}]},assertCurrent(){}};
  const parent={context:{globalStorageUri:{fsPath:'store'}},setupConfig:{workerTunnels:[]},
    branchCodeSyncTargets(value){assert.equal(value,branch);return [{id:'worker',host:'branch-alias',user:'branch',port:2222,remotePath:'/branch',sshBinding}];},
    workerCodeSyncTarget(){assert.fail('active project target must not be used');}};
  const host=new PlanCleanupHost(parent,root,branch);
  assert.deepEqual(host.currentNode('worker'),{id:'worker',kind:'remote',host:'branch-alias',user:'branch',port:2222,root:'/branch',sshBinding});
});

test('independent cleanup targets run concurrently and overlapping requests fail without a global lock', async () => {
  const host = new PlanCleanupHost({ distributedQueueTickPromise: new Promise(() => {}), context: { globalStorageUri: { fsPath: 'store' } },
    setupConfig: { workerTunnels: [] }, assertArtifactSyncPathsIdle() {} }, root);
  host.ensureOperationRecordsMigrated = async () => {};
  const node = { id: 'local', kind: 'local', root }, entered = [], resolvers = {}, signals = {};
  const started = Object.fromEntries(['a', 'b'].map(id => [id, new Promise(resolve => { signals[id] = resolve; })]));
  const paths = { a: 'work/a', b: 'work/b', overlap: 'work/a/nested' }, states = {};
  host.service = {
    registeredIsolationSource: async () => undefined,
    confirmedOperation: async id => ({ id, state: 'ready', preview: { rows: [{ node, relativePath: paths[id], destination: '', disposition: 'isolate' }] } }),
    status: async id => ({ id, state: states[id] || 'ready', targets: {}, preview: { action: 'isolate', scope: { observationMode: 'managed_tmux' },
      rows: [{ node, relativePath: paths[id], destination: '', disposition: 'isolate' }] } }),
    execute: id => { entered.push(id); return new Promise((resolve, reject) => { resolvers[id] = { resolve, reject }; signals[id](); }); },
  };
  const first = host.execute('a');
  await started.a;
  const source = fs.readFileSync(path.resolve(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'tickDistributedQueue') method = node; ts.forEachChild(node, visit); }
  visit(tree); assert.ok(method);
  const code = ts.transpileModule('class Subject {' + method.getText(tree) + '}', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const tick = new Function('require', 'workspaceRoot', code + '; return Subject.prototype.tickDistributedQueue;')(
    () => ({ getUpdater: () => ({ blocked: false }) }), () => root);
  let tickEntered = false;
  await tick.call({ planCleanupHosts: new Map([[root, host]]), distributedQueueGeneration: 1,
    tickDistributedQueueCore: async () => { tickEntered = true; } });
  assert.equal(tickEntered, true);
  const second = host.execute('b');
  await started.b;
  assert.deepEqual(entered, ['a', 'b']);
  assert.throws(() => host.start('a'), /OPERATION_BUSY/);
  await assert.rejects(host.execute('a'), /OPERATION_BUSY/);
  await assert.rejects(host.startBackground('overlap'), /CLEANUP_TARGET_BUSY|路径正在处理/);
  await assert.rejects(host.execute('overlap'), /CLEANUP_TARGET_BUSY|路径正在处理/);
  assert.equal(host.conflictingPath(['work/a/child'], 'local'), 'local:work/a');
  assert.equal(host.conflictingPath(['work/other'], 'local'), undefined);
  resolvers.a.reject(Error('visible failure'));
  await assert.rejects(first, /visible failure/);
  assert.equal(host.conflictingPath(['work/a'], 'local'), 'local:work/a', 'unknown outcome keeps its exact path reserved');
  states.a = 'completed'; await host.status('a');
  assert.equal(host.conflictingPath(['work/a'], 'local'), undefined);
  resolvers.b.resolve({ id: 'b', state: 'completed' });
  assert.equal((await second).state, 'completed');
  assert.equal(host.conflictingPath(['work/b'], 'local'), undefined);
});

test('API background acceptance keeps confirmation and failure visible', async () => {
  const errors = [], host = new PlanCleanupHost({ context: { globalStorageUri: { fsPath: 'store' } },
    recordActionError: row => errors.push(row), postState() {} }, root);
  host.ensureOperationRecordsMigrated = async () => {};
  let rejectWork, confirmed = false;
  host.service = { confirmedOperation: async id => {
    if (!confirmed) throw Error('CONFIRM_REQUIRED');
    return { id, state: 'ready', preview: { rows: [] } };
  } };
  host.execute = () => new Promise((resolve, reject) => { rejectWork = reject; });
  await assert.rejects(host.startBackground('request'), /CONFIRM_REQUIRED/);
  confirmed = true;
  assert.deepEqual(await host.startBackground('request'), { id: 'request', state: 'accepted', message: '请求已受理，实际结果请查询清理状态。' });
  rejectWork(Error('cleanup failed'));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(errors[0].message, /request.*cleanup failed/);
});

test('only a proven stopped executor releases the matching in-memory range',async()=>{
  const host=new PlanCleanupHost({context:{globalStorageUri:{fsPath:'store'}}},root);
  const node={id:'local',kind:'local',root},row={id:'target',node,relativePath:'work/a',disposition:'delete'};
  let stopped=false;host.activePaths.set('op',[{node,path:'work/a'}]);
  host.service={status:async()=>({state:'partial',executionRequestedAt:'now',preview:{rows:[row]},
    targets:{target:{state:'pending',error:'CLEANUP_EXECUTOR_FAILED',...(stopped?{executorStopped:true}:{})}}})};
  await host.status('op');assert.equal(host.conflictingPath(['work/a'],'local'),'local:work/a');
  stopped=true;await host.status('op');assert.equal(host.conflictingPath(['work/a'],'local'),undefined);
  stopped=false;await host.status('op');assert.equal(host.conflictingPath(['work/a'],'local'),undefined,'a stale query cannot restore a released scope');
});

test('overlapping targets conflict across nested roots on the same host', () => {
  const host = new PlanCleanupHost({ context: { globalStorageUri: { fsPath: 'store' } } }, root);
  const nodes = {
    local: { id: 'local', kind: 'local', root },
    nested: { id: 'nested', kind: 'local', root: path.join(root, 'work') },
    remote: { id: 'remote', kind: 'remote', host: 'worker', port: 22, user: 'one', root: '/srv/shared' },
    remoteNested: { id: 'remoteNested', kind: 'remote', host: 'worker', port: 22, user: 'two', root: '/srv/shared/work' },
    other: { id: 'other', kind: 'remote', host: 'other-worker', port: 22, user: 'one', root: '/srv/shared/work' },
  };
  host.currentNode = id => nodes[id];
  host.activePaths.set('local-op', [{ node: nodes.local, path: 'work/a' }]);
  host.activePaths.set('remote-op', [{ node: nodes.remote, path: 'work/a' }]);
  assert.equal(host.conflictingPath(['a/child'], 'nested'), 'local:work/a');
  assert.equal(host.conflictingPath(['a/child'], 'remoteNested'), 'remote:work/a');
  assert.equal(host.conflictingPath(['b'], 'remoteNested'), undefined);
  assert.equal(host.conflictingPath(['a'], 'other'), undefined);
});

test('confirmed paths treat shared configuration references as notices while retaining machine-state protection', async () => {
  const host = new PlanCleanupHost({ context: { globalStorageUri: { fsPath: 'store' } } }, root);
  host.assertWorkspace = () => {};
  host.machineStateForNode = () => ({ prefixes: ['state/private'], unknown: false });
  const node = { id: 'local', kind: 'local', root };
  const row = { nodeId: 'local', relativePath: 'configs/shared.yaml', type: 'file', category: '专用配置',
    protectedReason: '共享配置', owners: ['p', 'other'], dependencies: ['其他 PLAN 引用'], evidence: [] };
  const scope = { authorizationMode: 'confirmed_paths', planKey: 'p', planFile: 'p.yaml', nodes: [node], candidates: [row] };
  const { classifyCleanupCandidates } = require('../../src/features/PlanCleanup.ts');
  const classified = classifyCleanupCandidates(scope);
  assert.equal(classified[0].protectedReason, undefined); assert.match(classified[0].evidence[0], /共享配置/);
  await host.service.ports.validateScope(scope);
  await assert.rejects(host.service.ports.validateScope({ ...scope, candidates: [{ ...row, relativePath: 'state/private/x' }] }),
    error => error.apiData?.code === 'MACHINE_STATE_PATH_PROTECTED');
});

test('background admission reads the existing human confirmations', async () => {
  const host = new PlanCleanupHost({ context: { globalStorageUri: { fsPath: 'store' } } }, root);
  const fileSystem = require('node:fs/promises'), readFile = fileSystem.readFile, id = 'a'.repeat(48);
  let confirmations = 1;
  try {
    fileSystem.readFile = async () => JSON.stringify({ id, state: 'ready', preview: { action: 'delete', confirmations } });
    await assert.rejects(host.service.confirmedOperation(id), /CONFIRM_REQUIRED/);
    confirmations = 2;
    assert.equal((await host.service.confirmedOperation(id)).id, id);
  } finally { fileSystem.readFile = readFile; }
});

test('background admission rejects revoked deletion before accepting work and leaves completed requests alone', async () => {
  const host = new PlanCleanupHost({ context: { globalStorageUri: { fsPath: 'store' } } }, root);
  host.ensureOperationRecordsMigrated = async () => {};
  let starts = 0;
  host.start = async () => { starts++; };
  const fileSystem = require('node:fs/promises'), readFile = fileSystem.readFile, id = 'b'.repeat(48);
  const record = { id, state: 'paused', preview: { action: 'delete', confirmations: 2,
    scope: { authorizationMode: 'confirmed_paths', observationMode: 'managed_tmux' }, rows: [] } };
  try {
    fileSystem.readFile = async () => JSON.stringify(record);
    const needsReview = error => error.apiData?.code === 'CONFIRM_REQUIRED';
    await assert.rejects(host.startBackground(id), needsReview);
    record.state = 'partial';
    record.reviewCancelled = true;
    record.reviewCancellationError = '撤销未确认';
    await assert.rejects(host.startBackground(id), needsReview);
    assert.equal(host.activePaths.has(id), false);
    record.state = 'completed';
    assert.equal((await host.startBackground(id)).state, 'completed');
    assert.equal(starts, 0);
    record.state = 'paused';
    delete record.reviewCancelled;
    delete record.reviewCancellationError;
    record.preview = { action: 'move', confirmations: 1, scope: { observationMode: 'managed_tmux' }, rows: [] };
    assert.equal((await host.startBackground(id)).state, 'accepted');
    assert.equal(starts, 1);
  } finally { fileSystem.readFile = readFile; }
});

test('confirmed deletion is not blocked by an overlapping artifact transfer', async () => {
  let entered = 0, checks = 0, action = 'delete';
  const host = new PlanCleanupHost({ context: { globalStorageUri: { fsPath: 'store' } },
    assertArtifactSyncPathsIdle() { checks++; throw Error('artifact transfer active'); } }, root);
  host.ensureOperationRecordsMigrated = async () => {};
  host.assertWorkspace = () => {};
  const node = { id: 'local', kind: 'local', root };
  host.service = { registeredIsolationSource: async () => undefined,
    status: async id => ({ id, state: 'ready', targets: {}, preview: { action, scope: { observationMode: 'managed_tmux' },
      rows: [{ node, relativePath: 'work/a', disposition: action }] } }),
    execute: async id => { entered++; return { id, state: 'completed', targets: {} }; } };
  assert.equal((await host.execute('delete')).state, 'completed');
  assert.equal(entered, 1); assert.equal(checks, 0);
  action = 'isolate';
  await assert.rejects(host.execute('isolate'), /artifact transfer active/);
  assert.equal(entered, 1); assert.equal(checks, 1);
});

test('branch execution admits only confirmed-path deletion', async () => {
  let action = 'isolate', authorizationMode, entered = 0;
  const host = new PlanCleanupHost({ context: { globalStorageUri: { fsPath: 'store' } },
    assertArtifactSyncPathsIdle() {} }, root, { root, setup: { workerTunnels: [] }, assertCurrent() {} });
  host.ensureOperationRecordsMigrated = async () => {}; host.assertWorkspace = () => {};
  const node = { id: 'local', kind: 'local', root };
  host.service = { registeredIsolationSource: async () => undefined,
    status: async id => ({ id, state: 'ready', targets: {}, preview: { action,
      scope: { observationMode: 'managed_tmux', authorizationMode }, rows: [{ node, relativePath: 'out', disposition: action }] } }),
    execute: async id => { entered++; return { id, state: 'completed', targets: {} }; } };
  await assert.rejects(host.execute('isolate'), error => error.apiData?.code === 'BRANCH_ROOT_EXECUTION_NOT_READY');
  action = 'delete';
  await assert.rejects(host.execute('unreviewed'), error => error.apiData?.code === 'BRANCH_ROOT_EXECUTION_NOT_READY');
  authorizationMode = 'confirmed_paths';
  assert.equal((await host.execute('confirmed')).state, 'completed');
  assert.equal(entered, 1);
});

test('isolated review continues only unsent groups after the original request settles', async () => {
  const node={id:'local',kind:'local',root}, identity={path:root}, entries=[];
  const rows=['old','next'].map(id=>({id,node,relativePath:id,disposition:'delete',type:'file',backendToken:id,
    backendDigest:'digest-'+id,rootIdentity:identity}));
  let ledger={originalId:'source',reviewId:'review',settled:false};
  const host=new PlanCleanupHost({context:{globalStorageUri:{fsPath:'store'}},isolatedDeleteState:async(_root,mode,entry,check)=>{
    if(mode==='get')return ledger;
    if(mode==='reserve'){await check?.(ledger);ledger=structuredClone(entry);entries.push(ledger.targets.map(row=>row.backendToken));}
    if(mode==='admit'){const group=ledger.groups.find(row=>row.token===entry.token);group.state='admitted';group.operationId=entry.operationId;}
    if(mode==='unadmit')ledger.groups.find(row=>row.token===entry.token).state='unsent';
    if(mode==='close'){ledger.open=false;ledger.uncertain=entry.uncertain;}
    if(mode==='settle')ledger={originalId:'source',reviewId:'review',settled:true};
    return ledger;
  }},root);
  host.ensureOperationRecordsMigrated=async()=>{};host.assertWorkspace=()=>{};host.assertIsolatedReview=async()=>{};
  host.isolatedReviewEvent=async()=>{};host.currentNode=()=>node;
  const operation={id:'review',state:'partial',executionRequestedAt:'now',submittedBatches:{old:true},
    targets:{old:{state:'completed'},next:{state:'pending'}},preview:{action:'delete',registeredIsolationOperationId:'source',
      scope:{authorizationMode:'confirmed_paths'},rows}};
  let executions=0;
  host.service={registeredIsolationSource:async()=> 'source',status:async()=>structuredClone(operation),execute:async(_id,dispatch)=>{
    executions++;const snapshot={token:'next',digest:'digest-next',rootIdentity:identity,operationId:'next-op'};
    await dispatch.before('next',snapshot);await dispatch.notStarted('next',snapshot);return structuredClone(operation);
  }};
  await assert.rejects(host.execute('review'),error=>error.apiData?.code==='ISOLATED_DELETE_QUERY_REQUIRED');
  ledger={originalId:'source',reviewId:'other-review',settled:true};
  await assert.rejects(host.execute('review'),error=>error.apiData?.code==='ISOLATED_DELETE_QUERY_REQUIRED');
  ledger={originalId:'source',reviewId:'review',settled:true};
  operation.state='paused';
  await assert.rejects(host.execute('review'),error=>error.apiData?.code==='ISOLATED_DELETE_RECONFIRM_REQUIRED');
  operation.state='partial';operation.targets.old.state='pending';
  await assert.rejects(host.execute('review'),error=>error.apiData?.code==='ISOLATED_DELETE_QUERY_REQUIRED');
  operation.targets.old.state='completed';
  await host.execute('review');
  assert.equal(executions,1);assert.deepEqual(entries,[['next']]);
});
