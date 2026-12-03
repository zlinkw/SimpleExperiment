import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { atomicWriteText } from "../state/StateStore";

type Client = "codex" | "claude" | "antigravity";
type Entry = { name: string; command?: string; args?: string[]; enabled?: boolean; scope: string; pending?: boolean; file?: string };
type Run = (program: string, args: string[], cwd: string) => Promise<{ stdout: string; stderr: string; code: number }>;

function pathKey(value: string) { let absolute = path.resolve(value); try { absolute = fs.realpathSync(absolute); } catch (error: any) { if (error?.code !== "ENOENT") throw error; } return process.platform === "win32" ? absolute.replace(/\\/g, "/").toLowerCase() : absolute; }
function readJson(file: string): { raw: string | undefined; value: any } {
  let raw: string;
  try { const st = fs.lstatSync(file); if (!st.isFile() || st.isSymbolicLink()) throw new Error(`配置不是普通文件：${file}`); raw = fs.readFileSync(file, "utf8"); }
  catch (error: any) { if (error?.code === "ENOENT") return { raw: undefined, value: {} }; throw error; }
  let value: any; try { value = JSON.parse(raw.replace(/^\uFEFF/, "")); } catch { throw new Error(`配置不是有效 JSON：${file}`); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`配置根不是对象：${file}`);
  if (value.mcpServers !== undefined && (!value.mcpServers || typeof value.mcpServers !== "object" || Array.isArray(value.mcpServers))) throw new Error(`MCP 配置不是对象：${file}`);
  return { raw, value };
}
function entries(map: any, scope: string, disabled: string[] = [], pending = false, file = ""): Entry[] {
  if (map === undefined) return [];
  if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error(`${scope} MCP 配置不是对象。`);
  return Object.entries(map).map(([name, server]: [string, any]) => ({ name, command: server?.command, args: server?.args, scope,
    enabled: !(server?.disabled === true || server?.enabled === false || disabled.includes(name)), pending, file }));
}
function effective(groups: Entry[][]) {
  const map = new Map<string, Entry>(); for (const group of groups) for (const row of group) map.set(row.name, row); return [...map.values()];
}
export function sameMcpProject(entry: Entry, root: string, launcher: string, alias = "") {
  if (typeof entry.command !== "string" || !Array.isArray(entry.args) || entry.args.some(value => typeof value !== "string")) return false;
  const command = entry.command.replace(/\\/g, "/"), base = command.slice(command.lastIndexOf("/") + 1).toLowerCase();
  let args = entry.args;
  if (base === "node" || base === "node.exe") {
    const first = args[0]; if (!first || !path.isAbsolute(first) || pathKey(first) !== pathKey(launcher)) return false; args = args.slice(1);
  } else if (["simpleex-mcp", "simpleex-mcp.cmd", "simpleex-mcp.ps1"].includes(base)) {
    const file = command.includes("/") ? entry.command : alias;
    if (!file || pathKey(path.dirname(file)) !== pathKey(path.dirname(launcher))) return false;
    try { if (!fs.readFileSync(file, "utf8").includes("SIMPLEEX_STABLE_ENTRY_V1")) return false; } catch { return false; }
  } else return false;
  let workspace = "", instance = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--workspace" && !workspace) workspace = args[++i] || "";
    else if (args[i].startsWith("--workspace=") && !workspace) workspace = args[i].slice("--workspace=".length);
    else if (args[i] === "--instance" && !instance && args[i + 1] && !args[i + 1].startsWith("--")) { instance = true; i++; }
    else if (args[i].startsWith("--instance=") && !instance && args[i].slice("--instance=".length)) instance = true;
    else return false;
  }
  return !!workspace && path.isAbsolute(workspace) && pathKey(workspace) === pathKey(root);
}
function findFile(name: string, folders: string[]) { for (const dir of folders) { const candidate = path.join(dir, name); try { if (fs.statSync(candidate).isFile()) return candidate; } catch (error: any) { if (error?.code !== "ENOENT" && error?.code !== "ENOTDIR") throw error; } } return ""; }
export function discoverRegistrationTools(env = process.env) {
  const folders = (env.PATH || env.Path || "").split(path.delimiter).filter(Boolean);
  const launcher = findFile("simpleex-mcp-launcher.cjs", folders), resolver = launcher && path.join(path.dirname(launcher), "simpleex-mcp-resolver.cjs");
  if (!launcher || !resolver || !fs.existsSync(resolver) || !fs.readFileSync(launcher, "utf8").includes("SIMPLEEX_STABLE_ENTRY_V1") || !fs.readFileSync(resolver, "utf8").includes("SIMPLEEX_STABLE_ENTRY_V1")) throw new Error("找不到已安装的稳定 SimpleExperiment MCP 启动器；请先完成插件正常安装。 ");
  const node = findFile(process.platform === "win32" ? "node.exe" : "node", folders);
  if (!node) throw new Error("找不到 Node.js，未注册 MCP。");
  const executable = (name: string, npmBin: string) => {
    const direct = findFile(process.platform === "win32" ? `${name}.exe` : name, folders);
    if (direct) return { program: direct, prefix: [] as string[] };
    const module = findFile(npmBin, folders); return module ? { program: node, prefix: [module] } : undefined;
  };
  const codex = executable("codex", "node_modules/@openai/codex/bin/codex.js");
  const claude = executable("claude", "node_modules/@anthropic-ai/claude-code/cli.js");
  const nativeClaude = findFile("node_modules/@anthropic-ai/claude-code/bin/claude.exe", folders);
  const alias = findFile(process.platform === "win32" ? "simpleex-mcp.cmd" : "simpleex-mcp", folders);
  const trustedAlias = alias && pathKey(path.dirname(alias)) === pathKey(path.dirname(launcher)) && fs.readFileSync(alias, "utf8").includes("SIMPLEEX_STABLE_ENTRY_V1") ? alias : "";
  return { launcher, alias: trustedAlias, node, codex, claude: nativeClaude ? { program: nativeClaude, prefix: [] as string[] } : claude };
}
export const runRegistrationCli: Run = (program, args, cwd) => new Promise((resolve, reject) => {
  const child = spawn(program, args, { cwd, windowsHide: true, shell: false, stdio: ["ignore", "pipe", "pipe"] });
  const out: Buffer[] = [], err: Buffer[] = []; child.stdout.on("data", chunk => out.push(chunk)); child.stderr.on("data", chunk => err.push(chunk));
  child.once("error", reject); child.once("close", code => resolve({ stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), code: code ?? 1 }));
});
async function registerProjectMcpInner(client: Client, workspace: string, options: { env?: NodeJS.ProcessEnv; home?: string; tools?: ReturnType<typeof discoverRegistrationTools>; run?: Run; assertCurrent?: () => void } = {}) {
  if (!["codex", "claude", "antigravity"].includes(client)) throw new Error("不支持的客户端。");
  const root = fs.realpathSync(workspace), tools = options.tools || discoverRegistrationTools(options.env), run = options.run || runRegistrationCli, assertCurrent = options.assertCurrent || (() => {});
  if (!fs.statSync(root).isDirectory()) throw new Error("当前项目不是目录。");
  const home = options.home || os.homedir(), env = options.env || process.env;
  let all: Entry[] = [], selected: Entry[] = [], local: ReturnType<typeof readJson> | undefined, global: ReturnType<typeof readJson> | undefined, file = "";
  if (client === "codex") {
    if (!tools.codex) throw new Error("未找到 Codex CLI；请先自行安装。 ");
    file = path.join(env.CODEX_HOME || path.join(home, ".codex"), "config.toml");
    const result = await run(tools.codex.program, [...tools.codex.prefix, "mcp", "list", "--json"], root);
    if (result.code !== 0) throw new Error(`读取 Codex MCP 配置失败：${result.stderr || result.stdout}`);
    const values = JSON.parse(result.stdout); if (!Array.isArray(values)) throw new Error("Codex MCP 配置格式无效。");
    all = values.map(value => ({ name: value.name, command: value.transport?.type === "stdio" ? value.transport.command : undefined, args: value.transport?.args, enabled: value.enabled, scope: "用户", file })); selected = all;
  } else if (client === "claude") {
    if (!tools.claude) throw new Error("未找到 Claude Code CLI；请先自行安装。 ");
    const config = env.CLAUDE_CONFIG_DIR ? path.join(env.CLAUDE_CONFIG_DIR, ".claude.json") : path.join(home, ".claude.json");
    global = readJson(config); local = readJson(path.join(root, ".mcp.json"));
    const projects = global.value.projects || {}; if (typeof projects !== "object" || Array.isArray(projects)) throw new Error("Claude 项目配置无效。");
    const matches = Object.entries(projects).filter(([key]) => path.isAbsolute(key) && pathKey(key) === pathKey(root)); if (matches.length > 1) throw new Error("Claude 项目配置存在重复身份。");
    const project: any = matches[0]?.[1] || {}, disabled = project.disabledMcpjsonServers || [];
    if (!Array.isArray(disabled)) throw new Error("Claude 项目禁用列表无效。");
    const groups = [entries(global.value.mcpServers, "用户", [], false, config), entries(local.value.mcpServers, "项目", disabled, true, path.join(root, ".mcp.json")).map(row => ({ ...row, pending: !(project.enabledMcpjsonServers || []).includes(row.name) })), entries(project.mcpServers, "项目本地", [], false, config)]; all = groups.flat(); selected = effective(groups); file = config;
  } else {
    file = path.join(root, ".agents", "mcp_config.json"); local = readJson(file); global = readJson(path.join(home, ".gemini", "config", "mcp_config.json"));
    const groups = [entries(global.value.mcpServers, "用户", [], false, path.join(home, ".gemini", "config", "mcp_config.json")), entries(local.value.mcpServers, "项目", [], false, file)]; all = groups.flat(); selected = effective(groups);
  }
  const existing = selected.find(entry => sameMcpProject(entry, root, tools.launcher, tools.alias));
  assertCurrent();
  if (existing) return { status: "exists", client, name: existing.name, scope: existing.scope, enabled: existing.enabled !== false, pending: !!existing.pending, file: existing.file || file, reconnect: false };
  const shadowed = all.find(entry => sameMcpProject(entry, root, tools.launcher, tools.alias));
  if (shadowed) return { status: "conflict", client, name: shadowed.name, scope: shadowed.scope, enabled: shadowed.enabled !== false, pending: !!shadowed.pending, file: shadowed.file || file, reconnect: false };
  const names = new Set(all.map(entry => entry.name)); let name = client === "codex" ? `simple_experiment_${createHash("sha256").update(pathKey(root)).digest("hex").slice(0, 16)}` : "simple_experiment", n = 2; const baseName = name; while (names.has(name)) name = `${baseName}_${n++}`;
  assertCurrent();
  if (client === "antigravity") {
    const dir = path.dirname(file); if (fs.existsSync(dir)) { const st = fs.lstatSync(dir); if (!st.isDirectory() || st.isSymbolicLink() || pathKey(fs.realpathSync(dir)) !== pathKey(dir)) throw new Error("项目 .agents 目录无效或为链接。"); }
    const { modify, applyEdits } = require("../vendor/jsonc-parser");
    const raw = local!.raw, text = raw === undefined ? "{}" : raw, edits = modify(text, ["mcpServers", name], { command: tools.node, args: [tools.launcher, "--workspace", root] }, { formattingOptions: { insertSpaces: true, tabSize: 2 } });
    await atomicWriteText(file, applyEdits(text, edits) + (text.endsWith("\n") ? "" : "\n"), { beforeRename: async () => { assertCurrent(); if (readJson(file).raw !== raw || readJson(path.join(home, ".gemini", "config", "mcp_config.json")).raw !== global!.raw) throw new Error("MCP 配置已变化，请重新操作。"); } });
  } else {
    const cli = client === "codex" ? tools.codex! : tools.claude!;
    const args = client === "codex" ? ["mcp", "add", name, "--", tools.node, tools.launcher, "--workspace", root] : ["mcp", "add", "--scope", "local", "--transport", "stdio", name, "--", tools.node, tools.launcher, "--workspace", root];
    const result = await run(cli.program, [...cli.prefix, ...args], root);
    if (result.code !== 0) throw new Error(`客户端注册失败（未确认写入结果，请先查看客户端配置）：${result.stderr || result.stdout}`);
  }
  assertCurrent();
  let written: Entry | undefined;
  if (client === "codex") {
    const cli = tools.codex!, result = await run(cli.program, [...cli.prefix, "mcp", "list", "--json"], root);
    if (result.code !== 0) throw new Error("注册操作已返回，但 Codex 配置未能复核；请先查看配置，勿重复添加。");
    const values = JSON.parse(result.stdout); if (!Array.isArray(values)) throw new Error("Codex 配置复核失败。");
    const row = values.find(value => value.name === name); written = row && { name, scope: "用户", command: row.transport?.type === "stdio" ? row.transport.command : undefined, args: row.transport?.args };
  } else if (client === "claude") {
    const state = readJson(file).value, project = Object.entries(state.projects || {}).find(([key]) => path.isAbsolute(key) && pathKey(key) === pathKey(root))?.[1] as any;
    written = entries(project?.mcpServers, "项目本地").find(row => row.name === name);
  } else written = entries(readJson(file).value.mcpServers, "项目").find(row => row.name === name);
  if (!written || !sameMcpProject(written, root, tools.launcher, tools.alias)) throw new Error("注册操作已返回，但新配置未能复核；请先查看客户端配置，勿重复添加。");
  return { status: "added", client, name, scope: client === "antigravity" ? "项目" : client === "claude" ? "项目本地" : "用户", enabled: true, file, reconnect: true };
}

const registrationQueues = new Map<Client, Promise<unknown>>();
export function registerProjectMcp(client: Client, workspace: string, options: Parameters<typeof registerProjectMcpInner>[2] = {}) {
  const prior = registrationQueues.get(client) || Promise.resolve();
  const next = prior.catch(() => undefined).then(() => registerProjectMcpInner(client, workspace, options));
  registrationQueues.set(client, next);
  return next.finally(() => { if (registrationQueues.get(client) === next) registrationQueues.delete(client); });
}
