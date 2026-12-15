const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const { createExperimentResources, handleExperimentResourceMessage, resourceTransferRows } = require('../dist/ui/ExperimentResources');
const root = path.resolve('fixture');
const state = { workspace: { root }, projectGeneration: 3, setup: { workerTunnels: [{ id: 'w1', displayName: '<worker>' }] } };
function browser() {
    const handlers = {}, messages = [], writes = [], jumps = [];
    const document = { addEventListener(name, listener) { handlers[name] = listener; } };
    const window = { ...document, localStorage: { getItem: () => null, setItem: (...args) => writes.push(args) } };
    const factory = vm.runInNewContext('(' + createExperimentResources.toString() + ')', { document, window });
    const api = factory();
    api.bind({ post: m => messages.push(m), refresh() {}, openTask: task => jumps.push(task) });
    const click = (er, data = {}) => handlers.click({ target: { closest: () => ({ dataset: { er, ...data } }) } });
    return { api, click, handlers, messages, writes, jumps, document, window };
}
const frame = (sec, busy, message) => ({ ...state, gpu: { w1: {
    updatedAt: '2026-12-15T11:00:0' + sec + 'Z', message, gpus: [{ index: 0, memoryUsedMb: 2048, memoryTotalMb: 8192,
        utilizationPercent: 60, temperature: 69, powerWatts: 190, processes: busy ? [
            { submittedByThisClient: true, submittedJobCommandId: 'job' }, { submittedByThisClient: false }] : [] }]
} } });

test('worker scoped job, unmatched processes, fresh idle transitions and escaped labels', () => {
    const { api, click, messages, jumps } = browser();
    const jobs = [{ workerId: 'w2', commandId: 'job', case: 'other' }, { workerId: 'w1', commandId: 'job', case: '<run>' }];
    api.update(frame(1, true), jobs);
    const html = api.gpu();
    assert.match(html, /6\.0 GiB/);
    assert.match(html, /归属未确认/);
    assert.match(html, /190 W/);
    assert.match(html, /&lt;run&gt;/);
    assert.doesNotMatch(html, /<worker>|other/);
    click('job', { erJob: '1' });
    assert.equal(jumps[0], jobs[1]);
    click('watch', { erWorker: 'w1', erCard: '0' });
    api.update(frame(2, false, '<timeout>'), jobs);
    assert.match(api.gpu(), /&lt;timeout&gt;/);
    assert.equal(messages.length, 0);
    api.update(frame(3, true), jobs);
    api.update(frame(4, false), jobs);
    api.update(frame(5, true), jobs);
    api.update(frame(6, false), jobs);
    assert.deepEqual(messages.map(x => x.action), ['idle']);
    assert.match(api.gpu(), /<path d="M/);
});

test('temporary widths survive snapshots, commit once and do not leak into the next project', () => {
    const { api, handlers, writes } = browser();
    const drag = () => handlers.pointerdown({ button: 0, clientX: 30, preventDefault() {},
        target: { closest: () => ({ dataset: { erWorker: 'w1', erCol: 'util' } }) } });
    api.update(frame(1, false), []);
    api.gpu();
    drag();
    handlers.pointermove({ clientX: 80 });
    api.update(frame(2, false), []);
    assert.match(api.gpu(), /width:116px/);
    assert.equal(writes.length, 0);
    handlers.blur(); handlers.pointerup();
    assert.equal(writes.length, 1);
    drag();
    handlers.pointermove({ clientX: 150 });
    api.update({ ...frame(2, false), workspace: { root: 'other' } }, []);
    handlers.pointerup();
    assert.equal(writes.length, 1);
    assert.match(api.gpu(), /width:66px/);
});

test('GPU meters use live samples only and the header escapes grouped model names', () => {
    const { api } = browser();
    const next = frame(1, false);
    const card = next.gpu.w1.gpus[0];
    card.name = '<model>';
    next.gpu.w1.gpus.push({ ...card, index: 1 });
    api.update(next, []);
    const html = api.gpu();
    assert.match(html, /&lt;model&gt; × 2/);
    assert.doesNotMatch(html, /<model>/);
    assert.match(html, /er-track er-load"><i style="width:60%"/);
    assert.match(html, /er-track"><i style="width:25%"/);
    assert.match(html, /列设置/);
    next.gpu.w1.status = 'stale';
    api.update(next, []);
    assert.doesNotMatch(api.gpu(), /er-track|data-codex-gpu/);
    assert.match(api.gpu(), /当前占用未知/);
});

const identity = { operationId: 'op', operationInstanceId: 'instance' };
const operation = { ...identity, status: 'running', origin: { method: 'sync.downloadMappedPaths', consumerRoot: root,
    targets: [{ id: 'node', username: 'private-value', remotePath: 'remote' }] } };
const snapshot = { ok: true, operations: [operation], transfers: [{ operationId: 'op', totalBytes: 100, transferredBytes: 50,
    startedAt: '2026-12-15T10:00:00Z', lastProgressAt: '2026-12-15T10:00:10Z' }] };

test('GPU locator opens and reveals the exact card once, including index zero; project switch clears it', () => {
    const { api, window, document } = browser();
    let revealed = 0;
    window.requestAnimationFrame = fn => fn();
    document.querySelector = () => ({ scrollIntoView() { revealed++; } });
    api.update(frame(1, true), []);
    api.locate({ kind: 'gpu', workerId: 'w1', gpuId: 0 });
    const first = api.gpu();
    assert.match(first, /<tr data-er-current>/);
    assert.match(first, /data-er-id="more-w1" open/);
    api.update(frame(2, true), []);
    api.gpu();
    assert.equal(revealed, 1);
    api.locate({ kind: 'gpu', workerId: '<other>', gpuId: 0 });
    assert.match(api.gpu(), /当前项目没有 &lt;other&gt; 的 GPU 0/);
    api.update({ ...frame(2, true), projectGeneration: 4 }, []);
    assert.doesNotMatch(api.gpu(), /data-er-current/);
});

test('transfer locator distinguishes instances, opens matching details and ignores detached responses', () => {
    const { api, messages, handlers, document, window } = browser();
    api.update(state, []);
    const reply = () => handlers.message({ data: { type: 'experimentResourceResult', requestId: messages.at(-1).requestId,
        projectGeneration: 3, root, rows: resourceTransferRows(snapshot, root) } });
    api.locate({ kind: 'transfer', ...identity, operationInstanceId: 'old' });
    api.sftp();
    reply();
    assert.match(api.sftp(), /找不到原请求 op 的实例 old/);
    api.locate({ kind: 'transfer', ...identity });
    assert.doesNotMatch(api.sftp(), /data-er-current/);
    reply();
    let reveals = 0;
    document.querySelector = selector => selector.includes('data-er-current') ? { scrollIntoView() { reveals++; } } : null;
    window.requestAnimationFrame = fn => fn();
    const located = api.sftp();
    assert.match(located, /data-er-current/);
    assert.match(located, /data-er-id="op-[^"]+" open/);
    api.sftp();
    assert.equal(reveals, 1);
    api.update({ ...state, projectGeneration: 4 }, []);
    reply();
    assert.doesNotMatch(api.sftp(), /data-er-current|instance/);
});

test('background transfer replies preserve the scroll container and focused action without rerendering the editor', () => {
    const { api, messages, handlers, document } = browser();
    const parent = { scrollTop: 140, scrollLeft: 8 };
    const button = { dataset: { er: 'list' }, tagName: 'BUTTON', closest: () => null };
    let restored;
    const next = { querySelectorAll: () => [{ ...button, focus(params) { restored = params.preventScroll; } }] };
    const current = { parentElement: parent, contains: el => el === button, querySelectorAll: () => [], replaceWith(el) {
        assert.equal(el, next);
        parent.scrollTop = 0; parent.scrollLeft = 0;
    } };
    document.querySelector = () => current;
    document.activeElement = button;
    document.createElement = () => ({ content: { firstElementChild: next } });
    api.update(state, []);
    api.sftp();
    handlers.message({ data: { type: 'experimentResourceResult', requestId: messages[0].requestId,
        projectGeneration: 3, root, rows: resourceTransferRows(snapshot, root) } });
    assert.deepEqual(parent, { scrollTop: 140, scrollLeft: 8 });
    assert.equal(restored, true);
});
test('transfer progress, publication details and response ownership', () => {
    const { api, messages, handlers, click } = browser();
    api.update(state, []);
    api.sftp();
    const reply = rows => handlers.message({ data: { type: 'experimentResourceResult', requestId: messages.at(-1).requestId,
        projectGeneration: 3, root, rows } });
    reply(resourceTransferRows(snapshot, root));
    assert.match(api.sftp(), /预计剩余 10 秒/);
    assert.doesNotMatch(api.sftp(), /private-value/);
    click('list');
    reply(resourceTransferRows({ ...snapshot, publications: [{ ...identity, publication: { completed: ['<file>'], notWritten: ['b'],
        needsReview: ['c'], retainedStaging: { files: 1, bytes: 100 } } }] }, root));
    assert.match(api.sftp(), /100 B/);
    assert.match(api.sftp(), /&lt;file&gt;/);
    api.update({ ...state, projectGeneration: 4 }, []);
    api.sftp();
    reply(resourceTransferRows(snapshot, root));
    assert.doesNotMatch(api.sftp(), /预计剩余/);
    assert.deepEqual(resourceTransferRows(snapshot, path.join(root, 'other')), []);
});

test('keyed transfer snapshots use measured speed and ETA', () => {
    const { api } = browser();
    api.update({ ...state, fileTransfers: { item: { direction: 'upload', remotePath: '<target>', speedBytesPerSecond: 88, etaSeconds: 7 } } }, []);
    assert.match(api.sftp(), /&lt;target&gt;.*88 B\/s.*预计剩余 7 秒/);
});

test('transfer summary counts original requests once, clears stale counts and rejects prior generations', () => {
    const { api, messages, handlers, click } = browser();
    const active = { ...identity, status: 'running' };
    const other = { operationId: 'second', operationInstanceId: 'two', status: 'draining' };
    api.update({ ...state, fileTransfers: { active, other, duplicate: { ...other } } }, []);
    assert.equal(api.summary(), '2');
    api.sftp();
    const reply = (payload, request = messages.at(-1)) => handlers.message({ data: {
        type: 'experimentResourceResult', requestId: request.requestId,
        root: request.root, projectGeneration: request.projectGeneration, ...payload
    } });
    reply({ rows: [active, { ...active, operationInstanceId: 'new' }, { operationId: 'check', status: 'outcomeUnknown' }] });
    assert.equal(api.summary(), '2 · 待核对');
    click('list');
    reply({ error: '查询失败' });
    assert.equal(api.summary(), '待核对');
    click('list');
    reply({ rows: [{ ...active, status: 'settled', publication: { needsReview: ['one'] } }] });
    assert.equal(api.summary(), '1 · 待核对');
    click('list');
    const old = messages.at(-1);
    api.update({ ...state, projectGeneration: 4 }, []);
    assert.equal(api.summary(), '');
    api.sftp();
    reply({ rows: [active] }, old);
    assert.equal(api.summary(), '');
    reply({ rows: [{ ...active, status: 'settled', publication: { completed: ['one'] } }] });
    assert.equal(api.summary(), '');
});

test('settled publications match one operation instance and label every individual destination', () => {
    const { api, handlers, messages } = browser();
    api.update(state, []);
    api.sftp();
    const rows = resourceTransferRows({ ...snapshot, operations: [], settledOperations: [{ ...operation, status: 'settled' }],
        publications: [
            { ...identity, operationInstanceId: 'previous', publication: { completed: ['unrelated'] } },
            { ...identity, publication: { completed: ['ok.txt'], notWritten: ['skip.txt'], needsReview: ['<check>'] } }
        ] }, root);
    handlers.message({ data: { type: 'experimentResourceResult', requestId: messages[0].requestId, projectGeneration: 3, root, rows } });
    const html = api.sftp();
    assert.doesNotMatch(html, /unrelated|<check>|取消本次传输/);
    assert.match(html, /ok\.txt<\/span><span class="er-ok">已写入/);
    assert.match(html, /skip\.txt<\/span><span class="er-muted">未写入/);
    assert.match(html, /&lt;check&gt;<\/span><span class="er-alert">待核对/);
    assert.match(html, /原请求.*op · instance/);
});

test('reconcile uses the original operation and instance and never replays; cancellation checks the project again', async () => {
    const calls = [], replies = [];
    let current = true;
    const host = { captureProjectContext: () => ({ root, generation: 3 }), projectContextIsCurrent: () => current,
        async simpleSftpApiCall(name, payload) { calls.push({ name, payload }); return name === 'transfers.list' ? snapshot : { settled: true }; } };
    const send = (action, extra) => handleExperimentResourceMessage(host, { ...identity, action, root, projectGeneration: 3, ...extra },
        { window: { async showWarningMessage() { current = false; return '确认取消'; } } }, m => replies.push(m));
    await send('reconcile', { operationInstanceId: 'wrong' });
    assert.match(replies[0].error, /找不到/);
    await send('reconcile');
    await send('cancel');
    assert.deepEqual(calls.filter(c => c.name !== 'transfers.list'), [
        { name: 'transfers.reconcile', payload: { ...identity, consumerRoot: root } }
    ]);
});
