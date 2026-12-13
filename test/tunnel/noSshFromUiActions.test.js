const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readSource } = require("../_helpers/sourceReader");

const root = path.resolve(__dirname, "..", "..");

test("new realtime UI snapshots use the localhost client", () => {
  const source = readSource("src/extension.ts");
  const methods = [
    ["manualGpuSnapshot", /client\.getGpu\(\)/],
    ["manualSchedulerSnapshot", /client\.getWorkerTasks\(workerId, \{ executionOnly: true \}\)/],
    ["manualSnapshot", /client\.getTraces\(\)/],
  ];
  for (const [method, clientCall] of methods) {
    const body = require("../_helpers/legacyMethod")(source, method + "(");
    assert.match(body, clientCall, method);
    assert.doesNotMatch(body, /\b(?:runSsh|execFile|spawn)\s*\(/i, method);
  }
  const panel = readSource("src/ui/PanelHtml.ts");
  assert.doesNotMatch(panel, /\b(?:direct_ssh|runSsh|execFile|spawn)\s*\(/i);
});
