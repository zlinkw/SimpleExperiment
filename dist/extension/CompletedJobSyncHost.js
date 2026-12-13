"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CompletedJobSyncHost = void 0;
const ArtifactBatchTransfer_1 = require("../features/ArtifactBatchTransfer");
const LatestJobArtifacts_1 = require("../features/LatestJobArtifacts");
const DistributedPlanQueue_1 = require("../features/DistributedPlanQueue");
const SyncResolution_1 = require("../features/SyncResolution");
const PlanArtifactSyncStatus_1 = require("../features/PlanArtifactSyncStatus");
const JobArtifactSyncIdentity_1 = require("../features/JobArtifactSyncIdentity");
const UiCommandCancelled_1 = require("../core/UiCommandCancelled");
const VerifiedCompletion_1 = require("../features/VerifiedCompletion");
/**
 * r46 A: one local eligibility check for the SELECTED jobs, shared by the pre-queue validation and the
 * runCore re-validation. Identical conditions to the historical runCore filter — projectId, protocol-2
 * completed status, worker/command identity, and the newest-output/cleanup/retired exclusions of
 * newestJobOutputs. It never widens to other jobs and never queries Worker job state.
 */
function selectedJobsEligible(queue, root, jobs) {
    const pending = (0, LatestJobArtifacts_1.newestJobOutputs)(queue).filter(({ plan, job }) => plan.projectId === (0, DistributedPlanQueue_1.canonicalProjectId)(root)
        && job.lifecycleProtocol === 2 && job.status === "completed" && job.completionState === "verified" && (0, VerifiedCompletion_1.hasVerifiedCompletion)(plan, job) && !job.unavailable && !!job.workerId && !!job.commandId);
    return jobs.every(selection => pending.some(({ plan, job }) => plan.id === selection.planId
        && job.index === selection.index && job.commandId === selection.commandId));
}
/** A cleared/replaced selection is a cancellation, not a sync failure: it ends only this waiter. */
function clearedSelectionCancellation() {
    return new UiCommandCancelled_1.UiCommandCancelled("所选任务已被本地清退或被新的运行替代，本次等待已结束，未开始新的传输；已有产物保持不变。", "SELECTED_JOB_CLEARED");
}
/**
 * Per-job completion publication reuses the file tree's newest-version merge, never the whole PLAN gate.
 * Item 46 account split: this round's start permission checks only the local facts — exact queue
 * identity, the confirmed completed status already carried by the queue row, and the sync-holds write
 * safety. The sync body observes current task windows before copying, freezes the source inventory,
 * and compares destination bytes; it rechecks local identity and safety during the copy.
 */
class CompletedJobSyncHost {
    h;
    root;
    current;
    branch;
    constructor(h, root, current, branch) {
        this.h = h;
        this.root = root;
        this.current = current;
        this.branch = branch;
    }
    targets() { return this.branch ? this.h.branchCodeSyncTargets(this.branch) : this.h.workerCodeSyncTargets(); }
    loadQueue() { return this.branch ? this.h.loadBranchQueueForMutation(this.branch) : this.h.loadDistributedQueue(this.root); }
    async recheckStageBlock(block, node) {
        const live = await this.h.simpleSftpApiCall("files.cleanup.stagedSlots", { node, identity: block.identity, generation: block.incomingGeneration }, 0, undefined, undefined, () => {
            if (!this.current())
                throw new UiCommandCancelled_1.UiCommandCancelled("项目、连接或同步范围已变化，未继续核对暂存槽。");
        }, this.branch);
        if (live?.identities?.length !== 1 || live.identities[0] !== block.identity
            || !Array.isArray(live.slots) || !Array.isArray(live.candidates)
            || live.slots.some((slot) => !slot.identity || !slot.generation))
            throw Error("暂存槽查询回执不完整。");
        // 原槽已腾空、被其它代替换或已接纳本代时，不为旧卡片切换审核对象。
        if (live.slots.length !== 2 || live.slots.some((slot) => slot.identity !== block.identity
            || slot.generation === block.incomingGeneration
            || !block.slots.some(old => slot.path === old.path && slot.generation === old.generation)))
            return undefined;
        const candidate = live.candidates.length === 1 ? live.candidates[0] : undefined;
        const releaseCandidate = candidate?.releaseCandidate === true && candidate.logicalKey === block.identity
            && candidate.status === "committed" && candidate.locked === false
            && live.slots.some((slot) => slot.role === "leaving" && slot.path === candidate.relativePath
                && slot.generation === candidate.generation && slot.status === "committed" && slot.locked === false);
        return (0, JobArtifactSyncIdentity_1.sanitizeArtifactStageBlock)({ ...block, releaseCandidate,
            slots: live.slots.map((slot) => ({ ...slot, slot: slot.path.split("/").pop() })) });
    }
    async run(selected, options = {}) {
        selected = [...selected];
        options = { ...options, excluded: options.excluded?.slice(), jobs: options.jobs?.map(job => ({ ...job })) };
        const h = this.h;
        if (this.targets().length < 2) {
            if (options.force)
                throw Error("至少需要两台已启用 Worker 核对产物同步。");
            return { synced: 0, excluded: 0, errors: [] };
        }
        const runs = h.completedJobSyncRuns ||= new Map();
        const key = JSON.stringify([selected, options.excluded || [], options.verifyOnly === true, options.force === true, options.jobs || null]);
        const saved = runs.get(this.root);
        const entries = Array.isArray(saved) ? saved : saved ? [saved] : [];
        const same = entries.find((row) => row.key === key);
        if (same && same.current === this.current && this.current())
            return same.promise;
        const exactScopes = (scopes) => Array.isArray(scopes) && scopes.length > 0 && scopes.every((scope) => {
            try {
                return typeof scope === "string" && scope !== "." && (0, SyncResolution_1.safeSyncPath)(scope) === scope;
            }
            catch {
                return false;
            }
        });
        const independent = (row) => exactScopes(selected) && exactScopes(row.selected)
            && options.jobs?.length && row.jobs?.length
            && !options.jobs.some(job => row.jobs.some((other) => job.planId === other.planId && job.index === other.index))
            && !selected.some(scope => row.selected.some((other) => scope === other || scope.startsWith(other + "/") || other.startsWith(scope + "/")));
        const active = entries.find((row) => !independent(row));
        if (active) {
            // r46 A: validate the selected jobs once BEFORE queueing (same local check as runCore's re-validation;
            // a stale or empty selection at request time keeps the historical failure wording — an empty
            // selection must never fall back to an unbounded wait behind the active round).
            if (options.jobs && (!options.jobs.length
                || !selectedJobsEligible(await this.loadQueue(), this.root, options.jobs)))
                throw Error("所选任务未完成或身份已变化，未同步其他任务。");
            // The wait must end when this request's OWN selection is cleared/replaced by a committed queue
            // write, or when the surrounding project context is gone. It never cancels, resolves or removes
            // another owner's active run, never resets the single-flight map and never cancels SFTP work.
            const observers = h.distributedQueueCommitObservers ||= new Set();
            const controller = new AbortController();
            // Real context-cancellation reasons are preserved verbatim (a workspace switch is reported as
            // such; only a proven selection clear/replacement carries SELECTED_JOB_CLEARED).
            const contextSignal = this.branch?.signal || (!this.branch ? h.projectContextAbortController?.signal : undefined);
            const abortForContext = () => {
                if (controller.signal.aborted)
                    return;
                const reason = contextSignal?.reason instanceof UiCommandCancelled_1.UiCommandCancelled ? contextSignal.reason
                    : new UiCommandCancelled_1.UiCommandCancelled("项目或连接已变化，未继续产物操作。");
                controller.abort(reason);
            };
            const wake = (changedRoot) => {
                if (changedRoot !== this.root || controller.signal.aborted)
                    return;
                if (!this.current())
                    abortForContext();
                else if (!this.branch && options.jobs?.length && h.distributedQueueCache
                    && !selectedJobsEligible(h.distributedQueueCache, this.root, options.jobs))
                    controller.abort(clearedSelectionCancellation());
            };
            // Wire the rejectable abort path FIRST, then every subscription, then re-check the already
            // committed snapshot — a clear/abort that happened before registration can never be lost.
            const cancelled = new Promise((_resolve, reject) => {
                controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
            });
            observers.add(wake);
            let detachContext;
            if (contextSignal) {
                if (contextSignal.aborted)
                    abortForContext();
                else {
                    const onContextAbort = () => abortForContext();
                    contextSignal.addEventListener("abort", onContextAbort, { once: true });
                    detachContext = () => contextSignal.removeEventListener("abort", onContextAbort);
                }
            }
            try {
                wake(this.root); // immediate re-check against the CURRENT committed snapshot and context
                // A different round owns its own result. Its failure must not discard
                // this request; runCore will revalidate this request after the wait.
                await Promise.race([active.promise.catch(() => undefined), cancelled]);
            }
            finally {
                observers.delete(wake);
                detachContext?.(); // release on completion, rejection AND cancellation
            }
            if (!this.current())
                throw new UiCommandCancelled_1.UiCommandCancelled("项目、连接或同步范围已变化，未继续产物操作。");
            return this.run(selected, options);
        }
        const entry = { key, selected: [...selected], jobs: options.jobs?.map(job => ({ ...job })), current: this.current, promise: undefined };
        entry.promise = this.runCore(selected, options).finally(() => {
            const current = runs.get(this.root);
            const remaining = (Array.isArray(current) ? current : current ? [current] : []).filter((row) => row !== entry);
            if (remaining.length)
                runs.set(this.root, remaining);
            else
                runs.delete(this.root);
        });
        runs.set(this.root, [...entries, entry]);
        return entry.promise;
    }
    async runCore(selected, options) {
        const report = { synced: 0, excluded: 0, errors: [] };
        const h = this.h, targets = this.targets();
        if (targets.length < 2) {
            if (options.force)
                throw Error("至少需要两台已启用 Worker 核对产物同步。");
            return report;
        }
        const queue = await this.loadQueue();
        if (!this.branch && h.distributedQueueStorageDiagnostics?.status === "stale")
            throw Error("任务队列读取未完成，未使用旧队列启动产物同步。");
        let pending = (0, LatestJobArtifacts_1.newestJobOutputs)(queue).filter(({ plan, job }) => plan.projectId === (0, DistributedPlanQueue_1.canonicalProjectId)(this.root)
            && job.lifecycleProtocol === 2 && job.status === "completed" && job.completionState === "verified" && (0, VerifiedCompletion_1.hasVerifiedCompletion)(plan, job) && !job.unavailable && !!job.workerId && !!job.commandId);
        const eligible = pending;
        if (this.branch)
            pending = pending.filter(({ plan, job }) => {
                if (!this.branch.allowedPlanIds?.has(plan.id))
                    return false;
                try {
                    this.branch.assertPlanPermission(plan.id);
                    return !this.branch.allowedJob || this.branch.allowedJob(plan, job);
                }
                catch (error) {
                    report.errors.push(`${plan.planFile}：${String(error?.message || error)}`);
                    return false;
                }
            });
        if (options.jobs) {
            // r46 A: start-time re-validation through the same shared local check as the pre-queue validation.
            if (!options.jobs.length || !selectedJobsEligible(queue, this.root, options.jobs))
                throw Error("所选任务未完成或身份已变化，未同步其他任务。");
            pending = pending.filter(({ plan, job }) => options.jobs.some(selection => plan.id === selection.planId
                && job.index === selection.index && job.commandId === selection.commandId));
        }
        const initialHolds = pending.length ? await (0, SyncResolution_1.loadSyncHolds)(h.context.globalStorageUri.fsPath, this.root) : {};
        const copies = [];
        const jobKey = (row) => JSON.stringify([row.plan.id, row.job.index, row.job.commandId]);
        const failedSources = new Set();
        const admissions = new Map();
        const admissionBlocked = new Map();
        const heldAdmissions = [];
        let runFailure;
        try {
            if (!options.verifyOnly) {
                // One lease per connected set of overlapping outputs lets related jobs
                // prepare together while a busy path does not hold independent jobs back.
                const groups = [];
                const intersects = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
                const heldPaths = Object.entries(initialHolds).filter(([, hold]) => hold.status !== "resolved" && hold.scopeMode !== "locations" && hold.endpointId !== "local").map(([file]) => file);
                for (const row of pending) {
                    const scopes = (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...row.job, executionMode: row.plan.executionMode }, selected, [...(options.excluded || []), ...heldPaths]);
                    for (const scope of scopes) {
                        const group = { keys: [jobKey(row)], scopes: [scope] };
                        for (let index = groups.length - 1; index >= 0; index--) {
                            if (!groups[index].scopes.some(a => group.scopes.some(b => intersects(a, b))))
                                continue;
                            group.keys.push(...groups[index].keys);
                            group.scopes.push(...groups[index].scopes);
                            groups.splice(index, 1);
                            index = groups.length;
                        }
                        groups.push(group);
                    }
                }
                for (const group of groups) {
                    try {
                        const scopes = [...new Set(group.scopes)];
                        const resources = targets.flatMap((target) => h.artifactAdmissionResources(target.id, scopes, [...(options.excluded || []), ...heldPaths], this.branch));
                        const lease = await h.hostOperationLease.acquire({ pluginId: "simple-local.simple-experiment",
                            workspaceUri: String(this.root), hostProjectPath: String(this.root), actionType: "artifact-copy-admission",
                            actionLabel: "产物同步路径准入", resources });
                        heldAdmissions.push(lease);
                        for (const key of new Set(group.keys))
                            admissions.set(key, [...(admissions.get(key) || []), lease]);
                    }
                    catch (error) {
                        if (error?.code !== "RESOURCE_CONFLICT")
                            throw error;
                        for (const key of new Set(group.keys))
                            admissionBlocked.set(key, [...(admissionBlocked.get(key) || []), ...group.scopes]);
                    }
                }
            }
            for (const { plan, job } of pending) {
                if (!this.current())
                    throw new UiCommandCancelled_1.UiCommandCancelled("项目、连接或同步范围已变化，产物操作已停止。");
                const selectedExcluded = options.excluded || [];
                const selectedScopes = (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...job, executionMode: plan.executionMode }, selected, selectedExcluded);
                const overlaps = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
                const pausedPaths = [...new Set([...Object.entries(initialHolds).filter(([file, hold]) => hold.status !== "resolved" && hold.scopeMode !== "locations" && hold.endpointId !== "local"
                            && !selectedExcluded.some(path => file === path || file.startsWith(path + "/"))
                            && selectedScopes.some(scope => overlaps(scope, file))).map(([file]) => file),
                        ...(admissionBlocked.get(jobKey({ plan, job })) || []).filter(file => selectedScopes.some(scope => overlaps(scope, file)))])].sort();
                const excluded = [...new Set([...selectedExcluded, ...pausedPaths])].sort();
                const scopes = (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...job, executionMode: plan.executionMode }, selected, excluded);
                const key = (0, LatestJobArtifacts_1.latestJobSyncKey)(plan, job, scopes, targets, excluded), previous = job.latestArtifactSync;
                // A blocked automatic retry first observes the original slots. A transport error
                // during this check must not erase the only evidence available for user review.
                const checkingBlock = !options.force && previous?.state === "partial" && previous.key === key && !!job.artifactStageBlock;
                const verifyOnly = options.verifyOnly || checkingBlock;
                const identity = (0, VerifiedCompletion_1.completionIdentity)(plan, job);
                const artifactDigest = (0, PlanArtifactSyncStatus_1.jobArtifactSyncDigest)(job);
                const overlap = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
                const competitors = eligible.filter(row => (row.plan.id !== plan.id || row.job.index !== job.index || row.job.commandId !== job.commandId)
                    && row.job.workerId !== job.workerId
                    && (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...row.job, executionMode: row.plan.executionMode }, selected, excluded)
                        .some(other => scopes.some(scope => overlap(scope, other))));
                const competitorIdentity = (row) => JSON.stringify([
                    (0, VerifiedCompletion_1.completionIdentity)(row.plan, row.job), row.job.verifiedCompletion.verifiedAt,
                    pending.some(selectedRow => jobKey(selectedRow) === jobKey(row)) ? undefined : (0, PlanArtifactSyncStatus_1.jobArtifactSyncDigest)(row.job),
                ]);
                const competitorIdentities = competitors.map(competitorIdentity).sort();
                const unselectedCompetitors = options.jobs ? competitors.filter(row => !pending.includes(row)) : [];
                const ambiguousCompetitors = !options.verifyOnly && unselectedCompetitors.length && !scopes.every(scope => selected.includes(scope));
                const checkedAt = Date.parse(previous?.checkedAt || "");
                const competingChange = competitors.some(row => {
                    const otherScopes = (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...row.job, executionMode: row.plan.executionMode }, selected, excluded);
                    return row.job.latestArtifactSync?.state !== "synced"
                        || row.job.latestArtifactSync.key !== (0, LatestJobArtifacts_1.latestJobSyncKey)(row.plan, row.job, otherScopes, targets, excluded)
                        || !Number.isFinite(checkedAt) || Date.parse(row.job.verifiedCompletion.verifiedAt) > checkedAt;
                });
                const holdAffectsReceipt = Object.entries(initialHolds).some(([file, hold]) => (hold.scopeMode !== "locations" && hold.endpointId !== "local" || (hold.scopedEndpoints || []).some(id => targets.some((target) => target.id === id)))
                    && !excluded.some(path => file === path || file.startsWith(path + "/"))
                    && scopes.some(scope => overlap(scope, file))
                    && ((hold.scopedEndpoints || []).some(id => targets.some((target) => target.id === id)) || hold.status !== "resolved" || !Number.isFinite(Date.parse(hold.deletedAt || ""))
                        || !Number.isFinite(checkedAt) || Date.parse(hold.deletedAt) >= checkedAt));
                const cooling = (row, rowScopes) => row.job.latestArtifactSync?.state === "partial"
                    && row.job.latestArtifactSync.key === (0, LatestJobArtifacts_1.latestJobSyncKey)(row.plan, row.job, rowScopes, targets, excluded)
                    && Date.parse(row.job.latestArtifactSync.retryAfter || "") > Date.now();
                if (!options.force && (cooling({ plan, job }, scopes) || competitors.some(row => cooling(row, (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...row.job, executionMode: row.plan.executionMode }, selected, excluded)))))
                    continue;
                if (!options.force && previous?.key === key && (previous.state === "excluded" || previous.state === "synced"
                    && !holdAffectsReceipt && !competingChange && previous.artifactDigest && previous.artifactDigest === (0, PlanArtifactSyncStatus_1.jobArtifactSyncDigest)(job)))
                    continue;
                const assertCurrent = async () => {
                    if (!this.current())
                        throw new UiCommandCancelled_1.UiCommandCancelled("同步已停止：项目、连接或同步范围已变化。");
                    if (this.branch) {
                        this.branch.assertPlanPermission(plan.id);
                        if (this.branch.allowedJob && !this.branch.allowedJob(plan, job))
                            throw new UiCommandCancelled_1.UiCommandCancelled("该任务不属于本轮已确认范围。");
                        await this.branch.artifactScopeRecheck();
                        if (this.branch.allowedJob && !this.branch.allowedJob(plan, job))
                            throw new UiCommandCancelled_1.UiCommandCancelled("该任务授权已变化。");
                    }
                    for (const lease of admissions.get(jobKey({ plan, job })) || [])
                        await lease.assertHeld();
                    const latestQueue = await this.loadQueue();
                    if (!this.current())
                        throw new UiCommandCancelled_1.UiCommandCancelled("同步已停止：项目、连接或同步范围已变化。");
                    const latest = (0, LatestJobArtifacts_1.newestJobOutputs)(latestQueue);
                    if (!this.branch && h.distributedQueueStorageDiagnostics?.status === "stale")
                        throw Error("任务队列读取未完成，产物同步未继续。");
                    if (!latest.some(row => row.plan.id === plan.id && row.job.index === job.index && row.job.commandId === job.commandId
                        && (0, VerifiedCompletion_1.completionIdentity)(row.plan, row.job) === identity
                        && (0, PlanArtifactSyncStatus_1.jobArtifactSyncDigest)(row.job) === artifactDigest
                        && row.job.status === "completed" && row.job.completionState === "verified" && (0, VerifiedCompletion_1.hasVerifiedCompletion)(row.plan, row.job)
                        && !row.job.outputRetiredAt && !row.job.cleanup))
                        throw Error("这项产物的完成确认已失效，或已被新的运行或清理操作替代，未继续同步。");
                    const latestCompetitors = latest.filter(row => row.plan.projectId === plan.projectId && row.job.lifecycleProtocol === 2
                        && row.job.status === "completed" && row.job.completionState === "verified" && (0, VerifiedCompletion_1.hasVerifiedCompletion)(row.plan, row.job)
                        && !row.job.unavailable && row.job.workerId && row.job.commandId && row.job.workerId !== job.workerId
                        && (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...row.job, executionMode: row.plan.executionMode }, selected, excluded)
                            .some(other => scopes.some(scope => overlap(scope, other))))
                        .map(competitorIdentity).sort();
                    if (JSON.stringify(latestCompetitors) !== JSON.stringify(competitorIdentities))
                        throw Error("重叠产物的完成任务发生变化，未继续同步。");
                    const holds = await (0, SyncResolution_1.loadSyncHolds)(h.context.globalStorageUri.fsPath, this.root);
                    if (Object.entries(holds).some(([file, hold]) => hold.status !== "resolved" && hold.scopeMode !== "locations" && hold.endpointId !== "local"
                        && !excluded.some(path => file === path || file.startsWith(path + "/"))
                        && scopes.some(scope => overlap(scope, file))))
                        throw Error("这些文件已被用户删除或暂停同步，未自动补回。");
                    if (scopes.length && (latestQueue.plans || []).flatMap((row) => (row.jobs || []).map((item) => ({ plan: row, job: item })))
                        .some((row) => row.plan.projectId === plan.projectId
                        && row.job.lifecycleProtocol === 2 && typeof row.job.command === "string" && row.job.command.trim()
                        && !(row.plan.id === plan.id && row.job.index === job.index && row.job.commandId === job.commandId)
                        && (["queued", "starting", "running", "unknown", "stopping"].includes(row.job.executionState)
                            || !row.job.executionState && ["pending", "queued", "dispatching", "starting", "running", "unknown", "stopping"].includes(row.job.status))
                        && (() => {
                            const paths = [row.job.outputDir, ...(Array.isArray(row.job.outputs) ? row.job.outputs : []), row.job.collectionResultCsv].filter(Boolean);
                            if (!paths.length || paths.some(file => {
                                try {
                                    return typeof file !== "string" || (0, SyncResolution_1.safeSyncPath)(file) !== file;
                                }
                                catch {
                                    return true;
                                }
                            }))
                                return true;
                            return paths.some((file) => !excluded.some(path => file === path || file.startsWith(path + "/"))
                                && scopes.some(scope => overlap(scope, file)));
                        })()))
                        throw Error("其他运行中的任务使用了所选产物路径，暂不覆盖或同步。");
                    if (this.branch) {
                        this.branch.assertPlanPermission(plan.id);
                        if (this.branch.allowedJob && !this.branch.allowedJob(plan, job))
                            throw new UiCommandCancelled_1.UiCommandCancelled("该任务授权已变化。");
                    }
                };
                const patch = async (fields) => {
                    const saved = await h.patchDistributedJob(this.root, plan.id, job.index, job.attempt, { expectedCommandId: job.commandId, expectedCompletionIdentity: identity, expectedArtifactDigest: artifactDigest, requireVerifiedCompletion: true,
                        ...(verifyOnly ? { expectedArtifactStageBlock: job.artifactStageBlock ?? null } : {}), ...fields }, this.branch);
                    if (saved === false && verifyOnly)
                        throw new UiCommandCancelled_1.UiCommandCancelled("任务或暂存槽状态已变化，未覆盖更新后的产物记录。");
                    return saved;
                };
                const recordPaused = async () => {
                    const detail = "部分产物路径暂停或正在使用，未同步：" + pausedPaths.join("、");
                    const retryAfter = new Date(Date.now() + 30000).toISOString();
                    if (await patch({ latestArtifactSync: { key, state: "partial", scopes, pausedPaths, error: detail, retryAfter, checkedAt: new Date().toISOString() },
                        mirroredWorkerIds: [], replaceMirroredWorkerIds: true, artifactError: detail, artifactRetryAfter: retryAfter, artifactStageBlock: undefined }) === false)
                        throw Error("任务身份已变化，未保存同步结果。");
                    report.errors.push(plan.planFile + " job " + job.index + "：" + detail);
                };
                const finish = async (result) => {
                    if (!result || result.errors.length) {
                        const failure = result?.failure;
                        if (failure instanceof UiCommandCancelled_1.UiCommandCancelled || failure?.code === "REQUEST_REPLACED")
                            throw failure;
                        if (result?.errors?.length > 1) {
                            const error = new Error(result.errors.join("；"), { cause: failure });
                            const stageBlock = (0, JobArtifactSyncIdentity_1.artifactStageBlockFromError)(failure);
                            if (stageBlock)
                                Object.assign(error, { stageBlock });
                            throw error;
                        }
                        throw failure || Error(result?.errors?.join("；") || "同步未完成");
                    }
                    await assertCurrent();
                    if (pausedPaths.length) {
                        await recordPaused();
                        return;
                    }
                    const saved = await patch({ latestArtifactSync: { key, state: "synced", scopes, workerIds: targets.map((row) => row.id), checkedAt: new Date().toISOString(),
                            // r10：仅当本次确实分类出他端历史保留副本时写入最小可选字段（完整日志已含路径与原因）；
                            // 成功含义只限本次当前 job 已验证来源域，不声称其它 Worker 历史副本已合并或清除。
                            artifactDigest: (0, PlanArtifactSyncStatus_1.jobArtifactSyncDigest)({ artifacts: { ...job.artifacts, ...result.files } }),
                            ...(result.foreignOnly?.length ? { skipped: result.foreignOnly } : {}) },
                        artifactError: undefined, artifactRetryAfter: undefined, artifactStageBlock: undefined, artifacts: { ...job.artifacts, ...result.files },
                        mirroredWorkerIds: scopes.includes(job.outputDir) && !excluded.some(file => [job.outputDir, ...(job.outputs || []), ...(job.collectionResultCsv ? [job.collectionResultCsv] : [])]
                            .some((output) => file === output || file.startsWith(output + "/") || output.startsWith(file + "/"))) && (job.command
                            ? [...(job.outputs || []), ...(job.collectionResultCsv ? [job.collectionResultCsv] : [])]
                                .every((file) => scopes.some(scope => file === scope || file.startsWith(scope + "/")))
                            : !job.collectionResultCsv || job.actualExecutionMode === "train" || scopes.includes(job.collectionResultCsv))
                            ? targets.map((row) => row.id) : [], replaceMirroredWorkerIds: true });
                    if (saved === false)
                        throw Error("任务身份已变化，未保存同步结果。");
                    report.synced++;
                };
                const retentionKey = (0, JobArtifactSyncIdentity_1.jobArtifactRetentionKey)(plan.planFile, job.index, job.case, job.seed);
                let verification;
                const fail = async (error) => {
                    if (!this.current() || error instanceof UiCommandCancelled_1.UiCommandCancelled || error?.code === "SELECTED_JOB_CLEARED" || error?.code === "REQUEST_REPLACED")
                        throw error;
                    let detail = String(error.message || error);
                    let stageBlock = (0, JobArtifactSyncIdentity_1.artifactStageBlockFromError)(error);
                    const prior = verifyOnly && previous?.state === "partial" && previous.key === key
                        ? (0, JobArtifactSyncIdentity_1.sanitizeArtifactStageBlock)(job.artifactStageBlock) : undefined;
                    if (prior && prior.scope === retentionKey && prior.identity && prior.incomingGeneration
                        && prior.destination.id !== job.workerId && targets.some((target) => target.id === prior.destination.id)
                        && (!verification || prior.incomingGeneration === (0, JobArtifactSyncIdentity_1.jobArtifactRunGeneration)(plan.id, job.commandId, verification.files))) {
                        const id = prior.destination.id;
                        const node = verification?.pendingArtifactNodes.get(id);
                        if (!verification || verification.unverifiedArtifactWorkers.has(id)) {
                            detail = "本轮暂存槽状态未知，已保留原记录。" + detail;
                            stageBlock = { ...prior, releaseCandidate: false };
                        }
                        else if (node && node.host === prior.destination.host) {
                            await assertCurrent();
                            try {
                                stageBlock = await this.recheckStageBlock(prior, node);
                            }
                            catch (queryError) {
                                if (queryError instanceof UiCommandCancelled_1.UiCommandCancelled || queryError?.code === "REQUEST_REPLACED")
                                    throw queryError;
                                detail = `本轮暂存槽状态未知，已保留原记录（${queryError.message || queryError}）。` + detail;
                                stageBlock = { ...prior, releaseCandidate: false };
                            }
                            await assertCurrent();
                        }
                    }
                    // 只读复核不能把原同步的自动重试时间往后推。
                    const retryAfter = options.verifyOnly && prior && stageBlock && previous.retryAfter || new Date(Date.now() + 30000).toISOString();
                    report.errors.push(plan.planFile + " job " + job.index + "：" + detail);
                    await patch({ latestArtifactSync: { key, state: "partial", scopes, error: detail, retryAfter, checkedAt: new Date().toISOString() },
                        artifactError: "最新产物同步未完成：" + detail, artifactRetryAfter: retryAfter,
                        artifactStageBlock: stageBlock });
                    if (stageBlock)
                        h.ensureStagedSlotReleaseCapabilities?.();
                    const isNewFailureSignature = previous?.key !== key || previous.error !== detail;
                    if (isNewFailureSignature)
                        h.recordActionError({ command: "completedJobLatestSync", message: plan.planFile + " job " + job.index + "：" + detail });
                    // r47 B: an automatic round's REAL sync failure is surfaced once through the existing native
                    // notice (5s/32-key dedupe inside it) within the same-signature dedupe. Cancellations (typed,
                    // never message-string guesses) are not failures; manual force runs keep the single
                    // withUiCommandStatus notice funnel and get no second popup here. The 30s auto-retry and
                    // same-generation reconcile remain: this asks the user to act only after those kept working.
                    if (!options.force && isNewFailureSignature) {
                        // A PROVEN local clear/replacement silences this notice; a re-check that cannot read the
                        // queue is an unknown, never a proven retirement — the real failure still gets surfaced,
                        // with the re-check error attached so the user sees why identity could not be confirmed.
                        let stillThisRun = true, recheckFailure;
                        try {
                            stillThisRun = (0, LatestJobArtifacts_1.newestJobOutputs)(await this.loadQueue()).some(row => row.plan.id === plan.id
                                && row.job.index === job.index && row.job.commandId === job.commandId);
                        }
                        catch (recheckError) {
                            stillThisRun = true;
                            recheckFailure = String(recheckError?.message || recheckError);
                        }
                        if (stillThisRun && this.current())
                            h.showNativePanelMessage?.({ tone: "error", message: `产物同步 ${plan.planFile} job ${job.index} 未完成：${detail}。运行完成状态不变，可在该 Job 行重新同步。`
                                    + (recheckFailure ? `（队列复核暂不可用：${recheckFailure}）` : "") });
                    }
                };
                try {
                    if (ambiguousCompetitors)
                        throw Error("其他已完成任务在不同 Worker 声明了相同产物范围；请同时核对这些任务，未覆盖产物。");
                    await assertCurrent();
                    if (!scopes.length && pausedPaths.length) {
                        await recordPaused();
                        continue;
                    }
                    if (!scopes.length) {
                        if (await patch({ latestArtifactSync: { key, state: "excluded", scopes, checkedAt: new Date().toISOString() }, mirroredWorkerIds: [], replaceMirroredWorkerIds: true, artifactError: undefined, artifactRetryAfter: undefined, artifactStageBlock: undefined }) === false)
                            throw Error("任务身份已变化，未保存同步结果。");
                        report.excluded++;
                        continue;
                    }
                    // r10：本次已记录且落在选定 scope 内的 job.artifacts 必要项进入强校验（其它 scope 条目不强加）；
                    // 旧记录在此核"必要路径存在"：merge 侧要求当前来源有已校验版本，foreign-only/缺失仍 partial；
                    // 来源以本次明确的当前最新版为准（主控 r11 复审确认既有契约）——冻结后来源漂移照常开新代重传，
                    // 复制落地 SHA 与本次冻结清单不符仍逐文件阻断；专用链正式镜像冲突的原规则不受影响。
                    const samePath = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
                    const requiredArtifacts = Object.fromEntries(Object.entries(job.artifacts || {}).filter(([file]) => scopes.some(scope => samePath(file, scope))
                        && !excluded.some(path => file === path || file.startsWith(path + "/"))));
                    // r10：merge 的阶段与 foreign-only 分类完整路径/原因进入既有操作日志通道（缺通道不影响操作）。
                    const result = await h.mergeLatestWorkerVersions(this.root, targets, scopes, ".", (stage) => h.logOperationFact?.(`产物同步 ${plan.planFile} job ${job.index}：${stage}`), {
                        // r5 P2 身份块：从真实队列行透传五元组身份（与专用链逐字同构）与 plan.id/commandId；
                        // 队列行缺失身份时根本进不了 pending（L40 过滤），此处不臆造。
                        completedJob: {
                            sourceId: job.workerId, planId: plan.id, commandId: job.commandId,
                            projectId: plan.projectId, outputDir: job.outputDir, command: job.command, workingDirectory: job.workingDirectory, outputs: job.outputs,
                            retentionKey,
                            requiredArtifacts,
                        }, assertCurrent, assertCurrentSync: () => {
                            if (!this.current())
                                throw new UiCommandCancelled_1.UiCommandCancelled("同步已停止：项目、连接或同步范围已变化。");
                        }, excluded, pausedPaths, verifyOnly, prepareOnly: pending.length > 1, branch: this.branch,
                        ...(unselectedCompetitors.length && !options.verifyOnly ? { exactCompetitorSources: unselectedCompetitors.map(row => ({
                                sourceId: row.job.workerId, scopes: (0, LatestJobArtifacts_1.jobArtifactScopes)({ ...row.job, executionMode: row.plan.executionMode }, selected, excluded),
                            })) } : {}),
                    });
                    if (verifyOnly)
                        verification = result;
                    if (result?.preparedArtifactCopy) {
                        copies.push({ copy: result.preparedArtifactCopy, finish, fail, key: jobKey({ plan, job }), competitors: competitors.map(jobKey) });
                        continue;
                    }
                    await finish(result);
                }
                catch (error) {
                    failedSources.add(jobKey({ plan, job }));
                    await fail(error);
                }
            }
            let changed = true;
            while (changed) {
                changed = false;
                for (const row of copies)
                    if (!failedSources.has(row.key) && row.competitors.some(key => failedSources.has(key))) {
                        failedSources.add(row.key);
                        changed = true;
                    }
            }
            const ready = copies.filter(row => !failedSources.has(row.key));
            for (const row of copies)
                if (!ready.includes(row))
                    await row.fail(Error("重叠产物的其他来源未核实，未同步。"));
            const outcomes = await (0, ArtifactBatchTransfer_1.transferPreparedArtifacts)(ready.map(row => row.copy));
            for (const [index, row] of ready.entries()) {
                const result = outcomes[index];
                try {
                    await row.finish(result);
                }
                catch (error) {
                    await row.fail(error);
                }
            }
        }
        catch (error) {
            runFailure = error;
            throw error;
        }
        finally {
            // Keep dispatch admission until local copy scopes have been released.
            const copyReleased = await Promise.allSettled(copies.map(row => Promise.resolve().then(() => row.copy.release())));
            const released = [...copyReleased, ...await Promise.allSettled(heldAdmissions.map(lease => lease.release()))];
            const failed = released.find(result => result.status === "rejected");
            if (failed?.status === "rejected") {
                if (runFailure)
                    throw new AggregateError([runFailure, failed.reason], `${String(runFailure?.message || runFailure)}；释放产物同步保护失败：${String(failed.reason?.message || failed.reason)}`);
                throw failed.reason;
            }
        }
        return report;
    }
}
exports.CompletedJobSyncHost = CompletedJobSyncHost;
