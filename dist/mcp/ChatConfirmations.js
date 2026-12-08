"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChatConfirmations = exports.CHAT_CONFIRMATION_KEY = void 0;
exports.chatConfirmationActive = chatConfirmationActive;
exports.assertChatConfirmationCurrent = assertChatConfirmationCurrent;
exports.registerChatHandoff = registerChatHandoff;
exports.takeChatHandoff = takeChatHandoff;
exports.requestChatConfirmation = requestChatConfirmation;
const node_async_hooks_1 = require("node:async_hooks");
const node_crypto_1 = require("node:crypto");
const node_util_1 = require("node:util");
exports.CHAT_CONFIRMATION_KEY = "simpleExperiment.mcp.chatConfirmation.v1";
const invocation = new node_async_hooks_1.AsyncLocalStorage();
/** A reply resumes one suspended prompt. It never replays an operation or grants unrelated actions. */
class ChatConfirmations {
    ports;
    epoch = 0;
    pending = new Map();
    constructor(ports) {
        this.ports = ports;
    }
    enabled() { return this.ports.get() === true; }
    assertCurrent(scope, root) {
        scope.signal?.throwIfAborted();
        if (root !== this.ports.root() || scope.epoch !== this.epoch || !this.enabled())
            throw Error("MCP_CHAT_CONFIRMATION_DISABLED");
    }
    status(operationId) {
        return { workspace: this.ports.root(), enabled: this.enabled(), pending: [...this.pending.values()]
                .filter(row => row.view.workspace === this.ports.root() && (!operationId || row.view.operationId === operationId)).map(row => structuredClone(row.view)) };
    }
    async setEnabled(enabled) {
        if (!enabled)
            this.cancelPending("MCP_CHAT_CONFIRMATION_DISABLED");
        await this.ports.set(enabled);
        this.ports.changed();
    }
    cancelPending(reason) {
        this.epoch++;
        for (const row of [...this.pending.values()])
            row.reject(Error(reason));
    }
    run(operationId, tool, signal, work, force = false) {
        return this.enabled() || force ? invocation.run({ broker: this, root: this.ports.root(), operationId, tool, signal, epoch: this.epoch }, work) : work();
    }
    async enable() {
        if (this.enabled())
            return this.status();
        const epoch = this.epoch, root = this.ports.root();
        const reply = await requestChatConfirmation({ kind: "enable", title: "启用当前项目的聊天代理确认",
            detail: "允许 AI 在聊天中完整展示待确认操作，收到本人明确回复后，通过 MCP 接续该次确认。覆盖首次项目授权；永久删除仍逐次确认两次完整路径。可随时关闭，原生入口保留。" });
        if (reply?.decision !== "confirm")
            return { ...this.status(), cancelled: true };
        if (epoch !== this.epoch || root !== this.ports.root())
            throw Error("MCP_CONFIRMATION_CANCELLED");
        await this.setEnabled(true);
        return this.status();
    }
    respond(reply) {
        const row = this.pending.get(reply.requestId);
        if (!row || row.view.workspace !== this.ports.root())
            throw Error("MCP_CONFIRMATION_NOT_PENDING");
        if (reply.decision === "confirm" && !reply.userConfirmation?.trim())
            throw Error("MCP_EXPLICIT_USER_REPLY_REQUIRED");
        if (reply.decision !== "confirm" && reply.decision !== "cancel")
            throw Error("MCP_CONFIRMATION_DECISION_INVALID");
        if (reply.decision === "confirm" && row.view.exactTargets && !(0, node_util_1.isDeepStrictEqual)(reply.exactTargets, row.view.exactTargets))
            throw Error("MCP_CONFIRMATION_TARGETS_MISMATCH");
        row.resolve(reply);
        return { ok: true, requestId: reply.requestId, decision: reply.decision, operationId: row.view.operationId };
    }
    request(scope, prompt) {
        const root = scope.root;
        if (root !== this.ports.root())
            throw Error("MCP_WORKSPACE_CHANGED");
        if (scope.epoch !== this.epoch)
            throw Error("MCP_CHAT_CONFIRMATION_DISABLED");
        scope.signal?.throwIfAborted();
        const requestId = "confirmation-" + (0, node_crypto_1.randomUUID)();
        return new Promise((resolve, reject) => {
            const finish = (reply, error) => {
                if (!this.pending.delete(requestId))
                    return;
                scope.signal?.removeEventListener("abort", abort);
                this.ports.changed();
                if (error)
                    reject(error);
                else if (root !== this.ports.root())
                    reject(Error("MCP_WORKSPACE_CHANGED"));
                else
                    resolve(reply);
            };
            const abort = () => finish(undefined, Error("MCP_CONFIRMATION_CANCELLED"));
            this.pending.set(requestId, { view: { ...structuredClone(prompt), requestId, workspace: root,
                    operationId: scope.operationId, tool: scope.tool, createdAt: new Date().toISOString(),
                    instruction: "完整展示本请求后等待用户明确回复；禁止自行确认、预确认下一步或复用以前的同意。" },
                resolve: reply => finish(reply), reject: error => finish(undefined, error) });
            scope.signal?.addEventListener("abort", abort, { once: true });
            this.ports.changed();
        });
    }
}
exports.ChatConfirmations = ChatConfirmations;
function chatConfirmationActive() { return !!invocation.getStore(); }
function assertChatConfirmationCurrent() {
    const scope = invocation.getStore();
    if (scope)
        scope.broker.assertCurrent(scope, scope.root);
}
/** One in-process handoff to the installed companion; HTTP flags alone cannot create approvals. */
const handoffs = new Map();
function registerChatHandoff(method, params) {
    const scope = invocation.getStore();
    if (!scope)
        return undefined;
    const root = scope.broker.status().workspace;
    scope.broker.assertCurrent(scope, root);
    const id = (0, node_crypto_1.randomUUID)();
    const value = { method, params: JSON.parse(JSON.stringify(params)), scope, root, claimed: false, active: true };
    handoffs.set(id, value);
    return { id, dispose: () => { value.active = false; handoffs.delete(id); } };
}
function takeChatHandoff(id, method, params) {
    const value = handoffs.get(id);
    if (!value || value.claimed || value.method !== method || !(0, node_util_1.isDeepStrictEqual)(params, value.params))
        throw Error("MCP_CONFIRMATION_HANDOFF_INVALID");
    value.scope.broker.assertCurrent(value.scope, value.root);
    value.claimed = true;
    const assertCurrent = () => value.scope.broker.assertCurrent(value.scope, value.root);
    const assertOpen = () => { if (!value.active)
        throw Error("MCP_CONFIRMATION_HANDOFF_CLOSED"); assertCurrent(); };
    return { assertCurrent,
        request: (prompt) => { assertOpen(); return value.scope.broker.request(value.scope, prompt); },
        run: (work) => { assertOpen(); return invocation.run(value.scope, work); } };
}
function requestChatConfirmation(prompt) {
    const scope = invocation.getStore();
    return scope?.broker.request(scope, prompt);
}
