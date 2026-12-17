
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ts = require("typescript");
const { ProjectGateway } = require("../../dist/mcp/ProjectGateway.js");
const { createProjectAuthorization } = require("../../dist/mcp/ProjectAuthorization.js");
const root = path.resolve(__dirname, "../..");
const load = name => fs.readFileSync(path.join(root, name), "utf8");
const emit = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const helpers = {};
new Function("exports", emit(load("src/tunnel/WorkerProjectPaths.ts")))(helpers);
const { workerProjectPathIssue } = helpers;
const hostSource = load("src/extension/McpHost.ts");
const currentWorkers = new Function("workerProjectPathIssue",
  emit(hostSource.slice(hostSource.indexOf("function currentWorkers("), hostSource.indexOf("export function mcpOperations("))) + "\nreturn currentWorkers;")(workerProjectPathIssue);
const source = load("src/extension/legacy.ts");
const configSource = source.slice(source.indexOf("    async apiConfigSet("), source.indexOf("    async apiConfigReset("));
const schema = { type: "array", scope: "application" };
const key = "simpleExperiment.tunnel.workerTunnels";
const original = { id: "fixture", workerHost: "fixture.invalid", workerUser: "fixture", workerSshPort: 22,
  agentProjectDir: "/srv/project", projectWorkDir: "/srv/project/" };
const valid = { ...original, agentProjectDir: "/srv", projectWorkDir: "/srv/project" };

test("Worker directories distinguish proper children from equal or unrelated roots", () => {
  assert.match(workerProjectPathIssue(original), /父目录之下/);
  assert.match(workerProjectPathIssue({ ...original, projectWorkDir: "/srv//project" }), /父目录之下/);
  assert.match(workerProjectPathIssue({ ...original, projectWorkDir: "/srv/project-other/file" }), /父目录内/);
  assert.match(workerProjectPathIssue({ ...original, projectWorkDir: "/srv/project/../escape" }), /父目录内/);
  assert.equal(workerProjectPathIssue(valid), undefined);
  assert.equal(workerProjectPathIssue({ agentProjectDir: "/srv" }), undefined);
});

test("MCP Worker settings reject invalid saves and repair old bad paths without authorizing remote work", async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "g007-worker-path-"));
  let stored = [original], writes = 0, remote = 0;
  const config = { get: () => stored, update: async (_name, value, target) => {
    assert.equal(target, 1); writes++; stored = value;
  } };
  const args = {
    workerProjectPathIssue,
    vscode: { workspace: { getConfiguration: () => config, workspaceFolders: [{ uri: workspace }] }, Uri: { file: value => value }, ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 } },
    API_CONFIG_NAMESPACE: "simpleExperiment", API_CONFIG_PREFIX: "simpleExperiment.", API_SECRET_CONFIG_KEYS: new Set(),
    stringField: (row, k) => row[k] ?? "", validateApiConfigValue: (_key, _schema, value) => assert.ok(Array.isArray(value)), confirmationRequired: () => Error("confirmation"),
  };
  const configSet = new Function(...Object.keys(args), emit("return ({" + configSource + "}).apiConfigSet;"))(...Object.values(args));
  const host = {
    refreshSharedConnectionSettings() {}, enabledWorkerConfigs: () => stored, get setupConfig() { return { workerTunnels: stored }; },
    workerCodeSyncTarget(worker) {
      remote++;
      const issue = workerProjectPathIssue(worker); if (issue) throw Error(issue);
      return { id: worker.id, host: worker.workerHost, user: worker.workerUser, port: worker.workerSshPort, remotePath: worker.projectWorkDir };
    },
    workerCodeSyncTargets() { return stored.map(worker => this.workerCodeSyncTarget(worker)); },
    captureProjectContext: () => ({ root: workspace }), projectContextIsCurrent: owner => owner.root === workspace,
    apiConfigDefinition: () => ({ schema }), apiConfigUpdateTarget: () => 1, apiConfigValue: c => c.get(), postState() {},
  };
  const gateway = new ProjectGateway({ root: () => workspace, store: { get: () => createProjectAuthorization(workspace) },
    workers: (a, b) => currentWorkers(host, a, b), methods: () => ({ "config.set": params => configSet.call(host, params) }) });
  assert.throws(() => currentWorkers(host), /父目录之下/);
  assert.equal(remote, 1);
  const localOnly = currentWorkers(host, false, true);
  assert.equal(localOnly[0].projectRoot, "");
  assert.equal(localOnly[0].id, "fixture");
  await assert.rejects(gateway.call("configuration_set", { key, scope: "global", value: [original] }), /父目录之下/);
  assert.equal(writes, 0);
  const receipt = await gateway.call("configuration_set", { key, scope: "global", value: [valid] });
  assert.equal(receipt.ok, true);
  assert.equal(writes, 1);
  assert.equal(remote, 1, "a local repair must not resolve invalid remote endpoints");
  assert.equal(currentWorkers(host)[0].projectRoot, "/srv/project");
});

test("UI setup validates a replacement Worker batch before touching global settings", () => {
  const setup = source.slice(source.indexOf("    async applySetupDraft("), source.indexOf("    async persistGlobalResourcePrefix("));
  assert.ok(setup.indexOf("workerProjectPathIssue(worker)") >= 0);
  assert.ok(setup.indexOf("workerProjectPathIssue(worker)") < setup.indexOf("await this.persistGlobalResourcePrefix"));
  assert.ok(setup.indexOf("workerProjectPathIssue(worker)") < setup.indexOf("this.setupConfig = next"));
});
