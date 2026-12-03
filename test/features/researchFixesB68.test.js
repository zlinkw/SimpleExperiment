const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
require("../_helpers/registerTsRequire");
const { sanitizeGitEnv } = require("../../src/project/GitIdentityProbe.ts"), integration = require("../../src/features/ResearchGitIntegration.ts"), fixes = require("../../src/features/ResearchFixes.ts");
test("selected fix applies in isolation without merging unrelated innovation", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "b68-fix-")), root = path.join(parent, "repo"); fs.mkdirSync(root);
  const env = sanitizeGitEnv(process.env), git = (cwd, ...args) => { const result = spawnSync("git", args, { cwd, env, encoding: "utf8", windowsHide: true, timeout: 10000 }); assert.equal(result.status, 0, result.stderr); return result.stdout.trim(); };
  git(root, "init");
  assert.equal(fs.realpathSync(git(root, "rev-parse", "--show-toplevel")), fs.realpathSync(root));
  for (const flag of ["--absolute-git-dir", "--git-common-dir", "--git-path"]) {
    const value = flag === "--git-path" ? git(root, "rev-parse", flag, "index") : git(root, "rev-parse", flag);
    assert.ok(path.resolve(root, value).toLowerCase().startsWith(path.resolve(root).toLowerCase() + path.sep));
  }
  git(root, "config", "user.name", "Test"); git(root, "config", "user.email", "test@example.invalid"); git(root, "config", "core.autocrlf", "false");
  fs.writeFileSync(path.join(root, "base"), "base\n"); git(root, "add", "base"); git(root, "commit", "-m", "base"); const branch = git(root, "branch", "--show-current");
  git(root, "switch", "-c", "source"); fs.writeFileSync(path.join(root, "fix"), "fix\n"); git(root, "add", "fix"); git(root, "commit", "-m", "fix"); const fix = git(root, "rev-parse", "HEAD");
  fs.writeFileSync(path.join(root, "innovation"), "private\n"); git(root, "add", "innovation"); git(root, "commit", "-m", "innovation");
  git(root, "switch", branch); fs.writeFileSync(path.join(root, "target"), "target\n"); git(root, "add", "target"); git(root, "commit", "-m", "target"); const head = git(root, "rev-parse", "HEAD");
  const source = { root, commit: fix }, plan = { target: { root, branch, commit: head }, sources: [source], integrationRoot: path.join(parent, "isolated") };
  assert.match(fixes.previewResearchFix(root, fix).diff, /fix/); integration.createResearchIntegration(plan);
  assert.deepEqual(fixes.prepareResearchFix(plan, head, source).conflicts, []); assert.equal(git(root, "rev-parse", "HEAD"), head);
  const review = fixes.inspectResearchFix(plan, head); fs.writeFileSync(path.join(plan.integrationRoot, "fix"), "changed\n"); git(plan.integrationRoot, "add", "fix");
  assert.throws(() => fixes.commitResearchFix(plan, head, fix, review.tree), /变化/); const updated = fixes.inspectResearchFix(plan, head);
  const next = fixes.commitResearchFix(plan, head, fix, updated.tree); assert.equal(fixes.observeResearchFixCommit(plan, head, updated.tree), next);
  assert.equal(fs.existsSync(path.join(root, "fix")), false); fixes.applyResearchFix(plan, next);
  assert.equal(fs.readFileSync(path.join(root, "fix"), "utf8"), "changed\n"); assert.equal(fs.existsSync(path.join(root, "innovation")), false);
});

test("conflict stays isolated and the reviewed resolution is applied only after confirmation", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "b68-conflict-")), root = path.join(parent, "repo"); fs.mkdirSync(root);
  const env = sanitizeGitEnv(process.env), git = (cwd, ...args) => { const result = spawnSync("git", args, { cwd, env, encoding: "utf8", windowsHide: true, timeout: 10000 }); assert.equal(result.status, 0, result.stderr); return result.stdout.trim(); };
  git(root, "init");
  assert.equal(fs.realpathSync(git(root, "rev-parse", "--show-toplevel")), fs.realpathSync(root));
  for (const flag of ["--absolute-git-dir", "--git-common-dir", "--git-path"]) {
    const value = flag === "--git-path" ? git(root, "rev-parse", flag, "index") : git(root, "rev-parse", flag);
    assert.ok(path.resolve(root, value).toLowerCase().startsWith(path.resolve(root).toLowerCase() + path.sep));
  }
  git(root, "config", "user.name", "Test"); git(root, "config", "user.email", "test@example.invalid"); git(root, "config", "core.autocrlf", "false");
  const write = value => fs.writeFileSync(path.join(root, "shared"), value, "utf8"); write("base\n"); git(root, "add", "shared"); git(root, "commit", "-m", "base"); const branch = git(root, "branch", "--show-current");
  git(root, "switch", "-c", "source"); write("fix\n"); git(root, "commit", "-am", "fix"); const fix = git(root, "rev-parse", "HEAD");
  git(root, "switch", branch); write("target\n"); git(root, "commit", "-am", "target"); const head = git(root, "rev-parse", "HEAD");
  const source = { root, commit: fix }, plan = { target: { root, branch, commit: head }, sources: [source], integrationRoot: path.join(parent, "isolated") };
  integration.createResearchIntegration(plan); assert.deepEqual(fixes.prepareResearchFix(plan, head, source).conflicts, ["shared"]);
  assert.equal(fs.readFileSync(path.join(root, "shared"), "utf8"), "target\n");
  fs.writeFileSync(path.join(plan.integrationRoot, "shared"), "resolved\n"); git(plan.integrationRoot, "add", "shared");
  const review = fixes.inspectResearchFix(plan, head), commit = fixes.commitResearchFix(plan, head, fix, review.tree);
  assert.equal(git(root, "rev-parse", "HEAD"), head); fixes.applyResearchFix(plan, commit);
  assert.equal(fs.readFileSync(path.join(root, "shared"), "utf8"), "resolved\n");
});
