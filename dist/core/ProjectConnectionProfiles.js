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
exports.sharedConnectionProfile = sharedConnectionProfile;
exports.flushSharedConnections = flushSharedConnections;
exports.readProjectConnectionValue = readProjectConnectionValue;
exports.peekProjectConnectionValue = peekProjectConnectionValue;
exports.peekOwnedProjectConnectionValue = peekOwnedProjectConnectionValue;
exports.readOwnedProjectConnectionValue = readOwnedProjectConnectionValue;
exports.saveProjectConnectionValues = saveProjectConnectionValues;
exports.prepareCreatedBranchConnections = prepareCreatedBranchConnections;
exports.initializeCreatedBranchConnections = initializeCreatedBranchConnections;
exports.bindCreatedBranchRuntime = bindCreatedBranchRuntime;
const node_crypto_1 = require("node:crypto");
const path = __importStar(require("node:path"));
const STORAGE_KEY = "simpleExperiment.sharedConnections.v1";
const SETUP_KEY = "simpleExperiment.xshellRealtimeTunnelConfig";
const CONNECTION_KEYS = [SETUP_KEY, "simpleExperiment.tunnelGatewayConfig", "simpleExperiment.setupConfigurationSignature"];
const migrations = new WeakMap();
const pendingWrites = new WeakMap();
const empty = { schemaVersion: 1, values: {} };
function identity(root) {
    if (!root)
        return "";
    const normalized = path.resolve(root).replace(/\\/g, "/");
    return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}
/** Legacy shared profile supplies initial connection defaults to a project. */
function baseSharedConnectionProfile(context, root, migrate = true) {
    const saved = context.globalState.get(STORAGE_KEY);
    if (saved !== undefined) {
        if (saved?.schemaVersion !== 1 || !saved.values || typeof saved.values !== "object" || Array.isArray(saved.values))
            throw new Error("SHARED_CONNECTION_CONFIG_INVALID：全局连接配置格式无效。");
        return saved;
    }
    const migrating = migrations.get(context);
    if (migrating)
        return migrating;
    const owner = identity(root);
    // This existing key is used only to migrate the old per-project format.
    const old = owner && context.workspaceState.get("simpleExperiment.projectConnections.v1." + (0, node_crypto_1.createHash)("sha256").update(owner).digest("hex"));
    if (old && (old.schemaVersion !== 1 || old.root !== owner || !old.values || typeof old.values !== "object"))
        throw new Error("PROJECT_CONNECTION_OWNER_MISMATCH：旧项目连接归属不匹配，未导入。");
    const legacyGlobal = Object.fromEntries(CONNECTION_KEYS.map(key => [key, context.globalState.get(key)]));
    const source = old?.values[SETUP_KEY]?.workerTunnels?.length ? old.values : legacyGlobal[SETUP_KEY] ? legacyGlobal : undefined;
    // Opening an unconfigured project first must not hide the configured project's servers.
    if (!source)
        return empty;
    const profile = { schemaVersion: 1, values: Object.fromEntries(CONNECTION_KEYS.filter(key => Object.hasOwn(source, key)).map(key => [key, structuredClone(source[key])])) };
    if (!migrate)
        return profile;
    migrations.set(context, profile);
    const pending = Promise.resolve().then(() => context.globalState.update(STORAGE_KEY, profile));
    pendingWrites.set(context, pending);
    void pending.catch(() => undefined); // Activation and explicit saves await the same failure.
    return profile;
}
function projectStorageKey(root) {
    const owner = identity(root);
    return owner ? "simpleExperiment.projectConnectionProfile.v2." + (0, node_crypto_1.createHash)("sha256").update(owner).digest("hex") : STORAGE_KEY;
}
/** Each project owns its saved settings; an unsaved project can reuse shared defaults. */
function sharedConnectionProfile(context, root, migrate = true) {
    const key = projectStorageKey(root);
    if (key !== STORAGE_KEY) {
        const saved = context.globalState.get(key);
        if (saved !== undefined) {
            if (saved?.schemaVersion !== 1 || !saved.values || typeof saved.values !== "object" || Array.isArray(saved.values))
                throw new Error("PROJECT_CONNECTION_CONFIG_INVALID：项目连接配置格式无效。");
            return saved;
        }
    }
    return baseSharedConnectionProfile(context, root, migrate);
}
async function flushSharedConnections(context, root) {
    sharedConnectionProfile(context, root);
    await pendingWrites.get(context);
}
/** Existing entry name reads the target project's profile or initial shared defaults. */
function readProjectConnectionValue(context, root, key) {
    return sharedConnectionProfile(context, root).values[key];
}
/** Resolve the same fallback profile without persisting a legacy migration. */
function peekProjectConnectionValue(context, root, key) {
    return sharedConnectionProfile(context, root, false).values[key];
}
/** Other projects contribute only settings actually saved for their own root. */
function peekOwnedProjectConnectionValue(context, root, key) {
    const saved = context.globalState.get(projectStorageKey(root));
    if (saved === undefined)
        return undefined;
    if (saved?.schemaVersion !== 1 || !saved.values || typeof saved.values !== "object" || Array.isArray(saved.values)
        || saved.explicitKeys !== undefined && (!Array.isArray(saved.explicitKeys) || saved.explicitKeys.some((item) => typeof item !== "string")))
        throw new Error("PROJECT_CONNECTION_CONFIG_INVALID：项目连接配置格式无效。");
    return Array.isArray(saved.explicitKeys) && !saved.explicitKeys.includes(key) ? undefined : saved.values[key];
}
/** Offline branch execution only accepts this project's own saved connection profile. */
function readOwnedProjectConnectionValue(context, root, key) {
    if (!identity(root))
        throw new Error("PROJECT_CONNECTION_OWNER_REQUIRED：未指定分支项目。");
    const saved = context.globalState.get(projectStorageKey(root));
    if (!saved || saved.schemaVersion !== 1 || !saved.values || typeof saved.values !== "object" || Array.isArray(saved.values))
        throw new Error("PROJECT_CONNECTION_CONFIG_REQUIRED：请先为该分支项目保存连接设置。");
    if (saved.explicitKeys !== undefined && (!Array.isArray(saved.explicitKeys) || saved.explicitKeys.some((item) => typeof item !== "string")))
        throw new Error("PROJECT_CONNECTION_CONFIG_INVALID：项目连接来源无效。");
    const setup = saved.values[SETUP_KEY];
    if (!setup || typeof setup !== "object" || !Array.isArray(setup.workerTunnels)
        || Array.isArray(saved.explicitKeys) && !saved.explicitKeys.includes(SETUP_KEY))
        throw new Error("PROJECT_CONNECTION_CONFIG_REQUIRED：分支缺少独立 Worker 设置。");
    if (Array.isArray(saved.explicitKeys) && !saved.explicitKeys.includes(key))
        return undefined;
    return saved.values[key];
}
async function saveProjectConnectionValues(context, root, values, assertBeforeWrite) {
    sharedConnectionProfile(context, root);
    const changed = structuredClone(values);
    const pending = (pendingWrites.get(context) || Promise.resolve()).catch(() => undefined).then(async () => {
        const current = sharedConnectionProfile(context, root);
        const saved = context.globalState.get(projectStorageKey(root));
        if (saved?.explicitKeys !== undefined && (!Array.isArray(saved.explicitKeys) || saved.explicitKeys.some((item) => typeof item !== "string")))
            throw new Error("PROJECT_CONNECTION_CONFIG_INVALID：项目连接来源无效。");
        const explicitKeys = saved && !Array.isArray(saved.explicitKeys) ? undefined
            : [...new Set([...(saved?.explicitKeys || []), ...Object.keys(changed)])];
        assertBeforeWrite?.();
        await context.globalState.update(projectStorageKey(root), { schemaVersion: 1, values: { ...current.values, ...changed },
            ...(explicitKeys ? { explicitKeys } : {}) });
    });
    pendingWrites.set(context, pending);
    await pending;
}
/** Validate and derive a branch profile without creating the worktree or writing settings. */
function prepareCreatedBranchConnections(ancestorRoot, branchRoot, branchId, source) {
    if (!ancestorRoot || !branchRoot || identity(ancestorRoot) === identity(branchRoot) || !/^[a-f0-9]{32}$/.test(branchId))
        throw new Error("PROJECT_BRANCH_BINDING_INVALID：分支项目身份无效。");
    const values = structuredClone(source);
    if (values["simpleExperiment.tunnelGatewayConfig"])
        delete values["simpleExperiment.tunnelGatewayConfig"].token;
    const setup = values[SETUP_KEY];
    if (setup && typeof setup === "object") {
        for (const key of ["privateKeyPath", "savedSessionPath", "xshellSessionName", "agentSessionPath", "extraSshArgs", "password", "passphrase", "token", "agentToken"])
            delete setup[key];
        const directory = (parentValue) => {
            const parent = String(parentValue || "").trim();
            if (!parent)
                return undefined;
            if (!parent.startsWith("/") || parent.replace(/\//g, "") === "" || /[\x00-\x1f*?\\]/.test(parent) || parent.split("/").some((part) => part === "." || part === ".."))
                throw new Error("PROJECT_BRANCH_BINDING_INVALID：Worker 项目父目录无效，请在服务器设置中修正。");
            return path.posix.join(parent, "branch-" + branchId);
        };
        const ancestorCommonWorkDir = String(setup.projectWorkDir || "").trim();
        const common = directory(setup.agentProjectDir);
        if (common)
            setup.projectWorkDir = common;
        else
            delete setup.projectWorkDir;
        // Project-specific Agent paths from the ancestor cannot become this
        // branch's installation or state. The Worker-wide state root is shared.
        delete setup.agentInstallDir;
        delete setup.agentStateDir;
        for (const [index, worker] of (Array.isArray(setup.workerTunnels) ? setup.workerTunnels : []).entries()) {
            for (const key of ["privateKeyPath", "savedSessionPath", "xshellSessionName", "agentSessionPath", "extraSshArgs", "password", "passphrase", "token", "agentToken"])
                delete worker[key];
            const ancestorWorkDir = String(worker.projectWorkDir || ancestorCommonWorkDir || "").trim();
            const workDir = directory(worker.agentProjectDir || setup.agentProjectDir);
            if (workDir)
                worker.projectWorkDir = workDir;
            else
                delete worker.projectWorkDir;
            delete worker.agentInstallDir;
            delete worker.agentStateDir;
            // A configured Worker-wide state root can host a unique branch Agent;
            // the lifecycle still verifies its physical identity before any write.
            const stateRoot = String(worker.workerStateDir || "").trim();
            if (stateRoot) {
                if (!stateRoot.startsWith("/") || path.posix.normalize(stateRoot).replace(/\/+$/, "") !== stateRoot.replace(/\/+$/, "")
                    || /[\x00-\x1f*?\\]/.test(stateRoot) || stateRoot.split("/").some((part) => part === "." || part === ".."))
                    throw new Error("PROJECT_BRANCH_BINDING_INVALID：Worker 状态根无效，请在服务器设置中修正。");
                const base = path.posix.normalize(stateRoot).replace(/\/+$/, "") || "/";
                const overlaps = (left, right) => left === "/" || right === "/" || left === right || left.startsWith(right + "/") || right.startsWith(left + "/");
                if (base === "/" || [workDir, ancestorWorkDir].filter(Boolean).some(item => overlaps(base, path.posix.normalize(item))))
                    throw new Error("PROJECT_BRANCH_BINDING_INVALID：Worker 状态根与项目代码目录重叠，请配置独立状态根。");
                const workerKey = `worker-${index + 1}`;
                const branchState = path.posix.join(base, "branches", branchId, workerKey);
                worker.agentInstallDir = path.posix.join(branchState, "agent");
                worker.agentStateDir = path.posix.join(branchState, "state");
            }
        }
        // Accounts without an explicit Worker state root must resolve it on the
        // actual server during the first explicit Agent preparation.
        values["simpleExperiment.createdBranchRuntimeBinding"] = { branchId };
    }
    return values;
}
/** A newly created worktree gets its own remote code directory, never its ancestor's. */
async function initializeCreatedBranchConnections(context, ancestorRoot, branchRoot, branchId, resolvedValues) {
    if (!ancestorRoot || !branchRoot || identity(ancestorRoot) === identity(branchRoot) || !/^[a-f0-9]{32}$/.test(branchId))
        throw new Error("PROJECT_BRANCH_BINDING_INVALID：分支项目身份无效。");
    const key = projectStorageKey(branchRoot);
    const pending = (pendingWrites.get(context) || Promise.resolve()).catch(() => undefined).then(async () => {
        // Keep explicit branch settings; only repair the empty profile written by older creation paths.
        const previous = context.globalState.get(key);
        if (previous !== undefined && !(previous.schemaVersion === 1 && previous.values && !Array.isArray(previous.values) && Object.keys(previous.values).length === 0
            && Array.isArray(previous.explicitKeys) && previous.explicitKeys.length === 0))
            return false;
        const source = sharedConnectionProfile(context, ancestorRoot);
        const values = prepareCreatedBranchConnections(ancestorRoot, branchRoot, branchId, resolvedValues ?? source.values);
        await context.globalState.update(key, { schemaVersion: 1, values,
            explicitKeys: [SETUP_KEY, "simpleExperiment.tunnelGatewayConfig"].filter(name => Object.hasOwn(values, name)) });
        return true;
    });
    const tracked = pending.then(() => undefined);
    pendingWrites.set(context, tracked);
    await tracked;
    return pending;
}
/** Save resolved account paths only if the exact branch profile has not changed. */
async function bindCreatedBranchRuntime(context, root, branchId, expectedSetup, bindings, assertCurrent = async () => { }) {
    const key = projectStorageKey(root);
    const pending = (pendingWrites.get(context) || Promise.resolve()).catch(() => undefined).then(async () => {
        const current = context.globalState.get(key);
        if (!current || current.schemaVersion !== 1 || current.values?.["simpleExperiment.createdBranchRuntimeBinding"]?.branchId !== branchId
            || JSON.stringify(current.values?.[SETUP_KEY]) !== JSON.stringify(expectedSetup))
            throw new Error("PROJECT_BRANCH_BINDING_CHANGED：分支连接设置已变化，请重新准备。");
        const values = structuredClone(current.values);
        const workers = values[SETUP_KEY]?.workerTunnels;
        if (!Array.isArray(workers))
            throw new Error("PROJECT_BRANCH_BINDING_INVALID：Worker 配置缺失。");
        for (const binding of bindings) {
            const worker = workers[binding.index];
            if (!worker || worker.agentInstallDir)
                throw new Error("PROJECT_BRANCH_BINDING_CHANGED：Worker Agent 目录已变化，请重新准备。");
            worker.agentInstallDir = binding.installDir;
            if (!worker.agentStateDir)
                worker.agentStateDir = binding.stateDir;
            worker.workerStateDir = binding.workerStateDir;
        }
        if (!workers.some((worker) => !worker.agentInstallDir))
            delete values["simpleExperiment.createdBranchRuntimeBinding"];
        await assertCurrent();
        if (JSON.stringify(context.globalState.get(key)) !== JSON.stringify(current))
            throw new Error("PROJECT_BRANCH_BINDING_CHANGED：分支连接设置已变化，请重新准备。");
        await context.globalState.update(key, { ...current, values });
    });
    pendingWrites.set(context, pending);
    await pending;
}
