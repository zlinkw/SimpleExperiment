"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectMcpOperations = void 0;
const node_crypto_1 = require("node:crypto");
const ToolResults_1 = require("./ToolResults");
/** Stores receipt metadata in the host's existing operation log; query payloads stay in memory. */
class ProjectMcpOperations {
    ports;
    results = new Map();
    active = new Map();
    constructor(ports) {
        this.ports = ports;
    }
    async call(tool, args, context) {
        const root = this.ports.root(), gateway = this.ports.gateway();
        if (tool === "operation_get") {
            await gateway.authorize(tool, args);
            return this.status(args?.operationId);
        }
        if (!ToolResults_1.LONG_TOOLS.has(tool))
            return gateway.call(tool, args, context);
        if (context?.detachedSignal)
            context = { ...context, signal: context.detachedSignal };
        await gateway.authorize(tool, args);
        if (root !== this.ports.root())
            throw Error("MCP_WORKSPACE_CHANGED");
        const records = this.ports.records(), operationId = "mcp-" + (0, node_crypto_1.randomUUID)();
        const record = { operationId, type: "mcp-call", tool, status: "running", startedAt: new Date().toISOString(),
            requestScope: "tool_request", receiptProvesExperimentCompletion: false };
        records[operationId] = record;
        this.active.set(operationId, root);
        this.ports.changed();
        void Promise.resolve().then(async () => {
            if (root !== this.ports.root())
                throw Error("MCP_WORKSPACE_CHANGED");
            const work = () => gateway.call(tool, args, context);
            return this.ports.confirmations ? this.ports.confirmations.run(operationId, tool, context?.signal, work, tool === "chat_confirmation_enable") : work();
        }).then(result => {
            this.results.set(operationId, { root, result: result ?? null });
            record.status = result && typeof result === "object" && result.ok === false ? "failed" : "succeeded";
            record.resultAvailable = true;
        }, error => {
            record.status = "failed";
            record.error = String(error.message || error);
            record.apiCode = error.apiCode;
            this.results.set(operationId, { root, result: { ok: false, error: record.error, code: error.apiCode, detail: error.apiData } });
        }).finally(() => {
            this.active.delete(operationId);
            record.finishedAt = new Date().toISOString();
            if (root !== this.ports.root())
                return;
            const current = this.ports.records();
            if (!current[operationId])
                return;
            // Host persistence can replace the dictionary and its rows while the request runs.
            current[operationId] = { ...current[operationId], ...record };
            this.ports.changed();
        });
        return { ok: true, operationId, status: "running", requestScope: "tool_request", receiptProvesExperimentCompletion: false,
            nextTool: "operation_get", nextArguments: { operationId } };
    }
    status(operationId) {
        if (typeof operationId !== "string" || !/^mcp-[a-f0-9-]+$/.test(operationId))
            throw Error("MCP_OPERATION_ID_REQUIRED");
        const record = this.ports.records()[operationId];
        if (!record || record.type !== "mcp-call")
            throw Error("MCP_OPERATION_NOT_FOUND");
        const value = this.results.get(operationId);
        if (value && value.root !== this.ports.root())
            throw Error("MCP_WORKSPACE_CHANGED");
        return { ...this.view(record), ...(value ? { result: value.result } : {}) };
    }
    view(record) {
        const value = this.results.get(record.operationId);
        const available = !!value && value.root === this.ports.root();
        const active = this.active.get(record.operationId) === this.ports.root();
        const interrupted = record.status === "running" && !active && !available;
        const result = available ? value.result : undefined;
        const businessStatus = result && typeof result === "object" && typeof result.status === "string" ? result.status : undefined;
        const explanation = interrupted ? "本窗口已无法继续观察原请求，实际结果未知；不会自动重发。"
            : active ? "本窗口正在处理工具请求，不能据此判断实验完成。"
                : available ? `工具请求已结束${businessStatus ? `；业务状态：${businessStatus}` : ""}，实验状态仍需单独查询。`
                    : "工具请求已结束，但完整结果在本窗口不可用；请查询原业务状态。";
        return { ...record, status: interrupted ? "unknown" : record.status,
            observation: interrupted ? "interrupted" : active ? "active" : "finished",
            resultAvailable: available, resultAvailability: available ? "available" : active ? "pending" : "unavailable",
            message: [record.message, explanation].filter(Boolean).join(" "),
            ...(businessStatus ? { businessStatus } : {}),
            ...(this.ports.confirmations ? { confirmations: this.ports.confirmations.status(record.operationId).pending } : {}) };
    }
}
exports.ProjectMcpOperations = ProjectMcpOperations;
