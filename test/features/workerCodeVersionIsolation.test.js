const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
require('../_helpers/registerTsRequire');
const PlanExecutionMode=require('../../dist/features/PlanExecutionMode');
const GpuQuotaScheduling=require('../../dist/features/GpuQuotaScheduling');
const PlanCodeScopeHost=require('../../dist/extension/PlanCodeScopeHost');
const AgentTmuxPolicy_1=require('../../dist/tunnel/AgentTmuxPolicy');
const {safeSyncPath}=require('../../dist/features/SyncResolution');
const endpoints={declaredJobPaths:true,formalJobIdentityEnv:1,taskShellEnvironment:1,projectManagedValidation:1,gpuQuotaScheduling:1,gpuMemoryBudgetScheduling:1};
const vscode={workspace:{getConfiguration:()=>({get:()=>undefined})}};
const queue = require("../../dist/features/DistributedPlanQueue.js");
const source = fs.readFileSync(require.resolve("../../src/extension/legacy.ts"), "utf8");
const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
function method(name) {
  let found;
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(ast) === name) found = node.getText(ast); else ts.forEachChild(node, visit); }
  visit(ast);
  assert.ok(found, name);
  return ts.transpileModule(`this.methods = { ${found} };`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
}
function fixture() {
  const root = "C:/research/project";
  const workers = ["worker-old", "worker-free"].map(id => ({ id, role: "worker", label: id }));
  const snapshots = Object.fromEntries(workers.map(row => [row.id, {
    workerId: row.id,queryComplete:true, generatedAt: new Date().toISOString(), fetchedAt: new Date().toISOString(),
    capabilities: { durablePlanQueue: true, schemaVersion: 1 }, tasks: [],
  }]));
  const sandbox = { ...require('../_helpers/nativeHostScope'), safeSyncPath, DistributedPlanQueue: queue, workspaceRoot: () => root, UiCommandCancelled: class extends Error {},
    mapLimited: async (rows, limit, run) => Promise.all(rows.map(run)) };
  vm.createContext(sandbox);
  vm.runInContext(method("safeWorkerCodeSyncTargets"), sandbox);
  const old = queue.enqueuePlan(queue.emptyDistributedQueue(), {
    projectId:queue.canonicalProjectId(root),executionMode:'train',codeFingerprint: "old-code", revision: "r", planFile: "plans/old.yaml",
    jobs: [{ index: 0, case: "case", seed: 42, command: "python train.py", workingDirectory: ".", outputs: [], outputDir: "work_dirs/old",collectionResultCsv:"tmp/result/old.csv" }],
  }, "run-old");
  Object.assign(old.plans[0].jobs[0], { status: "running", workerId: "worker-old", gpuId: "0", commandId: "old-command" });
  const at=new Date().toISOString(),plan=old.plans[0],job=plan.jobs[0];
  snapshots['worker-old'].capabilities.taskLifecycle=2;
  snapshots['worker-old'].tasks=[{commandId:job.commandId,projectId:plan.projectId,codeFingerprint:plan.codeFingerprint,
    outputDir:job.outputDir,collectionResultCsv:job.collectionResultCsv,observation:{lifecycleProtocol:2,commandId:job.commandId,
      projectId:plan.projectId,workerId:job.workerId,observedAt:at,tmux:{dead:false,phase:'running',paneId:'%1',windowId:'@1'}}}];
  Object.assign(job,queue.mergeDurableWorkerSnapshots(old,Object.values(snapshots),plan.projectId).plans[0].jobs[0]);
  const reads = [];
  const host = { ...sandbox.methods, client: {}, projectTopologyAssessment: () => ({ mode: "worker_pool" }),
    ensureDispatchHandoffForSendLocal: () => false, assertDispatchHandoffSendAllowedLocal: () => {}, markDispatchHandoffTransmissionLocal: () => {}, observeDispatchHandoffTransportLocal: () => {}, assertPendingTransfersOutsideTaskPaths: async () => {}, assertArtifactSyncPathsIdle: () => {},
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true,
    unifiedDomainState: () => ({ active: false, blocked: "" }), // 块B：夹具根未登记 → 既有单机发送路径（真实 send 法身用例）
    lastWorkerTaskSnapshots:new Map(workers.map(w=>[root+'\u0000'+w.id,{capabilities:{taskLifecycle:2}}])),
    loadDistributedQueue: async () => old,
    readWorkerTaskSnapshot: async (id, options) => { reads.push({ id, options }); return snapshots[id]; },
  };
  return { root, workers, snapshots, host, reads, old };
}

test("new code does not write any Worker when an enabled Worker has conflicting active code", async () => {
  const f = fixture(), before = JSON.stringify(f.old);
  await assert.rejects(f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "new-code", "run"), /未覆盖运行中代码/);
  assert.equal(JSON.stringify(f.old), before);
  assert.ok(f.reads.every(row => row.options.fresh === true));
  assert.equal((await f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "old-code", "run", undefined, {codePaths:['src']})).length, 2);
});

test("live remote task absent from the local queue still protects its Worker root", async () => {
  const f = fixture();
  f.host.loadDistributedQueue = async () => queue.emptyDistributedQueue();
  f.snapshots["worker-old"].tasks = [{ status: "running", codeFingerprint: "old-code" }];
  await assert.rejects(f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "new-code", "run"), /未覆盖运行中代码/);
});

test("missing/stale snapshots and uncertain remote tasks never authorize overwrite", async () => {
  for (const change of [{ error: "offline" }, { workerId: "another-worker" }, { fetchedAt: "2000-01-01T00:00:00Z" }, { tasks: [{ status: "unknown" }] }]) {
    const f = fixture();
    Object.assign(f.snapshots["worker-free"], change);
    await assert.rejects(f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "new-code", "run"), /未覆盖运行中代码/);
  }
});

test("one failed Worker probe blocks the all-Worker write", async () => {
  const f = fixture();
  f.host.readWorkerTaskSnapshot = async id => { if (id === "worker-old") throw new Error("disconnected"); return f.snapshots[id]; };
  await assert.rejects(f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "new-code", "run"), /未获得新鲜任务快照/);
});

test("full code sync and plan-check both reject partial writes", async () => {
  const f = fixture();
  await assert.rejects(f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "new-code", "workers"), /未覆盖运行中代码/);
  await assert.rejects(f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "new-code", "plan-check"), /未覆盖运行中代码/);
});

test("connection changes abandon the code write preview", async () => {
  const f = fixture();
  f.host.readWorkerTaskSnapshot = async id => { f.host.client = {}; return f.snapshots[id]; };
  await assert.rejects(f.host.safeWorkerCodeSyncTargets(f.workers, f.root, "new-code", "run"), /连接已切换/);
});

test("a live old Plan cannot block submission on an independent Worker", async () => {
  const f = fixture(), sandbox = { DistributedPlanQueue: queue, workspaceRoot: () => f.root };
  vm.createContext(sandbox);
  vm.runInContext(method("distributedCodeVersionHold"), sandbox);
  Object.assign(f.host, sandbox.methods, { enabledWorkerConfigs: () => f.workers,
    localDistributedCodeFingerprint: async () => "new-code", lastCodeSyncState: { workerVersions: { "worker-old": { fingerprint: "old-code" } } } });
  assert.equal(await f.host.distributedCodeVersionHold({}), undefined);
  f.host.enabledWorkerConfigs = () => [f.workers[0]];
  assert.equal((await f.host.distributedCodeVersionHold({})).blocker.id, "run-old");
});

test("old pending job uses the original Worker's durable proof after the local code changes", async () => {
  const f = fixture(), sent = [], oldFingerprint = "a".repeat(64), proofId = "b".repeat(64);
  const proofFunction = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "durableCodeProofRequestFields").getText(ast);
  const sandbox = { ...require('../_helpers/nativeHostScope'), safeSyncPath, DistributedPlanQueue: queue, DistributedSchedulingPolicy: require("../../dist/features/DistributedSchedulingPolicy.js"), workspaceRoot: () => f.root };
  vm.createContext(sandbox);
  vm.runInContext(proofFunction + "\n" + method("sendDistributedJob"), sandbox);
  Object.assign(f.host, sandbox.methods, { distributedQueueGeneration: 1, workerActionTargets: () => f.workers, enabledWorkerConfigs: () => f.workers,
    lastWorkerTaskSnapshots:new Map([[f.root+"\u0000worker-old",{capabilities:{taskLifecycle:2}}]]), schedulerSettings: () => ({}), withRemoteActionResource: async (_worker, _action, _request, run) => run(),
    lastWorkerProbes: { "worker-old": { status:"ok", capabilities: { agentVersion:"1",runtimeVersion:"2",endpoints: {declaredCommand:1,transferAdmission:1,taskManualShell:1,declaredJobPaths:true,formalJobIdentityEnv:1,taskShellEnvironment:1,projectManagedValidation:1,gpuQuotaScheduling:1,gpuMemoryBudgetScheduling:1}, actionEndpoints: { "register-code-sync-proof": true } } } },
    lastCodeSyncState: { fingerprint: "new-local-code", workerVersions: { "worker-old": { fingerprint: oldFingerprint, manifestDigest: oldFingerprint, codeSyncProofRuntimeGeneration:"1|2|3",codeSyncProofId: proofId, files:['models/train.py'] } } },
    buildDistributedJobCodeManifest: async () => { throw new Error("must not substitute current local code for original proof"); },
    client: { postWorkerAction: async (_worker, _action, request) => { sent.push(request); return { status: "queued" }; } },
  });
  const plan = { ...f.old.plans[0], codeFingerprint: oldFingerprint };
  await f.host.sendDistributedJob(plan, plan.jobs[0], "worker-old", "1", "pending-command");
  assert.equal(sent[0].codeSyncProofId, proofId);
  assert.equal(sent[0].codeScopeProofId, proofId, "an older probe may omit pluginVersion");
  assert.equal(sent[0].manifestDigest, oldFingerprint);
  assert.equal(sent[0].codeManifest, undefined);
  f.host.lastCodeSyncState.workerVersions["worker-old"].manifestDigest = "c".repeat(64);
  await assert.rejects(f.host.sendDistributedJob(plan, plan.jobs[0], "worker-old", "1", "pending-command"), /缺少当前代码指纹的持久 proof/);
  assert.equal(sent.length, 1);
});

test("a pre-migration cache without a proof uses a verified matching manifest and preserves the pending command", async () => {
  const f = fixture(), sent = [], manifest = { "models/train.py": "a".repeat(64) };
  const fingerprintFunction = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "fingerprintFromManifest").getText(ast);
  const proofFunction = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "durableCodeProofRequestFields").getText(ast);
  const sandbox = { ...require('../_helpers/nativeHostScope'), safeSyncPath, crypto: require("node:crypto"), DistributedPlanQueue: queue, DistributedSchedulingPolicy: require("../../dist/features/DistributedSchedulingPolicy.js"), workspaceRoot: () => f.root };
  vm.createContext(sandbox);
  vm.runInContext(fingerprintFunction + "\n" + proofFunction + "\n" + method("sendDistributedJob"), sandbox);
  const fingerprint = sandbox.fingerprintFromManifest(manifest);
  Object.assign(f.host, sandbox.methods, { distributedQueueGeneration: 1, workerActionTargets: () => f.workers, enabledWorkerConfigs: () => f.workers,
    schedulerSettings: () => ({}), withRemoteActionResource: async (_worker, _action, _request, run) => run(),
    lastWorkerProbes: { "worker-free": { capabilities: { endpoints: {declaredCommand:1,transferAdmission:1,taskManualShell:1,declaredJobPaths:true,formalJobIdentityEnv:1,taskShellEnvironment:1,projectManagedValidation:1,gpuQuotaScheduling:1,gpuMemoryBudgetScheduling:1}, actionEndpoints: { "register-code-sync-proof": true } } } },
    lastCodeSyncState: { fingerprint, workerVersions: { "worker-free": { fingerprint, files:['models/train.py'] } } },
    buildDistributedJobCodeManifest: async () => manifest,
    client: { postWorkerAction: async (_worker, _action, request) => { sent.push(request); return { status: "queued" }; } },
  });
  const plan = { ...f.old.plans[0], codeFingerprint: fingerprint };
  await f.host.sendDistributedJob(plan, plan.jobs[0], "worker-free", "1", "already-persisted-command");
  assert.equal(sent[0].opId, "already-persisted-command");
  assert.equal(sent[0].codeManifest, manifest);
  assert.equal(sent[0].codeSyncProofId, undefined);
  f.host.buildDistributedJobCodeManifest = async () => ({ "models/train.py": "c".repeat(64) });
  await assert.rejects(f.host.sendDistributedJob(plan, plan.jobs[0], "worker-free", "1", "already-persisted-command"), /本机代码已偏离/);
  assert.equal(sent.length, 1);
});

function proofDispatchFixture(inBranch = false) {
  const f = fixture(), sent = [], worker = 'worker-old';
  const manifest = { 'models/train.py': { size: 4, sha256: 'a'.repeat(64) } };
  const sandbox = { ...require('../_helpers/nativeHostScope'), safeSyncPath, crypto: require('node:crypto'),
    isDeepStrictEqual: require('node:util').isDeepStrictEqual, DistributedPlanQueue: queue,
    DistributedSchedulingPolicy: require('../../dist/features/DistributedSchedulingPolicy.js'), workspaceRoot: () => f.root };
  const functions = ['fingerprintFromManifest', 'durableCodeProofRequestFields'].map(name =>
    ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name).getText(ast));
  vm.createContext(sandbox);
  vm.runInContext([...functions, method('sendDistributedJob')].join('\n'), sandbox);
  const plan = f.old.plans[0], job = plan.jobs[0];
  const fingerprint = plan.codeFingerprint = sandbox.fingerprintFromManifest(manifest);
  Object.assign(job, { status: 'unknown', workerId: worker, commandId: 'cmd', gpuId: '1',
    startIntent: { commandId: 'cmd', workerId: worker, gpuId: '1' } });
  const capabilities = { agentVersion: '1', runtimeVersion: '2', pluginVersion: '3',
    endpoints: { ...endpoints, taskLifecycle: 2, declaredCommand: 1, transferAdmission: 1, taskManualShell: 1, planCodeScope: 1 },
    actionEndpoints: { 'register-code-sync-proof': true } };
  const probes = { [worker]: { status: 'ok', capabilities } };
  const version = { fingerprint, manifestDigest: fingerprint, codeSyncProofId: 'd'.repeat(64),
    codeSyncProofRuntimeGeneration: '1|2|3', files: Object.keys(manifest) };
  const state = { workerVersions: { [worker]: version } };
  const client = { postWorkerAction: async (id, method, request) => { sent.push({id, method, request}); } };
  const branch = inBranch ? { root: f.root, client, setup: { workerTunnels: f.workers }, targets: f.workers,
    workerProbes: probes, lastCodeSyncState: state, scheduler: {}, taskSnapshots: new Map([[worker, { capabilities: { taskLifecycle: 2 } }]]),
    assertCurrent() {}, dispatchAssertCurrent() {}, assertPlanPermission() {}, async verifySshBindings() {}, async assertScopeCurrent() {} } : undefined;
  Object.assign(f.host, sandbox.methods, { taskLifecycleProtocol: 2, distributedQueueGeneration: 1,
    client: inBranch ? { postWorkerAction: () => assert.fail('unexpected parent transport') } : client,
    lastCodeSyncState: inBranch ? {} : state, lastWorkerProbes: inBranch ? {} : probes,
    submissionWorkerProbes: async (_targets, current) => { assert.equal(current, branch); return probes; },
    workerActionTargets: () => f.workers, enabledWorkerConfigs: () => f.workers, schedulerSettings: () => ({}),
    loadBranchQueueForMutation: async () => f.old, hostOperationLease: {}, withQueueWriteResource: async (_root, run) => run(),
    withRemoteActionResource: async (_worker, _action, _request, run) => run(),
    buildDistributedJobCodeManifest: async (root, executionOnly, current) => {
      assert.equal(root, f.root); assert.equal(executionOnly, true); assert.equal(current, branch); return manifest;
    } });
  return { host: f.host, capabilities, version, sent, manifest,
    send: shared => f.host.sendDistributedJob(plan, job, worker, '1', 'cmd', shared, branch) };
}

test('stale Worker proof or missing version evidence requires the original manifest without either proof ID', async () => {
  for (const mismatch of ['agentVersion', 'runtimeVersion', 'pluginVersion', 'missingGeneration', 'missingVersions']) {
    const f = proofDispatchFixture();
    if (mismatch === 'missingGeneration') delete f.version.codeSyncProofRuntimeGeneration;
    else if (mismatch === 'missingVersions') for (const key of ['agentVersion','runtimeVersion','pluginVersion']) delete f.capabilities[key];
    else f.capabilities[mismatch] = 'updated';
    await f.send();
    assert.equal(f.sent.length, 1);
    const { request } = f.sent[0];
    assert.equal(request.codeManifest, f.manifest);
    assert.equal(request.commandId, 'cmd');
    for (const key of ['codeSyncProofId','manifestDigest','codeScopeFingerprint','codeScopeProofId','codeScopeManifestDigest'])
      assert.equal(Object.hasOwn(request, key), false, mismatch + ': ' + key);
  }
});

test('branch dispatch uses its own runtime and refuses unreadable, incomplete or different original sources before sending', async () => {
  const f = proofDispatchFixture(true);
  f.capabilities.runtimeVersion = 'updated';
  const unsent = error => error.dispatchNotSent === true && /重新同步/.test(error.message);
  await assert.rejects(f.send(async () => { throw Error('read failed'); }), unsent);
  await assert.rejects(f.send(async () => ({ 'models/train.py': { ...f.manifest['models/train.py'], size: 9 } })), unsent);
  f.version.files = ['wrong.py'];
  await assert.rejects(f.send(), unsent);
  assert.equal(f.sent.length, 0);
  f.version.files = Object.keys(f.manifest);
  await f.send();
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].request.codeManifest, f.manifest);
  assert.equal(f.sent[0].request.codeScopeProofId, undefined);
});

test('a runtime change while awaiting the send lease cannot put the older proof on the wire', async () => {
  const f = proofDispatchFixture();
  f.host.withRemoteActionResource = async (_worker, _action, _request, run) => {
    f.capabilities.agentVersion = 'updated';
    return run();
  };
  await assert.rejects(f.send(() => assert.fail('the original proof is current before the lease')),
    error => error.dispatchNotSent === true && /运行版本/.test(error.message));
  assert.equal(f.sent.length, 0);
});

test("allocation is held only during a code write; running reconciliation continues and manifest identity stays mandatory", () => {
  const tick = source.slice(source.indexOf("async tickDistributedQueueCore("), source.indexOf("async patchDistributedJobArtifactState("));
  assert.ok(tick.indexOf("mergeDurableWorkerSnapshots") < tick.indexOf("dispatchHandoffAllowsWorkerLocal"));
  assert.ok(tick.indexOf("dispatchHandoffAllowsWorkerLocal") < tick.indexOf("allocateAvailable"));
  assert.doesNotMatch(tick, /dispatchFingerprint/);
  const sync = source.slice(source.indexOf("async syncCodeTargets("), source.indexOf("codeSyncWarmProofKey(" , source.indexOf("async safeWorkerCodeSyncTargets(")));
  assert.match(sync, /dispatchInFlight[\s\S]*boundedPromise/);
  assert.match(sync, /safeWorkerCodeSyncTargets/);
  // 交接 gate：同步侧只等已拥有所有权的派发，并在 finally 里同时回收同步意图与写入计数。
  assert.doesNotMatch(sync, /this\.distributedQueueTickPromise/, "代码同步不得再等整轮 tick");
  assert.match(sync, /finally \{[\s\S]*this\.endCodeUploadHandoffLocal\(codeUploadHandoff\?\.uploadId\);[\s\S]*this\.codeSyncInFlight--;/);
  const send = source.slice(source.indexOf("async sendDistributedJob("), source.indexOf("async tickDistributedQueueCore("));
  assert.match(send, /fingerprintFromManifest\(codeManifest\) !== plan\.codeFingerprint/);
});
