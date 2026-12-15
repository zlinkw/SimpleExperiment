const test = require("node:test");
const assert = require("node:assert/strict");
require("./_helpers/registerTsRequire");
const { canonicalProjectId } = require("../src/features/DistributedPlanQueue.ts");
const { experimentAction, receiveExperimentStatus } = require("../src/extension/ExperimentActions.ts");

function fixture() {
    const owner = { root: __dirname, generation: 3, signal: new AbortController().signal };
    const target = { projectId: canonicalProjectId(owner.root), commandId: "c1", workflowId: "wf", workerId: "w", index: 0, planFile: "p.yaml" };
    const job = { ...target, status: "queued", lifecycleProtocol: 2 };
    const queue = { plans: [{ id: target.workflowId, planFile: target.planFile, projectId: target.projectId, jobs: [job] }] };
    const queries = [], writes = [];
    const host = {
        captureProjectContext: () => ({ ...owner }),
        projectContextIsCurrent: x => x.generation === owner.generation && x.root === owner.root,
        loadDistributedQueue: async () => queue,
        createLocalApiMethods: () => ({ "tasks.list": async (params, _server, context) => {
            assert.equal(context.signal, owner.signal);
            queries.push(params);
            return { projectId: job.projectId, jobLifecycle: [job] };
        } }),
        handleMessage: async msg => {
            writes.push(msg);
            assert.equal(receiveExperimentStatus(host, msg.clientActionId, "completed", "other", "wrong"), false);
            assert.equal(receiveExperimentStatus(host, msg.clientActionId, "running", msg.command, "starting"), true);
            assert.equal(receiveExperimentStatus(host, msg.clientActionId, "cancelled", msg.command, "本人已取消"), true);
        }
    };
    const window = { showWarningMessage: async () => "停止任务" };
    const run = async (action, overrides = {}) => {
        const replies = [];
        await experimentAction(host, { command: "experimentAction", action, root: owner.root, target, requestId: "a",
            projectGeneration: owner.generation, ...overrides }, { window }, data => replies.push(data));
        assert.equal(replies.length, 1);
        assert.equal(replies[0].type, "experimentActionResult");
        assert.equal(replies[0].requestId, "a");
        return replies[0];
    };
    return { host, job, owner, queue, queries, writes, target, run, window };
}

test("stop requires a native decision and rechecks exact identity and state after review", async () => {
    const { window, job, run, writes } = fixture();
    window.showWarningMessage = async (_title, options) => {
        assert.equal(options.modal, true);
        assert.match(options.detail, /Worker w\n命令 c1/);
        return undefined;
    };
    assert.match((await run("stop", { confirm: true })).message, /已取消/);
    window.showWarningMessage = async () => { job.commandId = "other"; return "停止任务"; };
    assert.equal((await run("stop")).error, true);
    job.commandId = "c1";
    window.showWarningMessage = async () => { job.status = "completed"; return "停止任务"; };
    assert.equal((await run("stop")).error, true);
    assert.deepEqual(writes, []);
});

test("editor check reads only the designated task, rejects identity drift", async () => {
    const { job, queries, writes, run } = fixture();
    assert.match((await run("check")).message, /queued/);
    assert.deepEqual(queries, [{ workerId: "w", workflowId: "wf", commandId: "c1", jobIndex: 0, includeEvidence: true, requireComplete: true }]);
    job.workerId = "other";
    assert.equal((await run("check")).error, true);
    assert.deepEqual(writes, []);
});

test("editor preserves native action handlers, cancellation receipts and exact transfer identities", async () => {
    const { run, job, host, writes } = fixture();
    for (const action of ["stop", "transfer", "retry"]) {
        if (action === "retry") job.status = "failed";
        const response = await run(action, { confirm: true, rerunCompleted: true, operationId: "unrelated" });
        assert.equal(response.message, "本人已取消");
        assert.equal(response.error, undefined);
        const row = writes.at(-1);
        assert.equal(row.commandId, "c1");
        assert.equal(row.planId, "wf");
        assert.equal(row.workerId, "w");
        assert.equal(row.jobIndex, 0);
        assert.equal(row.confirm, undefined);
        assert.equal(row.operationId, undefined);
        assert.equal(row.rerunCompleted, undefined);
        assert.equal(receiveExperimentStatus(host, row.clientActionId, "completed", row.command, "late"), false);
    }
    assert.deepEqual(writes.map(x => x.command), ["stopExperiment", "reassignWorkerTask", "retryDistributedJob"]);
    assert.equal(writes[1].experimentIndex, 0);
    assert.equal(writes[1].runKey, "c1");
    assert.equal(writes[1].taskStatus, "queued");
});

test("stale, ambiguous, legacy and ineligible tasks stay out of the mutation path", async () => {
    const { job, run, queue, writes, target, host } = fixture();
    assert.equal((await run("stop", { root: "another" })).error, true);
    assert.equal((await run("stop", { projectGeneration: 1 })).error, true);
    assert.equal((await run("stop", { target: { ...target, commandId: "other" } })).error, true);
    assert.equal((await run("stop", { target: { ...target, projectId: "other" } })).error, true);
    assert.equal((await run("retry")).error, true);
    job.status = "running";
    assert.equal((await run("transfer")).error, true);
    job.lifecycleProtocol = 1;
    assert.equal((await run("stop")).error, true);
    job.lifecycleProtocol = 2;
    queue.plans[0].jobs.push({ ...job });
    assert.equal((await run("stop")).error, true);
    queue.plans[0].jobs.pop();
    host.distributedQueueStorageDiagnostics = { status: "stale" };
    assert.equal((await run("stop")).error, true);
    assert.deepEqual(writes, []);
});

test("editor retains terminal receipt status, native index and Worker without accepting a caller's attempt", async () => {
    const { host, job, run, target } = fixture();
    job.index = target.index = 4;
    job.attempt = 3;
    for (const [action, status, text] of [
        ["stop", "completed", "completed"], ["transfer", "unknown", "来源待核对"],
        ["retry", "submitted", "已提交到目标 Worker"], ["retry", "failed", "未派发"]
    ]) {
        job.status = action === "retry" ? "failed" : "queued";
        host.handleMessage = async msg => {
            assert.equal(msg.jobIndex, 4);
            assert.equal(msg.workerId, target.workerId);
            assert.equal(msg.commandId, target.commandId);
            assert.equal(msg.attempt, undefined);
            if (action === "transfer") assert.equal(msg.experimentIndex, 4);
            receiveExperimentStatus(host, msg.clientActionId, status, msg.command, text);
            receiveExperimentStatus(host, msg.clientActionId, "completed", msg.command, "late");
        };
        const response = await run(action, { target: { ...target, attempt: 99 } });
        assert.equal(response.status, status);
        assert.equal(response.message, action === "stop" ? "已确认停止原任务。" : text);
        assert.equal(!!response.error, ["unknown", "failed"].includes(status));
    }
});

test("project switch during selection cancels the request; a missing receipt is never retried", async () => {
    const { host, run, owner, queue, writes } = fixture();
    host.loadDistributedQueue = async () => { owner.generation++; return queue; };
    assert.equal((await run("stop")).error, true);
    assert.deepEqual(writes, []);
    host.loadDistributedQueue = async () => queue;
    host.handleMessage = async m => { writes.push(m); };
    const result = await run("stop");
    assert.equal(result.error, true);
    assert.match(result.message, /未收到最终操作回执/);
    assert.equal(writes.length, 1);
});
