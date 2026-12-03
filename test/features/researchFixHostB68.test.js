const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
test("batch fix review cancellation never advances any target", async () => {
  const text = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8"), tree = ts.createSourceFile("host.ts", text, ts.ScriptTarget.Latest, true); let method;
  (function walk(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "researchSelectedFixes") method = node.getText(tree); ts.forEachChild(node, walk); })(tree);
  const code = ts.transpileModule("class Host {" + method + "}; Host.prototype.researchSelectedFixes", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const sha = "a".repeat(40), binding = { branchRoot: "source", commit: sha }, op = { id: "op", sourceNodeId: "source", phase: "ready", next: 0, head: sha, plan: { target: { root: "target", commit: sha, branch: "branch" }, sources: [{ root: "source", commit: sha }] } };
  const round = { id: "round", nodes: [{ id: "base", baselineVersion: { root: "base" } }, { id: "source", baselineId: "base", codeBinding: binding }, { id: "target", name: "target", baselineId: "base", fixes: [op] }] };
  const registry = { ancestors: [{ record: { id: "ancestor", gitRoot: "base" } }], branches: [{ record: { ancestorId: "ancestor", workspaceRoot: "source" } }] }; let reviews = 0, writes = 0;
  const sandbox = { fsNode: { realpathSync: p => p }, path, DistributedPlanQueue: { canonicalProjectId: p => p }, projectStateFile: () => "state", readResearchRounds: () => ({ rounds: [round] }),
    canonicalComparablePath: p => p, readGitIdentityProbe: () => ({ commonDir: "common" }), mcpInvocation: { getStore: () => undefined }, errorMessage: e => e.message,
    ResearchFixes: { previewResearchFix: () => ({ diff: "fix" }) }, vscode: { workspace: { openTextDocument: async x => x }, window: { showTextDocument: async () => {}, showWarningMessage: async () => { reviews++; return undefined; } } } };
  const host = { captureProjectContext: () => ({ root: "root" }), projectContextIsCurrent: () => true, branchPrRepoLease: () => async (_key, fn) => { writes++; return fn(); }, branchProjectService: () => ({ verifyAll: () => registry }) };
  host.researchSelectedFixes = vm.runInNewContext(code, sandbox).bind(host);
  const result = await host.researchSelectedFixes({ action: "batchContinue", phase: "ready", roundId: "round", sourceNodeId: "source", confirm: true, targets: [{ nodeId: "target", operationId: "op" }] });
  assert.equal(result.cancelled, true); assert.equal(reviews, 1); assert.equal(writes, 0); assert.equal(op.phase, "ready");
});
