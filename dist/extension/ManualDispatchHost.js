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
exports.ManualDispatchHost = void 0;
const nativeVscode = __importStar(require("vscode"));
const ConfirmationWindow_1 = require("../mcp/ConfirmationWindow");
const vscode = (0, ConfirmationWindow_1.withChatConfirmation)(nativeVscode);
const node_crypto_1 = require("node:crypto");
const ManualJobDispatch_1 = require("../features/ManualJobDispatch");
const PulledTaskControl_1 = require("../features/PulledTaskControl");
const PlanRunHost_1 = require("./PlanRunHost");
const PlanCodeScopeHost_1 = require("./PlanCodeScopeHost");
const Invocation_1 = require("../mcp/Invocation");
class ManualDispatchHost {
    host;
    root;
    static selections = new WeakMap();
    static transferReservations = new WeakMap();
    gpuSnapshot;
    constructor(host, root) {
        this.host = host;
        this.root = root;
    }
    async reserveTransfer(workflowId) {
        const h = this.host, key = this.root + "\0" + workflowId;
        if (h.manualDispatchInFlight.has(key) || h.manualDispatchInFlight.has(this.root + "\0server-queue")
            || h.manualDispatchReviewKeys?.size || ManualDispatchHost.selections.get(h)?.has(key))
            throw Error("已有派发或产物审核正在处理；原任务未召回。");
        const token = {};
        let reservations = ManualDispatchHost.transferReservations.get(h);
        if (!reservations) {
            reservations = new Map();
            ManualDispatchHost.transferReservations.set(h, reservations);
        }
        reservations.set(key, token);
        h.manualDispatchInFlight.add(key);
        try {
            if (h.distributedQueueTickPromise)
                await h.distributedQueueTickPromise;
        }
        catch (error) {
            reservations.delete(key);
            h.manualDispatchInFlight.delete(key);
            throw error;
        }
        return { token, release: () => { if (reservations.get(key) === token) {
                reservations.delete(key);
                h.manualDispatchInFlight.delete(key);
                h.postState();
            } } };
    }
    ports(requireOriginalObservation = false, assertTransport, scoped = false, beforeSubmit) {
        const h = this.host, context = h.captureProjectContext(), client = h.client, stopEpoch = h.distributedPlanStopEpoch;
        const targets = () => JSON.stringify([h.effectiveConnectionMode?.(), h.workerActionTargets().map((w) => [w.id, w.host, w.port, w.user, w.project_dir, w.local_agent_url, w.agent_runtime_dir, w.conda_env])]);
        const targetKey = targets();
        const isCurrent = () => h.projectContextIsCurrent(context) && context.root === this.root && h.client === client && targets() === targetKey && vscode.workspace.workspaceFolders?.[0]?.uri.fsPath === this.root && h.distributedPlanStopEpoch === stopEpoch;
        const assertCurrent = () => {
            if (!isCurrent())
                throw Error("项目、连接或停止请求已变化，未继续派发；已保存的原项目意图请返回原项目核查。");
            beforeSubmit?.();
            Invocation_1.mcpInvocation.getStore()?.permission("experiment");
        };
        const observeOriginal = async (p, j) => {
            assertCurrent();
            const observed = await (0, PulledTaskControl_1.queryTask)(client, p, j, 8000, { executionOnly: true });
            assertCurrent();
            const { task, snapshot } = observed, obs = task.observation;
            // A missing pane is not a stop receipt. Only a fresh, bound observation can proceed to the exact cancellation fence.
            const missing = !scoped && j.status === "unknown" && j.executionState === "missing" && !j.statusQueryError
                && (0, PulledTaskControl_1.taskQuery)(p, j).socketPath && snapshot.executionOnly === true && task.executionState === "missing"
                && obs.tmux === null && !obs.executionQueryError && !obs.cancelQueryError && typeof obs.cancelled === "boolean";
            if (!missing && !["failed", "exited"].includes(observed.state.execution) && !(obs.cancelled === true && !obs.tmux && !obs.executionQueryError && !obs.cancelQueryError))
                throw Error("原任务终态未核实，未重新派发。");
        };
        const ports = {
            load: () => h.loadDistributedQueue(this.root), save: async (q, options) => { assertCurrent(); const receipt = await h.saveDistributedQueue(this.root, q, { ...options, projectContextCurrent: isCurrent, recallAssertCurrent: assertCurrent }); assertCurrent(); h.postState(); return receipt; },
            commitReview: async (mutate, release = false) => {
                // A transfer can release its own preparing batch after the caller disconnects.
                const guarded = !release || (!beforeSubmit && !!Invocation_1.mcpInvocation.getStore());
                if (guarded)
                    assertCurrent();
                await h.saveDistributedQueue(this.root, undefined, { controlMutation: true, projectContextCurrent: isCurrent, ...(guarded ? { recallAssertCurrent: assertCurrent } : {}), mutateLatest: (latest) => { if (guarded)
                        assertCurrent(); const next = mutate(latest); return release ? next : { ...next }; } });
                if (guarded)
                    assertCurrent();
                if (isCurrent())
                    h.postState();
            },
            assertCurrent, allowAutomaticFallback: !scoped && !requireOriginalObservation,
            online: id => h.enabledWorkerConfigs().some((w) => w.id === id) && h.lastWorkerProbes?.[id]?.status === "ok",
            supports: id => h.lastWorkerProbes?.[id]?.capabilities?.endpoints?.manualDispatch === 1,
            newCommandId: () => (0, node_crypto_1.randomUUID)().replace(/-/g, ""),
            ...(requireOriginalObservation ? { observeOriginal } : {}),
            prepare: async (plan) => {
                assertCurrent();
                if (assertTransport) {
                    await assertTransport();
                    assertCurrent();
                }
                h.assertExecutionWorkersReady();
                h.assertExecutionAgentProjectsReady({ options: { workers: h.workerActionTargets() } });
                const specific = plan.jobs.filter(j => j.manualDispatch?.stage === "preparing" && j.manualDispatch.gpuSelection !== "automatic");
                const gpu = specific.length ? (this.gpuSnapshot || await client.getGpu({ userInitiated: true })) : {};
                assertCurrent();
                for (const j of specific) {
                    const p = j.manualDispatch, rows = Array.isArray(gpu[p.workerId]) ? gpu[p.workerId] : [];
                    if (!rows.some((r) => String(r.index ?? r.gpu_id ?? r.gpuId ?? r.id) === p.gpuId))
                        throw Error("目标 GPU 不可见：" + p.workerId + " · GPU " + p.gpuId + "；未停止原任务或审核产物。");
                }
                const preparing = plan.jobs.filter(j => j.manualDispatch?.stage === "preparing");
                const placements = [...new Set(preparing.map(j => j.manualDispatch.workerId))];
                // A declared branch HEAD binds the entire synchronized tree, not the inferred dependency subset.
                const boundBranch = plan.gitProvenance?.localCommit && plan.executionSource && preparing.every(j => j.command?.trim());
                if (!boundBranch && placements.length && placements.every(id => (0, PlanCodeScopeHost_1.supportsPlanCodeScope)(h, id))) {
                    for (const id of placements) {
                        assertCurrent();
                        let source;
                        try {
                            source = await (0, PlanCodeScopeHost_1.verifyWorkerPlanSource)(h, id, { ...plan }, context.signal);
                        }
                        catch (error) {
                            assertCurrent();
                            throw error;
                        }
                        assertCurrent();
                        plan.executionSource = source;
                        await (0, PlanCodeScopeHost_1.verifyLocalPlanSource)(this.root, source, h.projectFileObservationIndex?.());
                        assertCurrent();
                    }
                }
                else {
                    await h.ensureCodeReadyForRun(context, [], undefined, undefined, undefined, assertCurrent);
                    assertCurrent();
                    if (!plan.codeFingerprint || h.lastCodeSyncState?.fingerprint !== plan.codeFingerprint)
                        throw Error(boundBranch
                            ? "声明命令的同步代码版本与入队时不一致，未派发。"
                            : "需更新目标 Agent/Scheduler 按本 PLAN 依赖核实源码；项目整体版本变化不能证明本 job 的源码变化。");
                }
                await Promise.all(h.enabledWorkerConfigs().map(async (w) => {
                    assertCurrent();
                    if (h.readWorkerTaskSnapshot)
                        await h.readWorkerTaskSnapshot(w.id, { fresh: true, signal: context.signal, ...(Invocation_1.mcpInvocation.getStore() ? { assertCurrent } : {}) });
                    else {
                        const snapshot = await client.getWorkerTasks(w.id);
                        assertCurrent();
                        h.lastWorkerTaskSnapshots.set(this.root + "\u0000" + w.id, { ...snapshot, fetchedAt: new Date().toISOString() });
                    }
                }));
                assertCurrent();
            },
            stop: async (p, j) => {
                assertCurrent();
                if (assertTransport) {
                    await assertTransport();
                    assertCurrent();
                }
                if (requireOriginalObservation)
                    await observeOriginal(p, j);
                await (0, PulledTaskControl_1.stopPulledTask)(client, p, j, (0, node_crypto_1.randomUUID)().replace(/-/g, ""));
                assertCurrent();
            },
            review: async (p, j) => { if (assertTransport) {
                await assertTransport();
                assertCurrent();
            } return this.review(p, j, scoped, assertTransport, beforeSubmit); },
            send: async (p, j) => { assertCurrent(); if (assertTransport) {
                await assertTransport();
                assertCurrent();
            } return h.sendDistributedJob(p, j, j.workerId, j.gpuId, j.commandId); },
            releaseUnsent: async (plan, job, error) => {
                assertCurrent();
                await h.releaseUnsentDistributedJob(this.root, plan, job, error);
                assertCurrent();
                h.postState();
            },
            reportUnknownSend: (commandId, message) => { assertCurrent(); h.recordActionError({ command: "distributedSubmissionTransport", commandId, message }); },
            tick: batch => {
                assertCurrent();
                return (0, ManualJobDispatch_1.dispatchReadyManualJobs)(ports, batch);
            },
        };
        return ports;
    }
    async dispatch(params, fromUi = false) {
        const h = this.host, context = h.captureProjectContext(), client = h.client, inFlight = h.manualDispatchInFlight;
        if (!fromUi && params.confirm !== true)
            throw Error("CONFIRM_REQUIRED：请确认所选 job、服务器和 GPU。");
        const workflowId = String(params.workflowId || params.planId || ""), indices = Array.isArray(params.indices) ? params.indices : [params.jobIndex];
        if (h.manualDispatchReviewKeys?.size)
            throw Error("请先完成或取消当前产物审核；其他任务仍会自动调度。");
        let selections = ManualDispatchHost.selections.get(h);
        if (!selections) {
            selections = new Set();
            ManualDispatchHost.selections.set(h, selections);
        }
        const key = this.root + "\0" + workflowId;
        const transferHeld = !!params.transferReservation && ManualDispatchHost.transferReservations.get(h)?.get(key) === params.transferReservation;
        if ((h.manualDispatchInFlight.has(key) && !transferHeld) || selections.has(key))
            throw Error("这批任务正在处理，请勿重复点击。");
        if (h.manualDispatchInFlight.has(this.root + "\0server-queue"))
            throw Error("剩余 job 正在按配额派发服务器队列，请等待本批结果。");
        let workerId = String(params.workerId || ""), gpuId = params.gpuId === undefined ? "" : String(params.gpuId), gpuSelection = params.gpuSelection;
        const scopedRequest = params.suppressAutomaticTick === true || !!Invocation_1.mcpInvocation.getStore();
        const ports = this.ports(params.retryExact === true, params.assertTransport, scopedRequest, params.beforeSubmit);
        let acquired = false;
        selections.add(key);
        try {
            if (fromUi && !workerId) {
                const saved = await h.loadDistributedQueue(this.root), plan = saved.plans.find((p) => p.id === workflowId);
                ports.assertCurrent();
                const placements = indices.map((i) => plan?.jobs.find((j) => j.index === i)?.manualDispatch);
                const first = placements[0];
                if (first?.stage === "preparing" && placements.every((p) => p?.workerId === first.workerId && p?.gpuId === first.gpuId)) {
                    workerId = first.workerId;
                    gpuId = first.gpuId;
                    gpuSelection = first.gpuSelection;
                }
            }
            if (fromUi && !workerId) {
                const picked = await vscode.window.showQuickPick(h.enabledWorkerConfigs().map((w) => ({ label: w.displayName || w.id, description: w.id + (h.lastWorkerProbes?.[w.id]?.status === "ok" ? " · 已连接" : " · 未连接"), id: w.id })), { title: "手动派发：选择服务器", ignoreFocusOut: true });
                ports.assertCurrent();
                if (!picked)
                    return { status: "cancelled" };
                workerId = picked.id;
            }
            if (!h.enabledWorkerConfigs().some((w) => w.id === workerId))
                throw Error("目标 Worker 未启用或不存在：" + workerId);
            if (fromUi && !gpuId && gpuSelection !== "automatic") {
                let snapshot = h.client.currentState?.().gpu || h.lastRealtimeState?.gpu || {};
                try {
                    snapshot = await h.client.getGpu({ userInitiated: true });
                    this.gpuSnapshot = snapshot;
                }
                catch { }
                ports.assertCurrent();
                const rows = Array.isArray(snapshot[workerId]) ? snapshot[workerId] : [];
                const tasks = h.lastWorkerTaskSnapshots?.get(this.root + "\u0000" + workerId)?.tasks || [];
                const picked = await vscode.window.showQuickPick([{ label: "此服务器自动派发", id: "", gpuSelection: "automatic", description: "仅等待此 Worker 的可用显卡；遵守显存阈值、预算与并行上限" }, ...rows.map((r) => ({ label: "GPU " + String(r.index ?? r.gpu_id ?? r.gpuId ?? r.id), id: String(r.index ?? r.gpu_id ?? r.gpuId ?? r.id),
                        description: String(r.name || "") + " · 显存 " + String(r.memoryUsedMb ?? r.memoryUsed ?? r.memory_used_mb ?? "?") + "/" + String(r.memoryTotalMb ?? r.memoryTotal ?? r.memory_total_mb ?? "?") + " MB · 利用率 " + String(r.utilizationPercent ?? r.utilization ?? r.utilization_gpu ?? "?") + "% · 任务 " + tasks.filter((t) => !['completed', 'failed', 'cancelled'].includes(t.status) && String(t.gpuId ?? t.observation?.tmux?.gpuId ?? "") === String(r.index ?? r.gpu_id ?? r.gpuId ?? r.id)).length }))], { title: "选择此服务器自动派发或指定 GPU", ignoreFocusOut: true });
                ports.assertCurrent();
                if (!picked)
                    return { status: "cancelled" };
                gpuId = picked.id;
                gpuSelection = picked.gpuSelection;
            }
            ports.assertCurrent();
            const preparationWorkerIds = h.enabledWorkerConfigs().map((w) => String(w.id));
            const preparationTargets = h.workerActionTargets().filter((w) => preparationWorkerIds.includes(w.id));
            if (preparationTargets.length !== preparationWorkerIds.length)
                throw Error("无法核实全部启用 Worker 的准备目标，未派发。");
            if (Array.isArray(params.preparationWorkerIds) && (params.preparationWorkerIds.length !== preparationWorkerIds.length
                || preparationWorkerIds.some((id) => !params.preparationWorkerIds.includes(id))))
                throw Error("准备 Worker 范围已变化，未派发。");
            if (params.suppressAutomaticTick !== true && params.retryExact !== true) {
                const detail = preparationTargets.map((w) => `${w.id} · ${w.user || ""}@${w.host || ""}:${w.port || ""} · ${w.project_dir || ""}`).join("\n");
                const answer = await vscode.window.showWarningMessage(`项目：${this.root}\n任务目标：${workerId} · ${gpuSelection === "automatic" ? "自动选卡" : "GPU " + gpuId}\n本次准备全部启用 Worker：\n${detail}`, { modal: true }, "确认准备并派发");
                ports.assertCurrent();
                if (answer !== "确认准备并派发")
                    return { status: "cancelled", message: "准备和派发已取消，未发送。", taskWorkerId: workerId, preparationWorkerIds };
            }
            if ((h.manualDispatchInFlight.has(key) && !transferHeld) || h.manualDispatchInFlight.has(this.root + "\0server-queue") || h.manualDispatchReviewKeys?.size)
                throw Error("已有派发或产物审核正在处理，请等待本批结果。");
            if (!transferHeld) {
                h.manualDispatchInFlight.add(key);
                acquired = true;
            }
            if (h.distributedQueueTickPromise)
                await h.distributedQueueTickPromise;
            ports.assertCurrent();
            const result = await (0, ManualJobDispatch_1.dispatchManualJobs)(ports, { workflowId, indices, workerId, gpuId, gpuSelection, expectedCommands: params.expectedCommands,
                expectedNextCommands: params.expectedNextCommands, expectedDeclaration: params.expectedDeclaration, stopRunning: fromUi || params.stopRunning === true });
            return { ...result, taskWorkerId: workerId, preparationWorkerIds };
        }
        finally {
            selections.delete(key);
            if (acquired) {
                inFlight.delete(key);
                if (h.projectContextIsCurrent(context) && h.client === client)
                    h.postState();
            }
        }
    }
    async review(plan, jobs, scoped = false, assertTransport, beforeSubmit) {
        const h = this.host, context = h.captureProjectContext(), client = h.client, reviewPorts = this.ports(false, undefined, scoped, beforeSubmit), body = { planFile: plan.planFile, planRevision: plan.revision, options: {}, distributedSkipJobIndices: [],
            workerSubmissionSnapshots: [], runReplacement: {} };
        const assertReviewCurrent = () => { reviewPorts.assertCurrent(); if (scoped)
            Invocation_1.mcpInvocation.getStore()?.permission("sync"); };
        body.runConfirmationWaitLocal = async (work) => {
            const batchKey = this.root + "\0server-queue", key = h.manualDispatchInFlight.has(batchKey) ? batchKey : this.root + "\0" + plan.id;
            if (!h.manualDispatchInFlight.has(key))
                return work();
            const ports = this.ports();
            ports.assertCurrent();
            const reviewKeys = h.manualDispatchReviewKeys ||= new Set(), inFlight = h.manualDispatchInFlight;
            reviewKeys.add(key);
            inFlight.delete(key);
            h.postState();
            // The regular scheduler may run during review. This action must not start a global sweep.
            try {
                const result = await work();
                if (assertTransport)
                    await assertTransport();
                return result;
            }
            finally {
                reviewKeys.delete(key);
                if (!h.projectContextIsCurrent(context) || h.client !== client)
                    throw Error("项目或连接已变化，请返回原项目核查审核结果。");
                inFlight.add(key);
                if (h.distributedQueueTickPromise)
                    await h.distributedQueueTickPromise;
                ports.assertCurrent();
            }
        };
        const validation = { execution_mode: plan.executionMode, result_path_policy: plan.resultPathPolicy,
            jobs: jobs.map(j => ({ index: j.index, case: j.case, seed: j.seed, command: j.command, working_dir: j.workingDirectory,
                output_dir: j.outputDir, outputs: j.outputs, result_csv: j.collectionResultCsv })) };
        assertReviewCurrent();
        if (assertTransport)
            await assertTransport();
        await h.assertPlanSubmissionWorkers(body, { validation }, assertReviewCurrent, context.signal);
        assertReviewCurrent();
        if (assertTransport)
            await assertTransport();
        try {
            await new PlanRunHost_1.PlanRunHost(h, this.root).replace(plan, body, validation, assertReviewCurrent);
            assertReviewCurrent();
            // r82：审核结果成对透传——accepted 可派发，blocked（隔离未完成/核验未知，带 stage/code）交派发层
            // 打 job 级阻断标记。此前只回 assignedExperimentIndices，阻断 job 被派发层当普通未完成 job 处理，
            // 正是现场"排除又派发"的入口之一；取消仍返回 false（未移动任何文件）。
            const blocked = body.runReplacement?.blocked || [];
            return { accepted: body.assignedExperimentIndices || [],
                blocked: blocked.map((row) => ({ index: Number(row.index), reason: String(row.reason || ""), stage: row.stage, code: row.code, operationId: row.operationId, codes: row.codes, busyOnly: row.busyOnly })) };
        }
        catch (error) {
            if (error.apiData?.code === "REPLACEMENT_CANCELLED")
                return false;
            throw error;
        }
    }
}
exports.ManualDispatchHost = ManualDispatchHost;
