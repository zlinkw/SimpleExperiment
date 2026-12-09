"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChatConfirmationEndpoint = createChatConfirmationEndpoint;
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("@modelcontextprotocol/sdk/server/index.js");
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const ToolCatalog_1 = require("./ToolCatalog");
const ChatElicitation_1 = require("./ChatElicitation");
/** Approval is completed inside the host by the MCP client's elicitation response.
 * There is deliberately no local JSON-RPC method accepting an approval flag or receipt. */
function createChatConfirmationEndpoint(version, broker) {
    const sessions = new Map();
    const tool = ToolCatalog_1.PROJECT_TOOLS.find(row => row.name === "chat_confirmation_respond");
    return {
        async handleRequest(request, response, body) {
            const id = request.headers["mcp-session-id"];
            let transport = typeof id === "string" ? sessions.get(id) : undefined;
            if (!transport && !id && request.method === "POST" && (0, types_js_1.isInitializeRequest)(body)) {
                transport = new streamableHttp_js_1.StreamableHTTPServerTransport({ sessionIdGenerator: node_crypto_1.randomUUID,
                    onsessioninitialized: sessionId => { sessions.set(sessionId, transport); } });
                const server = new index_js_1.Server({ name: "simple-experiment-confirmation", version }, { capabilities: { tools: {} } });
                server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => ({ tools: [tool] }));
                server.setRequestHandler(types_js_1.CallToolRequestSchema, async (call, context) => {
                    try {
                        if (call.params.name !== tool.name)
                            throw Error("MCP_CONFIRMATION_TOOL_REQUIRED");
                        const result = await (0, ChatElicitation_1.elicitChatConfirmation)(server, broker, tool, call.params.arguments || {}, context.signal, context.requestId);
                        return { structuredContent: result, content: [{ type: "text", text: JSON.stringify(result) }] };
                    }
                    catch (error) {
                        return { isError: true, content: [{ type: "text", text: String(error instanceof Error ? error.message : error) }] };
                    }
                });
                await server.connect(transport);
                const close = transport.onclose;
                transport.onclose = () => { if (transport.sessionId)
                    sessions.delete(transport.sessionId); close?.(); };
            }
            if (!transport) {
                response.writeHead(400, { "Content-Type": "application/json" });
                response.end(JSON.stringify({ error: "MCP_CONFIRMATION_SESSION_REQUIRED" }));
                return;
            }
            await transport.handleRequest(request, response, body);
        },
        async dispose() { await Promise.all([...sessions.values()].map(session => session.close())); sessions.clear(); },
    };
}
