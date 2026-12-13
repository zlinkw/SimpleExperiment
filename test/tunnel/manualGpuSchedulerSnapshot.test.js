const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readSource } = require("../_helpers/sourceReader");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "..", "..");

function snapshotMethods(messages) {
  const source = fs.readFileSync(path.join(root, "src/extension/legacy.ts"), "utf8");
  const ast = ts.createSourceFile("host.ts", source, ts.ScriptTarget.Latest, true);
  const methods = new Map();
  const visit = node => {
    if (ts.isMethodDeclaration(node) && ["manualGpuSnapshot", "manualSchedulerSnapshot"].includes(node.name.getText(ast)))
      methods.set(node.name.getText(ast), node.getText(ast));
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.equal(methods.size, 2);
  const code = ts.transpileModule(`class Host { ${[...methods.values()].join("\n")} }; Host.prototype`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code, { vscode: { window: { showInformationMessage: message => messages.push(message) } }, errorMessage: error => error.message,
    workspaceRoot: () => "/test-project", WorkerProgressQuery: { executionProgressSnapshot: live => live } });
}

test("offline GPU and scheduler refreshes explain that no live query was made", async () => {
  const messages = [], methods = snapshotMethods(messages), calls = [];
  const host = { projectContextGeneration: 1, client: { getGpu: () => calls.push("gpu"), getScheduler: () => calls.push("scheduler") },
    effectiveConnectionMode: () => "offline_import", lastError: "existing", postState: () => calls.push("post") };
  await assert.rejects(methods.manualGpuSnapshot.call(host), /离线模式.*GPU/);
  await assert.rejects(methods.manualSchedulerSnapshot.call(host), /离线模式.*调度/);
  assert.deepEqual(calls, []);
  assert.equal(host.lastError, "existing");
  assert.deepEqual(messages, []);
});

test("online snapshots retain success, failure, and project-switch handling", async () => {
  const messages = [], methods = snapshotMethods(messages);
  for (const [name, api] of [["manualGpuSnapshot", "getGpu"], ["manualSchedulerSnapshot", "getWorkerTasks"]]) {
    const calls = [];
    const host = { projectContextGeneration: 1, effectiveConnectionMode: () => "realtime", lastError: "old",
      client: { [api]: async () => { calls.push(api); return { executionOnly: true, queryComplete: true, capabilities: { taskLifecycle: 2 } }; } },
      workerActionTargets: () => [{ id: "worker" }], cachedWorkerTaskSnapshot: () => undefined, storeWorkerTaskSnapshot: () => {},
      pushLocalWorkerAvailability: async () => calls.push("availability"), postState: () => calls.push("post") };
    await methods[name].call(host);
    assert.equal(host.lastError, undefined);
    assert.deepEqual(calls, api === "getGpu" ? [api, "availability", "post"] : [api, "post"]);
    host.client[api] = async () => { throw Error("live failure"); };
    await assert.rejects(methods[name].call(host), /live failure/);
    assert.equal(host.lastError, "live failure");
    const before = calls.length;
    host.client[api] = async () => { host.projectContextGeneration++; };
    await methods[name].call(host);
    assert.equal(calls.length, before);
  }
  assert.deepEqual(messages, []);
});

test("manual ui snapshots call tunnel client APIs", () => {
  const source = readSource("src/extension.ts");
  assert.match(source, /case "manualGpuSnapshot":[\s\S]+manualGpuSnapshot/);
  assert.match(source, /case "manualSchedulerSnapshot":[\s\S]+manualSchedulerSnapshot/);
  assert.doesNotMatch(source, /manualTracesSnapshot/);
  assert.match(source, /await client\.getGpu\(\)/);
  assert.match(source, /await client\.getWorkerTasks\(workerId, \{ executionOnly: true \}\)/);
  assert.match(require("../_helpers/legacyMethod")(source, "manualSnapshot("), /client\.getTraces\(\)/);
});

test("manual ui snapshots bind completion to the initiating client", () => {
  const source = readSource("src/extension.ts");
  for (const method of ["manualGpuSnapshot", "manualSchedulerSnapshot"]) {
    const body = require("../_helpers/legacyMethod")(source, method + "(");
    assert.match(body, /const client = this\.client/, method);
    assert.ok([...body.matchAll(/client !== this\.client/g)].length >= 2, method);
    assert.match(body, /client === this\.client/, method);
  }
});

test("select log run key updates selection and refreshes live output", () => {
  const source = readSource("src/extension.ts");
  assert.match(source, /case "selectLogRunKey":/);
  assert.match(source, /this\.selectedLogRunKey = stringField/);
  assert.match(source, /fetchSelectedLiveOutput\(this\.selectedLogRunKey/);
});
