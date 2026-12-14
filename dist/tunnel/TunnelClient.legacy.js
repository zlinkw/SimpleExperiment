"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpTunnelClient = exports.tunnelActions = void 0;
const RequestBudget_1 = require("./RequestBudget");
const GpuProcessFields_1 = require("./GpuProcessFields");
const TunnelGateway_1 = require("./TunnelGateway");
const ProgressInactivity_1 = require("../core/ProgressInactivity");
const BoundedResponse_1 = require("./BoundedResponse");
const node_crypto_1 = require("node:crypto");
const PlanCodeScopeOperation_1 = require("../features/PlanCodeScopeOperation");
exports.tunnelActions = [
    "run-plan", "stop-experiment", "retry-experiment", "reproduce-plan", "validate-plan", "dry-run-plan",
    "stop-scheduler-operation",
    "preflight-worker-task",
    "archive-artifacts", "archive-plan-copy", "exclude-results", "sync-artifacts", "complete-three-way", "delete-artifacts", "reconcile-deletions",
    "parse-results", "save-result-policy", "refresh-results", "self-check", "rescan-results",
    "deploy-runtime", "restart-agent", "create-debug-bundle", "create-offline-bundle", "cancel-operation",
    "start-worker-task", "register-code-sync-proof", "stop-worker-task", "retry-worker-task", "delete-worker-artifacts", "archive-worker-artifacts", "finalize-worker-operation",
    "rebuild-distributed-results",
    "configure-gpu-quota",
    "start-tensorboard", "stop-tensorboard", "get-tensorboard-status",
    "preview-cache-cleanup", "delete-cache-candidates", "delete-confirmed-cache-candidates", "check-confirmed-cache-candidates", "query-confirmed-cache-cleanup",
];
const getPurposeByPath = new Map([
    ["/api/health", "health"],
    ["/api/snapshot", "snapshot"],
    ["/api/gpu", "snapshot"],
    ["/api/scheduler", "snapshot"],
    ["/api/traces", "snapshot"],
    ["/api/live-output", "live_output"],
    ["/api/results/summary", "snapshot"],
    ["/api/diagnostics", "diagnostics"],
    ["/api/audit/tail", "diagnostics"],
    ["/api/runtime/evidence", "manual_refresh"],
]);
const actionPurpose = {
    "configure-gpu-quota": "manual_refresh",
    "validate-plan": "run_plan",
    "preflight-worker-task": "manual_refresh",
    "dry-run-plan": "run_plan",
    "run-plan": "run_plan",
    "start-worker-task": "job_dispatch",
    "register-code-sync-proof": "job_dispatch",
    "retry-worker-task": "run_plan",
    "rebuild-distributed-results": "parse_results",
    "stop-scheduler-operation": "stop",
    "stop-experiment": "stop",
    "retry-experiment": "run_plan",
    "reproduce-plan": "run_plan",
    "parse-results": "parse_results",
    "save-result-policy": "manual_refresh",
    "refresh-results": "manual_refresh",
    "archive-artifacts": "manual_refresh",
    "sync-artifacts": "manual_refresh",
    "complete-three-way": "manual_refresh",
    "delete-artifacts": "manual_refresh",
    "reconcile-deletions": "manual_refresh",
    "self-check": "diagnostics",
    "start-tensorboard": "run_plan",
    "stop-tensorboard": "stop",
    "get-tensorboard-status": "manual_refresh",
    "create-debug-bundle": "diagnostics",
    "rescan-results": "manual_refresh",
};
function callerAbortError(signal) {
    if (signal?.reason instanceof Error)
        return signal.reason;
    const error = new Error("Request cancelled because no caller still needs the result.");
    error.name = "AbortError";
    return error;
}
class HttpTunnelClient {
    endpoint;
    budget;
    lowTrafficMode = false;
    setLowTrafficMode(enabled) { this.lowTrafficMode = enabled === true; }
    snapshotPromise;
    sourceOperations = new Map();
    reads = new Map();
    constructor(endpoint, budget) {
        this.endpoint = endpoint;
        this.budget = budget;
        (0, TunnelGateway_1.assertLocalhost)(endpoint.localHost);
    }
    getHealth(options = {}) {
        return this.requestJson("/api/health", "health", undefined, {
            method: "GET",
            userInitiated: options.userInitiated, signal: options.signal,
        });
    }
    getSnapshot(options = {}) {
        if (options.manual || options.signal) {
            return this.requestJson("/api/snapshot", options.manual ? "manual_refresh" : "snapshot", undefined, {
                method: "GET",
                userInitiated: options.manual,
                signal: options.signal,
            });
        }
        if (!this.snapshotPromise) {
            this.snapshotPromise = this.requestJson("/api/snapshot", "snapshot", undefined, { method: "GET" })
                .finally(() => {
                this.snapshotPromise = undefined;
            });
        }
        return this.snapshotPromise;
    }
    getGpu(options = {}) {
        return options.dispatch
            ? this.requestJson("/api/gpu", "job_dispatch", undefined, { method: "GET" })
            : this.getPath("/api/gpu");
    }
    getGpuHistory(query = {}) {
        const params = new URLSearchParams();
        if (query.serverId)
            params.set("serverId", query.serverId);
        if (query.gpuId)
            params.set("gpuId", query.gpuId);
        if (query.start !== undefined)
            params.set("start", String(query.start));
        if (query.end !== undefined)
            params.set("end", String(query.end));
        if (query.maxPoints !== undefined)
            params.set("maxPoints", String(Math.max(1, Math.min(864, Math.trunc(query.maxPoints) || 1))));
        if (query.batch !== undefined)
            params.set("batch", query.batch ? "1" : "0");
        if (query.bucketSeconds !== undefined)
            params.set("bucketSeconds", String(Math.max(1, Math.trunc(query.bucketSeconds) || 60)));
        if (query.retentionHours !== undefined)
            params.set("retentionHours", String(Math.max(1, Math.trunc(query.retentionHours) || 72)));
        const suffix = params.size ? `?${params.toString()}` : "";
        return this.requestJson(`/api/gpu/history${suffix}`, "gpu_history", undefined, {
            method: "GET",
            userInitiated: false,
        });
    }
    getScheduler() {
        return this.getPath("/api/scheduler");
    }
    getTraces() {
        return this.getPath("/api/traces");
    }
    getLiveOutput(runKey, since = 0, options = {}) {
        const params = new URLSearchParams({ runKey, since: String(Math.max(0, since)) });
        if (options.resume)
            params.set("resume", "1");
        if (options.until !== undefined)
            params.set("until", String(options.until));
        return this.requestJson(`/api/live-output?${params.toString()}`, "live_output", undefined, {
            method: "GET",
            userInitiated: options.userInitiated,
            signal: options.signal,
        });
    }
    getResultsSummary(planFile = "", options = {}) {
        const path = "/api/results/summary" + (planFile ? "?planFile=" + encodeURIComponent(planFile) : "");
        return this.requestJson(path, options.userInitiated ? "manual_refresh" : "snapshot", undefined, {
            method: "GET",
            userInitiated: options.userInitiated,
            signal: options.signal,
        });
    }
    getDiagnostics() {
        return this.getPath("/api/diagnostics");
    }
    getAuditTail() {
        return this.getPath("/api/audit/tail");
    }
    getOperation(operationId, options = {}) {
        const id = String(operationId || "").trim();
        if (!id)
            throw new Error("operationId is required.");
        return this.requestJson(`/api/operations/${encodeURIComponent(id)}`, "operation_status", undefined, {
            method: "GET",
            userInitiated: true, signal: options.signal,
        });
    }
    getPlanCodeScope(query, options = {}) {
        options.signal?.throwIfAborted();
        if (!query || typeof query !== "object" || Array.isArray(query))
            throw Error("PLAN_SOURCE_QUERY_INVALID");
        const key = JSON.stringify(query), frozen = JSON.parse(key);
        let record = this.sourceOperations.get(key);
        if (!record) {
            const operationId = "plan-source-" + (0, node_crypto_1.randomUUID)();
            const submitted = this.requestJson("/api/code-sync/plan-scope", "manual_refresh", { ...frozen, operationId }, { method: "POST", userInitiated: true, signal: options.signal, timeoutMs: 20000 });
            record = { operationId, submitted };
            this.sourceOperations.set(key, record);
        }
        const current = record;
        return (0, PlanCodeScopeOperation_1.waitForPlanCodeScopeOperation)({ operationId: current.operationId, query: frozen, signal: options.signal,
            submit: () => current.submitted,
            observe: () => this.requestJson(`/api/operations/${encodeURIComponent(current.operationId)}`, "operation_status", undefined, { method: "GET", userInitiated: true, signal: options.signal, timeoutMs: 20000 }),
            terminal: () => { if (this.sourceOperations.get(key) === current)
                this.sourceOperations.delete(key); } });
    }
    getSyncScopeIndex(query, options = {}) {
        return this.requestJson("/api/sync-scope/index", "manual_refresh", query, { method: "POST", userInitiated: true, signal: options.signal, timeoutMs: 5000 });
    }
    getWorkerTasks(options = {}) {
        const ids = [...new Set(options.retiredCommandIds || [])].sort();
        if (ids.length > 500 || ids.some(id => !/^[A-Za-z0-9._:-]{1,128}$/.test(id)))
            throw new Error("INVALID_RETIRED_COMMAND_SELECTION");
        if (options.executionOnly || options.selectedOnly || options.diagnosticsOnly || options.declarationOnly || options.queries?.length || options.declarations || options.discovery)
            return this.requestJson(options.diagnosticsOnly ? "/api/worker/tasks/diagnostics" : "/api/worker/tasks/query", options.diagnosticsOnly ? "task_diagnostics" : options.executionOnly ? "job_reconcile" : "manual_refresh", { queries: options.queries || [], executionOnly: options.executionOnly, ...(options.fenceQueryId ? { fenceQueryId: options.fenceQueryId } : {}), selectedOnly: options.selectedOnly, observationOnly: options.observationOnly, diagnosticsOnly: options.diagnosticsOnly, ...(options.observationOnly ? { compact: true } : {}), declarationOnly: options.declarationOnly, declarations: options.declarations, discovery: options.discovery, retiredCommandIds: ids }, { method: "POST", userInitiated: true, signal: options.signal });
        const params = new URLSearchParams();
        if (ids.length)
            params.set("retiredCommandIds", ids.join(","));
        if (options.queries?.length)
            params.set("queries", JSON.stringify(options.queries));
        if (options.discovery)
            params.set("discovery", JSON.stringify(options.discovery));
        const query = params.size ? "?" + params.toString() : "";
        return this.requestJson("/api/worker/tasks" + query, "manual_refresh", undefined, {
            method: "GET",
            userInitiated: true,
            signal: options.signal,
        });
    }
    getRunEvidence(params = {}) {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
            const text = String(value || "").trim();
            if (text)
                query.set(key, text);
        }
        return this.requestJson(`/api/runtime/evidence?${query.toString()}`, "manual_refresh", undefined, {
            method: "GET",
            userInitiated: true,
        });
    }
    async postAction(action, body, options = {}) {
        if (!exports.tunnelActions.includes(action)) {
            throw new Error(`Unknown tunnel action: ${action}`);
        }
        if (!body || typeof body !== "object" || !("opId" in body) || !String(body.opId || "").trim()) {
            throw new Error("Tunnel action requires opId.");
        }
        return this.requestJson(`/api/actions/${action}`, actionPurpose[action] || "manual_refresh", body, {
            method: "POST",
            userInitiated: true,
            timeoutMs: action === "rebuild-distributed-results" ? 330_000 : undefined,
            signal: options.signal,
        });
    }
    postAvailabilityBatch(body) {
        return this.requestJson("/api/worker/availability/batch", "manual_refresh", body, {
            method: "POST",
            userInitiated: false,
        });
    }
    async openEventStream() {
        throw new RequestBudget_1.RequestBudgetDeniedError("events", { allowed: false, reason: "offline" });
    }
    getPath(path) {
        const purpose = getPurposeByPath.get(path.split("?", 1)[0]);
        if (!purpose)
            throw new Error(`API path not allowed: ${path}`);
        return this.requestJson(path, purpose, undefined, { method: "GET" });
    }
    async requestJson(apiPath, purpose, body, options) {
        if (options.method === "GET" || options.method === "POST" && ["/api/worker/tasks/query", "/api/worker/tasks/diagnostics", "/api/code-sync/plan-scope"].includes(apiPath))
            return this.subscribeRead(apiPath, purpose, body, options);
        return this.executeRequestJson(apiPath, purpose, body, options);
    }
    subscribeRead(apiPath, purpose, body, options) {
        if (options.signal?.aborted)
            return Promise.reject(callerAbortError(options.signal));
        const readKey = `${purpose}\0${options.userInitiated === true ? "user" : "background"}\0${apiPath}\0${options.method === "POST" ? JSON.stringify(body) : ""}`;
        let shared = this.reads.get(readKey);
        if (shared) {
            this.budget.noteCoalescedRequest();
        }
        else {
            const controller = new AbortController();
            const created = { promise: Promise.resolve(undefined), controller, subscribers: 0, settled: false };
            created.promise = Promise.resolve().then(() => this.executeRequestJson(apiPath, purpose, body, {
                ...options, signal: controller.signal,
            })).finally(() => {
                created.settled = true;
                if (this.reads.get(readKey) === created)
                    this.reads.delete(readKey);
            });
            shared = created;
            this.reads.set(readKey, created);
        }
        shared.subscribers += 1;
        return new Promise((resolve, reject) => {
            let finished = false;
            const detach = () => {
                options.signal?.removeEventListener("abort", onAbort);
                shared.subscribers = Math.max(0, shared.subscribers - 1);
                if (!shared.settled && shared.subscribers === 0)
                    shared.controller.abort(options.signal?.reason);
            };
            const onAbort = () => {
                if (finished)
                    return;
                finished = true;
                detach();
                reject(callerAbortError(options.signal));
            };
            if (options.signal)
                options.signal.addEventListener("abort", onAbort, { once: true });
            shared.promise.then((value) => {
                if (finished)
                    return;
                finished = true;
                detach();
                resolve(value);
            }, (error) => {
                if (finished)
                    return;
                finished = true;
                detach();
                reject(error);
            });
        });
    }
    async executeRequestJson(apiPath, purpose, body, options) {
        if (!apiPath.startsWith("/api/"))
            throw new Error("Only Hub Agent API paths are allowed.");
        const route = apiPath.split("?")[0];
        const projectScoped = (options.method === "GET" || ["/api/worker/tasks/query", "/api/worker/tasks/diagnostics", "/api/sync-scope/index", "/api/code-sync/plan-scope"].includes(route))
            && !["/api/health", "/api/version", "/api/capabilities", "/api/openapi.json", "/api/gpu", "/api/gpu/history", "/api/worker/availability"].includes(route)
            && !route.startsWith("/api/tmux/");
        if (projectScoped && this.endpoint.resourceProjectRoot) {
            // A shared tunnel can now serve another project's Agent without replacing
            // this client. Never turn that Agent's missing files into counter-evidence.
            const health = await this.getHealth({ userInitiated: options.userInitiated, signal: options.signal });
            const actual = String(health.projectRoot || "").replace(/\/+$/, "");
            const expected = this.endpoint.resourceProjectRoot.replace(/\/+$/, "");
            if (!actual || actual !== expected)
                throw new Error(`AGENT_PROJECT_MISMATCH: 当前 Agent 项目 ${health.projectRoot || "未报告"}；本项目需要 ${this.endpoint.resourceProjectRoot}。未发送项目请求。`);
            options.signal?.throwIfAborted();
        }
        const base = (0, TunnelGateway_1.localBaseUrl)(this.endpoint);
        const requestedAt = new Date().toISOString();
        return this.budget.run(purpose, async () => {
            const networkStartedAt = new Date().toISOString();
            const lowTraffic = this.lowTrafficMode;
            const controller = new AbortController();
            const configuredTimeoutMs = Number(options.timeoutMs ?? this.endpoint.timeoutMs ?? 30_000);
            const timeoutMs = Number.isFinite(configuredTimeoutMs) ? Math.max(1, configuredTimeoutMs) : 30_000;
            const timeoutText = timeoutMs % 1000 === 0 ? `${timeoutMs / 1000} 秒` : `${timeoutMs} 毫秒`;
            const inactivity = new ProgressInactivity_1.ProgressInactivity(timeoutMs, () => controller.abort(new Error(`${timeoutText}无有效响应，执行结果待确认。实时连接会自动重试；请刷新运行状态核对，勿重复执行。`)));
            const abortFromCaller = () => controller.abort(options.signal?.reason);
            if (options.signal) {
                if (options.signal.aborted)
                    abortFromCaller();
                else
                    options.signal.addEventListener("abort", abortFromCaller, { once: true });
            }
            try {
                const response = await fetch(`${base}${apiPath}`, {
                    method: options.method,
                    signal: controller.signal,
                    headers: this.headers(body !== undefined),
                    body: body === undefined ? undefined : JSON.stringify(body),
                });
                const text = await (0, BoundedResponse_1.readBoundedResponseText)(response, received => inactivity.update({ processedBytes: received }));
                if (!response.ok) {
                    let detail = text;
                    try {
                        const failure = JSON.parse(text);
                        const message = failure?.message || failure?.error?.message || failure?.error;
                        if (typeof message === "string" && message.trim())
                            detail = message;
                    }
                    catch { /* Keep a bounded plain-text reason for non-JSON responses. */ }
                    throw Object.assign(new Error(`Worker Agent HTTP ${response.status}: ${detail.slice(0, 2000)}`), { httpStatus: response.status });
                }
                if (!text.trim())
                    return {};
                const value = JSON.parse(text);
                if (apiPath.startsWith("/api/worker/tasks") && value && typeof value === "object")
                    value.localQueryTiming = { requestedAt, networkStartedAt, receivedAt: new Date().toISOString(),
                        requestBytes: body === undefined ? 0 : Buffer.byteLength(JSON.stringify(body), "utf8"), responseBytes: Buffer.byteLength(text, "utf8"),
                        ...(lowTraffic ? { wireResponseBytes: Number(response.headers.get("content-length")) || Buffer.byteLength(text, "utf8"),
                            contentEncoding: response.headers.get("content-encoding") || "identity" } : {}) };
                return value;
            }
            finally {
                inactivity.dispose();
                options.signal?.removeEventListener("abort", abortFromCaller);
            }
        }, { userInitiated: options.userInitiated, signal: options.signal });
    }
    headers(hasBody) {
        const headers = { Accept: "application/json", "X-Simple-Gpu-Fields": (0, GpuProcessFields_1.gpuProcessHeader)() };
        if (this.lowTrafficMode) {
            headers["X-Simple-Low-Traffic"] = "1";
            headers["Accept-Encoding"] = "gzip";
        }
        if (hasBody)
            headers["Content-Type"] = "application/json";
        if (this.endpoint.token)
            headers["X-Simple-Agent-Token"] = this.endpoint.token;
        if (this.endpoint.resourceProjectRoot)
            headers["X-Simple-Project-Root"] = encodeURIComponent(this.endpoint.resourceProjectRoot);
        return headers;
    }
}
exports.HttpTunnelClient = HttpTunnelClient;
