const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');

const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
const cls = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
const methods = cls.members.filter(node => ['branchScalarBinding', 'withBranchScalarViewer', 'scalarViewerQuery', 'scalarViewerQueryScoped', 'branchTensorboardMcp'].includes(node.name?.getText(ast)))
  .map(node => node.getText(ast)).join('\n');

test('branch viewer freezes its registration, project identity and connection without exposing the connection', async () => {
  let identity = 'inode-a', connection = 'secret-a', registered = 'branch-a', disconnects = 0;
  const Host = vm.runInNewContext(ts.transpileModule(`class Host {${methods}}; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    { Buffer, crypto, WorkflowBinding: { probeWorkspace: () => identity } });
  const host = new Host();
  host.captureProjectContext = () => ({});
  host.projectContextIsCurrent = () => true;
  host.scalarViewerSigningKey = async () => 'a'.repeat(64);
  host.branchProjectService = () => ({ registeredRootId: () => registered });
  host.branchExecutionContext = root => ({ root, connectionSnapshot: connection, assertCurrent() {}, client: { disconnect: async () => { disconnects++; } } });
  host.scalarEndpoints = () => [['worker-a', {}]];
  const branch = host.branchExecutionContext('C:/branch');
  const binding = await host.branchScalarBinding(branch);
  const scope = 'branch.v1.' + Buffer.from(JSON.stringify({ root: branch.root, registrationId: registered, endpointId: 'worker-a', binding })).toString('base64url');
  assert.equal(Buffer.from(scope.slice('branch.v1.'.length), 'base64url').toString().includes(connection), false);
  host.scalarViewerQueryScoped = async (params, endpoint, _signal, actual) => ({ params, endpoint, root: actual.root });
  const result = await host.scalarViewerQuery({ action: 'catalog' }, scope);
  assert.equal(result.endpoint, 'worker-a'); assert.equal(result.root, 'C:/branch');
  connection = 'secret-b';
  await assert.rejects(host.scalarViewerQuery({ action: 'catalog' }, scope), /配置已变化/);
  connection = 'secret-a'; identity = 'inode-b';
  await assert.rejects(host.scalarViewerQuery({ action: 'catalog' }, scope), /配置已变化/);
  identity = 'inode-a'; registered = 'branch-b';
  await assert.rejects(host.scalarViewerQuery({ action: 'catalog' }, scope), /登记已变化/);
  assert.equal(disconnects, 3);
});

test('a branch viewer link alone cannot start TensorBoard without a real user confirmation', async () => {
  let answer = '', sent = 0, checked = 0;
  const Host = vm.runInNewContext(ts.transpileModule(`class Host {${methods}}; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    Buffer, crypto, UiCommandCancelled: class UiCommandCancelled extends Error {},
    vscode: { window: { showWarningMessage: async () => answer } },
  });
  const host = new Host();
  host.tensorboardTarget = () => ({ worker: { id: 'w' }, endpoint: { localPort: 12345 }, projectDir: '/branch' });
  host.openTensorBoardFromUi = async (_message, _external, branch) => { await branch.beforeTensorboardMutation(); sent++; };
  const branch = { root: 'C:/branch', setup: {}, assertCurrent() { checked++; } };
  await assert.rejects(host.scalarViewerQueryScoped({ action: 'native.open' }, 'w', undefined, branch), /已取消/);
  assert.equal(sent, 0);
  answer = '启动 TensorBoard';
  await host.scalarViewerQueryScoped({ action: 'native.open' }, 'w', undefined, branch);
  assert.ok(checked >= 3); assert.equal(sent, 1);
  host.captureProjectContext = () => ({ root: 'C:/main' });
  host.tensorboardTargetIsCurrent = () => true;
  host.openTensorBoardFromUi = async () => { sent++; };
  answer = '';
  await assert.rejects(host.scalarViewerQueryScoped({ action: 'native.open' }, 'w'), /已取消/);
  assert.equal(sent, 1);
  answer = '启动 TensorBoard';
  await host.scalarViewerQueryScoped({ action: 'native.open' }, 'w');
  assert.equal(sent, 2);
});

test('MCP branch TensorBoard mutation requires the real target confirmation and retains parent revocation', async () => {
  const { AsyncLocalStorage } = require('node:async_hooks');
  const invocation = new AsyncLocalStorage();
  let answer = '', revoked = false, revokeOnConfirm = false, changed = false, changeOnConfirm = false, sent = 0, checked = 0, closed = 0;
  const Host = vm.runInNewContext(ts.transpileModule(`class Host {${methods}}; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    Buffer, crypto, mcpInvocation: invocation,
    UiCommandCancelled: class UiCommandCancelled extends Error {},
    vscode: { window: { showWarningMessage: async () => { if (revokeOnConfirm) revoked = true; if (changeOnConfirm) changed = true; return answer; } } },
    registeredBranchConfiguration: async () => ({ get: () => 6006 }),
  });
  const host = new Host();
  host.captureProjectContext = () => ({}); host.projectContextIsCurrent = () => true;
  host.assertBranchDispatchRoot = root => root;
  host.branchExecutionContext = root => ({ root, setup: {}, assertCurrent() { checked++; if (changed) throw Error('CONFIG_CHANGED'); }, client: { disconnect: async () => { closed++; } } });
  host.tensorboardTarget = () => ({ worker: { id: 'w' }, endpoint: { localHost: '127.0.0.1', localPort: 12345 }, projectDir: '/branch' });
  host.postTensorboardAction = async (_id, _action, _body, branch) => { await branch.beforeTensorboardMutation(); invocation.getStore().permission('experiment'); sent++; return { status: 'completed', running: false }; };
  const parent = { permission: () => { if (revoked) throw Error('REVOKED'); }, workers: () => [] };
  const call = () => invocation.run(parent, () => host.branchTensorboardMcp({ branchRoot: 'C:/branch', targetWorkerId: 'w' }, 'stop'));
  await assert.rejects(call(), /已取消/); assert.equal(sent, 0);
  answer = '确认本次操作'; revokeOnConfirm = true;
  await assert.rejects(call(), /REVOKED/); assert.equal(sent, 0);
  revoked = false; revokeOnConfirm = false; changeOnConfirm = true;
  await assert.rejects(call(), /CONFIG_CHANGED/); assert.equal(sent, 0);
  changed = false; changeOnConfirm = false; const result = await call();
  assert.equal(result.running, false); assert.equal(result.branchRoot, 'C:/branch'); assert.equal(sent, 1); assert.ok(checked >= 3); assert.equal(closed, 4);
});
