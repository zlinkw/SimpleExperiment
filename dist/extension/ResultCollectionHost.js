"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ResultCollectionHost = void 0;
exports.bindResultClientEndpoints = bindResultClientEndpoints;
exports.captureResultConnection = captureResultConnection;
exports.resultConnectionIsCurrent = resultConnectionIsCurrent;
exports.resultCollectionHost = resultCollectionHost;
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const FreshResults_1 = require("../results/FreshResults");
const LatestResultExport_1 = require("../results/LatestResultExport");
const LatestJobArtifacts_1 = require("../features/LatestJobArtifacts");
const SafeRequestRetry_1 = require("../core/SafeRequestRetry");
const ProjectResultTables_1 = require("../results/ProjectResultTables");
const ProgressInactivity_1 = require("../core/ProgressInactivity");
const hosts = new WeakMap();
const resultClientEndpoints = new WeakMap();
const resultEndpointIdentity = (endpoints) => JSON.stringify(endpoints.map(endpoint => [
    endpoint.id, endpoint.role, endpoint.localHost, endpoint.localPort, endpoint.token,
    endpoint.resourceServer, endpoint.resourceProjectRoot,
]));
function bindResultClientEndpoints(client, endpoints) {
    resultClientEndpoints.set(client, resultEndpointIdentity(endpoints));
}
function resultConnectionIdentity(host) {
    const endpointIdentity = resultEndpointIdentity(host.realtimeEndpoints());
    const clientIdentity = resultClientEndpoints.get(host.client);
    if (clientIdentity === undefined)
        throw Error("结果查询的客户端缺少连接身份。");
    const execution = host.workerActionTargets();
    const targets = host.workerCodeSyncTargets().map((worker) => {
        const task = execution.find((row) => row.id === worker.id);
        const { label, ...server } = host.sftpServerOptions(worker);
        return [worker.id, server, String(task?.condaEnv ?? task?.conda_env ?? worker.condaEnv ?? "")];
    });
    return { current: clientIdentity === endpointIdentity, identity: JSON.stringify([endpointIdentity, targets]) };
}
function captureResultConnection(host) {
    const result = resultConnectionIdentity(host);
    if (!result.current)
        throw Error("结果查询的客户端与当前连接配置不一致。");
    return result.identity;
}
function resultConnectionIsCurrent(host, identity) {
    try {
        const result = resultConnectionIdentity(host);
        return result.current && result.identity === identity;
    }
    catch (error) {
        if (error?.code === "WORKER_PROJECT_ROOT_MISSING" || error?.code === "SSH_TRANSPORT_HOST_MISSING")
            return false;
        throw error;
    }
}
const cancelled = (signal) => Object.assign(Error("结果查询已取消"), { name: "AbortError", cause: signal?.reason });
function resultCollectionHost(host) {
    let service = hosts.get(host);
    if (!service) {
        service = new ResultCollectionHost(host);
        hosts.set(host, service);
    }
    return service;
}
class ResultCollectionHost {
    h;
    request;
    requestKey = "";
    requestController;
    readers = new Map();
    lastProgress;
    automaticController;
    automaticRequest;
    automaticContext;
    again = false;
    againContext;
    requestContext;
    timer;
    seen = new Set();
    scope = "";
    scopeClient;
    visibleScope = "";
    visibleClient;
    constructor(h) {
        this.h = h;
    }
    automaticAllowed() { return false; }
    suspendAutomatic() {
        if (this.timer)
            clearTimeout(this.timer);
        this.timer = undefined;
        this.again = false;
        this.againContext = undefined;
        this.visibleScope = "";
        this.visibleClient = undefined;
        this.automaticController?.abort();
    }
    refreshAutomatic() {
        if (!this.automaticAllowed())
            return Promise.resolve(undefined);
        const context = this.h.captureProjectContext(), client = this.h.client;
        if (this.automaticRequest && this.automaticController && !this.automaticController.signal.aborted
            && this.automaticContext && this.h.projectContextIsCurrent(this.automaticContext.context)
            && this.automaticContext.client === client)
            return this.automaticRequest;
        const controller = new AbortController();
        this.automaticController = controller;
        this.automaticContext = { context, client };
        const run = this.update(controller.signal, { automatic: true }).catch(error => {
            if (controller.signal.aborted)
                return undefined;
            throw error;
        }).finally(() => {
            if (this.automaticController === controller) {
                this.automaticController = undefined;
                this.automaticRequest = undefined;
                this.automaticContext = undefined;
            }
        });
        this.automaticRequest = run;
        return run;
    }
    refreshOnVisible() {
        if (!this.automaticAllowed())
            return;
        const context = this.h.captureProjectContext();
        const key = context.root + ":" + context.generation;
        const client = this.h.client;
        if (this.visibleScope === key && this.visibleClient === client)
            return;
        this.visibleScope = key;
        this.visibleClient = client;
        if (this.request) {
            if (!this.requestContext || !this.h.projectContextIsCurrent(this.requestContext.context) || this.requestContext.client !== client) {
                this.again = true;
                this.againContext = { context, client };
            }
            return;
        }
        void this.refreshAutomatic().catch((error) => {
            if (this.h.projectContextIsCurrent(context) && this.h.client === client)
                this.h.recordActionError?.({ command: "updateResultSummary", message: String(error.message || error) });
        });
    }
    observe(snapshot) {
        if (!this.automaticAllowed() || snapshot.queryComplete !== true || snapshot.capabilities?.resultCollection !== 1)
            return;
        const context = this.h.captureProjectContext(), client = this.h.client;
        const scope = JSON.stringify([context.root, context.generation]);
        if (scope !== this.scope || client !== this.scopeClient) {
            this.scope = scope;
            this.scopeClient = client;
            this.seen.clear();
            if (this.timer)
                clearTimeout(this.timer);
            this.timer = undefined;
        }
        const completed = (snapshot.tasks || []).filter((task) => task.observation?.result?.verified === true
            && task.observation.result.runId === task.commandId && task.observation.result.status === "completed"
            && (!task.observation.tmux || task.observation.tmux.dead === true));
        const keys = completed.map((task) => scope + "\0" + snapshot.workerId + "\0" + task.commandId + ":" + task.runtimeDiagnostics?.state + ":" + task.runtimeDiagnostics?.scanComplete + ":" + task.runtimeDiagnostics?.count);
        const fresh = keys.filter((key) => !this.seen.has(key));
        if (!fresh.length)
            return;
        fresh.forEach((key) => this.seen.add(key));
        this.again = true;
        this.againContext = { context, client };
        if (this.timer || this.request)
            return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            if (!this.again || !this.automaticAllowed() || !this.h.projectContextIsCurrent(context) || this.h.client !== client)
                return;
            void this.refreshAutomatic().then((report) => { if (this.h.projectContextIsCurrent(context) && this.h.client === client && !report?.current)
                fresh.forEach((key) => this.seen.delete(key)); }).catch((error) => {
                if (!this.h.projectContextIsCurrent(context) || this.h.client !== client)
                    return;
                fresh.forEach((key) => this.seen.delete(key));
                this.h.recordActionError?.({ command: "updateResultSummary", message: String(error.message || error) });
            });
        }, 250);
        this.timer.unref?.();
    }
    waitFor(run, signal) {
        if (!signal)
            return run;
        if (signal.aborted)
            return Promise.reject(cancelled(signal));
        return new Promise((resolve, reject) => {
            const cancel = () => { signal.removeEventListener("abort", cancel); reject(cancelled(signal)); };
            signal.addEventListener("abort", cancel, { once: true });
            run.then(value => { signal.removeEventListener("abort", cancel); resolve(value); }, error => { signal.removeEventListener("abort", cancel); reject(error); });
        });
    }
    subscribe(run, signal, onProgress) {
        const reader = {};
        this.readers.set(reader, onProgress);
        if (this.lastProgress) {
            try {
                onProgress?.(this.lastProgress);
            }
            catch { /* display observers cannot change a query */ }
        }
        return this.waitFor(run, signal).finally(() => {
            this.readers.delete(reader);
            if (this.request === run && this.readers.size === 0)
                this.requestController?.abort();
        });
    }
    report(progress) {
        this.lastProgress = progress;
        for (const observer of this.readers.values()) {
            try {
                observer?.(progress);
            }
            catch { /* display only */ }
        }
    }
    async readMetrics(workerId, signal, read) {
        const controller = new AbortController();
        const timeout = Object.assign(Error("RESULT_READ_IDLE：" + workerId + " 指标只读查询连续 120 秒无有效进展；本轮结束，可重新查询。"), { code: "RESULT_READ_IDLE" });
        const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
        const watchdog = new ProgressInactivity_1.ProgressInactivity(120_000, () => controller.abort(timeout));
        try {
            return await this.waitFor(read(requestSignal, value => {
                if (requestSignal.aborted)
                    return;
                if (watchdog.update({ phase: value.phase, processedBytes: value.processedBytes, processedFiles: value.processedFiles }))
                    this.report({ message: "内存读取指标 · " + workerId + " · " + (value.processedFiles ?? 0) + " 个文件 / " + (value.processedBytes ?? 0) + " 字节；无有效进展上限 120 秒" });
            }), requestSignal);
        }
        catch (error) {
            if (controller.signal.aborted)
                throw timeout;
            throw error;
        }
        finally {
            watchdog.dispose();
        }
    }
    async update(_signal, _options = {}) {
        throw Error("RESULT_ENGINE_RETIRED：科研结果汇总与导出已退役，请使用普通产物入口。");
    }
    async collect(signal, selection) {
        this.report({ message: "读取本机 PLAN 声明…" });
        const h = this.h, context = h.captureProjectContext(), root = context.root;
        if (!root)
            throw Error("请先打开当前实验项目。");
        const connection = captureResultConnection(h);
        // Sync destinations carry transport identity. The selected task environment
        // belongs to execution targets (including the global Conda fallback).
        const currentTargets = () => {
            const execution = h.workerActionTargets?.() || [];
            return h.workerCodeSyncTargets().map((worker) => {
                const task = execution.find((row) => row.id === worker.id);
                return { ...worker, condaEnv: String(task?.condaEnv ?? task?.conda_env ?? worker.condaEnv ?? "") };
            });
        };
        const targets = currentTargets();
        const projectKey = (value) => {
            const normalized = String(value || "").replaceAll("\\", "/");
            return process.platform === "win32" ? normalized.toLowerCase() : normalized;
        };
        const queuedPlans = () => (h.distributedQueueCache?.plans || []).filter((plan) => projectKey(plan.projectId) === projectKey(root));
        const runBindings = () => (0, LatestJobArtifacts_1.newestJobOutputs)({ plans: queuedPlans() }).map(({ plan, job }) => ({
            planFile: plan.planFile, workflowId: plan.id, revision: plan.revision, codeFingerprint: plan.codeFingerprint,
            index: job.index, case: job.case, seed: job.seed, outputDir: job.outputDir, collectionResultCsv: job.collectionResultCsv,
            commandId: job.commandId, workerId: job.workerId
        }));
        const ownerKey = (row) => JSON.stringify([row.planFile, row.case, Number(row.seed)]);
        const ownerMap = () => new Map(runBindings().map(row => [ownerKey(row), JSON.stringify(row)]));
        const readOwners = new Map();
        let snapshotOwners = new Map();
        const key = () => JSON.stringify(currentTargets().map((row) => [row.id, row.host, row.user, row.port, row.remotePath, row.condaEnv]));
        const binding = key();
        const signals = [signal, context.signal, (0, SafeRequestRetry_1.retryRequestSignal)()].filter(Boolean);
        const requestSignal = signals.length ? AbortSignal.any(signals) : undefined;
        const current = () => !requestSignal?.aborted && h.projectContextIsCurrent(context) && resultConnectionIsCurrent(h, connection) && key() === binding
            && (() => { const latest = ownerMap(); return [...readOwners].every(([key, value]) => latest.get(key) === value); })();
        const check = () => { if (!current())
            throw Error("结果查询已取消或项目/服务器配置已变化。"); };
        const retryRead = async (read, attempts = 3) => {
            for (let attempt = 0;; attempt++) {
                check();
                try {
                    const result = await read();
                    check();
                    return result;
                }
                catch (error) {
                    check();
                    if (attempt + 1 >= attempts || !(0, FreshResults_1.transientResultReadError)(error))
                        throw error;
                    await new Promise((resolve, reject) => {
                        const cancel = () => { clearTimeout(timer); reject(requestSignal?.reason || Error("结果查询已取消")); };
                        const timer = setTimeout(() => { requestSignal?.removeEventListener("abort", cancel); resolve(); }, attempt ? 1500 : 500);
                        requestSignal?.addEventListener("abort", cancel, { once: true });
                        if (requestSignal?.aborted)
                            cancel();
                    });
                }
            }
        };
        const pendingReads = new Map();
        const returnedWorkers = new Set();
        let waitingTimer;
        const reportPending = () => {
            if (!current() || !pendingReads.size)
                return;
            const waiting = [...pendingReads.values()].map(row => row.workerId + " · " + row.phase + " · 第 " + row.attempt + "/" + row.attempts
                + " 次 · 已等 " + Math.floor((Date.now() - row.started) / 1000) + " 秒（单次上限 " + Math.ceil(row.budget / 1000) + " 秒）");
            this.report({ message: "等待 Worker：" + waiting.join("；") + "；产物查询已处理 " + returnedWorkers.size + "/" + targets.length + " 台" });
        };
        const readTasks = (workerId, options, budget, attempts = 3) => {
            let attempt = 0;
            return retryRead(async () => {
                const reader = {};
                pendingReads.set(reader, { workerId, phase: options.discovery ? "PLAN 声明" : "产物状态", attempt: ++attempt, attempts, budget, started: Date.now() });
                if (!waitingTimer) {
                    waitingTimer = setInterval(reportPending, 5000);
                    waitingTimer.unref?.();
                }
                reportPending();
                try {
                    return await this.waitFor(h.client.getWorkerTasks(workerId, { ...options, signal: requestSignal ? AbortSignal.any([requestSignal, AbortSignal.timeout(budget)]) : AbortSignal.timeout(budget) }), requestSignal);
                }
                finally {
                    pendingReads.delete(reader);
                    if (!pendingReads.size) {
                        clearInterval(waitingTimer);
                        waitingTimer = undefined;
                    }
                    else
                        reportPending();
                }
            }, attempts);
        };
        const started = Date.now(), timing = {};
        let inputs = await this.waitFor(h.currentResultPlanInputs(), requestSignal);
        check();
        const scoped = Boolean(selection?.length);
        if (scoped) {
            const chosen = new Set();
            for (const value of selection) {
                const normalized = String(value).replaceAll("\\", "/").replace(/^\.\//, "");
                const exact = inputs.filter((row) => row.planFile === normalized);
                const matches = exact.length ? exact : inputs.filter((row) => path.posix.basename(row.planFile).replace(/\.ya?ml$/i, "") === normalized.replace(/\.ya?ml$/i, ""));
                if (matches.length !== 1)
                    throw Error("PLAN 选择不存在或不唯一：" + value);
                chosen.add(matches[0].planFile);
            }
            inputs = inputs.filter((row) => chosen.has(row.planFile));
        }
        timing.localPlansMs = Date.now() - started;
        const discoveryStarted = Date.now();
        const plans = [], declarationErrors = [];
        const declarationIssues = [];
        // A transport failure belongs to this refresh, not to each of its PLANs.
        // Do not quarantine declaration mismatches: another PLAN on this Worker may be valid.
        const unavailable = new Map();
        const discoveryReady = new Set();
        const discoveryWarmups = new Map();
        const discover = async (plan) => {
            let jobs;
            for (const worker of targets) {
                // Establish one successful read before fanning out PLAN queries on an
                // unproven connection. Concurrent callers share its bounded recovery.
                const warmup = discoveryWarmups.get(worker.id);
                if (warmup) {
                    await warmup;
                    check();
                }
                if (unavailable.has(worker.id))
                    continue;
                try {
                    this.report({ message: "核实 PLAN 声明 · " + worker.id + " · " + plan.planFile });
                    let response;
                    let finishWarmup;
                    if (!discoveryReady.has(worker.id))
                        discoveryWarmups.set(worker.id, new Promise(resolve => { finishWarmup = resolve; }));
                    try {
                        response = await readTasks(worker.id, {
                            discovery: { planFile: plan.planFile, condaEnv: worker.condaEnv || "", collect: true }
                        }, 15000);
                        discoveryReady.add(worker.id);
                    }
                    catch (error) {
                        const message = String(error.message || error);
                        if ((0, FreshResults_1.transientResultReadError)(error))
                            unavailable.set(worker.id, message);
                        throw error;
                    }
                    finally {
                        if (finishWarmup) {
                            discoveryWarmups.delete(worker.id);
                            finishWarmup();
                        }
                    }
                    check();
                    if (response.queryComplete !== true || response.capabilities?.resultCollection !== 1)
                        throw Error("请更新此 Worker 的 Agent/Scheduler，以支持直接结果读取");
                    if (!Array.isArray(response.declaredJobs) || !response.declaredJobs.length || response.declaredJobs.some((job) => job.planHash !== plan.revision))
                        throw Error("服务器 PLAN 与当前本机声明不一致，未使用旧路径");
                    jobs = response.declaredJobs;
                    break;
                }
                catch (error) {
                    const message = String(error.message || error);
                    declarationErrors.push(plan.planFile + " · " + worker.id + "：" + message);
                    declarationIssues.push({ workerId: worker.id, message, affected: [plan.planFile] });
                }
            }
            if (!jobs)
                return undefined;
            const declared = jobs.map((job) => ({ planFile: (0, FreshResults_1.resultPath)(plan.planFile), index: Number(job.index), case: String(job.case), seed: Number(job.seed),
                output_dir: (0, FreshResults_1.resultPath)(job.output_dir), result_csv: job.result_csv ? (0, FreshResults_1.resultPath)(job.result_csv) : "", mode: plan.mode }));
            if (declared.some((job) => !Number.isInteger(job.index) || !Number.isInteger(job.seed) || !job.case || !["train", "test", "train_test"].includes(job.mode)))
                throw Error("PLAN_JOB_DECLARATION_INVALID");
            return { ...plan, jobs: declared };
        };
        // Bound pressure on slow tunnels and preserve PLAN order. All enabled Workers
        // still receive the complete declarations/file verification below.
        let processedPlans = 0, verifiedPlans = 0;
        for (let offset = 0; offset < inputs.length; offset += 4) {
            const settled = await Promise.allSettled(inputs.slice(offset, offset + 4).map(async (plan) => {
                try {
                    const value = await discover(plan);
                    if (value)
                        verifiedPlans++;
                    return value;
                }
                finally {
                    processedPlans++;
                    this.report({ message: "已处理 PLAN 声明 " + processedPlans + "/" + inputs.length + "；已核实 " + verifiedPlans + "；待核实 " + (processedPlans - verifiedPlans) });
                }
            }));
            const failed = settled.find(row => row.status === "rejected");
            if (failed?.status === "rejected")
                throw failed.reason;
            for (const row of settled)
                if (row.status === "fulfilled" && row.value)
                    plans.push(row.value);
            check();
        }
        timing.declarationsMs = Date.now() - discoveryStarted;
        const observationStarted = Date.now();
        const declarations = plans.flatMap(plan => plan.jobs.map(job => ({ ...job, collect: true })));
        const snapshots = await Promise.all(targets.map(async (worker) => {
            const values = [];
            try {
                for (let offset = 0; offset < Math.max(1, declarations.length); offset += 500) {
                    this.report({ message: "查询实际产物 · " + worker.id + " · job " + Math.min(offset, declarations.length) + "/" + declarations.length });
                    const value = await readTasks(worker.id, {
                        queries: [], declarations: declarations.slice(offset, offset + 500)
                    }, 30000, unavailable.has(worker.id) ? 1 : 3);
                    check();
                    if (value.queryComplete !== true || value.capabilities?.resultCollection !== 1)
                        throw Error(value.error || "请更新 Agent/Scheduler：直接结果查询不可用");
                    values.push(value);
                }
                return { workerId: worker.id, queryComplete: true, tasks: values.flatMap(value => value.tasks || []), declaredResults: values.flatMap(value => value.declaredResults || []) };
            }
            catch (error) {
                return { workerId: worker.id, queryComplete: false, error: String(error.message || error) };
            }
            finally {
                returnedWorkers.add(worker.id);
                reportPending();
            }
        }));
        check();
        timing.observationsMs = Date.now() - observationStarted;
        const receiveStarted = Date.now();
        let memoryRequests = 0, memoryFiles = 0, verifiedFiles = 0;
        const readUnavailable = new Map();
        const receive = async (workerId, files) => {
            // Only outputs actually being read can invalidate this query. Normal
            // dispatch of another job must not cancel already verified results.
            for (const plan of plans)
                for (const job of plan.jobs) {
                    if (!files.some(file => file.remotePath === job.result_csv || file.remotePath.startsWith(job.output_dir + "/")))
                        continue;
                    const key = ownerKey(job);
                    if (!readOwners.has(key))
                        readOwners.set(key, snapshotOwners.get(key));
                }
            check();
            if (readUnavailable.has(workerId))
                throw readUnavailable.get(workerId);
            this.report({ message: "核实 SimpleSFTP 能力 · " + workerId });
            const capability = await this.waitFor(h.simpleSftpCapability("sync.downloadMappedPaths"), requestSignal);
            check();
            if (capability.methodOptions?.["sync.downloadMappedPaths"]?.memoryOnly !== true
                || capability.methodOptions?.["sync.downloadMappedPaths"]?.memoryWrapperResults !== true)
                throw Error("请更新 SimpleSFTP：需要内存指标读取能力");
            const server = h.sftpServerOptions(targets.find((row) => row.id === workerId));
            const output = [];
            const batches = [];
            for (const file of files) {
                const batch = batches[batches.length - 1];
                if (batch && batch.reduce((sum, row) => sum + row.bytes, 0) + file.bytes <= 4 * 1024 * 1024)
                    batch.push(file);
                else
                    batches.push([file]);
            }
            for (const batch of batches) {
                this.report({ message: "内存读取指标 · " + workerId + " · 已核实 " + verifiedFiles + " 个文件；无有效进展上限 120 秒" });
                let response;
                try {
                    response = await retryRead(async () => {
                        memoryRequests++;
                        memoryFiles += batch.length;
                        return this.readMetrics(workerId, requestSignal, (readSignal, progress) => h.simpleSftpApiCall("sync.downloadMappedPaths", { server, localPath: root,
                            entries: batch.map(file => ({ ...file, localRelativePath: file.remotePath })), memoryOnly: true, metricsOnly: true, wrapperResults: true,
                            maxFileBytes: 4 * 1024 * 1024, maxBatchBytes: 4 * 1024 * 1024, confirm: true, pathConfirmed: true, signal: readSignal }, 0, progress));
                    });
                }
                catch (error) {
                    if ((0, FreshResults_1.transientResultReadError)(error) || error?.code === "RESULT_READ_IDLE")
                        readUnavailable.set(workerId, error);
                    throw error;
                }
                check();
                if (!response?.memoryOnly || response.ok === false || response.entries?.length !== batch.length)
                    throw Error("RESULT_MEMORY_READ_INCOMPLETE");
                for (const entry of response.entries) {
                    const file = batch.find(row => row.remotePath === entry.remotePath);
                    if (!file || typeof entry.dataBase64 !== "string" || entry.dataBase64.length > 4 * Math.ceil(file.bytes / 3))
                        throw Error("RESULT_MEMORY_READ_UNDECLARED");
                    const bytes = Buffer.from(entry.dataBase64, "base64");
                    if (bytes.toString("base64") !== entry.dataBase64 || bytes.length !== file.bytes || entry.sha256 !== file.sha256 || entry.bytes !== file.bytes)
                        throw Error("RESULT_CONTENT_CHANGED: " + file.remotePath);
                    output.push({ remotePath: file.remotePath, text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) });
                }
                verifiedFiles += batch.length;
                this.report({ message: "内存读取指标 · " + workerId + " · 已核实 " + verifiedFiles + " 个文件" });
            }
            return output;
        };
        // Queue metadata supplies provenance/ownership only, never result bytes or proof.
        const queued = queuedPlans(), bindings = runBindings();
        snapshotOwners = new Map(bindings.map(row => [ownerKey(row), JSON.stringify(row)]));
        const columnMappingPreviews = {};
        const result = await (0, FreshResults_1.collectFreshResults)(plans, snapshots, receive, (text, job) => h.parseFreshResultMetric(text, job, (preview) => {
            columnMappingPreviews[job.planFile] ||= preview;
        }), h.resultAdapterRules().planDatasetMapping || {}, current, bindings);
        check();
        timing.metricsMs = Date.now() - receiveStarted;
        // A failed declaration cannot make an entire PLAN silently disappear from a new export.
        result.errors.push(...declarationErrors);
        for (const plan of inputs.filter((row) => !plans.some(item => item.planFile === row.planFile))) {
            result.jobs.push({ planFile: plan.planFile, index: -1, case: "", seed: 0, outputDir: "", state: "unknown", error: "无法核实当前 PLAN 声明" });
        }
        if (inputs.length && !plans.length)
            result.querySucceeded = false;
        // Successful metadata is not a successful result read. Preserve the last
        // export when every job remains unknown after a failed receive.
        if (result.jobs.length && result.jobs.every(job => job.state === "unknown"))
            result.querySucceeded = false;
        for (const plan of inputs) {
            if ((0, FreshResults_1.resultDigest)(await fs.readFile(path.join(root, (0, FreshResults_1.resultPath)(plan.planFile)), "utf8")) !== plan.revision)
                throw Error("PLAN 已变化，未发布过期结果。");
        }
        check();
        const publicationStarted = Date.now();
        this.report({ message: scoped ? "生成所选 PLAN 结果（不覆盖整批导出）…" : "生成并保存本机结果表格…" });
        const rules = h.resultAdapterRules();
        const derived = rules.derivedMetric ? { ...rules.derivedMetric, metric: (0, ProjectResultTables_1.canonicalMetricName)(rules.derivedMetric.metric, rules.metricAliases) } : undefined;
        const tables = { ...(0, FreshResults_1.freshResultTables)(result, plans, derived),
            ...Object.fromEntries(Object.entries((0, FreshResults_1.freshResultTables)(result, plans, derived, true)).map(([key, value]) => ["review/" + key, value])) };
        const directory = h.resultCsvDirectory || "experiments/results";
        const published = scoped ? false : await (0, LatestResultExport_1.publishLatestResult)(root, directory, result, tables, current);
        check();
        timing.publicationMs = Date.now() - publicationStarted;
        const participating = new Set([...queued.map((plan) => plan.planFile),
            ...result.jobs.filter(job => job.state !== "missing" && (job.commandId || job.error || job.state === "conflict" || job.executionState === "running")).map(job => job.planFile)]);
        const coverage = Object.fromEntries(inputs.map((plan) => [String(plan.planFile), {
                included: participating.has(plan.planFile),
                expected: plans.find(row => row.planFile === plan.planFile)?.jobs.length || plan.jobCount || 0,
                completed: result.jobs.filter(job => job.planFile === plan.planFile && job.state === "complete" && job.aggregationState === "eligible").length,
                artifactsComplete: result.jobs.filter(job => job.planFile === plan.planFile && job.state === "complete").length,
                reviewRequired: result.jobs.filter(job => job.planFile === plan.planFile && job.state === "complete" && job.aggregationState === "review_required").length
            }]));
        const issues = [...declarationIssues,
            ...result.jobs.filter(job => job.error).map(job => ({ workerId: job.workerId || "", message: job.error, affected: [job.planFile + " · " + job.case + "/" + job.seed] }))];
        const issueGroups = [...issues.reduce((groups, issue) => {
                const key = JSON.stringify([issue.workerId, issue.message]);
                const group = groups.get(key) || { ...issue, affected: [] };
                group.affected.push(...issue.affected);
                groups.set(key, group);
                return groups;
            }, new Map()).values()];
        const report = { source: "active_query", scope: scoped ? "selected_plans" : "all_plans", exported: published, columnMappingPreviews,
            observedAt: result.observedAt, current: scoped ? result.querySucceeded : published, merged: published, downloaded: result.records.length > 0, planCoverage: coverage,
            issueGroups, counts: { plans: inputs.length, includedPlans: new Set(result.records.map(row => row.planFile)).size,
                completeJobs: result.jobs.filter(job => job.state === "complete").length,
                unknownJobs: result.jobs.filter(job => job.index >= 0 && (job.state === "unknown" || job.state === "conflict")).length
                    + inputs.filter((plan) => !plans.some(row => row.planFile === plan.planFile)).reduce((sum, plan) => sum + Number(plan.jobCount || 0), 0),
                unverifiedPlans: inputs.filter((plan) => !plans.some(row => row.planFile === plan.planFile)).length,
                unfinishedJobs: result.jobs.filter(job => job.state !== "complete" && job.state !== "unknown" && job.state !== "conflict").length,
                queryIssues: result.errors.length },
            queryTiming: timing, memoryRequests, memoryFiles,
            plans: plans.map(plan => plan.planFile), discovered: inputs.length, included: [...new Set(result.records.map(row => row.planFile))],
            missing: result.jobs.filter(job => participating.has(job.planFile) && job.state !== "complete").map(job => job.planFile + " · " + job.case + "/" + job.seed + "：" + (job.error || job.state)),
            skipped: result.errors, jobs: result.jobs, completed: result.jobs.filter(job => job.state === "complete" && job.aggregationState === "eligible").length,
            reviewRequired: result.jobs.filter(job => job.state === "complete" && job.aggregationState === "review_required").length,
            artifactsComplete: result.jobs.filter(job => job.state === "complete").length, expected: Object.values(coverage).filter(row => row.included).reduce((sum, row) => sum + row.expected, 0),
            catalogExpected: Object.values(coverage).reduce((sum, row) => sum + row.expected, 0),
            unobservedDeclarations: Object.values(coverage).filter(row => !row.included).reduce((sum, row) => sum + row.expected, 0),
            tables: Object.values(tables).map(table => ({ tableKey: table.tableKey, dataset: table.dataset, relativePath: table.relativePath, markdownPath: table.markdownPath })),
            results: result.records.map(row => ({ planFile: row.planFile, workerId: row.workerId, runId: row.runId, dimensions: { case: row.case, seed: row.seed, method: row.method,
                    dataset: row.dataset, rate_percent: row.rate, eval_protocol: row.endpoint, split: row.split || "", fold: row.fold || "" }, metrics: (0, ProjectResultTables_1.metricsWithMetadata)(row), sourceFiles: [{ path: row.jobDir }],
                aggregationState: result.jobs.find(job => job.commandId === row.runId)?.aggregationState,
                workflowId: row.workflowId, revision: row.revision, codeFingerprint: row.codeFingerprint, executionWorkerId: row.executionWorkerId,
                completionState: result.jobs.find(job => job.commandId === row.runId)?.completionState,
                runtimeDiagnostics: result.jobs.find(job => job.commandId === row.runId)?.runtimeDiagnostics })) };
        if (!scoped)
            h.resultsSummary = report;
        const { results: _records, tables: _tables, jobs: _jobs, columnMappingPreviews: _previews, ...brief } = report;
        if (!scoped)
            h.resultSyncReport = brief;
        if (published)
            await h.refreshLocalResultCatalogForProject(context);
        check();
        timing.totalMs = Date.now() - started;
        h.postState?.();
        return report;
    }
}
exports.ResultCollectionHost = ResultCollectionHost;
