const test = require('node:test'), assert = require('node:assert/strict');
require('../_helpers/registerTsRequire');
const { mappedStagingNotice } = require('../../src/core/SimpleSftpProgressWait.ts');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto'), vm = require('node:vm'), ts = require('typescript');
test('node Worker browse and read use the same bound source; download refuses an existing local file', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-file-b66-')), commit = 'a'.repeat(40), data = Buffer.from('remote');
  const sha256 = crypto.createHash('sha256').update(data).digest('hex'), state = { rounds: [{ id: 'r', nodes: [{ id: 'n', name: 'N', kind: 'baseline', baselineVersion: { root, commit } }] }] };
  const source = fs.readFileSync(path.join(__dirname, '../../src/extension/legacy.ts'), 'utf8'), tree = ts.createSourceFile('host.ts', source, ts.ScriptTarget.Latest, true); let method;
  (function visit(node) { if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'readResearchLocationFile') method = node.getText(tree); ts.forEachChild(node, visit); })(tree);
  const code = ts.transpileModule('class Subject { ' + method + ' } Subject;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const binding = { alias: 'worker', hostname: 'worker', user: 'u', port: 22 }, target = { id: 'w', host: 'worker', user: 'u', port: 22, remotePath: '/project' }, calls = [];
  const sandbox = { fsNode: fs, fs: fs.promises, path, crypto, Buffer, TextDecoder, mappedStagingNotice, DistributedPlanQueue: { canonicalProjectId: value => value }, projectStateFile: () => 'state', readResearchRounds: () => state,
    canonicalComparablePath: value => path.resolve(value).toLowerCase(), mcpInvocation: { getStore: () => undefined }, safeSyncPath: value => value,
    scopeInventoryPathAllowed: () => true, safeResultOutputPath: async (base, file) => path.join(base, file),
    SshTransportIdentity_1: { resolveOpenSshBinding: async () => binding, assertOpenSshBinding: async () => {} },
    vscode: { window: { showWarningMessage: async (_label, _opts, action) => action } }, UiCommandCancelled: class extends Error {}, errorMessage: error => error.message };
  const Subject = vm.runInNewContext(code, sandbox), host = new Subject(); host.captureProjectContext = () => ({ root }); host.projectContextIsCurrent = () => true;
  host.workerCodeSyncTargets = () => [target]; host.targetRootGuard = () => ({ prefixes: [], unknown: false }); host.localMachineStateGuard = () => ({ prefixes: [], unknown: false });
  host.sftpServerOptions = value => value; host.simpleSftpCapability = async () => ({ methodOptions: { 'sync.downloadMappedPaths': { projectBoundTarget: 1, resolvedSshBinding: 1, memoryGeneralFiles: 1, projectBoundExactStream: 1 } } });
  host.verifiedSftpProjectInventory = async () => ({ files: { 'model.py': { size: data.length, sha256 } }, unverifiedFiles: {} });
  host.simpleSftpApiCall = async (method, args) => { calls.push([method, args]); if (method === 'sync.projectTree') return { ok: true, exists: true, entries: [{ path: 'model.py', directory: false }] }; return { ok: true, memoryOnly: true, entries: [{ remotePath: 'model.py', dataBase64: data.toString('base64') }] }; };
  const request = { roundId: 'r', nodeId: 'n', workerId: 'w', path: 'model.py', confirm: true };
  const listing = await host.readResearchLocationFile({ ...request, mode: 'list', path: '.' }); assert.equal(listing.entries[0].path, 'model.py');
  const read = await host.readResearchLocationFile({ ...request, mode: 'read' }); assert.equal(read.content, 'remote'); assert.equal(read.sha256, sha256);
  const publication = { completed: ['model.py'], notWritten: [], needsReview: [], cancelled: false,
    retainedStaging: { files: 1, bytes: data.length, unverified: 0 } };
  let downloads = 0;
  for (const failure of ['source', 'content']) {
    sandbox.SshTransportIdentity_1.assertOpenSshBinding = async () => {};
    host.simpleSftpApiCall = async (method, args) => {
      assert.equal(method, 'sync.downloadMappedPaths');
      assert.equal(args.overwrite, false);
      downloads++;
      if (failure === 'source') sandbox.SshTransportIdentity_1.assertOpenSshBinding = async () => { throw Error('SSH binding changed'); };
      return { ok: true, publication, entries: [{ remotePath: 'model.py', bytes: data.length, sha256: failure === 'content' ? '0'.repeat(64) : sha256 }] };
    };
    await assert.rejects(host.readResearchLocationFile({ ...request, mode: 'download' }), error => {
      assert.equal(error.apiData.publication, publication);
      assert.match(error.message, /保留暂存 1 个文件，6 字节/);
      assert.match(error.message, failure === 'source' ? /文件已写入.*SSH binding changed/ : /内容未核实/);
      return true;
    });
  }
  assert.equal(downloads, 2);
  fs.writeFileSync(path.join(root, 'model.py'), 'local', 'utf8');
  await assert.rejects(host.readResearchLocationFile({ ...request, mode: 'download' }), /本机目标已存在/);
  assert.equal(downloads, 2);
  assert.equal(calls.length, 2); assert.equal(calls[1][1].server.projectBoundTarget, true);
});
