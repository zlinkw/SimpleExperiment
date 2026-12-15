const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/extension/ExperimentEditor.ts"), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

function setup() {
    const panels = [], commands = [], requests = [], timers = new Set();
    const context = { extension: { id: "example.experiment" } };
    const vscode = {
        ViewColumn: { Active: 1 },
        commands: { executeCommand: async command => commands.push(command) },
        window: {
            createWebviewPanel(_type, _title, viewColumn, options) {
                const messages = [];
                const panel = {
                    viewColumn, options, visible: true, messages, reveals: 0,
                    onDidDispose(callback) { this.dispose = callback; },
                    onDidChangeViewState(callback) { this.viewChange = callback; },
                    reveal() { this.reveals++; },
                    webview: {
                        onDidReceiveMessage(callback) { panel.send = callback; },
                        postMessage: async message => { messages.push(message); return true; },
                    },
                };
                panels.push(panel);
                return panel;
            },
        },
    };
    const mocks = {
        vscode, "../ui/ExperimentWorkbench": { renderExperimentWorkbench: () => "<main></main>" },
        "../ui/ExperimentPlans": { experimentPlanProjection: () => ({}) },
        "../ui/ExperimentResources": {}, "./ExperimentCodex": {}, "./ExperimentActions": {},
        "./ExperimentObservation": require("../dist/extension/ExperimentObservation"),
    };
    const entry = {};
    function flush() {
        for (const callback of [...timers]) { timers.delete(callback); callback(); }
    }
    new Function("exports", "require", "setTimeout", "clearTimeout", code)(entry, name => mocks[name] || require(name),
        callback => { timers.add(callback); return callback; }, callback => timers.delete(callback));
    const owner = { root: "D:/first", generation: 2, signal: new AbortController().signal };
    const target = { workerId: "w", workflowId: "wf", commandId: "job", index: 0, projectId: "demo", planFile: "plan.yaml" };
    const job = { ...target, lifecycleProtocol: 2, status: "running" };
    const plans = [{ id: target.workflowId, projectId: target.projectId, planFile: target.planFile, jobs: [job] }];
    const host = {
        captureProjectContext: () => ({ ...owner }),
        projectContextIsCurrent: c => c.root === owner.root && c.generation === owner.generation,
        extensionRuntimeVersionState: () => ({ reloadRequired: false }),
        enabledWorkerConfigs: () => [],
        serverPlanProgress: () => plans,
        buildState: () => ({ distributedPlans: plans }),
        taskLogWindows: new Map([["old", "sidebar"]]),
        taskLogRequests: new Map([["current", 4]]),
        experimentLogWindows: new Map(),
        experimentLogRequests: new Map(),
        inspectTaskLogFromUi: async (params, sink) => {
            requests.push({ params, sink });
            if (sink.current()) {
                host.experimentLogWindows.set("old", "editor");
                host.experimentLogRequests.set("current", params.requestId);
            }
        },
    };
    const editor = new entry.ExperimentEditor(host, context, s => s.replaceAll("private", "redacted"));
    const message = command => ({ command, root: owner.root, projectGeneration: owner.generation, requestId: "a", target });
    async function open() {
        editor.open();
        const panel = panels.at(-1);
        await panel.send({ command: "workbenchReady" });
        flush();
        return panel;
    }
    return { editor, panels, open, owner, flush, host, requests, commands, message, target, job };
}

test("one editor is reused and only its own document receives requested locations", async () => {
    const { editor, panels, open, owner, flush, target } = setup();
    const panel = await open();
    assert.equal(panel.options.retainContextWhenHidden, true);
    assert.deepEqual(panel.options.localResourceRoots, []);
    editor.open(target);
    flush();
    assert.equal(panels.length, 1);
    assert.equal(panel.reveals, 1);
    assert.deepEqual(panel.messages.at(-1), { type: "experimentCodexLocate", target, root: owner.root, projectGeneration: owner.generation });
    editor.open(target);
    owner.generation++;
    flush();
    assert.equal(panel.messages.filter(m => m.type === "experimentCodexLocate").length, 1);
    editor.dispose();
});

test("editor logs are isolated from the sidebar and replies are redacted before posting", async () => {
    const { open, host, message, requests, editor } = setup();
    const panel = await open();
    await panel.send(message("experimentLog"));
    assert.equal(requests.length, 1);
    const { params, sink } = requests[0];
    assert.deepEqual(params, { workerId: "w", workflowId: "wf", commandId: "job", index: 0, action: "open", lines: 100, requestId: "a" });
    assert.equal(host.experimentLogWindows.get("old"), "editor");
    assert.equal(host.experimentLogRequests.get("current"), "a");
    await sink.webview.postMessage({ type: "taskLogInspectionResult", requestId: "a", result: { recent: { lines: ["private", "正常"] } } });
    assert.deepEqual(panel.messages.at(-1).result.recent.lines, ["redacted", "正常"]);
    panel.dispose();
    assert.equal(host.experimentLogWindows.size, 0);
    assert.equal(host.experimentLogRequests.size, 0);
    assert.equal(host.taskLogWindows.get("old"), "sidebar");
    assert.equal(host.taskLogRequests.get("current"), 4);
    editor.dispose();
});

test("editor refresh reuses only its current log request and redacts the projected progress sample", async () => {
    const { host, open, flush, job, owner, editor } = setup();
    const panel = await open();
    const request = Symbol("read");
    const key = JSON.stringify([owner.root, owner.generation, job.workerId, job.workflowId, job.commandId, job.index]);
    host.experimentLogWindows.set(key, { ...job, request, readAt: Date.now(), text: "private", displayStart: 0, displayEnd: 1 });
    host.experimentLogRequests.set(key, request);
    const current = () => {
        editor.schedule();
        flush();
        return panel.messages.at(-1).state.distributedPlans[0].jobs[0].logTail;
    };
    assert.equal(current(), "redacted");
    host.experimentLogRequests.set(key, Symbol("retry"));
    assert.equal(current(), undefined);
    assert.equal(job.logTail, undefined);
    editor.dispose();
});

test("a late log reply cannot cross project generations or be routed into a reopened panel", async () => {
    const { open, message, requests, owner, editor, flush, host } = setup();
    const first = await open();
    const stale = message("experimentLog");
    await first.send(stale);
    owner.generation++;
    await first.send(stale);
    flush();
    assert.equal(requests.length, 1);
    assert.equal(host.experimentLogWindows.size, 0);
    const old = requests[0].sink;
    assert.equal(old.current(), false);
    await old.webview.postMessage({ type: "taskLogInspectionResult", message: "old project" });
    await first.send(message("experimentLog"));
    const next = requests[1].sink;
    assert.equal(next.current(), true);
    first.dispose();
    const second = await open();
    assert.equal(next.current(), false);
    await next.webview.postMessage({ type: "taskLogInspectionResult", message: "old panel" });
    await first.send(message("experimentLog"));
    assert.equal(requests.length, 2);
    assert.equal([...first.messages, ...second.messages].some(m => m.type === "taskLogInspectionResult"), false);
    editor.dispose();
});

test("disabled, aborted, mismatched and disposed views cannot route controls or fetch logs", async () => {
    const { host, open, panels, editor, message, commands, requests, job, owner } = setup();
    const panel = await open();
    await panel.send(message("openSidebar"));
    assert.deepEqual(commands, ["simpleExperiment.openPanel"]);
    host.panelLifecycleState = "maintenance";
    await panel.send(message("openSidebar"));
    host.panelLifecycleState = "active";
    job.commandId = "different";
    await panel.send(message("experimentLog"));
    assert.match(panel.messages.at(-1).error, /身份已变化/);
    job.commandId = "job";
    owner.signal = AbortSignal.abort();
    await panel.send(message("experimentLog"));
    await panel.send(message("openSidebar"));
    editor.dispose();
    owner.signal = new AbortController().signal;
    await panel.send(message("openSidebar"));
    editor.open();
    assert.equal(panels.length, 1);
    assert.deepEqual(commands, ["simpleExperiment.openPanel"]);
    assert.deepEqual(requests, []);
});
