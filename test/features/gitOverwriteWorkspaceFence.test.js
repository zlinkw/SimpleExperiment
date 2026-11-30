const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const read = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');
const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

test('workspace generation change during preview prevents opening the review', async () => {
  const root = '/project-a'; let current = true, opened = false;
  const vscode = { workspace: { workspaceFolders: [{ uri: { fsPath: root } }] }, window: { createWebviewPanel: () => { opened = true; } } };
  const module = { exports: {} };
  vm.runInNewContext(compile(read('extension/GitOverwriteReview.ts')), { module, exports: module.exports, AbortController, require(name) {
    if (name === 'vscode') return vscode;
    if (name === '../project/GitOverwrite') return { previewGitOverwrite: async () => { current = false; return {}; } };
    if (name === '../core/UiCommandCancelled') return { UiCommandCancelled: class extends Error {} };
    return require(name);
  } });
  await assert.rejects(module.exports.reviewGitOverwrite(root, async () => {}, undefined, undefined, undefined,
    () => { if (!current) throw Error('WORKSPACE_CHANGED'); }), /WORKSPACE_CHANGED/);
  assert.equal(opened, false);
});

test('review stops before confirmation if the project changes while reading status', async () => {
  let receive; const calls = [], root = '/project-a', messages = [];
  const vscode = { ViewColumn: { Active: 1 }, workspace: { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) }, window: { createWebviewPanel: () => ({
    webview: { onDidReceiveMessage: fn => { receive = fn; return { dispose() {} }; }, postMessage: async value => messages.push(value) }, onDidDispose() {} }) } };
  const preview = { root, branch: 'main', upstream: 'remote', target: 'sha', writes: [], deletes: [], indexChanges: [], cleanup: { token: 'token', digest: 'digest' } };
  const module = { exports: {} };
  vm.runInNewContext(compile(read('extension/GitOverwriteReview.ts')), { module, exports: module.exports, AbortController, require(name) {
    if (name === 'vscode') return vscode;
    if (name === '../project/GitOverwrite') return { previewGitOverwrite: async () => preview, assertGitOverwriteCurrent: async () => {}, executeGitOverwrite: async () => calls.push('execute') };
    if (name === '../core/UiCommandCancelled') return { UiCommandCancelled: class extends Error {} };
    return require(name);
  } });
  const pending = module.exports.reviewGitOverwrite(root, async method => { calls.push(method); vscode.workspace.workspaceFolders[0].uri.fsPath = '/project-b';
    return { token: 'token', digest: 'digest', confirmations: 0, targets: [] }; }, undefined, undefined, async () => {});
  await new Promise(setImmediate); await receive({ type: 'confirm', phase: 1 });
  await assert.rejects(pending, /WORKSPACE_CHANGED/);
  assert.deepEqual(calls, ['files.cleanup.status']); assert.equal(messages.at(-1).type, 'error');
});

test('review passes tracked cleanup and write lease to the Git overwrite', async () => {
  let receive, passed, passedLease; const root = '/project-a';
  const vscode = { ViewColumn: { Active: 1 }, workspace: { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) }, window: { createWebviewPanel: () => ({
    webview: { onDidReceiveMessage: fn => { receive = fn; return { dispose() {} }; }, postMessage: async () => {} }, onDidDispose() {} }),
    showInformationMessage: () => {}, showErrorMessage: () => {} } };
  const preview = { root, branch: 'main', upstream: 'remote', target: 'sha', writes: [], deletes: [], indexChanges: [], cleanup: { token: 'token', digest: 'digest' } };
  const module = { exports: {} }, tracked = async () => [], lease = async () => {};
  vm.runInNewContext(compile(read('extension/GitOverwriteReview.ts')), { module, exports: module.exports, AbortController, require(name) {
    if (name === 'vscode') return vscode;
    if (name === '../project/GitOverwrite') return { previewGitOverwrite: async () => preview, assertGitOverwriteCurrent: async () => {},
      executeGitOverwrite: async (_preview, _call, _run, _guard, executor, writeLease) => { passed = executor; passedLease = writeLease; } };
    if (name === '../core/UiCommandCancelled') return { UiCommandCancelled: class extends Error {} };
    return require(name);
  } });
  const pending = module.exports.reviewGitOverwrite(root, async method => method === 'files.cleanup.status'
    ? { token: 'token', digest: 'digest', confirmations: 0 } : { ok: true, reviewed: 1, rejected: [], reviewId: 'a'.repeat(32) }, tracked, lease, async () => {});
  await new Promise(setImmediate); await receive({ type: 'confirm', phase: 1 }); await pending;
  assert.equal(passed, tracked); assert.equal(passedLease, lease);
});

for (const scenario of ['workspace', 'closed', 'already-sent']) test(`after acceptance ${scenario} preserves the original cleanup fence`, async () => {
  let receive, dispose, workspaceChanged, release, entered, notified, sends = 0; const root = '/project-a', revoked = [], errors = [];
  const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  const reported = new Promise(resolve => { notified = resolve; });
  const vscode = { ViewColumn: { Active: 1 }, workspace: { workspaceFolders: [{ uri: { fsPath: root } }],
    onDidChangeWorkspaceFolders: fn => { workspaceChanged = fn; return { dispose() {} }; } }, window: {
    createWebviewPanel: () => ({ webview: { onDidReceiveMessage: fn => { receive = fn; return { dispose() {} }; }, postMessage: async () => {} }, onDidDispose: fn => { dispose = fn; } }),
    showInformationMessage: () => { notified(); }, showErrorMessage: message => { errors.push(message); notified(); } } };
  const preview = { root, branch: 'main', upstream: 'remote', target: 'sha', writes: [], deletes: [], indexChanges: [], cleanup: { token: 'old', digest: 'digest' } };
  const module = { exports: {} };
  vm.runInNewContext(compile(read('extension/GitOverwriteReview.ts')), { module, exports: module.exports, AbortController, require(name) {
    if (name === 'vscode') return vscode;
    if (name === '../project/GitOverwrite') return { previewGitOverwrite: async () => preview, assertGitOverwriteCurrent: async () => {},
      executeGitOverwrite: async (_preview, _call, _run, guard) => { if (scenario === 'already-sent') sends++; entered(); await gate; guard(); if (scenario !== 'already-sent') sends++; } };
    if (name === '../core/UiCommandCancelled') return { UiCommandCancelled: class extends Error {} };
    return require(name);
  } });
  const task = module.exports.reviewGitOverwrite(root, async method => method === 'files.cleanup.status'
    ? { token: 'old', digest: 'digest', confirmations: 0 } : { ok: true, reviewed: 1, rejected: [], reviewId: 'a'.repeat(32) }, undefined, undefined,
    async request => { revoked.push({ ...request }); return { ok: true, token: request.token, reviewId: request.reviewId, state: 'invalidated' }; });
  await new Promise(setImmediate); await receive({ type: 'confirm', phase: 1 }); await task; await started;
  if (scenario === 'workspace') { vscode.workspace.workspaceFolders[0].uri.fsPath = '/project-b'; workspaceChanged();
    vscode.workspace.workspaceFolders[0].uri.fsPath = root; } else dispose();
  release(); await reported;
  assert.equal(sends, scenario === 'already-sent' ? 1 : 0);
  assert.equal(errors.length, 1);
  assert.match(errors[0], scenario === 'workspace' ? /WORKSPACE_CHANGED/ : /已关闭/);
  assert.deepEqual(revoked, [{ token: 'old', digest: 'digest', consumerRoot: root, reviewId: 'a'.repeat(32) }]);
});

test('closing or changing workspace during native review revokes only its exact review', async () => {
  for (const scenario of ['closed', 'workspace', 'after-phase', 'revoke-failed']) {
    let receive, dispose, workspaceChanged, finishReview, reviewSignal; const root = '/project-a', calls = [], errors = [], id = 'a'.repeat(32);
    const vscode = { ViewColumn: { Active: 1 }, workspace: { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders: fn => { workspaceChanged = fn; return { dispose() {} }; } }, window: {
      createWebviewPanel: () => ({ webview: { onDidReceiveMessage: fn => { receive = fn; return { dispose() {} }; }, postMessage: async message => {
        if (scenario === 'after-phase' && message.type === 'phase') vscode.workspace.workspaceFolders[0].uri.fsPath = '/project-b'; } },
        onDidDispose: fn => { dispose = fn; } }), showErrorMessage: message => errors.push(message) } };
    const preview = { root, branch: 'main', upstream: 'remote', target: 'sha', writes: [], deletes: [], indexChanges: [], cleanup: { token: 'old', digest: 'digest' } };
    const module = { exports: {} };
    vm.runInNewContext(compile(read('extension/GitOverwriteReview.ts')), { module, exports: module.exports, AbortController, require(name) {
      if (name === 'vscode') return vscode;
      if (name === '../project/GitOverwrite') return { previewGitOverwrite: async () => preview, assertGitOverwriteCurrent: async () => {}, executeGitOverwrite: async () => calls.push('execute') };
      if (name === '../core/UiCommandCancelled') return { UiCommandCancelled: class extends Error {} };
      return require(name);
    } });
    const pending = module.exports.reviewGitOverwrite(root, async (method, params) => method === 'files.cleanup.status'
      ? { token: 'old', digest: 'digest', confirmations: 0 } : new Promise(resolve => { reviewSignal = params.signal; finishReview = resolve; }), undefined, undefined,
      async request => { calls.push({ ...request }); if (scenario === 'revoke-failed') throw Error('unverified');
        return { ok: true, token: request.token, reviewId: request.reviewId, state: 'invalidated' }; });
    await new Promise(setImmediate); const confirmation = receive({ type: 'confirm', phase: 1 });
    await new Promise(setImmediate);
    if (scenario === 'workspace') { vscode.workspace.workspaceFolders[0].uri.fsPath = '/project-b'; workspaceChanged(); } else if (scenario !== 'after-phase') dispose();
    assert.equal(reviewSignal.aborted, ['closed','workspace','revoke-failed'].includes(scenario));
    finishReview({ ok: true, reviewed: 1, rejected: [], reviewId: id });
    await confirmation;
    await assert.rejects(pending, scenario === 'revoke-failed' ? /撤销未确认.*unverified/ : ['workspace','after-phase'].includes(scenario) ? /WORKSPACE_CHANGED/ : /已关闭/);
    assert.deepEqual(calls, [{ token: 'old', digest: 'digest', consumerRoot: root, reviewId: id }]);
    if (!['workspace','after-phase'].includes(scenario)) assert.match(errors[0], /Git 覆盖未完成/);
  }
});

test('a lost native review response reports unconfirmed revocation without guessing an identity', async () => {
  let receive; const root = '/project-a', cancelled = [];
  const vscode = { ViewColumn: { Active: 1 }, workspace: { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) }, window: {
    createWebviewPanel: () => ({ webview: { onDidReceiveMessage: fn => { receive = fn; return { dispose() {} }; }, postMessage: async () => {} }, onDidDispose() {} }) } };
  const preview = { root, branch: 'main', upstream: 'remote', target: 'sha', writes: [], deletes: [], indexChanges: [], cleanup: { token: 'old', digest: 'digest' } };
  const module = { exports: {} };
  vm.runInNewContext(compile(read('extension/GitOverwriteReview.ts')), { module, exports: module.exports, AbortController, require(name) {
    if (name === 'vscode') return vscode;
    if (name === '../project/GitOverwrite') return { previewGitOverwrite: async () => preview, assertGitOverwriteCurrent: async () => {} };
    if (name === '../core/UiCommandCancelled') return { UiCommandCancelled: class extends Error {} };
    return require(name);
  } });
  const pending = module.exports.reviewGitOverwrite(root, async method => {
    if (method === 'files.cleanup.status') return { token: 'old', digest: 'digest', confirmations: 0 };
    throw Error('WORKSPACE_CHANGED');
  }, undefined, undefined, async request => cancelled.push(request));
  await new Promise(setImmediate); await receive({ type: 'confirm', phase: 1 });
  await assert.rejects(pending, /WORKSPACE_CHANGED.*撤销未确认/); assert.deepEqual(cancelled, []);
});

test('a review identity observed before a late transport error is revoked', async () => {
  let receive; const root = '/project-a', cancelled = [], reviewId = 'b'.repeat(32);
  const vscode = { ViewColumn: { Active: 1 }, workspace: { workspaceFolders: [{ uri: { fsPath: root } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) }, window: {
    createWebviewPanel: () => ({ webview: { onDidReceiveMessage: fn => { receive = fn; return { dispose() {} }; }, postMessage: async () => {} }, onDidDispose() {} }) } };
  const preview = { root, branch: 'main', upstream: 'remote', target: 'sha', writes: [], deletes: [], indexChanges: [], cleanup: { token: 'old', digest: 'digest' } };
  const module = { exports: {} };
  vm.runInNewContext(compile(read('extension/GitOverwriteReview.ts')), { module, exports: module.exports, AbortController, require(name) {
    if (name === 'vscode') return vscode;
    if (name === '../project/GitOverwrite') return { previewGitOverwrite: async () => preview, assertGitOverwriteCurrent: async () => {} };
    if (name === '../core/UiCommandCancelled') return { UiCommandCancelled: class extends Error {} };
    return require(name);
  } });
  const pending = module.exports.reviewGitOverwrite(root, async (method, _params, observe) => {
    if (method === 'files.cleanup.status') return { token: 'old', digest: 'digest', confirmations: 0 };
    observe({ ok: true, reviewed: 1, rejected: [], reviewId }); throw Error('WORKSPACE_CHANGED');
  }, undefined, undefined, async request => { cancelled.push({ ...request }); return { ok: true, token: request.token, reviewId, state: 'invalidated' }; });
  await new Promise(setImmediate); await receive({ type: 'confirm', phase: 1 });
  await assert.rejects(pending, /WORKSPACE_CHANGED/);
  assert.deepEqual(cancelled, [{ token: 'old', digest: 'digest', consumerRoot: root, reviewId }]);
});

test('workspace change stops later Git or deletion effects at the next boundary', async () => {
  const text = read('project/GitOverwrite.ts'), start = text.indexOf('export async function executeGitOverwrite(');
  assert.ok(start >= 0); const source = text.slice(start).replace('export async function', 'async function');
  const calls = []; let current = true;
  const box = { assertGitOverwriteCurrent: async () => {}, git: async (_root, args) => { calls.push(args[0]); current = false; },
    assertGitOverwriteCleanupSettled: async () => {},
    fs: { async lstat() { throw Error('unexpected'); } }, path, runGitBinary: async () => ({ code: 0 }), Error };
  vm.createContext(box); vm.runInContext(compile(source + '\nthis.execute=executeGitOverwrite;'), box);
  const check = () => { if (!current) throw Error('WORKSPACE_CHANGED'); };
  await assert.rejects(box.execute({ root: '/a', target: 'sha', writes: ['x'], deletes: [], branch: 'main', head: 'old' }, async () => {}, undefined, check,
    undefined, async (_paths, work) => work(async () => {})), /WORKSPACE_CHANGED/);
  assert.deepEqual(calls, ['read-tree']);
  current = true; calls.length = 0;
  const preview = { root: '/a', target: 'sha', writes: [], deletes: ['x'], branch: 'main', head: 'old', cleanup: { token: 't', digest: 'd' } };
  await assert.rejects(box.execute(preview, async method => { calls.push(method); current = false; return { token: 't', digest: 'd', confirmations: 2 }; }, undefined, check), /WORKSPACE_CHANGED/);
  assert.deepEqual(calls, ['files.cleanup.status']);
});

test('a changed parent after cleanup stops Git writes', async () => {
  const text = read('project/GitOverwrite.ts'), start = text.indexOf('export async function executeGitOverwrite(');
  const source = text.slice(start).replace('export async function', 'async function');
  const calls = [], state = { branch: 'main', head: 'old', upstream: 'remote', target: 'sha', index: 'index' };
  const box = { assertGitOverwriteCurrent: async () => {}, snapshot: async () => state,
    assertGitOverwriteCleanupSettled: async () => {},
    completeConfirmedScopeDeletion: async () => [{ state: 'completed' }],
    filePath: async () => { throw Error('GIT_OVERWRITE_PATH_LINK'); },
    git: async (_root, args) => { calls.push(args[0]); }, fs: { realpath: async value => value }, path,
    runGitBinary: async () => ({ code: 0 }), Error };
  vm.createContext(box); vm.runInContext(compile(source + '\nthis.execute=executeGitOverwrite;'), box);
  const preview = { root: '/project', ...state, writes: ['out/file'], deletes: ['out/file'],
    identities: { 'out/file': 'old' }, cleanup: { token: 't', digest: 'd' } };
  await assert.rejects(box.execute(preview, async () => ({ token: 't', digest: 'd', confirmations: 2, targets: [] }), undefined, undefined,
    async () => [{ state: 'completed' }]), /GIT_OVERWRITE_PATH_LINK/);
  assert.deepEqual(calls, []);
});

test('pending cleanup blocks overlapping writes even when no delete is in the preview', async () => {
  const module = { exports: {} };
  vm.runInNewContext(compile(read('project/GitOverwrite.ts')), { module, exports: module.exports, process, Buffer, require(name) {
    if (name === './BranchHeadBinding') return { runGitBinary: async () => {}, parseLsTreeZ: () => new Map() };
    if (name === '../features/SyncScopeDelete') return {};
    return require(name);
  } });
  const root = path.resolve('fixture-project'), absolutePath = path.resolve(root, 'out', 'file');
  const preview = { root, writes: ['out/file'], deletes: [] }, calls = [];
  const inspect = async (method, params) => { calls.push([method, params.target.relativePath]);
    return { ok: true, rootIdentity: { path: root }, target: {type:'file',absolutePath}, executorScope: 'local_managed_cleanup_and_pending', executorsChecked: false, executors: [] }; };
  await assert.rejects(module.exports.assertGitOverwriteCleanupSettled(preview, inspect), /GIT_OVERWRITE_CLEANUP_PENDING/);
  assert.deepEqual(calls, [['files.cleanup.inspect', 'out/file']]);
  await module.exports.assertGitOverwriteCleanupSettled(preview, async () => ({ ok: true, rootIdentity: { path: root }, target: {type:'file',absolutePath},
    executorScope: 'local_managed_cleanup_and_pending', executorsChecked: true, executors: [] }));
});

test('pending cleanup stops Git writes after review', async () => {
  const source = read('project/GitOverwrite.ts').slice(read('project/GitOverwrite.ts').indexOf('export async function executeGitOverwrite('))
    .replace('export async function', 'async function');
  const calls = [], box = { assertGitOverwriteCurrent: async () => {}, assertGitOverwriteCleanupSettled: async () => { throw Error('GIT_OVERWRITE_CLEANUP_PENDING'); },
    git: async () => calls.push('write'), runGitBinary: async () => ({ code: 0 }), Error };
  vm.createContext(box); vm.runInContext(compile(source + '\nthis.execute=executeGitOverwrite;'), box);
  await assert.rejects(box.execute({ root: '/project', writes: ['out/file'], deletes: [] }, async () => {}, undefined, undefined, undefined,
    async (_paths, work) => work(async () => {})), /GIT_OVERWRITE_CLEANUP_PENDING/);
  assert.deepEqual(calls, []);
});

test('tracked cleanup receives the original review guard', async () => {
  const text = read('project/GitOverwrite.ts');
  const source = text.slice(text.indexOf('export async function executeGitOverwrite(')).replace('export async function', 'async function');
  const box = { assertGitOverwriteCurrent: async () => {}, runGitBinary: async () => ({ code: 0 }), Error };
  vm.createContext(box); vm.runInContext(compile(source + '\nthis.execute=executeGitOverwrite;'), box);
  const guard = () => {}, preview = { root: '/project', cleanup: { token: 't', digest: 'd' } };
  await assert.rejects(box.execute(preview, async () => ({ token: 't', digest: 'd', confirmations: 2, node: {}, targets: [] }),
    undefined, guard, async (_batch, receivedGuard) => { assert.equal(receivedGuard, guard); throw Error('guard-received'); }), /guard-received/);
});

test('Git overwrite acquires only its reviewed file ranges before writing', async () => {
  const source = read('project/GitOverwrite.ts').slice(read('project/GitOverwrite.ts').indexOf('export async function executeGitOverwrite('))
    .replace('export async function', 'async function');
  const writes = [], ranges = [], box = { assertGitOverwriteCurrent: async () => {}, assertGitOverwriteCleanupSettled: async () => {},
    git: async (_root, args) => writes.push(args[0]), runGitBinary: async () => ({ code: 0 }), Error };
  vm.createContext(box); vm.runInContext(compile(source + '\nthis.execute=executeGitOverwrite;'), box);
  await assert.rejects(box.execute({ root: '/project', writes: ['out/file'], deletes: [] }, async () => {}, undefined, undefined, undefined,
    async paths => { ranges.push(...paths); throw Error('RESOURCE_CONFLICT'); }), /RESOURCE_CONFLICT/);
  assert.deepEqual(ranges, ['out/file']); assert.deepEqual(writes, []);
});

test('reviewed Git writes run inside the range lease after the pending-cleanup recheck', async () => {
  const source = read('project/GitOverwrite.ts').slice(read('project/GitOverwrite.ts').indexOf('export async function executeGitOverwrite('))
    .replace('export async function', 'async function');
  const events = [], box = { assertGitOverwriteCurrent: async () => events.push('identity'),
    assertGitOverwriteCleanupSettled: async () => events.push('cleanup-check'),
    git: async (_root, args) => { events.push(args[0]); }, runGitBinary: async args => { events.push(args[0]); return { code: 0 }; }, Error };
  vm.createContext(box); vm.runInContext(compile(source + '\nthis.execute=executeGitOverwrite;'), box);
  await box.execute({ root: '/project', target: 'target', branch: 'branch', head: 'head', writes: ['out/file'], deletes: [] }, async () => {},
    undefined, undefined, undefined, async (_paths, work) => { events.push('acquire'); await work(async () => events.push('held')); events.push('release'); });
  assert.ok(events.indexOf('acquire') < events.indexOf('read-tree'));
  assert.ok(events.indexOf('cleanup-check') < events.indexOf('read-tree'));
  assert.ok(events.indexOf('read-tree') < events.indexOf('checkout-index'));
  assert.ok(events.indexOf('update-ref') < events.indexOf('release'));
});

test('preview checks workspace before fetch after repository discovery', async () => {
  const module = { exports: {} }, fakeFs = { realpath: async value => value };
  vm.runInNewContext(compile(read('project/GitOverwrite.ts')), { module, exports: module.exports, process, Buffer, require(name) {
    if (name === 'node:fs/promises') return fakeFs;
    if (name === './BranchHeadBinding') return { runGitBinary: async () => { throw Error('unexpected'); }, parseLsTreeZ: () => new Map() };
    return require(name);
  } });
  let current = true, switchOnDiscovery = true, cleanups = 0; const calls = [];
  const run = async args => { calls.push(args[0]); if (args[0] === 'rev-parse' && args[1] === '--show-toplevel') {
    if (switchOnDiscovery) current = false; return { code: 0, stdout: '/a', stderr: '' }; }
    return { code: 0, stdout: '', stderr: '' }; };
  const check = () => { if (!current) throw Error('WORKSPACE_CHANGED'); };
  await assert.rejects(module.exports.previewGitOverwrite('/a', async () => { cleanups++; }, run, check), /WORKSPACE_CHANGED/);
  assert.deepEqual(calls, ['rev-parse']); assert.equal(cleanups, 0);
  current = true; switchOnDiscovery = false; calls.length = 0;
  await module.exports.previewGitOverwrite('/a', async () => { cleanups++; }, run, check);
  assert.equal(calls.filter(command => command === 'fetch').length, 1); assert.equal(cleanups, 0);
});
