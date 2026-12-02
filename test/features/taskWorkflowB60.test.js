const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const I = require('../../src/features/TaskInspection.ts'), V = require('../../src/features/VerifiedCompletion.ts');
const row = (extra = {}) => ({
    workflowId: 'wf', planFile: 'plans/demo.yaml', workerId: 'w', commandId: 'one', index: 0, status: 'running', queryState: 'observed', executionObservedState: 'running', case: 'base', seed: 0, ...extra
});
test('filters preserve full workflow counts, seed zero and distinct history', () => {
    const rows = [
        row(), row({
            index: 1, commandId: 'two', status: 'queued', executionObservedState: 'queued', waitReason: 'GPU busy', waitReasonSource: 'queue_projection'
        }), row({
            index: 2, commandId: 'three', status: 'pending', executionObservedState: undefined, queryState: 'local_intent', waitReason: undefined
        }), row({
            index: 3, commandId: 'four', status: 'queued', executionObservedState: undefined, queryState: 'unknown', waitReason: 'stale'
        })
    ];
    const history = [
        row({
            source: 'history', historicalStatus: 'failed', commandId: 'old', outputDir: 'old-dir', status: 'unknown', queryState: 'history'
        })
    ];
    const result = I.inspectTasks(rows, {
        plan: 'demo', case: 'base', seed: 0, includeHistory: true, compact: true, groupWaiting: true
    }, [
        {
            id: 'wf', planFile: 'plans/demo.yaml', planJobCount: 4
        }
    ], history);
    assert.deepEqual(result.rows.map(x => x.commandId), [
        'one', 'two', 'three', 'four', 'old'
    ]);
    assert.equal(result.rows.at(-1).kind, 'unknown');
    assert.equal(result.rows.at(-1).seed, 0);
    assert.equal(result.workflowProgress[0].total, 4);
    assert.deepEqual(result.waitingGroups.map(x => [
        x.reason, x.count
    ]), [
        [
            'GPU busy', 1
        ], [
            null, 1
        ]
    ]);
    assert.deepEqual(I.inspectTasks(rows, {
        activeState: 'queued', limit: 1
    }, []).rows.map(x => x.commandId), [
        'two'
    ]);
    assert.equal(I.inspectTasks(rows, {
        activeState: 'running', limit: 0
    }, []).workflowProgress[0].total, 4);
    assert.deepEqual(I.inspectTasks(rows, {
        name: 'two'
    }, []).rows.map(x => x.commandId), [
        'two'
    ]);
});
function taskMethod() {
    const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true);
    let arrow;
    (function visit(n) {
        if (ts.isPropertyAssignment(n) && n.name.getText(tree) === '"tasks.list"')
            arrow = n.initializer.getText(tree);
        ts.forEachChild(n, visit);
    })(tree);
    assert.ok(arrow);
    return vm.runInNewContext(ts.transpileModule('function make(){return ' + arrow + ';} make;', {
        compilerOptions: {
            target: ts.ScriptTarget.ES2022
        }
    }).outputText, {
        ...I, ...V,
        freshTaskObservation: require('../../src/features/WorkerProgressEvidence.ts').freshTaskObservation, ...require('../../src/features/TaskLifecycle.ts'), stringField: (o, k) => typeof o[k] === 'string' ? o[k] : '',
        DistributedPlanQueue: {
            canonicalProjectId: () => 'project', mergeDurableWorkerSnapshots: q => q
        }, DistributedSchedulingPolicy: {
            PROGRESS_FRESHNESS_MS: 60000
        }, UiCommandCancelled: Error,
        PlanArtifactSyncStatus: {
            projectJobArtifactSync: () => ({})
        }, configuredMirrorScope: () => ({
            paths: [], excluded: []
        }), vscode: {
            workspace: {
                getConfiguration: () => ({})
            }, Uri: {
                file: x => x
            }
        }, loadSyncHolds: async () => ({}), errorMessage: e => String(e.message || e)
    });
}
test('SDK task_list exposes separate evidence and history without weakening confirmed completion', async () => {
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js'), { AjvJsonSchemaValidator } = require('@modelcontextprotocol/sdk/validation/ajv');
    const { createProjectMcpServer } = require('../../src/mcp/Server.ts'), { ProjectGateway } = require('../../src/mcp/ProjectGateway.ts'), { PROJECT_TOOLS } = require('../../src/mcp/ToolCatalog.ts');
    const make = taskMethod(), now = new Date().toISOString(), execAt = new Date(Date.now() - 2000).toISOString(), artifactAt = new Date(Date.now() - 1000).toISOString(), verified = '2026-01-02T00:00:00Z';
    const job = {
        index: 0, attempt: 0, command: 'run', commandId: 'cmd', workerId: 'w', outputDir: 'run', outputs: [
            'run'
        ], case: 'base', seed: 0, lifecycleProtocol: 2, status: 'completed', executionState: 'exited', resultState: 'complete', completionState: 'verified', exitCode: 0, observationErrors: [], history: [
            {
                attempt: 0, status: 'failed', workerId: 'w', commandId: 'old', outputDir: 'old'
            }
        ]
    };
    const waiting = {
        index: 1, command: 'run', workerId: 'w', case: 'base', seed: 0, lifecycleProtocol: 2, status: 'pending', blockReason: 'GPU busy', observationErrors: []
    };
    const plan = {
        id: 'wf', projectId: 'project', planFile: 'plans/demo.yaml', planJobCount: 2, jobs: [
            job, waiting
        ]
    };
    job.verifiedCompletion = {
        schemaVersion: 1, identity: V.completionIdentity(plan, job), verifiedAt: verified, exitCode: 0
    };
    const observation = {
        projectId: 'project', commandId: 'cmd', workerId: 'w', executionContract: 'declared-command-v1', observedManagedWindow: true, tmux: {
            windowId: '@1', paneId: '%1', dead: true, exitCode: 0
        }, result: {
            runId: 'cmd', identityMatches: true, present: true, verified: true, artifactsComplete: true, status: 'completed'
        }, evidence: {
            execution: {
                networkStartedAt: execAt, receivedAt: execAt
            }, artifacts: {
                networkStartedAt: artifactAt, receivedAt: artifactAt
            }
        }
    };
    let fail = false, cold = false, resultLaneError = false;
    const host = {
        context: {
            globalStorageUri: {
                fsPath: 'x'
            }
        }, captureProjectContext: () => ({
            root: 'x'
        }), projectContextIsCurrent: () => true, buildState: () => ({}), enabledWorkerConfigs: () => [
            {
                id: 'w'
            }
        ], workerCodeSyncTargets: () => [], loadDistributedQueue: async () => ({
            plans: [
                plan
            ]
        }), readWorkerTaskSnapshot: async () => ({
            workerId: 'w', fetchedAt: now, capabilities: {
                taskLifecycle: 2
            }, queryComplete: !fail && !resultLaneError, ...(resultLaneError ? { resultQueryError: 'artifact lane unavailable' } : {}), ...(fail ? {
                error: 'offline'
            } : {}), tasks: cold ? [] : [
                {
                    projectId: 'project', workerId: 'w', commandId: 'cmd', workflowId: 'wf', experimentIndex: 0, outputDir: 'run', observation
                }
            ]
        })
    };
    const gateway = new ProjectGateway({
        root: () => 'x', workers: () => [
            {
                id: 'w'
            }
        ], store: {
            get: () => undefined
        }, methods: () => ({
            'tasks.list': (params, _s, ctx) => make.call(host)(params, null, ctx)
        })
    });
    const server = createProjectMcpServer('fixture', async (method, params) => method === 'mcp.catalog' ? PROJECT_TOOLS : gateway.call(params.tool, params.arguments, {
        signal: new AbortController().signal
    }));
    const client = new Client({
        name: 'tasks', version: '1'
    }), [s, c] = InMemoryTransport.createLinkedPair();
    try {
        await server.connect(s);
        await client.connect(c);
        const schema = (await client.listTools()).tools.find(x => x.name === 'task_list').outputSchema, valid = new AjvJsonSchemaValidator().getValidator(schema);
        const args = {
            workerId: 'w', plan: 'demo', case: 'base', seed: 0, compact: true, includeHistory: true, includeEvidence: true, groupWaiting: true
        };
        let res = await client.callTool({
            name: 'task_list', arguments: args
        });
        assert.notEqual(res.isError, true, JSON.stringify(res));
        assert.equal(valid(res.structuredContent).valid, true);
        let d = res.structuredContent;
        assert.equal(d.workflowProgress[0].total, 2);
        assert.equal(d.jobLifecycle.length, 3);
        assert.equal(d.jobLifecycle.find(x => x.commandId === 'old').source, 'history');
        assert.equal(d.waitingGroups[0].reason, 'GPU busy');
        const current = d.jobLifecycle.find(x => x.commandId === 'cmd');
        assert.equal(current.seed, 0);
        assert.equal(current.executionEvidence.currentObservedAt, execAt);
        assert.equal(current.artifactEvidence.currentObservedAt, artifactAt);
        assert.equal(current.artifactEvidence.completionVerifiedAt, verified);
        fail = true;
        res = await client.callTool({
            name: 'task_list', arguments: {
                workerId: 'w', commandId: 'cmd', includeEvidence: true
            }
        });
        d = res.structuredContent;
        assert.equal(d.jobLifecycle[0].successful, true);
        assert.equal(d.jobLifecycle[0].artifactEvidence.completionVerifiedAt, verified);
        assert.match(d.jobLifecycle[0].artifactEvidence.currentError, /offline/);
        assert.equal(d.jobLifecycle[0].executionEvidence.state, 'unknown');
        assert.match(d.jobLifecycle[0].executionEvidence.currentError, /offline/);
        assert.equal(d.jobLifecycle[0].executionEvidence.currentSource, undefined);
        assert.equal(d.jobLifecycle[0].executionEvidence.currentObservedAt, undefined);
        assert.equal(d.jobLifecycle[0].executionEvidence.exitCode, undefined);
        assert.equal(d.jobLifecycle[0].artifactEvidence.state, 'unverified');
        assert.equal(d.jobLifecycle[0].artifactEvidence.currentSource, undefined);
        assert.equal(d.jobLifecycle[0].artifactEvidence.currentQueryAt, undefined);
        assert.equal(d.jobLifecycle[0].artifactEvidence.currentObservedAt, undefined);
        cold = true;
        res = await client.callTool({ name: 'task_list', arguments: { workerId: 'w', commandId: 'cmd', includeEvidence: true } });
        const coldRow = res.structuredContent.jobLifecycle[0];
        assert.match(coldRow.executionEvidence.currentError, /offline/);
        assert.match(coldRow.artifactEvidence.currentError, /offline/);
        assert.equal(coldRow.artifactEvidence.currentQueryAt, undefined);
        assert.equal(coldRow.artifactEvidence.completionVerifiedAt, verified);
        cold = false;
        fail = false;
        job.status = 'running';
        job.verificationQueryError = 'artifact denied';
        observation.tmux = {
            windowId: '@1', paneId: '%1', dead: false, phase: 'running'
        };
        observation.resultQueryError = 'artifact denied';
        res = await client.callTool({
            name: 'task_list', arguments: {
                workerId: 'w', activeState: 'running', includeEvidence: true, compact: true
            }
        });
        d = res.structuredContent;
        assert.equal(d.queryComplete, false);
        assert.equal(d.jobLifecycle.length, 1);
        assert.equal(d.jobLifecycle[0].executionObservedState, 'running');
        assert.equal(d.workflowProgress[0].total, 2);
        assert.match(d.jobLifecycle[0].artifactEvidence.currentError, /artifact denied/);
        delete observation.resultQueryError;
        resultLaneError = true;
        res = await client.callTool({ name: 'task_list', arguments: { workerId: 'w', activeState: 'running', includeEvidence: true, compact: true } });
        const splitLane = res.structuredContent.jobLifecycle[0];
        assert.equal(splitLane.executionObservedState, 'running');
        assert.equal(splitLane.executionEvidence.currentObservedAt, execAt);
        assert.equal(splitLane.artifactEvidence.state, 'unverified');
        assert.match(splitLane.artifactEvidence.currentError, /artifact lane unavailable/);
        assert.equal(splitLane.artifactEvidence.currentSource, undefined);
        assert.equal(splitLane.artifactEvidence.currentQueryAt, undefined);
        resultLaneError = false;
        observation.executionQueryError = 'execution unavailable';
        res = await client.callTool({
            name: 'task_list', arguments: {
                workerId: 'w', activeState: 'running', includeEvidence: true
            }
        });
        assert.equal(res.structuredContent.jobLifecycle.length, 0);
        delete observation.executionQueryError;
        observation.tmux.phase = 'queued';
        job.status = 'queued';
        job.blockReason = 'GPU busy';
        res = await client.callTool({
            name: 'task_list', arguments: {
                workerId: 'w', activeState: 'queued', groupWaiting: true
            }
        });
        assert.equal(res.structuredContent.waitingGroups.find(x => x.reason === 'GPU busy').count, 2);
        delete observation.resultQueryError;
        delete job.verifiedCompletion;
        delete job.verificationQueryError;
        job.status = 'unknown';
        job.completionState = 'unverified';
        observation.tmux = {
            windowId: '@1', paneId: '%1', dead: true, exitCode: 0
        };
        observation.result = {
            runId: 'cmd', present: false, verified: false, artifactsComplete: false, status: 'missing'
        };
        res = await client.callTool({
            name: 'task_list', arguments: {
                workerId: 'w', commandId: 'cmd', includeEvidence: true, compact: true
            }
        });
        const partial = res.structuredContent.jobLifecycle[0];
        assert.equal(partial.executionEvidence.exitCode, 0);
        assert.equal(partial.artifactEvidence.state, 'incomplete');
        assert.equal(partial.artifactEvidence.currentQueryAt, artifactAt);
        assert.equal(partial.artifactEvidence.currentObservedAt, undefined);
        assert.equal(partial.artifactEvidence.completionVerifiedAt, undefined);
        assert.equal(valid(res.structuredContent).valid, true);
        observation.result = {
            runId: 'foreign', present: true, verified: true, identityMatches: true, artifactsComplete: true, status: 'completed'
        };
        res = await client.callTool({
            name: 'task_list', arguments: {
                workerId: 'w', commandId: 'cmd', includeEvidence: true, compact: true
            }
        });
        assert.equal(res.structuredContent.jobLifecycle[0].artifactEvidence.state, 'conflict');
        assert.equal(res.structuredContent.jobLifecycle[0].artifactEvidence.currentObservedAt, undefined);
    }
    finally {
        await client.close();
        await server.close();
    }
});
