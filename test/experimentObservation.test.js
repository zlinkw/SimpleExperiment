const test = require("node:test");
const assert = require("node:assert/strict");
const { observedPlans } = require("../dist/extension/ExperimentObservation");

function fixture() {
    const root = "D:/Atlas", generation = 3, request = Symbol("read");
    const job = { workerId: "w1", commandId: "cmd", index: 0, lifecycleProtocol: 2,
        status: "running", startedAt: "2026-12-15T01:00:00Z" };
    const plan = { projectId: "Atlas", id: "one", jobs: [job] };
    const state = { workspace: { root }, planMatrixProjectGeneration: generation, distributedPlans: [plan] };
    const key = JSON.stringify([root, generation, job.workerId, plan.id, job.commandId, job.index]);
    const window = { workerId: job.workerId, commandId: job.commandId, index: job.index, projectId: plan.projectId,
        workflowId: plan.id, request, readAt: Date.parse("2026-12-15T01:01:00Z"),
        text: "not visible\r\nepoch 2/10 loss=0.8\r\nprivate\r\n", displayStart: 1, displayEnd: 3 };
    const host = { projectContextIsCurrent: ctx => ctx.root === root && ctx.generation === generation,
        experimentLogWindows: new Map([[key, window]]), experimentLogRequests: new Map([[key, request]]) };
    return { state, host, window, job, key };
}

test("only visible lines of a confirmed editor tail reach the matching running job", () => {
    const { host, state, job, window } = fixture();
    const other = { ...job, index: 1 };
    state.distributedPlans[0].jobs.push(other);
    const [projected] = observedPlans(host, state, text => text.replace("private", "[filtered]"));
    assert.deepEqual(projected.jobs[0], { ...job, logTail: "epoch 2/10 loss=0.8\n[filtered]", logReadAt: window.readAt });
    assert.equal(projected.jobs[1], other);
    assert.equal(job.logTail, undefined);
    assert.equal(window.text.includes("private"), true);
});

test("stale, ambiguous or incomplete observations do not restore a previous editor log", () => {
    const cases = [
        ({ state }) => state.workspace.root = "D:/Elsewhere",
        ({ state }) => state.planMatrixProjectGeneration++,
        ({ host, key }) => host.experimentLogRequests.set(key, Symbol("newer read")),
        ({ host }) => host.experimentLogRequests.clear(),
        ({ host }) => host.experimentLogWindows.clear(),
        ({ window }) => window.projectId = "other",
        ({ window }) => window.workerId = "w2",
        ({ window }) => window.workflowId = "other",
        ({ window }) => window.commandId = "new",
        ({ window }) => window.index = 1,
        ({ window }) => window.displayEnd = 2,
        ({ window }) => window.readAt = undefined,
        ({ window }) => window.readAt = Date.parse("2026-12-15T00:59:59Z"),
        ({ job }) => job.lifecycleProtocol = 1,
        ({ job }) => job.status = "completed",
        ({ job }) => job.statusQueryError = "offline",
        ({ job }) => job.commandId = "retry"
    ];
    for (const change of cases) {
        const input = fixture();
        change(input);
        const result = observedPlans(input.host, input.state, () => assert.fail("unexpected log access"));
        assert.equal(result[0], input.state.distributedPlans[0], change.toString());
    }
});
