const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("../_helpers/registerTsRequire");
const { taskLifecycle } = require("../../src/features/TaskLifecycle.ts");

test("machine admission observes other projects and excludes concurrent admission", () => {
  const result = spawnSync("python", ["-B", "-X", "utf8", path.join(__dirname, "sharedGpuAdmission.fixture.py"),
    path.join(__dirname, "../../src/runtime/TmuxTaskLifecycle.ts"), path.join(__dirname, "../../src/runtime/GpuMemoryBudget.ts")],
    { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});

test("a queued job shows a real admission lock error without becoming completed", () => {
  const observedAt = new Date().toISOString();
  const observation = { commandId: "cmd", projectId: "p", workerId: "w", lifecycleProtocol: 2,
    executionContract: "declared-command-v1", observedAt, tmux: { windowId: "@3", paneId: "%3", dead: false,
      phase: "queued", admissionError: "GPU_ADMISSION_LOCK_FAILED: permission denied" } };
  const state = taskLifecycle(observation);
  assert.equal(state.status, "queued"); assert.match(state.message, /GPU_ADMISSION_LOCK_FAILED/);
  const queue = require("../../src/features/DistributedPlanQueue.ts");
  const existing = { schemaVersion: 1, plans: [{ id: "run", projectId: "p", jobs: [{ index: 0, commandId: "cmd",
    workerId: "w", lifecycleProtocol: 2, status: "queued", command: "run", outputDir: "work/out" }] }] };
  const merged = queue.mergeDurableWorkerSnapshots(existing, [{ workerId: "w", fetchedAt: observedAt, generatedAt: observedAt,
    capabilities: { taskLifecycle: 2 }, tasks: [{ commandId: "cmd", projectId: "p", observation }] }], "p");
  assert.match(merged.plans[0].jobs[0].blockReason, /GPU_ADMISSION_LOCK_FAILED/);
});
