import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ElicitRequestSchema, CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { PluginPreflight } from "../api/LocalApiClient";
import { CHAT_CONFIRMATION_TIMEOUT_MS } from "./ChatElicitation";

/** Relay user interaction without accepting a model-authored approval parameter. */
export async function forwardChatConfirmation(server: Server, instance: PluginPreflight, args: any, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (args.decision !== "cancel" && !server.getClientCapabilities()?.elicitation)
    throw Error("MCP_CLIENT_ELICITATION_REQUIRED：请使用 VS Code 原生确认。");
  if (instance.capabilities.chatConfirmation !== 1) throw Error("MCP_CHAT_CONFIRMATION_HOST_REQUIRED：请重载支持聊天确认的扩展版本。");
  const client = new Client({ name: "simple-experiment-confirmation-relay", version: "1" }, {
    capabilities: { elicitation: server.getClientCapabilities()?.elicitation || {} },
  });
  client.setRequestHandler(ElicitRequestSchema, (request, context) => server.elicitInput(request.params, {
    signal: signal ? AbortSignal.any([signal, context.signal]) : context.signal,
    timeout: CHAT_CONFIRMATION_TIMEOUT_MS,
  }));
  const discovery = instance.discovery;
  const transport = new StreamableHTTPClientTransport(new URL("/api/v1/mcp-confirmation", String(discovery.baseUrl)), {
    requestInit: { headers: { Authorization: `Bearer ${discovery.token}`, "X-Simple-Api-Instance": instance.instanceId,
      "X-Simple-Api-Workspace": encodeURIComponent(String(discovery.workspace)) }, redirect: "error" },
    reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1000, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1 },
  });
  try {
    await client.connect(transport);
    // Client cancellation and SDK timeouts never become implicit approval.
    const result = CallToolResultSchema.parse(await client.callTool({ name: "chat_confirmation_respond", arguments: args }, CallToolResultSchema, { signal, timeout: CHAT_CONFIRMATION_TIMEOUT_MS }));
    if (result.isError) throw Error(result.content.map(row => row.type === "text" ? row.text : "").join("\n"));
    return result.structuredContent;
  } finally {
    try { if (transport.sessionId) await transport.terminateSession(); } finally { await client.close(); }
  }
}
