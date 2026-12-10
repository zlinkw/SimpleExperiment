const test = require('node:test');
const assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
const { AUTHORIZATION_KEY, createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
const { mcpInvocation } = require('../../src/mcp/Invocation.ts');

test('branch action checks the main project grant without requiring unrelated main Workers', async () => {
  const root = process.cwd();
  let grant = { ...createProjectAuthorization(root), permissions: ['experiment', 'sync', 'agents'], workers: [] };
  const worker = { id: 'main', host: 'main.invalid', port: 22, user: 'u', projectRoot: '/main' };
  let calls = 0;
  const store = { get: key => key === AUTHORIZATION_KEY ? grant : undefined, update: async () => {} };
  const gateway = new ProjectGateway({ root: () => root, workers: () => [worker], store, methods: () => ({
    'projects.branchRun': async () => { mcpInvocation.getStore().permission('experiment'); calls++; return { ok: true }; },
  }) });
  await gateway.call('branch_plan_run', { branchRoot: 'C:/registered-branch', planFile: 'experiment.md' });
  assert.equal(calls, 1);
  grant = { ...grant, permissions: ['sync', 'agents'] };
  await assert.rejects(gateway.call('branch_plan_run', { branchRoot: 'C:/registered-branch', planFile: 'experiment.md' }), /MCP_AUTHORIZATION_REQUIRED/);
  assert.equal(calls, 1);
});


test('branch registration and opening use the current project grant and exact host selection', async () => {
  const root = process.cwd();
  let grant = { ...createProjectAuthorization(root), permissions: ['configuration'], workers: [] };
  const calls = [];
  const gateway = new ProjectGateway({ root: () => root, workers: () => [{ id: 'unrelated' }],
    store: { get: () => grant }, methods: () => Object.fromEntries([
      ['projects.registerAncestor', 'ancestor'], ['projects.registerBranch', 'register'],
      ['projects.createBranch', 'create'], ['projects.openBranch', 'open'],
    ].map(([method, action]) => [method, async params => {
      mcpInvocation.getStore().permission('configuration'); calls.push({ action, params }); return { ok: true };
    }])) });
  for (const name of ['branch_register_ancestor', 'branch_register', 'branch_create'])
    assert.equal((await gateway.call(name, {})).ok, true);
  await assert.rejects(gateway.call('branch_open', { branchProjectId: '' }), /MCP_BRANCH_SELECTION_REQUIRED/);
  await gateway.call('branch_open', { branchProjectId: 'exact-id' });
  assert.equal(calls.at(-1).params.branchProjectId, 'exact-id');
  grant = { ...grant, permissions: [] };
  await assert.rejects(gateway.call('branch_create', {}), /MCP_AUTHORIZATION_REQUIRED/);
  assert.equal(calls.length, 4);
});


test('branch cleanup continuation accepts only the reviewed unsent targets after native confirmation', async () => {
  const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true); let entry;
  function visit(node) { if (ts.isPropertyAssignment(node) && node.name?.getText(tree) === '"projects.branchRemovalContinue"') entry = node.getText(tree); ts.forEachChild(node, visit); }
  visit(tree); assert.ok(entry);
  let approved = false, allowed = true, calls = 0, detail = '';
  const grant = { permission: () => { if (!allowed) throw Error('REVOKED'); } };
  const Host = vm.runInNewContext(ts.transpileModule('class Host { make(){ return {' + entry + '}; } };Host',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    stringField: (params, key) => params[key], UiCommandCancelled: Error,
    mcpInvocation: { getStore: () => grant, run: async (scope, action) => { scope.workers(); return action(); } },
    peekProjectConnectionValue() {}, SshTransportIdentity_1: { resolveOpenSshBinding: async () => ({ hostname: 'server', user: 'u', port: 22 }) },
    vscode: { window: { showWarningMessage: async (_title, options) => { detail = options.detail; return approved ? '继续原审核' : undefined; } } },
  });
  const run = { failedBackends: new Set(), attempted: new Set(), unsent: new Set(['unsent']), reviewedBackendByToken: new Map(),
    readyReferences: () => [],
    batches: [{ token: 'unsent', node: { id: 'w', kind: 'remote', sshBinding: { hostname: 'server', user: 'u', port: 22 } }, rows: [{ absolutePath: '/root/exact' }] }],
    assertCurrent() {}, continueReviewed: async () => { run.continuationAssert(); calls++; return { ok: true, state: 'accepted' }; } };
  const host = new Host(); Object.assign(host, { queryBranchRemovalFromMcp: async () => ({ state: 'continuable' }), branchRemovalRuns: new Map([['branch', run]]),
    branchProjectService: () => ({ registeredBranch: () => ({ workspaceRoot: 'branch' }) }), loadTunnelConfig: () => ({}), loadSetupConfig: () => ({}),
    workerCodeSyncTargets: () => [{ id: 'w', host: 'alias', port: 22, user: 'u', remotePath: '/root/exact' }],
    sftpServerOptions: () => ({ host: 'alias', user: 'u', port: 22 }) });
  const invoke = host.make()['projects.branchRemovalContinue'];
  await assert.rejects(invoke({ branchProjectId: 'branch' }), /已取消/); assert.equal(calls, 0); assert.match(detail, /\/root\/exact/);
  approved = true; allowed = false; await assert.rejects(invoke({ branchProjectId: 'branch' }), /REVOKED/); assert.equal(calls, 0);
  allowed = true; assert.equal((await invoke({ branchProjectId: 'branch' })).state, 'accepted'); assert.equal(calls, 1);
  allowed = false; assert.throws(() => run.continuationAssert(), /REVOKED/);
  allowed = true; approved = false; run.batches = [];
  run.readyReferences = () => [{ kind: 'local', frozen: { cwd: 'C:/ancestor', ref: 'refs/heads/test', localOid: 'a'.repeat(40) } }];
  await assert.rejects(invoke({ branchProjectId: 'branch' }), /已取消/); assert.equal(calls, 1);
  assert.match(detail, /C:\/ancestor/); assert.match(detail, /refs\/heads\/test/); assert.ok(detail.includes('a'.repeat(40)));
  approved = true; assert.equal((await invoke({ branchProjectId: 'branch' })).state, 'accepted'); assert.equal(calls, 2);
  run.readyReferences = () => [];
  await assert.rejects(invoke({ branchProjectId: 'branch' }), /原审核目标不完整/); assert.equal(calls, 2);
});

test('branch cleanup status asks for the exact current node and stops on cancellation or changed SSH', async () => {
  const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const method = cls.members.find(node => node.name?.getText(tree) === 'queryBranchRemovalFromMcp').getText(tree);
  let approved = false, binding = { hostname: 'server', user: 'u', port: 22 }, calls = 0, shown = '';
  const target = { id: 'w', host: 'alias', port: 22, user: 'u', remotePath: '/branch' };
  const invocation = { permission() {} };
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + method + '};Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    mcpInvocation: { getStore: () => invocation, run: async (scope, action) => { assert.equal(scope.workers()[0].projectRoot, '/branch'); return action(); } },
    peekProjectConnectionValue() {}, UiCommandCancelled: Error, Set,
    SshTransportIdentity_1: { resolveOpenSshBinding: async () => binding },
    vscode: { window: { showInformationMessage: async (_title, opts) => { shown = opts.detail; return approved ? '确认查询' : undefined; } } },
  });
  const run = { state: 'unknown', unsent: new Set(), batches: [{ token: 't', node: { id: 'w', kind: 'remote', sshBinding: binding }, rows: [{ absolutePath: '/branch' }] }] };
  const host = new Host(); Object.assign(host, { branchRemovalRuns: new Map([['id', run]]), context: { globalState: { get() {} } },
    captureProjectContext: () => ({}), projectContextIsCurrent: () => true,
    branchProjectService: () => ({ registeredBranch: () => ({ workspaceRoot: 'branch' }), registeredRootId: () => 'id' }),
    loadTunnelConfig: () => ({}), loadSetupConfig: () => ({}), workerCodeSyncTargets: () => [target], sftpServerOptions: () => ({ host: 'alias', user: 'u', port: 22 }),
    recheckBranchRemoval: async (_id, current) => { current(); calls++; return { state: 'unknown' }; },
  });
  await assert.rejects(host.queryBranchRemovalFromMcp('id'), /取消/); assert.equal(calls, 0); assert.match(shown, /server:22/);
  approved = true; binding = { hostname: 'other', user: 'u', port: 22 };
  await assert.rejects(host.queryBranchRemovalFromMcp('id'), /SSH 身份已变化/); assert.equal(calls, 0);
  binding = run.batches[0].node.sshBinding; await host.queryBranchRemovalFromMcp('id'); assert.equal(calls, 1);
});

test('MCP cleanup settlement retains registration until full selection is explicitly reviewed', async () => {
  const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
  const source=fs.readFileSync('src/extension/legacy.ts','utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=tree.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='RealtimeTunnelPanelProvider');
  const method=cls.members.find(node=>node.name?.getText(tree)==='recheckBranchRemoval').getText(tree);
  const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
    {mcpInvocation:{getStore:()=>({})}});
  let fullQueries=0,writes=0;
  const run={state:'unknown',batches:[],attempted:new Set(),unsent:new Set(),references:[],fullSelection:{remote:[{id:'other'}]}};
  const host=new Host();Object.assign(host,{branchRemovalRuns:new Map([['branch',run]]),context:{globalState:{update:async()=>{writes++;}}},
    verifyBranchRemovalFullSelection:async()=>{fullQueries++;}});
  const result=await host.recheckBranchRemoval('branch');
  assert.equal(result.state,'settled');assert.equal(result.removed,false);assert.match(result.message,/完整原选择/);
  assert.equal(fullQueries,0);assert.equal(writes,0);assert.equal(host.branchRemovalRuns.has('branch'),true);
  run.references = [{ kind: 'local', state: 'ready' }];
  run.continueReviewed = async () => {}; run.readyReferences = () => run.references;
  const pendingRef = await host.recheckBranchRemoval('branch');
  assert.equal(pendingRef.state, 'continuable'); assert.equal(writes, 0);
});

test('MCP stop refresh without an approved root does not query any branch', async () => {
  const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
  const source=fs.readFileSync('src/extension/legacy.ts','utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=tree.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='RealtimeTunnelPanelProvider');
  const method=cls.members.find(node=>node.name?.getText(tree)==='refreshBranchRuns').getText(tree);
  const Host=vm.runInNewContext(ts.transpileModule('class Host {'+method+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,
    {mcpInvocation:{getStore:()=>({})}});
  let queries=0;const host=new Host();host.branchProjectService=()=>{queries++;throw Error('unexpected query')};
  const result=await host.refreshBranchRuns('mcp-stop-branch');assert.equal(result.roots.length,0);assert.equal(queries,0);
});

test('branch cleanup preview cancels before local or remote inspection', async () => {
  const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const method = cls.members.find(node => node.name?.getText(tree) === 'previewRegisteredBranchRemoval').getText(tree);
  let inspections = 0, detail = '';
  const grant = { permission() {} };
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + method + '};Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    path: require('node:path'), samePath: (a, b) => a === b, workspaceRoot: () => 'manager', peekProjectConnectionValue() {},
    mcpInvocation: { getStore: () => grant }, UiCommandCancelled: Error,
    SshTransportIdentity_1: { resolveOpenSshBinding: async () => ({ hostname: 'server', user: 'u', port: 22 }) },
    vscode: { window: { showInformationMessage: async (_title, options) => { detail = options.detail; return undefined; } } },
  });
  const worker = { id: 'w', enabled: true }, target = { id: 'w', host: 'alias', user: 'u', port: 22, remotePath: '/branch' };
  const service = { registeredBranch: () => ({ workspaceRoot: 'branch' }), registeredRootId: () => 'id',
    registryInventory: () => ({ ancestors: [], branches: ['branch'] }), previewBranchRemovalInBackground: () => { inspections++; } };
  const host = new Host(); Object.assign(host, { branchProjectService: () => service, loadTunnelConfig: () => ({}),
    loadSetupConfig: () => ({ workerTunnels: [worker] }), workerCodeSyncTarget: () => target,
    agentRuntimeDirs: () => ({ installDir: '/agent' }), sftpServerOptions: () => ({ host: 'alias', user: 'u', port: 22 }),
    simpleSftpApiCall: () => { inspections++; } });
  await assert.rejects(host.previewRegisteredBranchRemoval('id'), /取消/);
  assert.equal(inspections, 0); assert.match(detail, /server:22/); assert.match(detail, /\/branch/);
});

test('exact retry observes the original task before its stop and rejects unknown state', async () => {
  const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
  const source=fs.readFileSync('src/extension/ManualDispatchHost.ts','utf8');
  const tree=ts.createSourceFile('ManualDispatchHost.ts',source,ts.ScriptTarget.Latest,true);
  const cls=tree.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='ManualDispatchHost');
  const method=cls.members.find(node=>node.name?.getText(tree)==='ports').getText(tree);
  let execution='unknown',posts=0,reads=0;
  const Host=vm.runInNewContext(ts.transpileModule('class Host { constructor(host,root){this.host=host;this.root=root;} '+method+' };Host',
    {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
      vscode:{workspace:{workspaceFolders:[{uri:{fsPath:'root'}}]}},mcpInvocation:{getStore:()=>undefined},
      queryTask:async()=>{reads++;return {state:{execution},task:{observation:{}}};},
      stopPulledTask:async()=>{posts++;},randomUUID:()=> 'operation',
    });
  const h={captureProjectContext:()=>({root:'root'}),client:{},distributedPlanStopEpoch:1,
    effectiveConnectionMode:()=>'',workerActionTargets:()=>[],projectContextIsCurrent:()=>true};
  const ports=new Host(h,'root').ports(true),plan={id:'p'},job={index:1};
  await assert.rejects(ports.observeOriginal(plan,job),/终态未核实/);assert.equal(reads,1);assert.equal(posts,0);
  await assert.rejects(ports.stop(plan,job),/终态未核实/);assert.equal(reads,2);assert.equal(posts,0);
  execution='failed';await ports.observeOriginal(plan,job);await ports.stop(plan,job);assert.equal(reads,4);assert.equal(posts,1);
});


test('branch recall freezes the selected task and requires native confirmation', async () => {
  const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const method = cls.members.find(node => node.name?.getText(tree) === 'recallBranchTaskFromUi').getText(tree);
  let approved = false, allowed = true, calls = 0, captured;
  const invocation = { permission: () => { if (!allowed) throw Error('REVOKED'); } };
  const mcpInvocation = { getStore: () => invocation, run: async (scope, action) => { scope.workers(); return action(); } };
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + method + '};Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    stringField: (params, key) => params[key], canonicalComparablePath: value => value, UiCommandCancelled: Error, mcpInvocation,
    SshTransportIdentity_1: { assertOpenSshBinding: async () => {} },
    vscode: { window: { showWarningMessage: async () => approved ? '确认召回' : undefined } },
  });
  const binding = { alias: 'alias', hostname: 'server', user: 'u', port: 22 };
  const target = { id: 'w', host: 'alias', port: 22, user: 'u', remotePath: '/branch', sshBinding: binding };
  const branch = { root: 'branch', assertCurrent() {}, assertScopeCurrent: async () => {}, client: { disconnect: async () => {} } };
  let recalled = false;
  const host = new Host(); Object.assign(host, { branchManualInFlight: new Map(), branchQueueRounds: new Map(),
    assertBranchDispatchRoot: value => value, captureProjectContext: () => ({}), projectContextIsCurrent: () => true,
    openBranchExecutionScope: async () => branch, bindBranchSshRound: async () => {}, branchCodeSyncTargets: () => [target],
    loadBranchQueueForMutation: async () => ({ plans: [{ id: 'p', planFile: 'p.yaml', jobs: [recalled ? { index: 1, status: 'pending', localQueueOnly: true, command: 'run', nextCommandId: 'next' } : { index: 1, workerId: 'w', commandId: 'c', lifecycleProtocol: 2, command: 'run' }] }] }),
    recallPlanToLocalQueueFromUi: async args => { calls++; captured = args; recalled = true; return { status: 'completed' }; },
  });
  const selected = { branchRoot: 'branch', workflowId: 'p', workerId: 'w', commandId: 'c', jobIndex: 1 };
  await assert.rejects(host.recallBranchTaskFromUi(selected), /取消/); assert.equal(calls, 0);
  approved = true; allowed = false; await assert.rejects(host.recallBranchTaskFromUi(selected), /REVOKED/); assert.equal(calls, 0);
  allowed = true; await host.recallBranchTaskFromUi(selected); assert.equal(calls, 1);
  assert.equal(captured.expectedCommandId, 'c'); assert.equal(captured.expectedWorkerId, 'w'); assert.equal(captured._branchScope.root, 'branch');
});


test('branch transfer dispatches only after the exact recall succeeds', async () => {
  const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8'); const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true); let entry;
  function visit(node) { if (ts.isPropertyAssignment(node) && node.name?.getText(tree) === '"projects.branchTransfer"') entry = node.getText(tree); ts.forEachChild(node, visit); }
  visit(tree); assert.ok(entry);
  const Host = vm.runInNewContext(ts.transpileModule('class Host { make(){ return {' + entry + '}; } }; Host',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, { stringField: (row, key) => row[key], errorMessage: error => error.message });
  let recall = { status: 'unknown' }, calls = 0, chosen;
  const host = new Host(); Object.assign(host, { recallBranchTaskFromUi: async () => recall,
    dispatchBranchJobFromUi: async args => { calls++; chosen = args; return { status: 'queued' }; } });
  const transfer = host.make()['projects.branchTransfer'], args = { branchRoot: 'b', workflowId: 'p', targetWorkerId: 'old', commandId: 'c', jobIndex: 1 };
  assert.equal((await transfer(args)).status, 'unknown'); assert.equal(calls, 0);
  recall = { status: 'completed', recalledCommand: 'run', nextCommandId: 'new' };
  assert.equal((await transfer(args)).status, 'queued'); assert.equal(chosen._recalledTask.nextCommandId, 'new'); assert.equal(chosen._recalledTask.originalWorkerId, 'old');
  host.dispatchBranchJobFromUi = async () => { throw Error('cancelled'); };
  await assert.rejects(transfer(args), /已召回到分支本机队列/);
});


test('branch retry never falls back to another task when the original identity changes', async () => {
  const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8'); const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const method = cls.members.find(node => node.name?.getText(tree) === 'dispatchBranchJobFromUi').getText(tree);
  let prompts = 0;
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + method + '};Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    stringField: (row, key) => row[key], canonicalComparablePath: value => value, UiCommandCancelled: Error,
    mcpInvocation: { getStore: () => ({ permission() {} }) },
    vscode: { window: { showQuickPick: async () => { prompts++; return undefined; } } },
  });
  const branch = { targets: [], assertCurrent() {}, client: { disconnect: async () => {} } };
  const host = new Host(); Object.assign(host, { branchManualInFlight: new Map(), assertBranchDispatchRoot: value => value,
    captureProjectContext: () => ({}), projectContextIsCurrent: () => true, openBranchExecutionScope: async () => branch,
    bindBranchSshRound: async () => {}, loadBranchQueueForMutation: async () => ({ plans: [{ id: 'p', resultPathPolicy: 'declared',
      jobs: [{ index: 1, workerId: 'w', commandId: 'new', status: 'failed', lifecycleProtocol: 2, command: 'run' }] }] }),
  });
  await assert.rejects(host.dispatchBranchJobFromUi({ branchRoot: 'b', _retryTask: { workflowId: 'p', jobIndex: 1, workerId: 'w', commandId: 'old' } }), /身份或状态已变化/);
  assert.equal(prompts, 0);
});


test('branch status requires a fresh exact selection and scopes the observation to that project', async () => {
  const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8'); const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const method = cls.members.find(node => node.name?.getText(tree) === 'queryBranchRunsFromMcp').getText(tree);
  let approved = false, allowed = true, reads = 0, received;
  const parent = { permission: () => { if (!allowed) throw Error('REVOKED'); } };
  const invocation = { getStore: () => parent, run: async (scope, action) => { assert.equal(scope.workers()[0].id, 'w'); return action(); } };
  const Host = vm.runInNewContext(ts.transpileModule('class Host {' + method + '};Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    mcpInvocation: invocation, UiCommandCancelled: Error, registeredBranchConfiguration: async () => ({}),
    vscode: { window: { showInformationMessage: async () => approved ? '确认查询' : undefined } },
  });
  const branch = { setup: {}, connectionSnapshot: 'stable', assertCurrent() {}, client: { disconnect: async () => {} } };
  const host = new Host(); Object.assign(host, { assertBranchDispatchRoot: root => root, captureProjectContext: () => ({}),
    projectContextIsCurrent: () => true, branchExecutionContext: () => branch, schedulerSettings: () => ({}),
    workerActionTargets: () => [{ id: 'w', host: 'host', port: 22, user: 'u', project_dir: '/branch', local_agent_url: 'tunnel' }],
    refreshBranchRuns: async (_reason, root, guard) => { guard(branch, 'w'); received = root; reads++; return { roots: [{ root }] }; },
  });
  await assert.rejects(host.queryBranchRunsFromMcp('branch'), /取消/); assert.equal(reads, 0);
  approved = true; allowed = false; await assert.rejects(host.queryBranchRunsFromMcp('branch'), /REVOKED/); assert.equal(reads, 0);
  allowed = true; await host.queryBranchRunsFromMcp('branch'); assert.equal(reads, 1); assert.equal(received, 'branch');
});


test('branch registration wrappers return actual selected registry records and preserve cancellation', async () => {
 const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
 const source=fs.readFileSync('src/extension/legacy.ts','utf8'),tree=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
 const cls=tree.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='RealtimeTunnelPanelProvider');
 const names=['registerAncestorProjectFromUi','registerBranchProjectFromUi','createBranchFromAncestorFromUi'];
 const methods=names.map(name=>cls.members.find(n=>n.name?.getText(tree)===name).getText(tree));
 let approve=true;const records=[{id:'a',gitRoot:'C:/actual/ancestor'},{id:'b',workspaceRoot:'C:/actual/branch',ancestorId:'a'}];
 const service={registerAncestor:async()=>records[0],registerBranch:async()=>records[1],previewCreateBranch:()=>({ancestorLabel:'a',ancestorRoot:'C:/actual/ancestor',branch:'new',baseRef:'master',baseCommit:'abc',targetPath:'C:/actual/new',warnings:[],digest:'d'}),
  confirmCreateBranch:async()=>({ok:true,message:'created',record:{id:'c',workspaceRoot:'C:/actual/new'}})};
 const Host=vm.runInNewContext(ts.transpileModule('class Host {'+methods.join('\n')+'};Host',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  readGitIdentityProbe:root=>({toplevel:root,branch:'feature',headCommit:'abc'}),mcpInvocation:{getStore:()=>({permission(){}})},UiCommandCancelled:Error,
  initializeCreatedBranchConnections:async()=>{},vscode:{window:{showInformationMessage:async()=>approve?'确认登记':undefined,showWarningMessage:async()=>approve?'确认创建':undefined,showInputBox:async()=> 'new'}}});
 const h=new Host();Object.assign(h,{context:{},pickBranchProjectDirectory:async()=> 'C:/actual/ancestor',pickBranchProject:async()=>({id:'a',label:'a'}),
  branchProjectService:()=>service,withUnifiedAdmissionLease:async(_label,fn)=>fn(),initializeBranchConnections:async()=>{},scheduleBranchProjectsVerify(){},refreshUnifiedDispatchPolicyAfterRegistryChange(){}});
 const results=[await h.registerAncestorProjectFromUi(),await h.registerBranchProjectFromUi(),await h.createBranchFromAncestorFromUi()];
 assert.equal(results[0].record,records[0]);assert.equal(results[1].record,records[1]);assert.equal(results[2].record.workspaceRoot,'C:/actual/new');
 const validate=new (require('@modelcontextprotocol/sdk/validation/ajv').AjvJsonSchemaValidator)().getValidator(require('../../src/mcp/ToolResults.ts').toolOutputSchema('operation_get'));
 for(const [i,tool] of ['branch_register_ancestor','branch_register','branch_create'].entries())
  assert.equal(validate({operationId:'op',status:'succeeded',tool,resultAvailable:true,result:results[i]}).valid,true);
 approve=false;await assert.rejects(h.registerBranchProjectFromUi(),/取消/);
});
