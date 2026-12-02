const test = require('node:test'), assert = require('node:assert/strict');
const { ReleaseClient, RateLimitedError } = require('../../dist/updates/ReleaseClient');
const { componentUpdate } = require('../../dist/features/ExtensionUpdates');

// Shape from GitHub expanded_assets v0.5.483, captured 2026-12-02.
function row(repo, tag, name, digest = 'a'.repeat(64)) {
  return `<li data-view-component="true" class="Box-row d-flex flex-column flex-md-row"><div><a href="/${repo}/releases/download/${tag}/${name}" rel="nofollow" data-turbo="false"><span class="text-bold">${name}</span></a></div><div><clipboard-copy id="clipboard-button-sha256:${digest}" aria-label="Copy to clipboard digest for ${name}" type="button" value="sha256:${digest}"></clipboard-copy></div></li>`;
}
function source(options = {}) {
  const calls = []; let cancelled = 0;
  const fetcher = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', redirect: init.redirect });
    const repo = url.includes('SimpleExperiment') ? 'zlinkw/SimpleExperiment' : 'zlinkw/SimpleSFTP';
    const tag = repo.endsWith('SimpleExperiment') ? 'v1.2.3' : 'v1.2.4';
    const name = repo.endsWith('SimpleExperiment') ? 'simple-experiment-1.2.3.vsix' : 'simple-sftp-1.2.4.vsix';
    if (url.endsWith('/releases/latest')) return new Response(new ReadableStream({ cancel() { cancelled++; } }), { status: 302, headers: { location: options.badRedirect ? 'https://evil.invalid/tag/v1.2.3' : `/${repo}/releases/tag/${tag}` } });
    if (url.includes('/expanded_assets/')) return new Response(options.html === undefined ? row(repo, tag, name) : options.html(repo, tag, name));
    if (init.method === 'HEAD') return new Response(null, { status: 200, headers: options.noLength ? {} : { 'content-length': '100' } });
    if (url.endsWith('.vsix.sha256')) return new Response(`${'b'.repeat(64)}  ${name}\n`);
    throw Error(`unexpected request ${url}`);
  };
  return { calls, cancelled: () => cancelled, client: new ReleaseClient(fetcher) };
}
test('web latest resolves paired releases and retains precise package identity', async () => {
  const f = source(), plan = await f.client.check(() => '1.0.0', true);
  assert.equal(plan.status, 'update_available');
  assert.equal(plan.experiment.vsix.size, 100); assert.equal(plan.sftp.vsix.digest, 'sha256:' + 'a'.repeat(64));
  assert.equal(plan.experiment.latestVersion, '1.2.3');
  assert.equal(f.calls.filter(c => c.method === 'HEAD').length, 2);
  assert.equal(f.cancelled(), 2, 'both unused redirect bodies are cancelled');
  assert.ok(f.calls.every(c => !c.url.includes('api.github.com')));
  assert.ok(f.calls.filter(c => c.url.endsWith('/latest')).every(c => c.redirect === 'manual'));
  const older = source(), current = await older.client.check(() => '9.0.0', true);
  assert.equal(current.status, 'up_to_date'); assert.equal(current.experiment.updateAvailable, false);
});
test('web release reads the exact checksum when the asset has no displayed digest', async () => {
  const f = source({ html: (repo, tag, name) => row(repo, tag, name).replace(/<clipboard-copy\b[^>]*><\/clipboard-copy>/, '') + row(repo, tag, name + '.sha256') });
  const plan = await f.client.check(() => '1.0.0', true);
  assert.equal(plan.experiment.vsix.digest, 'sha256:' + 'b'.repeat(64));
  assert.equal(f.calls.filter(c => c.url.endsWith('.vsix.sha256')).length, 2);
});
test('web release rejects invalid redirects, assets, digests and missing precise sizes', async () => {
  for (const options of [
    { badRedirect: true }, { html: () => '<div>unexpected</div>' },
    { html: (repo, tag, name) => row(repo, tag, name).replace(`digest for ${name}`, 'digest for other.vsix') },
    { html: (repo, tag, name) => row(repo, tag, name).replace(`/${repo}/releases/download/`, '/other/repo/releases/download/') },
    { noLength: true },
  ]) await assert.rejects(source(options).client.check(() => '1.0.0', true));
});
test('web release distinguishes ordinary access denial from an explicit rate limit', async () => {
  const denied = new ReleaseClient(async () => new Response('denied', { status: 403 }));
  await assert.rejects(denied.check(() => '1.0.0', true), error => !(error instanceof RateLimitedError) && /未确认限流/.test(error.message));
  const limited = new ReleaseClient(async () => new Response('limited', { status: 429, headers: { 'retry-after': '60' } }), () => 0);
  await assert.rejects(limited.check(() => '1.0.0', true), error => error instanceof RateLimitedError && error.retryAt === 60000);
});
test('web release preserves platform preference and rejects duplicate matches', async () => {
  const platform = source({ html: (repo, tag, name) => row(repo, tag, name) + row(repo, tag, name.replace('.vsix', '-win32-x64.vsix')) });
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform'), originalArch = Object.getOwnPropertyDescriptor(process, 'arch');
  try {
    Object.defineProperty(process, 'platform', { value: 'win32' }); Object.defineProperty(process, 'arch', { value: 'x64' });
    const plan = await platform.client.check(() => '1.0.0', true);
    assert.match(plan.experiment.vsix.name, /-win32-x64\.vsix$/);
    for (const version of ['1.2.3', '1.2.3-beta.1', '1.2.3+build.5', '1.2.3-beta.1+build.5']) {
      const asset = name => ({ name, browser_download_url: `https://github.com/zlinkw/SimpleExperiment/releases/download/v${version}/${name}`, size: 100 });
      const universal = `simple-experiment-${version}.vsix`, specific = `simple-experiment-${version}-win32-x64.vsix`;
      const resolve = names => componentUpdate('simple-local.simple-experiment', 'zlinkw/SimpleExperiment', 'SimpleExperiment', '1.0.0',
        { tagName: version, assets: names.map(asset) }, 'simple-experiment', 'win32-x64');
      assert.equal(resolve([universal]).vsix.name, universal);
      assert.equal(resolve([universal, specific]).vsix.name, specific);
    }
    const duplicate = source({ html: (repo, tag, name) => row(repo, tag, name) + row(repo, tag, name) });
    await assert.rejects(duplicate.client.check(() => '1.0.0', true), /缺少可安装的 VSIX/);
  } finally { Object.defineProperty(process, 'platform', originalPlatform); Object.defineProperty(process, 'arch', originalArch); }
});
