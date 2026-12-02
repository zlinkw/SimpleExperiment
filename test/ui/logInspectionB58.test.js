const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { renderPanelHtml } = require('../../src/ui/PanelHtml.ts');
function extract(file, name, globals) { const source = fs.readFileSync(path.join(__dirname, file), 'utf8'), tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS); const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name); assert.ok(node); return vm.runInNewContext('(' + node.getText(tree) + ')', globals); }
const fakeBrowser = extract('../features/panelRenderHealth.test.js', 'fakeBrowser', { assert });
const browser = extract('gpuMissingServerRows.test.js', 'browser', { fakeBrowser, vm, renderPanelHtml });
test('panel opens the selected failed task and shows its own log and exact hit', () => {
  const b = browser(); b.context.renderTaskInspectionControls({ workspace: { root: 'p' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] } });
  [...b.element('taskInspectRefresh').listeners.get('click')][0](); const request = b.sent.at(-1);
  const row = { workflowId: 'wf', planFile: 'a.yaml', workerId: 'w', commandId: 'cmd', index: 2, kind: 'failed', status: 'failed', queryState: 'observed' };
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: request.requestId, result: { queryComplete: true, jobLifecycle: [row, {...row,commandId:'cmd2',index:3}] } });
  assert.match(b.element('taskInspectResult').innerHTML, /查看失败短日志/);
  for (const [suffix, value] of [['Lines','50'], ['Query','中'], ['Matches','1'], ['Context','2']]) b.element('taskLog' + suffix + '0').value = value;
  const click = [...b.element('taskInspectResult').listeners.get('click')][0];
  click({ target: { closest: selector => selector === '[data-task-log-action]' ? ({ dataset: { taskLogIndex: '0', taskLogAction: 'open' } }) : null } });
  const open = b.sent.at(-1); assert.equal(open.command, 'inspectTaskLog'); assert.equal(open.commandId, 'cmd'); assert.equal(open.failedOnly, true);
  b.context.handleIncomingWebviewMessage({ type: 'taskLogInspectionResult', requestId: open.requestId, result: { workerId:'w', commandId:'cmd', revision:1, startByte:0, offset:4, fileSize:4, canContinue:true, exitCode:7, recent:{firstLine:1,lastLine:1,availableLines:1,lines:['中文']} } });
  assert.match(b.element('taskLogOutput0').innerHTML, /退出码 7/); assert.match(b.element('taskLogOutput0').innerHTML, /中文/);
  b.element('taskFailurePick0').checked = true; b.element('taskFailurePick1').checked = true;
  click({target:{closest:selector=>selector === '[data-failure-logs]' ? {} : null}});
  const batch = b.sent.at(-1); assert.equal(batch.command,'inspectFailureLogs'); assert.deepEqual(Array.from(batch.targets,row=>row.commandId),['cmd','cmd2']);
  b.context.handleIncomingWebviewMessage({type:'failureLogsResult',requestId:batch.requestId,result:{results:[{workerId:'w',commandId:'cmd',state:'failed',exitCode:7,recent:{lines:['ok']}},{workerId:'w',commandId:'cmd2',state:'failed',exitCode:9,logError:'denied'}]}});
  assert.match(b.element('taskFailureOutput').innerHTML,/cmd2/); assert.match(b.element('taskFailureOutput').innerHTML,/退出码 9/); assert.match(b.element('taskFailureOutput').innerHTML,/denied/);
});
