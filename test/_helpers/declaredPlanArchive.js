"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), vm = require("node:vm");

function fixture() {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "RealtimeTunnelPanelProvider");
  const methods = ["archivePlanCopyFromUi", "archiveDeclaredPlanFromUi", "restoreArchivedPlanFromUi"].map(name => cls.members.find(node => node.name?.getText(tree) === name).getText(tree));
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
  return { mem, window: vscode.window, root, plan, sourcePath, files, dirs, links, events, host, answer: value => { answer = value; }, queue: value => { queue = value; }, change: () => { current = false; } };
}

module.exports = fixture;
