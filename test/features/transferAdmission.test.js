const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

test("scheduler retains live transfer paths and permits an independent file", () => {
  const result = spawnSync(process.platform === "win32" ? "python" : "python3",
    ["-B", "-X", "utf8", path.join(__dirname, "transferAdmission.fixture.py")],
    { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message);
  assert.match(result.stdout, /scheduler transfer admission cases passed/);
});
