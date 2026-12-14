"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MultiEndpointRealtimeClient = void 0;
exports.createBudget = createBudget;
exports.mergeRealtimeStates = mergeRealtimeStates;
exports.mergeClusterSnapshots = mergeClusterSnapshots;
exports.mergeWorkerResultsSummaries = mergeWorkerResultsSummaries;
const RequestBudget_1 = require("./RequestBudget");
const RealtimeTunnelClient_1 = require("./RealtimeTunnelClient");
const RealtimeEventReducer_1 = require("./RealtimeEventReducer");
const AuthorityMergePolicy_1 = require("./AuthorityMergePolicy");
const WorkerTelemetryApi_1 = require("./WorkerTelemetryApi");
class MultiEndpointRealtimeClient {
    policy;
    onState;
    endpoints;
    endpointById;
    clients = new Map();
    dispatchGpuReads = new Map();
    budgets = new Map();
    requestBudgetCoordinator;
    mergedState = (0, RealtimeEventReducer_1.createRealtimeState)();
    liveOutputGeneration = 0;
    protectedLogKeys = [];
    diagnosticsEndpointSources = [];
    diagnosticsCache;
    constructor(endpoints, budgetFactory, policy = RealtimeTunnelClient_1.defaultRealtimeRefreshPolicy, onState = () => undefined) {
        this.policy = policy;
        this.onState = onState;
        this.endpoints = endpoints.filter(endpoint => endpoint.role === "worker").map((endpoint) => ({ ...endpoint }));
        this.endpointById = new Map(this.endpoints.map((endpoint) => [endpoint.id, endpoint]));
        let sharedCoordinator;
        for (const endpoint of this.endpoints) {
            const budget = budgetFactory(endpoint);
            if (!sharedCoordinator)
                sharedCoordinator = budget.createCoordinator();
            budget.attachCoordinator(sharedCoordinator, endpoint.id);
            this.budgets.set(endpoint.id, budget);
            // One policy object is commonly shared by every endpoint: hand each client its own copy so a
            // later change on one endpoint can never be seen as an already-applied value by another.
            this.clients.set(endpoint.id, new RealtimeTunnelClient_1.RealtimeTunnelClient(endpoint, budget, { ...policy }, (state) => {
                this.mergedState = mergeRealtimeStates(this.endpointStates(endpoint.id, state), this.endpoints, this.protectedLogKeys, this.endpointById);
                this.onState(this.mergedState);
            }));
        }
        this.requestBudgetCoordinator = sharedCoordinator || new RequestBudget_1.RequestBudgetCoordinator();
    }
    async connect(_sinceSeq, options = {}) {
        await mapLimitAllSettled([...this.clients.values()], 8, (client) => client.connect(client.currentState().lastSeq, options));
        this.updateMergedState();
    }
    async disconnect(reason = "manual") {
        this.liveOutputGeneration++;
        await mapLimitAllSettled([...this.clients.values()], 8, (client) => client.disconnect(reason));
        this.updateMergedState();
    }
    pauseAll() {
        for (const budget of this.budgets.values())
            budget.pauseAll();
    }
    resume() {
        for (const budget of this.budgets.values())
            budget.resume();
    }
    async refreshGpuSubscription() {
        await Promise.all([...this.clients.values()].map(client => client.refreshGpuSubscription()));
    }
    async reconnect(reason = "reconnect") {
        const clients = [...this.clients.values()].filter(client => client.diagnostics().requiresManualReconnect || ["disconnected", "paused"].includes(client.diagnostics().streamStatus));
        await mapLimitAllSettled(clients, 8, (client) => client.reconnect(reason));
        this.updateMergedState();
    }
    /** Low-traffic mode: forward the cadence change to each endpoint client without reconnecting. */
    updateRefreshPolicy(policy) {
        for (const client of this.clients.values())
            client.updateRefreshPolicy(policy);
    }
    async getSnapshot() {
        const entries = await mapLimitAllSettled(this.endpoints, 8, async (endpoint) => {
            const snapshot = await this.clients.get(endpoint.id)?.getSnapshot();
            return snapshot ? { endpoint, snapshot } : undefined;
        });
        const snapshots = entries
            .filter((entry) => entry.status === "fulfilled")
            .map((entry) => entry.value)
            .filter((entry) => Boolean(entry));
        const snapshot = mergeClusterSnapshots(snapshots);
        this.updateMergedState(snapshot);
        return snapshot;
    }
    async getGpu(options = {}) {
        const entries = options.dispatch ? await this.readDispatchGpu() : await Promise.allSettled(this.endpoints.map(async (endpoint) => {
            const value = await this.clients.get(endpoint.id)?.getGpu(options);
            return { endpoint, value };
        }));
        const fulfilled = entries.filter((entry) => entry.status === "fulfilled");
        if (!fulfilled.length) {
            if (options.dispatch && !entries.length)
                return {};
            const rejected = entries.find((entry) => entry.status === "rejected");
            throw rejected?.reason || new Error("No realtime endpoint returned GPU state.");
        }
        const gpu = fulfilled.reduce((out, entry) => Object.assign(out, apiGpu(entry.value.value, entry.value.endpoint)), {});
        // HTTP reads update each endpoint's authoritative cache. Re-merge that
        // cache so another heartbeat cannot restore pre-refresh GPU rows.
        this.updateMergedState();
        return gpu;
    }
    async getGpuForWorker(workerId) {
        const endpoint = this.endpointById.get(workerId);
        if (!endpoint)
            throw new Error(`未知或未启用 Worker：${workerId}`);
        const value = await this.clients.get(endpoint.id).getGpu();
        this.updateMergedState();
        return value;
    }
    async getGpuHistoryForWorker(workerId, query) {
        const endpoint = this.endpointById.get(workerId);
        if (!endpoint)
            throw new Error(`未知或未启用 Worker：${workerId}`);
        return this.clients.get(endpoint.id).getGpuHistory({ ...query, serverId: endpoint.id });
    }
    async readDispatchGpu() {
        const completed = new Map();
        const reads = this.endpoints.map(endpoint => {
            const client = this.clients.get(endpoint.id);
            let read = this.dispatchGpuReads.get(endpoint.id);
            if (!read || read.client !== client || read.generation !== client.progressGeneration
                || read.settledAt && Date.now() - read.settledAt > 1000) {
                read = { client, generation: client.progressGeneration,
                    promise: Promise.resolve().then(() => client.getGpu({ dispatch: true })).then(value => ({ status: "fulfilled", value: { endpoint, value } }), reason => ({ status: "rejected", reason })).then(result => { read.settledAt = Date.now(); return result; }) };
                this.dispatchGpuReads.set(endpoint.id, read);
            }
            return { endpoint, read };
        });
        let timer;
        try {
            await Promise.race([Promise.all(reads.map(async ({ endpoint, read }) => {
                    const result = await read.promise;
                    if (read.generation === read.client.progressGeneration)
                        completed.set(endpoint.id, result);
                })), new Promise(resolve => { timer = setTimeout(resolve, 350); })]);
        }
        finally {
            if (timer)
                clearTimeout(timer);
        }
        for (const { endpoint, read } of reads)
            if (completed.has(endpoint.id) && this.dispatchGpuReads.get(endpoint.id) === read)
                this.dispatchGpuReads.delete(endpoint.id);
        // A late read stays pending until one following round consumes it. Receipt
        // age is bounded above; a slow endpoint cannot starve faster Workers or
        // repeatedly restart its own completed request before any round uses it.
        return [...completed.values()];
    }
    async getGpuHistory(query = {}) {
        const serverId = String(query.serverId || "").trim();
        if (serverId) {
            const target = this.endpointForGpuHistory(serverId);
            if (target) {
                const client = this.clients.get(target.id);
                if (client) {
                    try {
                        return await client.getGpuHistory(query);
                    }
                    catch (error) {
                        throw error;
                    }
                }
            }
            // target 为空时：尝试在 enabled workers 中模糊匹配首个 worker 直连，不再直接 selectedWorkerClient() 抛 Hub not configured
            const lowerKey = serverId.toLowerCase();
            const enabled = this.endpoints;
            const fuzzyFallback = enabled.find((ep) => {
                if (ep.id === "hub")
                    return false;
                const anyEp = ep;
                const candidates = [
                    ep.id,
                    String(anyEp.workerId || anyEp.worker_id || ""),
                    String(ep.displayName || ""),
                    String(anyEp.sshConfigAlias || ""),
                ].map((s) => String(s || "").trim().toLowerCase()).filter(Boolean);
                return candidates.some((c) => c === lowerKey || c.includes(lowerKey) || lowerKey.includes(c));
            }) || enabled.find((ep) => ep.id !== "hub");
            if (fuzzyFallback) {
                const client = this.clients.get(fuzzyFallback.id);
                if (client) {
                    try {
                        return await client.getGpuHistory(query);
                    }
                    catch (error) {
                        throw error;
                    }
                }
            }
            throw new Error("Worker GPU历史未就绪，请检查隧道");
        }
        return this.getAggregatedGpuHistory(query);
    }
    endpointForGpuHistory(serverId) {
        const key = String(serverId || "").trim();
        if (!key)
            return undefined;
        const lowerKey = key.toLowerCase();
        // case-insensitive 与 workerId 归一：toLowerCase 比较，支持 displayName/sshConfigAlias 匹配
        const byId = this.endpointById.get(key) || this.endpointById.get(lowerKey) || [...this.endpointById.entries()].find(([k]) => String(k).toLowerCase() === lowerKey)?.[1];
        if (byId)
            return byId;
        for (const ep of this.endpoints) {
            const anyEp = ep;
            const workerId = String(anyEp.workerId || anyEp.worker_id || "").trim().toLowerCase();
            if (workerId && workerId === lowerKey)
                return ep;
            const displayName = String(ep.displayName || "").trim().toLowerCase();
            if (displayName && displayName === lowerKey)
                return ep;
            const alias = String(anyEp.sshConfigAlias || "").trim().toLowerCase();
            if (alias && alias === lowerKey)
                return ep;
            const idLower = String(ep.id || "").toLowerCase();
            if (idLower.includes(lowerKey) || lowerKey.includes(idLower))
                return ep;
            if (displayName && (displayName.includes(lowerKey) || lowerKey.includes(displayName)))
                return ep;
            if (alias && (alias.includes(lowerKey) || lowerKey.includes(alias)))
                return ep;
            if (workerId && (workerId.includes(lowerKey) || lowerKey.includes(workerId)))
                return ep;
        }
        return undefined;
    }
    async getAggregatedGpuHistory(query) {
        const enabled = this.endpoints;
        if (!enabled.length)
            throw new Error("No realtime endpoint configured for GPU history.");
        const results = await Promise.allSettled(enabled.map((ep) => this.clients.get(ep.id).getGpuHistory(query)));
        const fulfilled = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
        if (!fulfilled.length) {
            const rejected = results.find((r) => r.status === "rejected");
            throw rejected?.reason || new Error("No realtime endpoint returned GPU history.");
        }
        if (fulfilled.length === 1)
            return fulfilled[0];
        return mergeGpuHistoryResponses(fulfilled, query);
    }
    async getScheduler() {
        const entries = await Promise.allSettled([...this.clients.values()].map((client) => client.getScheduler()));
        const fulfilled = entries.filter((entry) => entry.status === "fulfilled");
        if (!fulfilled.length) {
            const rejected = entries.find((entry) => entry.status === "rejected");
            throw rejected?.reason || new Error("No realtime endpoint returned scheduler state.");
        }
        const schedulerStates = fulfilled.flatMap((entry) => apiRows(entry.value, "schedulerStates"));
        this.mergedState = { ...this.mergedState, schedulerStates, lastKnownGood: { ...(this.mergedState.lastKnownGood || {}), schedulerStates } };
        this.onState(this.mergedState);
        return schedulerStates;
    }
    async getTraces() {
        const entries = await Promise.allSettled([...this.clients.values()].map((client) => client.getTraces()));
        const fulfilled = entries.filter((entry) => entry.status === "fulfilled");
        if (!fulfilled.length) {
            const rejected = entries.find((entry) => entry.status === "rejected");
            throw rejected?.reason || new Error("No realtime endpoint returned traces.");
        }
        const experimentTraces = fulfilled.flatMap((entry) => apiRows(entry.value, "experimentTraces"));
        this.mergedState = { ...this.mergedState, experimentTraces, lastKnownGood: { ...(this.mergedState.lastKnownGood || {}), experimentTraces } };
        this.onState(this.mergedState);
        return experimentTraces;
    }
    async getResultsSummary(planFile = "", options = {}) {
        const workerEndpoints = this.endpoints.filter((endpoint) => endpoint.role === "worker");
        const entries = await Promise.allSettled(workerEndpoints.map(async (endpoint) => ({
            workerId: endpoint.id,
            summary: await this.clients.get(endpoint.id)?.getResultsSummary(planFile, options),
        })));
        const fulfilled = entries
            .filter((entry) => entry.status === "fulfilled")
            .map((entry) => entry.value);
        if (!fulfilled.length) {
            const rejected = entries.find((entry) => entry.status === "rejected");
            throw rejected?.reason || new Error("No Worker endpoint returned a results summary.");
        }
        const merged = mergeWorkerResultsSummaries(fulfilled, planFile, workerEndpoints.map((endpoint) => endpoint.id));
        if (!Array.isArray(merged.availableWorkerIds) || !merged.availableWorkerIds.length) {
            throw new Error("No Worker endpoint returned a valid results summary for the selected Plan.");
        }
        return merged;
    }
    async getDiagnostics() {
        return this.getAggregatedDiagnostics();
    }
    async getAggregatedDiagnostics() {
        const targets = this.aggregationTargets();
        if (!targets.length)
            throw new Error("No realtime endpoint configured for diagnostics.");
        const results = await Promise.allSettled(targets.map((ep) => this.clients.get(ep.id).getDiagnostics()));
        const fulfilled = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
        if (!fulfilled.length) {
            const rejected = results.find((r) => r.status === "rejected");
            throw rejected?.reason || new Error("No realtime endpoint returned diagnostics.");
        }
        if (fulfilled.length === 1)
            return fulfilled[0];
        return this.mergeGenericResponses(fulfilled);
    }
    async getAuditTail() {
        return this.getAggregatedAuditTail();
    }
    async getAggregatedAuditTail() {
        const targets = this.aggregationTargets();
        if (!targets.length)
            throw new Error("No realtime endpoint configured for audit tail.");
        const results = await Promise.allSettled(targets.map((ep) => this.clients.get(ep.id).getAuditTail()));
        const fulfilled = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
        if (!fulfilled.length) {
            const rejected = results.find((r) => r.status === "rejected");
            throw rejected?.reason || new Error("No realtime endpoint returned audit tail.");
        }
        if (fulfilled.length === 1)
            return fulfilled[0];
        return this.mergeGenericResponses(fulfilled);
    }
    async getOperation(operationId) {
        return this.getAggregatedOperation(operationId);
    }
    async getAggregatedOperation(operationId) {
        const id = String(operationId || "").trim();
        if (!id)
            throw new Error("operationId is required.");
        const targets = this.aggregationTargets();
        if (!targets.length)
            throw new Error("No realtime endpoint configured for operation.");
        const results = await Promise.allSettled(targets.map((ep) => this.clients.get(ep.id).getOperation(id)));
        const fulfilled = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
        if (fulfilled.length)
            return fulfilled[0];
        const rejected = results.find((r) => r.status === "rejected");
        throw rejected?.reason || new Error("No realtime endpoint returned operation.");
    }
    async getWorkerOperation(workerId, operationId, options = {}) {
        const client = this.clients.get(workerId);
        const endpoint = this.endpointById.get(workerId);
        if (!client || endpoint?.role !== "worker") {
            throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
        }
        return client.getOperation(operationId, options);
    }
    async getWorkerPlanCodeScope(workerId, query, options = {}) {
        const client = this.clients.get(workerId);
        if (!client || this.endpointById.get(workerId)?.role !== "worker")
            throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
        return client.getPlanCodeScope(query, options);
    }
    async getWorkerSyncScopeIndex(workerId, query, options = {}) {
        const client = this.clients.get(workerId);
        if (!client || this.endpointById.get(workerId)?.role !== "worker")
            throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
        return client.getSyncScopeIndex(query, options);
    }
    async getWorkerTasks(workerId, options = {}) {
        const client = this.clients.get(workerId);
        const endpoint = this.endpointById.get(workerId);
        if (!client || endpoint?.role !== "worker")
            throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
        return client.getWorkerTasks(options);
    }
    async getRunEvidence(workerId, params) {
        const client = workerId ? this.clients.get(workerId) : this.selectedWorkerClient();
        const endpoint = workerId ? this.endpointById.get(workerId) : undefined;
        if (!client || (workerId && endpoint?.role !== "worker"))
            throw new Error(`Agent endpoint not configured: ${workerId || "hub"}`);
        return client.getRunEvidence?.(params) ?? Promise.reject(new Error("Agent runtime does not expose run evidence."));
    }
    liveOutputWorkerId(workerId) {
        if (workerId) {
            if (!this.clients.has(workerId) || this.endpointById.get(workerId)?.role !== "worker")
                throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
            return workerId;
        }
        const workers = this.endpoints.filter(row => row.role === "worker");
        if (workers.length !== 1)
            throw new Error("请选择目标 Worker。");
        return workers[0].id;
    }
    liveOutputEndpoint(workerId) {
        return this.endpointById.get(workerId);
    }
    async getLiveOutput(runKey, since = 0, workerId, options = {}) {
        const generation = this.liveOutputGeneration;
        options.signal?.throwIfAborted();
        options.assertCurrent?.();
        const client = workerId ? this.clients.get(workerId) : this.selectedWorkerClient();
        const endpoint = workerId ? this.endpointById.get(workerId) : undefined;
        if (!client || (workerId && endpoint?.role !== "worker")) {
            throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
        }
        const result = await client.getLiveOutput(runKey, since, options);
        options.signal?.throwIfAborted();
        if (generation !== this.liveOutputGeneration)
            throw new Error("连接已断开，日志查询结果已失效。");
        options.assertCurrent?.();
        options.validateResult?.(result);
        if (options.isolated)
            return result;
        const record = result && typeof result === "object" ? result : {};
        const text = String(record.text || record.output || record.tail || "");
        const offset = Number(record.offset || 0);
        const previous = this.mergedState.logs?.[runKey];
        const combined = since > 0 && previous && Number(previous.offset) === since
            ? String(previous.text || "") + text : text;
        this.mergedState = {
            ...this.mergedState,
            logs: {
                ...(0, RealtimeEventReducer_1.compactRealtimeLogs)({
                    ...this.mergedState.logs,
                    [runKey]: { text: combined.slice(-128_000), offset, seq: this.mergedState.lastSeq },
                }, undefined, undefined, this.protectedLogKeys),
            },
        };
        this.onState(this.mergedState);
        return result;
    }
    async postAction(action, body) {
        return this.getAggregatedPostAction(action, body);
    }
    async getAggregatedPostAction(action, body) {
        const request = (body && typeof body === "object" ? body : {});
        const options = request.options || {};
        const id = request.workerId || options.workerId || request.schedulerOwnerWorkerId || options.schedulerOwnerWorkerId;
        const allowed = (0, WorkerTelemetryApi_1.isWorkerTelemetryAction)(action) || isWorkerLocalSchedulerRequest(action, body) || isWorkerOwnedResultRequest(action, body) || String(action).replace(/-/g, "").toLowerCase() === "clearcache";
        if (!allowed)
            throw new Error("WORKER_ACTION_REQUIRED：请选择支持该操作的 Worker。");
        const targets = id ? this.endpoints.filter(ep => ep.id === id) : this.aggregationTargets();
        if (!targets.length)
            throw new Error("没有配置目标 Worker。");
        if (!id && targets.length > 1 && ["run-plan", "start-worker-task", "retry-worker-task"].includes(String(action)))
            throw new Error("请选择目标 Worker，未广播启动任务。");
        const rows = await Promise.allSettled(targets.map(ep => this.clients.get(ep.id).postAction(action, body)));
        const good = rows.filter((row) => row.status === "fulfilled");
        if (!good.length)
            throw rows.find(row => row.status === "rejected")?.reason || new Error("Worker 请求失败");
        return this.mergeGenericResponses(good.map(row => row.value));
    }
    async postWorkerAction(workerId, action, body, options = {}) {
        const isCacheClearWorker = String(action || "").trim().toLowerCase().replace(/[-_]/g, "") === "clearcache";
        if (!isCacheClearWorker && action !== "preview-cache-cleanup" && action !== "delete-cache-candidates" && action !== "delete-confirmed-cache-candidates" && action !== "check-confirmed-cache-candidates" && action !== "query-confirmed-cache-cleanup" && !(0, WorkerTelemetryApi_1.isWorkerTelemetryAction)(action) && !isWorkerLocalSchedulerRequest(action, body) && !isWorkerOwnedResultRequest(action, body)) {
            throw new Error(`Worker Agent action not allowed: ${action}`);
        }
        const client = this.clients.get(workerId);
        const endpoint = this.endpointById.get(workerId);
        if (!client || endpoint?.role !== "worker") {
            throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
        }
        return client.postAction(action, body, options);
    }
    async postAvailabilityBatch(body) {
        throw new Error("AVAILABILITY_PUSH_RETIRED：使用 Worker 主动查询。");
    }
    async listRemoteFiles(remotePath) {
        return this.selectedWorkerClient().listRemoteFiles(remotePath);
    }
    async downloadFile(remotePath, localPath, options = {}) {
        const task = await this.selectedWorkerClient().downloadFile(remotePath, localPath, options);
        this.updateMergedState();
        return task;
    }
    async downloadWorkerFile(workerId, remotePath, localPath, options = {}) {
        const endpoint = this.endpointById.get(workerId);
        const client = this.clients.get(workerId);
        if (!client || endpoint?.role !== "worker")
            throw new Error(`Worker Agent endpoint not configured: ${workerId}`);
        const task = await client.downloadFile(remotePath, localPath, options);
        this.updateMergedState();
        return task;
    }
    async uploadFile(localPath, remotePath) {
        const task = await this.selectedWorkerClient().uploadFile(localPath, remotePath);
        this.updateMergedState();
        return task;
    }
    diagnostics() {
        const sources = this.endpoints.map((endpoint) => this.clients.get(endpoint.id)?.diagnostics());
        if (this.diagnosticsCache
            && sources.length === this.diagnosticsEndpointSources.length
            && sources.every((source, index) => source === this.diagnosticsEndpointSources[index])) {
            return this.diagnosticsCache;
        }
        const endpoints = this.endpoints.map((endpoint, index) => {
            const item = sources[index];
            return {
                id: endpoint.id,
                role: endpoint.role,
                displayName: endpoint.displayName,
                localPort: endpoint.localPort,
                streamStatus: item?.streamStatus || "disconnected",
                lastSeq: item?.lastSeq || 0,
                lastHeartbeatAt: item?.lastHeartbeatAt,
                reconnectCount: item?.reconnectCount || 0,
                lastError: item?.lastError,
                displayAutoRefreshDisabled: item?.displayAutoRefreshDisabled === true,
                displayAutoClosed: item?.displayAutoClosed === true,
                displayFaultClass: item?.displayFaultClass,
                displayFaultPending: item?.displayFaultPending,
                displayErrorOrigin: item?.displayErrorOrigin,
                displayClosureReason: item?.displayClosureReason,
            };
        });
        const statuses = new Set(endpoints.map((endpoint) => endpoint.streamStatus));
        const diagnostics = {
            streamStatus: statuses.size === 1 ? endpoints[0]?.streamStatus || "disconnected" : "mixed",
            lastSeq: Math.max(0, ...endpoints.map((endpoint) => endpoint.lastSeq)),
            lastHeartbeatAt: latest(endpoints.map((endpoint) => endpoint.lastHeartbeatAt)),
            reconnectCount: endpoints.reduce((sum, endpoint) => sum + endpoint.reconnectCount, 0),
            lastError: endpoints.find((endpoint) => endpoint.lastError)?.lastError,
            // The host distinguishes "no tunnel at all" from "the low-traffic guard closed the display
            // channels on purpose" through these two flags; a guarded closure is not an outage.
            displayAutoRefreshDisabled: endpoints.length > 0 && endpoints.every((endpoint) => endpoint.displayAutoRefreshDisabled === true),
            displayAutoClosed: endpoints.length > 0
                && endpoints.every((endpoint) => endpoint.streamStatus === "disconnected" && endpoint.displayAutoClosed === true),
            endpoints,
        };
        this.diagnosticsEndpointSources = sources;
        this.diagnosticsCache = diagnostics;
        return diagnostics;
    }
    currentState() {
        return this.mergedState;
    }
    setHidden(hidden) {
        for (const client of this.clients.values())
            client.setHidden(hidden);
    }
    setProtectedLogKeys(keys) {
        this.protectedLogKeys = [...new Set((Array.isArray(keys) ? keys : []).map((key) => String(key || "").trim()).filter(Boolean))];
        for (const client of this.clients.values())
            client.setProtectedLogKeys(this.protectedLogKeys);
        this.updateMergedState();
    }
    budgetSnapshots() {
        return Object.fromEntries([...this.budgets.entries()].map(([id, budget]) => [id, budget.snapshot()]));
    }
    noteRetry(endpointId) {
        this.budgets.get(String(endpointId || ""))?.noteRetry();
    }
    endpointStates(changedEndpointId, changedState) {
        return this.endpoints.map((endpoint) => ({
            endpoint,
            state: changedEndpointId === endpoint.id && changedState ? changedState : this.clients.get(endpoint.id)?.currentState() || (0, RealtimeEventReducer_1.createRealtimeState)(),
        }));
    }
    updateMergedState(snapshot) {
        this.mergedState = snapshot ? (0, RealtimeEventReducer_1.createRealtimeState)(snapshot) : mergeRealtimeStates(this.endpointStates(), this.endpoints, this.protectedLogKeys, this.endpointById);
        this.onState(this.mergedState);
    }
    aggregationTargets() {
        return this.endpoints.filter(endpoint => endpoint.role === "worker");
    }
    mergeGenericResponses(values) {
        if (!values.length)
            return undefined;
        if (values.length === 1)
            return values[0];
        // array concat
        if (values.every((v) => Array.isArray(v)))
            return values.flat();
        const out = {};
        for (const v of values) {
            if (v && typeof v === "object" && !Array.isArray(v)) {
                for (const [k, val] of Object.entries(v)) {
                    if (Array.isArray(val) && Array.isArray(out[k]))
                        out[k].push(...val);
                    else if (val && typeof val === "object" && out[k] && typeof out[k] === "object" && !Array.isArray(val) && !Array.isArray(out[k]))
                        out[k] = { ...out[k], ...val };
                    else if (out[k] === undefined)
                        out[k] = val;
                    else if (k === "entries" && Array.isArray(val))
                        out[k] = [...(Array.isArray(out[k]) ? out[k] : []), ...val];
                }
            }
        }
        // Include aggregated hint without breaking consumers
        if (!out._aggregatedSources)
            out._aggregatedSources = values.length;
        return out;
    }
    selectedWorkerClient() {
        const endpoints = this.endpoints.filter(row => row.role === "worker");
        if (endpoints.length !== 1)
            throw new Error("请选择目标 Worker。");
        return this.clients.get(endpoints[0].id);
    }
}
exports.MultiEndpointRealtimeClient = MultiEndpointRealtimeClient;
function mergeGpuHistoryResponses(responses, query) {
    if (!responses.length)
        throw new Error("No GPU history responses to merge.");
    const bucketSeconds = Math.min(...responses.map((r) => Number(r.bucketSeconds) || 60).filter((v) => Number.isFinite(v) && v > 0)) || responses[0].bucketSeconds || 60;
    const retentionHours = Math.max(...responses.map((r) => Number(r.retentionHours) || 0)) || responses[0].retentionHours || 72;
    const maxPointsPerSeries = Math.max(...responses.map((r) => Number(r.maxPointsPerSeries) || 0)) || responses[0].maxPointsPerSeries || 4320;
    const updatedAt = responses.map((r) => String(r.updatedAt || "")).filter(Boolean).sort().pop() || new Date().toISOString();
    const limit = Number(query.maxPoints) > 0 ? Number(query.maxPoints) : maxPointsPerSeries;
    const grouped = new Map();
    const meta = new Map();
    for (const resp of responses) {
        for (const series of (resp.series || [])) {
            if (!series || !series.serverId || !series.gpuId)
                continue;
            const key = `${String(series.serverId).trim()}::${String(series.gpuId).trim()}`;
            if (!grouped.has(key))
                grouped.set(key, new Map());
            const bucketMap = grouped.get(key);
            if (!meta.has(key))
                meta.set(key, { serverId: String(series.serverId).trim(), gpuId: String(series.gpuId).trim(), rawPointCount: 0 });
            const entry = meta.get(key);
            entry.rawPointCount += Number(series.rawPointCount || (series.points || []).length);
            for (const point of (series.points || [])) {
                const bucket = Number(point.bucketEpoch);
                if (!Number.isFinite(bucket))
                    continue;
                const existing = bucketMap.get(bucket);
                if (!existing)
                    bucketMap.set(bucket, point);
                else {
                    // de-duplicate: keep point with higher util if both present, otherwise last wins
                    const curUtil = Number(existing.gpuUtilPercent);
                    const nextUtil = Number(point.gpuUtilPercent);
                    if (Number.isFinite(nextUtil) && Number.isFinite(curUtil) ? nextUtil > curUtil : true)
                        bucketMap.set(bucket, point);
                }
            }
        }
    }
    const series = [];
    for (const [key, bucketMap] of grouped.entries()) {
        const info = meta.get(key);
        let points = Array.from(bucketMap.values()).sort((a, b) => Number(a.bucketEpoch) - Number(b.bucketEpoch));
        if (points.length > limit)
            points = points.slice(-limit);
        series.push({ serverId: info.serverId, gpuId: info.gpuId, points, rawPointCount: info.rawPointCount });
    }
    series.sort((a, b) => String(a.serverId).localeCompare(String(b.serverId)) || String(a.gpuId).localeCompare(String(b.gpuId)));
    return { schemaVersion: 1, bucketSeconds, retentionHours, maxPointsPerSeries, updatedAt, series };
}
function isWorkerOwnedResultRequest(action, body) {
    if (!WorkerTelemetryApi_1.workerResultActionNames.includes(action))
        return false;
    const request = body && typeof body === "object" ? body : {};
    const options = request.options && typeof request.options === "object" ? request.options : {};
    return ["single_worker", "worker_pool"].includes(String(options.topologyMode || request.topologyMode || ""))
        && Boolean(String(options.resultOwnerWorkerId || options.schedulerOwnerWorkerId || request.resultOwnerWorkerId || request.schedulerOwnerWorkerId || "").trim())
        && options.automaticBackup === false;
}
function isWorkerLocalSchedulerRequest(action, body) {
    if (!WorkerTelemetryApi_1.workerLocalSchedulerActionNames.includes(action))
        return false;
    const request = body && typeof body === "object" ? body : {};
    const options = request.options && typeof request.options === "object" ? request.options : {};
    return ["single_worker", "worker_pool"].includes(String(options.topologyMode || ""))
        && options.localWorkerScheduler === true
        && Boolean(String(options.schedulerOwnerWorkerId || request.schedulerOwnerWorkerId || "").trim());
}
function createBudget(config) {
    return new RequestBudget_1.RequestBudget(config);
}
function mergeRealtimeStates(entries, endpoints = entries.map((entry) => entry.endpoint), protectedLogKeys = [], endpointById = new Map(endpoints.map((endpoint) => [endpoint.id, endpoint]))) {
    return (0, AuthorityMergePolicy_1.mergeAuthorityRealtimeStates)(entries.map(({ endpoint, state }) => ({
        endpoint: endpointById.get(endpoint.id) || endpoint,
        state,
    })), { protectedLogKeys });
}
function mergeClusterSnapshots(entries) {
    entries = entries.filter(entry => entry.endpoint.role === "worker");
    const generatedAt = latest(entries.map((entry) => entry.snapshot.generatedAt));
    const gpu = entries.reduce((out, entry) => Object.assign(out, snapshotGpu(entry.snapshot, entry.endpoint)), {});
    const schedulerStates = mergeRows([], entries.flatMap((entry) => entry.snapshot.schedulerStates || []));
    const experimentTraces = mergeRows([], entries.flatMap((entry) => entry.snapshot.experimentTraces || []));
    const diagnostics = Object.fromEntries(entries.map((entry) => [entry.endpoint.id, entry.snapshot.diagnostics || {}]));
    return {
        generatedAt,
        gpu,
        schedulerStates,
        experimentTraces,
        diagnostics,
    };
}
function snapshotGpu(snapshot, endpoint) {
    const raw = snapshot.gpu;
    if (Array.isArray(raw))
        return { [endpoint.id]: raw };
    if (raw && typeof raw === "object")
        return remapGpu(raw, endpoint);
    return {};
}
function apiGpu(value, endpoint) {
    if (Array.isArray(value))
        return { [endpoint.id]: value };
    if (!value || typeof value !== "object")
        return {};
    const item = value;
    if (Array.isArray(item.gpu))
        return { [endpoint.id]: item.gpu };
    if (item.gpu && typeof item.gpu === "object")
        return remapGpu(item.gpu, endpoint);
    if (Array.isArray(item.gpus))
        return { [endpoint.id]: item.gpus };
    if (Array.isArray(item.rows))
        return { [endpoint.id]: item.rows };
    return {};
}
function apiRows(value, key) {
    if (Array.isArray(value))
        return value;
    if (!value || typeof value !== "object")
        return [];
    const item = value;
    const primary = item[key];
    if (Array.isArray(primary))
        return primary;
    if (key === "schedulerStates" && Array.isArray(item.scheduler))
        return item.scheduler;
    if (key === "schedulerStates" && Array.isArray(item.scheduler_states))
        return item.scheduler_states;
    if (key === "experimentTraces" && Array.isArray(item.traces))
        return item.traces;
    if (key === "experimentTraces" && Array.isArray(item.experiment_traces))
        return item.experiment_traces;
    if (Array.isArray(item.rows))
        return item.rows;
    return [];
}
function remapGpu(gpu, endpoint) {
    const out = {};
    for (const [key, value] of Object.entries(gpu || {})) {
        const nextKey = endpoint.role === "worker" && key === "hub" ? endpoint.id : key;
        out[nextKey || endpoint.id] = Array.isArray(value) ? value : [];
    }
    return out;
}
function mergeRows(previous, incoming) {
    const map = new Map();
    for (const item of previous || [])
        map.set(rowKey(item), item);
    for (const item of incoming || [])
        map.set(rowKey(item), { ...(map.get(rowKey(item)) || {}), ...item });
    return [...map.values()];
}
function rowKey(row) {
    const item = row;
    return String(item.runKey || item.run_key || item.experimentId || item.experiment_id || item.id || item.key || JSON.stringify(row));
}
function latest(values) {
    return values.filter(Boolean).sort().at(-1);
}
function mergeWorkerResultsSummaries(entries, requestedPlanFile = "", expectedWorkerIds = []) {
    const requestedPlan = normalizePlanPath(requestedPlanFile);
    const accepted = entries.flatMap(({ workerId, summary }) => {
        const item = summary && typeof summary === "object" && !Array.isArray(summary) ? summary : undefined;
        if (!item)
            return [];
        const summaryPlan = normalizePlanPath(item.planFile || item.plan_file);
        if (requestedPlan && summaryPlan && summaryPlan !== requestedPlan)
            return [];
        return [{ workerId: String(workerId || "").trim(), summary: item }];
    }).filter((entry) => entry.workerId);
    const results = accepted.flatMap(({ workerId, summary }) => {
        const rows = Array.isArray(summary.results)
            ? summary.results
            : [...(Array.isArray(summary.finalResults) ? summary.finalResults : []), ...(Array.isArray(summary.pendingReviewRecords) ? summary.pendingReviewRecords : [])];
        return rows.map((row) => stampWorkerResultOwnership(row, workerId));
    });
    const finalResults = results.filter((row) => String(row.finalEvidenceState || row.final_evidence_state || "").toLowerCase() === "archived");
    const pendingReviewRecords = results.filter((row) => String(row.finalEvidenceState || row.final_evidence_state || "").toLowerCase() !== "archived");
    const revisions = [...new Set(accepted.map(({ summary }) => String(summary.planRevision || summary.plan_revision || "").trim()).filter(Boolean))];
    const workerIds = [...new Set(accepted.map((entry) => entry.workerId))].sort((a, b) => a.localeCompare(b));
    const expectedWorkers = [...new Set((expectedWorkerIds.length ? expectedWorkerIds : entries.map((entry) => entry.workerId))
            .map((workerId) => String(workerId || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const unavailableWorkerIds = expectedWorkers.filter((workerId) => !workerIds.includes(workerId));
    const incompleteAggregate = unavailableWorkerIds.length > 0;
    const workerSetRevisions = [...new Set(accepted.map(({ summary }) => String(summary.workerSetRevision || "").trim()).filter(Boolean))];
    const workerResultTables = accepted.map(({ workerId, summary }) => ({
        workerId,
        rawResultCsvPath: String(summary.rawResultCsvPath || ""),
        datasetResultTables: (Array.isArray(summary.datasetResultTables) ? summary.datasetResultTables : []).map((row) => ({ ...row, workerId })),
        projectDatasetTables: (Array.isArray(summary.projectDatasetTables) ? summary.projectDatasetTables : []).map((row) => ({ ...row, workerId })),
        paperDatasetTables: (Array.isArray(summary.paperDatasetTables) ? summary.paperDatasetTables : []).map((row) => ({ ...row, workerId })),
        aggregateCsvPath: String(summary.aggregateCsvPath || ""),
        projectAggregateCsvPath: String(summary.projectAggregateCsvPath || ""),
        finalCsvPath: String(summary.finalCsvPath || ""),
        finalMarkdownPath: String(summary.finalMarkdownPath || ""),
        finalRowCount: Number(summary.finalRowCount || 0),
        projectFinalCsvPath: String(summary.projectFinalCsvPath || ""),
        projectFinalMarkdownPath: String(summary.projectFinalMarkdownPath || ""),
        aggregateStatus: String(summary.aggregateStatus || ""),
        aggregateMessage: String(summary.aggregateMessage || ""),
        columnMappingPreview: summary.columnMappingPreview || {},
    }));
    const singleTables = workerResultTables.length === 1 ? workerResultTables[0] : undefined;
    return {
        schemaVersion: 1,
        generatedAt: latest(accepted.map(({ summary }) => String(summary.generatedAt || summary.generated_at || "") || undefined)),
        planFile: requestedPlan || normalizePlanPath(accepted[0]?.summary.planFile || accepted[0]?.summary.plan_file),
        ...(revisions.length === 1 ? { planRevision: revisions[0] } : {}),
        ...(workerSetRevisions.length === 1 ? { workerSetRevision: workerSetRevisions[0] } : {}),
        topologyMode: expectedWorkers.length > 1 ? "worker_pool" : "single_worker",
        workerIds,
        workerResultTables,
        paperTableResultCount: accepted.reduce((total, entry) => total + Number(entry.summary.paperTableResultCount || 0), 0),
        datasetResultTables: workerResultTables.flatMap(row => row.datasetResultTables),
        projectDatasetTables: workerResultTables.flatMap(row => row.projectDatasetTables),
        paperDatasetTables: workerResultTables.flatMap(row => row.paperDatasetTables),
        ...(singleTables ? {
            rawResultCsvPath: singleTables.rawResultCsvPath,
            aggregateCsvPath: singleTables.aggregateCsvPath,
            projectAggregateCsvPath: singleTables.projectAggregateCsvPath,
            finalCsvPath: singleTables.finalCsvPath,
            finalMarkdownPath: singleTables.finalMarkdownPath,
            finalRowCount: singleTables.finalRowCount,
            projectFinalCsvPath: singleTables.projectFinalCsvPath,
            projectFinalMarkdownPath: singleTables.projectFinalMarkdownPath,
            aggregateStatus: singleTables.aggregateStatus,
            aggregateMessage: singleTables.aggregateMessage,
            columnMappingPreview: singleTables.columnMappingPreview,
            resultOwnerWorkerId: singleTables.workerId,
        } : {}),
        expectedWorkerIds: expectedWorkers,
        availableWorkerIds: workerIds,
        unavailableWorkerIds,
        incompleteAggregate,
        aggregateCoverage: `${workerIds.length}/${expectedWorkers.length}`,
        resultCount: results.length,
        parsedResults: results.length,
        previewResultCount: results.length,
        finalResultCount: finalResults.length,
        effectiveArchivedResultCount: finalResults.length,
        pendingReviewCount: pendingReviewRecords.length,
        results,
        finalResults,
        final_results: finalResults,
        pendingReviewRecords,
        pending_review_records: pendingReviewRecords,
        sources: accepted.flatMap(({ workerId, summary }) => (Array.isArray(summary.sources) ? summary.sources : []).map((source) => ({ workerId, path: String(source || "") }))),
        workerSummaries: accepted.map(({ workerId, summary }) => ({
            workerId,
            summaryPath: String(summary.summaryPath || ""),
            resultCount: Number(summary.resultCount || 0),
            finalResultCount: Number(summary.finalResultCount || summary.effectiveArchivedResultCount || 0),
            generatedAt: String(summary.generatedAt || summary.generated_at || ""),
        })),
        inclusionPolicy: "archived_only",
        analysisSource: "worker_archived_final_results",
        displayAggregateOnly: true,
        authoritative: false,
        mixedPlanRevision: revisions.length > 1,
        message: incompleteAggregate
            ? `仅合并 ${workerIds.length}/${expectedWorkers.length} 个 Worker 的结果摘要；缺少 ${unavailableWorkerIds.join("、")}，当前数字不是全局结果。`
            : `${workerIds.length} 个 Worker 的结果摘要已只读合并；远端状态和归档仍由各 Worker 独立保存。`,
    };
}
function stampWorkerResultOwnership(value, workerId) {
    const row = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const provenance = row.provenance && typeof row.provenance === "object" && !Array.isArray(row.provenance) ? row.provenance : {};
    const identity = String(row.resultId || row.result_id || row.runKey || row.run_key || row.experimentId || row.experiment_id || row.sourceFile || row.source || "result");
    return {
        ...row,
        workerId,
        resultOwnerWorkerId: workerId,
        resultOwnershipKey: `${workerId}:${identity}`,
        provenance: { ...provenance, workerId, resultOwnerWorkerId: workerId },
    };
}
function normalizePlanPath(value) {
    return String(value || "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
}
async function mapLimitAllSettled(items, limit, worker) {
    const results = new Array(items.length);
    let next = 0;
    const concurrency = Math.max(1, Math.min(Math.floor(limit) || 1, items.length || 1));
    await Promise.all(Array.from({ length: concurrency }, async () => {
        for (;;) {
            const index = next++;
            if (index >= items.length)
                return;
            try {
                results[index] = { status: "fulfilled", value: await worker(items[index], index) };
            }
            catch (reason) {
                results[index] = { status: "rejected", reason };
            }
        }
    }));
    return results;
}
