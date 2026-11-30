"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");

function fixture() {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "RealtimeTunnelPanelProvider");
  const methods = ["archiveDeclaredPlanFromUi", "restoreArchivedPlanFromUi"].map(name => cls.members.find(node => node.name?.getText(tree) === name).getText(tree));
  const names = ["stringField", "planDirSafe", "safeWorkspacePlanPath", "safeWorkspaceChildPath", "safeResultOutputPath", "existsAt",
    "nextAvailableDirectory", "nextAvailableVersionedPlanFile", "readPlanArchiveBundle"];
  const helpers = tree.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text));
  assert.equal(helpers.length, names.length);
  const root = path.resolve("C:/fixture/project"), plan = "experiments/plans/p.yaml", sourcePath = path.join(root, plan);
  const dirs = new Set([root, path.join(root, "experiments"), path.join(root, "experiments/plans")]);
  const files = new Map([[sourcePath, "plan_id: p\ncommand: python run.py\noutput_dir: work/p\n"]]);
  const events = [], links = new Set();
  let current = true, answer = "", queue = { plans: [{ id: "run", projectId: "project", planFile: plan, revision: "rev", gitProvenance: { commit: "abc" }, codeFingerprint: "code-id",
    jobs: [{ index: 0, commandId: "cmd", command: "python run.py", workerId: "worker", outputDir: "work/p", status: "completed" }] }] };
  const missing = () => Object.assign(Error("missing"), { code: "ENOENT" });
  const mem = { constants: fs.constants,
    lstat: async file => { if (!files.has(file) && !dirs.has(file) && !links.has(file)) throw missing(); return {
      isFile: () => files.has(file), isDirectory: () => dirs.has(file), isSymbolicLink: () => links.has(file) }; },
    readFile: async file => { if (!files.has(file)) throw missing(); return files.get(file); },
    access: async file => { if (!files.has(file) && !dirs.has(file)) throw missing(); },
    mkdir: async (file, options) => { if (dirs.has(file) && !options?.recursive) throw Object.assign(Error("exists"), { code: "EEXIST" });
      let next = file; while (!dirs.has(next)) { dirs.add(next); const parent = path.dirname(next); if (parent === next) break; next = parent; } events.push(["mkdir", file]); },
    writeFile: async (file, data, options) => { if (options?.flag === "wx" && files.has(file)) throw Object.assign(Error("exists"), { code: "EEXIST" }); files.set(file, data); events.push(["write", file]); },
    rename: async (from, to) => { if (!files.has(from)) throw missing(); if (files.has(to)) throw Object.assign(Error("exists"), { code: "EEXIST" }); files.set(to, files.get(from)); files.delete(from); events.push(["move", from, to]); },
    copyFile: async (from, to) => { if (files.has(to)) throw Object.assign(Error("exists"), { code: "EEXIST" }); files.set(to, files.get(from)); events.push(["copy", from, to]); },
  };
  const vscode = { workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }), workspaceFolders: [] }, window: {
    showWarningMessage: async text => { events.push(["confirm", text]); return answer; }, showInformationMessage: async text => events.push(["info", text]) } };
  const script = helpers.map(node => node.getText(tree)).join("\n") + "\nclass Host {" + methods.join("\n") + "}; Host";
  const Host = vm.runInNewContext(ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    fs: mem, path, vscode, registeredBranchPlanDir: async () => "experiments/plans",
    canonicalComparablePath: value => process.platform === "win32" ? value.toLowerCase() : value, errorMessage: error => error.message,
    UiCommandCancelled: class extends Error {}, atomicWriteText: async (file, text, options) => {
      await options.beforeRename(); if (files.has(file)) throw Object.assign(Error("exists"), { code: "EEXIST" }); files.set(file, text); events.push(["write", file]); },
  });
  const host = new Host(); Object.assign(host, { planFileInput: plan, selectedPlanId: plan,
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => current, resolveSelectedPlanFile: value => value,
    loadDistributedQueue: async () => queue, refreshLocalPlanMetadata: async () => {}, persistProjectPlanSelectionState: async () => {}, postState: () => {} });
  return { root, plan, sourcePath, files, dirs, links, events, host, answer: value => { answer = value; }, queue: value => { queue = value; }, change: () => { current = false; } };
}

test("archive and restore retain the declared command, output and run identity", async () => {
  const f = fixture(), text = f.files.get(f.sourcePath); f.answer("确认归档");
  const result = await f.host.archiveDeclaredPlanFromUi({ planFile: f.plan });
  const archive = [...f.files.keys()].find(file => file.endsWith(path.join("p__archive", "plan.yaml")));
  assert.ok(archive); assert.equal(f.files.has(f.sourcePath), false); assert.equal(f.files.get(archive), text);
  assert.equal(result.action, "archive"); assert.equal(result.destination, path.relative(f.root, archive).replace(/\\/g, "/"));
  const manifest = JSON.parse(f.files.get(path.join(path.dirname(archive), "archive_manifest.json")));
  assert.equal(manifest.runs[0].jobs[0].commandId, "cmd"); assert.equal(manifest.runs[0].jobs[0].command, "python run.py");
  assert.equal(manifest.runs[0].gitProvenance.commit, "abc"); assert.equal(manifest.runs[0].codeFingerprint, "code-id");
  f.answer("确认恢复"); const restored = await f.host.restoreArchivedPlanFromUi({ file: path.relative(f.root, archive) });
  const target = path.join(f.root, "experiments/plans/_restored/p__v1.yaml");
  assert.equal(f.files.get(target), text); assert.equal(f.files.get(archive), text);
  assert.equal(restored.action, "restore"); assert.equal(restored.destination, path.relative(f.root, target).replace(/\\/g, "/"));
});

test("copy, cancellation, active tasks and old archives preserve their source", async () => {
  const f = fixture(); f.answer("确认复制归档"); await f.host.archiveDeclaredPlanFromUi({ planFile: f.plan }, true);
  assert.ok(f.files.has(f.sourcePath));
  const cancel = fixture(); cancel.answer(""); await assert.rejects(cancel.host.archiveDeclaredPlanFromUi({ planFile: cancel.plan }), /取消/);
  assert.equal(cancel.events.some(row => row[0] === "move" || row[0] === "write"), false);
  const busy = fixture(); busy.queue({ plans: [{ planFile: busy.plan, jobs: [{ status: "running" }] }] });
  await assert.rejects(busy.host.archiveDeclaredPlanFromUi({ planFile: busy.plan }), /未结束/);
  assert.ok(busy.files.has(busy.sourcePath));
  const other = fixture(); other.queue({ plans: [{ planFile: "experiments/plans/other/p.yaml", jobs: [{ status: "running" }] }] });
  other.answer("确认归档"); await other.host.archiveDeclaredPlanFromUi({ planFile: other.plan });
  assert.equal(other.files.has(other.sourcePath), false);
  const archived = [...f.files.keys()].find(file => file.endsWith(path.join("p__archive", "plan.yaml")));
  f.files.set(path.join(path.dirname(archived), "archive_manifest.json"), JSON.stringify({ schemaVersion: 5, originalPlanFile: f.plan }));
  f.answer("确认恢复"); const restored = await f.host.restoreArchivedPlanFromUi({ file: path.relative(f.root, archived) });
  assert.ok(f.files.has(archived)); assert.equal(f.files.get(path.join(f.root, restored.destination)), f.files.get(archived));
  assert.match(restored.message, /关联资产未复制/);
});

test("a linked archive parent is rejected before any archive is created", async () => {
  const f = fixture(); f.answer("确认归档"); f.links.add(path.join(f.root, "experiments/plans/_archived"));
  await assert.rejects(f.host.archiveDeclaredPlanFromUi({ planFile: f.plan }), /符号链接/);
  assert.ok(f.files.has(f.sourcePath)); assert.equal(f.events.some(row => row[0] === "write" || row[0] === "move"), false);
});

test("archive rechecks the selected PLAN before moving its source", async () => {
  const f = fixture(); let reads = 0; f.answer("确认归档");
  f.host.loadDistributedQueue = async () => ({ plans: [{ planFile: f.plan, jobs: [{ status: ++reads === 1 ? "completed" : "running" }] }] });
  await assert.rejects(f.host.archiveDeclaredPlanFromUi({ planFile: f.plan }), /未结束/);
  assert.ok(f.files.has(f.sourcePath)); assert.equal(f.events.some(row => row[0] === "move"), false);
});

test("archive asks for a new confirmation if run association changes", async () => {
  const f = fixture(); let reads = 0; f.answer("确认归档");
  f.host.loadDistributedQueue = async () => ({ plans: [{ id: ++reads === 1 ? "first" : "second", planFile: f.plan, jobs: [{ status: "completed" }] }] });
  await assert.rejects(f.host.archiveDeclaredPlanFromUi({ planFile: f.plan }), /关联运行已变化/);
  assert.ok(f.files.has(f.sourcePath)); assert.equal(f.events.some(row => row[0] === "write" || row[0] === "move"), false);
});

test("archive stops before writing if MCP authorization is revoked during review", async () => {
  const f = fixture(); let reads = 0, allowed = true; f.answer("确认归档");
  f.host.loadDistributedQueue = async () => { if (++reads === 2) allowed = false; return { plans: [] }; };
  await assert.rejects(f.host.archiveDeclaredPlanFromUi({ planFile: f.plan,
    _assertMcpPermission: () => { if (!allowed) throw Error("MCP_AUTHORIZATION_REQUIRED"); } }), /MCP_AUTHORIZATION_REQUIRED/);
  assert.ok(f.files.has(f.sourcePath)); assert.equal(f.events.some(row => row[0] === "write" || row[0] === "move"), false);
});

test("an explicit MCP archive path never falls back to the selected PLAN", async () => {
  const f = fixture(); f.answer("确认归档");
  f.host.resolveSelectedPlanFile = () => f.plan;
  await assert.rejects(f.host.archiveDeclaredPlanFromUi({ planFile: "experiments/plans/missing.yaml", _assertMcpPermission() {} }));
  assert.ok(f.files.has(f.sourcePath)); assert.equal(f.events.some(row => row[0] === "write" || row[0] === "move"), false);
});


test("branch archive and restore use the selected branch without changing the management project", async () => {
  const f = fixture(); f.host.captureProjectContext = () => ({ root: "management-project" });
  f.host.branchQueueSnapshotFor = async root => { assert.equal(root, f.root); return { state: "ok", queue: { plans: [] } }; };
  const branch = { root: f.root, planDir: "experiments/plans", assertCurrent() {} };
  const input = { planFile: f.plan, _branchPlanContext: branch, _assertMcpPermission() {} };
  f.answer("确认复制归档"); const saved = await f.host.archiveDeclaredPlanFromUi(input, true);
  assert.equal(saved.action, "archive_copy"); assert.ok(f.files.has(f.sourcePath));
  f.answer("确认恢复"); const restored = await f.host.restoreArchivedPlanFromUi({ ...input, planFile: saved.destination });
  assert.equal(restored.action, "restore"); assert.equal(f.host.planFileInput, f.plan);
  assert.ok(f.files.has(path.join(f.root, restored.destination)));
});
