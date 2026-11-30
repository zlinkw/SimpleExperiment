"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");

test("migration publishes original bytes once and retains its own temporary files", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/features/ProjectStatePaths.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const files = new Map(), dirs = new Set(), root = path.resolve("memory-project"), legacy = path.resolve("memory-legacy");
  let leaseHeld = false, failLink = false, racedTarget;
  const error = code => Object.assign(new Error(code), { code });
  const fake = {
    constants: { COPYFILE_EXCL: 1 },
    async mkdir(p) { if (dirs.has(p)) throw error("EEXIST"); dirs.add(p); },
    async realpath(p) { if (!dirs.has(p)) throw error("ENOENT"); return p; },
    async lstat(p) { if (dirs.has(p)) return { isSymbolicLink: () => false, isDirectory: () => true, mode: 0o700 };
      if (files.has(p)) return { isSymbolicLink: () => false, isDirectory: () => false, isFile: () => true }; throw error("ENOENT"); },
    async stat(p) { if (!files.has(p)) throw error("ENOENT"); return {}; },
    async readFile(p, encoding) { assert.equal(encoding, "utf8"); if (!files.has(p)) throw error("ENOENT"); return files.get(p); },
    async readdir(p) { if (!dirs.has(p)) throw error("ENOENT"); return [...files.keys()].filter(k => path.dirname(k) === p).map(k => path.basename(k)); },
    async writeFile(p, value, options) { assert.equal(options.flag, "wx"); assert.equal(options.encoding, "utf8");
      if (files.has(p)) throw error("EEXIST"); files.set(p, value); },
    async copyFile(from, to, flags) { assert.equal(flags, 1); if (!files.has(from)) throw error("ENOENT");
      if (files.has(to)) throw error("EEXIST"); files.set(to, files.get(from)); },
    async link(from, to) { if (failLink) throw error("EACCES");
      if (to === racedTarget) { files.set(to, '{"winner":true}'); throw error("EEXIST"); }
      if (files.has(to)) throw error("EEXIST"); files.set(to, files.get(from)); },
    async rm() { assert.fail("migration must not remove temporary files"); },
  };
  class Lease { constructor(options) { assert.ok(options.leasePath.includes('.ledger-leases')); }
    async run(scope, work) { assert.equal(scope.strictLedger, true); assert.equal(scope.waitForConflict, undefined);
      assert.equal(scope.resources.length, 1); assert.equal(scope.resources[0].targetType, 'file');
      if (leaseHeld) throw error('RESOURCE_CONFLICT'); leaseHeld = true; try { return await work(); } finally { leaseHeld = false; } } }
  const module = { exports: {} }, localRequire = name => name === "node:fs/promises" ? fake
    : name === "../core/HostOperationLease" ? { HostOperationLeaseManager: Lease } : require(name);
  vm.runInNewContext(js, { module, exports: module.exports, require: localRequire, process, Buffer, console });
  const api = module.exports, dir = path.join(root, "simple_cluster", "state", "simple-experiment", "records");
  const marker = path.join(root, "simple_cluster", "state", "simple-experiment", "migrations", "done.json");
  dirs.add(root); dirs.add(legacy); files.set(path.join(legacy, "a.json"), "原字节 {broken");
  await api.ensureProjectDirectorySnapshotsMigrated(root, legacy, dir, /^a\.json$/, marker);
  assert.equal(files.get(path.join(dir, "a.json")), "原字节 {broken");
  const sha = value => require("node:crypto").createHash("sha256").update(value, "utf8").digest("hex");
  assert.equal(sha(files.get(path.join(dir, "a.json"))), sha(files.get(path.join(legacy, "a.json"))));
  assert.ok([...files].some(([name, value]) => path.dirname(name) === dir && path.basename(name).startsWith(".migrating-") && value === "原字节 {broken"));
  assert.equal(leaseHeld, false); assert.ok(files.has(marker));
  const target = path.join(root, "simple_cluster", "state", "simple-experiment", "one", "value.json");
  const old = path.join(legacy, "single.json"); files.set(old, '{"中文":1}');
  assert.equal(await api.ensureProjectSnapshotMigrated(root, old, target), "migrated");
  assert.equal(files.get(target), '{"中文":1}');
  assert.equal(await api.ensureProjectSnapshotMigrated(root, old, target), "present");
  racedTarget = target + "-raced";
  assert.equal(await api.ensureProjectSnapshotMigrated(root, old, racedTarget), "present");
  assert.equal(files.get(racedTarget), '{"winner":true}');
  const bad = path.join(legacy, "bad.json"); files.set(bad, "{");
  assert.equal(await api.ensureProjectSnapshotMigrated(root, bad, target + "2"), "invalid-legacy");
  failLink = true;
  await assert.rejects(api.ensureProjectDirectorySnapshotsMigrated(root, legacy,
    path.join(root, "simple_cluster", "state", "simple-experiment", "other"), /^a\.json$/,
    path.join(root, "simple_cluster", "state", "simple-experiment", "migrations", "failed.json")), { code: "EACCES" });
  assert.equal(leaseHeld, false);
  assert.equal(files.has(path.join(root, "simple_cluster", "state", "simple-experiment", "migrations", "failed.json")), false);
  failLink = false;
  const lateMarker = path.join(root, 'simple_cluster', 'state', 'simple-experiment', 'migrations', 'late.json');
  const lateDir = path.join(root, 'simple_cluster', 'state', 'simple-experiment', 'late');
  files.set(path.join(legacy, 'b.json'), 'later');
  await api.ensureProjectDirectorySnapshotsMigrated(root, legacy, lateDir, /^[ab]\.json$/, lateMarker, async () => {
    assert.equal(leaseHeld, false); files.set(lateMarker, '{}');
  });
  assert.equal(files.has(path.join(lateDir, 'b.json')), false, 'a completed marker prevents late publication');
  leaseHeld = true;
  await assert.rejects(api.withProjectStateMigrationLease(root, lateMarker, 'busy', 'busy', async () => {}), { code: 'RESOURCE_CONFLICT' });
  leaseHeld = false;
  assert.equal(leaseHeld, false);
});
