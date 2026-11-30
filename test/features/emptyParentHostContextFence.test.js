"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../../src/extension/PlanCleanupHost.ts"), "utf8");
const tree = ts.createSourceFile("PlanCleanupHost.ts", source, ts.ScriptTarget.Latest, true);
let method;
function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(tree) === "openIsolatedBatchReviews") method = node.getText(tree); ts.forEachChild(node, visit); }
visit(tree); assert.ok(method);
const compiled = ts.transpileModule(`class Subject { ${method} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

test("empty-parent review retains the original project generation and signal", async () => {
  let generation = 1, receivedSignal; const abort = new AbortController();
  const sandbox = { vscode: { window: { showQuickPick: async () => ({ value: "empty" }) } },
    cleanupError: code => { throw Error(code); },
    reviewEmptyIsolationParents: async (_view, _service, guard) => { receivedSignal = guard.signal; generation++; guard(); } };
  vm.createContext(sandbox); vm.runInContext(compiled + ";globalThis.Subject=Subject", sandbox);
  const subject = new sandbox.Subject(); Object.assign(subject, { ensureOperationRecordsMigrated: async () => {}, assertWorkspace: () => {},
    host: { captureProjectContext: () => ({ generation, signal: abort.signal }), projectContextIsCurrent: owner => owner.generation === generation } });
  await assert.rejects(subject.openIsolatedBatchReviews(), /WORKSPACE_CHANGED/);
  assert.equal(receivedSignal, abort.signal); assert.equal(subject.emptyParentReviewBusy, false);
});
