"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
let initializer;
function visit(node) {
  if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name) && node.name.text === "plans.cleanup.confirm") initializer = node.initializer.getText(tree);
  ts.forEachChild(node, visit);
}
visit(tree); assert.ok(initializer);
const compiled = ts.transpileModule(`function bind() { return ${initializer}; }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

for (const scenario of ["generation", "aborted", "request-aborted"]) test(`local API review rejects changed context: ${scenario}`, async () => {
  let release, entered, receivedGuard; const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const signal = new AbortController(), requestSignal = new AbortController(), host = { generation: 1,
    captureProjectContext() { return { generation: this.generation, signal: signal.signal }; },
    projectContextIsCurrent(owner) { return owner.generation === this.generation; },
    planCleanupHost() { return { service: { confirm: async (_params, guard) => { receivedGuard = guard; entered(); await gate; guard(); } } }; } };
  const context = { AbortSignal, UiCommandCancelled: class extends Error {} };
  vm.createContext(context); vm.runInContext(compiled, context);
  const request = context.bind.call(host)({ token: "original" }, undefined, scenario === "request-aborted" ? { signal: requestSignal.signal } : undefined);
  await Promise.race([started, request.then(() => { throw Error("review ended before guard"); })]);
  if (scenario !== "request-aborted") assert.equal(receivedGuard.signal, signal.signal);
  if (scenario === "generation") host.generation++;
  else if (scenario === "aborted") signal.abort(Error("项目已变化"));
  else { requestSignal.abort(Error("请求已取消")); assert.equal(receivedGuard.signal.aborted, true); }
  release();
  await assert.rejects(request, scenario === "request-aborted" ? /请求已取消/ : /项目已变化/);
});
