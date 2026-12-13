const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require("../_helpers/registerTsRequire");
const { normalizeDistributedProjectContract } = require("../../src/features/DistributedProjectContract.ts");
const queue = require("../../src/features/DistributedPlanQueue.ts");
const { runAllPlans } = require("../../src/extension/SelectedPlanBatchHost.ts");

const source = fs.readFileSync(require.resolve("../../src/extension/legacy.ts"), "utf8");
const ast = ts.createSourceFile("extension.ts", source, ts.ScriptTarget.Latest, true);
const members = new Map();
function collect(node) {
  if (ts.isMethodDeclaration(node)) members.set(node.name.getText(ast), node);
  ts.forEachChild(node, collect);
}
collect(ast);
function productionMethod(name) {
  const node = members.get(name);
  assert.ok(node, name);
  const code = ts.transpileModule(`class Subject { ${node.getText(ast)} }`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function("operationResultPlanFile", `${code}; return Subject.prototype.${name};`)(
    body => body.planFile || body.options?.planFile || "",
  );
}
const eligible = productionMethod("distributedPlanEligible");
const primary = productionMethod("selectDistributedPlanPrimary");
const preflightTarget = productionMethod("ensureWorkerPoolPlanTarget");
function submissionFixture() {
  const methods = ["enqueueDistributedPlan", "bindDeclaredBranchSource", "queueGitProvenance", "stripGitUrlCredentials", "verifyBranchHeadBinding"];
  const fingerprint = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "fingerprintFromManifest");
  const code = ts.transpileModule(`${fingerprint.getText(ast)}
    class Subject { ${methods.map(name => members.get(name).getText(ast)).join("\n")} }`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const root = require("node:path").resolve(__dirname, "../..");
  const git = { identity: undefined, runner: undefined };
  const { Subject, fingerprintFromManifest } = new Function("WorkflowBinding", "workspaceRoot", "planValidationFromResult", "operationResultPlanFile",
    "makeOpId", "DistributedPlanQueue", "DistributedSchedulingPolicy", "cleanupStablePlanId", "fs", "path", "submissionLeaseContext",
    "crypto", "samePath", "canonicalComparablePath", "readGitIdentityProbe", "PlanCodeScopeHost", "BranchHeadBinding",
    `${code}; return { Subject, fingerprintFromManifest };`)(
    { bindWorkflowWorkspace: () => ({}), assertWorkflowWorkspace: () => {} }, () => root, value => value,
    body => body.planFile, () => "flow", queue, { schedulingMode: value => value }, () => "stable",
    { readFile: async () => "plan_id: example" }, require("node:path"), {getStore:()=>undefined},
    require("node:crypto"), (a,b) => a === b, value => value, cwd => { assert.equal(cwd, root); return git.identity; },
    require("../../src/extension/PlanCodeScopeHost.ts"),
    { ...require("../../src/project/BranchHeadBinding.ts"), runGitBinary: (...args) => git.runner(...args) });
  let saved = queue.emptyDistributedQueue();
  const host = Object.assign(new Subject(), {
    taskLifecycleProtocol: 2, workerActionTargets: () => [{ id: "worker" }],
    submissionWorkerProbes: async () => ({ worker: { capabilities: { endpoints: {
      taskLifecycle: 2, declaredCommand: 1, declaredJobPaths: true, formalJobIdentityEnv: 1, taskShellEnvironment: 1, taskManualShell: 1, projectManagedValidation: 1,
    } } } }),
    lastCodeSyncState: { fingerprint: "code" }, loadDistributedQueue: async () => saved,
    assertPlanSubmissionWorkers: async () => {}, branchProjectService: () => ({ registeredRootId: () => undefined }),
    saveDistributedQueue: async (_root, next) => { saved = next; },
    commitIsolatedEnqueueLocal: async () => {}, postState: () => {},
  });
  return { root, host, git, fingerprintFromManifest };
}
test("submission persists the actual command returned by PLAN validation", async () => {
  const { host } = submissionFixture();
  const method = host.enqueueDistributedPlan;
  const result = await method.call(host, { planFile: "plans/a.yaml", planRevision: "rev" }, { jobs: [{
    index: 0, name: "analysis", command: "python analyze.py --size 8", working_dir: ".", outputs: [], output_dir: "work/run",
    worker: "worker", environment: "/env/analysis", gpu: "1",
  }] }, true);
  assert.equal(result.enqueued, true);
  const saved = await host.loadDistributedQueue();
  assert.equal(saved.plans[0].executionSource, undefined);
  assert.equal(saved.plans[0].gitProvenance, undefined);
  assert.equal(saved.plans[0].jobs[0].command, "python analyze.py --size 8");
  assert.equal(saved.plans[0].jobs[0].workingDirectory, ".");
  assert.deepEqual(saved.plans[0].jobs[0].outputs, []);
  assert.equal(saved.plans[0].jobs[0].automaticWorkerId, "worker");
  assert.equal(saved.plans[0].jobs[0].environment, "/env/analysis");
  assert.equal(saved.plans[0].jobs[0].requestedGpuId, "1");
  assert.equal(saved.plans[0].jobs[0].seed, undefined);
  await assert.rejects(method.call(host, { planFile: "plans/a.yaml", planRevision: "rev" }, { jobs: [{
    index: 0, name: "analysis", command: "echo ok", working_dir: ".", outputs: [], output_dir: "work/other", worker: "absent",
  }] }, true), /Worker 未启用或不存在/);
});
function declaredBranchFixture() {
  const { root, host, git, fingerprintFromManifest } = submissionFixture();
  const record = { workspaceRoot: root, branch: "feature/demo", id: "branch" };
  host.branchProjectService = () => ({ registeredRootId: () => record.id, registeredBranch: () => record, registeredBranchFresh: () => record });
  const planFile = "plans/a.yaml";
  const files = { [planFile]: "plan_id: example", "analyze.py": "print(42)" };
  const manifest = Object.fromEntries(Object.entries(files).map(([name, content]) => [name,
    { size: Buffer.byteLength(content), sha256: require("node:crypto").createHash("sha256").update(content).digest("hex") }]));
  const revision = manifest[planFile].sha256;
  const fingerprint = fingerprintFromManifest(manifest);
  host.lastCodeSyncState = { fingerprint, scope: "run", workerVersions: { worker: { fingerprint } } };
  host.buildDistributedJobCodeManifest = async (cwd, executionOnly) => {
    assert.equal(cwd, root); assert.equal(executionOnly, true); return manifest;
  };
  git.identity = { toplevel: root, branch: record.branch, headCommit: "a".repeat(40), dirty: true,
    remotes: [{ name: "origin", url: "https://secret@example.org/demo" }] };
  const body = { workspace: root, planFile, planRevision: revision };
  const validation = { jobs: [{ index: 0, name: "analysis", command: "python analyze.py", working_dir: ".", outputs: [], output_dir: "work/run" }] };
  const submit = branch => host.enqueueDistributedPlan(body, validation, true, "", 0, "", undefined, branch);
  return { root, host, git, files, manifest, body, submit };
}
test("declared project submission without vscode.git freezes the verified manifest for the actual HEAD check", async () => {
  const { root, host, git, files, manifest, submit } = declaredBranchFixture();
  assert.equal((await submit()).enqueued, true);
  const [plan] = JSON.parse(JSON.stringify((await host.loadDistributedQueue()).plans));
  assert.deepEqual(plan.executionSource.manifest, manifest);
  assert.equal(plan.gitProvenance.dirty, true);
  assert.equal(plan.gitProvenance.originUrl, "https://example.org/demo");
  const blobs = Object.keys(files).map((name, index) => [String(index + 1).repeat(40), name]);
  git.runner = async ([command], cwd, input) => {
    assert.equal(cwd, root);
    let output;
    if (command === "rev-parse") output = git.identity.headCommit;
    else if (command === "ls-tree") output = blobs.map(([id, name]) => "100644 blob " + id + "\t" + name + "\0").join("");
    else {
      assert.equal(command, "cat-file");
      output = input.trim().split("\n").map(id => {
        const data = files[blobs.find(([oid]) => oid === id)[1]];
        return id + " blob " + Buffer.byteLength(data) + "\n" + data + "\n";
      }).join("");
    }
    return { code: 0, stdout: Buffer.from(output) };
  };
  const { state } = await host.verifyBranchHeadBinding(root, plan);
  assert.equal(state.ok, true);
  assert.equal(state.sameRunCommit, true);
  assert.equal(state.coveredFiles, 2);
  files["analyze.py"] = "print(43)";
  assert.equal((await host.verifyBranchHeadBinding(root, plan)).state.ok, false);
});
test("explicit branch submission reuses the final fingerprint check and never fills a historical row", async () => {
  const { root, host, manifest, body, submit } = declaredBranchFixture();
  const branch = { root, targets: host.workerActionTargets(), lastCodeSyncState: host.lastCodeSyncState,
    assertCurrent() {}, submissionAssertCurrent() {}, async assertScopeCurrent() {} };
  host.buildDistributedJobCodeManifest = () => assert.fail("the branch manifest is already available");
  host.loadBranchQueueForMutation = host.loadDistributedQueue;
  host.currentBranchPlanSummary = async () => ({ revision: body.planRevision });
  host.localDistributedCodeFingerprint = async () => {
    branch.pendingPlanSubmissionManifest = { manifest };
    return branch.lastCodeSyncState.fingerprint;
  };
  assert.equal((await submit(branch)).enqueued, true);
  const [plan] = (await host.loadDistributedQueue()).plans;
  assert.deepEqual(plan.executionSource.manifest, manifest);
  delete plan.executionSource;
  delete plan.gitProvenance;
  assert.equal((await submit(branch)).enqueued, true);
  assert.equal(plan.executionSource, undefined);
  assert.equal(plan.gitProvenance, undefined);
});
test("declared registered branches reject changed code, PLAN, Worker proof or Git identity before queue save", async () => {
  const { host, body, manifest, git, submit } = declaredBranchFixture();
  const revision = body.planRevision;
  body.planRevision = "b".repeat(64);
  await assert.rejects(submit(), /分支源码清单/);
  body.planRevision = revision;
  manifest["analyze.py"].size++;
  await assert.rejects(submit(), /分支源码清单/);
  manifest["analyze.py"].size--;
  const sync = host.lastCodeSyncState;
  sync.workerVersions.worker.fingerprint = "other";
  await assert.rejects(submit(), /分支源码清单/);
  sync.workerVersions.worker.fingerprint = sync.fingerprint;
  const identity = git.identity;
  for (const change of [{ branch: "other" }, { toplevel: "elsewhere" }, { headCommit: "" }, { error: "status failed" }]) {
    git.identity = { ...identity, ...change };
    await assert.rejects(submit(), /Git 根目录/);
  }
  assert.equal((await host.loadDistributedQueue()).plans.length, 0);
});
test("dispatch sends the saved command with the selected Worker context", async () => {
  const node = members.get("sendDistributedJob");
  const code = ts.transpileModule(`class Subject { ${node.getText(ast)} }`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const root = require("node:path").resolve(__dirname, "../..");
  const method = new Function("workspaceRoot", "DistributedPlanQueue", "GpuQuotaScheduling", "vscode", "AgentTmuxPolicy_1",
    "durableCodeProofRequestFields", "DistributedSchedulingPolicy", `${code}; return Subject.prototype.sendDistributedJob;`)(
    () => root, queue, { quotaSettings: () => ({}) }, { workspace: { getConfiguration: () => ({}) } },
    { normalizeRemoteTmuxSessionPrefix: value => value }, () => ({ codeSyncProofId: "proof" }),
    { schedulingMode: value => value });
  const endpoints = { declaredCommand: 1, transferAdmission: 1, declaredJobPaths: true, formalJobIdentityEnv: 1, taskShellEnvironment: 1, taskManualShell: 1,
    projectManagedValidation: 1, gpuQuotaScheduling: 1, gpuMemoryBudgetScheduling: 1 };
  let sent, conflict;
  const host = {
    captureProjectContext: () => ({ root }), projectContextIsCurrent: () => true, distributedQueueGeneration: 1,
    client: { postWorkerAction: async (_worker, _action, request) => { sent = request; } },
    unifiedDomainState: () => ({ active: false }), taskLifecycleProtocol: 2,
    submissionWorkerProbes: async () => ({ worker: { capabilities: { agentVersion: "1", runtimeVersion: "1", pluginVersion: "1", endpoints, actionEndpoints: { "register-code-sync-proof": true } } } }),
    lastWorkerProbes: { worker: { capabilities: { actionEndpoints: { "register-code-sync-proof": true } } } },
    lastCodeSyncState: { workerVersions: { worker: { fingerprint: "code", files: [], codeSyncProofId: "a".repeat(64), codeSyncProofRuntimeGeneration: "1|1|1" } } },
    workerActionTargets: () => [{ id: "worker", condaEnv: "research" }], enabledWorkerConfigs: () => [{ id: "worker" }],
    schedulerSettings: () => ({}), ensureDispatchHandoffForSendLocal: () => false, assertDispatchHandoffSendAllowedLocal() {},
    markDispatchHandoffTransmissionLocal() {}, observeDispatchHandoffTransportLocal() {}, assertArtifactSyncPathsIdle() {},
    withRemoteActionResource: async (_worker, _action, _request, fn) => fn(), assertPendingTransfersOutsideTaskPaths: async () => {},
    lastWorkerTaskSnapshots: new Map([[`${root}\u0000worker`, { capabilities: { taskLifecycle: 2 } }]]),
    planCleanupHosts: new Map([[root, { conflictingPath: () => conflict }]]),
  };
  const job = { index: 0, case: "analysis", command: "python analyze.py --size 8", workingDirectory: ".", outputs: [], environment: "/env/analysis",
    outputDir: "work/run", lifecycleProtocol: 2, globalJobId: "flow:0" };
  const result = await method.call(host, { id: "flow", projectId: "p", planFile: "plans/a.yaml", revision: "rev",
    codeFingerprint: "code", resultPathPolicy: "declared", jobs: [job] }, job, "worker", "0", "cmd");
  assert.equal(result.status, "unknown");
  assert.equal(sent.command, job.command);
  assert.equal(sent.workingDirectory, ".");
  assert.deepEqual(sent.outputs, []);
  assert.equal(sent.condaEnv, "/env/analysis");
  assert.equal(sent.gpuId, "0");
  assert.equal(sent.executionMode, undefined);
  conflict = 'worker:work/run'; sent = undefined;
  await assert.rejects(method.call(host, { id: "flow", projectId: "p", planFile: "plans/a.yaml", revision: "rev",
    codeFingerprint: "code", resultPathPolicy: "declared", jobs: [job] }, job, "worker", "0", "cmd"), /输出路径正在清理/);
  assert.equal(sent, undefined);
});
test("submission detects active operations on optional declared outputs", () => {
  const { assertLaunchObservations } = require("../../src/features/WorkerTaskQuery.ts");
  const snapshot = { workerId: "worker", queryComplete: true, capabilities: { taskLifecycle: 2 },
    cleanupExecutors: [{ relativePath: "shared/results", windowId: "cleanup" }] };
  const jobs = [{ output_dir: "work/run", outputs: ["shared/results/report.txt"] }];
  assert.throws(() => assertLaunchObservations([snapshot], jobs), /ACTIVE_CLEANUP_WINDOW/);
  snapshot.cleanupExecutors = [];
  snapshot.tasks = [{ outputDir: "other", outputs: ["shared/results"], tmuxWindowId: "task", observation: { tmux: { dead: false } } }];
  assert.throws(() => assertLaunchObservations([snapshot], jobs), /ACTIVE_TMUX_TASK/);
});
test('native lifecycle routes formal jobs in every configured topology through the same queue, independent of research prefixes',()=>{
  for(const mode of ['single_worker','worker_pool','hub_worker']) {
    const host=provider({distributedResults:false,distributed:{planPrefixes:['other/']}},mode);host.taskLifecycleProtocol=2;
    assert.equal(eligible.call(host,'experiments/plans/formal.yaml'),true);
    assert.equal(eligible.call(host,'../foreign.yaml'),false);
  }
});

// Replay the actual submission branch, including its chooser and final routing.
const submission = members.get("runActionCommandCore").body.statements.find(node =>
  ts.isIfStatement(node) && node.expression.getText(ast) === "PLAN_SUBMISSION_COMMANDS.has(command)");
assert.ok(submission);
const routingStatements = submission.thenStatement.statements.filter(node => {
  const text = node.getText(ast);
  return text.startsWith('const distributedPlan =') ||
    ts.isIfStatement(node) && node.expression.getText(ast) === "distributedPlan";
});
assert.equal(routingStatements.length, 3);
const route = new Function("operationResultPlanFile", `return async function(command, body, plan, message) {
  const workflowBinding = { workspace: body.workspace };
  ${routingStatements.map(node => node.getText(ast)).join("\n")}
};`)(body => body.planFile || body.options?.planFile || "");

function provider(rules = { distributedResults: true }, mode = "worker_pool") {
  return {
    localPlanMetadata: { detectedProject: { adapterRules: rules } },
    projectTopologyAssessment: () => ({ mode }),
    assertPlanTopologyReady: () => ({ mode }),
    distributedProjectContract: () => normalizeDistributedProjectContract(rules.distributed || {}),
    distributedPlanEligible: eligible,
  };
}

test("automatic distribution accepts tuning and arbitrary relative Plan directories by default", () => {
  const host = provider();
  for (const file of ["experiments/plans/comparison_tuning/method.yaml", "experiments/plans/ablation/method.yml", "custom_plans/search.yaml", "experiments\\plans\\comparison\\method.yaml"]) {
    assert.equal(eligible.call(host, file), true, file);
  }
  assert.equal(eligible.call(provider({ distributedResults: false }), "custom_plans/search.yaml"), false);
  assert.equal(eligible.call(provider(undefined, "single_worker"), "custom_plans/search.yaml"), false);
  assert.equal(eligible.call(provider(undefined, "hub_worker"), "custom_plans/search.yaml"), false);
  assert.equal(eligible.call(host, "custom_plans/search.json"), false);
  for (const file of ["../search.yaml", "/search.yaml", "C:/search.yaml", "plans/../search.yaml", "plans//search.yaml"]) {
    assert.equal(eligible.call(host, file), false, file);
  }
});

test("an explicit project Plan prefix still restricts automatic distribution", () => {
  const host = provider({ distributedResults: true, distributed: { planPrefixes: ["plans/formal/"] } });
  assert.equal(eligible.call(host, "plans/formal/train.yaml"), true);
  assert.equal(eligible.call(host, "plans/formal_other/train.yaml"), false);
  assert.equal(eligible.call(host, "plans/prepare.yaml"), false);
});

test("tuning Plan submission automatically validates on one Worker and allocates its jobs across the pool", async () => {
  const host = provider();
  const calls = [];
  const workers = ["worker-a", "worker-b", "worker-c"];
  const availability = workers.map((workerId, index) => ({ workerId, availableGpuIds: [[], ["0", "1", "2"], ["1"]][index] }));
  Object.assign(host, {
    client: { getGpu: async () => ({}) },
    schedulerSettings: () => ({}), availabilityPushTtlSeconds: () => 45,
    localWorkerAvailabilityRows: () => availability,
    lastWorkerProbes: Object.fromEntries(workers.map(id => [id, { status: "ok" }])),
    stampWorkerPoolManualTarget: (body, workerId) => { body.schedulerOwnerWorkerId = workerId; },
    selectDistributedPlanPrimary: primary,
    selectPlanSubmissionWorker: async () => { throw new Error("unexpected manual Worker chooser"); },
    finishDistributedPlanSubmission: async (_command, _message, _plan, body) => {
      calls.push(body.schedulerOwnerWorkerId);
      const jobs = Array.from({ length: 36 }, (_, index) => ({ index, case: `case-${Math.floor(index / 3)}`,
        command: `python analyze.py --index ${index}`, workingDirectory: '.', outputs: [], outputDir: `work_dirs/tuning/job-${index}` }));
      const pending = queue.enqueuePlan(queue.emptyDistributedQueue(), { planFile: body.planFile, revision: "revision", codeFingerprint: "code", jobs }, "run-tuning");
      const allocation = queue.allocateAvailable(pending, availability.map(row => ({ workerId: row.workerId, idleGpuIds: row.availableGpuIds, online: true, declaredJobPaths:true })));
      assert.equal(allocation.queue.plans[0].jobs.length, 36);
      assert.equal(allocation.dispatches.length, 4);
      assert.deepEqual(new Set(allocation.dispatches.map(job => job.workerId)), new Set(["worker-b", "worker-c"]));
      assert.equal(allocation.queue.plans[0].jobs.filter(job => job.status === "pending").length, 32);
    },
  });
  await route.call(host, "runPlan", { planFile: "experiments/plans/comparison_tuning/method.yaml" }, {}, {});
  assert.deepEqual(calls, ["worker-b"]);
});

test('failed declared commands are not automatically replayed', () => {
  const now=Date.now(), at=new Date(now).toISOString();
  let current=queue.enqueuePlan(queue.emptyDistributedQueue(),{projectId:'p',planFile:'plan.yaml',revision:'r',codeFingerprint:'code',
    jobs:[{index:0,case:'analysis',command:'python analyze.py',workingDirectory:'.',outputs:[],outputDir:'work/run'}]},'flow',at);
  const job=current.plans[0].jobs[0];
  Object.assign(job,{status:'failed',workerId:'worker',commandId:'original',runKey:'original',error:'command failed',finishedAt:at,trustedTerminalStatus:'failed'});
  current=queue.scheduleAutomaticJobRetries(current,[],'p',{now:now+30000,makeAttemptId:()=>{throw Error('unexpected retry');}});
  assert.equal(current.plans[0].jobs[0].commandId,'original');
  assert.equal(current.plans[0].jobs[0].status,'failed');
  assert.equal(queue.allocateAvailable(current,[{workerId:'worker',online:true,idleGpuIds:['0'],declaredJobPaths:true,codeFingerprint:'code'}]).dispatches.length,0);
});

test("run all uses the production automatic route with zero idle GPUs and later allocates across enabled Workers", async () => {
  const host = provider({}, "worker_pool"), context = { root: require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'se-routing-plans-')) };
  const fixtureFs=require('node:fs'),fixturePath=require('node:path');
  fixtureFs.mkdirSync(fixturePath.join(context.root,'experiments','plans'),{recursive:true});
  const plans=['a','b'].map(id=>{const planFile=`experiments/plans/${id}.yaml`,text=`command: echo ${id}\n`;
    fixtureFs.writeFileSync(fixturePath.join(context.root,planFile),text);return {planFile,revision:require('node:crypto').createHash('sha256').update(text).digest('hex')};});
  let pending = queue.emptyDistributedQueue(), inputs = 0;
  Object.assign(host, {
    taskLifecycleProtocol: 2, localOperations: {}, localDistributedCodeFingerprint: async () => "code",
    localPlanMetadata: { plans },
    captureProjectContext: () => context, projectContextIsCurrent: value => value === context,
    refreshLocalPlanMetadataForAction: async () => {},
    confirmPlanBatchRunSubmission: async () => {},
    workerActionTargets: () => [{ id: "worker-a" }, { id: "worker-b" }],
    lastWorkerProbes: { "worker-a": { status: "ok" }, "worker-b": { status: "ok" } },
    client: { getGpu: async () => ({}) }, schedulerSettings: () => ({}), availabilityPushTtlSeconds: () => 45,
    localWorkerAvailabilityRows: () => ["worker-a", "worker-b"].map(workerId => ({ workerId, availableGpuIds: [] })),
    stampWorkerPoolManualTarget: (body, workerId) => { body.schedulerOwnerWorkerId = workerId; },
    selectDistributedPlanPrimary: primary,
    selectPlanSubmissionWorker: async () => assert.fail("manual Worker chooser"),
    planSubmissionOperationId: message => message.clientActionId,
    withSubmissionLease: async (_id, work) => work(),
    runActionCommand: async (command, message) => route.call(host, command, { planFile: message.planFile }, {}, message),
    finishDistributedPlanSubmission: async (_command, message, _plan, body) => {
      inputs++;
      pending = queue.enqueuePlan(pending, { planFile: body.planFile, revision: "revision", codeFingerprint: "code",
        jobs: [0, 1].map(index => ({ index, case: "case", command: `python analyze.py --index ${index}`,
          workingDirectory: '.', outputs: [], outputDir: `work/${inputs}/${index}` })) }, `run-${inputs}`);
      host.localOperations[message.clientActionId] = { status: "queued", message: "local queue accepted" };
    },
  });
  assert.equal((await runAllPlans(host, {})).status, "completed");
  assert.equal(inputs, 2); assert.equal(pending.plans.length, 2);
  assert.equal(pending.plans.flatMap(plan => plan.jobs).filter(job => job.status === "pending").length, 4);
  const availability = ["worker-a", "worker-b"].map(workerId => ({ workerId, online: true, idleGpuIds: ["0"], declaredJobPaths: true }));
  const assigned = queue.allocateAvailable(pending, availability);
  assert.equal(assigned.dispatches.length, 2);
  assert.deepEqual(new Set(assigned.dispatches.map(job => job.workerId)), new Set(["worker-a", "worker-b"]));
});

test("standalone validation and dry-run use automatic primary selection for a distributed Plan", async () => {
  const host = provider();
  host.planSchedulerWorkerId = () => undefined;
  host.enabledWorkerConfigs = () => [{ id: "worker-b" }];
  host.lastWorkerProbes = { "worker-b": { status: "ok" } };
  host.missingWorkerActionCapabilities = () => [];
  host.selectDistributedPlanPrimary = async body => { body.schedulerOwnerWorkerId = "worker-b"; return "worker-b"; };
  const body = { planFile: "experiments/plans/comparison_tuning/method.yaml" };
  assert.equal(await preflightTarget.call(host, body, "校验"), "worker-b");
  assert.equal(body.schedulerOwnerWorkerId, "worker-b");
});

test("preflight preserves an already verified code-sync Worker instead of switching versions", async () => {
  const host = provider();
  Object.assign(host, {
    planSchedulerWorkerId: body => body.schedulerOwnerWorkerId,
    enabledWorkerConfigs: () => [{ id: "worker-a" }, { id: "worker-b" }],
    lastWorkerProbes: { "worker-a": { status: "ok" }, "worker-b": { status: "ok" } },
    missingWorkerActionCapabilities: () => [],
    stampWorkerPoolManualTarget: (body, workerId) => { body.schedulerOwnerWorkerId = workerId; },
    selectDistributedPlanPrimary: async () => { throw new Error("must preserve the verified code-sync owner"); },
  });
  const body = { planFile: "custom_plans/search.yaml", schedulerOwnerWorkerId: "worker-a" };
  assert.equal(await preflightTarget.call(host, body, "预演"), "worker-a");
});
