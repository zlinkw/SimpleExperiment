const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { renderPanelHtml } = require('../../src/ui/PanelHtml.ts');
function extract(file, name, globals) {
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8'), tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name);
  assert.ok(node); return vm.runInNewContext('(' + node.getText(tree) + ')', globals);
}
const fakeBrowser = extract('../features/panelRenderHealth.test.js', 'fakeBrowser', { assert });
const browser = extract('gpuMissingServerRows.test.js', 'browser', { fakeBrowser, vm, renderPanelHtml });

test('panel compares only the same project and Worker and presents failure links', () => {
  const b = browser(), state = { workspace: { root: 'project-a' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] } };
  b.context.renderTaskInspectionControls(state);
  b.element('taskInspectWorker').value = 'w';
  [...b.element('taskObserveChanges').listeners.get('click')][0]();
  const first = b.sent.at(-1), observation = { projectId: 'a', queriedAt: 't1', queriedWorkerIds: ['w'], queryComplete: true, jobLifecycle: [] };
  assert.equal(first.workerId, 'w'); assert.equal(first.previous, undefined);
  b.context.handleIncomingWebviewMessage({ type: 'observeTaskChangesResult', requestId: first.requestId, result: { observation, comparison: null } });
  [...b.element('taskObserveChanges').listeners.get('click')][0]();
  const second = b.sent.at(-1); assert.equal(second.previous.projectId, 'a');
  b.context.handleIncomingWebviewMessage({ type: 'observeTaskChangesResult', requestId: second.requestId, result: { observation: { ...observation, queriedAt: 't2' }, comparison: { previousAt: 't1', currentAt: 't2', currentComplete: false, changes: [] } } });
  assert.match(b.element('taskObservationOutput').innerHTML, /本轮不完整/);
  [...b.element('taskFailureGroups').listeners.get('click')][0]();
  const groupRequest = b.sent.at(-1);
  b.context.handleIncomingWebviewMessage({ type: 'inspectFailureGroupsResult', requestId: groupRequest.requestId, result: { queriedAt: 't3', queryComplete: true, groups: [{ exitCode: 2, diagnosticCode: 'E', count: 1, members: [{ workerId: 'w', workflowId: 'wf', commandId: 'job' }] }] } });
  assert.match(b.element('taskObservationOutput').innerHTML, /data-failure-group-command="job"/);
  b.context.renderTaskInspectionControls({ ...state, workspace: { root: 'project-b' } });
  [...b.element('taskObserveChanges').listeners.get('click')][0]();
  assert.equal(b.sent.at(-1).previous, undefined);
});

test('task and log reference actions retain exact project and task selection', () => {
  const b = browser();
  b.context.renderTaskInspectionControls({ workspace: { root: 'project-a' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] } });
  [...b.element('taskInspectRefresh').listeners.get('click')][0]();
  const request = b.sent.at(-1);
  b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: request.requestId, result: { queriedAt: 't', queryComplete: true,
    workflowProgress: [], jobLifecycle: [{ workerId: 'w', workflowId: 'wf', commandId: 'cmd', index: 3, status: 'running', queryState: 'observed' }] } });
  const click = [...b.element('taskInspectResult').listeners.get('click')][0];
  click({ target: { closest: selector => selector === '[data-task-reference]' ? { dataset: { taskReference: '0' } } : null } });
  const copied = b.sent.at(-1).reference;
  assert.equal(copied.project, 'project-a'); assert.equal(copied.arguments.workflowId, 'wf'); assert.equal(copied.arguments.jobIndex, 3);
  click({ target: { closest: selector => selector === '[data-task-log-action]' ? { dataset: { taskLogIndex: '0', taskLogAction: 'copyReference' } } : null } });
  const log = b.sent.at(-1); assert.equal(log.command, 'copyTaskLogReference');
  assert.equal(log.workerId, 'w'); assert.equal(log.workflowId, 'wf'); assert.equal(log.commandId, 'cmd'); assert.equal(log.index, 3);
});

test('GPU reference identifies the actual Worker and card in the project', () => {
  const b = browser(), button = b.element('gpuReference');
  button.dataset.gpuReferenceWorker = 'w'; button.dataset.gpuReferenceId = '0';
  b.element('gpuDenseBody').querySelectorAll = selector => selector === '[data-gpu-reference-worker]' ? [button] : [];
  const state = { workspace: { root: 'project-a' }, setup: { workerTunnels: [{ id: 'w', enabled: true }] }, gpu: { w: [{ index: 0, memoryTotalMb: 100, memoryUsedMb: 2 }] } };
  b.context.stateForTest = state; vm.runInContext('lastState = stateForTest', b.context); b.render(state);
  [...button.listeners.get('click')].at(-1)({ stopPropagation() {} });
  const reference = b.sent.at(-1).reference;
  assert.equal(reference.project, 'project-a'); assert.equal(reference.tool, 'gpu_status');
  assert.equal(reference.arguments.workerId, 'w'); assert.equal(reference.gpuId, '0');
});
