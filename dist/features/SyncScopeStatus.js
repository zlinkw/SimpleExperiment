"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.localScopeHashCachePath = localScopeHashCachePath;
exports.requireCompleteScopeInventory = requireCompleteScopeInventory;
exports.scopeInventoryPathAllowed = scopeInventoryPathAllowed;
exports.collectLocalScopeInventory = collectLocalScopeInventory;
exports.collectSelectedLocalScopeFiles = collectSelectedLocalScopeFiles;
exports.collectLocalScopeMetadata = collectLocalScopeMetadata;
exports.hashLocalScopeNames = hashLocalScopeNames;
exports.buildScopeStatuses = buildScopeStatuses;
const PlanArtifactSync_1 = require("./PlanArtifactSync");
const fs = __importStar(require("node:fs/promises"));
const node_fs_1 = require("node:fs");
const path = __importStar(require("node:path"));
const crypto = __importStar(require("node:crypto"));
const SyncResolution_1 = require("./SyncResolution");
const ProjectRootMap_1 = require("./ProjectRootMap");
const HostOperationLease_1 = require("../core/HostOperationLease");
const ProjectStatePaths_1 = require("./ProjectStatePaths");
const StateStore_1 = require("../state/StateStore");
const SCOPE_HASH_SCHEMA_VERSION = 1;
const LOCAL_SCOPE_MAX_DIRECTORIES = 10_000;
const LOCAL_SCOPE_MAX_ENTRIES = 100_000;
const LOCAL_SCOPE_MAX_FILES = 50_000;
const SCOPE_HASH_CACHE_MAX_FILES = 50_000;
const SCOPE_HASH_CACHE_MAX_BYTES = 16 * 1024 * 1024;
const LOCAL_SCOPE_MAX_RELATIVE_PATH_LENGTH = 4096;
/** Process-local mirror. Persistence lives beside the code-manifest cache and is the restart source. */
const localHashCache = new Map();
const LOCAL_HASH_CACHE_LIMIT = 8192;
function rememberLocalScopeHash(full, identity, file) {
    localHashCache.delete(full);
    localHashCache.set(full, { identity, file });
    while (localHashCache.size > LOCAL_HASH_CACHE_LIMIT)
        localHashCache.delete(localHashCache.keys().next().value);
}
/** r18#5: recomputable scope-hash cache now lives inside the consumed project's cache bucket
 * (simple_cluster/cache/simple-experiment/scope-hash-cache). Identity formula, rows, limits and
 * lock semantics unchanged; old globalStorage caches are left in place untouched (never
 * migrated/scanned/deleted — a missing cache only forces a rehash). */
function localScopeHashCachePath(projectRoot) {
    const resolved = path.resolve(projectRoot);
    const id = crypto.createHash("sha256").update(process.platform === "win32" ? resolved.toLowerCase() : resolved).digest("hex");
    return path.join((0, ProjectStatePaths_1.projectCacheDir)(projectRoot, "simple-experiment"), "scope-hash-cache", `${id}.json`);
}
function bigintString(value) {
    if (typeof value === "bigint")
        return value.toString();
    if (typeof value === "number" && Number.isFinite(value))
        return Number.isSafeInteger(value) ? String(value) : value.toFixed(0);
    return "";
}
function finiteTime(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
function scopeHashIdentity(stat) {
    const dev = bigintString(stat.dev);
    const ino = bigintString(stat.ino);
    const mtimeMs = finiteTime(stat.mtimeMs);
    const ctimeMs = finiteTime(stat.ctimeMs);
    const birthtimeMs = finiteTime(stat.birthtimeMs);
    if (!dev || !ino || mtimeMs === undefined || ctimeMs === undefined || birthtimeMs === undefined || !Number.isSafeInteger(stat.size))
        return undefined;
    return { dev, ino, size: stat.size, mtimeMs, ctimeMs, birthtimeMs };
}
function scopeHashIdentityKey(identity) {
    return `${identity.dev}:${identity.ino}:${identity.size}:${identity.mtimeMs}:${identity.ctimeMs}:${identity.birthtimeMs}`;
}
function sameScopeHashIdentity(row, identity) {
    return Boolean(row && identity
        && row.dev === identity.dev
        && row.ino === identity.ino
        && row.size === identity.size
        && row.mtimeMs === identity.mtimeMs
        && row.ctimeMs === identity.ctimeMs
        && row.birthtimeMs === identity.birthtimeMs
        && /^[a-f0-9]{64}$/i.test(String(row.sha256 || "")));
}
async function readScopeHashCache(file) {
    let handle;
    try {
        const stat = await fs.lstat(file);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > SCOPE_HASH_CACHE_MAX_BYTES)
            return { schemaVersion: SCOPE_HASH_SCHEMA_VERSION, files: {} };
        const flags = node_fs_1.constants.O_RDONLY | (process.platform !== "win32" && typeof node_fs_1.constants.O_NOFOLLOW === "number" ? node_fs_1.constants.O_NOFOLLOW : 0);
        handle = await fs.open(file, flags);
        const opened = await handle.stat();
        if (!opened.isFile() || bigintString(opened.dev) !== bigintString(stat.dev) || bigintString(opened.ino) !== bigintString(stat.ino)
            || opened.size > SCOPE_HASH_CACHE_MAX_BYTES)
            return { schemaVersion: SCOPE_HASH_SCHEMA_VERSION, files: {} };
        const chunks = [];
        let totalBytes = 0;
        for (;;) {
            const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, SCOPE_HASH_CACHE_MAX_BYTES + 1 - totalBytes));
            const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
            if (!bytesRead)
                break;
            totalBytes += bytesRead;
            if (totalBytes > SCOPE_HASH_CACHE_MAX_BYTES)
                return { schemaVersion: SCOPE_HASH_SCHEMA_VERSION, files: {} };
            chunks.push(chunk.subarray(0, bytesRead));
        }
        const parsed = JSON.parse(Buffer.concat(chunks, totalBytes).toString("utf8"));
        if (parsed?.schemaVersion === SCOPE_HASH_SCHEMA_VERSION && parsed.files && typeof parsed.files === "object" && !Array.isArray(parsed.files)) {
            const files = {};
            for (const [relative, raw] of Object.entries(parsed.files).slice(-SCOPE_HASH_CACHE_MAX_FILES)) {
                try {
                    if ((0, SyncResolution_1.safeSyncPath)(relative) !== relative || relative.length > LOCAL_SCOPE_MAX_RELATIVE_PATH_LENGTH)
                        continue;
                }
                catch {
                    continue;
                }
                const row = raw;
                if (!row || typeof row !== "object" || !/^[a-f0-9]{64}$/i.test(String(row.sha256 || ""))
                    || !/^\d+$/.test(String(row.dev || "")) || !/^\d+$/.test(String(row.ino || ""))
                    || !Number.isSafeInteger(row.size) || row.size < 0
                    || ![row.mtimeMs, row.ctimeMs, row.birthtimeMs].every((value) => typeof value === "number" && Number.isFinite(value)))
                    continue;
                files[relative] = { ...row, sha256: row.sha256.toLowerCase() };
            }
            return { schemaVersion: SCOPE_HASH_SCHEMA_VERSION, files };
        }
    }
    catch {
        // A missing or damaged cache only forces a rehash.
    }
    finally {
        await handle?.close().catch(() => undefined);
    }
    return { schemaVersion: SCOPE_HASH_SCHEMA_VERSION, files: {} };
}
async function writeScopeHashCache(file, document) {
    if (Object.keys(document.files).length > SCOPE_HASH_CACHE_MAX_FILES)
        throw new Error("同步范围哈希缓存超过文件数上限。");
    const serialized = JSON.stringify(document);
    if (Buffer.byteLength(serialized, "utf8") > SCOPE_HASH_CACHE_MAX_BYTES)
        throw new Error("同步范围哈希缓存超过字节上限。");
    const fullPath = path.resolve(file);
    const root = path.dirname(fullPath);
    await new HostOperationLease_1.HostOperationLeaseManager().run({
        pluginId: "simple-local.simple-experiment",
        workspaceUri: root,
        hostProjectPath: root,
        actionType: "scope-hash-cache-write",
        actionLabel: "保存同步清单哈希缓存",
        waitForConflict: true,
        resources: [{ server: "local", project: root, target: fullPath }],
    }, () => (0, StateStore_1.atomicWriteText)(fullPath, serialized));
}
function requireCompleteScopeInventory(result, location = "") {
    const unverified = Object.entries(result.unverifiedFiles || {});
    if (unverified.length)
        throw new Error(`${location ? `${location}：` : ""}清单有 ${unverified.length} 个未验证路径（${unverified[0][0]}：${unverified[0][1]}），请确认该路径后刷新重试。`);
    return result;
}
function scopeInventoryPathAllowed(relative, directory = false, machineStatePrefixes = [], includeArtifactFiles = false) {
    // Machine state is excluded ONLY from the verified mapping: prefixes come from
    // the resolved absolute state root of this project/Worker (ProjectRootMap),
    // never from directory-name guessing, so a legitimate work_dirs/run/state/...
    // tree stays syncable while a custom-nested state directory is excluded by its
    // mapped prefix.
    if (machineStatePrefixes.length && (0, ProjectRootMap_1.isUnderMachineStatePrefixes)(relative, machineStatePrefixes))
        return false;
    const parts = relative.toLowerCase().split("/");
    const basename = parts.at(-1) || "";
    // Completed jobs may declare ordinary files with these suffixes; verified
    // machine-state roots and the remaining protected paths still apply.
    if (!directory && !includeArtifactFiles && (basename.endsWith(".writing") || basename.endsWith(".pending") || /\.tmp(?:\.|$)/.test(basename) || basename.includes(".upload.")))
        return false;
    if (parts[0] === "tmp" && parts.length > 1 && parts[1] !== "result"
        || parts.some((part) => [".git", ".vscode", ".codex", ".agents", ".coding-tools", ".local-gpt", ".runtime", "clean_dir", "zlk_cluster"].includes(part))
        || !includeArtifactFiles && parts.some((part) => [".venv", "venv", "env", "node_modules", "__pycache__", ".cache", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".tox"].includes(part)))
        return false;
    if (parts[0] === "experiments" && parts[1] === "results" && parts.at(-1)?.endsWith(".csv.lock"))
        return false;
    if (!includeArtifactFiles && parts[0] === "work_dirs" && parts.at(-1) === ".tb_mean.lock")
        return false;
    if (!includeArtifactFiles && parts.at(-1)?.startsWith(".env"))
        return false;
    if (!(includeArtifactFiles && ["work_dirs", "work_dir"].includes(parts[0])) && ["plan_sync_ledger.json", "project_mirror_state.json"].includes(parts.at(-1) || ""))
        return false;
    if (parts[0] !== "simple_cluster" || parts.length < 2)
        return true;
    if (["results", "debug_runs"].includes(parts[1]))
        return true;
    if (parts[1] !== "tmp")
        return false;
    if (parts.length === 2 || parts[2] === "tmux_logs")
        return true;
    if (parts[2] === "cluster_scheduler")
        return parts.length === 3 && directory || parts[3] === "logs" || parts.length === 4 && parts.at(-1)?.endsWith(".log") === true;
    return false;
}
async function collectLocalScopeInventory(root, relative = ".", recursive = true, onUnverified, cacheFile, machineStatePrefixes = []) {
    const names = await listLocalScopeFileNames(root, relative, recursive, onUnverified, undefined, undefined, undefined, machineStatePrefixes);
    return hashLocalScopeNames(root, names, onUnverified, cacheFile, {}, machineStatePrefixes);
}
/** One hash pool for every confirmed file and directory. Directory walks only list names. */
async function collectSelectedLocalScopeFiles(root, items, cacheFile, machineStatePrefixes = []) {
    const names = new Set();
    const budget = { directories: 0, entries: 0, files: 0 };
    for (const item of items) {
        if (item.directory) {
            const found = await listLocalScopeFileNames(root, item.path, true, undefined, budget, undefined, undefined, machineStatePrefixes);
            if (!found.length)
                throw new Error(`来源目录没有可同步文件：${item.path}`);
            for (const relative of found) {
                names.add(relative);
                if (names.size > LOCAL_SCOPE_MAX_FILES)
                    throw new Error(`本机选择超过文件上限 ${LOCAL_SCOPE_MAX_FILES}。`);
            }
        }
        else {
            names.add(normalizeLocalScopeRelative(item.path));
            if (names.size > LOCAL_SCOPE_MAX_FILES)
                throw new Error(`本机选择超过文件上限 ${LOCAL_SCOPE_MAX_FILES}。`);
        }
    }
    return hashLocalScopeNames(root, [...names], undefined, cacheFile, {}, machineStatePrefixes);
}
function normalizeLocalScopeRelative(relative) {
    if (relative === ".")
        return "";
    const safe = (0, SyncResolution_1.safeSyncPath)(relative);
    if (safe.length > LOCAL_SCOPE_MAX_RELATIVE_PATH_LENGTH)
        throw new Error("本机清单路径超过长度上限。");
    return safe;
}
function sameLocalPath(left, right) {
    const a = path.resolve(left);
    const b = path.resolve(right);
    return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
function isWithinLocalRoot(root, candidate) {
    const relative = path.relative(root, candidate);
    return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
async function resolveLocalScopeRoot(root) {
    const rootPath = path.resolve(root);
    const stat = await fs.lstat(rootPath).catch((error) => {
        if (error.code === "ENOENT")
            throw new Error(`本机同步根目录不存在：${rootPath}`);
        throw error;
    });
    if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new Error(`本机同步根目录不是普通目录：${rootPath}`);
    return { realPath: await fs.realpath(rootPath), device: bigintString(stat.dev) };
}
async function verifyLocalScopeEntry(root, relative, expected) {
    const normalized = normalizeLocalScopeRelative(relative);
    if (!normalized)
        throw new Error("本机同步根目录不能作为文件或子目录目标。");
    const parts = normalized.split("/");
    let current = root.realPath;
    let finalStat;
    for (let index = 0; index < parts.length; index++) {
        current = path.join(current, parts[index]);
        const stat = await fs.lstat(current, { bigint: false });
        if (stat.isSymbolicLink() || (root.device && bigintString(stat.dev) !== root.device))
            throw new Error(`本机清单路径包含符号链接或跨设备目录：${normalized}`);
        if (index < parts.length - 1 && !stat.isDirectory())
            throw new Error(`本机清单父路径不是目录：${normalized}`);
        const real = await fs.realpath(current);
        if (!isWithinLocalRoot(root.realPath, real) || !sameLocalPath(real, current))
            throw new Error(`本机清单路径越出所选根目录：${normalized}`);
        finalStat = stat;
    }
    if (!finalStat || (expected === "file" ? !finalStat.isFile() : !finalStat.isDirectory()))
        throw new Error(`本机清单目标类型发生变化：${normalized}`);
    return { fullPath: current, stat: finalStat };
}
async function listLocalScopeFileNames(rootPath, relative, recursive = true, onUnverified, budget = { directories: 0, entries: 0, files: 0 }, signal, metadata, machineStatePrefixes = []) {
    const root = await resolveLocalScopeRoot(rootPath);
    const start = normalizeLocalScopeRelative(relative);
    const names = [];
    const pending = [start];
    let nextReport = 0;
    const unverified = (child, reason) => {
        if (!onUnverified)
            throw new Error(`本机清单无法完整验证（${child || "."}）：${reason}`);
        onUnverified(child || ".", reason);
    };
    while (pending.length) {
        signal?.throwIfAborted();
        const current = pending.pop();
        const currentPath = current || ".";
        if (metadata && Date.now() >= nextReport) {
            metadata.report(`正在索引 ${currentPath} · ${budget.entries} 个目录项 · ${budget.files} 个文件`);
            nextReport = Date.now() + 250;
        }
        const candidate = path.join(root.realPath, ...current.split("/").filter(Boolean));
        const initial = await fs.lstat(candidate).catch((error) => {
            if (error.code === "ENOENT" && current) {
                unverified(current, "扫描期间目录已消失");
                return undefined;
            }
            throw error;
        });
        if (!initial)
            continue;
        if (initial.isSymbolicLink() || (root.device && bigintString(initial.dev) !== root.device)) {
            unverified(currentPath, "目录是符号链接或跨设备挂载");
            continue;
        }
        if (initial.isFile()) {
            if (current && scopeInventoryPathAllowed(current, false, machineStatePrefixes)) {
                names.push(current);
                metadata?.file(current, initial);
            }
            continue;
        }
        if (!initial.isDirectory()) {
            unverified(currentPath, "目标不是普通文件或目录");
            continue;
        }
        if (++budget.directories > LOCAL_SCOPE_MAX_DIRECTORIES)
            throw new Error(`本机清单超过目录上限 ${LOCAL_SCOPE_MAX_DIRECTORIES}，拒绝生成不完整清单。`);
        const real = await fs.realpath(candidate);
        if (!isWithinLocalRoot(root.realPath, real) || !sameLocalPath(real, candidate)) {
            unverified(currentPath, "目录解析后越出所选根目录");
            continue;
        }
        metadata?.directory(currentPath, initial);
        const directory = await fs.opendir(candidate, { bufferSize: 32 });
        try {
            for await (const entry of directory) {
                signal?.throwIfAborted();
                if (++budget.entries > LOCAL_SCOPE_MAX_ENTRIES)
                    throw new Error(`本机清单超过目录项上限 ${LOCAL_SCOPE_MAX_ENTRIES}，拒绝生成不完整清单。`);
                if (metadata && (budget.entries % 128 === 0 || Date.now() >= nextReport)) {
                    metadata.report(`正在索引 ${currentPath} · 已读取 ${budget.entries} 个目录项 · ${budget.files} 个文件`);
                    nextReport = Date.now() + 250;
                }
                const child = current ? `${current}/${entry.name}` : entry.name;
                let safeChild;
                try {
                    safeChild = normalizeLocalScopeRelative(child);
                }
                catch (error) {
                    unverified(child, error instanceof Error ? error.message : String(error));
                    continue;
                }
                if (!scopeInventoryPathAllowed(safeChild, entry.isDirectory(), machineStatePrefixes))
                    continue;
                const childPath = path.join(candidate, entry.name);
                const childStat = await fs.lstat(childPath);
                if (childStat.isSymbolicLink() || (root.device && bigintString(childStat.dev) !== root.device)) {
                    unverified(safeChild, "路径是符号链接或跨设备挂载");
                    continue;
                }
                const childReal = await fs.realpath(childPath);
                if (!isWithinLocalRoot(root.realPath, childReal) || !sameLocalPath(childReal, childPath)) {
                    unverified(safeChild, "路径解析后越出所选根目录");
                    continue;
                }
                if (childStat.isDirectory()) {
                    if (recursive)
                        pending.push(safeChild);
                }
                else if (childStat.isFile()) {
                    if (++budget.files > LOCAL_SCOPE_MAX_FILES)
                        throw new Error(`本机清单超过文件上限 ${LOCAL_SCOPE_MAX_FILES}，拒绝生成不完整清单。`);
                    names.push(safeChild);
                    metadata?.file(safeChild, childStat);
                }
                else
                    unverified(safeChild, "路径不是普通文件或目录");
            }
        }
        finally {
            await directory.close().catch(() => undefined);
        }
        const afterRead = await fs.lstat(candidate);
        if (afterRead.isSymbolicLink() || !afterRead.isDirectory() || bigintString(afterRead.dev) !== bigintString(initial.dev)
            || bigintString(afterRead.ino) !== bigintString(initial.ino) || afterRead.mtimeMs !== initial.mtimeMs
            || (root.device && bigintString(afterRead.dev) !== root.device))
            throw new Error(`本机目录在清单扫描期间发生变化：${currentPath}`);
    }
    return names;
}
/** Browsing reads stat facts only; never opens content or writes the hash cache. */
async function collectLocalScopeMetadata(root, relative, signal, report = (_stage) => { }) {
    const unverifiedFiles = {};
    const files = {};
    const directories = {};
    const identity = (stat) => ({ modifiedAtMs: Math.floor(stat.mtimeMs), changedAtMs: stat.ctimeMs, device: String(stat.dev), inode: String(stat.ino) });
    // The guarded walk already verifies each entry and rechecks its directory.
    // Reuse those stat facts instead of walking every file's ancestors a second time.
    await listLocalScopeFileNames(root, relative, true, (name, reason) => { unverifiedFiles[name] = reason; }, undefined, signal, { file: (name, stat) => { files[name] = { size: stat.size, ...identity(stat) }; },
        directory: (name, stat) => { directories[name] = identity(stat); }, report });
    signal?.throwIfAborted();
    return { files, directories, unverifiedFiles };
}
async function hashLocalScopeNames(root, names, onUnverified, cacheFile, options = {}, machineStatePrefixes = []) {
    if (names.length > LOCAL_SCOPE_MAX_ENTRIES)
        throw new Error(`本机哈希清单超过输入上限 ${LOCAL_SCOPE_MAX_ENTRIES}。`);
    const normalizedNames = [...new Set(names.map(normalizeLocalScopeRelative))];
    if (normalizedNames.length > LOCAL_SCOPE_MAX_FILES)
        throw new Error(`本机哈希清单超过文件上限 ${LOCAL_SCOPE_MAX_FILES}。`);
    const requestedNames = new Set(normalizedNames);
    const rootInfo = await resolveLocalScopeRoot(root);
    const persisted = cacheFile ? await readScopeHashCache(cacheFile) : { schemaVersion: SCOPE_HASH_SCHEMA_VERSION, files: {} };
    const activeRows = {};
    const files = {};
    let next = 0;
    let failed = false;
    let fatalError;
    let completed = 0;
    options.signal?.throwIfAborted();
    await Promise.all(Array.from({ length: Math.min(Math.max(1, Math.min(8, options.concurrency || 8)), Math.max(1, normalizedNames.length)) }, async () => {
        for (;;) {
            const index = next++;
            if (index >= normalizedNames.length || fatalError)
                break;
            const relative = normalizedNames[index];
            options.signal?.throwIfAborted();
            let full = path.join(rootInfo.realPath, ...relative.split("/"));
            try {
                if (!scopeInventoryPathAllowed(relative, false, machineStatePrefixes))
                    throw new Error(`本机清单路径属于排除项：${relative}`);
                const verified = await verifyLocalScopeEntry(rootInfo, relative, "file");
                full = verified.fullPath;
                const beforeStat = verified.stat;
                const before = scopeHashIdentity(beforeStat);
                if (!before)
                    throw new Error(`本机文件身份不完整，无法复用哈希：${relative}`);
                const identity = scopeHashIdentityKey(before);
                const memory = localHashCache.get(full);
                const stored = persisted.files[relative];
                const reusable = memory?.identity === identity
                    ? memory.file
                    : sameScopeHashIdentity(stored, before)
                        ? { sha256: stored.sha256.toLowerCase(), size: stored.size, modifiedAtMs: Number.isFinite(stored.modifiedAtMs) ? stored.modifiedAtMs : before.mtimeMs }
                        : undefined;
                if (reusable) {
                    const confirmed = scopeHashIdentity(await fs.lstat(full));
                    if (!confirmed || !sameScopeHashIdentity({ ...before, sha256: reusable.sha256 }, confirmed))
                        throw new Error(`本机文件在复用哈希前发生变化：${relative}`);
                    files[relative] = { ...reusable, changedAtMs: confirmed.ctimeMs, device: confirmed.dev, inode: confirmed.ino };
                    options.onFile?.(relative, files[relative]);
                    activeRows[relative] = { ...confirmed, sha256: reusable.sha256, modifiedAtMs: reusable.modifiedAtMs };
                    rememberLocalScopeHash(full, identity, reusable);
                    continue;
                }
                const hash = crypto.createHash("sha256");
                const openFlags = node_fs_1.constants.O_RDONLY | (process.platform !== "win32" && typeof node_fs_1.constants.O_NOFOLLOW === "number" ? node_fs_1.constants.O_NOFOLLOW : 0);
                const handle = await fs.open(full, openFlags);
                try {
                    const opened = await handle.stat();
                    if (!opened.isFile() || bigintString(opened.dev) !== bigintString(beforeStat.dev) || bigintString(opened.ino) !== bigintString(beforeStat.ino))
                        throw new Error(`本机文件在打开时发生替换：${relative}`);
                    const buffer = Buffer.allocUnsafe(1024 * 1024);
                    let remaining = beforeStat.size;
                    while (remaining > 0) {
                        options.signal?.throwIfAborted();
                        const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, remaining), null);
                        if (!bytesRead)
                            throw new Error(`本机文件在校验期间被截断：${relative}`);
                        hash.update(buffer.subarray(0, bytesRead));
                        remaining -= bytesRead;
                    }
                }
                finally {
                    await handle.close();
                }
                const afterStat = await fs.lstat(full);
                const after = scopeHashIdentity(afterStat);
                if (!afterStat.isFile() || afterStat.isSymbolicLink() || bigintString(afterStat.dev) !== rootInfo.device || !after || !sameScopeHashIdentity({ ...before, sha256: "0".repeat(64) }, after))
                    throw new Error(`本机文件在校验时变更：${relative}`);
                const file = { sha256: hash.digest("hex"), size: after.size, modifiedAtMs: afterStat.mtimeMs,
                    changedAtMs: after.ctimeMs, device: after.dev, inode: after.ino };
                rememberLocalScopeHash(full, identity, file);
                activeRows[relative] = { ...after, sha256: file.sha256, modifiedAtMs: file.modifiedAtMs };
                files[relative] = file;
                options.onFile?.(relative, file);
            }
            catch (error) {
                options.signal?.throwIfAborted();
                const missing = error?.code === "ENOENT";
                if (missing)
                    localHashCache.delete(full);
                else
                    failed = true;
                if (!onUnverified) {
                    fatalError ??= error;
                    continue;
                }
                try {
                    onUnverified(relative, error instanceof Error ? error.message : String(error));
                }
                catch (callbackError) {
                    fatalError ??= callbackError;
                }
            }
            finally {
                options.onProgress?.(++completed, normalizedNames.length);
            }
        }
    }));
    if (fatalError)
        throw fatalError;
    options.signal?.throwIfAborted();
    if (cacheFile && !failed) {
        try {
            await (0, ProjectStatePaths_1.ensureProjectManagedCacheFileDirectory)(root, cacheFile); // 受管树内缓存写入前逐层守卫（symlink 即拒）
            await writeScopeHashCache(cacheFile, { schemaVersion: SCOPE_HASH_SCHEMA_VERSION, files: boundedScopeHashRows(activeRows, persisted.files, requestedNames) });
        }
        catch (error) {
            console.warn(`[SimpleExperiment] local scope hash cache write failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return files;
}
function boundedScopeHashRows(active, previous, requested) {
    const files = {};
    let bytes = Buffer.byteLength(`{"schemaVersion":${SCOPE_HASH_SCHEMA_VERSION},"files":{}}`, "utf8");
    let count = 0;
    const add = (relative, row) => {
        if (count >= SCOPE_HASH_CACHE_MAX_FILES || relative.length > LOCAL_SCOPE_MAX_RELATIVE_PATH_LENGTH)
            return;
        const entryBytes = Buffer.byteLength(`${JSON.stringify(relative)}:${JSON.stringify(row)}`, "utf8") + (count ? 1 : 0);
        if (bytes + entryBytes > SCOPE_HASH_CACHE_MAX_BYTES)
            return;
        files[relative] = row;
        bytes += entryBytes;
        count++;
    };
    for (const [relative, row] of Object.entries(active))
        add(relative, row);
    for (const [relative, row] of Object.entries(previous).reverse())
        if (!files[relative] && !requested.has(relative))
            add(relative, row);
    return files;
}
function ownerForPath(path, ledger) {
    const plans = new Set(Object.values(ledger.entries || {}).map((entry) => entry.planFile));
    for (const plan of plans) {
        const latest = (0, PlanArtifactSync_1.latestPlanSyncEntry)(ledger, plan);
        if (latest && (latest.artifactPaths.includes(path) || latest.directoryPaths.some((directory) => path.startsWith(`${directory}/`))))
            return latest.sourceWorkerId;
    }
    return undefined;
}
function buildScopeStatuses(inventories, mode, selectedPaths, localDefaultPaths, ledger, offlineWorkerIds = new Set(), holds = {}, authoritativeWorkers = {}) {
    const workers = Object.keys(inventories.workers).sort();
    const all = new Set([
        ...(mode === "local-server" ? Object.keys(inventories.local) : []),
        ...workers.flatMap((id) => Object.keys(inventories.workers[id] || {})),
        ...Object.entries(inventories.unverified || {}).flatMap(([id, files]) => id === "local" && mode === "server-server" ? [] : Object.keys(files)),
    ]);
    const statuses = {};
    const inSelectedScope = (path) => selectedPaths.some((scope) => scope === "." || path === scope || path.startsWith(`${scope}/`));
    for (const path of [...all].sort()) {
        const inScope = mode === "server-server"
            ? inSelectedScope(path)
            : localDefaultPaths.has(path) || inSelectedScope(path);
        if (!inScope) {
            statuses[path] = { state: "unknown", detail: "当前同步范围外" };
            continue;
        }
        if (!workers.length) {
            statuses[path] = { state: "unknown", detail: "尚未配置 Worker" };
            continue;
        }
        const localHash = inventories.local[path]?.sha256?.toLowerCase();
        const remote = workers.map((id) => ({ id, hash: inventories.workers[id]?.[path]?.sha256?.toLowerCase() }));
        const versions = {};
        const addVersion = (id, file) => { if (file?.sha256)
            versions[id] = { sha256: file.sha256, modifiedAtMs: Number(file.modifiedAtMs || 0) }; };
        if (mode === "local-server")
            addVersion("local", inventories.local[path]);
        for (const id of workers)
            if (!offlineWorkerIds.has(id))
                addVersion(id, inventories.workers[id]?.[path]);
        const held = (0, SyncResolution_1.isSyncHeld)(path, holds);
        const unstable = Object.entries(inventories.unverified || {}).filter(([id, files]) => (mode === "local-server" || id !== "local") && files[path]);
        if (unstable.length) {
            const detail = unstable.map(([id, files]) => `${id === "local" ? "本机" : id} ${files[path]}，待重试`).join(" · ");
            statuses[path] = { state: "unknown", detail, versions, held, unverified: true };
            continue;
        }
        if (mode === "local-server") {
            const detail = [`本机 ${localHash ? "最新版" : "缺失"}`, ...remote.map(({ id, hash }) => `${id} ${offlineWorkerIds.has(id) ? "未校验，待核对" : !hash ? "待更新" : hash === localHash ? "最新版" : "待更新"}`)].join(" · ");
            const state = localHash && remote.every(({ hash }) => hash === localHash) ? "same" : offlineWorkerIds.size && localHash && remote.every(({ id, hash }) => offlineWorkerIds.has(id) || hash === localHash) ? "unknown" : "different";
            if (versions.local)
                versions.local.latest = "local";
            statuses[path] = { state, detail: held ? `${detail} · 自动同步已暂停` : detail, versions, held };
            continue;
        }
        const owner = authoritativeWorkers[path] || ownerForPath(path, ledger);
        const ownerHash = owner ? inventories.workers[owner]?.[path]?.sha256?.toLowerCase() : undefined;
        const present = remote.filter(({ hash }) => hash);
        const unique = new Set(present.map(({ hash }) => hash));
        const manualHash = (0, SyncResolution_1.chosenSyncHash)(path, holds)?.toLowerCase();
        const reference = manualHash || (owner ? ownerHash : unique.size === 1 ? present[0]?.hash : undefined);
        const remoteSame = Boolean(reference) && remote.every(({ hash }) => hash === reference);
        const detail = !reference
            ? `${owner && offlineWorkerIds.has(owner) ? `Plan 归属 ${owner} 未校验，待核对` : "内容冲突，无法判定最新版"} · ${remote.map(({ id, hash }) => `${id} ${offlineWorkerIds.has(id) ? "未校验" : hash ? "冲突" : "缺失"}`).join(" · ")}`
            : [manualHash ? "手动保留版本" : owner ? `Plan 归属：${owner}` : "Worker 内容基准",
                ...remote.map(({ id, hash }) => `${id} ${offlineWorkerIds.has(id) ? "未校验，待核对" : hash === reference ? "最新版" : "待更新"}`)].join(" · ");
        const activeMatch = Boolean(reference) && remote.every(({ id, hash }) => offlineWorkerIds.has(id) || hash === reference);
        const state = remoteSame ? "same"
            : offlineWorkerIds.size && activeMatch || owner && offlineWorkerIds.has(owner) ? "unknown" : "different";
        if (manualHash) {
            for (const file of Object.values(versions))
                if (file.sha256.toLowerCase() === manualHash)
                    file.latest = "manual";
        }
        else if (owner && versions[owner])
            versions[owner].latest = "plan";
        else if (!owner && unique.size > 1) {
            const candidates = Object.entries(versions).filter(([id]) => id !== "local");
            const newest = Math.max(...candidates.map(([, file]) => file.modifiedAtMs));
            if (newest > 0 && candidates.filter(([, file]) => file.modifiedAtMs === newest).length === 1)
                for (const [, file] of candidates)
                    if (file.modifiedAtMs === newest)
                        file.latest = "candidate";
        }
        else if (!owner && unique.size === 1)
            for (const [id, file] of Object.entries(versions))
                if (id !== "local" && file.sha256.toLowerCase() === reference)
                    file.latest = "same";
        statuses[path] = { state, detail: held ? `${detail} · 自动同步已暂停` : detail, versions, held };
    }
    const folders = new Map();
    const count = (folder, path, status) => {
        const row = folders.get(folder) || { total: 0, failed: 0, remoteOnly: 0, unknown: 0, outside: 0, copies: {} };
        const reference = Object.values(status.versions || {}).find((version) => version.latest && version.latest !== "candidate")?.sha256.toLowerCase();
        for (const id of mode === "local-server" ? ["local", ...workers] : workers) {
            const copy = row.copies[id] || { modifiedAtMs: 0, present: 0, missing: 0, needsSync: 0, conflict: 0, unverified: 0 };
            const file = id === "local" ? inventories.local[path] : inventories.workers[id]?.[path];
            if (file)
                copy.modifiedAtMs = Math.max(copy.modifiedAtMs, Number(file.modifiedAtMs || 0));
            if (status.detail !== "当前同步范围外") {
                if (id !== "local" && offlineWorkerIds.has(id) || inventories.unverified?.[id]?.[path])
                    copy.unverified++;
                else if (!file)
                    copy.missing++;
                else {
                    copy.present++;
                    if (reference && file.sha256.toLowerCase() !== reference)
                        copy.needsSync++;
                    else if (!reference && mode === "server-server" && status.state === "different")
                        copy.conflict++;
                }
            }
            row.copies[id] = copy;
        }
        if (status.detail === "当前同步范围外") {
            row.outside++;
            folders.set(folder, row);
            return;
        }
        row.total++;
        if (status.state === "different")
            row.failed++;
        if (status.state === "remote-only")
            row.remoteOnly++;
        if (status.state === "unknown")
            row.unknown++;
        folders.set(folder, row);
    };
    for (const path of all) {
        count(".", path, statuses[path]);
        const parts = path.split("/");
        for (let i = 1; i < parts.length; i++)
            count(parts.slice(0, i).join("/"), path, statuses[path]);
    }
    for (const [folder, { total, failed, remoteOnly, unknown, outside, copies }] of folders) {
        const same = total - failed - remoteOnly - unknown;
        statuses[folder] = {
            state: !total ? "unknown" : failed ? "different" : unknown ? "unknown" : remoteOnly ? "remote-only" : "same",
            detail: total ? `同步范围内 ${total} 个文件 · ${same} 一致 · ${failed} 待更新或冲突 · ${remoteOnly} 仅 Worker 一致 · ${unknown} 未确认${outside ? ` · ${outside} 范围外` : ""}`
                : `当前同步范围外 · ${outside} 个文件`,
            copies,
            held: (0, SyncResolution_1.isSyncHeld)(folder, holds),
            unverified: unknown > 0,
        };
    }
    return statuses;
}
