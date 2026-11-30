"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const source = fs.readFileSync(path.resolve(__dirname, "../../src/project/BranchReferenceRemoval.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const oid = "a".repeat(40), base = "b".repeat(40);

function fixture() {
  const calls = [], missing = Object.assign(new Error("missing"), { code: "ENOENT" });
  let local = oid, remote = oid, unknown = false;
  const git = async args => {
    calls.push(["git", ...args]);
    if (args[0] === "check-ref-format") return { code: 0, stdout: Buffer.alloc(0) };
    if (args[0] === "symbolic-ref") return { code: 1, stdout: Buffer.alloc(0) };
    if (args[0] === "rev-parse" && args.includes("--git-common-dir")) return { code: 0, stdout: Buffer.from("/repo/.git\n") };
    if (args[0] === "rev-parse" && args.includes("refs/heads/feature")) return { code: local ? 0 : 1, stdout: Buffer.from(local || "") };
    if (args[0] === "rev-parse") return { code: 0, stdout: Buffer.from(base) };
    if (args[0] === "for-each-ref") return { code: 0, stdout: Buffer.from("refs/remotes/origin/main") };
    if (args[0] === "merge-base") return { code: 0, stdout: Buffer.alloc(0) };
    if (args[0] === "remote") return { code: 0, stdout: Buffer.from("https://github.com/owner/repo.git") };
    if (args[0] === "update-ref") { local = null; return { code: 0, stdout: Buffer.alloc(0) }; }
    throw Error("unexpected git " + args.join(" "));
  };
  const gh = async (_args, _cwd, stdin) => {
    const request = JSON.parse(stdin); calls.push(["gh", request]);
    if (request.query.startsWith("mutation")) {
      if (unknown) throw Error("connection lost");
      remote = null;
      return { code: 0, stdout: Buffer.from(JSON.stringify({ data: { updateRefs: { clientMutationId: request.variables.input.clientMutationId } } })) };
    }
    return { code: 0, stdout: Buffer.from(JSON.stringify({ data: { repository: { id: "repo-id", nameWithOwner: "owner/repo",
      defaultBranchRef: { name: "main" }, ref: remote ? { name: "feature", target: { oid: remote } } : null } } })) };
  };
  const fakeFs = { readdirSync: () => { throw missing; }, readFileSync: () => { throw missing; }, statSync: () => { throw missing; } };
  const github = { normalizeGithubTarget: () => ({ owner: "owner", repo: "repo", repoSelector: "owner/repo", displayUrl: "https://github.com/owner/repo" }),
    resolveConfirmedPushTargets: async () => ({ ok: true }), runGitPullRequest: git, runGh: gh };
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: id => id === "node:path" ? path : id === "node:fs" ? fakeFs
    : id === "./GitIdentityProbe" ? { listWorktrees: () => ({ ok: true, worktrees: [] }) } : id === "./BranchPullRequest" ? github : require(id),
    process, Buffer, Error, JSON });
  const options = { cwd: "/repo", selectedWorktree: "", branch: "feature", base: "main", remoteName: "origin",
    registeredRemoteUrl: "https://github.com/owner/repo", selection: { local: true, remote: false } };
  return { exports, calls, options, loseResponse: () => { unknown = true; }, changeLocal: () => { local = "c".repeat(40); },
    changeRemote: () => { remote = "c".repeat(40); } };
}

test("local-only reference removal uses exact compare-and-swap without GitHub", async () => {
  const f = fixture(), preview = await f.exports.previewBranchReferences(f.options);
  assert.equal((await f.exports.deleteLocalBranchReference(preview, () => {})).state, "deleted");
  assert.deepEqual(f.calls.find(row => row[1] === "update-ref"), ["git", "update-ref", "--no-deref", "-d", "refs/heads/feature", oid]);
  assert.equal(f.calls.some(row => row[0] === "gh"), false);
});

test("a changed local reference invalidates review before mutation", async () => {
  const f = fixture(), preview = await f.exports.previewBranchReferences(f.options); f.changeLocal();
  await assert.rejects(f.exports.deleteLocalBranchReference(preview, () => {}), /已变化/);
  assert.equal(f.calls.some(row => row[1] === "update-ref"), false);
});

test("GitHub reference removal freezes the repository and old OID", async () => {
  const f = fixture(); f.options.selection = { local: false, remote: true };
  const preview = await f.exports.previewBranchReferences(f.options);
  assert.equal((await f.exports.deleteRemoteBranchReference(preview, "request", () => {})).state, "deleted");
  const mutations = f.calls.filter(row => row[0] === "gh" && row[1].query.startsWith("mutation"));
  assert.equal(mutations.length, 1);
  assert.equal(JSON.stringify(mutations[0][1].variables.input), JSON.stringify({ repositoryId: "repo-id", clientMutationId: "request",
    refUpdates: [{ name: "refs/heads/feature", beforeOid: oid, afterOid: "0".repeat(40), force: false }] }));
});

test("lost GitHub mutation response remains unknown without replay", async () => {
  const f = fixture(); f.options.selection = { local: false, remote: true };
  const preview = await f.exports.previewBranchReferences(f.options); f.loseResponse();
  await assert.rejects(f.exports.deleteRemoteBranchReference(preview, "request", () => {}), error => error.refMutationSent === true);
  assert.equal(f.calls.filter(row => row[0] === "gh" && row[1].query.startsWith("mutation")).length, 1);
});

test("a changed GitHub reference invalidates review before mutation", async () => {
  const f = fixture(); f.options.selection = { local: false, remote: true };
  const preview = await f.exports.previewBranchReferences(f.options); f.changeRemote();
  await assert.rejects(f.exports.deleteRemoteBranchReference(preview, "request", () => {}), /已变化/);
  assert.equal(f.calls.some(row => row[0] === "gh" && row[1].query.startsWith("mutation")), false);
});

test("worktree inspection preserves full branch and paths and rejects incomplete output", () => {
  const text = fs.readFileSync(path.resolve(__dirname, "../../src/project/GitIdentityProbe.ts"), "utf8");
  const tree = ts.createSourceFile("probe.ts", text, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === "listWorktrees") method = node.getText(tree); ts.forEachChild(node, visit); }
  visit(tree); assert.ok(method);
  const worktree = path.resolve("virtual project", "worktree"), branch = "team/feature";
  let output = `worktree ${worktree}\0HEAD ${oid}\0branch refs/heads/${branch}\0\0`;
  const box = { path, runGitCommand(_cwd, args) { assert.deepEqual(Array.from(args), ["worktree", "list", "--porcelain", "-z"]); return { ok: true, stdout: output }; } };
  vm.createContext(box); vm.runInContext(ts.transpile(method.replace(/^export /, "") + "; globalThis.inspect = listWorktrees;", { target: ts.ScriptTarget.ES2022 }), box);
  const result = box.inspect(worktree);
  assert.equal(result.ok, true); assert.equal(result.worktrees[0].path, worktree); assert.equal(result.worktrees[0].branch, branch);
  output = output.slice(0, -1);
  assert.equal(box.inspect(worktree).ok, false);
});
