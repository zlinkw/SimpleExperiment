import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema, isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { PROJECT_TOOLS } from "./ToolCatalog";
import { elicitChatConfirmation } from "./ChatElicitation";
import type { ChatConfirmations } from "./ChatConfirmations";

/** Approval is completed inside the host by the MCP client's elicitation response.
 * There is deliberately no local JSON-RPC method accepting an approval flag or receipt. */
export function createChatConfirmationEndpoint(version: string, broker: ChatConfirmations) {
  const sessions = new Map<string, StreamableHTTPServerTransport>();
  const tool = PROJECT_TOOLS.find(row => row.name === "chat_confirmation_respond")!;
  return {
    async handleRequest(request: IncomingMessage, response: ServerResponse, body?: unknown) {
      const id = request.headers["mcp-session-id"];
      let transport = typeof id === "string" ? sessions.get(id) : undefined;
      if (!transport && !id && request.method === "POST" && isInitializeRequest(body)) {
        transport = new StreamableHTTPServerTransport({ sessionIdGenerator: randomUUID,
          onsessioninitialized: sessionId => { sessions.set(sessionId, transport!); } });
        const server = new Server({ name: "simple-experiment-confirmation", version }, { capabilities: { tools: {} } });
        server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [tool as any] }));
        server.setRequestHandler(CallToolRequestSchema, async (call, context) => {
          try {
            if (call.params.name !== tool.name) throw Error("MCP_CONFIRMATION_TOOL_REQUIRED");
            const result = await elicitChatConfirmation(server, broker, tool, call.params.arguments || {}, context.signal, context.requestId);
            return { structuredContent: result as any, content: [{ type: "text", text: JSON.stringify(result) }] };
          } catch (error) {
            return { isError: true, content: [{ type: "text", text: String(error instanceof Error ? error.message : error) }] };
          }
        });
        await server.connect(transport);
        const close = transport.onclose;
        transport.onclose = () => { if (transport!.sessionId) sessions.delete(transport!.sessionId!); close?.(); };
      }
      if (!transport) { response.writeHead(400, { "Content-Type": "application/json" }); response.end(JSON.stringify({ error: "MCP_CONFIRMATION_SESSION_REQUIRED" })); return; }
      await transport.handleRequest(request, response, body);
    },
    async dispose() { await Promise.all([...sessions.values()].map(session => session.close())); sessions.clear(); },
  };
}
