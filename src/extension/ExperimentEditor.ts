import * as vscode from "vscode";
import * as path from "node:path";
import { renderExperimentWorkbench } from "../ui/ExperimentWorkbench";
import { experimentPlanMessage, experimentPlanProjection } from "../ui/ExperimentPlans";
import { handleExperimentResourceMessage } from "../ui/ExperimentResources";
import { experimentCodexMessage, installExperimentCodex } from "./ExperimentCodex";
import { experimentAction, receiveExperimentStatus } from "./ExperimentActions";
import { observedPlans } from "./ExperimentObservation";

function projection(host: any, owner: any, redact: (s: string) => string) {
    const state = host.buildState({ workbench: true });
    const workers = host.enabledWorkerConfigs();
    const workerTunnels = (state.setup?.workerTunnels || []).map(({ id, displayName, enabled }: any) => ({
        id, displayName, enabled,
        executionReady: host.lastWorkerProbes?.[id] ? host.workerAcceptsTransfer(workers.find((w: any) => w.id === id)) : undefined
    }));
    const gpu = Object.fromEntries(Object.entries<any>(state.gpu || {}).map(([worker, frame]) => {
        const rows = Array.isArray(frame) ? frame : frame.gpus || [];
        const gpus = rows.map(({ processes, ...card }: any) => ({ ...card, processes: (processes || []).map(
            ({ submittedByThisClient, submittedJobCommandId }: any) => ({ submittedByThisClient, submittedJobCommandId })) }));
        return [worker, Array.isArray(frame) ? gpus : { ...frame, gpus }];
    }));
    const endpoints = (state.realtime?.endpoints || []).map(({ id, streamStatus, lastError }: any) => ({ id, streamStatus, lastError }));
    return {
        ...experimentPlanProjection(host, state),
        workspace: { root: owner.root, name: path.basename(owner.root) },
        projectGeneration: owner.generation, planMatrixProjectGeneration: owner.generation,
        distributedPlans: observedPlans(host, { distributedPlans: state.distributedPlans, workspace: { root: owner.root },
            planMatrixProjectGeneration: owner.generation }, redact),
        setup: { workerTunnels }, realtime: { endpoints }, gpu, fileTransfers: state.fileTransfers
    };
}

function redactWorkbenchText(value: string): string {
    return value
        .replace(/(\bAuthorization["']?[ \t]*[:=][ \t]*)[^\r\n]*/gi, "$1<已脱敏>")
        .replace(/(agentToken|token|password|passwd|secret|privateKey|private_key)\s*[:=]\s*["']?[^"'\s,;]+/gi, "$1=<已脱敏>")
        .replace(/(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 <已脱敏>")
        .replace(/(-----BEGIN [^-]+ PRIVATE KEY-----)[\s\S]*?(-----END [^-]+ PRIVATE KEY-----)/gi, "$1<已脱敏>$2");
}

export class ExperimentEditor implements vscode.Disposable {
    private panel?: vscode.WebviewPanel;
    private bar?: vscode.StatusBarItem;
    private timer?: ReturnType<typeof setTimeout>;
    private ready = false;
    private closed = false;
    private scope = "";
    private location?: { target: any; owner: any };
    private alerts = { failed: false, completed: false };
    private observations = new Map<string, string>();

    constructor(private host: any, context: vscode.ExtensionContext,
        private redact: (s: string) => string = redactWorkbenchText) {
        if (context.extension?.id && typeof vscode.window.registerUriHandler === "function")
            installExperimentCodex(host, target => this.open(target));
        if (typeof vscode.window.createStatusBarItem === "function") {
            const bar = this.bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
            bar.command = "simpleExperiment.openWorkbench";
            bar.tooltip = "打开实验工作台";
            this.schedule();
        }
    }

    open(target?: any) {
        if (this.closed) return;
        if (target) this.location = { target, owner: this.host.captureProjectContext() };
        if (this.panel) {
            this.panel.reveal(this.panel.viewColumn);
            this.schedule();
            return;
        }
        const panel = this.panel = vscode.window.createWebviewPanel("simpleExperiment.workbench", "实验工作台",
            vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
        panel.onDidDispose(() => {
            if (this.panel !== panel) return;
            this.panel = undefined;
            this.ready = false;
            this.location = undefined;
            this.clearProject();
        });
        panel.onDidChangeViewState(() => this.schedule());
        panel.webview.onDidReceiveMessage(data => this.dispatch(panel, data));
        panel.webview.html = renderExperimentWorkbench();
    }

    receiveStatus(id: string, status: string, command: string, message: string, extra?: unknown) {
        return receiveExperimentStatus(this.host, id, status, command, message, extra);
    }

    schedule() {
        if (this.closed || this.timer) return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            try { this.refresh(); }
            catch (error) {
                this.bar?.hide();
                void this.panel?.webview.postMessage({ type: "workbenchProblem", message: this.redact(String(error)) });
            }
        }, 120);
    }

    private clearProject() {
        this.host.experimentLogWindows?.clear();
        this.host.experimentLogRequests?.clear();
        this.observations.clear();
        this.alerts = { failed: false, completed: false };
    }

    private unavailable() {
        if (this.host.extensionRuntimeVersionState().reloadRequired) return "扩展已变化，请重新加载窗口。";
        if (this.host.panelLifecycleState === "maintenance") return "扩展维护中。";
        return "";
    }

    private refresh() {
        const host = this.host, owner = host.captureProjectContext();
        const scope = JSON.stringify([owner.root, owner.generation]);
        if (scope !== this.scope) { this.clearProject(); this.scope = scope; }
        const panel = this.panel, show = panel?.visible && this.ready;
        const reason = !owner.root ? "请打开项目文件夹。" : this.unavailable();
        if (reason) {
            this.bar?.hide();
            if (show) void panel.webview.postMessage({ type: "workbenchProblem", message: reason });
            return;
        }
        const state = show ? projection(host, owner, this.redact) : undefined;
        if (!host.projectContextIsCurrent(owner)) return;
        if (this.bar) {
            const plans = state?.distributedPlans || host.serverPlanProgress();
            const jobs = plans.flatMap((p: any) => p.jobs);
            const count = (status: string) => jobs.filter((j: any) => j.status === status).length;
            this.bar.text = "$(beaker) 实验 " + count("running") + " 运行 · " + count("queued") + " 排队";
            this.bar.show();
        }
        if (!state || !panel) return;
        const next = new Map<string, string>();
        for (const plan of state.distributedPlans) for (const job of plan.jobs) {
            if (job.lifecycleProtocol !== 2 || !job.commandId || !job.workerId) continue;
            const id = JSON.stringify([plan.id, job.index, job.workerId, job.commandId, job.runKey, job.attempt, job.outputDir]);
            const before = this.observations.get(id);
            const now = job.verifiedCompletionValid ? "completed" : job.status === "completed" ? "verifying" : job.status;
            next.set(id, now);
            if (!before || before === now || !["queued","running","verifying","pending"].includes(before)) continue;
            const label = [job.case || job.commandId, job.workerId].join(" · ");
            if (now === "failed" && this.alerts.failed && !job.statusQueryError)
                void vscode.window.showWarningMessage(label + " · 任务失败");
            if (now === "completed" && this.alerts.completed)
                void vscode.window.showInformationMessage(label + " · 执行及产物已核实");
        }
        this.observations = next;
        void panel.webview.postMessage({ type: "workbenchState", state: { ...state, alerts: this.alerts } });
        const link = this.location;
        this.location = undefined;
        if (link && host.projectContextIsCurrent(link.owner))
            void panel.webview.postMessage({ type: "experimentCodexLocate", target: link.target, root: owner.root, projectGeneration: owner.generation });
    }

    private async dispatch(panel: vscode.WebviewPanel, data: any) {
        if (this.panel !== panel || !data) return;
        if (data.command === "workbenchReady") { this.ready = true; this.schedule(); return; }
        const host = this.host, owner = host.captureProjectContext();
        const current = () => this.panel === panel && !owner.signal?.aborted && host.projectContextIsCurrent(owner);
        if (!this.ready || !owner.root || !current() || data.root !== owner.root ||
            data.projectGeneration !== owner.generation || this.unavailable()) {
            this.schedule();
            return;
        }
        const post = (message: any) => {
            if (!current()) return;
            const output = { ...message, root: owner.root, projectGeneration: owner.generation };
            for (const key of ["message", "error", "notice"]) if (typeof output[key] === "string") output[key] = this.redact(output[key]);
            if (message.result?.recent) {
                const recent = message.result.recent;
                output.result = { ...message.result, recent: { ...recent, lines: this.redact(recent.lines.join("\n")).split("\n") } };
            }
            if (message.preview?.lines) {
                const { first, last, lines } = message.preview;
                output.preview = { first, last, lines: this.redact(lines.join("\n")).split("\n") };
            }
            return panel.webview.postMessage(output);
        };
        try {
            switch (data.command) {
                case "openSidebar": await vscode.commands.executeCommand("simpleExperiment.openPanel"); break;
                case "experimentAlerts": this.alerts = { failed: data.failed === true, completed: data.completed === true }; break;
                case "experimentPlan": await experimentPlanMessage(host, data, vscode, post); break;
                case "experimentResource": await handleExperimentResourceMessage(host, data, vscode, post); break;
                case "experimentCodex": await experimentCodexMessage(host, data, post); break;
                case "experimentAction": await experimentAction(host, data, vscode, post); this.schedule(); break;
                case "experimentLog": {
                    const { workerId, workflowId, commandId, index } = data.target || {};
                    const match = host.serverPlanProgress().filter((p: any) => p.id === workflowId && p.projectId === data.target?.projectId
                        && p.planFile === data.target?.planFile).flatMap((p: any) => p.jobs)
                        .filter((j: any) => j.index === index && j.commandId === commandId && j.workerId === workerId && j.lifecycleProtocol === 2);
                    if (match.length !== 1) {
                        post({ type: "taskLogInspectionResult", requestId: data.requestId, error: "当前任务身份已变化。" });
                        break;
                    }
                    await host.inspectTaskLogFromUi({ workerId, workflowId, commandId, index, action: "open", lines: 100,
                        requestId: data.requestId }, { webview: { postMessage: post }, current });
                    break;
                }
            }
        } catch (error) { post({ type: "workbenchNotice", message: String(error), error: true }); }
    }

    dispose() {
        if (this.closed) return;
        this.closed = true;
        if (this.timer) clearTimeout(this.timer);
        this.timer = undefined;
        const panel = this.panel, bar = this.bar;
        this.panel = undefined;
        this.bar = undefined;
        this.ready = false;
        this.location = undefined;
        this.clearProject();
        try { panel?.dispose(); } finally { bar?.dispose(); }
    }
}
