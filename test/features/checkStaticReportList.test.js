const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
function fixture() {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const cls = ast.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === 'RealtimeTunnelPanelProvider');
  const methods = cls.members.filter(n => ['listCheckStaticReportsSync', 'refreshCheckStaticReports'].includes(n.name?.getText(ast)));
  assert.equal(methods.length, 2);
  let root = '/project/A', generation = 1, read = async () => [];
  const sandbox = { Error, workspaceRoot: () => root, CHECK_STATIC_REPORT_DIR_REL: 'simple_cluster/check_reports',
    safeWorkspaceChildPath: (base, rel) => path.join(base, rel), fs: { readdir: (...args) => read(...args) } };
  const host = vm.runInNewContext(ts.transpileModule('class Subject {' + methods.map(n => n.getText(ast)).join('\n') + '}; new Subject()', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, sandbox);
  Object.assign(host, { checkStaticReportsRoot: '', checkStaticReportsCache: [], checkStaticReportsError: '', view: {}, posts: 0,
    captureProjectContext: () => ({ root, generation }), projectContextIsCurrent: c => c.root === root && c.generation === generation,
    postState() { this.posts++; } });
  return { host, read: fn => { read = fn; }, switchProject: next => { root = next; generation++; host.checkStaticReportsRoot = ''; host.checkStaticReportsCache = []; host.checkStaticReportsError = ''; } };
}
function render(state) {
  const source = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const start = source.indexOf('    function renderCheckStaticReports(state) {');
  const end = source.indexOf('    function renderSyncSection(state) {', start);
  assert.ok(start >= 0 && end > start);
  const escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  return vm.runInNewContext(source.slice(start, end) + '\nrenderCheckStaticReports(state)', { state, esc: escape, escAttr: escape });
}

test('report list keeps cached entries and exposes current read errors until recovery', async () => {
  const f = fixture(); f.read(async () => ['check-static-old.md', 'check-static-latest.md']);
  await f.host.refreshCheckStaticReports();
  assert.deepEqual(Array.from(f.host.listCheckStaticReportsSync()), ['check-static-latest.md', 'check-static-old.md']);
  const original = Object.assign(new Error('permission <denied>'), { code: 'EACCES' });
  f.read(async () => { throw original; });
  await assert.rejects(f.host.refreshCheckStaticReports(), error => error === original);
  assert.equal(f.host.checkStaticReportsError, 'permission <denied>');
  const html = render({ checkStaticReports: f.host.listCheckStaticReportsSync(), checkStaticReportsError: f.host.checkStaticReportsError });
  assert.match(html, /已有列表可能不是最新/); assert.match(html, /permission &lt;denied&gt;/); assert.match(html, /check-static-old\.md/);
  f.read(async () => ['check-static-latest.md']); await f.host.refreshCheckStaticReports();
  assert.equal(f.host.checkStaticReportsError, ''); assert.equal(f.host.posts, 3);
});

test('missing report directory is empty while a failed first read is explicit', async () => {
  const f = fixture(); f.read(async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); });
  await f.host.refreshCheckStaticReports();
  assert.match(render({ checkStaticReports: f.host.listCheckStaticReportsSync() }), /暂无报告/);
  f.read(async () => { throw Object.assign(new Error('disk failed'), { code: 'EIO' }); });
  await assert.rejects(f.host.refreshCheckStaticReports(), /disk failed/);
  const html = render({ checkStaticReports: [], checkStaticReportsError: f.host.checkStaticReportsError });
  assert.match(html, /读取失败/); assert.doesNotMatch(html, /暂无报告/); assert.match(html, /disk failed/);
  const retained = render({ checkStaticReports: ['old.md'], checkStaticReportsError: 'disk failed' });
  assert.match(retained, /保留其他报告/);
  assert.match(retained, /读取失败/);
  assert.match(retained, /data-report="old.md"/);
});

test('late success and failure from an earlier generation leave the current project untouched', async () => {
  for (const fail of [false, true]) {
    const f = fixture(), entered = deferred(), release = deferred();
    f.read(async () => { entered.resolve(); await release.promise; if (fail) throw new Error('late'); return ['check-static-old.md']; });
    const pending = f.host.refreshCheckStaticReports(); await entered.promise;
    f.switchProject('/project/B'); f.switchProject('/project/A');
    f.host.checkStaticReportsRoot = '/project/A'; f.host.checkStaticReportsCache = ['check-static-current.md']; f.host.checkStaticReportsError = 'current';
    release.resolve(); await pending;
    assert.deepEqual(Array.from(f.host.listCheckStaticReportsSync()), ['check-static-current.md']);
    assert.equal(f.host.checkStaticReportsError, 'current'); assert.equal(f.host.posts, 0);
  }
});

test('sync section dependencies and render model follow report list and error changes', () => {
  const panel = fs.readFileSync(path.join(__dirname, '../../src/ui/PanelHtml.legacy.ts'), 'utf8');
  const slice = (start, end) => { const a = panel.indexOf('function ' + start + '('), b = panel.indexOf('function ' + end + '(', a); assert.ok(a >= 0 && b > a); return panel.slice(a, b); };
  const sandbox = { refListKey: (...args) => JSON.stringify(args), SECTION_SIGNATURE_ROW_LIMIT: 80 };
  for (const name of ['compactRecordForSignature', 'compactSetupForSignature', 'compactAgentDestinationsForSignature', 'compactXshellSessionsForSignature',
    'compactEndpointRegistryForSignature', 'compactRowsForSignature', 'compactHealthForSignature', 'compactObjectMapForSignature',
    'compactWorkerTelemetryForSignature', 'compactCapabilitiesForSignature', 'compactRealtimeDiagnosticsForSignature']) sandbox[name] = value => value;
  vm.runInNewContext(slice('sectionDependencyKey', 'sectionLocalPreKey') + slice('sectionRenderModel', 'settingsRenderModel'), sandbox);
  const state = { checkStaticReports: [], checkStaticReportsError: '' };
  const keys = () => [sandbox.sectionDependencyKey(state, 'sync'), JSON.stringify(sandbox.sectionRenderModel(state, 'sync'))];
  const before = keys(); state.checkStaticReportsError = 'read failed'; const failed = keys();
  assert.notEqual(failed[0], before[0]); assert.notEqual(failed[1], before[1]);
  state.checkStaticReports = ['check-static-latest.md']; const updated = keys();
  assert.notEqual(updated[0], failed[0]); assert.notEqual(updated[1], failed[1]);
  const host = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const revision = host.slice(host.indexOf('const sectionRevisions = this.panelSectionRevisionTracker.update('), host.indexOf('            plans: [', host.indexOf('const sectionRevisions = this.panelSectionRevisionTracker.update(')));
  assert.match(revision, /sync: \[[\s\S]*this\.checkStaticReportsCache, this\.checkStaticReportsError/);
});
