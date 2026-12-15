import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { callPluginRpc, resolveInstanceByWorkspace, preflightPluginAt, assertInstancePin } from "../api/LocalApiClient";
import type { ProjectTool } from "./ToolCatalog";
import { forwardChatConfirmation } from "./ChatConfirmationClient";
import { validateToolArguments } from "./ToolCatalog";

export async function startMcpServer(argv = process.argv.slice(2)): Promise<void> {
  const flags: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index], value = argv[index + 1];
    if (!["--workspace", "--instance"].includes(key) || flags[key] || !value || value.startsWith("--"))
      throw Error("Usage: simpleex-mcp --workspace ABSOLUTE_PROJECT_PATH [--instance PID:STARTED_AT]");
    flags[key] = value;
  }
  const workspace = flags["--workspace"];
  if (!workspace) throw Error("MCP_WORKSPACE_REQUIRED: pass --workspace ABSOLUTE_PROJECT_PATH");
  const pin = flags["--instance"] || process.env.SIMPLE_CLI_INSTANCE_ID;
  const explicitDiscoveryPath = process.env.SIMPLE_EXPERIMENT_API_FILE;
  const discoveryPath = explicitDiscoveryPath
    || (await resolveInstanceByWorkspace("experiment", workspace, pin)).discoveryPath;
  const instance = await preflightPluginAt("experiment", discoveryPath, workspace);
  assertInstancePin(pin, instance);
  // Workspace connections follow a normal host reload; explicit instance/file pins remain fixed.
  // Resolution happens before the business request, never as a retry of a submitted write.
  const rpc = (method: string, params: Record<string, unknown> = {}) => callPluginRpc("experiment", method, params, pin,
    { workspace, ...(explicitDiscoveryPath ? { discoveryPath: explicitDiscoveryPath } : {}), expectedVersion: String(instance.capabilities.version) });
  await createProjectMcpServer(String(instance.capabilities.version), rpc, async (server, args, signal) => {
    const currentPath = explicitDiscoveryPath || (await resolveInstanceByWorkspace("experiment", workspace, pin)).discoveryPath;
    const current = await preflightPluginAt("experiment", currentPath, workspace);
    assertInstancePin(pin, current);
    return forwardChatConfirmation(server, current, args, signal);
  }).connect(new StdioServerTransport());
}

export function createProjectMcpServer(version: string, rpc: (method: string, params?: Record<string, unknown>) => Promise<unknown>, confirm?: (server: Server, args: any, signal: AbortSignal) => Promise<unknown>): Server {
  const server = new Server({ name: "simple-experiment", version }, { capabilities: { tools: {} } });
  const catalog = async () => {
    const elicitation = server.getClientCapabilities()?.elicitation;
    const form = !!elicitation && ("form" in elicitation || !("url" in elicitation));
    return await rpc("mcp.catalog", { observation: { version, form } }) as ProjectTool[];
  };
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: (await catalog()).map(tool => ({
    name: tool.name, description: tool.description, inputSchema: tool.inputSchema as any,
    outputSchema: tool.outputSchema as any,
    annotations: { readOnlyHint: !tool.permission && !tool.requiresUserApproval && !["chat_confirmation_enable", "chat_confirmation_disable", "chat_confirmation_respond", "project_authorization_manage", "cleanup_review", "file_cleanup_review"].includes(tool.name),
      destructiveHint: ["cleanup_execute", "file_cleanup_execute", "chat_confirmation_respond"].includes(tool.name) || !!tool.requiresUserApproval, openWorldHint: false },
  })) }));
  server.setRequestHandler(CallToolRequestSchema, async (request, context) => {
    try {
      let result: unknown;
      if (request.params.name === "chat_confirmation_respond") {
        validateToolArguments((await catalog()).find(tool => tool.name === request.params.name)!.inputSchema, request.params.arguments || {});
        if (!confirm) throw Error("MCP_CHAT_CONFIRMATION_HOST_REQUIRED");
        result = await confirm(server, request.params.arguments || {}, context.signal);
      } else result = await rpc("mcp.call", { tool: request.params.name, arguments: request.params.arguments || {} });
      const payload = result && typeof result === "object" && !Array.isArray(result) ? result : { result };
      return { structuredContent: payload as Record<string, unknown>, content: [{ type: "text", text: JSON.stringify(payload) }],
        isError: (payload as any).ok === false };
    } catch (error: any) {
      const payload = { ok: false, error: String(error.message || error), code: error.apiCode, detail: error.apiData };
      return { isError: true, structuredContent: payload, content: [{ type: "text", text: JSON.stringify(payload) }] };
    }
  });
  return server;
}
if (require.main === module) void startMcpServer().catch(error => { process.stderr.write(String(error.message || error) + "\n"); process.exitCode = 1; });
