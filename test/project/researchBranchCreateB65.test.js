const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
require('../_helpers/registerTsRequire');
const { sanitizeGitEnv } = require('../../src/project/GitIdentityProbe.ts');
const { BranchProjectStore } = require('../../src/project/BranchProjectStore.ts');
const { BranchProjectService } = require('../../src/project/BranchProjectService.ts');

test('node worktree starts from the frozen baseline even when the ancestor has advanced', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'research-create-b65-')), root = path.join(parent, 'repo'); fs.mkdirSync(root);
  const env = sanitizeGitEnv(process.env);
  const git = (cwd, ...args) => { const result = spawnSync('git', args, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 10000 }); assert.equal(result.status, 0, result.stderr); return result.stdout.trim(); };
  git(root, 'init'); git(root, 'config', 'user.name', 'Test'); git(root, 'config', 'user.email', 'test@example.invalid');
  fs.writeFileSync(path.join(root, 'a.txt'), 'base', 'utf8'); git(root, 'add', 'a.txt'); git(root, 'commit', '-m', 'base');
  const baseline = git(root, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(root, 'a.txt'), 'advanced', 'utf8'); git(root, 'commit', '-am', 'advanced');
  const latest = git(root, 'rev-parse', 'HEAD');
  const service = new BranchProjectService(new BranchProjectStore(path.join(parent, 'registry.json')), () => '');
  const ancestor = await service.registerAncestor({ label: '', gitRoot: root });
  const request = { ancestorId: ancestor.id, branch: 'innovation/new', targetParentDir: parent, baseCommit: baseline };
  const preview = service.previewCreateBranch(request);
  assert.equal(preview.baseCommit, baseline); assert.equal(preview.baseRef, baseline);
  const result = await service.confirmCreateBranch({ ...request, confirmDigest: preview.digest });
  assert.equal(git(result.record.workspaceRoot, 'rev-parse', 'HEAD'), baseline);
  assert.equal(git(root, 'rev-parse', 'HEAD'), latest);
});
