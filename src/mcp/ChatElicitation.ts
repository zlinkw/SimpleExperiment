import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { validateToolArguments, type ProjectTool } from "./ToolCatalog";
import type { ChatConfirmations } from "./ChatConfirmations";

const active = new WeakMap<ChatConfirmations, Set<string>>();
export async function elicitChatConfirmation(server: Server, broker: ChatConfirmations, tool: ProjectTool, args: any, signal?: AbortSignal): Promise<unknown> {
  signal?.throwIfAborted();
  validateToolArguments(tool.inputSchema, args);
  const state = broker.status();
  const pending = state.pending.find((row: any) => row.requestId === args.requestId);
  if (!pending) throw Error("MCP_CONFIRMATION_NOT_PENDING");
  if (args.decision === "cancel") return broker.respond({ requestId: pending.requestId, decision: "cancel" });
  if (!server.getClientCapabilities()?.elicitation) throw Error("MCP_CLIENT_ELICITATION_REQUIRED：客户端不支持本人确认；请使用 VS Code 原生入口。禁止以工具参数替代确认。");
  const requests = active.get(broker) || new Set<string>(); active.set(broker, requests);
  if (requests.has(pending.requestId)) throw Error("MCP_CONFIRMATION_ALREADY_PRESENTED");
  requests.add(pending.requestId);
  try {
  const proposed = { selection: args.selection, value: args.value, paths: args.paths };
  const reply = await server.elicitInput({ mode: "form", message: `${pending.title}\n\n${JSON.stringify(pending, null, 2)}\n\n拟提交选项：\n${JSON.stringify(proposed, null, 2)}\n\n请核对全部目标。本次确认只适用于当前步骤。`,
    requestedSchema: { type: "object", properties: { approve: { type: "boolean", title: "我确认本次操作及上述完整目标", default: false } }, required: ["approve"] } }, { signal });
  signal?.throwIfAborted();
  const accepted = reply.action === "accept" && reply.content?.approve === true;
  return broker.respond({ requestId: pending.requestId, decision: accepted ? "confirm" : "cancel",
    ...(accepted ? { ...proposed, exactTargets: pending.exactTargets, userConfirmation: "MCP client elicitation: accepted with approve=true" } : {}) });
  } finally { requests.delete(pending.requestId); }
}
