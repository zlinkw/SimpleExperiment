"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectMcpOperations = void 0;
const node_crypto_1 = require("node:crypto");
const UiCommandCancelled_1 = require("../core/UiCommandCancelled");
const ToolResults_1 = require("./ToolResults");
/** Stores receipt metadata in the host's existing operation log; query payloads stay in memory. */
class ProjectMcpOperations {
    ports;
    results = new Map();
    active = new Map();
    validations = new Map();
    constructor(ports) {
        this.ports = ports;
    }
    async call(tool, args, context) {
        const root = this.ports.root(), gateway = this.ports.gateway();
        if (tool === "operation_get") {
            await gateway.authorize(tool, args);
            if (root !== this.ports.root())
                throw Error("MCP_WORKSPACE_CHANGED");
            return this.readStatus(args?.operationId);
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
        // A client may lose the host as soon as it receives the ID, including at
        // the first native prompt. Save the receipt before starting any side effect.
        try {
            this.ports.changed();
            await this.ports.flushReceipts?.();
            if (root !== this.ports.root())
                throw Error("MCP_WORKSPACE_CHANGED");
            if (!this.ports.records()[operationId])
                throw Error("MCP_RECEIPT_NOT_SAVED");
        }
        catch (error) {
            this.active.delete(operationId);
            if (root === this.ports.root() && this.ports.records()[operationId]) {
                this.ports.records()[operationId] = { ...record, status: "failed", finishedAt: new Date().toISOString(),
                    error: error instanceof Error ? error.message : String(error), message: "未能保存请求回执，未执行操作。" };
                this.ports.changed();
            }
            throw error;
        }
        void Promise.resolve().then(async () => {
            if (root !== this.ports.root())
                throw Error("MCP_WORKSPACE_CHANGED");
            const invocation = tool === "plan_validate" ? { ...context, reportPlanValidationProgress: (event) => {
                    if (this.active.get(operationId) === root && this.ports.root() === root)
                        this.observePlanValidation(operationId, event);
                } } : context;
            const work = () => gateway.call(tool, args, invocation);
            return this.ports.confirmations ? this.ports.confirmations.run(operationId, tool, context?.signal, work, tool === "chat_confirmation_enable") : work();
        }).then(result => {
            this.results.set(operationId, { root, result: result ?? null });
            const outcome = result;
            record.status = outcome?.ok !== false ? "succeeded"
                : outcome.cancelled === true && outcome.status === "cancelled" ? "cancelled" : "failed";
            record.resultAvailable = true;
        }, error => {
            if (error instanceof UiCommandCancelled_1.UiCommandCancelled) {
                record.status = "cancelled";
                record.message = error.message;
                record.apiCode = error.code;
                this.results.set(operationId, { root, result: { ok: false, status: "cancelled", code: error.code, message: error.message } });
                return;
            }
            record.status = "failed";
            record.error = String(error.message || error);
            record.apiCode = error.apiCode;
            this.results.set(operationId, { root, result: { ok: false, error: record.error, code: error.apiCode, detail: error.apiData } });
        }).finally(() => {
            this.active.delete(operationId);
            this.validations.delete(operationId);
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
    observePlanValidation(id, event) {
        const stage = event.stage;
        const progress = this.validations.get(id) ?? { stage: "preparing_code", updatedAt: "", reads: new Map() };
        if (progress.stage === "validating_structure")
            return;
        if (stage === "preparing_code" || stage === "validating_structure") {
            if (stage === "validating_structure")
                progress.reads.clear();
            progress.stage = stage;
        }
        else if ("workerId" in event) {
            const { workerId, operationId, operationInstanceId } = event;
            if (!workerId || !operationId || !operationInstanceId)
                return;
            const current = progress.reads.get(workerId);
            if (stage === "managed_manifest_finished") {
                if (!current || current.operationId !== operationId || current.operationInstanceId !== operationInstanceId)
                    return;
                progress.reads.delete(workerId);
            }
            else if (event.stalled) {
                if (!current || current.operationId !== operationId || current.operationInstanceId !== operationInstanceId || current.observation === "stalled")
                    return;
                progress.reads.set(workerId, { ...current, observation: "stalled" });
            }
            else {
                progress.reads.set(workerId, { workerId, operationId, operationInstanceId, observation: "waiting" });
            }
        }
        progress.updatedAt = new Date().toISOString();
        this.validations.set(id, progress);
    }
    async readStatus(operationId) {
        const root = this.ports.root(), view = this.status(operationId);
        // The caller may close the host as soon as it sees a terminal receipt.
        // Persist only the operation metadata, never the in-memory result payload.
        if (view.observation === "finished" && view.resultAvailable) {
            await this.ports.flushReceipts?.();
            if (root !== this.ports.root())
                throw Error("MCP_WORKSPACE_CHANGED");
        }
        return view;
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
        const validation = active && record.tool === "plan_validate" ? this.validations.get(record.operationId) : undefined;
        const planValidationProgress = validation && { stage: validation.reads.size ? "reading_managed_manifest" : validation.stage,
            updatedAt: validation.updatedAt, manifestReads: [...validation.reads.values()].map(row => ({ ...row })) };
        const result = available ? value.result : undefined;
        const businessStatus = result && typeof result === "object" && typeof result.status === "string" ? result.status : undefined;
        const pending = this.ports.confirmations?.status(record.operationId).pending;
        const explanation = pending?.length ? "等待本人审核。请在 MCP 客户端核对 confirmations，并用 chat_confirmation_respond 打开本次表单。"
            : interrupted ? "本窗口已无法继续观察原请求，实际结果未知；不会自动重发。"
                : planValidationProgress?.manifestReads.some(row => row.observation === "stalled")
                    ? "PLAN 校验正在等待停滞的 SimpleSFTP 受管代码清单读取；原请求尚未结束，未进入结构校验，不要重新提交。"
                    : active ? "本窗口正在处理工具请求，不能据此判断实验完成。"
                        : available ? `工具请求已结束${businessStatus ? `；业务状态：${businessStatus}` : ""}，实验状态仍需单独查询。`
                            : "工具请求已结束，但完整结果在本窗口不可用；请查询原业务状态。";
        return { ...record, status: interrupted ? "unknown" : record.status,
            observation: interrupted ? "interrupted" : active ? "active" : "finished",
            resultAvailable: available, resultAvailability: available ? "available" : active ? "pending" : "unavailable",
            message: [record.message, explanation].filter(Boolean).join(" "),
            ...(planValidationProgress ? { planValidationProgress } : {}),
            ...(businessStatus ? { businessStatus } : {}),
            ...(pending ? { confirmations: pending } : {}) };
    }
}
exports.ProjectMcpOperations = ProjectMcpOperations;
