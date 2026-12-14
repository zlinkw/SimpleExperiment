const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');
const panelRequire = require('node:module').createRequire(require.resolve('../../dist/extension/PlanCleanupPanel'));

const clone = value => JSON.parse(JSON.stringify(value));
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
const preview = () => ({ token: 'a'.repeat(48), digest: 'digest', action: 'move', scope: { planFile: 'experiments/plans/p.yaml', planHash: 'hash' }, blockers: [],
  rows: [{ node: { id: 'local', root: 'C:/fixture' }, disposition: 'move', absolutePath: 'C:/fixture/experiments/plans/p.yaml', destination: 'clean_dir/experiments/plans/p.yaml', type: 'file', evidence: ['exact'], dependencies: [] }] });

function bridge({ immediateBoot = true, service = {}, execute } = {}) {
  const elements = new Map(), requests = [], responses = [], calls = [], viewers = [], timers = [];
  let now = 1000;
  class Clock extends Date { static now() { return now; } }
  let hostListener, html, booted = false;
  let persistedView;
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: id === 'action' ? 'move' : '', checked: false, disabled: false, textContent: '', innerHTML: '' });
    return elements.get(id);
  };
  const boot = () => {
    if (booted) return;
    booted = true;
    const script = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
    vm.runInNewContext(script, {
      acquireVsCodeApi: () => ({
        getState: () => persistedView === undefined ? undefined : clone(persistedView),
        setState: value => { persistedView = clone(value); },
        postMessage: message => { requests.push(clone(message)); if (hostListener) void hostListener(clone(message)); },
      }),
      document: { getElementById: element }, window: { addEventListener: (_type, listener) => viewers.push(listener) }, Date: Clock,
      setInterval: callback => { timers.push(callback); return timers.length; },
    });
  };
  const panel = { webview: {
    get html() { return html; }, set html(value) { html = value; if (immediateBoot) boot(); },
    onDidReceiveMessage(listener) { hostListener = listener; return { dispose() {} }; },
    async postMessage(message) { responses.push(clone(message)); for (const listener of viewers) listener({ data: clone(message) }); return true; },
  }, onDidDispose() {} };
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/PlanCleanupPanel.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(compiled, { exports, AbortController, require: name => name === 'vscode' ? { ViewColumn: { Active: 1 },
    workspace: { workspaceFolders: [{ uri: { fsPath: 'C:/fixture' } }], onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
    window: { createWebviewPanel: () => panel, showErrorMessage() {} } } : panelRequire(name) });
  const host = { service: {
    async list() { calls.push('list'); return []; },
    async preview() { calls.push('preview'); return preview(); },
    async confirm() { calls.push('confirm'); throw new Error('Not authorized in fixture'); },
    async cancel() { calls.push('cancel'); return {}; },
    ...service,
  }, async status(id) { return this.service.status(id); }, start(id) { return this.execute(id); },
    async execute(id) { calls.push('execute'); if (execute) return execute(id); throw new Error('Not authorized in fixture'); } };
  return { async open(job, initialId = '') { await exports.openPlanCleanupPanel(host, 'experiments/plans/p.yaml', initialId, job); if (!immediateBoot) boot(); await flush(); },
    html: () => html,
    element, requests, responses, calls, hostMessage: message => hostListener(message),
    deliver: message => viewers.forEach(listener => listener({ data: clone(message) })),
    advance: seconds => { now += seconds * 1000; timers.forEach(callback => callback()); } };
}

test('fast Webview startup reaches the host and its automatic preview completes without a second click', async () => {
  const f = bridge(); await f.open();
  assert.deepEqual(f.calls, ['list', 'preview']);
  assert.match(f.element('status').textContent, /审核完成/);
  assert.equal(f.element('confirm').disabled, false);
  assert.equal(f.element('execute').disabled, true);
  assert.equal(f.calls.includes('execute'), false);
});
test('failed-job panel freezes its job scope in the host, starts only preview and filters unrelated histories', async () => {
  const job = { workflowId: 'workflow', index: 1, commandId: 'command1' }, params = [];
  const f = bridge({ service: { async list() { return [{ id: 'foreign', planFile: 'experiments/plans/p.yaml' }]; },
    async preview(input) { params.push(input); const p = preview(); p.scope.job = job; p.rows[0].absolutePath = 'C:/fixture/work_dirs/job1'; return p; } } });
  await f.open(job);
  assert.deepEqual(clone(params[0].job), job);
  assert.equal(f.calls.includes('execute'), false);
  assert.doesNotMatch(f.element('history').innerHTML, /foreign/);
  await f.hostMessage({ type: 'preview', action: 'move', requestId: 'manual', job: { workflowId: 'foreign', index: 9, commandId: 'foreign' } });
  assert.deepEqual(clone(params.at(-1).job), job);
});

test('review shows the native destination only for rows that will move', async () => {
  const f = bridge({ service: { async preview() {
    const p = preview();
    const node = { kind: 'local', id: 'local', root: 'D:\\fixture' };
    p.rows = [
      { ...p.rows[0], node, absolutePath: 'D:\\fixture\\configs\\case.yaml', destination: 'clean_dir/configs/case.yaml' },
      { ...p.rows[0], node, disposition: 'protected', protectedReason: '保留 PLAN' },
    ];
    return p;
  } } });
  await f.open();
  const html = f.element('review').innerHTML;
  assert.ok(html.includes('移至：D:\\fixture\\clean_dir\\configs\\case.yaml'));
  assert.ok(html.includes('保留 PLAN'));
  assert.doesNotMatch(html, /clean_dir[\\/]experiments/);
});

test('history response can immediately request a preview while the preceding host response is still being delivered', async () => {
  const f = bridge({ immediateBoot: false }); await f.open();
  assert.deepEqual(f.calls, ['list', 'preview']);
  assert.match(f.element('status').textContent, /审核完成/);
});

test('slow preflight responds immediately; blocked preview reports its reason and permits a fresh click', async () => {
  let release;
  const f = bridge({ immediateBoot: false, service: { preview: () => new Promise(resolve => { release = resolve; }) } });
  await f.open();
  assert.match(f.element('status').textContent, /审核|读取/);
  assert.equal(f.element('preview').disabled, true);
  assert.equal(f.element('confirm').disabled, true);
  const requestId=f.requests.at(-1).requestId;
  f.deliver({type:'progress',requestId,message:'只读预检精确目标',total:2});
  assert.match(f.element('progress').textContent,/共 2 项/);
  assert.doesNotMatch(f.element('progress').textContent,/undefined/);
  f.deliver({type:'progress',requestId,message:'节点预检已结束',total:2,completed:1});
  assert.match(f.element('progress').textContent,/1\/2/);
  assert.equal(f.element('execute').disabled,true);
  release(preview()); await flush();
  assert.equal(f.element('preview').disabled, false);
  assert.equal(f.element('confirm').disabled, false);
  f.element('partial').checked = true; f.element('partial').onchange();
  assert.equal(f.element('confirm').disabled, true);
  assert.equal(f.element('execute').disabled, true);
});

test('no historical operation gives an actionable message and sends no invalid status request', async () => {
  const f = bridge({ immediateBoot: false }); await f.open();
  f.element('load').onclick(); await flush();
  assert.match(f.element('status').textContent, /尚无|选择.*历史/);
  assert.equal(f.requests.filter(message => message.type === 'status').length, 0);
});

test('host preflight failure is visible and releases controls; invalid actions cannot reuse an old approval', async () => {
  const f = bridge({ immediateBoot: false, service: { async preview() { throw Object.assign(new Error('节点当前不可达'), { apiData: { code: 'NODE_UNREACHABLE' } }); } } });
  await f.open();
  assert.match(f.element('status').textContent, /NODE_UNREACHABLE.*节点当前不可达/);
  assert.equal(f.element('preview').disabled, false);
  assert.equal(f.element('confirm').disabled, true);
  assert.equal(f.element('execute').disabled, true);
  const count = f.responses.length;
  await f.hostMessage({ type: 'execute', requestId: 'invalid-execute' });
  assert.equal(f.responses.length, count + 1);
  assert.match(f.responses.at(-1).message, /先.*确认|CONFIRM_REQUIRED/);
  assert.equal(f.calls.includes('execute'), false);
});

test('duplicate host requests return an explicit busy response without starting a second preflight', async () => {
  let release, count = 0;
  const f = bridge({ service: { preview: () => { count++; return new Promise(resolve => { release = resolve; }); } } });
  await f.open();
  await f.hostMessage({ type: 'preview', requestId: 'duplicate' });
  assert.match(f.responses.at(-1).message, /OPERATION_BUSY/);
  assert.equal(count, 1);
  assert.equal(f.element('preview').disabled, true);
  release(preview()); await flush();
  assert.match(f.element('status').textContent, /审核完成/);
});

test('permanent-delete approval requires two separate clicks against identical exact paths, and never executes itself', async () => {
  const confirmations = [];
  let current;
  const f = bridge({ service: {
    async preview(params) { const result = preview(); current = { ...result, action: params.action, rows: result.rows.map(row => ({ ...row, disposition: params.action })) }; return current; },
    async confirm(params) {
      confirmations.push(clone(params));
      return { id: 'b'.repeat(48), preview: { ...current, confirmations: params.phase }, state: 'ready', targets: {}, pendingNodes: [] };
    },
  } });
  f.element('action').value = 'delete'; await f.open();
  f.element('confirm').onclick(); await flush();
  assert.equal(confirmations.length, 1); assert.equal(confirmations[0].phase, 1);
  assert.equal(f.element('execute').disabled, true); assert.equal(f.element('confirm').disabled, false);
  f.element('confirm').onclick(); await flush();
  assert.equal(confirmations.length, 2); assert.equal(confirmations[1].phase, 2);
  assert.deepEqual(confirmations[0].exactTargets, confirmations[1].exactTargets);
  assert.deepEqual(confirmations[1].exactTargets, ['local:C:/fixture/experiments/plans/p.yaml']);
  assert.equal(f.element('execute').disabled, false);
  assert.equal(f.requests.some(message => message.type === 'execute'), false);
  f.element('action').value = 'move'; f.element('action').onchange();
  assert.equal(f.element('execute').disabled, true); assert.equal(f.element('confirm').disabled, true);
});

test('an obsolete reply cannot unlock controls or replace the pending newer preview', async () => {
  let release;
  const f = bridge({ service: { preview: () => new Promise(resolve => { release = resolve; }) } });
  await f.open();
  f.deliver({ type: 'preview', requestId: 'obsolete-request', preview: { ...preview(), action: 'delete' } });
  assert.equal(f.element('preview').disabled, true); assert.equal(f.element('confirm').disabled, true);
  release(preview()); await flush();
  assert.equal(f.element('confirm').disabled, false);
  assert.match(f.element('confirm').textContent, /确认上述完整路径/);
});

test('the review page shows live node progress and elapsed time without enabling approval while preflight is pending', async () => {
  let release;
  const f = bridge({ service: { preview: (_params, onProgress) => new Promise(resolve => {
    release = resolve;
    if (onProgress) onProgress({ phase: 'nodes', message: 'nwpu3：校验身份与 SHA256', completed: 2, total: 3 });
  }) } });
  await f.open();
  assert.match(f.element('progress').textContent, /nwpu3.*2\/3/);
  f.advance(3);
  assert.match(f.element('progress').textContent, /3 秒/);
  assert.equal(f.element('confirm').disabled, true);
  f.deliver({ type: 'progress', requestId: 'obsolete-progress', message: '旧操作进度' });
  assert.doesNotMatch(f.element('progress').textContent, /旧操作/);
  release(preview()); await flush();
  assert.equal(f.element('confirm').disabled, false);
  assert.match(f.element('progress').textContent, /3 秒/);
});

test('blocked preview explains disabled approval, removes missing-node text and leaves fresh preview available', async () => {
  const p = preview(); p.blockers = [{ code: 'ACTIVE_OPERATION', detail: 'same-plan-operation' }];
  const f = bridge({ service: { async preview() { return p; } } }); await f.open();
  assert.match(f.element('status').textContent, /审核未通过.*不能确认/s);
  assert.match(f.element('status').textContent, /same-plan-operation/);
  assert.doesNotMatch(f.element('review').innerHTML, /undefined/);
  assert.equal(f.element('confirm').disabled, true); assert.equal(f.element('execute').disabled, true);
  assert.match(f.element('confirm').title, /ACTIVE_OPERATION/);
  assert.equal(f.element('preview').disabled, false);
  f.element('confirm').onclick(); await flush();
  assert.equal(f.requests.some(message => message.type === 'confirm'), false);
});

test('report-only config notices do not block other verified targets; protected-only review explains no target', async () => {
  let protectedOnly = false;
  const f = bridge({ service: { async preview() {
    const p = preview(); p.scope.notices = [{ code: 'CONFIG_REFERENCE_UNVERIFIED', detail: 'q.yaml：{custom_config}' }];
    if (protectedOnly) p.rows[0].disposition = 'protected';
    return p;
  } } }); await f.open();
  assert.equal(f.element('confirm').disabled, false);
  assert.match(f.element('review').innerHTML, /审核说明与保留文件/);
  assert.match(f.element('review').innerHTML, /CONFIG_REFERENCE_UNVERIFIED/);
  assert.doesNotMatch(f.element('review').innerHTML, /undefined/);
  protectedOnly = true; f.element('preview').onclick(); await flush();
  assert.equal(f.element('confirm').disabled, true);
  assert.match(f.element('status').textContent, /没有可处理文件/);
  assert.match(f.element('confirm').title, /可处理文件/);
  assert.match(f.element('restore').title, /已有清理操作/);
});

test('verified-only approval accepts only offline exceptions and still blocks active tasks', async () => {
  const p = preview(); p.verifiedOnly = true; p.blockers = [{ code: 'OFFLINE_NODE', nodeId: 'w2', detail: 'offline' }];
  const f = bridge({ service: { async preview() { return p; } } }); await f.open();
  assert.equal(f.element('confirm').disabled, false);
  p.blockers.push({ code: 'ACTIVE_JOB', detail: 'run:0' });
  f.element('preview').onclick(); await flush();
  assert.equal(f.element('confirm').disabled, true); assert.match(f.element('status').textContent, /ACTIVE_JOB/);
});

test('loading a ready delete review restores each remaining confirmation and permits deletion only after both clicks', async () => {
  for (const savedPhase of [0, 1, 2]) {
    const p = preview(); p.action = 'delete'; p.confirmations = savedPhase; p.rows[0].disposition = 'delete'; p.scope.nodes = [];
    const operation = { id: 'b'.repeat(48), state: 'ready', preview: p, targets: { row: { state: 'pending' } }, pendingNodes: ['nwpu2'],
      nodeChecks: { nwpu2: { nodeId: 'nwpu2', state: 'confirmation_required', targets: [{ state: 'pending' }] } } };
    const confirmations = [];
    let executions = 0;
    const f = bridge({ service: {
      async status(id) { assert.equal(id, operation.id); return clone(operation); },
      async confirm(input) { confirmations.push(input); operation.preview.confirmations = input.phase; return clone(operation); },
    }, async execute(id) { assert.equal(id, operation.id); executions++; return { ...clone(operation), state: 'completed' }; } });
    await f.open(undefined, operation.id);
    assert.equal(f.element('action').value, 'delete');
    assert.equal(f.element('confirm').disabled, savedPhase === 2);
    assert.equal(f.element('execute').disabled, savedPhase !== 2);
    for (let phase = savedPhase + 1; phase <= 2; phase++) {
      assert.equal(f.element('confirm').disabled, false);
      assert.equal(f.element('execute').disabled, true);
      f.element('confirm').onclick(); await flush();
      assert.equal(confirmations.at(-1).phase, phase);
      assert.deepEqual(confirmations.at(-1).exactTargets, ['local:C:/fixture/experiments/plans/p.yaml']);
      f.element('load').onclick(); await flush();
      assert.equal(f.element('execute').disabled, phase !== 2);
      assert.equal(f.element('confirm').disabled, phase === 2);
    }
    assert.equal(executions, 0);
    assert.equal(f.element('execute').disabled, false);
    f.element('execute').onclick(); await flush();
    assert.equal(executions, 1);
    assert.equal(f.element('confirm').disabled, true);
    assert.equal(f.element('execute').disabled, true);
  }
});

test('expired and superseded reviews explain how to review again and cannot delete', async () => {
  for (const invalid of [{ expiresAt: 1 }, { continuedBy: 'later' }, { blockers: [{ code: 'ACTIVE_JOB', detail: 'active task' }] }]) {
    const p = preview(); p.action = 'delete'; p.rows[0].disposition = 'delete'; p.confirmations = 2;
    if (invalid.expiresAt) p.expiresAt = invalid.expiresAt;
    if (invalid.blockers) p.blockers = invalid.blockers;
    const operation = { id: 'c'.repeat(48), state: 'ready', preview: p, targets: {}, pendingNodes: [], continuedBy: invalid.continuedBy };
    const f = bridge({ service: { async status() { return operation; } } }); await f.open(undefined, operation.id);
    assert.equal(f.element('confirm').disabled, true);
    assert.equal(f.element('execute').disabled, true);
    assert.equal(f.element('preview').disabled, false);
    assert.match(f.element('status').textContent, /重新审核|后续操作|正在运行/);
    f.element('execute').onclick(); await flush();
    assert.equal(f.calls.includes('execute'), false);
  }
});

test('review page uses ordinary action names and keeps deletion destinations out of the review', async () => {
  const p = preview(); p.action = 'delete'; p.rows[0].disposition = 'delete';
  const f = bridge({ service: { async preview() { return p; } } }); await f.open();
  assert.match(f.html(), /审核文件/);
  assert.doesNotMatch(f.html(), /幂等|核查未完成信号|等待.*回执/);
  assert.match(f.element('execute').textContent, /删除/);
  assert.match(f.element('review').innerHTML, /永久删除/);
  assert.doesNotMatch(f.element('review').innerHTML, /clean_dir|<code>.*<\/code><br>/);
});

test('active queries finish the delete page when its execute response is lost, with readable progress', async () => {
  const p = preview(); p.action = 'delete'; p.confirmations = 2; p.rows[0].disposition = 'delete'; p.scope.observationMode = 'managed_tmux';
  const operation = { id: 'd'.repeat(48), state: 'ready', preview: p, targets: { row: { state: 'pending' } }, pendingNodes: [] };
  const f = bridge({ service: { async status() { return clone(operation); } }, execute: () => new Promise(() => {}) });
  await f.open(undefined, operation.id);
  f.element('execute').onclick(); await flush();
  assert.match(f.element('status').textContent, /请求已受理.*后台/);
  assert.equal(f.element('preview').disabled, false, 'pending deletion must not hold the review controls');
  operation.state = 'running'; operation.targets.row.state = 'executing';
  f.advance(2); await flush();
  assert.match(f.element('status').textContent, /正在处理文件/);
  assert.doesNotMatch(f.element('status').textContent, /running|executing|pending/);
  assert.equal(f.element('execute').disabled, true);
  operation.state = 'completed'; operation.targets.row.state = 'completed';
  f.advance(2); await flush();
  assert.match(f.element('status').textContent, /文件处理完成/);
  assert.equal(f.element('preview').disabled, false);
  assert.equal(f.element('execute').disabled, true);
  assert.equal(f.calls.filter(call => call === 'execute').length, 1);
});

test('both delete pages request path-based review and explain disabled buttons beside the action',async()=>{
  for(const job of [undefined,{workflowId:'selected',index:5,commandId:'selected'}]){
    const inputs=[];
    const f=bridge({service:{async preview(input){inputs.push(input);const p=preview();p.action=input.action;p.scope.job=job;p.rows[0].disposition=input.action;return p;}}});
    f.element('action').value='delete';await f.open(job);
    assert.equal(inputs[0].authorizationMode,'confirmed_paths');
    assert.match(f.element('approvalHelp').textContent,/下一步.*第一次确认/);
    f.element('partial').checked=true;f.element('partial').onchange();
    assert.equal(f.element('review').innerHTML,'');assert.match(f.element('approvalHelp').textContent,/正在检查/);
    await flush();assert.equal(f.element('confirm').disabled,false);
    assert.equal(inputs.at(-1).reuseToken,'a'.repeat(48));
    assert.equal(f.requests.at(-1).type,'changeMode');
  }
});

test('both review pages treat confirmed absence as nothing to clean and omit missing paths from the active table',async()=>{
 for(const job of [undefined,{workflowId:'selected',index:5,commandId:'selected'}]){
  const p=preview();p.action='delete';p.rows[0].disposition='absent';p.scope.job=job;
  const f=bridge({service:{async preview(){return p;}}});await f.open(job);
  assert.match(f.element('status').textContent,/已不存在.*无需清理/);assert.doesNotMatch(f.element('status').textContent,/重新审核|尚未核实|审核未通过/);
  assert.doesNotMatch(f.element('review').innerHTML,/C:\/fixture\/experiments\/plans\/p.yaml/);
  assert.equal(f.element('confirm').disabled,true);assert.equal(f.element('execute').disabled,true);assert.ok(!f.requests.some(row=>row.type==='confirm'||row.type==='execute'));
 }
});
