const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { renderPanelHtml } = require('../../src/ui/PanelHtml.ts');
function extract(file, name, globals) { const text = fs.readFileSync(path.join(__dirname, file), 'utf8'), tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS), node = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name); assert.ok(node); return vm.runInNewContext('(' + node.getText(tree) + ')', globals); }
const fakeBrowser = extract('../features/panelRenderHealth.test.js', 'fakeBrowser', {
    assert
}), browser = extract('gpuMissingServerRows.test.js', 'browser', {
    fakeBrowser, vm, renderPanelHtml
});
test('task panel sends combined filters and shows independent evidence and waiting groups', () => {
    const b = browser();
    b.context.renderTaskInspectionControls({
        workspace: {
            root: 'a'
        }, setup: {
            workerTunnels: [
                {
                    id: 'w', enabled: true
                }
            ]
        }
    });
    for (const [id, value] of Object.entries({
        taskInspectWorker: 'w', taskInspectPlan: 'demo', taskInspectCase: 'base', taskInspectSeed: '0', taskInspectName: 'cmd', taskInspectActive: 'queued'
    }))
        b.element(id).value = value;
    b.element('taskInspectHistory').checked = true;
    [
        ...b.element('taskInspectRefresh').listeners.get('click')
    ][0]();
    const request = b.sent.at(-1);
    assert.equal(request.seed, '0');
    assert.equal(request.activeState, 'queued');
    assert.equal(request.includeHistory, true);
    const current = {
        workflowId: 'wf', planFile: 'demo.yaml', workerId: 'w', commandId: 'cmd', index: 0, case: 'base', seed: 0, status: 'queued', queryState: 'observed', waitReason: 'GPU busy', executionEvidence: {
            state: 'queued', currentSource: 'exact_worker_window', currentObservedAt: 'exec-time'
        }, artifactEvidence: {
            state: 'complete', currentSource: 'worker_declared_artifacts', currentObservedAt: 'artifact-time', completionVerifiedAt: 'verified-time'
        }
    };
    b.context.handleIncomingWebviewMessage({
        type: 'taskInspectionResult', requestId: request.requestId, result: {
            queriedAt: 'now', queryComplete: true, workflowProgress: [
                {
                    workflowId: 'wf', planFile: 'demo.yaml', scope: 'worker', total: 5, completed: 2, failed: 0, cancelled: 0, unfinished: 3, unknown: 0, unfinishedTasks: []
                }
            ], waitingGroups: [
                {
                    workerId: 'w', reason: 'GPU busy', count: 1, members: [
                        current
                    ]
                }
            ], jobLifecycle: [
                current, {
                    ...current, source: 'history', historicalStatus: 'failed', commandId: 'old'
                }
            ]
        }
    });
    const html = b.element('taskInspectResult').innerHTML;
    assert.match(html, /2\/5 已确认完成/);
    assert.match(html, /GPU busy/);
    assert.match(html, /seed 0/);
    assert.match(html, /exec-time/);
    assert.match(html, /artifact-time/);
    assert.match(html, /联合确证 verified-time/);
    assert.match(html, /历史记录状态：failed/);
    b.context.handleIncomingWebviewMessage({ type: 'taskInspectionResult', requestId: request.requestId, result: { queriedAt: 'stale', jobLifecycle: [] } });
    assert.equal(b.element('taskInspectResult').innerHTML, html);
    b.element('taskInspectActive').value = '';
    [...b.element('taskInspectRefresh').listeners.get('click')][0]();
    const secondRequest = b.sent.at(-1);
    assert.equal(secondRequest.command, 'inspectTaskStatus');
    assert.notEqual(secondRequest.requestId, request.requestId);
    assert.equal(secondRequest.activeState, '');
    b.context.handleIncomingWebviewMessage({
        type: 'taskInspectionResult', requestId: secondRequest.requestId, result: {
            queriedAt: 'now', queryComplete: false, workflowProgress: [], waitingGroups: [], jobLifecycle: [
                {
                    ...current, status: 'unknown', executionEvidence: {
                        state: 'exited', exitCode: 0, currentObservedAt: 'exec-time'
                    }, artifactEvidence: {
                        state: 'incomplete', currentQueryAt: 'query-time', currentError: 'missing'
                    }
                }
            ]
        }
    });
    const partial = b.element('taskInspectResult').innerHTML;
    assert.match(partial, /退出码 0/);
    assert.match(partial, /本轮查询响应 query-time/);
    assert.match(partial, /尚未确证完成/);
    assert.match(partial, /missing/);
});
