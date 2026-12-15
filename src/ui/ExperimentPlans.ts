import * as path from "node:path";

const rows = (value: unknown): any[] => Array.isArray(value) ? value : [];
const strings = (value: unknown): string[] => rows(value).filter(value => typeof value === "string" && value);
const planPath = (plan: any) => plan.planFile || plan.file;
const reason = (value: unknown) => typeof value === "string" && !/(?:password|secret|passphrase|authorization|token|bearer|credential|private.key|:\/\/|[?&]\w+=)/i.test(value) ? value : "";

export function experimentPlanProjection(host: any, state: any) {
    const metadata = host.localPlanMetadata;
    const plans = rows(metadata?.plans ?? state.plans).map(plan => ({
        file: planPath(plan), revision: plan.revision, output: plan.outputDir, outputs: strings(plan.declaredOutputs),
        valid: plan.planContractOk, missing: strings(plan.planContractMissing)
    }));
    const archives = rows(metadata?.archivedPlans ?? state.planArchive?.plans).map(plan => ({
        file: plan.archivedFile, original: plan.originalFile, date: plan.archivedAt,
        result: Boolean(plan.archiveResultSelectionFile), included: plan.archiveResultSelectionIncludedCount,
        total: plan.archiveResultSelectionTotalCount, evidence: plan.archiveEvidenceCount
    }));
    const code = state.codeSync || {};
    const workers = rows(state.setup?.workerTunnels).filter(worker => worker.enabled !== false && worker.id).map(({ id }) => {
        const version = host.lastCodeSyncState?.workerVersions?.[id];
        const probe = state.workerProbes?.[id];
        const matches = code.fingerprint && code.fingerprint === version?.fingerprint;
        return { id, status: probe?.status, issue: reason(probe?.error), synced: matches ? version.syncedAt : undefined,
            changes: matches && Array.isArray(version.changedFiles) ? strings(version.changedFiles) : undefined };
    });
    const runs = rows(state.distributedPlans).flatMap(plan => {
        const sync = state.planArtifactSyncStatuses?.[plan.id];
        if (!sync || sync.runId !== plan.id || sync.revision !== plan.revision) return [];
        return [{ id: plan.id, file: plan.planFile, projectId: plan.projectId, revision: plan.revision,
            sync: {
                status: sync.status, detail: reason(sync.detail), pending: strings(sync.pendingWorkerIds),
                unavailable: strings(sync.unavailableWorkerIds), checked: sync.checkedAt
            } }];
    });
    const operations = Object.values<any>(state.operations || {}).filter(op => op?.localSubmissionProgress === true && op.planFile)
        .map(op => ({ file: op.planFile, revision: op.planRevision, workflow: op.workflowId,
            status: op.status, stage: reason(op.stage), error: reason(op.error), time: op.updatedAt }));
    return { planOverview: { plans, archives, workers, runs, operations, selected: state.planFileInput,
        codeStatus: reason(code.workers), codeError: reason(code.error), codeTime: code.updatedAt,
        pending: rows(state.deferredPlans).filter(plan => !plan.supersededBy && plan.status !== "superseded")
            .map(plan => ({ file: plan.planFile, revision: plan.revision, status: plan.status,
                reason: reason(plan.error || plan.reason), confirmed: plan.confirmedOutputChoice })) } };
}

// Use the same workspace opener as the sidebar, without changing the active PLAN to an archive.
export async function experimentPlanMessage(host: any, message: any, vscode: any, post: any) {
    if (message?.command !== "experimentPlan") return;
    const context = host.captureProjectContext();
    const current = () => context.root && context.root === message.root && context.generation === message.projectGeneration
        && host.projectContextIsCurrent(context);
    if (!current()) return;
    const reply = (text: string, error = false) => current() && post({ type: "experimentPlanResult", message: text,
        root: context.root, projectGeneration: context.generation, ...(error ? { error: true } : {}) });
    const { action, file } = message;
    const metadata = host.localPlanMetadata;
    const live = action === "open";
    const plan = live ? rows(metadata?.plans).find(item => planPath(item) === file)
        : rows(metadata?.archivedPlans).find(item => item.archivedFile === file);
    const target = action === "results" ? plan?.archiveResultSelectionFile : live || action === "archive" ? file : "";
    if (!plan || typeof file !== "string" || typeof target !== "string" || !target || !/\.ya?ml$/i.test(file)
        || /[:\0]|(^|[\\/])\.\.([\\/]|$)|^[\\/]/.test(target)
        || (action === "results" && !target.startsWith(path.posix.dirname(file) + "/")))
        return reply("当前项目中没有对应的 PLAN 或归档记录。", true);
    try {
        if (!await host.openWorkspaceFileForProjectContext(target, context) || !current()) return;
        const editor = vscode.window.activeTextEditor;
        if (live && editor && path.resolve(editor.document.uri.fsPath) === path.resolve(context.root, target)) {
            const text = editor.document.getText();
            const at = /^(?:["']?command["']?)\s*:/m.exec(text);
            if (at) {
                const start = editor.document.positionAt(at.index);
                editor.selection = new vscode.Selection(start, start);
                editor.revealRange(editor.selection);
            }
        }
        return reply(live ? "已打开正式 PLAN。" : "已打开归档记录。");
    } catch {
        return reply("打开失败，请检查文件是否仍在当前工作区且可以读取。", true);
    }
}

export function createExperimentPlans() {
    let scopeKey = "";
    const expanded = new Set<string>();
    const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const list = (v: any): any[] => Array.isArray(v) ? v : [];
    const line = (label: any, ...values: any[]) => '<div><span class="muted">' + esc(label) + '</span>　' +
        esc(values.filter(v => v !== undefined && v !== null && v !== "").join(" · ") || "未核实") + '</div>';
    const section = (name: string, body: string) => {
        const key = name.split(" · ")[0];
        return '<details data-plan-section="' + esc(key) + '"' + (expanded.has(key) ? " open" : "") +
            '><summary>' + esc(name) + '</summary>' + body + '</details>';
    };
    const button = (action: string, file: string, text: string) => '<button type="button" data-plan-action="' + action +
        '" data-plan-file="' + esc(file) + '">' + text + '</button>';
    const accepted = (j: any) => !j.localQueueOnly && Boolean(j.commandId && j.workerId && j.dispatchAcknowledgedAt);
    const local = (j: any) => j.localQueueOnly || (!j.commandId && j.status === "pending");
    const dispatch = (j: any) => j?.localQueueOnly ? "本机暂停" : !j ? "尚无任务" : local(j) ? "尚未提交" :
        accepted(j) ? "远端已接收" : j.status === "dispatching" ? "等待回执" : "接收情况未核实";
    function render(state: any, row: any) {
        const view = state.planOverview || {};
        const workers = list(view.workers), archives = list(view.archives);
        const requested = row?.planFile || view.selected;
        const plan = list(state.distributedPlans).find(p => p.id && p.id === (row?.planId || row?.workflowId)
            && p.planFile === requested && p.projectId === row.projectId);
        const file = requested || (!row && view.plans?.length === 1 ? view.plans[0].file : "");
        const key = JSON.stringify([state.workspace?.root, state.projectGeneration, file, row?.projectId,
            row?.planId, row?.workflowId, row?.workerId, row?.commandId, row?.index]);
        if (scopeKey !== key) { expanded.clear(); scopeKey = key; }
        const source = list(view.plans).find(p => p.file === file);
        const matches = source && (!plan || (plan.revision && plan.revision === source.revision));
        const jobs = list(plan?.jobs);
        const job = jobs.find(j => j.index === row?.index && j.commandId === row?.commandId && j.workerId === row?.workerId);
        const gpu = list(job?.gpuIds).length ? job.gpuIds.join(", ") : job?.gpuId ?? "待调度";
        const directory = job?.outputDir || (matches ? source.output : "");
        const deferred = list(view.pending).filter(p => p.file === file && p.revision === (plan || source)?.revision);
        const header = '<div class="bar"><strong>PLAN</strong> ' + esc(file || "未选择") +
            (source ? button("open", file, "打开正式 PLAN") : "") + '</div>';
        const scope = line("启用 Worker", workers.map(w => w.id).join("、") || "无") +
            line("目标 GPU", job?.workerId, gpu) + line("提交范围", "同步代码", directory ? "写入 " + directory : "输出目录待核实") +
            (deferred.some(p => !p.confirmed) ? line("待确认", "已有输出的处理方式") : "") +
            (source && !matches ? line("版本", "当前文件与执行版本未核对一致") : "");
        const op = list(view.operations).filter(o => o.file === file && (plan ? o.workflow === plan.id :
            source?.revision && o.revision === source.revision)).sort((a, b) => String(b.time).localeCompare(String(a.time)))[0];
        const checks = workers.map(w => line("连接 · " + w.id, w.status, w.issue)).join("") +
            line("代码同步 · 项目", view.codeStatus, view.codeError, view.codeTime) +
            line("入口校验", !matches ? "" : source.valid === true ? "本机声明齐全，远端校验需核实" :
                list(source.missing).length ? "缺少 " + source.missing.join("、") : "声明未核实") +
            line("目录准备", job?.outputIsolationBlocked?.reason || (job?.verifiedCompletionValid ? "产物已核实" : "未核实")) +
            line("派发", dispatch(job), job?.blockReason) + (op ? line("提交进度", op.status, op.stage, op.error) : "");
        const changes = workers.map(w => line(w.id, !w.changes ? "未记录差异" : w.changes.length + " 个变更", w.synced) +
            list(w.changes).map(f => "<div><code>" + esc(f) + "</code></div>").join("")).join("");
        const waiting = jobs.filter(local);
        const queue = line("当前执行", "远端已接收 " + jobs.filter(accepted).length,
            "等待回执 " + jobs.filter(j => j.status === "dispatching" && !accepted(j) && !local(j)).length) +
            waiting.map(j => line("#" + (j.index + 1), j.case, dispatch(j), j.blockReason)).join("") +
            deferred.map(p => line("本机延后提交", p.status, p.reason)).join("");
        const result = job?.outputRetiredAt ? "已退役" : job?.resultState === "missing" ? "缺失" :
            job?.resultState === "incomplete" ? "不完整" : job?.resultState === "conflict" ? "冲突" :
            job?.resultState === "corrupt" ? "损坏" : job?.verifiedCompletionValid ? "已确认可用" : "未核实";
        const outputs = line("整体核验", result, job?.verificationQueryError) + line("输出目录", directory) +
            (matches ? list(source.outputs).map(output => line("声明", output)).join("") : "");
        const receipt = job?.latestArtifactSync;
        const sync = list(view.runs).find(r => plan && r.id === plan.id && r.projectId === plan.projectId &&
            r.file === file && r.revision === plan.revision)?.sync;
        const mirrors = line("任务范围", list(receipt?.scopes).join("、") || "未记录", receipt?.state, receipt?.checkedAt) +
            (receipt?.error ? line("任务同步", receipt.error) : "") +
            workers.map(w => line(w.id, sync?.unavailable.includes(w.id) ? "不可用" : sync?.pending.includes(w.id) ? "待同步" :
                sync?.status === "synced" || receipt?.state === "synced" && list(job?.mirroredWorkerIds).includes(w.id)
                    ? "已核实同步" : "未核实")).join("") + (sync ? line("PLAN 核验", sync.detail, sync.checked) : "");
        const history = archives.map(a => '<div class="bar">' + esc(a.original || a.file) + ' ' +
            button("archive", a.file, "查看归档") + (a.result ? button("results", a.file, "历史结果") : "") + '</div>' +
            line("归档时间", a.date, a.result ? "纳入 " + a.included + "/" + a.total : "未附结果清单",
                a.evidence != null ? "证据 " + a.evidence + " 项" : "")).join("");
        return '<section data-plan-root="' + esc(state.workspace?.root) + '" data-plan-generation="' +
            esc(state.projectGeneration) + '" style="overflow-wrap:anywhere">' + header + scope +
            section("准备与派发", checks) + section("项目代码变更", changes || "暂无 Worker 差异清单") +
            section("未派发任务 · " + (waiting.length + deferred.length), queue) + section("声明产物", outputs) +
            section("Worker 间产物同步", mirrors) + section("归档 PLAN · " + archives.length, history || "暂无归档") + '</section>';
    }
    function bind({ post }: { post: (message: any) => void }) {
        document.addEventListener("toggle", event => {
            const detail = event.target as HTMLDetailsElement;
            const key = detail.dataset?.planSection;
            if (key) detail.open ? expanded.add(key) : expanded.delete(key);
        }, true);
        document.addEventListener("click", event => {
            const target = (event.target as HTMLElement)?.closest<HTMLElement>("button[data-plan-action]");
            const scope = target?.closest<HTMLElement>("[data-plan-root]");
            if (target && scope) post({ command: "experimentPlan", action: target.dataset.planAction, file: target.dataset.planFile,
                root: scope.dataset.planRoot, projectGeneration: Number(scope.dataset.planGeneration) });
        });
    }
    return { render, bind };
}
