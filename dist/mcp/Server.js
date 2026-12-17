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
exports.hostUnavailable = hostUnavailable;
exports.startMcpServer = startMcpServer;
exports.createProjectMcpServer = createProjectMcpServer;
const index_js_1 = require("@modelcontextprotocol/sdk/server/index.js");
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const LocalApiClient_1 = require("../api/LocalApiClient");
const ChatConfirmationClient_1 = require("./ChatConfirmationClient");
const ToolCatalog_1 = require("./ToolCatalog");
const path = __importStar(require("node:path"));
function hostUnavailable(error) {
    const e = error;
    return ["ENOENT", "ECONNREFUSED", "ECONNRESET", "LOCAL_API_STOPPED"].includes(String(e?.code || "")) ||
        e?.code === "NETWORK" && ["ECONNREFUSED", "ECONNRESET"].includes(String(e.detail || "")) ||
        /^(?:SimpleExperiment|SimpleSFTP) API discovery not found:|^未找到工作区 .* 的可达实例（/.test(String(e?.message || error));
}
async function startMcpServer(argv = process.argv.slice(2)) {
    const flags = {};
    for (let index = 0; index < argv.length; index += 2) {
        const key = argv[index], value = argv[index + 1];
        if (!["--workspace", "--instance"].includes(key) || flags[key] || !value || value.startsWith("--"))
            throw Error("Usage: simpleex-mcp --workspace ABSOLUTE_PROJECT_PATH [--instance PID:STARTED_AT]");
        flags[key] = value;
    }
    const workspace = flags["--workspace"];
    if (!workspace)
        throw Error("MCP_WORKSPACE_REQUIRED: pass --workspace ABSOLUTE_PROJECT_PATH");
    const pin = flags["--instance"] || process.env.SIMPLE_CLI_INSTANCE_ID;
    const explicitDiscoveryPath = process.env.SIMPLE_EXPERIMENT_API_FILE;
    if (!path.isAbsolute(workspace))
        throw Error("MCP_WORKSPACE_REQUIRED: pass --workspace ABSOLUTE_PROJECT_PATH");
    const version = String(require("../../package.json").version);
    // Workspace connections follow a normal host reload; explicit instance/file pins remain fixed.
    // Resolution happens before the business request, never as a retry of a submitted write.
    const rpc = (method, params = {}) => (0, LocalApiClient_1.callPluginRpc)("experiment", method, params, pin, { workspace, ...(explicitDiscoveryPath ? { discoveryPath: explicitDiscoveryPath } : {}), expectedVersion: version });
    await createProjectMcpServer(version, rpc, async (server, args, signal) => {
        const currentPath = explicitDiscoveryPath || (await (0, LocalApiClient_1.resolveInstanceByWorkspace)("experiment", workspace, pin)).discoveryPath;
        const current = await (0, LocalApiClient_1.preflightPluginAt)("experiment", currentPath, workspace);
        (0, LocalApiClient_1.assertInstancePin)(pin, current);
        if (current.capabilities.version !== version)
            throw Error("API_PLUGIN_VERSION_MISMATCH: reconnect MCP using the matching plugin version");
        return (0, ChatConfirmationClient_1.forwardChatConfirmation)(server, current, args, signal);
    }, hostUnavailable).connect(new stdio_js_1.StdioServerTransport());
}
function createProjectMcpServer(version, rpc, confirm, unavailable) {
    const server = new index_js_1.Server({ name: "simple-experiment", version }, { capabilities: { tools: { listChanged: true } } });
    const catalog = async () => {
        const elicitation = server.getClientCapabilities()?.elicitation;
        const form = !!elicitation && ("form" in elicitation || !("url" in elicitation));
        return await rpc("mcp.catalog", { observation: { version, form } });
    };
    let recovery;
    let recovering = false, recoveryWanted = false, generation = 0, closed = false;
    const stopRecovery = () => {
        generation++;
        recoveryWanted = false;
        if (recovery)
            clearTimeout(recovery);
        recovery = undefined;
    };
    const scheduleRecovery = () => {
        recoveryWanted = true;
        if (closed || recovery || recovering)
            return;
        const current = generation;
        recovery = setTimeout(() => {
            recovery = undefined;
            recovering = true;
            void catalog().then(async () => {
                if (closed || current !== generation)
                    return;
                stopRecovery();
                await server.sendToolListChanged();
            }).catch(error => {
                if (closed || current !== generation)
                    return;
                if (!unavailable?.(error)) {
                    stopRecovery();
                    void server.sendToolListChanged().catch(() => { });
                }
            }).finally(() => { recovering = false; if (!closed && recoveryWanted)
                scheduleRecovery(); });
        }, 5000);
        recovery.unref();
    };
    server.onclose = () => { closed = true; stopRecovery(); };
    server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => {
        let tools;
        try {
            tools = await catalog();
        }
        catch (error) {
            if (!unavailable?.(error))
                throw error;
            scheduleRecovery();
            return { tools: [] };
        }
        stopRecovery();
        return { tools: tools.map(tool => ({
                name: tool.name, description: tool.description, inputSchema: tool.inputSchema,
                outputSchema: tool.outputSchema,
                annotations: { readOnlyHint: !tool.permission && !tool.requiresUserApproval && !["chat_confirmation_enable", "chat_confirmation_disable", "chat_confirmation_respond", "project_authorization_manage", "cleanup_review", "file_cleanup_review"].includes(tool.name),
                    destructiveHint: ["cleanup_execute", "file_cleanup_execute", "chat_confirmation_respond"].includes(tool.name) || !!tool.requiresUserApproval, openWorldHint: false },
            })) };
    });
    server.setRequestHandler(types_js_1.CallToolRequestSchema, async (request, context) => {
        try {
            let result;
            if (request.params.name === "chat_confirmation_respond") {
                (0, ToolCatalog_1.validateToolArguments)((await catalog()).find(tool => tool.name === request.params.name).inputSchema, request.params.arguments || {});
                if (!confirm)
                    throw Error("MCP_CHAT_CONFIRMATION_HOST_REQUIRED");
                result = await confirm(server, request.params.arguments || {}, context.signal);
            }
            else
                result = await rpc("mcp.call", { tool: request.params.name, arguments: request.params.arguments || {} });
            const payload = result && typeof result === "object" && !Array.isArray(result) ? result : { result };
            return { structuredContent: payload, content: [{ type: "text", text: JSON.stringify(payload) }],
                isError: payload.ok === false };
        }
        catch (error) {
            const payload = { ok: false, error: String(error.message || error), code: error.apiCode, detail: error.apiData };
            return { isError: true, structuredContent: payload, content: [{ type: "text", text: JSON.stringify(payload) }] };
        }
    });
    return server;
}
if (require.main === module)
    void startMcpServer().catch(error => { process.stderr.write(String(error.message || error) + "\n"); process.exitCode = 1; });
