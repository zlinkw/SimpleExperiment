const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
function method(host, state, approved, bindings) {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8"), tree = ts.createSourceFile("host.ts", source, ts.ScriptTarget.Latest, true); let body;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === "prepareResearchNodes") body = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule("class Host {" + body + "};Host.prototype.prepareResearchNodes", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code, { fsNode: { realpathSync: p => p }, path, DistributedPlanQueue: { canonicalProjectId: p => p }, projectStateFile: () => "state", readResearchRounds: () => state,
    canonicalComparablePath: p => p, initializeCreatedBranchConnections: async () => {}, readResearchExecutionIdentity: () => ({ headCommit: "a".repeat(40), dirty: false }), verifyResearchCodeBinding: () => {},
    mcpInvocation: { getStore: () => undefined }, errorMessage: e => e.message, vscode: { window: { showWarningMessage: async () => { approved.count++; return approved.accept ? "确认准备" : undefined; } } } }).bind(host);
}
test("batch prepares existing nodes under one review and reports unready/missing separately", async () => {
  const base = { id: "base", baselineVersion: { root: "root", commit: "a".repeat(40) } }, one = { id: "one", name: "one", kind: "innovation", baselineId: "base", sources: [] }, two = { id: "two", name: "two", kind: "innovation", baselineId: "base", sources: [] };
  const state = { rounds: [{ id: "round", nodes: [base, one, two] }] }, approved = { count: 0, accept: true }, bindings = [], connections = [];
  const registry = { ancestors: [{ record: { id: "ancestor", gitRoot: "root" } }], branches: ["one", "two"].map(id => ({ record: { id, ancestorId: "ancestor", workspaceRoot: id, source: id === "one" ? "created-worktree" : "registered" } })) };
  const host = { captureProjectContext: () => ({ root: "root" }), projectContextIsCurrent: () => true, branchProjectService: () => ({ verifyAll: () => registry }),
    initializeBranchConnections: async (...args) => connections.push(args),
    bindResearchNodeCode: async (params, batchReviewed) => { bindings.push({ ...params, batchReviewed }); return { binding: { commit: "a".repeat(40) } }; }, scheduleBranchProjectsVerify: () => {}, refreshUnifiedDispatchPolicyAfterRegistryChange: () => {} };
  const prepare = method(host, state, approved, bindings), args = { roundId: "round", items: [{ nodeId: "one", branchRoot: "one", ready: true }, { nodeId: "two", branchRoot: "two" }, { nodeId: "missing", branchRoot: "missing" }] };
  const result = await prepare(args); assert.equal(approved.count, 1); assert.equal(bindings.length, 1); assert.equal(bindings[0].batchReviewed, true);
  assert.equal(result.results.find(row => row.nodeId === "one").status, "ready"); assert.equal(result.results.find(row => row.nodeId === "two").status, "pending"); assert.equal(result.results.find(row => row.nodeId === "missing").status, "missing");
  assert.deepEqual(connections, [["root", "one", "one"]]);
  approved.accept = false; const cancelled = await prepare(args); assert.equal(bindings.length, 1); assert.equal(cancelled.results.find(row => row.nodeId === "one").status, "cancelled");
  assert.equal(connections.length, 1, "cancelled preparation does not change connection settings");
});

test("batch creates only requested workspaces after the shared review", async () => {
  const base = { id: "base", baselineVersion: { root: "root", commit: "a".repeat(40) } }, nodes = ["A", "B"].map(id => ({ id, name: id, kind: "innovation", baselineId: "base", sources: [] }));
  const state = { rounds: [{ id: "round", nodes: [base, ...nodes] }] }, approved = { count: 0, accept: true }, writes = [];
  const registry = { ancestors: [{ record: { id: "ancestor", gitRoot: "root" } }], branches: [] }, service = {
    verifyAll: () => registry,
    previewCreateBranch: input => ({ targetPath: path.join(input.targetParentDir, input.branch), baseCommit: input.baseCommit, ancestorRoot: "root", digest: "preview:" + input.branch }),
    confirmCreateBranch: async input => { writes.push(input); return { record: { id: input.branch, workspaceRoot: path.join(input.targetParentDir, input.branch) } }; },
  };
  const host = { context: {}, captureProjectContext: () => ({ root: "root" }), projectContextIsCurrent: () => true, branchProjectService: () => service,
    withUnifiedAdmissionLease: async (_label, fn) => fn(), validateBranchConnections: () => {}, initializeBranchConnections: async () => {}, scheduleBranchProjectsVerify: () => {}, refreshUnifiedDispatchPolicyAfterRegistryChange: () => {} };
  const prepare = method(host, state, approved, []), result = await prepare({ roundId: "round", items: nodes.map(node => ({ nodeId: node.id, branch: node.id, parentDir: "folder" })) });
  assert.equal(approved.count, 1); assert.equal(writes.length, 2); assert.deepEqual(writes.map(row => row.confirmDigest), ["preview:A", "preview:B"]);
  assert.equal(result.results.every(row => row.status === "pending"), true);
  host.validateBranchConnections = () => { throw Error('PROJECT_BRANCH_BINDING_INVALID'); };
  const rejected = await prepare({ roundId: "round", items: nodes.map(node => ({ nodeId: node.id, branch: node.id, parentDir: "folder" })) });
  assert.equal(writes.length, 2); assert.equal(rejected.results.every(row => row.status === 'error'), true);
});
