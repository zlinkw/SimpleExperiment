const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = require("node:path");
require("./_helpers/registerTsRequire");
const { PROJECT_TOOLS } = require("../src/mcp/ToolCatalog.ts");
const { ProjectGateway } = require("../src/mcp/ProjectGateway.ts");

const fixturePath = path.join(__dirname, "../src/extension/ExperimentCodex.ts");
const js = ts.transpileModule(fs.readFileSync(fixturePath, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText;

function setup(options = {}) {
    const owner = { root: "D:/demo", generation: 3 };
    const calls = [], opened = [], warnings = [], files = new Map(), replies = [];
    const commands = { getCommands: async () => ["chatgpt.addFileToThread"], executeCommand: async (...args) => calls.push(args) };
    let handler;
    const vscode = { commands, env: { uriScheme: "vscode" },
        Uri: { file: file => ({ fsPath: file }), from: parts => ({ toString: () => parts.scheme + "://" + parts.authority + parts.path }) },
        window: { registerUriHandler: h => (handler = h), showWarningMessage: message => warnings.push(message) } };
    const memory = { mkdir: async () => {}, writeFile: async (file, value, options) => {
        assert.equal(options.flag, "wx");
        assert.equal(options.encoding, "utf8");
        assert.ok(!files.has(file));
        files.set(file, value);
    }, readFile: async file => files.get(file) };
    const host = { context: { extension: { id: "local.se", packageJSON: { version: "1" } },
        workspaceState: { get: () => undefined }, storageUri: { scheme: "file", fsPath: "D:/fixture" }, subscriptions: [] },
        captureProjectContext: () => ({ ...owner }), projectContextIsCurrent: x => x.generation === owner.generation && x.root === owner.root,
        localApiServer: { discovery: () => ({ status: "running", workspace: owner.root, version: "1", instanceId: "window", token: "private" }) },
        experimentLogWindows: new Map() };
    const entry = {};
    const mocks = {
        "node:fs/promises": memory, vscode,
        "./McpHost": {
            chatConfirmations: () => ({ status: () => ({ enabled: false, pending: [] }) }),
            mcpGateway: () => options.gateway ? new ProjectGateway({ root: () => owner.root, store: host.context.workspaceState,
                methods: () => host.experimentCodex.methods, sftp: options.sftp }) :
                { catalog: async () => PROJECT_TOOLS.filter(t => t.plugin !== "sftp") },
        },
        "../mcp/ProjectAuthorization": { PERMISSIONS: ["experiment"], assertProjectAuthorization: (grant, root, workers, permission) => {
            if (!grant?.permissions.includes(permission)) throw Error("MCP_AUTHORIZATION_REQUIRED");
        } },
    };
    new Function("exports", "require", js)(entry, name => mocks[name] || require(name));
    entry.installExperimentCodex(host, target => opened.push(target));
    const send = async data => {
        await entry.experimentCodexMessage(host, { project: "D:/demo", request: 1, ...data }, result => replies.push(result));
        return replies.at(-1);
    };
    const locate = url => {
        const uri = new URL(url);
        return handler.handleUri({ scheme: uri.protocol.slice(0, -1), authority: uri.host, path: uri.pathname, query: uri.search });
    };
    return { entry, owner, host, commands, calls, files, memory, opened, warnings, send, locate };
}

const target = { kind: "task", workerId: "w", workflowId: "wf", commandId: "c", index: 0 };
const text = "前一行\n第一行\n第二行\n末行";
const page = { text, revision: "v1", fileIdentity: "file", startByte: 5, offset: 5 + Buffer.byteLength(text), displayStart: 1, displayEnd: 3 };

test("Codex log references bind visible UTF8 boundaries, file identity and active revision", () => {
    const { entry } = setup();
    const result = entry.codexLogSelection(page, "v1", 3, 3);
    assert.deepEqual(result.lines, ["第二行"]);
    assert.equal(Buffer.from(text).subarray(result.since - 5, result.until - 5).toString("utf8"), "第二行\n");
    assert.equal(entry.codexLogSelection({ ...page, displayEnd: 4 }, "v1").until, page.offset);
    assert.throws(() => entry.codexLogSelection(page, "stale"), /失效/);
    assert.throws(() => entry.codexLogSelection(page, "v1", 1, 2), /有效日志行/);
    assert.throws(() => entry.codexLogSelection(page, "v1", 3, 4), /有效日志行/);
    assert.throws(() => entry.codexLogSelection({ ...page, fileIdentity: "" }, "v1"), /失效/);
});

test("Only explicit attachment submits one reference to the current thread without sending raw logs", async () => {
    const { host, send, files, calls } = setup();
    const key = JSON.stringify(["D:/demo", 3, "w", "wf", "c", 0]), request = Symbol("read");
    host.experimentLogWindows.set(key, { ...page, request });
    host.experimentLogRequests = new Map([[key, request]]);
    const message = { target, log: true, revision: "v1" };
    assert.deepEqual((await send({ ...message, action: "preview" })).preview.lines, ["第一行", "第二行"]);
    assert.equal(calls.length, 0);
    assert.equal(files.size, 0);
    const reply = await send({ ...message, action: "attach", from: 2, to: 2, question: "查这条日志" });
    assert.match(reply.notice, /手动发送/);
    assert.deepEqual(calls.map(c => c[0]), ["chatgpt.addFileToThread"]);
    const content = files.get(calls[0][1].fsPath);
    assert.doesNotMatch(content, /第一行|第二行|private/);
    const payload = JSON.parse(content);
    assert.equal(payload.reference.tool, "log_read");
    assert.equal(payload.reference.arguments.fileIdentity, "file");
    assert.equal(payload.reference.arguments.runKey, "c");
    assert.equal(payload.question, "查这条日志");
    assert.match((await send({ ...message, action: "attach", revision: "expired" })).error, /失效/);
    host.experimentLogRequests.set(key, Symbol("new read"));
    assert.match((await send({ ...message, action: "preview" })).error, /失效/);
    assert.match((await send({ ...message, action: "attach" })).error, /失效/);
    assert.equal(calls.length, 1);
});

test("Unavailable commands, changed projects and changed attachments do not silently submit", async () => {
    const { commands, calls, send, memory, owner } = setup();
    const message = { action: "attach", target };
    commands.getCommands = async () => [];
    const manual = await send(message);
    assert.equal(JSON.parse(manual.content).reference.arguments.jobIndex, 0);
    assert.match(manual.notice, /手动复制/);
    commands.getCommands = async () => ["chatgpt.addFileToThread"];
    memory.readFile = async () => "changed";
    assert.match((await send(message)).error, /校验失败/);
    commands.getCommands = async () => { owner.generation++; return ["chatgpt.addFileToThread"]; };
    assert.match((await send(message)).error, /窗口已变化/);
    assert.equal(calls.length, 0);
});

test("An expired review never navigates or approves a different request", async () => {
    const { commands, calls, send } = setup();
    commands.getCommands = async () => ["chatgpt.openSidebar"];
    const result = await send({ action: "review", requestId: "old-request" });
    assert.match(result.error, /待确认请求已变化/);
    assert.deepEqual(calls, []);
});

test("MCP details retain project, grants and live instance when the companion is absent or unavailable", async () => {
    for (const [sftp, expected] of [
        [undefined, /SimpleSFTP is not connected/],
        [{ methods: async () => { throw Error("SimpleSFTP 未启用"); } }, /SimpleSFTP 未启用/],
        [{ methods: async () => { throw Error("认证失败 Authorization: Bearer sample-secret"); } }, /认证失败/],
    ]) {
        const { host, owner, send } = setup({ gateway: true, sftp });
        host.context.workspaceState.get = () => ({ permissions: ["experiment"] });
        const result = await send({ action: "details" });
        assert.equal(result.error, undefined);
        assert.equal(result.status.project, owner.root);
        assert.equal(result.status.instance, "window");
        assert.equal(result.status.state, "本机实例已核验");
        assert.deepEqual(result.status.permissions, ["experiment"]);
        assert.equal(result.attach, true);
        assert.equal(result.sftp.ok, false);
        assert.match(result.sftp.error, expected);
        assert.doesNotMatch(JSON.stringify(result), /private|sample-secret/);
    }
});

const capabilities = {
    name: "SimpleExperiment", version: "1", instanceId: process.pid + ":start", workspace: "D:/demo",
    windowScope: 1, methods: ["mcp.catalog", "mcp.call", "mcp.authorization", "mcp.operation"],
};

test("Activation inspects only local capabilities without discovery, grants, service startup or a synthetic handshake", async () => {
    const { host, owner, send, calls } = setup({ gateway: true });
    let lookups = 0, reads = 0;
    host.localApiServer.capabilities = () => capabilities;
    host.localApiServer.discovery = () => {
        lookups++;
        return { ...capabilities, status: "running" };
    };
    host.context.workspaceState.get = () => { reads++; };
    const check = await host.experimentCodex.checkLocal();
    assert.equal(check.ok, true);
    assert.ok(Date.parse(check.at));
    assert.deepEqual(calls, []);
    assert.equal(lookups, 0);
    assert.equal(reads, 0);
    const reply = await send({ action: "details" });
    assert.deepEqual(reply.status.localCheck, check);
    assert.equal(reply.status.handshake, undefined);
    assert.equal(reply.status.registration, "尚未核验客户端登记");
    assert.deepEqual(reply.status.permissions, []);
    owner.generation++;
    assert.equal((await send({ action: "status" })).status.localCheck, undefined);
});

test("Activation rejects mismatched identity, missing core methods and redacts capability errors", async () => {
    const { host, send } = setup();
    for (const [fields, reason] of [
        [{ workspace: "D:/other" }, /项目不匹配/],
        [{ version: "older" }, /版本不匹配/],
        [{ instanceId: "another:window" }, /当前窗口/],
        [{ methods: capabilities.methods.slice(1) }, /mcp\.catalog/],
    ]) {
        host.localApiServer.capabilities = () => ({ ...capabilities, ...fields });
        const check = await host.experimentCodex.checkLocal();
        assert.equal(check.ok, false);
        assert.match(check.message, reason);
    }
    host.localApiServer.capabilities = () => { throw Error("访问失败 token=sample-secret"); };
    const failure = await host.experimentCodex.checkLocal();
    assert.equal(failure.ok, false);
    assert.match(failure.message, /访问失败/);
    assert.doesNotMatch(JSON.stringify(await send({ action:"status" })), /sample-secret/);
    host.localApiServer = undefined;
    assert.equal((await send({ action: "status" })).status.localCheck, undefined);
});

test("MCP details reject an old project generation even when the companion query fails", async () => {
    const { owner, send } = setup({ gateway: true, sftp: { methods: async () => {
        owner.generation++;
        throw Error("旧窗口查询失败");
    } } });
    const reply = await send({ action: "details" });
    assert.match(reply.error, /窗口已变化/);
    assert.equal(reply.status, undefined);
    assert.equal(reply.sftp, undefined);
});

test("MCP location opens only a complete target in its originating project window", async () => {
    const { host, opened, owner, locate, warnings } = setup();
    const location = host.experimentCodex.methods["mcp.panelLocation"];
    const targets = [target, { kind: "gpu", workerId: "w", gpuId: "0" }, { kind: "transfer", operationId: "abc", operationInstanceId: "one" }];
    for (const item of targets) await locate(location(item).uri);
    assert.deepEqual(opened, targets);
    assert.throws(() => location({ ...target, commandId: "" }), /无效/);
    assert.throws(() => location({ kind: "command", name: "run" }), /身份/);
    const uri = location(target).uri;
    await locate(uri + "?command=run");
    await locate(uri.replace("local.se", "other.se"));
    owner.generation++;
    await locate(uri);
    assert.equal(warnings.length, 3);
    assert.deepEqual(opened, targets);
});

test("Tool check distinguishes catalog availability from authorization and keeps discovery secrets private", async () => {
    const { host, owner, send } = setup();
    host.experimentCodex.observed();
    host.experimentCodex.observed({ observation: { version: "1", form: true, permissions: ["experiment"] } });
    const result = await host.experimentCodex.methods["mcp.projectToolCheck"]();
    assert.equal(result.status.instance, "window");
    assert.equal(result.status.sftp, false);
    assert.equal(result.status.chat, false);
    assert.equal(result.status.handshake.versionMatches, true);
    assert.equal(result.status.handshake.form, true);
    assert.deepEqual(result.status.permissions, []);
    owner.generation++;
    assert.equal((await send({ action: "status" })).status.handshake, undefined);
    assert.deepEqual(result.tools.find(row => row.name === "task_transfer").missing, ["experiment", "sync", "agents"]);
    assert.deepEqual(result.tools.find(row => row.name === "panel_location").missing, []);
    assert.doesNotMatch(JSON.stringify(result), /private/);
});
