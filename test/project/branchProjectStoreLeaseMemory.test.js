"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");

test("registry writes use one strict file lease and read fresh inside it", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/project/BranchProjectStore.ts"), "utf8");
  const files = new Map(), held = new Set(); let blockWrite, enteredWrite;
  const gate = new Promise(resolve => { blockWrite = resolve; }), entered = new Promise(resolve => { enteredWrite = resolve; });
  let holdOnce = true;
  const absent = () => Object.assign(Error("missing"), { code: "ENOENT" });
  const fakeFs = { readFileSync: file => { if (!files.has(file)) throw absent(); return files.get(file); },
    statSync: file => { if (!files.has(file)) throw absent(); return { mtimeMs: 1 }; },
    promises: { mkdir: async () => {}, realpath: async value => value,
      lstat: async value => value.endsWith(".ledger-leases") ? { isDirectory: () => true, isSymbolicLink: () => false }
        : files.has(value) ? { isFile: () => true, isSymbolicLink: () => false } : Promise.reject(absent()) } };
  class Lease { constructor(options) { this.key = options.leasePath; }
    async acquire(input) { assert.equal(input.strictLedger, true); assert.equal(input.resources[0].targetType, "file");
      if (held.has(this.key)) throw Object.assign(Error("busy"), { code: "RESOURCE_CONFLICT" }); held.add(this.key);
      return { assertHeld: async () => assert.ok(held.has(this.key)), release: async () => { held.delete(this.key); } }; } }
  const write = async (file, text, options) => { if (holdOnce) { holdOnce = false; enteredWrite(); await gate; } await options.beforeRename(); files.set(file, text); };
  const exports = {}, context = { exports, module: { exports }, process, Buffer, require: name => ({ fs: fakeFs, os: { hostname: () => "host" },
    path, crypto: require("node:crypto"), "../state/StateStore": { atomicWriteText: write }, "../core/ResourceOperationLease": { ResourceOperationLeaseManager: Lease } })[name] };
  vm.createContext(context); vm.runInContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  const Store = exports.BranchProjectStore, first = new Store(path.resolve("registry-one.json")), second = new Store(path.resolve("registry-one.json"));
  const other = new Store(path.resolve("registry-two.json"));
  const running = first.mutate(current => ({ ...current })); await entered;
  await assert.rejects(second.mutate(current => current), error => error.code === "RESOURCE_CONFLICT");
  await other.mutate(current => current); blockWrite(); await running;
  second.load();
  files.set(first.filePath, JSON.stringify({ schemaVersion: 1, ancestors: [{ id: "aaaaaaaaaaaaaaaa", label: "a", gitRoot: path.resolve("ancestor"),
    targetBranch: "main", remoteName: "", remoteUrl: "", registeredAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }], branches: [] }));
  const digest = exports.branchProjectFileDigest({ schemaVersion: 1, ancestors: [], branches: [] });
  await assert.rejects(second.mutate(current => current, "wrong-" + digest), /登记在他处/);
  assert.equal((await second.mutate(current => current)).ancestors.length, 1);
});

test("conditional branch forget checks the current registry inside the mutation", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/project/BranchProjectService.ts"), "utf8");
  const ast = ts.createSourceFile("service.ts", source, ts.ScriptTarget.Latest, true); let method;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "forgetBranchIfMatching") method = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(method);
  const context = { sameComparablePath: (a, b) => a === b };
  vm.createContext(context); vm.runInContext(ts.transpile("class Fixture {" + method.getText(ast) + "}; globalThis.Fixture=Fixture;", { target: ts.ScriptTarget.ES2022 }), context);
  const frozen = { branch: { id: "b", ancestorId: "a", workspaceRoot: "/b", branch: "topic", source: "created-worktree" }, ancestor: { id: "a", gitRoot: "/a" } };
  let registry = { branches: [frozen.branch, { id: "independent" }], ancestors: [frozen.ancestor] }, checked = 0;
  const service = new context.Fixture(); service.store = { mutate: async fn => { registry = fn(registry); } };
  await assert.rejects(service.forgetBranchIfMatching({ ...frozen, branch: { ...frozen.branch, workspaceRoot: "/changed" } }, () => {}), /已变化/);
  assert.equal(registry.branches.length, 2);
  await assert.rejects(service.forgetBranchIfMatching(frozen, () => { throw Error("node changed"); }), /node changed/);
  assert.equal(registry.branches.length, 2);
  await service.forgetBranchIfMatching(frozen, () => { checked++; });
  assert.equal(checked, 1); assert.equal(registry.branches.length, 1); assert.equal(registry.branches[0].id, "independent");
});
