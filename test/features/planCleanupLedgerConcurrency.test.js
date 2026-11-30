"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), path = require("node:path"), os = require("node:os");
require("../_helpers/registerTsRequire");
const { PlanCleanup } = require("../../src/features/PlanCleanup.ts");
const { ResourceOperationLeaseManager } = require("../../src/core/ResourceOperationLease.ts");

test("cleanup operation writes preserve independent updates and reject a stale submission", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-cleanup-ledger-"));
  const id = "a".repeat(48), storageRoot = path.join(root, "records");
  function make(windowId) {
    const manager = new ResourceOperationLeaseManager({ leasePath: path.join(root, "lease"), windowId,
      processId: process.pid, heartbeatMs: 0, ownerAlive: () => true });
    return new PlanCleanup({ storageRoot, ledgerLease: file => manager.acquire({ pluginId: "test", workspaceUri: root,
      hostProjectPath: root, actionType: "plan-cleanup-ledger-write", strictLedger: true,
      resources: [{ server: "plan-cleanup-ledger", project: root, target: file, targetType: "file" }] }) });
  }
  const first = make("first"), second = make("second");
  const original = { id, preview: { action: "isolate", confirmations: 1, rows: [], scope: {} }, state: "completed",
    targets: {}, pendingNodes: [], updatedAt: "" };
  await first.save(original);
  const a = await first.confirmedOperation(id), b = await second.confirmedOperation(id);
  a.nodeChecks = { one: { state: "blocked" } }; await first.save(a);
  b.error = "independent"; await second.save(b);
  const merged = JSON.parse(await fs.readFile(path.join(storageRoot, id + ".json"), "utf8"));
  assert.equal(merged.nodeChecks.one.state, "blocked"); assert.equal(merged.error, "independent");
  const c = await first.confirmedOperation(id), d = await second.confirmedOperation(id);
  c.autoDeleteGroups = [{ nodeId: "worker", token: "t", state: "unknown", destinations: ["fixture"] }];
  d.autoDeleteGroups = structuredClone(c.autoDeleteGroups);
  await first.save(c);
  await assert.rejects(second.save(d), /清理目标或状态已由其他窗口更新/);
  assert.equal(JSON.parse(await fs.readFile(path.join(storageRoot, id + ".json"), "utf8")).autoDeleteGroups[0].state, "unknown");
});

test("independent backend send fences merge without permitting a duplicate token", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-cleanup-groups-"));
  const storageRoot = path.join(root, "records"), id = "d".repeat(48);
  const make = windowId => {
    const manager = new ResourceOperationLeaseManager({ leasePath: path.join(root, "lease"), windowId,
      heartbeatMs: 0, ownerAlive: () => true });
    return new PlanCleanup({ storageRoot, ledgerLease: file => manager.acquire({ pluginId: "test", workspaceUri: root,
      hostProjectPath: root, actionType: "ledger", strictLedger: true,
      resources: [{ server: "cleanup-ledger", project: root, target: file, targetType: "file" }] }) });
  };
  const first = make("first"), second = make("second");
  await first.save({ id, preview: { action: "isolate", confirmations: 1, rows: [], scope: {} }, state: "completed",
    targets: {}, pendingNodes: [], updatedAt: "" });
  const a = await first.confirmedOperation(id), b = await second.confirmedOperation(id);
  a.autoDeleteFenceVersion = b.autoDeleteFenceVersion = 1;
  a.autoDeleteGroups = [{ token: "a", nodeId: "one", digest: "da", state: "unknown", destinations: ["a"] }];
  b.autoDeleteGroups = [{ token: "b", nodeId: "two", digest: "db", state: "unknown", destinations: ["b"] }];
  await first.save(a); await second.save(b);
  assert.deepEqual(new Set(b.autoDeleteGroups.map(row => row.token)), new Set(["a", "b"]));
  const c = await first.confirmedOperation(id), d = await second.confirmedOperation(id);
  c.autoDeleteGroups[0].state = "accepted"; d.autoDeleteGroups[0].state = "failed";
  await first.save(c);
  await assert.rejects(second.save(d), /同一后端清理请求已变化/);
});

test("a live strict ledger owner cannot be displaced by TTL expiry", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-cleanup-owner-"));
  let now = Date.now();
  const make = windowId => new ResourceOperationLeaseManager({ leasePath: path.join(root, "lease"), windowId,
    processId: process.pid, heartbeatMs: 0, now: () => now, ownerAlive: () => true });
  const first = make("first"), second = make("second");
  const input = name => ({ pluginId: "test", workspaceUri: root, hostProjectPath: root,
    actionType: "plan-cleanup-ledger-write", strictLedger: true,
    resources: [{ server: "plan-cleanup-ledger", project: root, target: path.join(root, name), targetType: "file" }] });
  const held = await first.acquire(input("a"));
  now += 60000;
  await assert.rejects(second.acquire(input("a")), error => error.code === "RESOURCE_CONFLICT");
  const independent = await second.acquire(input("b")); await independent.release();
  await held.assertHeld(); await held.release();
  const recovered = await second.acquire(input("a")); await recovered.release();
});

test("a lost operation lease refuses the final state-file rename", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-cleanup-lost-")), id = "b".repeat(48);
  let checks = 0;
  const service = new PlanCleanup({ storageRoot: root, ledgerLease: async () => ({
    assertHeld: async () => { if (++checks === 3) throw Object.assign(Error("lease lost"), { code: "EBUSY" }); },
    release: async () => {} }) });
  await assert.rejects(service.save({ id, preview: { action: "isolate", confirmations: 1, rows: [], scope: {} },
    state: "completed", targets: {}, pendingNodes: [], updatedAt: "" }), /lease lost/);
  assert.equal(checks, 3);
  await assert.rejects(fs.stat(path.join(root, id + ".json")), { code: "ENOENT" });
});

test("ledger admission leaves other records and ordinary resources independent", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-cleanup-admission-"));
  const manager = (windowId, namespace) => new ResourceOperationLeaseManager({ leasePath: path.join(root, namespace), windowId,
    heartbeatMs: 0, ownerAlive: () => true });
  const first = manager("first", "a"), second = manager("second", "a"), independentManager = manager("other", "b"), ordinaryManager = manager("ordinary", "global");
  const target = name => ({ server: "plan-cleanup-ledger", project: root, target: path.join(root, name), targetType: "file" });
  const input = name => ({ pluginId: "test", workspaceUri: root, hostProjectPath: root, actionType: "ledger",
    strictLedger: true, resources: [target(name)] });
  let release, entered;
  const ready = new Promise(resolve => { entered = resolve; });
  const hold = first.admission(async () => { entered(); await new Promise(resolve => { release = resolve; }); }, undefined, true);
  await ready;
  try {
    await assert.rejects(second.acquire(input("a")), { code: "CLEANUP_LEDGER_BUSY" });
    const independent = await independentManager.acquire(input("b")); await independent.release();
    const ordinary = await ordinaryManager.acquire({ pluginId: "test", workspaceUri: root, hostProjectPath: root,
      actionType: "ordinary", resources: [{ server: "local", project: root, target: path.join(root, "other") }] });
    await ordinary.release();
  } finally { release(); await hold; }
  const ordinaryReady = new Promise(resolve => { entered = resolve; });
  const ordinaryHold = ordinaryManager.admission(async () => { entered(); await new Promise(resolve => { release = resolve; }); });
  await ordinaryReady;
  try { const independent = await second.acquire(input("a")); await independent.release(); }
  finally { release(); await ordinaryHold; }
});

test("expired strict owners require exit evidence and an unchanged record", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-ledger-owner-proof-"));
  let now = Date.now(), answer = "alive", probeHeldAdmission = false;
  const common = { leasePath: path.join(root, "lease"), heartbeatMs: 0, ttlMs: 100, now: () => now };
  const first = new ResourceOperationLeaseManager({ ...common, windowId: "old", processId: 100001 });
  const second = new ResourceOperationLeaseManager({ ...common, windowId: "new", processId: 100002,
    strictOwnerProbe: async () => { probeHeldAdmission ||= second.state.registry.choosing || second.state.registry.ticket > 0;
      if (answer === "error") throw Error("probe failed");
      if (answer === "changed") { first.state.registry.leases[0].leaseId = "replacement"; await first.write(); return "gone"; }
      return answer; } });
  const input = { pluginId: "test", workspaceUri: root, hostProjectPath: root, actionType: "ledger", strictLedger: true,
    resources: [{ server: "plan-cleanup-ledger", project: root, target: path.join(root, "record"), targetType: "file" }] };
  await first.acquire(input); now += 1000;
  for (answer of ["alive", "unknown", "error", "changed"]) await assert.rejects(second.acquire(input), { code: "RESOURCE_CONFLICT" });
  answer = "gone";
  const recovered = await second.acquire(input); await recovered.release();
  assert.equal(probeHeldAdmission, false);
});

test("an expired admission ticket is retained until owner exit is proven", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-ledger-ticket-proof-"));
  let answer = "unknown", probeHeldAdmission = false;
  const common = { leasePath: path.join(root, "lease"), heartbeatMs: 0 };
  const first = new ResourceOperationLeaseManager({ ...common, windowId: "old-ticket", processId: 100001 });
  const second = new ResourceOperationLeaseManager({ ...common, windowId: "new-ticket", processId: 100002,
    strictOwnerProbe: async () => { probeHeldAdmission ||= second.state.registry.choosing || second.state.registry.ticket > 0;
      if (answer === "changed") { first.state.registry.ticket = 2; await first.write(true); return "gone"; } return answer; } });
  const target = { server: "plan-cleanup-ledger", project: root, target: path.join(root, "record"), targetType: "file" };
  Object.assign(first.state.registry, { choosing: false, ticket: 1, strictAdmission: true,
    admissionExpiresAt: 1 });
  await first.write();
  const input = { pluginId: "test", workspaceUri: root, hostProjectPath: root, actionType: "ledger", strictLedger: true, resources: [target] };
  await assert.rejects(second.acquire(input), { code: "CLEANUP_LEDGER_BUSY" });
  answer = "changed";
  await assert.rejects(second.acquire(input), { code: "CLEANUP_LEDGER_BUSY" });
  answer = "gone";
  const recovered = await second.acquire(input); await recovered.release();
  assert.equal(probeHeldAdmission, false);
});

test("strict ledger admission does not probe idle PIDs with signals", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-ledger-no-signal-"));
  const common = { leasePath: path.join(root, "lease"), heartbeatMs: 0 };
  const idle = new ResourceOperationLeaseManager({ ...common, windowId: "idle", processId: 100001 });
  await idle.write(true);
  const next = new ResourceOperationLeaseManager({ ...common, windowId: "next", processId: 100002 });
  const original = process.kill;
  let calls = 0;
  process.kill = () => { calls++; throw Error("unexpected PID signal"); };
  try {
    const lease = await next.acquire({ pluginId: "test", workspaceUri: root, hostProjectPath: root, actionType: "ledger", strictLedger: true,
      resources: [{ server: "plan-cleanup-ledger", project: root, target: path.join(root, "record"), targetType: "file" }] });
    await lease.release();
    assert.equal(calls, 0);
  } finally { process.kill = original; }
});

test("a damaged owner blocks only its own ledger namespace", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-ledger-isolation-"));
  const manager = (windowId, namespace) => new ResourceOperationLeaseManager({ leasePath: path.join(root, namespace), windowId, heartbeatMs: 0 });
  const damaged = manager("damaged", "a"), same = manager("same", "a"), other = manager("other", "b"), ordinary = manager("ordinary", "global");
  await fs.mkdir(damaged.directory, { recursive: true }); await fs.writeFile(damaged.file, "invalid", "utf8");
  const input = name => ({ pluginId: "test", workspaceUri: root, hostProjectPath: root, actionType: "ledger", strictLedger: true,
    resources: [{ server: "plan-cleanup-ledger", project: root, target: path.join(root, name), targetType: "file" }] });
  await assert.rejects(same.acquire(input("a")), { code: "RESOURCE_LEASE_OWNER_UNKNOWN" });
  const isolated = await other.acquire(input("b")); await isolated.release();
  const normal = await ordinary.acquire({ pluginId: "test", workspaceUri: root, hostProjectPath: root,
    actionType: "ordinary", resources: [{ server: "local", project: root, target: path.join(root, "other") }] });
  await normal.release();
});

test("Windows owner probe distinguishes a live fixture from its exit", { skip: process.platform !== "win32" }, async () => {
  const { spawn } = require("node:child_process"), { once } = require("node:events");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plan-ledger-owner-platform-"));
  const manager = new ResourceOperationLeaseManager({ leasePath: path.join(root, "lease"), windowId: "probe", heartbeatMs: 0 });
  const child = spawn("pwsh.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::In.ReadLine() | Out-Null"],
    { windowsHide: true, timeout: 10000, stdio: ["pipe", "ignore", "ignore"] });
  await once(child, "spawn");
  const exited = once(child, "exit");
  try { assert.equal(await manager.strictOwnerGone({ processId: child.pid }, new Map()), false); }
  finally { child.stdin.end(); }
  const [code] = await exited; assert.equal(code, 0);
  assert.equal(await manager.strictOwnerGone({ processId: child.pid }, new Map()), true);
});
