const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const path = require("node:path");
const { createExperimentPlans, experimentPlanProjection, experimentPlanMessage } = require("../dist/ui/ExperimentPlans");

const file = "experiments/plans/one.yaml";
const archived = "experiments/plans/_archived/p1/plan.yaml";
const results = "experiments/plans/_archived/p1/results.json";
const root = "D:/Atlas";
function fixture() {
    const job = { index: 0, workerId: "a", gpuId: 0, commandId: "cmd", status: "running",
        outputDir: "out/run", dispatchAcknowledgedAt: "09:00", resultState: "missing",
        latestArtifactSync: { state: "partial", scopes: ["out/run"], error: "目标未就绪" } };
    const plan = { id: "run", planFile: file, revision: "r1", projectId: "Atlas", jobs: [job,
        { index: 1, status: "pending", localQueueOnly: true, case: "hold" },
        { index: 2, status: "pending", case: "new" }, { index: 3, status: "dispatching", commandId: "sending" }] };
    const state = { workspace: { root }, projectGeneration: 1, distributedPlans: [plan],
        setup: { workerTunnels: [{ id: "a" }, { id: "b" }, { id: "off", enabled: false }] },
        codeSync: { fingerprint: "now", workers: "已比对" }, workerProbes: { a: { status: "ok", error: "token=private" } },
        planArtifactSyncStatuses: { run: { runId: "run", revision: "r1", status: "partial", pendingWorkerIds: ["b"] } } };
    const host = { localPlanMetadata: {
        plans: [{ file, revision: "r1", planContractOk: true, declaredOutputs: ["out/run/result.csv"], text: "private" }],
        archivedPlans: [{ archivedFile: archived, originalFile: file, archiveResultSelectionFile: results,
            archiveResultSelectionIncludedCount: 3, archiveResultSelectionTotalCount: 4 }] },
        lastCodeSyncState: { workerVersions: {
            a: { fingerprint: "now", files: ["unchanged.py"], changedFiles: ["a<1>.py"], codeSyncProofId: "private" },
            b: { fingerprint: "old", changedFiles: ["other.py"] }, off: { fingerprint: "now", changedFiles: ["off.py"] }
        } },
        captureProjectContext: () => ({ root, generation: 1 }), projectContextIsCurrent: () => true };
    const row = { ...job, planId: "run", planFile: file, projectId: "Atlas" };
    return { host, state, row, job };
}

test("PLAN only projects the current code delta and separates dispatch, evidence, mirrors and archives", () => {
    const { host, state, row, job } = fixture();
    const ui = vm.runInNewContext("(" + createExperimentPlans.toString() + ")()") ;
    const projected = experimentPlanProjection(host, state);
    assert.doesNotMatch(JSON.stringify(projected), /private|unchanged\.py|other\.py|off\.py/);
    const render = () => ui.render({ ...state, ...projected }, row);
    const html = render();
    assert.match(html, /打开正式 PLAN/);
    assert.match(html, /目标 GPU.*a · 0/);
    assert.match(html, /a&lt;1&gt;\.py/);
    assert.match(html, /未派发任务 · 2/);
    assert.match(html, /远端已接收 1 · 等待回执 1/);
    assert.match(html, /本机暂停/);
    assert.match(html, /尚未提交/);
    assert.match(html, /缺失/);
    assert.match(html, /out\/run\/result\.csv/);
    assert.match(html, /目标未就绪/);
    assert.match(html, /待同步/);
    assert.match(html, /纳入 3\/4/);
    assert.match(ui.render({ ...state, ...projected }, null), /历史结果/);
    job.resultState = "unverified";
    assert.doesNotMatch(render(), /已确认可用/);
    job.verifiedCompletionValid = true;
    assert.match(render(), /已确认可用/);
    row.projectId = "Other";
    assert.doesNotMatch(render(), /已确认可用|目标未就绪|远端已接收 1/);
});

test("PLAN opens only registered files for the current workspace via the existing opener", async () => {
    const { host } = fixture();
    const opened = [], replies = [];
    host.openWorkspaceFileForProjectContext = async target => { opened.push(target); return true; };
    const editor = { document: { uri: { fsPath: path.resolve(root, file) }, getText: () => "name: x\ncommand: train",
        positionAt: at => at }, revealRange(range) { this.at = range.start; } };
    const vscode = { window: { activeTextEditor: editor }, Selection: class { constructor(start) { this.start = start; } } };
    const invoke = fields => experimentPlanMessage(host,
        { command: "experimentPlan", root, projectGeneration: 1, action: "open", file, ...fields }, vscode, reply => replies.push(reply));
    await invoke({ command: "runPlan" });
    await invoke({ root: "D:/Other" });
    await invoke({ projectGeneration: 0 });
    await invoke({ action: "restore" });
    await invoke({ file: "private.yaml" });
    assert.equal(opened.length, 0);
    await invoke({});
    assert.equal(editor.at, undefined);
    await invoke({ action: "archive", file: archived });
    await invoke({ action: "results", file: archived });
    assert.deepEqual(opened, [file, archived, results]);
    host.localPlanMetadata.archivedPlans[0].archiveResultSelectionFile = "experiments/plans/_archived/p1/../other";
    await invoke({ action: "results", file: archived });
    assert.equal(opened.length, 3);
    assert.equal(replies.at(-1).error, true);
    const count = replies.length;
    host.openWorkspaceFileForProjectContext = async () => { host.projectContextIsCurrent = () => false; return true; };
    await invoke({});
    assert.equal(replies.length, count);
});

test("opening a PLAN preserves the editor position when the request cannot identify a task's command", async () => {
    const { host } = fixture();
    const opened = [];
    const replies = [];
    host.openWorkspaceFileForProjectContext = async target => { opened.push(target); return true; };
    const selection = { start: 42 };
    const inputs = [
        "name: x\n",
        "name: x\ncommand: train\n",
        "name: x\ncommand: unrelated\ncommand: selected\n"
    ];
    for (const source of inputs) {
        const editor = { selection, document: { uri: { fsPath: path.resolve(root, file) }, getText: () => source,
            positionAt: at => at }, revealRange() { assert.fail("Unverified source location must not be revealed"); } };
        const vscode = { window: { activeTextEditor: editor }, Selection: class { constructor(start) { this.start = start; } } };
        await experimentPlanMessage(host, { command: "experimentPlan", root, projectGeneration: 1, action: "open", file },
            vscode, reply => replies.push(reply));
        assert.equal(editor.selection, selection);
    }
    assert.deepEqual(opened, inputs.map(() => file));
    assert.deepEqual(replies.map(reply => reply.message), inputs.map(() => "已打开正式 PLAN。"));
});

test("PLAN click carries the rendered scope and never trusts a result path from the browser", () => {
    const sent = [];
    let click;
    const ui = vm.runInNewContext("(" + createExperimentPlans.toString() + ")()", {
        document: { addEventListener(name, listener) { if (name === "click") click = listener; } }
    });
    ui.bind({ post: message => sent.push({ ...message }) });
    click({ target: { closest: () => ({ dataset: { planAction: "results", planFile: archived },
        closest: () => ({ dataset: { planRoot: root, planGeneration: "1" } }) }) } });
    assert.deepEqual(sent, [{ command: "experimentPlan", action: "results", file: archived, root, projectGeneration: 1 }]);
});
