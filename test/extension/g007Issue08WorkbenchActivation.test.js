"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const manifest = require("../../package.json");
const workspace = path.join(__dirname, "../..");
const workbench = "simpleExperiment.openWorkbench";
const sidebar = "simpleExperiment.openPanel";

function moduleInFixture(relative, resolve, globals = {}) {
  const exports = {};
  const file = path.join(workspace, "src", relative);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const undefinedTimer = () => ({ unref() {} });
  vm.runInNewContext(code, {
    exports, require: resolve, process: { env: {} }, structuredClone,
    console: { log() {}, error() {}, warn() {} }, setTimeout: undefinedTimer, clearTimeout() {}, ...globals,
  }, { filename: file });
  return exports;
}

function setup(duplicate = false) {
  const errors = [], warnings = [], panels = [], bars = [], uris = [], calls = [], timers = new Map(), registrations = new Map();
  const original = () => "other";
  if (duplicate) registrations.set(workbench, original);
  const context = { subscriptions: [], extension: { id: "fixture.simpleexperiment" }, globalStorageUri: { fsPath: "D:/fixture" },
    globalState: { get: () => undefined, update: async () => {} } };
  const one = { root: "D:/fixture-workbench", generation: 2, signal: new AbortController().signal };
  const api = {
    workspace: { onDidChangeConfiguration: disposable, onDidChangeWorkspaceFolders: disposable },
    ViewColumn: { Active: 1 },
    env: { uriScheme: "vscode" },
    Uri: { from: value => ({ ...value, toString: () => value.scheme + "://" + value.authority + value.path }) },
    StatusBarAlignment: { Left: 1 },
    commands: {
      registerCommand(id, handler) {
        if (registrations.has(id)) throw new Error("already registered: " + id);
        registrations.set(id, handler);
        return { dispose() { if (registrations.get(id) === handler) registrations.delete(id); } };
      },
      executeCommand(id, ...args) {
        calls.push(id);
        return registrations.get(id)?.(...args);
      },
    },
    window: {
      registerWebviewViewProvider(id, provider) { assert.equal(id, "simpleExperiment.panel"); assert.equal(provider, host); return disposable(); },
      onDidChangeWindowState: disposable,
      showErrorMessage(text) { errors.push(text); },
      showWarningMessage(text) { warnings.push(text); },
      showInformationMessage: async () => undefined,
      createStatusBarItem() {
        const bar = { disposed: 0, show() {}, hide() {}, dispose() { this.disposed++; } };
        bars.push(bar);
        return bar;
      },
      registerUriHandler(handler) {
        const entry = { handler, disposed: 0 };
        uris.push(entry);
        return { dispose() { entry.disposed++; } };
      },
      createWebviewPanel(id, _title, column, options) {
        const panel = {
          id, viewColumn: column, options, visible: true, reveals: 0, disposed: 0, messages: [],
          onDidDispose(fn) { this.onClose = fn; return disposable(); },
          onDidChangeViewState() { return disposable(); },
          reveal() { this.reveals++; },
          dispose() { this.disposed++; this.onClose?.(); },
        };
        panel.webview = {
          onDidReceiveMessage(fn) { panel.receive = fn; return disposable(); },
          postMessage(message) { panel.messages.push(message); return Promise.resolve(true); },
        };
        panels.push(panel);
        return panel;
      },
    },
    extensions: { getExtension: () => undefined },
  };
  function disposable() { return { dispose() {} }; }
  const provider = {
    context, retainPanelContextWhenHidden: false, resolveWebviewView() {},
    openPanel() { return api.commands.executeCommand("simpleExperiment.panel.focus"); },
    captureProjectContext: () => ({ ...one }),
    projectContextIsCurrent: other => other.root === one.root && other.generation === one.generation,
    serverPlanProgress: () => [], enabledWorkerConfigs: () => [],
    buildState: () => ({ distributedPlans: [] }), extensionRuntimeVersionState: () => ({}),
    dispose() { calls.push("provider-dispose"); },
  };
  const needNoFallback = new Set(["experimentEditor", "panelLifecycleState", "experimentLogWindows", "experimentLogRequests",
    "startLocalApiServer", "reconcileStalePlanRunOperations", "runActivationOnboarding", "checkRemoteAgentVersionAndNotify"]);
  const host = new Proxy(provider, {
    get(target, key, receiver) {
      if (typeof key === "symbol" || Reflect.has(target, key) || needNoFallback.has(key)) return Reflect.get(target, key, receiver);
      return () => undefined;
    },
  });
  const notExpected = id => { throw new Error("Unexpected dependency " + id); };
  function flushEditor() {
    for (const [cb, ms] of [...timers]) if (ms === 120) { timers.delete(cb); cb(); }
  }
  const codex = moduleInFixture("extension/ExperimentCodex.ts", id => ({
    vscode: api, "node:crypto": require("node:crypto"), "node:fs/promises": require("node:fs/promises"),
    "node:path": path, "../mcp/ProjectAuthorization": {}, "./McpHost": {},
  })[id] ?? notExpected(id), { Buffer });
  const editor = moduleInFixture("extension/ExperimentEditor.ts", id => ({
    vscode: api, "node:path": path,
    "../ui/ExperimentWorkbench": { renderExperimentWorkbench: () => "<main>fixture editor</main>" },
    "../ui/ExperimentPlans": { experimentPlanProjection: () => ({}) },
    "../ui/ExperimentResources": {}, "./ExperimentActions": {}, "./ExperimentCodex": codex,
    "./ExperimentObservation": { observedPlans: (_host, input) => input.distributedPlans },
  })[id] ?? notExpected(id), {
    setTimeout(cb, ms) { timers.set(cb, ms); return cb; },
    clearTimeout(cb) { timers.delete(cb); },
  });
  const commands = moduleInFixture("factories/CommandFactory.ts", id => id === "vscode" ? api : notExpected(id));
  const routes = moduleInFixture("extension/ProviderCommands.ts", notExpected);
  const activation = moduleInFixture("extension/Activation.ts", id => ({
    vscode: api, "./ExperimentEditor": editor,
    "../factories/ServiceFactory": { DefaultServiceFactory: class {
      commands = new commands.DefaultCommandFactory();
      createPanelProvider() { return host; }
    } },
    "./ExtensionContext": { toFactoryContext: () => ({}) },
    "./ProviderCommands": routes,
    "../config/RenamedExtensionStateMigration": { migrateRenamedExtensionState: async () => {} },
  })[id] ?? notExpected(id));
  const legacy = { activate() { assert.fail("must not run legacy activation"); } };
  const facade = moduleInFixture("extension.ts",
    id => id === "./extension/legacy" ? legacy : id === "./extension/Activation" ? activation : notExpected(id));
  const bootstrap = moduleInFixture("updates/Bootstrap.ts", id => ({
    "../features/ExtensionUpdates": { EXPERIMENT_EXTENSION_ID: "experiment", SFTP_EXTENSION_ID: "sftp", EXPERIMENT_UPDATE_REPO: "se", SFTP_UPDATE_REPO: "sf",
      planPairedUpdates: () => ({status:"up_to_date", message:"ok"}), componentUpdateForInstalledVersion: x=>x,
      normalizeReleaseVersion:x=>x, compareSemanticVersions:()=>1 },
    "./ReleaseClient": { ReleaseClient: class {}, RateLimitedError: class extends Error {}, assertUpdateUrl() {} },
    "./VerifiedPackage": { PackageStore: class {} }, "./UpdateGate": { UpdateGate: class { end() {} } },
    "./UpdateTransaction": { UpdateTransaction: class {}, TRANSACTION_KEY: "transaction" },
    "../core/HostOperationLease": { defaultHostOperationLeasePath: () => "" },
    "node:path": path, "node:fs": fs,
  })[id] ?? notExpected(id), { fetch: () => { assert.fail("no network"); }, setInterval: () => ({ unref() {} }), clearInterval() {} });
  return {
    activate: () => bootstrap.activateWithBusiness(context, api, () => facade, { check: async () => ({ status: "up_to_date", message: "ok" }) }),
    activation, api, host, context, one, bars, panels, errors, warnings, uris, calls, registrations, original, flushEditor, timers,
  };
}

test("Bootstrap registers the contributed and view/title Workbench entry through the current provider once", async () => {
  const h = setup();
  assert.equal(manifest.main, "./dist/updates/Bootstrap.js");
  assert.ok(manifest.activationEvents.includes("onCommand:" + workbench));
  assert.equal(manifest.contributes.commands.filter(row => row.command === workbench).length, 1);
  const entry = manifest.contributes.menus["view/title"].find(row => row.command === workbench);
  assert.match(entry?.when, /\bview\s*==\s*simpleExperiment\.panel\b/);
  await h.activate();
  assert.deepEqual(h.errors, []);
  const workbenchBars = h.bars.filter(bar => bar.command === workbench);
  assert.equal(workbenchBars.length, 1);
  assert.equal(h.context.subscriptions.filter(x => x === h.host.experimentEditor).length, 1);
  await h.api.commands.executeCommand(workbench, { fromViewTitle: "not a location" });
  await h.api.commands.executeCommand(entry.command);
  assert.equal(h.panels.length, 1);
  assert.equal(h.panels[0].id, "simpleExperiment.workbench");
  assert.equal(h.panels[0].reveals, 1);
  assert.equal(h.panels[0].options.retainContextWhenHidden, true);
  assert.equal(h.panels[0].options.localResourceRoots.length, 0);
  await h.panels[0].receive({ command: "workbenchReady" });
  h.flushEditor();
  assert.equal(h.panels[0].messages.at(-1).type, "workbenchState");
  assert.equal(h.panels[0].messages.some(m => m.type === "experimentCodexLocate"), false);
  await h.panels[0].receive({ command: "openSidebar", root: h.one.root, projectGeneration: 1 });
  assert.equal(h.calls.includes(sidebar), false);
  await h.panels[0].receive({ command: "openSidebar", root: h.one.root, projectGeneration: 2 });
  assert.ok(h.calls.includes(sidebar));
  assert.ok(h.calls.includes("simpleExperiment.panel.focus"));
  assert.equal(h.uris.length, 1);
  const target = { kind: "gpu", workerId: "fixture-worker", gpuId: "1" };
  const link = new URL(h.host.experimentCodex.location(target).uri);
  const uri = { scheme: "vscode", authority: link.host, path: link.pathname, query: "", fragment: "" };
  await h.uris[0].handler.handleUri(uri);
  h.flushEditor();
  assert.equal(h.panels.length, 1, "URI and command must reuse the same editor");
  assert.equal(h.panels[0].messages.at(-1).type, "experimentCodexLocate");
  assert.deepEqual({ ...h.panels[0].messages.at(-1).target }, target);
  h.one.generation++;
  await h.uris[0].handler.handleUri(uri);
  assert.equal(h.warnings.length, 1, "old URI cannot cross project generation");
  h.host.buildState = () => {
    throw new Error("Authorization: Bearer fixture-auth-abc\nstandalone Bearer fixture-other-abc\ntoken=fixture-token");
  };
  h.host.experimentEditor.schedule();
  h.flushEditor();
  const issue = h.panels[0].messages.at(-1).message;
  assert.match(issue, /Authorization: <已脱敏>/);
  assert.match(issue, /standalone Bearer <已脱敏>/);
  assert.match(issue, /token=<已脱敏>/);
  assert.doesNotMatch(issue, /fixture-auth-abc|fixture-other-abc|fixture-token/);
  await h.activation.deactivate();
  for (const item of h.context.subscriptions) item.dispose();
  assert.equal(h.panels[0].disposed, 1);
  assert.equal(workbenchBars[0].disposed, 1);
  assert.equal(h.uris[0].disposed, 1);
  assert.equal(h.timers.size, 0);
  assert.equal(h.calls.filter(value => value === "provider-dispose").length, 1);
});

test("duplicate Workbench registration still rolls back factory commands without opening an editor", async () => {
  const h = setup(true);
  await h.activate();
  assert.equal(h.registrations.get(workbench), h.original);
  assert.equal(h.registrations.has(sidebar), false);
  assert.equal(h.panels.length, 0);
  assert.equal(h.bars.some(bar => bar.command === workbench), false);
  assert.equal(h.uris.length, 0);
  assert.equal(h.errors.length, 1);
  assert.match(h.errors[0], /simpleExperiment\.openWorkbench/);
  await h.activation.deactivate();
});
