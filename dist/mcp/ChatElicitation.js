"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHAT_CONFIRMATION_TIMEOUT_MS = void 0;
exports.elicitChatConfirmation = elicitChatConfirmation;
const ToolCatalog_1 = require("./ToolCatalog");
const active = new WeakMap();
// Human review may take longer than the SDK's one-minute request default.
exports.CHAT_CONFIRMATION_TIMEOUT_MS = 10 * 60 * 1000;
async function elicitChatConfirmation(server, broker, tool, args, signal, relatedRequestId) {
    signal?.throwIfAborted();
    (0, ToolCatalog_1.validateToolArguments)(tool.inputSchema, args);
    const state = broker.status();
    const pending = state.pending.find((row) => row.requestId === args.requestId);
    if (!pending)
        throw Error("MCP_CONFIRMATION_NOT_PENDING");
    if (args.decision === "cancel")
        return broker.respond({ requestId: pending.requestId, decision: "cancel" });
    if (!server.getClientCapabilities()?.elicitation)
        throw Error("MCP_CLIENT_ELICITATION_REQUIRED：客户端不支持本人确认；请使用 VS Code 原生入口。禁止以工具参数替代确认。");
    const requests = active.get(broker) || new Set();
    active.set(broker, requests);
    if (requests.has(pending.requestId))
        throw Error("MCP_CONFIRMATION_ALREADY_PRESENTED");
    requests.add(pending.requestId);
    try {
        const proposed = { selection: args.selection, value: args.value, paths: args.paths };
        const reply = await server.elicitInput({ mode: "form", message: `${pending.title}\n\n${JSON.stringify(pending, null, 2)}\n\n拟提交选项：\n${JSON.stringify(proposed, null, 2)}\n\n请核对全部目标。本次确认只适用于当前步骤。`,
            requestedSchema: { type: "object", properties: { approve: { type: "boolean", title: "我确认本次操作及上述完整目标", default: false } }, required: ["approve"] } }, { signal, relatedRequestId, timeout: exports.CHAT_CONFIRMATION_TIMEOUT_MS });
        signal?.throwIfAborted();
        const accepted = reply.action === "accept" && reply.content?.approve === true;
        return broker.respond({ requestId: pending.requestId, decision: accepted ? "confirm" : "cancel",
            ...(accepted ? { ...proposed, exactTargets: pending.exactTargets, userConfirmation: "MCP client elicitation: accepted with approve=true" } : {}) });
    }
    finally {
        requests.delete(pending.requestId);
    }
}
