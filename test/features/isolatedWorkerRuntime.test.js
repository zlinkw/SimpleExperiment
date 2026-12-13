const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("isolated Worker keeps the shared admission registry and launches project-only tmux children", () => {
  const result = spawnSync("python", ["-B", "-X", "utf8", path.join(__dirname, "isolatedWorkerRuntime.fixture.py")],
    { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});
