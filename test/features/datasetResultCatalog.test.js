const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const vm = require('node:vm');
const tables = require('../../dist/results/ProjectResultTables');
let savedRules = {};
const originalLoad = Module._load;
Module._load = function(request, parent, main) {
  if (request === 'vscode') return {Uri: {file: value => ({fsPath: value})}, ConfigurationTarget: {WorkspaceFolder: 2}, ProgressLocation: {Notification: 1}, window: {withProgress: async (_options, work) => work({report() {}}, {isCancellationRequested: false}), showInformationMessage() {}, showWarningMessage: async () => '覆盖已有子表'}, workspace: {workspaceFolders: [], getConfiguration: () => ({get: () => savedRules, update: async (_key, value) => { savedRules = value; }})}};
  return originalLoad.call(this, request, parent, main);
};
const {RealtimeTunnelPanelProvider} = require('../../dist/extension/legacy');
Module._load = originalLoad;

const {scenario}=require('../_helpers/resultCollectionScenario');

function exportFixture(metrics = {}) {
  const f = scenario({ directory: 'artifacts/results' });
  f.plan = f.addPlan(undefined, { seeds: [42, 43] });
  f.plan.jobs.forEach(job => f.put(f.plan, job.index, metrics));
  f.priorFiles = ['old/final/final.csv', 'old/method/old-method.csv', 'review/old/final.md'].map(relative => {
    const file = path.join(f.root, 'artifacts/results', relative), text = 'preserved:' + relative;
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, 'utf8'); return { file, text };
  });
  f.before = fs.readdirSync(f.root, { recursive: true }).sort();
  return f;
}
function assertPreserved(f) {
  assert.deepEqual(f.calls, [], 'no Worker queries or transfers');
  for (const { file, text } of f.priorFiles) assert.equal(fs.readFileSync(file, 'utf8'), text);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'artifacts/results'), { recursive: true }).sort(),
    f.before.filter(name => name.startsWith('artifacts'+path.sep+'results'+path.sep)).map(name => name.slice(('artifacts'+path.sep+'results'+path.sep).length)).sort());
  assert.equal(f.host.resultsSummary, undefined);
}
async function assertRetiredExport(run, metrics) {
  const f = exportFixture(metrics);
  await assert.rejects(run(f), /RESULT_ENGINE_RETIRED/);
  assertPreserved(f);
}


test('retired rebuild refuses full and selected plans without replacing existing exports', async () => {
  await assertRetiredExport(f => RealtimeTunnelPanelProvider.prototype.rebuildProjectResultTablesFromUi.call(f.host, {}));
  await assertRetiredExport(f => RealtimeTunnelPanelProvider.prototype.rebuildProjectResultTablesFromUi.call(f.host, { planFiles: [f.plan.planFile] }));
});

test('retired collection never creates dataset tables in a configured results root', async () => {
  await assertRetiredExport(f => f.update());
});

test('automatic refresh remains inactive and preserves existing exports', async () => {
  const f = exportFixture();
  assert.equal(await f.service.refreshAutomatic(), undefined);
  assertPreserved(f);
});

test('retired collection preserves tables from earlier datasets and methods', async () => {
  await assertRetiredExport(f => f.update(), { dataset: 'new', method: 'new-method' });
});

test('retired collection cannot publish newly mapped unassigned metrics', async () => {
  await assertRetiredExport(f => { f.rules.planDatasetMapping = { [f.plan.planFile]: { datasets: ['PAD'] } }; return f.update(); }, { dataset: '' });
});

test('automatic dataset matching refreshes only the current project result view', async () => {
  savedRules = { planDatasetMapping: { 'plans/a.yaml': { datasets: ['A'] } } };
  for (const current of [true, false]) {
    const calls = [], context = { root: 'fixture-project' };
    const host = {
      captureProjectContext: () => context,
      projectContextIsCurrent: value => value === context && current,
      readProjectResultCatalog: async (root, mappings) => {
        calls.push({ root, mappings });
        return { autoRecoverableCount: 1, unassignedPlans: [], multiDatasetPlans: [] };
      },
      invalidateResultCatalogCache: reason => calls.push(reason),
      postState: () => calls.push('state'),
    };
    if (current) await RealtimeTunnelPanelProvider.prototype.autoMatchPlanDatasetsFromUi.call(host);
    else await assert.rejects(RealtimeTunnelPanelProvider.prototype.autoMatchPlanDatasetsFromUi.call(host), /项目或结果映射已变化/);
    assert.deepEqual(calls[0], { root: context.root, mappings: savedRules.planDatasetMapping });
    assert.deepEqual(calls.slice(1), current ? ['planDatasetMapping', 'state'] : []);
  }
});

test('retired collection refuses mixed Plan and seed batches before reading metrics', async () => {
  await assertRetiredExport(f => { const second = f.addPlan('experiments/plans/other.yaml', { seeds: [42, 43] });
    second.jobs.forEach(job => f.put(second, job.index)); return f.update(); });
});

test('retired collection never merges mapped schemas or rewrites review exports', async () => {
  await assertRetiredExport(f => f.update(), { dataset: '', outcome: 'failed', exitCode: 7 });
});

test('retired collection refuses colliding dataset names before publication', async () => {
  await assertRetiredExport(f => { const second = f.addPlan('experiments/plans/collision.yaml', { seeds: [42] });
    f.put(second, 0, { dataset: 'A_B' }); return f.update(); }, { dataset: 'A B' });
});

test('result catalog stays within dataset, plan, table and artifact response limits at stress scale', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dataset-catalog-stress-'));
  // Preserve the private stress fixture as audit evidence.
  const resultRoot = path.join(root, 'experiments/results/benchmark/plans');
  const registryPlans = {};
  for (let plan = 0; plan < 100; plan++) {
    const planFile = `experiments/plans/benchmark/plan-${String(plan).padStart(3, '0')}.yaml`;
    const raw = path.join(resultRoot, tables.planDirectoryKey(planFile), 'raw');
    registryPlans[planFile] = { revision: 'fixture', expectedSeeds: 1, records: [] };
    fs.mkdirSync(raw, { recursive: true });
    for (let artifact = 0; artifact < 20; artifact++) fs.writeFileSync(path.join(raw, `metric-${String(artifact).padStart(2, '0')}.json`), '{"v":1}', 'utf8');
  }
  const registryPath = path.join(root, 'simple_cluster/results/project_table_registry.json');
  fs.mkdirSync(path.dirname(registryPath), { recursive: true });
  fs.writeFileSync(registryPath, JSON.stringify({ schemaVersion: 1, plans: registryPlans }), 'utf8');
  const catalog = tables.resultCatalog(root, 'experiments/results');
  const plans = catalog.datasets.flatMap(dataset => dataset.plans || []);
  const artifacts = plans.flatMap(plan => plan.artifacts || []);
  assert.ok(catalog.datasets.length <= catalog.catalogLimits.datasets);
  assert.ok(plans.length <= catalog.catalogLimits.plans);
  assert.ok(artifacts.length <= catalog.catalogLimits.artifacts);
  assert.equal(plans.length, 100);
  assert.equal(artifacts.length, 2000);
});


test('legacy artifact CSV metadata repairs an unmatched Plan key and keeps multi-dataset Plans out of unresolved', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dataset-artifact-metadata-'));
  const planFile = 'experiments/plans/comparison/corim.yaml';
  const registry = tables.emptyTableRegistry();
  registry.plans[planFile] = {revision: 'r1', expectedSeeds: 1, records: ['BUS', 'PAD'].map(dataset => ({planFile, workerId: 'w1', case: 'same', seed: '1', method: 'corim', dataset, rate: '', endpoint: 'clean', metrics: {accuracy: .8}}))};
  fs.mkdirSync(path.join(root, 'simple_cluster/results'), {recursive: true});
  fs.writeFileSync(path.join(root, 'simple_cluster/results/project_table_registry.json'), JSON.stringify(registry), 'utf8');
  const oldFile = path.join(root, 'experiments/results/_shared/plans/old-plan-hash/detail/w1/project_seed_mean_std.csv');
  fs.mkdirSync(path.dirname(oldFile), {recursive: true});
  fs.writeFileSync(oldFile, 'plan_file,dataset\n' + planFile + ',BUS\n' + planFile + ',PAD\n', 'utf8');
  const catalog = tables.resultCatalog(root, 'experiments/results');
  assert.equal(catalog.unassignedPlans.length, 0);
  assert.equal(catalog.multiDatasetPlans.length, 1);
  const shared = catalog.datasets.find(row => row.datasetKey === '_shared');
  assert.equal(shared.plans[0].planFile, planFile);
  assert.deepEqual(shared.plans[0].datasets, ['BUS', 'PAD']);
  assert.equal(shared.plans[0].artifacts.length, 1);
});

test('legacy flat tables remain read-only and separate from new datasets', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dataset-legacy-'));
  const legacy = path.join(root, 'artifacts/results/final/final.csv');
  fs.mkdirSync(path.dirname(legacy), {recursive: true});
  fs.writeFileSync(legacy, 'dataset,value\nBUS,.5\nPAD,.6\n', 'utf8');
  assert.equal(tables.resultCatalog(root, 'artifacts/results').legacyTables.length, 1);
  const newFile = path.join(root, 'artifacts/results/BUS/final/final.csv');
  fs.mkdirSync(path.dirname(newFile), {recursive: true});
  fs.writeFileSync(newFile, 'dataset,value\nBUS,.5\n', 'utf8');
  assert.equal(tables.resultCatalog(root, 'artifacts/results').legacyTables.length, 0);
  assert.equal(fs.readFileSync(legacy, 'utf8'), 'dataset,value\nBUS,.5\nPAD,.6\n');
});
