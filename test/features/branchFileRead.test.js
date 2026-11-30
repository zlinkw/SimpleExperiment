const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync('src/extension/legacy.ts', 'utf8');
const ast = ts.createSourceFile('legacy.ts', source, ts.ScriptTarget.Latest, true);
const cls = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'RealtimeTunnelPanelProvider');
const method = cls.members.find(node => node.name?.getText(ast) === 'createLocalApiMethods');
let property;
function visit(node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(ast) === '"projects.branchFileRead"') property = node;
  ts.forEachChild(node, visit);
}
visit(method);

test('branch file reads retain the registered root and reject changes during the read', async () => {
  let registration = 'id-a', identity = 'inode-a', current = true, allowed = true, change = () => {};
  const readProjectFile = async (root, file, offset, version) => {
    change();
    return { path: file, root, offset, version };
  };
  const expression = `class Host { make() { return { ${property.getText(ast)} }; } }; Host`;
  const Host = vm.runInNewContext(ts.transpileModule(expression, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    { readProjectFile, WorkflowBinding: { probeWorkspace: () => identity }, stringField: (params, key) => params[key],
      mcpInvocation: { getStore: () => ({ permission: () => { if (!allowed) throw Error('REVOKED'); } }) } });
  const host = new Host();
  host.captureProjectContext = () => ({});
  host.projectContextIsCurrent = () => current;
  host.assertBranchDispatchRoot = root => { if (root !== 'registered') throw Error('UNREGISTERED'); return root; };
  host.branchProjectService = () => ({ registeredRootId: () => registration });
  const read = host.make()['projects.branchFileRead'];
  const args = { branchRoot: 'registered', path: 'a', offset: 4, version: 'v' };
  const result = await read(args);
  assert.equal(result.branchRoot, 'registered'); assert.equal(result.path, 'a'); assert.equal(result.offset, 4);
  await assert.rejects(read({ ...args, branchRoot: 'other' }), /UNREGISTERED/);
  change = () => { registration = 'id-b'; };
  await assert.rejects(read(args), /登记或目录身份已变化/);
  registration = 'id-a'; change = () => { identity = 'inode-b'; };
  await assert.rejects(read(args), /登记或目录身份已变化/);
  identity = 'inode-a'; change = () => { current = false; };
  await assert.rejects(read(args), /登记或目录身份已变化/);
  current = true; change = () => { allowed = false; };
  await assert.rejects(read(args), /REVOKED/);
});
