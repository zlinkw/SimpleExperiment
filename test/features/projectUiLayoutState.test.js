const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { readSource } = require("../_helpers/sourceReader");

test('reset UI layout saves the default template and does not post to a changed project', async () => {
  const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
  const ast=ts.createSourceFile('legacy.ts',source,ts.ScriptTarget.Latest,true);
  const cls=ast.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='RealtimeTunnelPanelProvider');
  const method=cls.members.find(node=>node.name?.getText(ast)==='resetUiLayoutFromUi').getText(ast);
  const funcs=ast.statements.filter(node=>ts.isFunctionDeclaration(node)&&['globalUiLayoutState','projectUiLayoutState'].includes(node.name?.text));
  const defaults={order:['plans','results'],collapsed:{plans:false},resourceTreeChildren:{},manual:false,columns:{},treePinned:false,inspectorPinned:false,inspectorCustomGroups:{}};
  const keys={uiLayout:'global',uiProjectLayout:'project',uiProjectActions:'actions'};
  const Host=vm.runInNewContext(ts.transpileModule(funcs.map(row=>row.getText(ast)).join('\n')+`\nclass Host {${method}}; Host`,
    {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{defaultUiLayout:defaults,keys});
  for(const switched of [false,true]) {
    const events=[];let current=true;const h=new Host();
    Object.assign(h,{captureProjectContext:()=>({root:'C:/fixture'}),projectContextIsCurrent:()=>current,
      context:{globalState:{update:async(key,value)=>events.push(['global',key,JSON.stringify(value)])},workspaceState:{update:async(key,value)=>events.push(['workspace',key,value])}},
      persistProjectUiLayoutState:async()=>{events.push(['persist',JSON.stringify(h.projectUiLayout)]);if(switched)current=false;},postState:()=>events.push(['post'])});
    await h.resetUiLayoutFromUi();
    assert.deepEqual(events.find(row=>row[0]==='global'),['global','global','{}']);
    assert.deepEqual(JSON.parse(events.find(row=>row[0]==='persist')[1]),defaults);
    assert.deepEqual(events.filter(row=>row[0]==='workspace').map(row=>row[1]).sort(),switched ? [] : ['actions','project']);
    assert.equal(events.some(row=>row[0]==='post'),!switched);
  }
});

function loadHelpers(overrides = {}) {
  const source = readSource("src/extension.ts");
  const start = source.indexOf("const PROJECT_UI_LAYOUT_PATH");
  const end = source.indexOf("function compactLocalPlansForWebview");
  assert.ok(start > 0 && end > start, "helper slice missing");
  const normalizeStart = source.indexOf("function normalizeUiLayout(input)");
  const clampEnd = source.indexOf("function arrayFromRecord");
  assert.ok(normalizeStart > 0 && clampEnd > normalizeStart, "normalize helpers missing");
  const defaultStart = source.indexOf("const defaultUiLayout =");
  const defaultEnd = source.indexOf("const uiActionCommands");
  assert.ok(defaultStart > 0 && defaultEnd > defaultStart, "default layout missing");
  const defaultUiSectionOrderStart = source.indexOf("const defaultUiSectionOrder");
  const defaultUiSectionOrderEnd = source.indexOf("const defaultUiLayout =");
  assert.ok(defaultUiSectionOrderStart > 0 && defaultUiSectionOrderEnd > defaultUiSectionOrderStart);
  const uiActionStart = source.indexOf("const uiActionCommands");
  const uiActionEnd = source.indexOf("const actionCommandMap");
  assert.ok(uiActionStart > 0 && uiActionEnd > uiActionStart);
  const prelude = [
    source.slice(defaultUiSectionOrderStart, defaultUiSectionOrderEnd),
    source.slice(defaultStart, defaultEnd),
    source.slice(uiActionStart, uiActionEnd),
    source.slice(normalizeStart, clampEnd),
  ].join("\n").replace(/new Set<WebviewActionCommand>/g, "new Set");
  const helpers = source.slice(start, end);
  const sandbox = {
    fs: {
      readFile: fs.promises.readFile,
      writeFile: fs.promises.writeFile,
      mkdir: fs.promises.mkdir,
      unlink: fs.promises.unlink,
    },
    path,
    console,
    writeAtomicPluginStateJson: async (file, value) => {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    },
  };
  Object.assign(sandbox, {
    keys: { uiLayout: "global", uiProjectLayout: "project", uiProjectActions: "actions" },
    recordField: (message, key) => message[key],
  }, overrides);
  vm.createContext(sandbox);
  const ast = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  const cls = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "RealtimeTunnelPanelProvider");
  const names = ["currentUiLayoutState", "saveUiLayoutFromUi", "resetUiLayoutFromUi"];
  const methods = names.map(name => cls.members.find(node => node.name?.getText(ast) === name).getText(ast));
  const selected = prelude + "\n" + helpers + "\nclass LayoutHost {\n" + methods.join("\n") +
    "\n}; this.exports = { PROJECT_UI_LAYOUT_PATH, readProjectUiLayoutState, writeProjectUiLayoutState, projectUiLayoutState, normalizeUiLayout, defaultUiLayout, LayoutHost };";
  vm.runInContext(ts.transpileModule(selected, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  return sandbox.exports;
}

test("project ui layout state persists under simple_cluster/ui", async () => {
  const helpers = loadHelpers();
  assert.equal(helpers.PROJECT_UI_LAYOUT_PATH, "simple_cluster/ui/ui_layout.json");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "simple-ui-layout-"));
  const layout = helpers.projectUiLayoutState(helpers.normalizeUiLayout({
    ...helpers.defaultUiLayout,
    manual: true,
    order: ["plans", "results", "tasks"],
  }));
  await helpers.writeProjectUiLayoutState(root, layout);
  const file = path.join(root, "simple_cluster", "ui", "ui_layout.json");
  assert.equal(fs.existsSync(file), true);
  const loaded = await helpers.readProjectUiLayoutState(root);
  assert.equal(loaded.manual, true);
  assert.ok(Array.isArray(loaded.order));
  assert.equal(loaded.order[0], "plans");
  await helpers.writeProjectUiLayoutState(root, undefined);
  assert.equal(fs.existsSync(file), true);
  assert.equal(await helpers.readProjectUiLayoutState(root), undefined);
});

test("layout consumer honors explicit app defaults without capturing them in project state", async () => {
  const values = new Map([["manualPanelLayout", true]]);
  const seenSettings = [];
  const vscode = { workspace: { getConfiguration: namespace => {
    assert.equal(namespace, "simpleExperiment");
    return { inspect: key => { seenSettings.push(key); return { defaultValue: key === "manualPanelLayout" ? false : [],
      globalValue: values.get(key), workspaceValue: key === "manualPanelLayout" ? false : ["results"] }; } };
  } } };
  const { LayoutHost } = loadHelpers({ vscode });
  const host = new LayoutHost();
  let global = { manual: false, order: ["diagnostics", "gpu"] };
  const globalState = { get: () => global, update: async (_key, value) => { global = value; } };
  const owner = { root: "C:/fixture" };
  let disk, frames = 0;
  Object.assign(host, { context: { globalState, workspaceState: { update: async () => {} } },
    captureProjectContext: () => owner, projectContextIsCurrent: ctx => ctx === owner,
    persistProjectUiLayoutState: async () => { disk = JSON.parse(JSON.stringify(host.projectUiLayout)); },
    postState: () => { frames++; } });
  const current = () => JSON.parse(JSON.stringify(host.currentUiLayoutState()));
  assert.equal(current().manual, true);
  assert.deepEqual(current().order.slice(0, 2), ["diagnostics", "gpu"], "unset configured order inherits the saved default");
  await host.saveUiLayoutFromUi({ updateOrder: false, layout: { ...current(), collapsed: { diagnostics: false } } });
  assert.deepEqual(current().order.slice(0, 2), ["diagnostics", "gpu"], "project save must not erase the inherited global order");
  assert.equal(disk.manual, false);
  values.delete("manualPanelLayout");
  values.set("panelSectionOrder", ["gpu"]);
  assert.equal(current().manual, false, "order alone does not reset or force the manual switch");
  values.set("manualPanelLayout", true);
  assert.equal(current().order[0], "gpu");
  await host.saveUiLayoutFromUi({ updateOrder: false, layout: { ...current(), collapsed: { diagnostics: false } } });
  assert.equal(disk.manual, false, "collapsing a card must not make the app default a project override");
  values.set("panelSectionOrder", ["settings", "results"]);
  assert.deepEqual(current().order.slice(0, 2), ["settings", "results"]);
  assert.equal(current().collapsed.diagnostics, false);
  await host.saveUiLayoutFromUi({ updateOrder: true, layout: current() });
  assert.equal(disk.manual, false, "a no-op drop must not make the app default a project override");
  await host.saveUiLayoutFromUi({ updateOrder: true, layout: { ...current(), manual: false, order: ["sync", "tmux"] } });
  assert.equal(disk.manual, true, "a genuine card reorder establishes project authority even from manual=false");
  assert.deepEqual(disk.order.slice(0, 2), ["sync", "tmux"]);
  values.set("manualPanelLayout", false);
  assert.equal(current().manual, true, "an app default does not overwrite an explicit project reorder");
  assert.deepEqual(current().order.slice(0, 2), ["sync", "tmux"]);
  values.set("manualPanelLayout", true);
  await host.resetUiLayoutFromUi();
  assert.equal(disk.manual, false);
  assert.deepEqual(current().order.slice(0, 2), ["settings", "results"], "resetting project layout returns to app defaults");
  assert.ok(frames >= 4);
  assert.deepEqual([...new Set(seenSettings)].sort(), ["manualPanelLayout", "panelSectionOrder"]);
});

test("layout consumer writes, rereads and emits the manual order with UTF-8 BOM and alias deduplication", async () => {
  const contents = new Map();
  const fs = { readFile: async filename => {
    if (!contents.has(filename)) throw Object.assign(new Error("missing fixture"), { code: "ENOENT" });
    return contents.get(filename);
  }, mkdir: async () => {} };
  const vscode = { workspace: { getConfiguration: () => ({ inspect: () => ({ defaultValue: false }) }) } };
  const h = loadHelpers({ vscode, fs, writeAtomicPluginStateJson: async (file, value) => contents.set(file, "\uFEFF" + JSON.stringify(value)) });
  const root = "C:/fixture";
  const manual = h.projectUiLayoutState(h.normalizeUiLayout({ manual: true, order: ["diagnostics", "tasks", "operations", "gpu", "gpu", "not-a-section"] }));
  await h.writeProjectUiLayoutState(root, manual);
  const reread = await h.readProjectUiLayoutState(root);
  assert.equal(reread.manual, true);
  const expected = ["diagnostics", "execution", "gpu"];
  assert.deepEqual(Array.from(reread.order).slice(0, 3), expected);
  assert.equal(new Set(reread.order).size, reread.order.length);
  const host = new h.LayoutHost();
  host.context = { globalState: { get: () => ({}) } };
  host.projectUiLayout = reread;
  const projected = host.currentUiLayoutState();
  assert.equal(projected.manual, true);
  assert.deepEqual(Array.from(projected.order).slice(0, 3), expected);
});

test("extension wires project ui layout helpers", () => {
  const source = readSource("src/extension.ts");
  assert.match(source, /simple_cluster\/ui\/ui_layout\.json/);
  assert.match(source, /loadProjectUiLayoutState/);
  assert.match(source, /persistProjectUiLayoutState/);
  assert.match(source, /this\.projectUiLayout = projectUiLayoutState\(layout\)/);
  assert.doesNotMatch(source, /workspaceState\.update\(keys\.uiProjectLayout, projectUiLayoutState\(layout\)\)/);
});

