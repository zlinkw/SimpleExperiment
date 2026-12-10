const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

test('confirmed merge offers the existing removal preview only on user choice', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const methods = new Map();
  function visit(node) { if (ts.isMethodDeclaration(node) && node.name) methods.set(node.name.getText(ast), node.getText(ast)); ts.forEachChild(node, visit); }
  visit(ast);
  const merge = methods.get('mergeBranchPrFromUi');
  assert.equal((merge.match(/await this\.offerMergedBranchRemoval\(branchRow\.record\.id, mergeOwner\)/g) || []).length, 2);
  let choice, preview = 0, warning = '';
  const box = { vscode: { window: { showInformationMessage: async () => choice, showWarningMessage: async message => { warning = message; } } }, errorMessage: e => e.message };
  vm.runInNewContext(ts.transpileModule('class Host {' + methods.get('offerMergedBranchRemoval') + '} this.Host=Host;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, box);
  const host = new box.Host(); host.projectContextIsCurrent = () => true;
  host.previewBranchRemovalFromUi = async request => { assert.equal(request.branchProjectId, 'branch'); preview++; };
  choice = '暂不处理'; await host.offerMergedBranchRemoval('branch'); assert.equal(preview, 0);
  choice = '查看清理选项'; await host.offerMergedBranchRemoval('branch'); assert.equal(preview, 1);
  host.previewBranchRemovalFromUi = async () => { throw Error('不可用'); };
  await host.offerMergedBranchRemoval('branch'); assert.match(warning, /合并已完成.*不可用/);
  host.projectContextIsCurrent = () => false;
  await host.offerMergedBranchRemoval('branch'); assert.equal(preview, 1); assert.match(warning, /项目已变化/);
  let checks = 0; host.projectContextIsCurrent = () => ++checks === 1;
  await host.offerMergedBranchRemoval('branch'); assert.equal(preview, 1); assert.match(warning, /未打开/);
});

test('branch directory and associated worktree are separately selected', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let method;
  function visit(node) {
    if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === 'reviewAndStartBranchRemoval') method = node;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const declares = (statement, name) => ts.isVariableStatement(statement)
    && statement.declarationList.declarations.some(row => row.name.getText(ast) === name);
  const statements = Array.from(method.body.statements);
  const start = statements.findIndex(row => declares(row, 'localSelected'));
  const end = statements.findIndex(row => declares(row, 'batches'));
  assert.ok(start >= 0 && end > start);
  const body = statements.slice(start, end + 1).map(row => row.getText(ast)).join('\n') + '\nreturn batches;';
  const js = ts.transpileModule('function select(preview,selected,references) {' + body + '} this.select=select;',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const box = {}; vm.runInNewContext(js, box);
  const batch = token => ({ token, rows: [{ missing: false }] });
  const preview = { localState: 'previewed', localBatch: batch('directory'), worktreeBatch: batch('metadata'), remote: [] };
  assert.deepEqual(Array.from(box.select(preview, new Set(['local']), { worktree: false }), row => row.token), ['directory']);
  assert.throws(() => box.select(preview, new Set(), { worktree: true }), /工作目录须已不存在/);
  assert.deepEqual(Array.from(box.select({ ...preview, localState: 'missing' }, new Set(), { worktree: true }), row => row.token), ['metadata']);
  assert.deepEqual(Array.from(box.select(preview, new Set(['local']), { worktree: true }), row => row.token), ['directory', 'metadata']);
  assert.throws(() => box.select({ ...preview, worktreeBatch: undefined }, new Set(), { worktree: true }), /未完整核实/);
  const allStart = source.indexOf('        run.allTargets =');
  const allEnd = source.indexOf(';', allStart);
  assert.ok(allStart >= 0 && allEnd > allStart);
  const allBody = source.slice(allStart, allEnd + 1) + '\nreturn run.allTargets;';
  const allBox = { samePath: (a, b) => a === b };
  vm.runInNewContext(ts.transpileModule('function all(preview, selected, localSelected, worktreeSelected) { const run = {}; ' + allBody + '} this.all=all;',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, allBox);
  const fullPreview = { ...preview, local: { target: '/branch' }, configurationErrors: [] };
  assert.equal(allBox.all(fullPreview, new Set(['local']), true, false), false);
  assert.equal(allBox.all(fullPreview, new Set(), false, true), false);
  assert.equal(allBox.all(fullPreview, new Set(['local']), true, true), true);
  const api = source.slice(source.indexOf('"projects.branchRemoval": async'), source.indexOf('"projects.branchRemovalStatus":'));
  assert.match(api, /params\.worktree !== true/);
  assert.match(api, /worktree: params\.worktree === true/);
});

test('a reviewed local reference waits for both path batches and never resends a failed or unknown reference', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8');
  const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let readiness, execute;
  function visit(node) {
    if (ts.isExpressionStatement(node) && ts.isBinaryExpression(node.expression)
        && node.expression.left.getText(ast) === 'run.readyReferences') readiness = node.getText(ast);
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'executeReferences') execute = node.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast); assert.ok(readiness && execute);
  const directory = { token: 'directory' }, metadata = { token: 'metadata' };
  const local = [directory, metadata], batches = [...local], rejectedTokens = new Set();
  const frozen = { cwd: 'C:/ancestor', ref: 'refs/heads/test', localOid: 'a'.repeat(40) };
  const ref = { kind: 'local', frozen, state: 'ready' };
  const run = { references: [ref], failedBackends: new Set(), failures: [] };
  const reviewedBackendByToken = new Map(local.map(batch => [batch.token, 'local']));
  let calls = 0, allowed = true, sent = false;
  const states = [];
  const invoke = vm.runInNewContext(ts.transpileModule('(function(){' + readiness + '\nconst ' + execute + ';return executeReferences;})()',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    run, local, batches, rejectedTokens, reviewedBackendByToken, crypto: require('node:crypto'), errorMessage: error => error.message,
    assertReferenceCurrent() { if (!allowed) throw Error('REVOKED'); }, persist: async () => { states.push(ref.state); },
    BranchReferenceRemoval: { deleteLocalBranchReference: async (target, guard) => {
      assert.equal(target, frozen); guard(); calls++; assert.equal(states.at(-1), 'unknown');
      if (sent) throw Object.assign(Error('RECEIPT_LOST'), { refMutationSent: true });
      return { state: 'deleted' };
    } },
  });
  await invoke(); assert.equal(calls, 0); assert.equal(ref.state, 'ready');
  batches.splice(0, 1); await invoke(); assert.equal(calls, 0); assert.equal(ref.state, 'ready');
  batches.splice(0, 1); await invoke(); assert.equal(calls, 1); assert.equal(ref.state, 'deleted');
  await invoke(); assert.equal(calls, 1);
  ref.state = 'ready'; rejectedTokens.add(directory.token); await invoke(); assert.equal(calls, 1);
  rejectedTokens.clear(); run.failedBackends.add('local'); await invoke(); assert.equal(calls, 1);
  run.failedBackends.clear(); allowed = false; await invoke(); assert.equal(ref.state, 'failed'); assert.equal(calls, 1);
  allowed = true; await invoke(); assert.equal(calls, 1);
  ref.state = 'ready'; sent = true; await invoke(); assert.equal(ref.state, 'unknown'); assert.equal(calls, 2);
  await invoke(); assert.equal(calls, 2);
});
