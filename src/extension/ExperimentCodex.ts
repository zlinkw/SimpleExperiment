import * as vscode from "vscode";
import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { AUTHORIZATION_KEY, assertProjectAuthorization, PERMISSIONS } from "../mcp/ProjectAuthorization";
import { chatConfirmations, manageAiAuthorization, mcpGateway, registerMcpFromPanel } from "./McpHost";

type Location =
    | { kind: "task"; workerId: string; workflowId: string; commandId: string; index: number }
    | { kind: "gpu"; workerId: string; gpuId: string }
    | { kind: "transfer"; operationId: string; operationInstanceId: string };
const attachCommand = "chatgpt.addFileToThread";
const coreMethods = ["mcp.catalog", "mcp.call", "mcp.authorization", "mcp.operation"];

function connectionError(reason: unknown) {
    const message = reason instanceof Error ? reason.message : String(reason || "");
    return message.replace(/(?:["']?(?:agentToken|token|password|passwd|secret|private[_-]?key|authorization)["']?\s*[:=]|bearer\s+|-----BEGIN [^-]*PRIVATE KEY-----)[\s\S]*/i,
        "（已隐藏敏感信息）");
}

// Inspect the running server's in-memory method table without invoking a tool or a client handshake.
function localCheck(host: any, root: string) {
    const at = new Date().toISOString();
    const failure = (message: string) => ({ at, ok: false, message });
    let info;
    try { info = host.localApiServer?.capabilities(); }
    catch (error) { return failure("无法读取本机接口能力。" + connectionError(error)); }
    if (!info) return failure("本机 API 未就绪");
    const prefix = process.pid + ":";
    if (info.name !== "SimpleExperiment" || info.windowScope !== 1 || typeof info.instanceId !== "string"
        || !info.instanceId.startsWith(prefix) || info.instanceId === prefix)
        return failure("本机 API 未匹配当前窗口");
    if (info.workspace !== root) return failure("本机 API 项目不匹配");
    if (!info.version || info.version !== host.context.extension.packageJSON.version) return failure("本机 API 版本不匹配");
    const missing = coreMethods.filter(method => !Array.isArray(info.methods) || !info.methods.includes(method));
    if (missing.length) return failure("缺少本机方法 " + missing.join("、"));
    return { at, ok: true, message: "项目、窗口、版本及 MCP 核心方法已核验" };
}

function field(value: unknown): string {
    if (typeof value !== "string" || !value.trim() || /[\x00-\x1f]/.test(value)) throw Error("定位信息缺失或无效。");
    return value;
}

// Both MCP callers and incoming editor links are outside the webview trust boundary.
export function experimentLocation(input: any): Location {
    if (input?.kind === "task" && Number.isSafeInteger(input.index) && input.index >= 0)
        return { kind: "task", workerId: field(input.workerId), workflowId: field(input.workflowId), commandId: field(input.commandId), index: input.index };
    if (input?.kind === "gpu" && typeof input.gpuId === "string" && /^\d+$/.test(input.gpuId))
        return { kind: "gpu", workerId: field(input.workerId), gpuId: input.gpuId };
    if (input?.kind === "transfer")
        return { kind: "transfer", operationId: field(input.operationId), operationInstanceId: field(input.operationInstanceId) };
    throw Error("需要完整的任务、GPU 或传输身份。");
}

function assertCurrent(host: any, owner: any) {
    if (!owner.root || owner.signal?.aborted || !host.projectContextIsCurrent(owner))
        throw Error("项目窗口已变化，请重新选择。");
}

function observation(host: any, owner: any) {
    const info = host.localApiServer?.discovery();
    const version = host.context.extension.packageJSON.version;
    const instance = info?.status === "running" && info.workspace === owner.root ? info.instanceId : undefined;
    const state = !info || info.status !== "running" ? "本机 API 未就绪" : !instance ? "项目不匹配" :
        info.version !== version || !version ? "版本待核验" : "本机实例已核验";
    const registration = host.experimentCodex.registration;
    const seen = host.experimentCodex.handshake;
    const checked = host.experimentCodex.localCheck;
    const permissions = PERMISSIONS.filter(permission => {
        try {
            assertProjectAuthorization(host.context.workspaceState.get(AUTHORIZATION_KEY), owner.root, [], permission);
            return true;
        } catch (error) {
            if (String(error).includes("MCP_AUTHORIZATION_REQUIRED")) return false;
            throw error;
        }
    });
    const broker = chatConfirmations(host).status();
    return { project: owner.root, window: process.pid, instance, version, state, permissions,
        localCheck: checked && host.projectContextIsCurrent(checked.owner) && host.localApiServer === checked.server ? checked.data : undefined,
        handshake: seen && host.projectContextIsCurrent(seen.owner) ? seen.data : undefined,
        registration: registration && host.projectContextIsCurrent(registration.owner) ? registration.label : "尚未核验客户端登记",
        chat: broker.enabled, pending: broker.pending.map((row: any) => ({ title: row.title, tool: row.tool, operationId: row.operationId, requestId: row.requestId })) };
}

export function installExperimentCodex(host: any, reveal: (target: Location) => Promise<unknown> | void) {
    const authority = host.context.extension?.id?.toLowerCase();
    const canLocate = !!authority && typeof vscode.window?.registerUriHandler === "function";
    // The identifier binds a navigation-only link to this host and project generation.
    const windowId = randomUUID();
    const scope = (owner: any) => windowId + "." + owner.generation;
    function location(input: any) {
        const owner = host.captureProjectContext();
        assertCurrent(host, owner);
        const target = experimentLocation(input);
        if (!canLocate) return { workspace: owner.root, target, uri: undefined };
        const value = Buffer.from(JSON.stringify(target), "utf8").toString("base64url");
        const uri = vscode.Uri.from({ scheme: vscode.env.uriScheme, authority, path: "/locate/" + scope(owner) + "/" + value }).toString();
        return { workspace: owner.root, target, uri };
    }
    host.experimentCodex = {
        location,
        checkLocal() {
            const owner = host.captureProjectContext();
            assertCurrent(host, owner);
            const server = host.localApiServer;
            const data = localCheck(host, owner.root);
            assertCurrent(host, owner);
            this.localCheck = { owner, server, data };
            return data;
        },
        // The catalog lookup is an observation, never an authorization or a live session lease.
        observed(params?: any) {
            const observation = params?.observation;
            if (typeof observation?.form !== "boolean" || typeof observation.version !== "string") return;
            this.handshake = { owner: host.captureProjectContext(), data: { at: new Date().toISOString(),
                versionMatches: observation.version === host.context.extension.packageJSON.version, form: observation.form } };
        },
        registered(owner: any, result: any) {
            this.registration = { owner, label: result.name + (result.status === "conflict" ? " · 同名冲突" : !result.enabled ? " · 停用" : " · 已登记") };
        },
        methods: {
            ...(canLocate ? { "mcp.panelLocation": location } : {}),
            "mcp.projectToolCheck": async () => {
                const owner = host.captureProjectContext();
                const catalog = await mcpGateway(host).catalog();
                assertCurrent(host, owner);
                const status = observation(host, owner);
                const tools = catalog.map(tool => ({ name: tool.name, plugin: tool.plugin,
                    missing: [tool.permission, ...tool.additionalPermissions || []].filter(key => key && !status.permissions.includes(key)),
                    ...(tool.requiresUserApproval ? { approval: true } : {}) }));
                return { workspace: owner.root, status: { ...status, sftp: tools.some(t => t.name === "sftp_status") }, tools };
            },
        }
    };
    if (canLocate) host.context.subscriptions.push(vscode.window.registerUriHandler({
        async handleUri(uri) {
            try {
                const owner = host.captureProjectContext();
                assertCurrent(host, owner);
                const prefix = "/locate/" + scope(owner) + "/";
                if (uri.scheme !== vscode.env.uriScheme || uri.authority.toLowerCase() !== authority ||
                    !uri.path.startsWith(prefix) || uri.query || uri.fragment || !/^[A-Za-z0-9_-]+$/.test(uri.path.slice(prefix.length)))
                    throw Error("定位链接属于其他窗口或已失效，请在原项目重新获取。");
                const target = experimentLocation(JSON.parse(Buffer.from(uri.path.slice(prefix.length), "base64url").toString("utf8")));
                await reveal(target);
            } catch (error) { void vscode.window.showWarningMessage((error as Error).message); }
        },
    }));
}

export function codexLogSelection(page: any, revision: unknown, from?: number, to?: number) {
    if (!page || revision == null || page.revision !== revision || !page.fileIdentity || typeof page.text !== "string" ||
        !Number.isSafeInteger(page.startByte) || page.startByte < 0 || !Number.isSafeInteger(page.offset) ||
        Buffer.byteLength(page.text, "utf8") !== page.offset - page.startByte ||
        !Number.isSafeInteger(page.displayStart) || !Number.isSafeInteger(page.displayEnd) || page.displayStart < 0)
        throw Error("日志引用已失效，请重新打开日志。");
    const lines = page.text.split("\n");
    const first = from ?? page.displayStart + 1;
    const last = to ?? page.displayEnd;
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first <= page.displayStart || first > last ||
        last > page.displayEnd || last > lines.length || (last === lines.length && lines[last - 1] === ""))
        throw Error("请选择当前可见范围内的有效日志行。");
    const byteOffset = (line: number) => page.startByte + Buffer.byteLength(lines.slice(0, line).join("\n"), "utf8")
        + Number(line > 0 && line < lines.length);
    const since = byteOffset(first - 1), until = byteOffset(last);
    if (until - since > 256 * 1024 + 3) throw Error("日志范围过大，请减少显示行数后分享。");
    return { first, last, lines: lines.slice(first - 1, last), since, until, fileIdentity: page.fileIdentity };
}

function selection(host: any, owner: any, message: any) {
    const target = experimentLocation(message.target);
    if (target.kind !== "task") throw Error("请选择原任务。");
    const key = JSON.stringify([owner.root, owner.generation, target.workerId, target.workflowId, target.commandId, target.index]);
    const page = host.experimentLogWindows?.get(key);
    if (!page?.request || host.experimentLogRequests?.get(key) !== page.request)
        throw Error("日志引用已失效，请重新打开日志。");
    return codexLogSelection(page, message.revision, message.from, message.to);
}

function attachment(host: any, owner: any, message: any) {
    const { target, uri } = host.experimentCodex.location(message.target);
    const project = owner.root;
    let reference;
    if (target.kind === "gpu") {
        reference = { project, tool: "gpu_status", arguments: { workerId: target.workerId }, gpuId: target.gpuId,
            observedAt: message.observedAt ? field(message.observedAt) : "未知" };
    } else if (target.kind === "task" && message.log) {
        const { first, last, since, until, fileIdentity } = selection(host, owner, message);
        const { workerId, workflowId, commandId, index } = target;
        reference = { project, tool: "log_read", task: { workerId, workflowId, commandId, index },
            arguments: { workerId, runKey: commandId, since, until, fileIdentity, resume: true },
            observedRange: { startByte: since, endByte: until }, first, last };
    } else if (target.kind === "task") {
        reference = { project, tool: "task_list", arguments: { workerId: target.workerId, workflowId: target.workflowId,
            commandId: target.commandId, jobIndex: target.index, includeEvidence: true } };
    } else throw Error("请选择任务、可见日志或显卡。");
    const question = typeof message.question === "string" ? message.question.trim() : "";
    return { reference, content: JSON.stringify({ project, window: process.pid, reference, uri, question }, null, 2) };
}

async function attach(host: any, owner: any, message: any) {
    const { reference, content } = attachment(host, owner, message);
    const verify = () => {
        assertCurrent(host, owner);
        if (content !== attachment(host, owner, message).content) throw Error("交接内容已变化，请重新选择。");
    };
    const canAttach = (await vscode.commands.getCommands(true)).includes(attachCommand);
    verify();
    if (!canAttach || host.context.storageUri?.scheme !== "file")
        return { content, notice: "Codex 附件接口或工作区存储不可用，请手动复制引用。" };
    // A separate file keeps earlier, unsent Codex attachments immutable. No raw log lines are persisted.
    const directory = path.join(host.context.storageUri.fsPath, "codex");
    await fs.mkdir(directory, { recursive: true });
    const file = path.join(directory, reference.tool + "-" + randomUUID() + ".json");
    verify();
    await fs.writeFile(file, content, { encoding: "utf8", flag: "wx" });
    if (await fs.readFile(file, "utf8") !== content) throw Error("附件校验失败，请重新选择。");
    verify();
    try {
        await vscode.commands.executeCommand(attachCommand, vscode.Uri.file(file));
    } catch (error) {
        return { content, notice: "无法核实 Codex 附加结果，请先检查输入区。" + (error as Error).message };
    }
    return { notice: "已调用 Codex 附件命令，请核对输入区后手动发送。" };
}

export async function experimentCodexMessage(host: any, message: any, post: (data: any) => unknown) {
    const owner = host.captureProjectContext();
    const reply = (data: any) => post({ type: "experimentCodex", request: message.request, action: message.action, ...data });
    try {
        assertCurrent(host, owner);
        if (message.action !== "status" && message.project !== owner.root) throw Error("当前项目已变化，请重新选择。");
        if (message.action === "preview") return reply({ preview: selection(host, owner, message) });
        if (message.action === "attach") {
            const result = await attach(host, owner, message);
            assertCurrent(host, owner);
            return reply(result);
        }
        if (message.action === "manage") await manageAiAuthorization(host);
        if (message.action === "register") await registerMcpFromPanel(host);
        if (message.action === "review") {
            if (!(await vscode.commands.getCommands(true)).includes("chatgpt.openSidebar"))
                throw Error("未找到 Codex 侧栏，请返回发起该操作的对话。");
            assertCurrent(host, owner);
            if (!chatConfirmations(host).status().pending.some((p: any) => p.requestId === message.requestId))
                throw Error("待确认请求已变化，请刷新后核对。");
            await vscode.commands.executeCommand("chatgpt.openSidebar");
        }
        if (message.action === "details") {
            const [commands, connection] = await Promise.all([vscode.commands.getCommands(true), mcpGateway(host).call("sftp_connection", {})]);
            assertCurrent(host, owner);
            const report = connection as { ok: boolean; error?: string };
            const sftp = report.ok ? { ok: true } : { ok: false, error: connectionError(report.error) };
            return reply({ status: observation(host, owner), attach: commands.includes(attachCommand), sftp });
        }
        assertCurrent(host, owner);
        return reply({ status: observation(host, owner) });
    } catch (error) { return reply({ error: (error as Error).message }); }
}
