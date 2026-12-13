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
exports.PlanRunHost = void 0;
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const StateStore_1 = require("../state/StateStore");
const PlanCleanup_1 = require("../features/PlanCleanup");
const PlanRunReplacement_1 = require("../features/PlanRunReplacement");
const DistributedPlanQueue_1 = require("../features/DistributedPlanQueue");
const PlanCodeScopeHost_1 = require("./PlanCodeScopeHost");
const Invocation_1 = require("../mcp/Invocation");
const ProjectStatePaths_1 = require("../features/ProjectStatePaths");
/** Local recoverable inputs, never authority for a remote process or a result. */
class PlanRunHost {
    host;
    root;
    constructor(host, root) {
        this.host = host;
        this.root = root;
    }
    // r17-A: in-flight submission receipts live inside the CONSUMED project; one directory per
    // projectRoot so parallel projects never share or clean each other's receipts.
    file(id) { return path.join((0, ProjectStatePaths_1.projectStateDir)(this.root, "simple-experiment"), "run-submissions", (0, PlanCleanup_1.cleanupDigest)(this.root), (0, PlanCleanup_1.cleanupDigest)(id) + ".json"); }
    /** One-time byte-exact copy of whitelisted legacy receipts (known exact legacy directory);
     * legacy files are never modified or deleted. */
    receiptsMigration;
    /** One fixed completion fact per (projectRoot, receipts directory) — never per-token tombstones. */
    receiptsMigrationMarker() { return (0, ProjectStatePaths_1.projectStateFile)(this.root, "simple-experiment", "migrations", "run-submissions-" + (0, PlanCleanup_1.cleanupDigest)(this.root) + ".done.json"); }
    ensureReceiptsMigrated() {
        if (!this.receiptsMigration)
            this.receiptsMigration = (0, ProjectStatePaths_1.ensureProjectDirectorySnapshotsMigrated)(this.root, path.join(this.host.context.globalStorageUri.fsPath, "run-submissions", (0, PlanCleanup_1.cleanupDigest)(this.root)), path.join((0, ProjectStatePaths_1.projectStateDir)(this.root, "simple-experiment"), "run-submissions", (0, PlanCleanup_1.cleanupDigest)(this.root)), /^[a-f0-9]{64}\.json$/, this.receiptsMigrationMarker()).catch((error) => { this.receiptsMigration = undefined; throw error; });
        return this.receiptsMigration;
    }
    /** Submission success never authorizes deleting project machine state.
     * Keep the exact receipt byte-for-byte, including keep_existing submissions.
     * Use the migration lease so another window cannot race import with this check.
     * This check neither consults remote jobs nor creates a recovery/cleanup intent. */
    async retainSettled(id, successFact) {
        if (!id)
            return "not-found";
        if (successFact !== "submission-succeeded")
            return "no-success-fact"; // 无终态依据绝不删除：缺事实=明确保留，不默认无引用
        const marker = this.receiptsMigrationMarker();
        const file = this.file(id);
        await this.ensureReceiptsMigrated();
        return await (0, ProjectStatePaths_1.withProjectStateMigrationLease)(this.root, marker, "plan-receipt-retain", "保留已成功的提交恢复记录", async () => {
            try {
                await fs.stat(marker);
            }
            catch (error) {
                if (error?.code === "ENOENT")
                    return "pending-migration";
                throw error;
            }
            let value;
            try {
                value = JSON.parse(await fs.readFile(file, "utf8"));
            }
            catch (error) {
                if (error?.code === "ENOENT")
                    return "not-found";
                return "invalid-record"; // 损坏记录保留：不删除读不懂的事实，交恢复语义处理
            }
            if (value?.root !== this.root || value?.operationId !== id)
                return "foreign-record";
            return "retained";
        });
    }
    async load(id) {
        await this.ensureReceiptsMigrated();
        let value;
        try {
            value = JSON.parse(await fs.readFile(this.file(id), "utf8"));
        }
        catch (error) {
            if (error?.code === "ENOENT" || error instanceof SyntaxError)
                throw Object.assign(new Error("SUBMISSION_RECOVERY_UNKNOWN：原提交恢复记录不存在或已损坏；请查询原任务及队列，未确认前不要重新提交。"), { code: "SUBMISSION_RECOVERY_UNKNOWN" });
            throw error;
        }
        if (!value || typeof value !== "object" || !value.input || !value.recovery || !value.replacement)
            throw Object.assign(new Error("SUBMISSION_RECOVERY_UNKNOWN：原提交恢复记录不完整；请查询原任务及队列。"), { code: "SUBMISSION_RECOVERY_UNKNOWN" });
        if (value.root !== this.root || value.operationId !== id)
            throw Error("提交恢复记录不属于当前项目。");
        return value;
    }
    async save(body, options) {
        const id = body.submissionOperationIdLocal;
        if (!id)
            return;
        const input = {};
        for (const key of ["workspace", "command", "planFile", "planId", "selectedPlanId", "selectedWorkerIds", "debugMode", "planRevision", "schedulerOwnerWorkerId", "gitProvenance", "options", "schedulingMode",
            "existingOutputCount", "existingOutputChoice", "distributedSkipJobIndices", "assignedExperimentIndices", "submissionWorkflowId"])
            if (body[key] !== undefined)
                input[key] = body[key];
        input.planFile = (0, PlanCleanup_1.cleanupRelative)(body.planFile || body.options?.planFile);
        const safeInput = JSON.parse(JSON.stringify(input, (key, item) => /token|password|credential|privateKey|authorization/i.test(key) ? undefined : item));
        const value = { root: this.root, operationId: id, input: safeInput, recovery: body.runRecovery || {}, replacement: body.runReplacement || {} };
        // Cleanup preview tokens are opaque approvals; server credentials never enter the input.
        if (value.input.options) {
            delete value.input.options.workers;
            delete value.input.options.agentToken;
            delete value.input.options.env;
        }
        const assertCurrent = options?.assertCurrent;
        await (0, StateStore_1.atomicWriteText)(this.file(id), JSON.stringify(value), { beforeRename: assertCurrent ? async () => assertCurrent() : undefined });
    }
    /** Hold key normalization: empty CSV "" and undefined are equivalent, matching the declaration-key write path. */
    static holdOutputKey(output, csv) {
        return String(output ?? "").replace(/\\/g, "/") + String.fromCharCode(0) + String(csv ?? "");
    }
    /**
     * Apply retired marks for confirmed hold targets and report declared targets that no longer exist in the queue;
     * never silently skips a mismatch. The only exemption is a target whose own queue declaration the user already
     * confirmed cleared: a formal cleared record (resultPathPolicy "declared" as written by removeConfirmedDistributedPlan,
     * valid clearedAt, exact canonical project, same plan file) with no active receipt observed back from a Worker.
     * Such a target has no queue fact left to fence — the user-confirmed isolation is the separation fact.
     * Any unknown, incomplete, foreign-project, non-formal or reactivated record stays fail closed.
     */
    static normalizeHoldTargets(selected, queue, planFile, projectId) {
        const wanted = new Set((selected || []).map(row => PlanRunHost.holdOutputKey(row.output_dir, row.result_csv)));
        const matched = new Set();
        const next = { ...queue, plans: (queue?.plans || []).map((old) => ({ ...old, jobs: (old?.jobs || []).map((job) => {
                    const key = PlanRunHost.holdOutputKey(job.outputDir, job.collectionResultCsv);
                    if (!wanted.has(key))
                        return job;
                    matched.add(key);
                    return { ...job, outputRetiredAt: job.outputRetiredAt || new Date().toISOString(), artifacts: undefined,
                        mirroredWorkerIds: [], fragmentWorkerIds: [] };
                }) })) };
        const relative = (value) => String(value ?? "").replace(/\\/g, "/");
        const cleared = planFile && projectId ? new Set((queue?.clearedJobs || []).filter((row) => row
            && row.resultPathPolicy === "declared" && typeof row.projectId === "string" && row.projectId === projectId
            && typeof row.clearedAt === "string" && Number.isFinite(Date.parse(row.clearedAt)) && !row.activeReceiptObservedAt
            && relative(row.planFile) === relative(planFile))
            .map((row) => PlanRunHost.holdOutputKey(row.outputDir, row.collectionResultCsv))) : new Set();
        return { queue: next, missing: [...wanted].filter(key => !matched.has(key) && !cleared.has(key)) };
    }
    async replace(plan, body, validation, assertCallerCurrent, branch) {
        // Old direct-overwrite inputs never survive a failed or cancelled isolation review.
        // The only launch authorization is the completed exact-path replacement flow.
        body.overwrite = false;
        body.overwriteExisting = false;
        if (body.options) {
            body.options.overwrite = false;
            body.options.overwriteExisting = false;
        }
        const h = this.host, cleanup = h.planCleanupHost(branch), jobs = validation.jobs, context = branch ? { root: branch.root, signal: branch.signal } : h.captureProjectContext();
        const targets = () => branch ? branch.targets : h.workerActionTargets();
        const currentNodes = () => targets().map((row) => [row.id, row.host, row.port, row.user, row.project_dir, ...(row.sshBinding ? [row.sshBinding] : [])]);
        // Health checks rebuild the client even when its physical targets stay the
        // same. Bind confirmation to the project and actual configured endpoints.
        const connectionKey = () => (0, PlanCleanup_1.cleanupDigest)([branch ? branch.connectionSnapshot : h.effectiveConnectionMode(), targets().map((row) => [row.id, row.host, row.port, row.user, row.project_dir, row.local_agent_url, row.agent_runtime_dir, row.conda_env, ...(row.sshBinding ? [row.sshBinding] : [])])]);
        const connection = connectionKey();
        const assertCurrent = () => {
            assertCallerCurrent?.();
            if (branch)
                branch.assertCurrent();
            if (context.root !== this.root || (!branch && !h.projectContextIsCurrent(context)) || connectionKey() !== connection)
                throw Error("工作区或服务器连接配置已变化，未继续运行。");
        };
        const planFile = (0, PlanCleanup_1.cleanupRelative)(body.planFile || body.options?.planFile || plan?.planFile || plan?.file);
        if (body.options?.planFile && body.options.planFile !== planFile)
            throw Error("提交的 PLAN 路径不一致，未删除或提交。");
        body.planFile = planFile;
        const sourcePlan = { ...plan, projectId: plan?.projectId || (0, DistributedPlanQueue_1.canonicalProjectId)(this.root), planFile: body.planFile,
            revision: body.planRevision, codeFingerprint: plan?.codeFingerprint || (branch || h).lastCodeSyncState?.fingerprint };
        assertCurrent();
        const submissionSignal = h.distributedSubmissionAborts?.get(body.submissionOperationIdLocal)?.signal;
        const sourceSignal = submissionSignal && context.signal ? AbortSignal.any([submissionSignal, context.signal]) : submissionSignal || context.signal;
        const executionSource = jobs.every((job) => typeof job.command === "string" && job.command.trim())
            ? undefined : body.executionSource || await (0, PlanCodeScopeHost_1.resolvePlanExecutionSource)(h, sourcePlan, sourceSignal, branch);
        assertCurrent();
        if (executionSource) {
            await (0, PlanCodeScopeHost_1.verifyLocalPlanSource)(this.root, executionSource, h.projectFileObservationIndex?.(undefined, branch));
            assertCurrent();
            body.executionSource = executionSource;
        }
        const expectedFingerprint = executionSource?.digest || (branch || h).lastCodeSyncState?.fingerprint || "";
        body.runReplacement ||= {};
        // A launch-ready subset cannot prove other servers' outputs absent. Query
        // every enabled Worker before deriving the missing-only deletion scope.
        {
            const declarations = jobs.map((job) => ({ ...job, mode: validation.execution_mode }));
            const snapshots = await Promise.all(targets().map(async (worker) => {
                try {
                    assertCurrent();
                    const timeout = AbortSignal.timeout(15000);
                    const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;
                    const snapshot = branch ? await h.branchSubmissionSnapshot(branch, worker.id, declarations, signal)
                        : await h.readWorkerTaskSnapshot(worker.id, { fresh: true, inventoryOnly: true, declarations, signal, ...(Invocation_1.mcpInvocation.getStore() ? { assertCurrent } : {}) });
                    assertCurrent();
                    if (!snapshot || snapshot.queryComplete !== true || snapshot.error || snapshot.pending)
                        throw Error(snapshot?.error || "查询未完成");
                    if ((snapshot.declaredResults || []).some((row) => row.error))
                        throw Error("声明产物查询失败");
                    if (!declarations.every((job) => (snapshot.declaredResults || []).some((row) => Number(row.index) === Number(job.index) && row.outputDir === job.output_dir
                        && (job.command || row.collectionResultCsv === job.result_csv))))
                        throw Error("声明产物查询不完整");
                    return snapshot;
                }
                catch (error) {
                    assertCurrent();
                    throw Error(worker.id + "：产物状态未核实；未生成删除清单。" + String(error.message || error));
                }
            }));
            assertCurrent();
            body.workerSubmissionSnapshots = snapshots;
        }
        const key = (0, PlanRunReplacement_1.runReplacementKey)(body.planFile, body.planRevision, expectedFingerprint, jobs, currentNodes());
        const result = await (0, PlanRunReplacement_1.replaceRunOutputs)({
            preview: (job) => cleanup.service.preview({ planFile: body.planFile, action: "isolate", verifiedOnly: false, authorizationMode: "confirmed_paths",
                job: { workflowId: "manifest-" + (0, PlanCleanup_1.cleanupDigest)([body.planFile, job.output_dir]), commandId: "manifest-" + (0, PlanCleanup_1.cleanupDigest)(job), index: Number(job.index),
                    purpose: "replace_outputs", manifest: { declarations: [job], replacement: true } } }, (progress) => { assertCurrent(); body.reportPlanStageLocal?.("任务 " + job.index + " · " + progress.message); }, undefined, assertCurrent),
            service: { confirm: (params) => cleanup.service.confirm(params, assertCurrent),
                preflightConfirmed: (id) => cleanup.service.preflightConfirmed(id, assertCurrent),
                status: (id) => cleanup.service.status(id, undefined, assertCurrent) }, execute: async (id) => {
                if (branch) {
                    const currentPlan = await h.currentBranchPlanSummary(branch, body.planFile);
                    if (String(currentPlan.revision || "") !== String(body.planRevision || ""))
                        throw Error("分支 PLAN 已变化，请重新确认产物范围。");
                    await branch.submissionRecheck();
                }
                assertCurrent();
                return cleanup.execute(id, assertCurrent);
            },
            verify: (preview) => cleanup.service.assertIsolatedSourcesAbsent(preview, assertCurrent),
            ask: (payload) => {
                const autonomousChoice = (0, Invocation_1.authorizedEmptyRunChoice)(payload);
                if (autonomousChoice)
                    return Promise.resolve(autonomousChoice);
                const work = () => h.askRunConfirmation(payload, body.submissionOperationIdLocal);
                return body.runConfirmationWaitLocal ? body.runConfirmationWaitLocal(work) : work();
            },
            save: () => this.save(body, { assertCurrent }),
            assertCurrent,
            beforeDelete: async () => {
                // Isolation and ordinary launch both require the complete Worker check.
                await body.awaitWorkerPreparationLocal?.();
                if (branch)
                    await branch.submissionRecheck();
                assertCurrent();
                const current = { ...body };
                if (branch) {
                    const currentPlan = await h.currentBranchPlanSummary(branch, body.planFile);
                    h.stampPlanRevision(current, currentPlan);
                }
                else {
                    await h.refreshLocalPlanMetadataForAction(current, { assertCurrent });
                    h.stampPlanRevision(current);
                }
                assertCurrent();
                if (executionSource) {
                    await (0, PlanCodeScopeHost_1.verifyLocalPlanSource)(this.root, executionSource, h.projectFileObservationIndex?.(undefined, branch));
                    assertCurrent();
                }
                const fingerprint = executionSource?.digest || await h.localDistributedCodeFingerprint(this.root, context.signal, assertCurrent, branch);
                assertCurrent();
                if (current.planRevision !== body.planRevision || fingerprint !== (executionSource ? expectedFingerprint : (branch || h).lastCodeSyncState?.fingerprint)
                    || (0, PlanRunReplacement_1.runReplacementKey)(body.planFile, body.planRevision, fingerprint, jobs, currentNodes()) !== key)
                    throw Error("PLAN、代码或服务器配置已变化，请重新运行并确认路径；未移动文件或提交任务。");
                if (branch)
                    await branch.assertScopeCurrent();
                await h.assertPlanSubmissionWorkers(body, { validation }, assertCurrent, context.signal, branch);
                assertCurrent();
            },
            progress: (text) => body.reportPlanStageLocal?.(text),
            // 批路径注入批次对话道；单 PLAN 提交没有批次道，保持原语义直接执行。
            interactive: work => (body.confirmGateLocal || ((fn) => fn()))(work),
            // 批路径注入同批隔离机械 I/O 读写协调道（批次接线缺省时=单 PLAN/非批次，直接执行零新语义）。
            isolation: body.isolationGateLocal,
            hold: async (selected) => {
                // 归一化匹配后核实每个已确认目标都在队列声明中；真实不匹配显式失败且不写队列，禁止静默漏 retired。
                assertCurrent();
                const isCurrent = () => { try {
                    assertCurrent();
                    return !branch;
                }
                catch {
                    return false;
                } };
                await h.saveDistributedQueue(this.root, undefined, { artifactMutation: true, projectContextCurrent: isCurrent, recallAssertCurrent: assertCurrent, mutateLatest: (queue) => {
                        const next = PlanRunHost.normalizeHoldTargets(selected, queue, body.planFile, (0, DistributedPlanQueue_1.canonicalProjectId)(this.root));
                        // A newly declared command can protect an existing path before it has any queue record.
                        const newTargets = new Set(selected.filter((row) => row.command)
                            .map((row) => PlanRunHost.holdOutputKey(row.output_dir, row.result_csv)));
                        const missing = next.missing.filter(key => !newTargets.has(key));
                        if (missing.length)
                            throw Error("HOLD_TARGET_NOT_FOUND：已确认的产物路径未在当前队列声明中找到（" + missing.length
                                + " 项），队列未改动；请刷新后重新确认范围。");
                        return next.queue;
                    } });
                assertCurrent();
            },
            // Declared inventory currently proves existence, not the original command's completion.
            // Do not let an empty completed set classify unknown jobs as unfinished.
        }, body.runReplacement, body.planFile, jobs, [], key, true);
        body.existingOutputChoice = result.choice;
        body.existingOutputCount = body.runReplacement.previews?.filter((row) => row.preview.rows.some((file) => file.disposition === "isolate")).length || 0;
        // r82：跳过清单只装"用户选择沿用完成"的 job。隔离阻断者不是有意跳过——它带着
        // runReplacement.blocked 以 pending+job 级标记入队（可见、不派发），由 planDispatchSelection
        // 在入队时统一划分；把它混进跳过清单会让它在队列里彻底消失（现场 r81 的另一半成因）。
        const isolationBlockedIndices = new Set((result.blocked || []).map((row) => Number(row.index)));
        body.distributedSkipJobIndices = jobs.filter((job) => !result.selectedIndices.includes(Number(job.index))
            && !isolationBlockedIndices.has(Number(job.index))).map((job) => Number(job.index));
        body.assignedExperimentIndices = result.selectedIndices;
        body.outputReplacementOperationIds = body.runReplacement.completed || [];
        body.overwrite = body.overwriteExisting = false;
        body.options = { ...body.options, overwrite: false, overwriteExisting: false };
        await this.save(body, { assertCurrent });
    }
}
exports.PlanRunHost = PlanRunHost;
