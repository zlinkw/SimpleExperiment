import { execFile } from "child_process";
import { createHash } from "node:crypto";
import { LocalSshServerInfo } from "./LocalSshConfig";

export interface SshTransportTarget {
  id?: unknown;
  label?: unknown;
  displayName?: unknown;
  host?: unknown;
  networkHost?: unknown;
  displayHost?: unknown;
  transferHost?: unknown;
  resolvedHost?: unknown;
  sftpHost?: unknown;
  sshHost?: unknown;
  sshConfigHost?: unknown;
  sshConfigAlias?: unknown;
  savedSessionPath?: unknown;
  sessionName?: unknown;
  workerHost?: unknown;
  hubHost?: unknown;
  sshBinding?: OpenSshBinding;
  privateKeyPath?: unknown;
}

export interface OpenSshBinding {
  alias: string;
  requestedUser: string;
  requestedPort: number;
  hostname: string;
  user: string;
  port: number;
  authentication: Array<[string, string]>;
}

export interface SshTransportSession {
  name?: unknown;
  host?: unknown;
}

export interface SshTransportIdentity {
  transportHost: string;
  sshConfigHost: string;
  sshConfigAlias: string;
  networkHost: string;
  source: "ssh_config_alias" | "saved_ssh_host" | "xshell_alias" | "ssh_config_match" | "network_host";
}

export interface SftpServerOptions {
  id: unknown;
  label: unknown;
  host: string;
  sftpHost: string;
  sshHost: string;
  transferHost: string;
  resolvedHost: string;
  user: unknown;
  username: unknown;
  port: unknown;
  sshPort: unknown;
  remotePath: unknown;
  sshConfigHost: string;
  sshConfigAlias: string;
  networkHost: string;
  savedSessionPath: unknown;
  privateKeyPath?: unknown;
  sshBinding?: OpenSshBinding;
  source: "simple-experiment";
}

export function resolveSshTransportIdentity(
  target: SshTransportTarget,
  _options: {
    sshServers?: readonly LocalSshServerInfo[];
    session?: SshTransportSession;
  } = {},
): SshTransportIdentity {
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

export function buildSftpServerOptions(
  target: SshTransportTarget & {
    user?: unknown;
    username?: unknown;
    port?: unknown;
    remotePath?: unknown;
  },
  identity: SshTransportIdentity,
): SftpServerOptions {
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

export interface OpenSshAliasInspection {
  ok: boolean;
  alias: string;
  hostname: string;
  user: string;
  port: string;
  authentication: Array<[string, string]>;
  message: string;
}

export async function inspectOpenSshAlias(
  alias: string,
  options: { timeoutMs?: number; command?: string; user?: string; port?: number } = {},
): Promise<OpenSshAliasInspection> {
  const name = String(alias || "").trim();
  const timeoutMs = Math.max(1000, Number(options.timeoutMs) || 5000);
  try {
    if (!name || name.startsWith("-") || /[\s\u0000-\u001f@\\/]/.test(name)
      || options.user && (options.user.startsWith("-") || /[\s\u0000-\u001f@\\/]/.test(options.user))
      || options.port !== undefined && (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535))
      throw new Error("SSH 目标或端口无效");
    const { stdout } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      const target = options.user ? `${options.user}@${name}` : name;
      const args = ["-G", ...(options.port && options.port !== 22 ? ["-p", String(options.port)] : []), "--", target];
      const child = execFile(options.command || "ssh", args, { timeout: timeoutMs, windowsHide: true }, (error, stdout, stderr) => {
        if (error) reject(error);
        else resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
      });
      child.on("error", reject);
    });
    const values = new Map<string, string>();
    const authentication: Array<[string, string]> = [];
    const authKeys = new Set(["identityfile", "identityagent", "identitiesonly", "certificatefile", "proxyjump", "proxycommand", "pkcs11provider", "securitykeyprovider",
      "preferredauthentications", "pubkeyauthentication", "passwordauthentication", "kbdinteractiveauthentication", "hostkeyalias", "userknownhostsfile",
      "globalknownhostsfile", "stricthostkeychecking", "controlmaster", "controlpath", "canonicalizehostname"]);
    for (const line of stdout.split(/\r?\n/)) {
      const match = /^(\S+)\s+(.+)$/.exec(line.trim());
      if (match) {
        const key = match[1].toLowerCase(), value = match[2].trim();
        if (!values.has(key)) values.set(key, value);
        if (authKeys.has(key)) authentication.push([key, value]);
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
  } catch (error) {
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
export async function resolveOpenSshBinding(target: { host?: unknown; user?: unknown; port?: unknown }): Promise<OpenSshBinding> {
  const alias = String(target.host || "").trim();
  const requestedUser = String(target.user || "").trim();
  const requestedPort = Number(target.port || 22);
  const resolved = await inspectOpenSshAlias(alias, { user: requestedUser, port: requestedPort });
  if (!resolved.ok) throw new Error(resolved.message);
  const authentication: Array<[string, string]> = resolved.authentication.map(([key, value]) => [key, createHash("sha256").update(value).digest("hex")]);
  for (const [key, variable] of [["envsshauthsock", "SSH_AUTH_SOCK"], ["envsshaskpass", "SSH_ASKPASS"], ["envsshskprovider", "SSH_SK_PROVIDER"]]) {
    if (process.env[variable]) authentication.push([key, createHash("sha256").update(process.env[variable]!).digest("hex")]);
  }
  return { alias, requestedUser, requestedPort, hostname: resolved.hostname, user: resolved.user,
    port: Number(resolved.port), authentication };
}

export async function assertOpenSshBinding(binding: OpenSshBinding): Promise<void> {
  const current = await resolveOpenSshBinding({ host: binding.alias, user: binding.requestedUser, port: binding.requestedPort });
  if (JSON.stringify(current) !== JSON.stringify(binding)) throw new Error("SSH_BINDING_CHANGED：SSH 有效目标或认证来源已变化，请重新确认。");
}

function firstConfiguredHost(values: readonly unknown[]): string {
  for (const value of values) {
    const candidate = text(value);
    if (candidate && candidate !== "-" && candidate !== "—" && !/[\s\\/@]/.test(candidate)) return candidate;
  }
  return "";
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}
