"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const status = require("../../src/features/PlanArtifactSyncStatus.ts");
const { jobArtifactScopes, latestJobSyncKey } = require("../../src/features/LatestJobArtifacts.ts");
const { completionIdentity } = require("../../src/features/VerifiedCompletion.ts");

test("generic task receipts bind selected declared outputs and invalidate when the declaration changes", () => {
  const targets = [{ id: "a", host: "fake", remotePath: "/p" }, { id: "b", host: "fake2", remotePath: "/p" }];
  const plan = { id: "run", projectId: "project", planFile: "p.yaml", revision: "r", executionMode: "train", enqueuedAt: "2026-01-01T00:00:00Z" };
  const job = { index: 0, lifecycleProtocol: 2, command: "python task.py", status: "completed", workerId: "a", commandId: "cmd",
    globalJobId: "run:0", outputDir: "work/main", outputs: ["extras"], collectionResultCsv: "out/result.csv" };
  plan.jobs = [job];
  job.verifiedCompletion = { schemaVersion: 1, exitCode: 0, verifiedAt: "2026-01-02T00:00:00Z", identity: completionIdentity(plan, job) };
  function receipt(selected) {
    const scopes = jobArtifactScopes({ ...job, executionMode: plan.executionMode }, selected);
    job.latestArtifactSync = { state: "synced", scopes, key: latestJobSyncKey(plan, job, scopes, targets),
      checkedAt: "2026-01-02T00:00:00Z", workerIds: ["a", "b"], artifactDigest: status.jobArtifactSyncDigest(job) };
  }
  receipt(["work/main", "out/result.csv"]);
  assert.equal(status.confirmedPlanArtifactSync(plan, targets, ["work/main", "out/result.csv"]).status, "synced");
  receipt(["work/main", "extras"]);
  assert.equal(status.confirmedPlanArtifactSync(plan, targets, ["work/main", "extras"]).status, "synced");
  receipt(["."]);
  assert.equal(status.confirmedPlanArtifactSync(plan, targets, ["."]).status, "synced");
  const originalKey = status.planArtifactSyncCheckKey([plan], ["a", "b"], ["a", "b"]);
  job.outputs = ["extras", "new-output"];
  assert.notEqual(status.planArtifactSyncCheckKey([plan], ["a", "b"], ["a", "b"]), originalKey);
  assert.equal(status.confirmedPlanArtifactSync(plan, targets, ["."]), undefined);
  job.outputs = ["extras"];
  assert.equal(status.assessPlanArtifactSync(plan, ["a", "b"], new Map(), []).status, "unknown");
  const second = { ...job, index: 1, commandId: "cmd2", globalJobId: "run:1", outputDir: "work/second" };
  plan.jobs.push(second);
  assert.equal(status.latestCompletePlansForSyncCheck({ plans: [plan] }).length, 1);
  assert.equal(status.latestCompletePlansForSyncCheck({ plans: [plan] }, [{ file: "p.yaml", revision: "r",
    cases: ["legacy"], seeds: [1, 2, 3] }]).length, 1);
});
