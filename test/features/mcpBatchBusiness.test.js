const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { ProjectGateway } = require('../../dist/mcp/ProjectGateway');
const { ProjectMcpOperations } = require('../../dist/mcp/ProjectOperations');
const { createProjectAuthorization, AUTHORIZATION_KEY } = require('../../dist/mcp/ProjectAuthorization');
const { runPlanStopClearBatch } = require('../../dist/extension/PlanStopClearBatchHost');

function hostFixture() {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const names = ['forgetBranchProjectRegistrationFromUi', 'compareBranchResults', 'verifyBranchHeadBinding', 'verifyBranchHeadBindingFromUi', 'stopAllPlansFromUi'];
  const members = names.map(name => cls.members.find(node => node.name?.getText(ast) === name));
  const api = cls.members.find(node => node.name?.getText(ast) === 'createLocalApiMethods');
  const obj = api.body.statements.find(node => ts.isVariableStatement(node)).declarationList.declarations[0].initializer;
  const apiNames = ['projects.forget', 'projects.compareLocal', 'projects.verifyHead', 'plans.stopClearBatch'];
  const properties = obj.properties.filter(node => apiNames.includes(node.name?.text));
  assert.equal(properties.length, apiNames.length);
  const events = [], state = { answer: '移除登记', queue: { plans: [], deferred: [] }, snapshot: { state: 'ok', queue: { plans: [] } }, binding: { ok: true, coveredFiles: 1, coveredBytes: 4, failures: [], note: 'checked' } };
  class Cancelled extends Error {}
  const scope = { path, Date, Map, Object, UiCommandCancelled: Cancelled,
    ...require('../../dist/extension/PlanStopClearBatchHost'),
    mcpInvocation: { getStore: () => undefined }, stringField: (row, key) => typeof row[key] === 'string' ? row[key] : '', errorMessage: error => error.message,
    workspaceRoot: () => '/root', uniqueStrings: rows => [...new Set(rows)], operationResultPlanFile: row => row.planFile,
    canonicalComparablePath: value => String(value).toLowerCase(), hasVerifiedCompletion: (_plan, job) => Boolean(job.verified),
    vscode: { window: { showWarningMessage: async () => state.answer, showInformationMessage: async (_message, options) => { state.detail = options?.detail; } } },
    readGitIdentityProbe: root => ({ toplevel: root, headCommit: 'abc123', branch: 'main', dirty: true }),
    BranchHeadBinding: { runGitBinary: () => {}, bindPlanSourceToCommit: async input => { events.push(['bind', input]); return state.binding; } } };
  const code = `class Host { ${members.map(node => node.getText(ast)).join('\n')} methods() { return { ${properties.map(node => node.getText(ast)).join(',')} }; } }; Host`;
  const Host = vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope);
  const host = new Host();
  Object.assign(host, { branchProjectsProjection: () => ({ ancestors: [{ record: { id: 'a', gitRoot: '/a' } }], branches: [{ record: { id: 'b', workspaceRoot: '/b' } }] }),
    branchProjectService: () => ({ forget: async (kind, id) => { events.push(['forget', kind, id]); }, registryInventory: () => ({ ancestors: ['/a'], branches: ['/b'] }) }),
    withUnifiedAdmissionLease: async (_label, fn) => fn(), scheduleBranchProjectsVerify() {}, refreshUnifiedDispatchPolicyAfterRegistryChange() {}, postState() {},
    assertBranchDispatchRoot: root => { if (root !== '/b') throw Error('not registered'); return root; }, branchQueueSnapshotFor: async root => root === '/a' ? { state: 'missing' } : state.snapshot,
    loadDistributedQueue: async () => state.queue, buildPlanRuntimeEvidenceState: () => ({ operations: {} }),
    stopAndClearPlansFromUi: async ({ planFiles }) => ({ status: 'partial', message: 'partial', results: planFiles.map(planFile => ({ planFile, status: 'failed' })) }) });
  return { host, api: host.methods(), events, state };
}

test('registration removal keeps exact kind and ID and reports native cancellation', async () => {
  const f = hostFixture();
  for (const [kind, id] of [['ancestor', 'a'], ['branch', 'b']]) {
    f.state.answer = undefined;
    const cancelled = await f.api['projects.forget']({ kind, branchProjectId: id });
    assert.equal(cancelled.cancelled, true); assert.equal(f.events.length, 0);
    f.state.answer = '移除登记'; const result = await f.api['projects.forget']({ kind, branchProjectId: id });
    assert.equal(result.ok, true); assert.deepEqual(Array.from(f.events.pop()), ['forget', kind, id]);
  }
  await assert.rejects(f.api['projects.forget']({ kind: 'branch', branchProjectId: '' }), /准确/);
});

test('local summary and exact PLAN HEAD verification share the panel business methods', async () => {
  const f = hostFixture(), plan = { id: 'plan-1', planFile: 'plan.yaml', revision: 'r1', jobs: [{ status: 'completed', lifecycleProtocol: 2, command: 'run', verified: true }], executionSource: { manifest: { 'a.py': {} } }, gitProvenance: { localCommit: 'old' } };
  f.state.snapshot = { state: 'ok', queue: { plans: [plan] } };
  const summary = await f.api['projects.compareLocal']({});
  assert.equal(summary.roots[0].queueState, 'missing'); assert.equal(summary.roots[1].plans[0].verified, 1);
  const result = await f.api['projects.verifyHead']({ branchRoot: '/b', planId: 'plan-1' });
  assert.equal(result.planId, 'plan-1'); assert.equal(result.dirty, true); assert.equal(result.sameRunCommit, false);
  assert.equal(f.events[0][1].executionSource, plan.executionSource);
  await assert.rejects(f.api['projects.verifyHead']({ branchRoot: '/b', planId: 'other' }), /不在/);
  f.state.snapshot = { state: 'corrupt', error: 'broken' }; await assert.rejects(f.api['projects.verifyHead']({ branchRoot: '/b', planId: 'plan-1' }), /broken/);
  f.state.snapshot = { state: 'ok', queue: { plans: [{ id: 'plan-1' }] } }; await assert.rejects(f.api['projects.verifyHead']({ branchRoot: '/b', planId: 'plan-1' }), /清单/);
});

test('HEAD verification keeps the clicked PLAN and separates manifest equality from run provenance', async () => {
  const { host, api, state, events } = hostFixture();
  const first = { id: 'p1', planFile: 'one.yaml', executionSource: { manifest: { 'one.py': {} } } };
  const second = { id: 'p2', planFile: 'two.yaml', executionSource: { manifest: { 'two.py': {} } } };
  state.snapshot.queue.plans = [first, second];
  const request = { branchRoot: '/b', planId: 'p2' };
  const shown = await host.verifyBranchHeadBindingFromUi(request);
  assert.equal(shown.planId, 'p2');
  assert.equal(events[0][1].executionSource, second.executionSource);
  assert.match(state.detail, /原运行提交未知/);
  assert.doesNotMatch(state.detail, /同一提交|与当前 HEAD 不同/);
  const missing = await api['projects.verifyHead'](request);
  assert.equal(missing.ok, true);
  assert.equal(missing.provenanceCommit, '');
  assert.equal(missing.sameRunCommit, false);
  second.gitProvenance = { localCommit: 'ABC123' };
  assert.equal((await api['projects.verifyHead'](request)).sameRunCommit, true);
  state.snapshot.queue.plans = [first];
  await assert.rejects(host.verifyBranchHeadBindingFromUi(request), /所选 PLAN/);
  assert.equal(events.length, 3);
});

test('PLAN batch native review preserves selection cancellation and partial rows', async () => {
  const f = hostFixture();
  assert.equal((await f.api['plans.stopClearBatch']({ all: true })).status, 'completed');
  f.state.queue = { plans: [{ planFile: 'pending.yaml', jobs: [{ status: 'pending' }] }, { planFile: 'blocked.yaml', jobs: [{ status: 'blocked' }] }], deferred: [{ planFile: 'old.yaml', status: 'pending' }] };
  const all = await f.api['plans.stopClearBatch']({ all: true });
  assert.equal(all.results.length, 2); assert.equal(all.results[0].planFile, 'pending.yaml'); assert.equal(all.results[1].planFile, 'blocked.yaml');
  assert.equal(f.state.queue.deferred[0].planFile, 'old.yaml');
  const queueApi = require('../../dist/features/DistributedPlanQueue');
  const queue = { plans: [{ id: 'p1', planFile: 'pending.yaml', revision: 'r', codeFingerprint: 'c', jobs: [{ index: 0, attempt: 1, status: 'pending' }] }], deferred: [{ id: 'old', planFile: 'pending.yaml', status: 'pending' }] };
  const targets = queueApi.distributedStopTargets(queue, 'pending.yaml');
  assert.equal(targets.length, 1); assert.equal(targets[0].workerId, undefined);
  const cleared = queueApi.removeConfirmedDistributedPlan(queue, 'pending.yaml', { jobKeys: new Set([targets[0].jobKey]), deferredIds: new Set() });
  assert.equal(cleared.plans.length, 0); assert.equal(cleared.deferred[0].id, 'old');
  const selected = await f.api['plans.stopClearBatch']({ planFiles: ['a.yaml', 'b.yaml'] });
  assert.equal(selected.status, 'partial'); assert.equal(selected.results[1].planFile, 'b.yaml');
  await assert.rejects(f.api['plans.stopClearBatch']({ all: true, planFiles: ['a.yaml'] }), /明确/);
  const prepared = [], actions = [], host = { projectContextGeneration: 1, client: {}, stopAndClearPlanFromUi: async ({ planFile }) => ({ planFile, preview: planFile, validate: async () => true, run: async () => { actions.push(planFile); return { status: planFile === 'a' ? 'completed' : 'failed', message: planFile }; } }), finishPlanStopClear() {} };
  const cancelled = await runPlanStopClearBatch(host, ['a', 'b'], '/root', async text => { prepared.push(text); return false; }, () => '/root');
  assert.equal(cancelled.status, 'cancelled'); assert.equal(actions.length, 0);
  const partial = await runPlanStopClearBatch(host, ['a', 'b'], '/root', async () => true, () => '/root');
  assert.equal(partial.status, 'partial'); assert.equal(partial.results.length, 2); assert.equal(prepared.length, 1);
});

test('MCP catalog and operation receipts route exact batch and branch arguments', async () => {
  const f = hostFixture(), root = __dirname, records = {}, values = new Map();
  values.set(AUTHORIZATION_KEY, { ...createProjectAuthorization(root), permissions: ['configuration', 'experiment'] });
  const store = { get: key => values.get(key) }, gateway = new ProjectGateway({ root: () => root, workers: () => [], store, methods: () => f.api });
  const catalog = await gateway.catalog();
  for (const name of ['branch_forget', 'branch_local_summary', 'branch_verify_head', 'plan_stop_clear_batch']) assert.ok(catalog.some(row => row.name === name));
  await assert.rejects(gateway.call('plan_stop_clear_batch', { all: true, planFiles: ['a'] }), /SELECTION_INVALID/);
  const operations = new ProjectMcpOperations({ root: () => root, gateway: () => gateway, records: () => records, changed() {} });
  const receipt = await operations.call('branch_forget', { kind: 'branch', branchProjectId: 'b' });
  await new Promise(resolve => setImmediate(resolve));
  const result = operations.status(receipt.operationId);
  assert.equal(result.result.branchProjectId, 'b'); assert.equal(result.result.kind, 'branch');
});

test('MCP receipts and operation results preserve complete native business outcomes', async () => {
  const { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
  const { PROJECT_TOOLS } = require('../../dist/mcp/ToolCatalog');
  const f = hostFixture(), root = __dirname, records = {}, values = new Map();
  values.set(AUTHORIZATION_KEY, createProjectAuthorization(root));
  f.api['mcp.operation'] = () => {};
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: key => values.get(key) }, methods: () => f.api });
  const operations = new ProjectMcpOperations({ root: () => root, gateway: () => gateway, records: () => records, changed() {} });
  const ajv = new AjvJsonSchemaValidator(), tool = name => PROJECT_TOOLS.find(row => row.name === name);
  async function execute(name, args) {
    const receipt = await operations.call(name, args);
    assert.equal(ajv.getValidator(tool(name).outputSchema)(receipt).valid, true, name + ' receipt');
    await new Promise(resolve => setImmediate(resolve));
    const result = await operations.call('operation_get', { operationId: receipt.operationId });
    const validation = ajv.getValidator(tool('operation_get').outputSchema)(result);
    assert.equal(validation.valid, true, name + ' result: ' + JSON.stringify(validation.errors));
    if (name === 'branch_forget' && result.result.cancelled) {
      assert.equal(result.status, 'cancelled');
      assert.equal(result.businessStatus, 'cancelled');
    }
    return result.result;
  }
  f.state.answer = undefined;
  assert.equal((await execute('branch_forget', { kind: 'branch', branchProjectId: 'b' })).cancelled, true);
  f.state.snapshot = { state: 'corrupt', error: 'bad queue' };
  const summary = await execute('branch_local_summary', {});
  assert.equal(summary.roots[0].queueState, 'missing'); assert.equal(summary.roots[1].queueState, 'corrupt');
  const plan = { id: 'p', planFile: 'p.yaml', revision: 'r', jobs: [], executionSource: { manifest: { a: {} } } };
  f.state.snapshot = { state: 'ok', queue: { plans: [plan] } };
  f.state.binding = { ok: false, coveredFiles: 0, coveredBytes: 0, failures: Array.from({ length: 11 }, (_, i) => ({ path: 'file-' + i, reason: 'different' })), note: 'mismatch' };
  const head = await execute('branch_verify_head', { branchRoot: '/b', planId: 'p' });
  assert.equal(head.ok, false); assert.equal(head.failures.length, 11); assert.equal(head.failures[10].path, 'file-10');
  for (const status of ['partial', 'failed', 'cancelled']) {
    f.host.stopAndClearPlansFromUi = async () => ({ status, message: status, results: [{ planFile: 'p.yaml', status,
      stopResults: [{ workerId: 'worker', commandId: 'cmd', state: 'returned', result: { stoppedTasks: [] } }] }] });
    const batch = await execute('plan_stop_clear_batch', { planFiles: ['p.yaml'] });
    assert.equal(batch.status, status); assert.equal(batch.results[0].status, status);
  }
});
