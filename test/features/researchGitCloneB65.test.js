const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
require('../_helpers/registerTsRequire');
const { sanitizeGitEnv } = require('../../src/project/GitIdentityProbe.ts');
const { compareResearchGitVersions } = require('../../src/features/ResearchGitComparison.ts');
const integration = require('../../src/features/ResearchGitIntegration.ts');

test('independent clone with missing objects can be imported into the confirmed isolated worktree', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'research-clone-b65-'));
  const root = path.join(parent, 'target'), clone = path.join(parent, 'source'); fs.mkdirSync(root);
  const env = sanitizeGitEnv(process.env);
  function git(cwd, ...args) {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 10000 });
    assert.equal(result.status, 0, result.stderr); return result.stdout.trim();
  }
  git(root, 'init'); git(root, 'config', 'user.name', 'Test'); git(root, 'config', 'user.email', 'test@example.invalid');
  fs.writeFileSync(path.join(root, 'base.txt'), 'base', 'utf8'); git(root, 'add', 'base.txt'); git(root, 'commit', '-m', 'base');
  const branch = git(root, 'branch', '--show-current');
  git(root, 'clone', '--no-hardlinks', root, clone);
  git(root, 'remote', 'add', 'origin', 'https://github.com/example/project.git');
  git(clone, 'remote', 'set-url', 'origin', 'git@github.com:example/project.git');
  git(clone, 'config', 'user.name', 'Test'); git(clone, 'config', 'user.email', 'test@example.invalid');
  fs.writeFileSync(path.join(root, 'target.txt'), 'target', 'utf8'); git(root, 'add', 'target.txt'); git(root, 'commit', '-m', 'target');
  const head = git(root, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(clone, 'new.txt'), 'new', 'utf8'); git(clone, 'add', 'new.txt'); git(clone, 'commit', '-m', 'new');
  const source = { root: clone, commit: git(clone, 'rev-parse', 'HEAD') }, target = { root, commit: head };
  assert.equal(compareResearchGitVersions(source, target).status, 'needs-isolation');
  const plan = { target: { ...target, branch }, sources: [source], integrationRoot: path.join(parent, 'isolated') };
  integration.createResearchIntegration(plan);
  assert.equal(integration.inspectResearchIntegrationCreation(plan).ready, true);
  assert.equal(integration.prepareResearchIntegrationSource(plan, head, source).status, 'ready');
  const review = integration.inspectResearchIntegrationSource(plan, head, source);
  const merged = integration.commitResearchIntegrationSource(plan, head, source, review.tree);
  integration.applyResearchIntegration(plan, merged);
  assert.equal(fs.readFileSync(path.join(root, 'new.txt'), 'utf8'), 'new');
  assert.equal(git(clone, 'rev-parse', 'HEAD'), source.commit);
});
