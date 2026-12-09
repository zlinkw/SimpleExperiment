const test = require("node:test"), assert = require("node:assert/strict");
const path = require("node:path"), { spawnSync } = require("node:child_process");
require("../_helpers/registerTsRequire");
test("ordinary long project identity retains launch proofs in verified multipart storage", () => {
  const proc = spawnSync(process.platform === "win32" ? "python" : "python3", ["-B", "-X", "utf8",
    path.join(__dirname, "declaredOutputObservation.fixture.py"), path.join(__dirname, "../../src/runtime/TmuxTaskLifecycle.ts"), "--multipart-identity"],
  { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  assert.match(proc.stdout, /multipart identity cases passed/);
});
test("native task and scheduler publish canonical root before activity", () => {
  const proc = spawnSync(process.platform === "win32" ? "python" : "python3", ["-B", "-X", "utf8",
    path.join(__dirname, "declaredOutputObservation.fixture.py"), path.join(__dirname, "../../src/runtime/TmuxTaskLifecycle.ts"), "--root-publication"],
  { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  assert.match(proc.stdout, /root publication cases passed/);
});
test("Worker checks declared output identity independently of the task window", () => {
  const proc = spawnSync(process.platform === "win32" ? "python" : "python3", ["-B", "-X", "utf8",
    path.join(__dirname, "declaredOutputObservation.fixture.py"), path.join(__dirname, "../../src/runtime/TmuxTaskLifecycle.ts"),
    path.join(__dirname, "../../src/clusterAgentRuntime.legacy.ts")],
  { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  const observed = JSON.parse(proc.stdout);
  const { taskLifecycle } = require("../../src/features/TaskLifecycle.ts");
  const state = taskLifecycle({ ...observed, observedManagedWindow: true, tmux: { windowId: "@1", paneId: "%1", dead: true, exitCode: 0 } });
  assert.equal(state.result, "complete");
  assert.equal(state.completionState, "verified");
});
