const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts');
const { ProjectMcpOperations } = require('../../src/mcp/ProjectOperations.ts');
const { createProjectAuthorization } = require('../../src/mcp/ProjectAuthorization.ts');
const { mcpInvocation } = require('../../src/mcp/Invocation.ts');
const { hasVerifiedCompletion, completionIdentity } = require('../../src/features/VerifiedCompletion.ts');
const { jobArtifactScopes } = require('../../src/features/LatestJobArtifacts.ts');
const PlanArtifactSyncStatus = require('../../src/features/PlanArtifactSyncStatus.ts');
const { rpcTimeoutMs } = require('../../src/api/LocalApiClient.ts');
const { stagedSlotReleaseEvidenceReady } = require('../../src/features/JobArtifactSyncIdentity.ts');

function fixture() {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const method = cls.members.find(node => node.name?.getText(tree) === 'artifactSyncFromUi').getText(tree);
  const reviewMethod = cls.members.find(node => node.name?.getText(tree) === 'reviewStagedSlotDeletion').getText(tree);
  const api = cls.members.find(node => node.name?.getText(tree) === 'createLocalApiMethods'), props = [];
  function visit(node) { if (ts.isPropertyAssignment(node) && ['"tasks.artifactStatus"', '"tasks.artifactSync"', '"tasks.artifactStageRelease"', '"tasks.artifactStageReview"'].includes(node.name.getText(tree))) props.push(node.getText(tree)); ts.forEachChild(node, visit); }
  visit(api); assert.equal(props.length, 4);
  const root = process.cwd(), scope = { paths: ['work_dirs'], excluded: ['work_dirs/private'] }, calls = [];
  const targets = [{ id: 'a', host: 'a', user: 'u', port: 22, remotePath: '/project' }, { id: 'b', host: 'b', user: 'u', port: 22, remotePath: '/project' }];
  const job = { index: 0, command: 'train', commandId: 'cmd', workerId: 'a', outputDir: 'work_dirs/run', outputs: [], status: 'completed', lifecycleProtocol: 2 };
  const plan = { id: 'plan', projectId: root, jobs: [job] };
  job.verifiedCompletion = { schemaVersion: 1, identity: completionIdentity(plan, job), verifiedAt: '2026-01-01T00:00:00Z', exitCode: 0 };
  let answer, onReview = () => {}, detail, stageReview = 'cancelled'; const reviewCalls = [];
  class CompletedJobSyncHost { constructor(_host, _root, current) { this.current = current; } async run(paths, options) { this.current(); calls.push({ paths, options }); return { synced: 1, excluded: 0, errors: [] }; } }
  class UiCommandCancelled extends Error {}
  const globals = { CompletedJobSyncHost, UiCommandCancelled, hasVerifiedCompletion, completionIdentity, PlanArtifactSyncStatus, jobArtifactScopes, mcpInvocation,
    workspaceRoot: () => root, configuredMirrorScope: () => structuredClone(scope), path, crypto: require('node:crypto'), cleanupDigest: value => JSON.stringify(value), errorMessage: error => String(error?.message || error),
    guardCleanupSftpCall: async (host, _root, name, params, guard, _branch, observe) => { guard(); const result = await host.simpleSftpApiCall(name, params); observe?.(result); guard(); return result; },
    vscode: { Uri: { file: value => value }, workspace: { getConfiguration: () => ({}) }, window: { showWarningMessage: async (_title, options) => { if (options) { detail = options.detail; onReview(); } return answer; }, showInformationMessage: async () => {} } } };
  const code = ts.transpileModule(`class Host { ${method} ${reviewMethod} methods(){return {${props.join(',')}}} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(code, globals), host = new Host();
  Object.assign(host, { client: {}, projectContextGeneration: 1, workerCodeSyncTargets: () => targets, loadDistributedQueue: async () => ({ plans: [plan] }), withManualResultSync: fn => fn(), postState: () => {},
    releaseJobStageBlockSlotsFromUi: async value => { calls.push(value); return { status: 'submitted', token: 'a'.repeat(48), message: 'submitted' }; },
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, sftpServerOptions: () => ({ host: 'a', user: 'u', port: 22, remotePath: '/project' }),
    isolatedDeleteState: async (_root, mode, entry) => { if (mode !== 'get') { reviewCalls.push(mode); return; }
      return { kind: 'staged-slot', originalId: entry.originalId, reviewId: 'b'.repeat(48), settled: false, open: stageReview !== 'unknown', uncertain: false,
        targets: [{ node: { kind: 'remote', id: 'a', host: 'a', user: 'u', port: 22, root: '/project' }, path: 'clean_dir/job-' + 'c'.repeat(48) + '/slot', type: 'directory', backendToken: entry.originalId, backendDigest: 'digest', rootIdentity: { inode: 1 } }], groups: [{ token: entry.originalId, state: stageReview === 'unknown' ? 'admitted' : 'unsent', ...(stageReview === 'unknown' ? { operationId: 'op' } : {}) }] }; },
    simpleSftpApiCall: async (name, params) => { reviewCalls.push(name); const destination = 'clean_dir/job-' + 'c'.repeat(48) + '/slot';
      if (name === 'files.cleanup.status') return { token: params.token, digest: 'digest', rootIdentity: { inode: 1 }, recoverySshBinding: { host: 'a' }, operationId: 'op', targets: [{ destination, type: 'directory' }], ...(stageReview === 'unknown' ? { isolatedDelete: { phase: 'unknown', operationId: 'op' } } : {}) };
      if (name === 'files.cleanup.isolationParentsPreview') return { eligible: true, isolationParentCleanup: true, includeIsolatedArtifacts: true, safety: { doubleConfirmation: 1, parentCwdRequired: 1 }, rootIdentity: { inode: 1 }, sourceIsolationTokens: ['a'.repeat(48)], token: 'parent', digest: 'parent-digest', targets: [], confirmationPaths: ['/project/' + destination] };
      if (name === 'files.branchCleanup.review') return stageReview === 'cancelled' ? { cancelled: true } : { ok: true, reviewed: 1, rejected: [], reviewId: 'd'.repeat(32) };
      if (name === 'files.cleanup.isolatedMaintenanceDelete') {
        if (stageReview === 'accepted') return { state: 'accepted', token: 'a'.repeat(48), operationId: 'op' };
        return { receipt: { operationId: 'op', action: 'delete-fast', phase: 'completed', ...(stageReview === 'completed' ? { exitCode: 0 } : {}) }, ...(stageReview === 'failed' ? { executorFailure: { code: 'CLEANUP_FAILED', exitCode: 9, endProof: 'remote_window_exit', executorOutputError: { message: 'output unavailable' } } } : {}) };
      }
      if (name === 'files.cleanup.observeBatch') return { ok: true, observationId: params.observationId, rootIdentity: { inode: 1 }, capabilities: { batchCleanupObservation: 1 }, observations: [{ key: 'target', relativePath: destination, type: 'directory', status: 'gone', executorsChecked: true, executors: [] }] };
      throw Error('unexpected ' + name); } });
  const grant = createProjectAuthorization(root), workers = () => targets.map(({ id, host, port, user, remotePath }) => ({ id, host, port, user, projectRoot: remotePath }));
  const gateway = new ProjectGateway({ root: () => root, workers, store: { get: () => grant }, methods: () => host.methods() });
  return { root, host, gateway, grant, targets, scope, calls, plan, reviewCalls, stageReview: value => stageReview = value, detail: () => detail, answer: value => answer = value, onReview: value => onReview = value };
}

test('current project job artifact tools share host scope, review and identity fences', async () => {
  const f = fixture(), args = { planId: 'plan', jobIndex: 0, commandId: 'cmd' };
  const status = await f.gateway.call('job_artifact_status', args);
  assert.equal(status.status, 'completed'); assert.equal(f.calls[0].options.verifyOnly, true);
  assert.deepEqual(Array.from(f.calls[0].options.excluded), ['work_dirs/private']);
  const cancelled = await f.gateway.call('job_artifact_sync', args);
  assert.equal(cancelled.status, 'cancelled'); assert.equal(f.calls.length, 1);
  assert.match(f.detail(), /work_dirs\/run/); assert.match(f.detail(), /work_dirs\/private/);
  f.answer('确认同步'); f.onReview(() => { f.grant.permissions = ['experiment']; });
  await assert.rejects(f.gateway.call('job_artifact_sync', args), /AUTHORIZATION_REQUIRED/); assert.equal(f.calls.length, 1);
  f.grant.permissions = ['experiment', 'sync']; f.onReview(() => { f.scope.excluded = []; });
  await assert.rejects(f.gateway.call('job_artifact_sync', args), /变化/); assert.equal(f.calls.length, 1);
  const abort = new AbortController(); f.scope.excluded = ['work_dirs/private']; f.onReview(() => abort.abort(new Error('request cancelled')));
  await assert.rejects(f.gateway.call('job_artifact_sync', args, { signal: abort.signal }), /request cancelled/); assert.equal(f.calls.length, 1);
  f.scope.excluded = ['work_dirs/private']; f.onReview(() => {});
  const result = await f.gateway.call('job_artifact_sync', args); assert.equal(result.status, 'completed'); assert.equal(f.calls.length, 2);
  f.onReview(() => { f.plan.jobs[0].outputDir = 'work_dirs/changed'; });
  await assert.rejects(f.gateway.call('job_artifact_sync', args), /变化/); assert.equal(f.calls.length, 2);
  await assert.rejects(f.gateway.call('job_artifact_sync', { ...args, commandId: 'other' }), /没有所选/); assert.equal(f.calls.length, 2);
});

test('job artifact operations return long receipts and direct API does not time out while awaiting review', async () => {
  const f = fixture(), records = {}, operations = new ProjectMcpOperations({ root: () => f.root, gateway: () => f.gateway, records: () => records, changed: () => {} });
  const receipt = await operations.call('job_artifact_status', { planId: 'plan', jobIndex: 0, commandId: 'cmd' });
  assert.equal(receipt.status, 'running'); assert.equal(receipt.requestScope, 'tool_request');
  await new Promise(resolve => setImmediate(resolve));
  const result = operations.status(receipt.operationId); assert.equal(result.result.status, 'completed');
  assert.equal(rpcTimeoutMs('experiment', 'tasks.artifactStatus'), 0); assert.equal(rpcTimeoutMs('experiment', 'tasks.artifactSync'), 0);
  assert.equal(rpcTimeoutMs('experiment', 'tasks.artifactStageRelease'), 0); assert.equal(rpcTimeoutMs('experiment', 'tasks.artifactStageReview'), 0);
});

test('single Worker artifact status reports no synchronization and no file verification', async () => {
  const f = fixture(); f.targets.splice(1);
  const args = { planId: 'plan', jobIndex: 0, commandId: 'cmd' };
  for (const name of ['job_artifact_status', 'job_artifact_sync']) {
    const result = await f.gateway.call(name, args);
    assert.equal(result.status, 'completed');
    assert.equal(result.syncRequirement, 'not_required');
    assert.equal(result.fileVerification, 'not_checked');
    assert.equal(result.nextTool, 'task_list');
    assert.equal(result.fileQuery, 'browseJobArtifacts');
    const schema = require('../../src/mcp/ToolCatalog.ts').PROJECT_TOOLS.find(tool => tool.name === 'operation_get').outputSchema;
    const observed = { operationId: 'mcp-test', status: 'succeeded', tool: name, resultAvailable: true, result };
    assert.equal(new (require('@modelcontextprotocol/sdk/validation/ajv').AjvJsonSchemaValidator)().getValidator(schema)(observed).valid, true);
  }
  assert.equal(f.calls.length, 0);
});

test('long MCP operations keep their host lifetime after the initial request ends', async () => {
  const request = new AbortController(), host = new AbortController(), records = {};
  let received, started, release;
  const entered = new Promise(resolve => { started = resolve; });
  const gateway = { authorize: async () => {}, call: async (_name, _args, context) => {
    received = context.signal; await new Promise(resolve => { release = resolve; started(); }); return { status: 'completed' };
  } };
  const operations = new ProjectMcpOperations({ root: () => 'project', gateway: () => gateway, records: () => records, changed: () => {} });
  const receipt = await operations.call('job_artifact_status', {}, { signal: request.signal, detachedSignal: host.signal });
  await entered; request.abort();
  assert.equal(received, host.signal); assert.equal(received.aborted, false);
  release(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(operations.status(receipt.operationId).result.status, 'completed');
});

test('staging MCP release and review use the original token and current project authorization', async () => {
  const f = fixture(), args = { planId: 'plan', jobIndex: 0, commandId: 'cmd', workerId: 'a' };
  const result = await f.gateway.call('job_artifact_stage_release', args);
  assert.equal(result.status, 'submitted'); assert.equal(f.calls[0]._api, true);
  const review = await f.gateway.call('job_artifact_stage_review', { token: result.token, workerId: 'a' });
  assert.equal(review.status, 'cancelled'); assert.equal(review.token, result.token);
  assert.equal(f.reviewCalls.includes('files.cleanup.isolatedMaintenanceDelete'), false);
  f.stageReview('accepted'); const records = {}, operations = new ProjectMcpOperations({ root: () => f.root, gateway: () => f.gateway, records: () => records, changed: () => {} });
  const receipt = await operations.call('job_artifact_stage_review', { token: result.token, workerId: 'a' });
  await new Promise(resolve => setImmediate(resolve));
  const observed = operations.status(receipt.operationId); assert.equal(observed.result.status, 'submitted'); assert.equal(observed.result.token, result.token);
  assert.equal(f.reviewCalls.filter(name => name === 'files.cleanup.isolatedMaintenanceDelete').length, 1);
  f.stageReview('unknown'); const unknown = await f.gateway.call('job_artifact_stage_review', { token: result.token, workerId: 'a' });
  assert.equal(unknown.status, 'unknown'); assert.equal(unknown.token, result.token);
  assert.equal(f.reviewCalls.filter(name => name === 'files.cleanup.isolatedMaintenanceDelete').length, 1);
  f.stageReview('failed'); const failed = await f.gateway.call('job_artifact_stage_review', { token: result.token, workerId: 'a' });
  assert.equal(failed.status, 'failed'); assert.equal(failed.token, result.token);
  assert.match(failed.message, /CLEANUP_FAILED/); assert.match(failed.message, /9/); assert.match(failed.message, /output unavailable/);
  const entry = await f.host.isolatedDeleteState(f.root, 'get', { originalId: result.token });
  assert.equal(await f.host.reviewStagedSlotDeletion(f.root, entry), false);
  f.stageReview('completed'); const completed = await f.gateway.call('job_artifact_stage_review', { token: result.token, workerId: 'a' });
  assert.equal(completed.status, 'completed'); assert.equal(completed.token, result.token);
  f.grant.permissions = ['experiment'];
  await assert.rejects(f.gateway.call('job_artifact_stage_review', { token: result.token, workerId: 'a' }), /AUTHORIZATION_REQUIRED/);
  assert.equal(f.calls.length, 1);
});

test('staging capability gate accepts the paired SFTP actual catalog', () => {
  const root = process.env.SIMPLE_TEST_SFTP_ROOT;
  assert.ok(root && path.isAbsolute(root), 'SIMPLE_TEST_SFTP_ROOT must name the paired candidate');
  const source = fs.readFileSync(path.join(root, 'extension.js'), 'utf8');
  const tree = ts.createSourceFile('sftp.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let initializer, api; const methods = [];
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'API_METHOD_CAPABILITIES') initializer = node.initializer.getText(tree);
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'createLocalApiMethods') api = node;
    ts.forEachChild(node, visit);
  }
  visit(tree); assert.ok(initializer && api);
  function properties(node) { if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) methods.push(node.name.text); ts.forEachChild(node, properties); }
  properties(api);
  const methodOptions = vm.runInNewContext(`(${initializer})`, { FPSYNC_MAX_BATCH_BYTES: 512 * 1024 * 1024 });
  assert.equal(stagedSlotReleaseEvidenceReady({ methods, methodOptions }), true);
});

test('partial and unknown artifact results release panel actions while preserving detail', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'postUiCommandStatus') method = node.getText(tree); ts.forEachChild(node, visit); }
  visit(tree); assert.ok(method);
  const code = ts.transpileModule(`class Host { ${method} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(code, { OPERATION_NOTICE_COMMANDS: new Set() }), host = new Host(), messages = [];
  Object.assign(host, { logOperationFact() {}, reportOperationNotice() {}, view: { webview: { postMessage: value => messages.push(value) } } });
  host.postUiCommandStatus('a', 'partial', 'retryJobArtifactSync', '部分完成');
  host.postUiCommandStatus('b', 'unknown', 'releaseJobStageBlockSlots', '结果未知');
  host.postUiCommandStatus('c', 'submitted', 'releaseJobStageBlockSlots', '已受理');
  assert.deepEqual(messages.map(row => [row.status, row.message]), [['failed', '部分完成'], ['unknown', '结果未知'], ['submitted', '已受理']]);
});
