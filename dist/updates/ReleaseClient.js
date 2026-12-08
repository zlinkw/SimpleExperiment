"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReleaseClient = exports.RateLimitedError = void 0;
exports.assertUpdateUrl = assertUpdateUrl;
const ExtensionUpdates_1 = require("../features/ExtensionUpdates");
const REPOS = [ExtensionUpdates_1.SFTP_UPDATE_REPO, ExtensionUpdates_1.EXPERIMENT_UPDATE_REPO];
function assertUpdateUrl(value, repo) {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash
        || !(repo ? [repo] : REPOS).some(r => url.hostname === "api.github.com" && url.pathname === `/repos/${r}/releases/latest`
            || url.hostname === "github.com" && url.pathname.startsWith(`/${r}/releases/download/`) && !/%2f|%5c|%2e/i.test(url.pathname)))
        throw new Error("更新来源不属于已配置的 Windows 插件公开 Release。");
}
function assertReleaseQueryUrl(value) {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash || url.hostname !== "github.com"
        || !REPOS.some(repo => url.pathname === `/${repo}/releases/latest` || url.pathname.startsWith(`/${repo}/releases/expanded_assets/`))
        || /%2f|%5c|%2e/i.test(url.pathname))
        throw new Error("Release 查询来源无效。");
}
/** Proven GitHub quota exhaustion: a temporary deferral with a concrete retry time,
 * NOT a check failure. Callers may report it as a waiting state but must not render
 * it as "检查失败" and must not treat cached data as freshly verified. */
class RateLimitedError extends Error {
    retryAt;
    constructor(message, retryAt) {
        super(message);
        this.retryAt = retryAt;
        this.name = "RateLimitedError";
    }
}
exports.RateLimitedError = RateLimitedError;
function webAssets(html, repo, tag) {
    const prefix = `/${repo}/releases/download/${tag}/`, assets = [];
    for (const item of html.match(/<li\b[^>]*>[\s\S]*?<\/li>/gi) || []) {
        const links = [...item.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/gi)].map(match => match[1]);
        const downloads = links.filter(link => link.includes("/releases/download/"));
        if (!downloads.length)
            continue;
        if (downloads.length !== 1 || !downloads[0].startsWith(prefix))
            throw new Error("Release 资产不属于所选仓库或版本。");
        const name = downloads[0].slice(prefix.length);
        if (!/^[A-Za-z0-9._+-]+$/.test(name))
            throw new Error("Release 资产名称无效。");
        const copies = [...item.matchAll(/<clipboard-copy\b([^>]*)>/gi)];
        if (copies.length > 1)
            throw new Error("Release 资产摘要存在歧义。");
        let digest = "";
        if (copies.length) {
            const attrs = copies[0][1], label = /\baria-label="([^"]*)"/i.exec(attrs)?.[1];
            digest = /\bvalue="([^"]*)"/i.exec(attrs)?.[1] || "";
            if (label !== `Copy to clipboard digest for ${name}` || !/^sha256:[a-f0-9]{64}$/i.test(digest))
                throw new Error("Release 资产摘要或归属无效。");
        }
        assets.push({ name, browser_download_url: `https://github.com${downloads[0]}`, digest });
    }
    if (!assets.length)
        throw new Error("Release 资产列表为空或网页格式无法识别。");
    return assets;
}
/** Stable Release web client with single-flight and bounded backoff. */
class ReleaseClient {
    fetcher;
    now;
    retryStore;
    cache = new Map();
    inflight = new Map();
    checking;
    retryAt = 0;
    retryLoaded;
    failures = 0;
    constructor(fetcher = fetch, now = Date.now, retryStore) {
        this.fetcher = fetcher;
        this.now = now;
        this.retryStore = retryStore;
    }
    /** The persisted backoff is async (globalState); load once and keep request() synchronous
     * so single-flight identity (request === request) stays proven by the existing tests. */
    loadRetryAt() {
        // Promise.resolve().then(...) also catches a synchronous throw from load(); a
        // persisted window is honored only while finite and inside the client's own 24h
        // cap, so a corrupt far-future value can never lock checks out forever.
        return this.retryLoaded ??= Promise.resolve().then(() => this.retryStore?.load()).then(at => {
            if (typeof at === "number" && Number.isFinite(at) && at > this.retryAt && at > this.now() && at <= this.now() + 86400000)
                this.retryAt = at;
        }, () => { });
    }
    request(url, maxBytes, manual = false) {
        if (url.includes("/releases/expanded_assets/"))
            assertReleaseQueryUrl(url);
        else
            assertUpdateUrl(url);
        const pending = this.inflight.get(url);
        if (pending)
            return pending;
        const result = this.loadRetryAt().then(() => {
            const cached = this.cache.get(url);
            if (!manual && cached && cached.until > this.now())
                return cached.bytes;
            if (this.retryAt > this.now())
                throw new RateLimitedError(`GitHub 限流；${new Date(this.retryAt).toISOString()} 后重试。`, this.retryAt);
            return this.fetchBytes(url, maxBytes, cached);
        }).finally(() => this.inflight.delete(url));
        this.inflight.set(url, result);
        return result;
    }
    async fetchBytes(url, maxBytes, cached) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), maxBytes > 4 * 1024 * 1024 ? 120000 : 20000);
        try {
            const response = await this.fetcher(url, { headers: { Accept: "application/vnd.github+json", "User-Agent": "SimpleExperiment-Windows",
                    ...(cached?.etag ? { "If-None-Match": cached.etag } : {}) }, signal: controller.signal });
            if (response.status === 304 && cached) {
                cached.until = this.now() + 300000;
                return cached.bytes;
            }
            if (!response.ok)
                await this.httpError(response);
            const bytes = await this.readResponse(response, maxBytes);
            this.failures = 0;
            if (maxBytes <= 4 * 1024 * 1024) {
                this.cache.set(url, { bytes, etag: response.headers.get("etag") || "", until: this.now() + 300000 });
                while (this.cache.size > 128)
                    this.cache.delete(this.cache.keys().next().value);
            }
            return bytes;
        }
        finally {
            clearTimeout(timer);
        }
    }
    async httpError(response) {
        const bytes = await this.readResponse(response, 16384).catch(() => Buffer.alloc(0));
        let rateMessage = false;
        try {
            rateMessage = /secondary rate limit|API rate limit exceeded|abuse detection mechanism/i.test(JSON.parse(bytes.toString("utf8"))?.message || "");
        }
        catch { /* Unproven 403 is not quota exhaustion. */ }
        const retry = response.headers.get("retry-after");
        const retryMs = retry ? (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - this.now()) : NaN;
        const primary = response.headers.get("x-ratelimit-remaining") === "0";
        if (response.status === 429 || response.status === 403 && (primary || Number.isFinite(retryMs) && retryMs >= 0 || rateMessage)) {
            this.failures++;
            const reset = primary ? Number(response.headers.get("x-ratelimit-reset")) * 1000 - this.now() : 0;
            this.retryAt = this.now() + Math.min(86400000, Math.max(60000, Number.isFinite(retryMs) ? retryMs : 0, Number.isFinite(reset) ? reset : 0, Math.min(1800000, 60000 * 2 ** Math.min(this.failures - 1, 5))));
            // Await the persistence before settling the check (a reload right after the
            // error must see the window); a sync throw or async reject keeps the in-memory
            // backoff and is stated openly inside the same RateLimitedError — never silent.
            let persisted = true;
            if (this.retryStore) {
                try {
                    await this.retryStore.save(this.retryAt);
                }
                catch {
                    persisted = false;
                }
            }
            throw new RateLimitedError(`GitHub HTTP ${response.status}；限流至 ${new Date(this.retryAt).toISOString()}。`
                + (this.retryStore && !persisted ? "（退避记录保存失败：重启后可能需按下一次响应重新退避）" : ""), this.retryAt);
        }
        throw new Error(`GitHub 检查失败：HTTP ${response.status}${response.status === 403 ? "，访问被拒绝；未确认限流" : ""}。`);
    }
    async metadata(url, method, redirect) {
        if (method === "GET")
            assertReleaseQueryUrl(url);
        else
            assertUpdateUrl(url);
        await this.loadRetryAt();
        if (this.retryAt > this.now())
            throw new RateLimitedError(`GitHub 限流；${new Date(this.retryAt).toISOString()} 后重试。`, this.retryAt);
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
        try {
            const response = await this.fetcher(url, { method, redirect, headers: { "User-Agent": "SimpleExperiment-Windows" }, signal: controller.signal });
            if (!response.ok && !(method === "GET" && [301, 302, 303, 307, 308].includes(response.status)))
                await this.httpError(response);
            if (method === "HEAD" && response.url && new URL(response.url).protocol !== "https:")
                throw new Error("Release 资产下载跳转必须使用 HTTPS。");
            if (response.body)
                await response.body.cancel();
            return response;
        }
        finally {
            clearTimeout(timer);
        }
    }
    async readResponse(response, maxBytes) {
        const reader = response.body?.getReader();
        if (!reader)
            throw new Error("GitHub 响应为空。");
        const chunks = [];
        let size = 0;
        try {
            if (Number(response.headers.get("content-length")) > maxBytes)
                throw new Error("GitHub 响应过大。");
            for (;;) {
                const item = await reader.read();
                if (item.done)
                    break;
                size += item.value.byteLength;
                if (size > maxBytes)
                    throw new Error("GitHub 响应超出上限。");
                chunks.push(Buffer.from(item.value));
            }
        }
        catch (error) {
            await reader.cancel().catch(() => undefined);
            throw error;
        }
        return Buffer.concat(chunks, size);
    }
    check(installed, manual = false) {
        if (this.checking)
            return this.checking;
        this.checking = this.checkReleases(installed, manual).finally(() => { this.checking = undefined; });
        return this.checking;
    }
    async checkReleases(installed, manual) {
        const parts = await Promise.all(REPOS.map(async (repo) => {
            const latestUrl = `https://github.com/${repo}/releases/latest`;
            const response = await this.metadata(latestUrl, "GET", "manual");
            const location = response.headers.get("location");
            if (!location)
                throw new Error(`${repo} Latest 未返回版本跳转。`);
            const releaseUrl = new URL(location, latestUrl), prefix = `/${repo}/releases/tag/`;
            if (releaseUrl.protocol !== "https:" || releaseUrl.hostname !== "github.com" || releaseUrl.username || releaseUrl.password || releaseUrl.port || releaseUrl.search || releaseUrl.hash || !releaseUrl.pathname.startsWith(prefix))
                throw new Error(`${repo} Latest 跳转不属于该仓库。`);
            const tag = releaseUrl.pathname.slice(prefix.length), version = (0, ExtensionUpdates_1.normalizeReleaseVersion)(tag);
            if (!version || tag.replace(/^v/i, "") !== version)
                throw new Error(`${repo} Latest 版本无效。`);
            const html = (await this.request(`https://github.com/${repo}/releases/expanded_assets/${tag}`, 4 * 1024 * 1024, manual)).toString("utf8");
            const assets = webAssets(html, repo, tag);
            const experiment = repo === ExtensionUpdates_1.EXPERIMENT_UPDATE_REPO;
            const component = (0, ExtensionUpdates_1.componentUpdate)(experiment ? ExtensionUpdates_1.EXPERIMENT_EXTENSION_ID : ExtensionUpdates_1.SFTP_EXTENSION_ID, repo, experiment ? "SimpleExperiment" : "SimpleSFTP", installed(experiment ? ExtensionUpdates_1.EXPERIMENT_EXTENSION_ID : ExtensionUpdates_1.SFTP_EXTENSION_ID), { tagName: tag, htmlUrl: releaseUrl.toString(), assets }, experiment ? "simple-experiment" : "simple-sftp", (0, ExtensionUpdates_1.currentTargetPlatform)());
            if (component.vsix) {
                const head = await this.metadata(component.vsix.url, "HEAD", "follow");
                const length = head.headers.get("content-length"), size = Number(length);
                if (!length || !/^\d+$/.test(length) || !Number.isSafeInteger(size) || size < 22 || size > 128 * 1024 * 1024)
                    throw new Error(`${component.label} Release 资产缺少有效的精确大小。`);
                component.vsix = { ...component.vsix, size, digest: `sha256:${await this.checksum(component)}` };
            }
            return component;
        }));
        const plan = (0, ExtensionUpdates_1.planPairedUpdates)(parts[1], parts[0]);
        if (plan.status === "error")
            throw new Error(plan.message);
        return plan;
    }
    async checksum(component) {
        const direct = /^sha256:([a-f0-9]{64})$/i.exec(component.vsix?.digest || "")?.[1];
        if (direct)
            return direct.toLowerCase();
        if (!component.checksum)
            throw new Error(`${component.label} 缺少可信 SHA-256。`);
        assertUpdateUrl(component.checksum.url, component.repo);
        const text = (await this.request(component.checksum.url, 4096, true)).toString("utf8").trim();
        const match = /^([a-f0-9]{64})\s+\*?([^\r\n]+)$/i.exec(text);
        if (!match || match[2] !== component.vsix?.name)
            throw new Error("更新 SHA-256 清单未绑定该精确资产。");
        return match[1].toLowerCase();
    }
}
exports.ReleaseClient = ReleaseClient;
