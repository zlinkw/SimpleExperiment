const test = require("node:test"), assert = require("node:assert/strict");
const path = require("node:path"), { spawnSync } = require("node:child_process");

test("manifest facts do not replace an unknown tmux exit", () => {
  const result = spawnSync(process.platform === "win32" ? "python" : "python3", ["-B", "-X", "utf8",
    path.join(__dirname, "taskManifestEvidence.fixture.py"), path.join(__dirname, "../../src/runtime/TmuxTaskLifecycle.ts")],
  { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const item = JSON.parse(result.stdout).find(row => row.name === "manifest-exit-only");
  assert.equal(item.observation.tmux.exitCode, null);
  assert.equal(item.expected.status, "unknown");
});
