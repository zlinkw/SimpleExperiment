const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { importOfflineBundle } = require("../../dist/tunnel/OfflineImport.js");

test("the Windows UI selects either a JSON file or a directory, never both picker modes", async () => {
  const vm = require("node:vm"), ts = require("typescript");
  const legacyMethod = require("../_helpers/legacyMethod"), { readSource } = require("../_helpers/sourceReader");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "offline-picker-"));
  const file = path.join(root, "cluster_snapshot.json");
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, schedulerStates: [] }), "utf8");
  for (const kind of ["file", "directory"]) {
    let shown = 0, imported = 0;
    const sandbox = { workspaceRoot: () => root, keys: { offlineBundle: "offline" },
      OfflineImport_1: { importOfflineBundle: async source => { imported++; return importOfflineBundle(source); } },
      vscode: { window: {
        showQuickPick: async choices => choices.find(choice => choice.kind === kind),
        showInformationMessage: async () => "切换到此离线来源",
        showOpenDialog: async options => {
          shown++;
          assert.equal(options.canSelectFiles, kind === "file");
          assert.equal(options.canSelectFolders, kind === "directory");
          return [{ fsPath: kind === "file" ? file : root }];
        }, showErrorMessage: message => assert.fail(message),
      } } };
    vm.runInNewContext(ts.transpileModule("globalThis.api = {" + legacyMethod(readSource("src/extension/legacy.ts"), "importOffline()") + "};", {
      compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
    const host = { projectContextGeneration: 1, pauseRealtimeStream: async () => undefined,
      refreshExperimentTracesProjectionForCurrentInterest() {}, mergeRecentPlansFromRuntime() {}, applyOfflineResultsSummaryFromBundle() {},
      persistProjectOfflineBundleState: async () => undefined, context: { workspaceState: { update: async () => undefined } }, resetClient() {}, postState() {} };
    await sandbox.api.importOffline.call(host);
    assert.equal(shown, 1); assert.equal(imported, 1); assert.equal(host.offlineBundle.schemaVersion, 1);
  }
});

test("offline import reads json bundle without network", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "simple-offline-"));
  const file = path.join(dir, "bundle.json");
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, snapshot: { schedulerStates: [] } }), "utf8");
  const result = await importOfflineBundle(file);
  assert.equal(result.ok, true);
  assert.equal(result.bundle.schemaVersion, 1);
  assert.ok(result.bundle.lastImportedAt);
});

test("offline import reads exported directory", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "simple-offline-dir-"));
  await fs.writeFile(path.join(dir, "cluster_snapshot.json"), JSON.stringify({ schemaVersion: 2, schedulerStates: [{ id: 1 }] }), "utf8");
  await fs.writeFile(path.join(dir, "diagnostics.json"), JSON.stringify({ ok: true }), "utf8");
  const result = await importOfflineBundle(dir);
  assert.equal(result.ok, true);
  assert.equal(result.bundle.schemaVersion, 2);
  assert.deepEqual(result.bundle.diagnostics, { ok: true });
});


test("offline import distinguishes missing, malformed and empty sources while allowing optional data", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "offline-validation-"));
  const missing = await importOfflineBundle(path.join(dir, "missing.json"));
  assert.equal(missing.ok, false); assert.match(missing.error, /不存在/);
  const empty = await importOfflineBundle(dir);
  assert.equal(empty.ok, false); assert.match(empty.error, /没有可导入内容/);
  const file = path.join(dir, "bundle.json");
  await fs.writeFile(file, "{", "utf8");
  const malformed = await importOfflineBundle(file);
  assert.equal(malformed.ok, false); assert.match(malformed.error, /JSON 文件损坏/);
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1 }), "utf8");
  const noContent = await importOfflineBundle(file);
  assert.equal(noContent.ok, false); assert.match(noContent.error, /没有可导入内容/);
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, snapshot: {} }), "utf8");
  assert.equal((await importOfflineBundle(file)).ok, true);
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, legacyObservation: [] }), "utf8");
  assert.equal((await importOfflineBundle(file)).ok, true);
  await fs.writeFile(path.join(dir, "quality_gate.json"), JSON.stringify({ ok: true }), "utf8");
  const optional = await importOfflineBundle(dir);
  assert.equal(optional.ok, true); assert.deepEqual(optional.bundle.qualityGate, { ok:true });
  await fs.writeFile(path.join(dir, "diagnostics.json"), "not json", "utf8");
  const corruptOptional = await importOfflineBundle(dir);
  assert.equal(corruptOptional.ok, false); assert.match(corruptOptional.error, /diagnostics\.json/);
  const badSnapshot = await fs.mkdtemp(path.join(os.tmpdir(), "offline-snapshot-type-"));
  await fs.writeFile(path.join(badSnapshot, "cluster_snapshot.json"), "false", "utf8");
  const wrongType = await importOfflineBundle(badSnapshot);
  assert.equal(wrongType.ok, false); assert.match(wrongType.error, /快照格式无效.*cluster_snapshot\.json/);
  const unreadable = await fs.mkdtemp(path.join(os.tmpdir(), "offline-unreadable-"));
  await fs.writeFile(path.join(unreadable, "cluster_snapshot.json"), JSON.stringify({schemaVersion:1}), "utf8");
  await fs.mkdir(path.join(unreadable, "diagnostics.json"));
  const readError = await importOfflineBundle(unreadable);
  assert.equal(readError.ok, false); assert.match(readError.error, /读取离线文件失败/);
});

test("failed offline import leaves the real host entry's stream and cached bundle untouched", async () => {
  const vm = require("node:vm"), ts = require("typescript");
  const legacyMethod = require("../_helpers/legacyMethod"), { readSource } = require("../_helpers/sourceReader");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "offline-failure-"));
  const file = path.join(root, "bad.json"); await fs.writeFile(file, JSON.stringify({schemaVersion:1,snapshot:false}), "utf8");
  let paused = 0, persisted = 0, errors = [], attempted = false;
  const sandbox = { workspaceRoot: () => root, keys: { offlineBundle: "offline" },
    OfflineImport_1: { importOfflineBundle }, vscode: { window: {
      showQuickPick: async choices => { if (attempted) return undefined; attempted = true; return choices.find(choice => choice.kind === "file"); },
      showOpenDialog: async () => [{ fsPath:file }], showErrorMessage: message => errors.push(message),
    } } };
  vm.runInNewContext(ts.transpileModule("globalThis.api = {" + legacyMethod(readSource("src/extension/legacy.ts"), "importOffline()") + "};", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  const original = { schemaVersion:1, snapshot:{ schedulerStates:[] } };
  const host = { projectContextGeneration:1, offlineBundle:original, pauseRealtimeStream:async()=>{ paused++; },
    persistProjectOfflineBundleState:async()=>{ persisted++; } };
  await sandbox.api.importOffline.call(host);
  assert.equal(paused,0); assert.equal(persisted,0); assert.equal(host.offlineBundle,original);
  assert.equal(errors.length,1); assert.match(errors[0],/快照格式无效.*bad\.json/);
});


test("offline preview can change source and requires an explicit switch", async () => {
  const vm = require("node:vm"), ts = require("typescript");
  const legacyMethod = require("../_helpers/legacyMethod"), { readSource } = require("../_helpers/sourceReader");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "offline-preview-")), a=path.join(root,"a.json"), b=path.join(root,"b.json");
  await fs.writeFile(a, JSON.stringify({schemaVersion:1,snapshot:{},results:[]}), "utf8");
  await fs.writeFile(b, JSON.stringify({schemaVersion:2,diagnostics:{ok:true},paperTable:[]}), "utf8");
  for (const approve of [false,true,"switched"]) {
    let phase=0, preview=[], paused=0, persisted=0;
    const sandbox={workspaceRoot:()=>root,keys:{offlineBundle:"offline"},OfflineImport_1:{importOfflineBundle},vscode:{window:{
      showQuickPick:async choices=>choices[0],
      showInformationMessage:async (_message,options)=>{preview.push(options.detail);if (++phase===1)return '选择其他来源';if(approve==='switched')host.projectContextGeneration++;return approve?'切换到此离线来源':undefined;},
      showOpenDialog:async()=>[{fsPath:phase===0?a:b}],showErrorMessage:message=>assert.fail(message)
    }}};
    vm.runInNewContext(ts.transpileModule("globalThis.api = {"+legacyMethod(readSource("src/extension/legacy.ts"),"importOffline()")+"};",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,sandbox);
    const original={schemaVersion:9,snapshot:{}}, host={projectContextGeneration:1,offlineBundle:original,pauseRealtimeStream:async()=>{paused++;},persistProjectOfflineBundleState:async()=>{persisted++;},
      refreshExperimentTracesProjectionForCurrentInterest(){},mergeRecentPlansFromRuntime(){},applyOfflineResultsSummaryFromBundle(){},context:{workspaceState:{update:async()=>{}}},resetClient(){},postState(){}};
    await sandbox.api.importOffline.call(host);
    assert.equal(preview.length,2);assert.match(preview[0],/a\.json.*JSON 文件/s);assert.match(preview[0],/集群快照.*结果摘要/);assert.match(preview[1],/诊断.*论文表格/);
    assert.equal(paused,approve===true?1:0);assert.equal(persisted,approve===true?1:0);if(approve===true)assert.equal(host.offlineBundle.schemaVersion,2);else assert.equal(host.offlineBundle,original);
  }
});
