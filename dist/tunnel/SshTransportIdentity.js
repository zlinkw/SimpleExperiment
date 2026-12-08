"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveSshTransportIdentity = resolveSshTransportIdentity;
exports.buildSftpServerOptions = buildSftpServerOptions;
exports.inspectOpenSshAlias = inspectOpenSshAlias;
exports.resolveOpenSshBinding = resolveOpenSshBinding;
exports.assertOpenSshBinding = assertOpenSshBinding;
const child_process_1 = require("child_process");
const node_crypto_1 = require("node:crypto");
function resolveSshTransportIdentity(target, _options = {}) {
    const configuredHost = firstConfiguredHost([
        target.workerHost,
        target.hubHost,
        target.host,
        target.transferHost,
        target.sftpHost,
        target.sshHost,
        target.sshConfigAlias,
        target.sshConfigHost,
    ]);
    if (!configuredHost) {
        throw Object.assign(new Error(`${text(target.label) || text(target.displayName) || text(target.id) || "SSH 目标"} 缺少服务器地址；请在插件设置中填写 IP 地址或可直接解析的域名。`), { code: "SSH_TRANSPORT_HOST_MISSING" });
    }
    return {
        transportHost: configuredHost,
        sshConfigHost: "",
        sshConfigAlias: "",
        networkHost: configuredHost,
        source: "network_host",
    };
}
function buildSftpServerOptions(target, identity) {
    return {
        id: target.id,
        label: target.label,
        host: identity.transportHost,
        sftpHost: identity.transportHost,
        sshHost: identity.transportHost,
        transferHost: identity.transportHost,
        resolvedHost: identity.transportHost,
        user: target.user,
        username: target.username ?? target.user,
        port: target.port,
        sshPort: target.port,
        remotePath: target.remotePath,
        sshConfigHost: identity.sshConfigHost,
        sshConfigAlias: identity.sshConfigAlias,
        networkHost: identity.networkHost,
        savedSessionPath: target.savedSessionPath,
        ...(target.privateKeyPath ? { privateKeyPath: target.privateKeyPath } : {}),
        ...(target.sshBinding ? { sshBinding: target.sshBinding } : {}),
        source: "simple-experiment",
    };
}
async function inspectOpenSshAlias(alias, options = {}) {
    const name = String(alias || "").trim();
    const timeoutMs = Math.max(1000, Number(options.timeoutMs) || 5000);
    try {
        if (!name || name.startsWith("-") || /[\s\u0000-\u001f@\\/]/.test(name)
            || options.user && (options.user.startsWith("-") || /[\s\u0000-\u001f@\\/]/.test(options.user))
            || options.port !== undefined && (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535))
            throw new Error("SSH 目标或端口无效");
        const { stdout } = await new Promise((resolve, reject) => {
            const target = options.user ? `${options.user}@${name}` : name;
            const args = ["-G", ...(options.port && options.port !== 22 ? ["-p", String(options.port)] : []), "--", target];
            const child = (0, child_process_1.execFile)(options.command || "ssh", args, { timeout: timeoutMs, windowsHide: true }, (error, stdout, stderr) => {
                if (error)
                    reject(error);
                else
                    resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
            });
            child.on("error", reject);
        });
        const values = new Map();
        const authentication = [];
        const authKeys = new Set(["identityfile", "identityagent", "identitiesonly", "certificatefile", "proxyjump", "proxycommand", "pkcs11provider", "securitykeyprovider",
            "preferredauthentications", "pubkeyauthentication", "passwordauthentication", "kbdinteractiveauthentication", "hostkeyalias", "userknownhostsfile",
            "globalknownhostsfile", "stricthostkeychecking", "controlmaster", "controlpath", "canonicalizehostname"]);
        for (const line of stdout.split(/\r?\n/)) {
            const match = /^(\S+)\s+(.+)$/.exec(line.trim());
            if (match) {
                const key = match[1].toLowerCase(), value = match[2].trim();
                if (!values.has(key))
                    values.set(key, value);
                if (authKeys.has(key))
                    authentication.push([key, value]);
            }
        }
        const hostname = values.get("hostname") || "";
        const user = values.get("user") || "", port = values.get("port") || "";
        if (!hostname || !user || !/^[0-9]+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
            throw new Error("ssh -G 未返回完整的 hostname、user 和 port");
        return {
            ok: true,
            alias: name,
            hostname,
            user,
            port,
            authentication,
            message: `SSH 别名可解析：alias=${name}，networkHost=${hostname}`,
        };
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
            ok: false,
            alias: name,
            hostname: "",
            user: "",
            port: "",
            authentication: [],
            message: `SSH 别名不可解析：alias=${name}。${message}`,
        };
    }
}
/** Match the original SSH argv: the existing 22 default was not passed as -p. */
async function resolveOpenSshBinding(target) {
    const alias = String(target.host || "").trim();
    const requestedUser = String(target.user || "").trim();
    const requestedPort = Number(target.port || 22);
    const resolved = await inspectOpenSshAlias(alias, { user: requestedUser, port: requestedPort });
    if (!resolved.ok)
        throw new Error(resolved.message);
    const authentication = resolved.authentication.map(([key, value]) => [key, (0, node_crypto_1.createHash)("sha256").update(value).digest("hex")]);
    for (const [key, variable] of [["envsshauthsock", "SSH_AUTH_SOCK"], ["envsshaskpass", "SSH_ASKPASS"], ["envsshskprovider", "SSH_SK_PROVIDER"]]) {
        if (process.env[variable])
            authentication.push([key, (0, node_crypto_1.createHash)("sha256").update(process.env[variable]).digest("hex")]);
    }
    return { alias, requestedUser, requestedPort, hostname: resolved.hostname, user: resolved.user,
        port: Number(resolved.port), authentication };
}
async function assertOpenSshBinding(binding) {
    const current = await resolveOpenSshBinding({ host: binding.alias, user: binding.requestedUser, port: binding.requestedPort });
    if (JSON.stringify(current) !== JSON.stringify(binding))
        throw new Error("SSH_BINDING_CHANGED：SSH 有效目标或认证来源已变化，请重新确认。");
}
function firstConfiguredHost(values) {
    for (const value of values) {
        const candidate = text(value);
        if (candidate && candidate !== "-" && candidate !== "—" && !/[\s\\/@]/.test(candidate))
            return candidate;
    }
    return "";
}
function text(value) {
    return String(value ?? "").trim();
}
