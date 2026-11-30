const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { summarizePlanStatuses } = require("../../src/features/PanelPlanStatusSummary.ts");
const { completionIdentity } = require("../../src/features/VerifiedCompletion.ts");

test("protocol 2 plan counts require verified output completion", () => {
  const plan = { id: "p", projectId: "project", planFile: "p.yaml", jobs: [
    { index: 0, lifecycleProtocol: 2, command: "run", status: "completed", completionState: "unverified" },
    { index: 1, lifecycleProtocol: 2, command: "run", workerId: "w", commandId: "c", outputDir: "out", status: "completed", completionState: "verified" },
    { index: 2, status: "completed", completionState: "verified" },
    { index: 3, lifecycleProtocol: 2, command: "run", workerId: "w", commandId: "other", outputDir: "out2", status: "completed", completionState: "verified" },
  ] };
  plan.jobs[1].verifiedCompletion = { schemaVersion: 1, identity: completionIdentity(plan, plan.jobs[1]), verifiedAt: "2026-01-01T00:00:00Z", exitCode: 0 };
  const [summary] = summarizePlanStatuses({ plans: [{ file: "p.yaml", jobCount: 4 }], distributedPlans: [plan], topologyMode: "worker_pool" });
  assert.equal(summary.completedCount, 1);
  plan.jobs[1].commandId = "different";
  assert.equal(summarizePlanStatuses({ plans: [{ file: "p.yaml", jobCount: 4 }], distributedPlans: [plan] })[0].completedCount, 0);
});
