const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

test("Worker JSON and SSE filter GPU process fields without changing shared samples", () => {
  const result = spawnSync(process.platform === "win32" ? "python" : "python3",
    ["-B", "-X", "utf8", path.join(__dirname, "gpuProcessFields.fixture.py")],
    { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});
