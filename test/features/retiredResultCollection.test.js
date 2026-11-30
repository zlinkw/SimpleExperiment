"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const ts = require("typescript"), vm = require("node:vm");
require("../_helpers/registerTsRequire");
const { ResultCollectionHost } = require("../../src/extension/ResultCollectionHost.ts");
const { progressRefreshWorkerIds } = require("../../src/features/DistributedSchedulingPolicy.ts");

test("retired result collection neither queries nor publishes automatically or manually", async () => {
  let calls = 0;
  const host = new Proxy({}, { get() { calls++; throw Error("unexpected host access"); } });
  const service = new ResultCollectionHost(host);
  service.refreshOnVisible();
  service.observe({ queryComplete: true, capabilities: { resultCollection: 1 }, tasks: [] });
  assert.equal(await service.refreshAutomatic(), undefined);
  await assert.rejects(service.update(), /RESULT_ENGINE_RETIRED/);
  assert.equal(calls, 0);
});

test("progress refresh uses execution freshness rather than log analysis", () => {
  const job = { index: 0, lifecycleProtocol: 2, command: "run", status: "completed", workerId: "w", commandId: "c", outputDir: "out" };
  const queue = { plans: [{ id: "p", projectId: "project", planFile: "p.yaml", jobs: [job] }] };
  const snapshot = { workerId: "w", queryComplete: true, fetchedAt: new Date().toISOString(),
    tasks: [{ projectId: "project", commandId: "c", observation: {} }] };
  assert.deepEqual(progressRefreshWorkerIds(queue, ["w"], [snapshot]), []);
  assert.deepEqual(progressRefreshWorkerIds(queue, ["w"], [{ ...snapshot, fetchedAt: "" }]), ["w"]);
  assert.deepEqual(progressRefreshWorkerIds(queue, ["w"], [{ ...snapshot, tasks: [] }]), ["w"]);
  assert.deepEqual(progressRefreshWorkerIds(queue, ["w"], [{ ...snapshot, error: "offline" }]), ["w"]);
});

test("old summary-based file entry rejects with the ordinary file alternative", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  assert.match(source, /case "openResultArtifact":\s*throw new Error\("科研结果摘要入口已退役；请使用“浏览任务文件”打开普通产物。"\)/);
});

test("unverified original log requires a fresh explicit file choice", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "openFullLogFromUi") method = node.getText(tree); ts.forEachChild(node, visit); }
  visit(tree); assert.ok(method);
  let answer, selected = 0, reads = 0, detail;
  const vscode = { window: { showWarningMessage: async (_title, options) => { detail = options.detail; return answer; } } };
  const Host = vm.runInNewContext(ts.transpileModule("class Host {" + method + "};Host", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, { vscode, UiCommandCancelled: Error });
  const host = new Host(), client = {};
  Object.assign(host, { client, captureProjectContext: () => ({ root: "project" }), projectContextIsCurrent: () => true,
    operationLogSource: () => ({ operationId: "op", workerId: "w", logPath: "old/run.log" }),
    openCurrentWorkerFileFromUi: async (context, chosenClient) => { selected++; assert.equal(chosenClient, client); },
    downloadMetricMemoryBatch: async () => { reads++; } });
  await host.openFullLogFromUi({});
  assert.match(detail, /历史来源未核实/); assert.match(detail, /old\/run.log/);
  assert.equal(selected, 0); assert.equal(reads, 0);
  answer = "按当前配置选择文件"; await host.openFullLogFromUi({});
  assert.equal(selected, 1); assert.equal(reads, 0);
  vscode.window.showWarningMessage = async () => { host.client = {}; return answer; };
  await assert.rejects(host.openFullLogFromUi({}), /项目或连接已变化/);
  assert.equal(selected, 1); assert.equal(reads, 0);
});

test("local log history prefers the available original text", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "operationLogSource") method = node.getText(tree); ts.forEachChild(node, visit); }
  visit(tree); assert.ok(method);
  const Host = vm.runInNewContext(ts.transpileModule("class Host {" + method + "};Host", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {});
  const host = new Host(); host.buildState = () => ({ operations: { op: { operationId: "op",
    evidence: { logTailRedacted: "[redacted]" }, logTail: "password=literal" } } });
  assert.equal(host.operationLogSource({ operationId: "op" }).tail, "password=literal");
  assert.equal(host.operationLogSource({ operationId: "op" }).tailRedacted, false);
  host.buildState = () => ({ operations: { op: { operationId: "op", logTailRedacted: "[redacted]" } } });
  assert.equal(host.operationLogSource({ operationId: "op" }).tailRedacted, true);
});
