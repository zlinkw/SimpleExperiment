const test = require('node:test');
const assert = require('node:assert/strict');
const { registerUpdater, activateWithBusiness, deactivate, getUpdater, getUpdateStatus, CHECK_COMMAND, INSTALL_COMMAND, assertBusinessAllowed } = require('../../dist/updates/Bootstrap');
const { TRANSACTION_KEY } = require('../../dist/updates/UpdateTransaction');
const { SFTP_EXTENSION_ID, EXPERIMENT_EXTENSION_ID } = require('../../dist/features/ExtensionUpdates');
function fixture(client, options = {}) {
  const state = new Map(), calls = [], commands = new Map(), subscriptions = [], bars = [], versions = { [SFTP_EXTENSION_ID]: '1.0.0', [EXPERIMENT_EXTENSION_ID]: '1.0.0' };
  const context = { subscriptions, globalStorageUri: { fsPath: 'unused' }, globalState: { get: (k, fallback) => state.has(k) ? state.get(k) : fallback, update: async (k, v) => { state.set(k, structuredClone(v)); } } };
  const vscode = { version: '1.100.0', StatusBarAlignment: { Right: 1 }, Uri: { file: fsPath => ({ fsPath }) }, extensions: { getExtension: id => ({ packageJSON: { version: versions[id] } }) },
    commands: { registerCommand: (id, fn) => { commands.set(id, fn); return { dispose() {} }; }, executeCommand: async (id, uri) => { calls.push(id); if (id.endsWith('installExtension')) { if (options.fail === uri.fsPath) throw Error('install failed'); versions[uri.fsPath] = '1.1.0'; } } },
    window: { createStatusBarItem: () => { const bar = { show() {}, dispose() {} }; bars.push(bar); return bar; }, showInformationMessage: async message => { calls.push('notice:' + message); },
      showWarningMessage: async () => { calls.push('confirm'); return options.deny ? '取消' : '安装并重载'; }, showErrorMessage: async message => { calls.push('error:' + message); } } };
  const components = [SFTP_EXTENSION_ID, EXPERIMENT_EXTENSION_ID].map((id, i) => ({ id, repo: i ? 'zlinkw/SimpleExperiment' : 'zlinkw/SimpleSFTP', label: id, currentVersion: '1.0.0', latestVersion: '1.1.0', updateAvailable: true,
    vsix: { size: 100, url: `https://github.com/zlinkw/${i ? 'SimpleExperiment' : 'SimpleSFTP'}/releases/download/v1.1.0/update.vsix`, digest: 'sha256:' + 'a'.repeat(64) } }));
  const plan = { status: 'update_available', checkedAt: '', message: 'update', sftp: components[0], experiment: components[1] };
  const local = { gate: { begin: async () => calls.push('gate'), end: async () => calls.push('ungate'), wait: async () => calls.push('wait') },
    store: { prepare: async c => { calls.push('prepare:' + c.id); return c.id; }, verify: async file => calls.push('verify:' + file) } };
  const updater = options.noRegister ? undefined : registerUpdater(context, vscode, client || { check: async () => plan }, local);
  return { updater, context, vscode, state, calls, commands, bars, local, plan, versions, dispose: () => subscriptions.forEach(s => s.dispose()) };
}
test('independent commands work without project/panel and one version prompts only once', async () => {
  const f = fixture();
  try { assert.ok(f.commands.has(CHECK_COMMAND)); assert.ok(f.commands.has(INSTALL_COMMAND)); const a = f.updater.check(), b = f.updater.check(); assert.equal(a, b); await a; await f.updater.check(); assert.equal(f.calls.filter(s => s.startsWith('notice:')).length, 1); }
  finally { f.dispose(); }
});
test('bootstrap forwards business exports for the same-window companion confirmation channel', async () => {
  const f = fixture(undefined, { noRegister: true }), exports = { takeChatConfirmation() {}, branchCleanupConnectionProjection() {} };
  try {
    assert.equal(await activateWithBusiness(f.context, f.vscode, () => ({ activate: async () => exports }), { check: async () => f.plan }, f.local), exports);
  } finally { await deactivate(); f.dispose(); }
});
test('viewing the checked paired update shows both sources and digests without installing', async () => {
  const f = fixture();
  f.plan.sftp.releaseUrl = 'https://example.test/sftp';
  f.plan.experiment.releaseUrl = 'https://example.test/experiment';
  f.plan.experiment.vsix.digest = 'sha256:' + 'b'.repeat(64);
  const details = [];
  f.vscode.window.showInformationMessage = async (message, options) => {
    if (options === '查看更新') return '查看更新';
    if (message === '配套更新详情') details.push(options.detail);
  };
  try {
    await f.updater.check(true);
    assert.equal(details.length, 1);
    for (const text of [f.plan.sftp.label, f.plan.experiment.label, '1.0.0', '1.1.0',
      f.plan.sftp.releaseUrl, f.plan.experiment.releaseUrl, 'a'.repeat(64), 'b'.repeat(64)]) assert.ok(details[0].includes(text));
    assert.ok(!f.calls.some(c => c === 'confirm' || c === 'gate' || c.startsWith('prepare:') || c.startsWith('workbench.')));
    await f.updater.check(true); assert.equal(details.length, 2);
  } finally { f.dispose(); }
});
test('explicit continue reaches the existing confirmation, while cancellation and an initial install do not recurse', async () => {
  const f = fixture(undefined, { deny: true });
  let notices = 0, details = 0;
  f.vscode.window.showInformationMessage = async (message, options) => {
    if (options === '查看更新') { notices++; return '查看更新'; }
    if (message === '配套更新详情') { details++; return '继续到安装确认'; }
  };
  try {
    await f.updater.check(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notices, 1); assert.equal(details, 1);
    assert.equal(f.calls.filter(c => c === 'confirm').length, 1);
    assert.ok(!f.calls.some(c => c === 'gate' || c.startsWith('prepare:') || c.startsWith('workbench.')));
  } finally { f.dispose(); }
  const initial = fixture(undefined, { deny: true });
  try {
    await initial.updater.install();
    assert.equal(initial.calls.filter(c => c === 'confirm').length, 1);
    assert.ok(!initial.calls.some(c => c.startsWith('notice:') || c === 'gate' || c.startsWith('prepare:') || c.startsWith('workbench.')));
  } finally { initial.dispose(); }
});
test('concurrent menu installation and detail continuation share one confirmation', async () => {
  const f = fixture(undefined, { deny: true });
  let release, started;
  const confirmation = new Promise(resolve => { started = resolve; });
  f.vscode.window.showWarningMessage = async () => { f.calls.push('confirm'); started(); return new Promise(resolve => { release = resolve; }); };
  f.vscode.window.showInformationMessage = async (message, options) => {
    if (options === '查看更新') return '查看更新';
    if (message === '配套更新详情') {
      void f.updater.install(); await confirmation; return '继续到安装确认';
    }
  };
  try {
    await f.updater.check(true); await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.calls.filter(c => c === 'confirm').length, 1);
    release('取消'); await new Promise(resolve => setImmediate(resolve));
    assert.ok(!f.calls.some(c => c === 'gate' || c.startsWith('prepare:') || c.startsWith('workbench.')));
  } finally { f.dispose(); }
});
test('activation schedules noon without requesting updates and the manual command checks', async () => {
  let checks = 0, intervals = 0;
  const originalSetInterval = globalThis.setInterval;
  const f = fixture(undefined, { noRegister: true });
  const client = { check: async (_current, manual) => { checks++; assert.equal(manual, true); return f.plan; } };
  globalThis.setInterval = () => { intervals++; throw Error('unexpected update interval'); };
  try {
    await activateWithBusiness(f.context, f.vscode, () => ({ activate: async () => {} }), client, f.local);
    assert.equal(checks, 0);
    assert.equal(intervals, 0);
    assert.match(f.bars[0].text, /未检查/);
    assert.match(f.bars[0].tooltip, /尚未检查/);
    await f.commands.get(CHECK_COMMAND)();
    assert.equal(checks, 1);
    assert.equal(getUpdateStatus().status, 'update_available');
  } finally { globalThis.setInterval = originalSetInterval; f.dispose(); await deactivate(); }
});
test('noon checks follow the local calendar without installing or replaying missed checks', async () => {
  const f = fixture(undefined, { noRegister: true });
  let now = new Date(2026, 11, 2, 11, 0).getTime(), timer, checks = 0, signalStarted;
  const started = new Promise(resolve => { signalStarted = resolve; });
  const clock = { now: () => now, setTimeout(fn, delay) { timer = { fn, delay, cleared: false }; return timer; }, clearTimeout(t) { t.cleared = true; } };
  const client = { check: async (_current, manual) => { assert.equal(manual, false); checks++; signalStarted(); return f.plan; } };
  try {
    registerUpdater(f.context, f.vscode, client, { ...f.local, clock });
    assert.equal(checks, 0); assert.equal(timer.delay, 60 * 60 * 1000);
    now = new Date(2026, 11, 2, 12, 0).getTime(); timer.fn();
    await started; assert.equal(checks, 1); assert.equal(timer.delay, 24 * 60 * 60 * 1000);
    assert.ok(!f.calls.some(c => c === 'confirm' || c === 'gate' || c.startsWith('workbench.')));
    now = new Date(2026, 11, 3, 12, 1).getTime(); timer.fn();
    assert.equal(checks, 1); assert.equal(new Date(now + timer.delay).getDate(), 4);
    const pending = timer; f.dispose(); assert.equal(pending.cleared, true); pending.fn(); assert.equal(checks, 1);
    now = new Date(2026, 11, 3, 12, 1).getTime();
    const later = fixture(undefined, { noRegister: true });
    try {
      registerUpdater(later.context, later.vscode, client, { ...later.local, clock });
      assert.equal(checks, 1); assert.equal(new Date(now + timer.delay).getDate(), 4);
      assert.equal(new Date(now + timer.delay).getHours(), 12);
    } finally { later.dispose(); }
  } finally { f.dispose(); }
});
test('manual and scheduled checks share an in-flight update request', async () => {
  const f = fixture(undefined, { noRegister: true });
  let now = new Date(2026, 11, 2, 11, 59).getTime(), timer, calls = 0, release, notifyStarted;
  const started = new Promise(resolve => { notifyStarted = resolve; });
  const clock = { now: () => now, setTimeout(fn) { timer = fn; return 1; }, clearTimeout() {} };
  const client = { check: () => { calls++; return new Promise(resolve => { release = resolve; notifyStarted(); }); } };
  try {
    const updater = registerUpdater(f.context, f.vscode, client, { ...f.local, clock });
    now = new Date(2026, 11, 2, 12, 0).getTime(); timer();
    const pending = updater.check(true);
    await started;
    assert.equal(calls, 1); release(f.plan); await pending;
    assert.ok(!f.calls.some(c => c === 'confirm' || c === 'gate' || c.startsWith('workbench.')));
  } finally { f.dispose(); }
});
test('activation reconciles an existing update journal locally without checking releases', async () => {
  for (const scenario of ['complete', 'incomplete', 'failed-partial']) {
    let checks = 0;
    const f = fixture(undefined, { noRegister: true });
    const components = [f.plan.sftp, f.plan.experiment];
    f.state.set(TRANSACTION_KEY, { schemaVersion: 1, fingerprint: 'original', components,
      completed: scenario === 'complete' ? components.map(c => c.id) : [SFTP_EXTENSION_ID],
      installationRequested: true, status: scenario === 'failed-partial' ? 'failed' : 'reload_required' });
    f.versions[SFTP_EXTENSION_ID] = '1.1.0';
    if (scenario === 'complete') f.versions[EXPERIMENT_EXTENSION_ID] = '1.1.0';
    try {
      await activateWithBusiness(f.context, f.vscode, () => ({ activate: async () => {} }),
        { check: async () => { checks++; return f.plan; } }, f.local);
      assert.equal(checks, 0);
      assert.ok(!f.calls.some(row => row === 'gate' || row.startsWith('prepare:') || row.startsWith('workbench.')));
      if (scenario === 'complete') {
        assert.equal(f.state.get(TRANSACTION_KEY), undefined);
        assert.equal(getUpdater().blocked, false);
        assert.match(getUpdateStatus().message, /已完成.*尚未检查/);
      } else {
        assert.ok(f.state.get(TRANSACTION_KEY));
        assert.equal(getUpdater().blocked, true);
        assert.match(getUpdateStatus().message, /未完成/);
      }
    } finally { f.dispose(); await deactivate(); }
  }
});
test('business loading failure retains working update commands and clear failure status', async () => {
  const client = { check: async () => { throw Error('offline'); } }, f = fixture(client, { noRegister: true });
  try {
    await activateWithBusiness(f.context, f.vscode, () => { assert.ok(f.commands.has(CHECK_COMMAND)); throw Error('broken panel'); }, client, f.local);
    await assert.rejects(f.commands.get(CHECK_COMMAND)(), /offline/); assert.equal(getUpdateStatus().status, 'error');
    assert.ok(f.calls.some(s => s.includes('独立更新命令仍可用')));
  } finally { f.dispose(); await deactivate(); }
});
test('confirmation precedes side effects; packages prepare together and partial success remains reviewable', async () => {
  const denied = fixture(undefined, { deny: true });
  try { await denied.updater.check(); await denied.updater.install(); assert.ok(!denied.calls.includes('gate')); assert.ok(!denied.state.get(TRANSACTION_KEY)); } finally { denied.dispose(); }
  const f = fixture(undefined, { fail: EXPERIMENT_EXTENSION_ID });
  try {
    await f.updater.check(); await assert.rejects(f.updater.install(), /install failed/);
    assert.ok(f.calls.indexOf('confirm') < f.calls.indexOf('gate'));
    assert.ok(f.calls.indexOf('prepare:' + EXPERIMENT_EXTENSION_ID) < f.calls.indexOf('workbench.extensions.installExtension'));
    assert.equal(f.updater.blocked, true); assert.deepEqual(f.state.get(TRANSACTION_KEY).completed, [SFTP_EXTENSION_ID]);
    await f.updater.check(); assert.equal(getUpdateStatus().status, 'update_available'); assert.match(getUpdateStatus().message, /上次/);
  } finally { f.dispose(); await f.updater.dispose(); }
});
test('main entry and panel/API share the independent updater without changing Worker runtimes', () => {
  const fs = require('node:fs'), p = require('node:path'), root = p.join(__dirname, '../..');
  assert.equal(require('../../package.json').main, './dist/updates/Bootstrap.js');
  const source = fs.readFileSync(p.join(root, 'src/updates/Bootstrap.ts'), 'utf8');
  assert.doesNotMatch(source, /setInterval\s*\(/); assert.ok(source.indexOf('service = registerUpdater') < source.indexOf('business = loadBusiness'));
  const provider = fs.readFileSync(p.join(root, 'src/extension/legacy.ts'), 'utf8');
  assert.match(provider, /if \(updater\) return updater\.check\(manual\)/); assert.match(provider, /if \(updater\) return updater\.install\(\)/);
  assert.match(provider, /getUpdater\(\)\?\.blocked\) return/);
});
test('reload settles an installed batch; incomplete original batch is never automatically installed', async () => {
  const f = fixture();
  try {
    await f.updater.check(); await f.updater.install(); const journal = f.state.get(TRANSACTION_KEY);
    const restart = fixture(); restart.state.set(TRANSACTION_KEY, journal); Object.assign(restart.versions, f.versions);
    try { await restart.updater.check(); assert.equal(restart.updater.blocked, false); assert.equal(restart.state.get(TRANSACTION_KEY), undefined); assert.ok(!restart.calls.includes('workbench.extensions.installExtension')); }
    finally { restart.dispose(); }
    const incomplete = fixture(); incomplete.state.set(TRANSACTION_KEY, { ...journal, status: 'failed', completed: [SFTP_EXTENSION_ID] }); incomplete.versions[SFTP_EXTENSION_ID] = '1.1.0';
    try { await incomplete.updater.check(); assert.equal(incomplete.updater.blocked, true); assert.ok(!incomplete.calls.includes('workbench.extensions.installExtension')); }
    finally { incomplete.dispose(); await incomplete.updater.dispose(); }
  } finally { f.dispose(); await f.updater.dispose(); }
});
test('old SFTP cannot enter an update gate that would abort its existing transfers', async () => {
  const f = fixture(); f.versions[SFTP_EXTENSION_ID] = '0.2.68';
  try { await f.updater.check(); await assert.rejects(f.updater.install(), /0.2.69/); assert.ok(!f.calls.includes('gate')); assert.ok(!f.calls.includes('workbench.extensions.installExtension')); }
  finally { f.dispose(); }
});
