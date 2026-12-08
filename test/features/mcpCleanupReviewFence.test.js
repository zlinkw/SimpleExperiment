const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../../src/extension/McpHost.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
function confirmationDependency(name) {
  if (name === '../mcp/ConfirmationWindow') return { withChatConfirmation: value => value };
  if (name === '../mcp/ChatConfirmations') return require('../../dist/mcp/ChatConfirmations.js');
}

test('MCP review revokes its exact native approval after workspace changes', async () => {
  for (const scenario of ['stable', 'returned', 'observed-then-error', 'lost', 'missing-id', 'revoke-failed']) {
    let changed; const calls = [], root = '/project-a', reviewId = 'a'.repeat(32);
    const workspace = { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders(fn) { changed = fn; return { dispose() {} }; } };
    const preview = { token: 'old', digest: 'digest', action: 'delete', confirmations: 0, batchExecuting: false,
      node: { id: 'local', kind: 'local', root }, targets: [{ missing: false }] };
    const host = { context: { workspaceState: {} }, captureProjectContext: () => ({ generation: 1 }), projectContextIsCurrent: () => true,
      simpleSftpApiCall: async (method, params, _timeout, _progress, _observation, _guard, _branch, _before, _reconcile, observe) => {
      calls.push({ method, params });
      if (method === 'files.cleanup.status') return preview;
      if (method === 'files.branchCleanup.review') {
        if (scenario !== 'stable') { workspace.workspaceFolders = [{ uri: { fsPath: '/project-b' } }]; changed(); assert.equal(params.signal.aborted, true); }
        if (scenario === 'lost') throw Error('MCP_WORKSPACE_CHANGED');
        const result = { ok: true, reviewed: 1, rejected: [], ...(scenario === 'missing-id' ? {} : { reviewId }) };
        if (scenario === 'observed-then-error') { observe(result); throw Error('MCP_WORKSPACE_CHANGED'); }
        return result;
      }
      if (method === 'files.cleanup.cancelReview') {
        if (scenario === 'revoke-failed') throw Error('unverified');
        return { ok: true, token: params.token, reviewId: params.reviewId, state: 'invalidated' };
      }
      throw Error('unexpected method');
    } };
    const module = { exports: {} };
    vm.runInNewContext(compiled, { module, exports: module.exports, AbortController, require(name) {
      if (confirmationDependency(name)) return confirmationDependency(name);
      if (name === 'vscode') return { workspace };
      if (name === '../mcp/ProjectGateway') return { ProjectGateway: class { constructor(ports) { this.ports = ports; } } };
      if (name === '../mcp/Invocation') return { mcpInvocation: { getStore: () => undefined } };
      if (name.startsWith('.')) return {};
      return require(name);
    } });
    const gateway = module.exports.mcpGateway(host);
    if (scenario === 'stable') assert.equal((await gateway.ports.reviewFiles({ location: 'local', token: 'old' })).requiredConfirmations, 2);
    else await assert.rejects(gateway.ports.reviewFiles({ location: 'local', token: 'old' }), scenario === 'revoke-failed' ? /撤销未确认.*unverified/ : scenario === 'lost' ? /回执未知.*撤销未确认/ : scenario === 'missing-id' ? /身份未核实.*撤销未确认/ : /MCP_WORKSPACE_CHANGED/);
    const cancellations = calls.filter(call => call.method === 'files.cleanup.cancelReview');
    if (scenario === 'lost' || scenario === 'stable' || scenario === 'missing-id') assert.equal(cancellations.length, 0);
    else assert.deepEqual({ ...cancellations[0].params }, { token: 'old', digest: 'digest', consumerRoot: root, reviewId });
    assert.equal(calls.some(call => call.method === 'files.cleanup.execute'), false);
  }
});

test('MCP review rejects a workspace round trip during its first status request', async () => {
  let generation = 1, release, entered; const root = '/project-a', calls = [];
  const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  const workspace = { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) };
  const host = { context: { workspaceState: {} }, captureProjectContext: () => ({ generation }),
    projectContextIsCurrent: owner => owner.generation === generation,
    simpleSftpApiCall: async method => { calls.push(method); entered(); await gate; return { node: { id: 'local', kind: 'local', root } }; } };
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, AbortController, require(name) {
    if (confirmationDependency(name)) return confirmationDependency(name);
      if (name === 'vscode') return { workspace };
    if (name === '../mcp/ProjectGateway') return { ProjectGateway: class { constructor(ports) { this.ports = ports; } } };
    if (name === '../mcp/Invocation') return { mcpInvocation: { getStore: () => undefined } };
    if (name.startsWith('.')) return {};
    return require(name);
  } });
  const request = module.exports.mcpGateway(host).ports.reviewFiles({ location: 'local', token: 'old' });
  await started; workspace.workspaceFolders = [{ uri: { fsPath: '/project-b' } }]; generation++;
  workspace.workspaceFolders = [{ uri: { fsPath: root } }]; generation++; release();
  await assert.rejects(request, /MCP_WORKSPACE_CHANGED/);
  assert.deepEqual(calls, ['files.cleanup.status']);
});

test('MCP does not report stale completion when finalization finds a replacement', async () => {
  const root = '/project', node = { id: 'local', kind: 'local', root }, token = 'old', digest = 'digest';
  const initial = { token, digest, node, rootIdentity: { path: root }, operationId: 'op', action: 'delete', authorizationMode: 'confirmed_paths',
    batchExecuting: false, targets: [{ relativePath: 'out', missing: false }], states: ['completed'], observations: [{ state: 'completed', status: 'gone' }] };
  let calls = 0, changed = true, statusError = false, forged = false; const host = { context: { workspaceState: {} }, simpleSftpApiCall: async (_method, params) => {
    calls++; return params.finalizeCompleted ? { ...initial, finalized: true, ...(forged ? { rootIdentity: { path: '/other' } } : {}), batchReceipt: { operationId: 'op', action: 'delete-fast', phase: 'completed', exitCode: 0 }, ...(changed ? { targetChanged: true } : { statusQueryError: 'SETTLEMENT_UNKNOWN' }) }
      : { ...structuredClone(initial), ...(statusError ? { statusQueryError: 'QUERY_UNKNOWN' } : {}) };
  } };
  const workspace = { workspaceFolders: [{ uri: { fsPath: root } }] }, module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, AbortController, require(name) {
    if (confirmationDependency(name)) return confirmationDependency(name);
      if (name === 'vscode') return { workspace };
    if (name === '../mcp/ProjectGateway') return { ProjectGateway: class { constructor(ports) { this.ports = ports; } } };
    if (name === '../mcp/Invocation') return { mcpInvocation: { getStore: () => undefined } };
    if (name === '../features/SyncScopeDelete') return { endedCleanup: () => true };
    if (name.startsWith('.')) return {};
    return require(name);
  } });
  const result = await module.exports.mcpGateway(host).ports.sftp.call('files.cleanup.status', { location: 'local', token });
  assert.equal(calls, 3); assert.equal(result.targetChanged, true); assert.equal(result.observations[0].state, 'unknown');
  assert.equal(result.states[0], 'unknown'); assert.match(result.finalizationError, /SOURCE_RECREATED_OR_CHANGED/);
  forged = true;
  const mismatched = await module.exports.mcpGateway(host).ports.sftp.call('files.cleanup.status', { location: 'local', token });
  assert.equal(mismatched.targetChanged, undefined); assert.equal(mismatched.states[0], 'unknown');
  assert.match(mismatched.finalizationError, /CLEANUP_FINALIZATION_UNVERIFIED/);
  forged = false;
  changed = false;
  const failed = await module.exports.mcpGateway(host).ports.sftp.call('files.cleanup.status', { location: 'local', token });
  assert.equal(failed.states[0], 'unknown'); assert.equal(failed.observations[0].state, 'unknown');
  assert.match(failed.finalizationError, /CLEANUP_FINALIZATION_UNVERIFIED/);
  statusError = true;
  const unverified = await module.exports.mcpGateway(host).ports.sftp.call('files.cleanup.status', { location: 'local', token });
  assert.equal(unverified.states[0], 'unknown'); assert.equal(unverified.observations[0].state, 'unknown');
  assert.equal(unverified.statusQueryError, 'QUERY_UNKNOWN');
});
