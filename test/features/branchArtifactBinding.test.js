"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), path = require("node:path"), os = require("node:os");
require("../_helpers/registerTsRequire");
const { CompletedJobSyncHost } = require("../../src/extension/CompletedJobSyncHost.ts");
const { canonicalProjectId } = require("../../src/features/DistributedPlanQueue.ts");
const { completionIdentity } = require("../../src/features/VerifiedCompletion.ts");

test("branch completed-artifact synchronization uses only its frozen Worker targets", async () => {
  const root = path.resolve("branch-artifact-fixture");
  const job = { index: 0, workerId: "a", commandId: "cmd", outputDir: "work_dirs/run", outputs: [], command: "run", workingDirectory: ".",
    status: "completed", lifecycleProtocol: 2, completionState: "verified", artifacts: {} };
  const plan = { id: "p", planFile: "p.yaml", projectId: canonicalProjectId(root), jobs: [job] };
  job.verifiedCompletion = { schemaVersion: 1, identity: completionIdentity(plan, job), verifiedAt: new Date().toISOString(), exitCode: 0 };
  const targets = ["a", "b"].map(id => ({ id, host: id + "-alias", user: "branch", port: 2222,
    remotePath: "/branch", sshBinding: { hostname: id + ".example" } }));
  let scopeChecks = 0;
  const branch = { root, allowedPlanIds: new Set(["p"]), assertPlanPermission: () => {}, assertScopeCurrent: async () => {},
    artifactScopeRecheck: async () => { scopeChecks++; } };
  let observed;
  const h = { context: { globalStorageUri: { fsPath: path.join(os.tmpdir(), "branch-artifact-" + require("node:crypto").randomUUID()) } },
    branchCodeSyncTargets: input => { assert.equal(input, branch); return targets; },
    workerCodeSyncTargets: () => assert.fail("must not use the active project's targets"),
    loadBranchQueueForMutation: async () => ({ plans: [plan] }),
    artifactAdmissionResources: (id, scopes) => scopes.map(scope => ({ server: id, project: "/branch", target: "/branch/" + scope })),
    hostOperationLease: { acquire: async () => ({ assertHeld: async () => {}, release: async () => {} }) },
    mergeLatestWorkerVersions: async (_root, actualTargets) => { observed = actualTargets; return { errors: [], files: {} }; },
    patchDistributedJob: async () => true };
  const result = await new CompletedJobSyncHost(h, root, () => true, branch).run(["work_dirs"]);
  assert.equal(result.synced, 1); assert.deepEqual(result.errors, []);
  assert.equal(observed, targets); assert.equal(observed[1].sshBinding.hostname, "b.example"); assert.ok(scopeChecks > 0);
});

test("branch artifact read uses the selected task and explicit source binding", async () => {
  const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), crypto = require('node:crypto');
  const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
  const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
  const provider = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
  const method = provider.members.find(node => node.name?.getText(ast) === 'readBranchJobArtifactFromUi');
  const bytes = Buffer.from('branch output'), hash = crypto.createHash('sha256').update(bytes).digest('hex');
  const job = { index: 0, workerId: 'w', commandId: 'cmd', outputDir: 'work/out', outputs: [] };
  const plan = { id: 'p', planFile: 'p.yaml', jobs: [job] }, queue = { plans: [plan] };
  const binding = { alias: 'branch-alias', hostname: 'actual-host', user: 'branch-user', port: 2222 };
  const branch = { root: 'branch-root', assertCurrent() {}, client: { disconnect: async () => {} } };
  let input = 'work/out/value.txt', request, document, altered = false, fileSize = bytes.length, downloaded;
  const confirmations = [], notices = [];
  const publication = { completed: [input], notWritten: [], needsReview: [], retainedStaging: { files: 1, bytes: 12, unverified: 0 } };
  const environment = { Buffer, crypto, TextDecoder, stringField: (obj, key) => obj[key],
    mcpInvocation: require('../../src/mcp/Invocation.ts').mcpInvocation,
    mappedStagingNotice: require('../../src/core/SimpleSftpProgressWait.ts').mappedStagingNotice,
    fs: { lstat: async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); } },
    safeWorkspaceChildPath: (root, relative) => `${root}/${relative}`,
    UiCommandCancelled: Error, safeSyncPath: value => { if (!value || value.includes('..')) throw Error('unsafe'); return value; },
    SshTransportIdentity_1: { assertOpenSshBinding: async value => assert.equal(value, binding) },
    vscode: { window: { showQuickPick: async rows => rows[0], showInputBox: async () => input,
      showTextDocument: async value => { document = value; },
      showWarningMessage: async (_title, options, action) => { assert.equal(options.modal, true); confirmations.push(action); return action; },
      showInformationMessage: text => notices.push(text) }, workspace: { openTextDocument: async value => value } } };
  const script = ts.transpileModule(`class Host { ${method.getText(ast)} }; Host`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(script, environment), host = new Host();
  Object.assign(host, { assertBranchDispatchRoot: value => value, captureProjectContext: () => ({}),
    projectContextIsCurrent: () => true, openBranchExecutionScope: async () => branch,
    loadBranchQueueForMutation: async () => queue, bindBranchSshRound: async () => {},
    branchCodeSyncTargets: () => [{ id: 'w', remotePath: '/branch', sshBinding: binding }],
    simpleSftpCapability: async () => ({ methodOptions: { 'sync.downloadMappedPaths': {
      memoryGeneralFiles: 1, projectBoundTarget: 1, resolvedSshBinding: 1, projectBoundExactStream: 1 } } }),
    verifiedSftpProjectInventory: async value => { assert.equal(value.source.host, 'branch-alias');
      return { files: { 'work/out/value.txt': { size: fileSize, sha256: hash } } }; },
    simpleSftpApiCall: async (_method, params) => { if (!params.memoryOnly) { downloaded = params; return { ok: true, publication,
      entries: [{ remotePath: input, bytes: fileSize, sha256: hash }] }; } request = params; return { ok: true, memoryOnly: true,
      entries: [{ remotePath: input, dataBase64: (altered ? Buffer.from('wrong content') : bytes).toString('base64') }] }; } });
  await host.readBranchJobArtifactFromUi({ branchRoot: 'branch-root' });
  assert.equal(document.content, 'branch output'); assert.equal(request.server.host, 'branch-alias');
  assert.equal(request.server.taskObservationRoot, '/branch');
  assert.equal(request.projectBinding.localRoot, 'branch-root'); assert.equal(request.projectBinding.remoteRoot, '/branch');
  const api = await host.readBranchJobArtifactFromUi({ apiRead: true, branchRoot: 'branch-root', workflowId: 'p',
    workerId: 'w', commandId: 'cmd', path: 'work/out/value.txt' });
  assert.equal(api.content, 'branch output'); assert.equal(api.commandId, 'cmd');
  altered = true;
  await assert.rejects(host.readBranchJobArtifactFromUi({ branchRoot: 'branch-root' }), /产物内容在读取期间发生变化/);
  altered = false;
  input = 'other/value.txt'; request = undefined;
  await assert.rejects(host.readBranchJobArtifactFromUi({ branchRoot: 'branch-root' }), /声明产物范围/);
  assert.equal(request, undefined);
  input = 'work/out/value.txt'; fileSize = 4 * 1024 * 1024 + 1;
  const result = await host.readBranchJobArtifactFromUi({ branchRoot: 'branch-root' });
  assert.deepEqual(confirmations.slice(-2), ['确认选择', '确认下载']);
  assert.equal(result.publication, publication);
  assert.match(notices[0], /保留暂存 1 个文件，12 字节/);
  assert.equal(downloaded.entries[0].remotePath, 'work/out/value.txt'); assert.equal(downloaded.entries[0].bytes, fileSize);
  assert.equal(downloaded.entries[0].sha256, hash); assert.equal(downloaded.server.host, 'branch-alias');
  assert.equal(downloaded.projectBinding.localRoot, 'branch-root'); assert.equal(downloaded.projectBinding.remoteRoot, '/branch');
  assert.equal(downloaded.confirm, true);
});
