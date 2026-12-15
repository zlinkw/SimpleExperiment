const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require('../_helpers/registerTsRequire');
const { renderPanelHtml } = require('../../src/ui/PanelHtml.ts');
function extract(file, name, globals) {
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name);
  assert.ok(node);
  return vm.runInNewContext('(' + node.getText(tree) + ')', globals);
}
const fakeBrowser = extract('../features/panelRenderHealth.test.js', 'fakeBrowser', { assert });
const browser = extract('gpuMissingServerRows.test.js', 'browser', { fakeBrowser, vm, renderPanelHtml });

test('task refresh retains log reading state by identity after rows reorder', () => {
  const b = browser();
  b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] } });
  const refresh = [...b.element('taskInspectRefresh').listeners.get('click')][0];
  const row = id => ({ workflowId: 'wf', planFile: 'p.yaml', workerId: 'w', commandId: id, index: id === 'a' ? 0 : 1, status: 'running', queryState: 'observed' });
  refresh(); const first = b.sent.at(-1);
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: first.requestId, result: { queryComplete: true, jobLifecycle: [row('a'), row('b')] } });
  b.element('taskInspectRow0').open = true;
  b.element('taskLogPick0').checked = true;
  b.element('taskLogOutput0').innerHTML = 'a original hit';
  b.element('taskLogOutput0').scrollTop = 37;
  const oldPre = { scrollTop: 43 }, newPre = { scrollTop: 0 };
  b.element('taskLogOutput0').querySelectorAll = selector => selector === 'pre' ? [oldPre] : [];
  b.element('taskLogOutput1').querySelectorAll = selector => selector === 'pre' ? [newPre] : [];
  b.element('taskLogQuery0').value = 'hit';
  b.element('taskLogOutput1').innerHTML = 'b separate log';
  refresh(); const second = b.sent.at(-1);
  assert.notEqual(second.requestId, first.requestId);
  const lookup = b.context.document.getElementById;
  b.context.document.getElementById = id => /^(taskLog(Output|Pick|Query|Lines|Matches|Context)|taskInspectRow|taskFailurePick)\d+$/.test(id) ? null : lookup(id);
  refresh(); const third = b.sent.at(-1);
  assert.notEqual(third.requestId, second.requestId);
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: second.requestId, result: { queryComplete: true, jobLifecycle: [row('a')] } });
  b.context.document.getElementById = lookup;
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: third.requestId, result: { queryComplete: true, jobLifecycle: [row('b'), row('a')] } });
  assert.equal(b.element('taskLogOutput1').innerHTML, 'a original hit');
  assert.equal(b.element('taskLogOutput1').scrollTop, 37);
  assert.equal(newPre.scrollTop, 43);
  assert.equal(b.element('taskInspectRow1').open, true);
  assert.equal(b.element('taskLogPick1').checked, true);
  assert.equal(b.element('taskLogQuery1').value, 'hit');
  assert.equal(b.element('taskLogOutput0').innerHTML, 'b separate log');
});

test('panel displays the continuation boundary and sends selected exact tasks', () => {
  const b = browser();
  b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] } });
  [...b.element('taskInspectRefresh').listeners.get('click')][0](); const request = b.sent.at(-1);
  const row = { workflowId: 'wf', planFile: 'a.yaml', workerId: 'w', commandId: 'cmd', index: 0, status: 'running', queryState: 'observed' };
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: request.requestId, result: { queryComplete: true, jobLifecycle: [row] } });
  for (const [suffix, value] of [['Lines','50'], ['Query','hit'], ['Matches','1'], ['Context','2']]) b.element('taskLog' + suffix + '0').value = value;
  const click = [...b.element('taskInspectResult').listeners.get('click')][0];
  click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: 'continue' } } : null } });
  const requestLog = b.sent.at(-1);
  b.context.handleIncomingWebviewMessage({ type: 'taskLogInspectionResult', requestId: requestLog.requestId, result: { workerId: 'w', commandId: 'cmd', revision: 1, startByte: 0, offset: 8, fileSize: 8, canContinue: true,
    recent: { firstLine: 1, lastLine: 1, availableLines: 1, lines: ['hello'] }, continuation: { boundary: 2, hasNewBytes: true, newLines: 0, appendedToPreviousLine: true, startByte: 2, endByte: 5 } } });
  const html = b.element('taskLogOutput0').innerHTML;
  assert.match(html, /上次读到这里/); assert.match(html, /新增 0 行/); assert.match(html, /续接上一半行/);
  assert.match(html, /he<span class="taskLogBoundary">/); assert.match(html, /<\/span>llo/);
  b.element('taskLogPick0').checked = true; b.element('taskLogBatchQuery').value = 'hit';
  click({ target: { closest: selector => selector === '[data-task-log-search-many]' ? {} : null } });
  const search = b.sent.at(-1);
  assert.equal(search.command, 'inspectTaskLogSearch');
  assert.deepEqual(Array.from(search.targets, target => target.commandId), ['cmd']);
  b.context.handleIncomingWebviewMessage({ type: 'taskLogSearchResult', requestId: search.requestId, result: { query: 'hit', results: [
    { ...row, startByte: 0, offset: 5, searchedLines: 1, matchCount: 1, revision: 2, matches: [{ line: 1, column: 1, text: 'hit' }], ranges: [] }
  ] } });
  assert.match(b.element('taskLogBatchOutput').innerHTML, /命中 1 处/);
  click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: 'expand', line: '1', column: '1' } } : null } });
  assert.equal(b.sent.at(-1).revision, 2);
  assert.equal(b.sent.at(-1).commandId, 'cmd');
  b.context.handleIncomingWebviewMessage({ type: 'taskLogInspectionResult', requestId: b.sent.at(-1).requestId,
    result: { revision: 2, recent: { lines: ['hit'] }, expanded: { firstLine: 1, lastLine: 1, lines: [{ line: 1, text: 'hit' }] } } });
  click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: 'copyReference' } } : null } });
  assert.equal(b.sent.at(-1).command, 'copyTaskLogReference');
  assert.equal(b.sent.at(-1).revision, 2);
});

test('host history page and continuation render only the selected visible lines', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
  let method;
  (function visit(node) {
    if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'inspectTaskLogFromUi') method = node.getText(tree);
    ts.forEachChild(node, visit);
  })(tree);
  assert.ok(method);
  const code = ts.transpileModule('class Host {' + method + '}; Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const inspection = require('../../src/features/LogInspection.ts');
  const Host = vm.runInNewContext(code, { AbortSignal, stringField: (o, k) => typeof o[k] === 'string' ? o[k] : '',
    errorMessage: e => String(e.message || e), TunnelEndpointRegistry_1: { buildTunnelEndpointRegistry: () => ({ workers: [{ id: 'w' }] }) },
    require: name => { assert.equal(name, '../features/LogInspection'); return inspection; } });
  const b = browser(), host = new Host();
  b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] } });
  [...b.element('taskInspectRefresh').listeners.get('click')][0](); const refresh = b.sent.at(-1);
  const row = { workflowId: 'wf', planFile: 'a.yaml', workerId: 'w', commandId: 'cmd', index: 0, status: 'running', queryState: 'observed' };
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: refresh.requestId, result: { queryComplete: true, jobLifecycle: [row] } });
  const older = 'older-one\nolder-two\npre-', tail = 'tail-one\ntail-two\npart';
  const boundary = Buffer.byteLength(older), end = boundary + Buffer.byteLength(tail);
  const outputs = [
    { startByte: boundary, offset: end, fileSize: end, fileIdentity: 'id', logs: [{ text: tail }] },
    { startByte: 0, offset: boundary, fileSize: end, fileIdentity: 'id', logs: [{ text: older }] },
    { startByte: end, offset: end + 5, fileSize: end + 5, fileIdentity: 'id', logs: [{ text: 'more\n' }] },
    { startByte: end + 5, offset: end + 5, fileSize: end + 5, fileIdentity: 'id', logs: [] },
  ];
  const owner = { root: 'p', generation: 1, signal: new AbortController().signal };
  Object.assign(host, { view: { webview: { postMessage: message => b.context.handleIncomingWebviewMessage(message) } },
    setupConfig: {}, client: { liveOutputWorkerId: id => id, liveOutputEndpoint: () => ({ port: 7 }) },
    captureProjectContext: () => owner, projectContextIsCurrent: () => true, resolveWorkerEndpointId: id => id,
    createLocalApiMethods: () => ({ 'tasks.list': async () => ({ jobLifecycle: [row] }) }), apiLiveOutput: async () => outputs.shift() });
  const click = [...b.element('taskInspectResult').listeners.get('click')][0];
  const action = async (name, lines) => {
    b.element('taskLogLines0').value = String(lines); b.element('taskLogQuery0').value = '';
    b.element('taskLogMatches0').value = '1'; b.element('taskLogContext0').value = '0';
    click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: name } } : null } });
    await host.inspectTaskLogFromUi(b.sent.at(-1));
    return b.element('taskLogOutput0').innerHTML;
  };
  await action('open', 2);
  const local = await action('previous', 2);
  assert.match(local, /已读内容的相邻前一页/); assert.match(local, /tail-one/); assert.doesNotMatch(local, /tail-two/);
  const page = await action('previous', 2);
  assert.match(page, /前一块字节 0–/); assert.match(page, /older-two/); assert.match(page, /pre-tail-one/); assert.doesNotMatch(page, /tail-two/);
  const continued = await action('continue', 1);
  assert.match(continued, /part<span class="taskLogBoundary">/); assert.match(continued, /<\/span>more/);
  assert.doesNotMatch(continued, /older-two/); assert.doesNotMatch(continued, /tail-two/);
  const empty = await action('continue', 0);
  assert.match(empty, /没有新增输出/); assert.match(empty, /最近行 0–0/); assert.doesNotMatch(empty, /partmore/);
});

test('small file pages are adjacent with no extra reads and zero lines do not move', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === 'inspectTaskLogFromUi') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  assert.ok(method);
  const code = ts.transpileModule('class Host {' + method + '}; Host', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const inspection = require('../../src/features/LogInspection.ts');
  const Host = vm.runInNewContext(code, { AbortSignal, stringField: (o, k) => typeof o[k] === 'string' ? o[k] : '', errorMessage: e => String(e.message || e),
    TunnelEndpointRegistry_1: { buildTunnelEndpointRegistry: () => ({ workers: [{ id: 'w' }] }) }, require: () => inspection });
  const b = browser(), host = new Host(), reads = [];
  b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] } });
  [...b.element('taskInspectRefresh').listeners.get('click')][0](); const request = b.sent.at(-1);
  const row = { workflowId: 'wf', planFile: 'a.yaml', workerId: 'w', commandId: 'cmd', index: 0, status: 'running', queryState: 'observed' };
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: request.requestId, result: { queryComplete: true, jobLifecycle: [row] } });
  const expected = Array.from({ length: 120 }, (_, i) => 'L' + String(i + 1).padStart(3, '0'));
  const text = expected.join('\n') + '\n', owner = { root: 'p', generation: 1, signal: new AbortController().signal };
  Object.assign(host, { view: { webview: { postMessage: message => b.context.handleIncomingWebviewMessage(message) } }, setupConfig: {},
    client: { liveOutputWorkerId: id => id, liveOutputEndpoint: () => ({ port: 7 }) }, captureProjectContext: () => owner,
    projectContextIsCurrent: () => true, resolveWorkerEndpointId: id => id, createLocalApiMethods: () => ({ 'tasks.list': async () => ({ jobLifecycle: [row] }) }),
    apiLiveOutput: async args => { reads.push(args); return { startByte: 0, offset: Buffer.byteLength(text), fileIdentity: 'id', logs: [{ text }] }; } });
  const click = [...b.element('taskInspectResult').listeners.get('click')][0];
  const share = () => {
    click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: 'copyReference' } } : null } });
    assert.equal(b.sent.at(-1).command, 'copyTaskLogReference');
    return b.sent.at(-1).revision;
  };
  const action = async (name, lines) => {
    for (const [suffix, value] of [['Lines', String(lines)], ['Query', 'L101'], ['Matches', '1'], ['Context', '0']]) b.element('taskLog' + suffix + '0').value = value;
    click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: name, line: '101', column: '1' } } : null } });
    await host.inspectTaskLogFromUi(b.sent.at(-1));
    return b.element('taskLogOutput0').innerHTML;
  };
  const pageLines = html => [...html.matchAll(/L\d{3}/g)].map(match => match[0]);
  const first = await action('open', 50); assert.deepEqual(pageLines(first), expected.slice(70)); assert.match(first, /最近行 71–120/);
  const second = await action('previous', 50); assert.deepEqual(pageLines(second), expected.slice(20, 70)); assert.match(second, /最近行 21–70/);
  assert.equal(share(), 1);
  const zero = await action('previous', 0); assert.match(zero, /行数为 0/); assert.deepEqual(pageLines(zero), []);
  assert.equal(share(), undefined);
  [...b.element('taskInspectRefresh').listeners.get('click')][0]();
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: b.sent.at(-1).requestId, result: { jobLifecycle: [row] } });
  assert.equal(await action('search', 50), zero);
  assert.equal(await action('expand', 50), zero);
  assert.match(b.element('taskLogHits0').innerHTML, /原命中上下文 101/);
  assert.equal(share(), undefined);
  const third = await action('previous', 50); assert.deepEqual(pageLines(third), expected.slice(0, 20)); assert.match(third, /最近行 1–20/);
  assert.equal(share(), 1);
  assert.deepEqual([...pageLines(third), ...pageLines(second), ...pageLines(first)], expected);
  assert.equal(reads.length, 1);
  await action('previous', 50); assert.match(b.element('taskLogOutput0').textContent, /已到日志开头/);
  assert.equal(share(), undefined);
  await action('search', 50);
  await action('expand', 50);
  assert.match(b.element('taskLogHits0').innerHTML, /原命中上下文 101/);
  assert.equal(share(), undefined);
});

test('row edits discard stale search and expansion replies while other tasks retain their own hits', () => {
  const b = browser();
  b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w' }] } });
  const refresh = [...b.element('taskInspectRefresh').listeners.get('click')][0];
  const handlers = b.element('taskInspectResult').listeners;
  const click = [...handlers.get('click')][0], input = [...handlers.get('input')][0];
  const show = ids => {
    refresh();
    const jobLifecycle = ids.map(commandId => ({ commandId, workflowId: 'wf', workerId: 'w', index: 0, status: 'running' }));
    b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: b.sent.at(-1).requestId, result: { jobLifecycle } });
  };
  const request = (pos, action) => {
    click({ target: { closest: selector => selector === '[data-task-log-action]'
      ? { dataset: { taskLogIndex: String(pos), taskLogAction: action, line: '1', column: '1' } } : null } });
    return b.sent.at(-1);
  };
  const complete = req => b.context.handleIncomingWebviewMessage({ type: 'taskLogInspectionResult', requestId: req.requestId,
    result: { revision: 3, recent: { lines: ['log-' + req.commandId] },
      search: { matchCount: 1, matches: [{ line: 1, column: 1 }], ranges: [{ lines: [{ line: 1, text: 'hit-' + req.commandId }] }] },
      expanded: req.action === 'expand' ? { lines: [{ line: 1, text: 'expanded' }] } : undefined } });
  show(['a', 'b']);
  complete(request(1, 'search'));
  for (const [suffix, value] of [['Query', 'next'], ['Matches', '3'], ['Lines', '11'], ['Context', '0']]) {
    complete(request(0, 'search'));
    assert.match(b.element('taskLogHits0').innerHTML, /hit-a/);
    const late = request(0, suffix === 'Query' ? 'search' : 'expand');
    const field = b.element('taskLog' + suffix + '0');
    field.value = value;
    input({ target: field });
    complete(late);
    assert.equal(b.element('taskLogHits0').innerHTML, '');
    assert.match(b.element('taskLogOutput0').innerHTML, /log-a/);
    assert.match(b.element('taskLogHits1').innerHTML, /hit-b/);
  }
  const restored = { dataset: { taskLogIndex: '1' } };
  b.element('taskLogHits0').querySelectorAll = selector => selector === '[data-task-log-index]' ? [restored] : [];
  show(['b', 'a']);
  assert.equal(b.element('taskLogQuery1').value, 'next');
  assert.equal(b.element('taskLogContext1').value, '0');
  assert.equal(b.element('taskLogHits1').innerHTML, '');
  assert.match(b.element('taskLogHits0').innerHTML, /hit-b/);
  assert.equal(restored.dataset.taskLogIndex, '0');
  assert.equal(request(restored.dataset.taskLogIndex, 'expand').commandId, 'b');
});

test('single search retires only its batch hits and refresh drops the other batch placeholder', () => {
  const b = browser();
  b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w' }] } });
  const refresh = [...b.element('taskInspectRefresh').listeners.get('click')][0];
  const click = [...b.element('taskInspectResult').listeners.get('click')][0];
  const jobLifecycle = ['a', 'b'].map((commandId, index) => ({ workerId: 'w', workflowId: 'wf', commandId, index, status: 'running' }));
  const reply = (type, result) => b.context.handleIncomingWebviewMessage({ type, requestId: b.sent.at(-1).requestId, result });
  const show = () => { refresh(); reply('taskInspectionResult', { jobLifecycle }); };
  show();
  for (const pos of [0, 1]) {
    b.element('taskLogPick' + pos).checked = true;
    for (const prefix of ['taskLogOutput', 'taskLogHits']) {
      const node = b.element(prefix + pos);
      Object.defineProperty(node, 'textContent', { get() { return this.innerHTML; }, set(value) { this.innerHTML = value; } });
    }
  }
  b.element('taskLogBatchQuery').value = 'old';
  click({ target: { closest: selector => selector === '[data-task-log-search-many]' ? {} : null } });
  const hit = (line, text) => ({ matchCount: 1, matches: [{ line, column: 1 }], ranges: [{ lines: [{ line, text }] }] });
  reply('taskLogSearchResult', { query: 'old', results: jobLifecycle.map(row => ({ ...row, revision: 2, ...hit(1, 'old-' + row.commandId) })) });
  const batch = b.element('taskLogBatchOutput');
  assert.match(batch.innerHTML, /old-a/);
  b.element('taskLogQuery0').value = 'new';
  click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: 'search' } } : null } });
  assert.doesNotMatch(batch.innerHTML, /old-a/);
  assert.match(batch.innerHTML, /old-b/);
  reply('taskLogInspectionResult', { revision: 2, recent: { lines: ['old-a', 'new-a'] }, search: hit(2, 'new-a') });
  assert.match(b.element('taskLogHits0').innerHTML, /new-a/);
  assert.doesNotMatch(batch.innerHTML, /old-a/);
  show();
  assert.equal(b.element('taskLogQuery0').value, 'new');
  assert.match(b.element('taskLogHits0').innerHTML, /new-a/);
  assert.equal(b.element('taskLogOutput1').innerHTML, '');
  assert.equal(b.element('taskLogHits1').innerHTML, '');
  click({ target: { closest: selector => selector === '[data-task-log-search-many]' ? {} : null } });
  const lateBatch = b.sent.at(-1);
  assert.equal(lateBatch.command, 'inspectTaskLogSearch');
  click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: 'search' } } : null } });
  reply('taskLogInspectionResult', { revision: 2, recent: { lines: ['new-a'] }, search: hit(1, 'new-a') });
  b.context.handleIncomingWebviewMessage({ type: 'taskLogSearchResult', requestId: lateBatch.requestId,
    result: { query: 'old', results: [{ ...jobLifecycle[0], revision: 3, ...hit(1, 'old-a') }] } });
  assert.equal(batch.innerHTML, '');
  assert.match(b.element('taskLogHits0').innerHTML, /new-a/);
});

test('refresh preserves the unsubmitted batch input and does not replay old results', () => {
  const b = browser();
  b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w' }] } });
  const refresh = [...b.element('taskInspectRefresh').listeners.get('click')][0];
  const handlers = b.element('taskInspectResult').listeners;
  const click = [...handlers.get('click')][0];
  const input = [...handlers.get('input')][0];
  const change = [...handlers.get('change')][0];
  const row = { workflowId: 'wf', planFile: 'a.yaml', workerId: 'w', commandId: 'cmd', index: 0, status: 'running', queryState: 'observed' };
  const showRows = () => b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: b.sent.at(-1).requestId, result: { queryComplete: true, jobLifecycle: [row] } });
  const search = () => {
    click({ target: { closest: selector => selector === '[data-task-log-search-many]' ? {} : null } });
    assert.equal(b.sent.at(-1).command, 'inspectTaskLogSearch');
    return b.sent.at(-1).requestId;
  };
  const completion = id => b.context.handleIncomingWebviewMessage({ type: 'taskLogSearchResult', requestId: id, result: {
    query: 'old needle', results: [{ ...row, searchedLines: 3, matchCount: 1, revision: 2, matches: [{ line: 1, column: 1 }], ranges: [] }]
  } });
  refresh(); showRows();
  const field = b.element('taskLogBatchQuery');
  const output = b.element('taskLogBatchOutput');
  const edit = value => { field.value = value; input({ target: { id: 'taskLogBatchQuery', value } }); };
  const pick = value => { b.element('taskLogPick0').checked = value; change({ target: { dataset: { taskLogPick: '1' } } }); };
  pick(true); edit('old needle');
  completion(search());
  assert.match(output.innerHTML, /cmd/);
  const inFlight = search();
  edit('new needle');
  completion(inFlight);
  assert.equal(output.innerHTML, '');
  const next = search();
  pick(false);
  completion(next);
  assert.equal(output.innerHTML, '');
  pick(true);
  const failed = search();
  b.context.handleIncomingWebviewMessage({ type: 'taskLogSearchResult', requestId: failed, error: 'failure marker' });
  assert.match(output.textContent, /failure marker/);
  refresh(); showRows();
  assert.equal(field.value, 'new needle');
  assert.doesNotMatch(output.innerHTML, /cmd/);
  b.context.renderTaskInspectionControls({ workspace: { root: 'other' }, setup: { workerTunnels: [{ id: 'w' }] } });
  refresh(); showRows();
  assert.equal(field.value, '');
});
