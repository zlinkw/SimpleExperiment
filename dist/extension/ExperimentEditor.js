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
exports.ExperimentEditor = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("node:path"));
const ExperimentWorkbench_1 = require("../ui/ExperimentWorkbench");
const ExperimentPlans_1 = require("../ui/ExperimentPlans");
const ExperimentResources_1 = require("../ui/ExperimentResources");
const ExperimentCodex_1 = require("./ExperimentCodex");
const ExperimentActions_1 = require("./ExperimentActions");
const ExperimentObservation_1 = require("./ExperimentObservation");
function projection(host, owner, redact) {
    const state = host.buildState({ workbench: true });
    const workers = host.enabledWorkerConfigs();
    const workerTunnels = (state.setup?.workerTunnels || []).map(({ id, displayName, enabled }) => ({
        id, displayName, enabled,
        executionReady: host.lastWorkerProbes?.[id] ? host.workerAcceptsTransfer(workers.find((w) => w.id === id)) : undefined
    }));
    const gpu = Object.fromEntries(Object.entries(state.gpu || {}).map(([worker, frame]) => {
        const rows = Array.isArray(frame) ? frame : frame.gpus || [];
        const gpus = rows.map(({ processes, ...card }) => ({ ...card, processes: (processes || []).map(({ submittedByThisClient, submittedJobCommandId }) => ({ submittedByThisClient, submittedJobCommandId })) }));
        return [worker, Array.isArray(frame) ? gpus : { ...frame, gpus }];
    }));
    const endpoints = (state.realtime?.endpoints || []).map(({ id, streamStatus, lastError }) => ({ id, streamStatus, lastError }));
    return {
        ...(0, ExperimentPlans_1.experimentPlanProjection)(host, state),
        workspace: { root: owner.root, name: path.basename(owner.root) },
        projectGeneration: owner.generation, planMatrixProjectGeneration: owner.generation,
        distributedPlans: (0, ExperimentObservation_1.observedPlans)(host, { distributedPlans: state.distributedPlans, workspace: { root: owner.root },
            planMatrixProjectGeneration: owner.generation }, redact),
        setup: { workerTunnels }, realtime: { endpoints }, gpu, fileTransfers: state.fileTransfers
    };
}
function redactWorkbenchText(value) {
    return value
        .replace(/(\bAuthorization["']?[ \t]*[:=][ \t]*)[^\r\n]*/gi, "$1<已脱敏>")
        .replace(/(agentToken|token|password|passwd|secret|privateKey|private_key)\s*[:=]\s*["']?[^"'\s,;]+/gi, "$1=<已脱敏>")
        .replace(/(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 <已脱敏>")
        .replace(/(-----BEGIN [^-]+ PRIVATE KEY-----)[\s\S]*?(-----END [^-]+ PRIVATE KEY-----)/gi, "$1<已脱敏>$2");
}
class ExperimentEditor {
    host;
    redact;
    panel;
    bar;
    timer;
    ready = false;
    closed = false;
    scope = "";
    location;
    alerts = { failed: false, completed: false };
    observations = new Map();
    constructor(host, context, redact = redactWorkbenchText) {
        this.host = host;
        this.redact = redact;
        if (context.extension?.id && typeof vscode.window.registerUriHandler === "function")
            (0, ExperimentCodex_1.installExperimentCodex)(host, target => this.open(target));
        if (typeof vscode.window.createStatusBarItem === "function") {
            const bar = this.bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
            bar.command = "simpleExperiment.openWorkbench";
            bar.tooltip = "打开实验工作台";
            this.schedule();
        }
    }
    open(target) {
        if (this.closed)
            return;
        if (target)
            this.location = { target, owner: this.host.captureProjectContext() };
        if (this.panel) {
            this.panel.reveal(this.panel.viewColumn);
            this.schedule();
            return;
        }
        const panel = this.panel = vscode.window.createWebviewPanel("simpleExperiment.workbench", "实验工作台", vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
        panel.onDidDispose(() => {
            if (this.panel !== panel)
                return;
            this.panel = undefined;
            this.ready = false;
            this.location = undefined;
            this.clearProject();
        });
        panel.onDidChangeViewState(() => this.schedule());
        panel.webview.onDidReceiveMessage(data => this.dispatch(panel, data));
        panel.webview.html = (0, ExperimentWorkbench_1.renderExperimentWorkbench)();
    }
    receiveStatus(id, status, command, message, extra) {
        return (0, ExperimentActions_1.receiveExperimentStatus)(this.host, id, status, command, message, extra);
    }
    schedule() {
        if (this.closed || this.timer)
            return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            try {
                this.refresh();
            }
            catch (error) {
                this.bar?.hide();
                void this.panel?.webview.postMessage({ type: "workbenchProblem", message: this.redact(String(error)) });
            }
        }, 120);
    }
    clearProject() {
        this.host.experimentLogWindows?.clear();
        this.host.experimentLogRequests?.clear();
        this.observations.clear();
        this.alerts = { failed: false, completed: false };
    }
    unavailable() {
        if (this.host.extensionRuntimeVersionState().reloadRequired)
            return "扩展已变化，请重新加载窗口。";
        if (this.host.panelLifecycleState === "maintenance")
            return "扩展维护中。";
        return "";
    }
    refresh() {
        const host = this.host, owner = host.captureProjectContext();
        const scope = JSON.stringify([owner.root, owner.generation]);
        if (scope !== this.scope) {
            this.clearProject();
            this.scope = scope;
        }
        const panel = this.panel, show = panel?.visible && this.ready;
        const reason = !owner.root ? "请打开项目文件夹。" : this.unavailable();
        if (reason) {
            this.bar?.hide();
            if (show)
                void panel.webview.postMessage({ type: "workbenchProblem", message: reason });
            return;
        }
        const state = show ? projection(host, owner, this.redact) : undefined;
        if (!host.projectContextIsCurrent(owner))
            return;
        if (this.bar) {
            const plans = state?.distributedPlans || host.serverPlanProgress();
            const jobs = plans.flatMap((p) => p.jobs);
            const count = (status) => jobs.filter((j) => j.status === status).length;
            this.bar.text = "$(beaker) 实验 " + count("running") + " 运行 · " + count("queued") + " 排队";
            this.bar.show();
        }
        if (!state || !panel)
            return;
        const next = new Map();
        for (const plan of state.distributedPlans)
            for (const job of plan.jobs) {
                if (job.lifecycleProtocol !== 2 || !job.commandId || !job.workerId)
                    continue;
                const id = JSON.stringify([plan.id, job.index, job.workerId, job.commandId, job.runKey, job.attempt, job.outputDir]);
                const before = this.observations.get(id);
                const now = job.verifiedCompletionValid ? "completed" : job.status === "completed" ? "verifying" : job.status;
                next.set(id, now);
                if (!before || before === now || !["queued", "running", "verifying", "pending"].includes(before))
                    continue;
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
    async dispatch(panel, data) {
        if (this.panel !== panel || !data)
            return;
        if (data.command === "workbenchReady") {
            this.ready = true;
            this.schedule();
            return;
        }
        const host = this.host, owner = host.captureProjectContext();
        const current = () => this.panel === panel && !owner.signal?.aborted && host.projectContextIsCurrent(owner);
        if (!this.ready || !owner.root || !current() || data.root !== owner.root ||
            data.projectGeneration !== owner.generation || this.unavailable()) {
            this.schedule();
            return;
        }
        const post = (message) => {
            if (!current())
                return;
            const output = { ...message, root: owner.root, projectGeneration: owner.generation };
            for (const key of ["message", "error", "notice"])
                if (typeof output[key] === "string")
                    output[key] = this.redact(output[key]);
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
                case "openSidebar":
                    await vscode.commands.executeCommand("simpleExperiment.openPanel");
                    break;
                case "experimentAlerts":
                    this.alerts = { failed: data.failed === true, completed: data.completed === true };
                    break;
                case "experimentPlan":
                    await (0, ExperimentPlans_1.experimentPlanMessage)(host, data, vscode, post);
                    break;
                case "experimentResource":
                    await (0, ExperimentResources_1.handleExperimentResourceMessage)(host, data, vscode, post);
                    break;
                case "experimentCodex":
                    await (0, ExperimentCodex_1.experimentCodexMessage)(host, data, post);
                    break;
                case "experimentAction":
                    await (0, ExperimentActions_1.experimentAction)(host, data, vscode, post);
                    this.schedule();
                    break;
                case "experimentLog": {
                    const { workerId, workflowId, commandId, index } = data.target || {};
                    const match = host.serverPlanProgress().filter((p) => p.id === workflowId && p.projectId === data.target?.projectId
                        && p.planFile === data.target?.planFile).flatMap((p) => p.jobs)
                        .filter((j) => j.index === index && j.commandId === commandId && j.workerId === workerId && j.lifecycleProtocol === 2);
                    if (match.length !== 1) {
                        post({ type: "taskLogInspectionResult", requestId: data.requestId, error: "当前任务身份已变化。" });
                        break;
                    }
                    await host.inspectTaskLogFromUi({ workerId, workflowId, commandId, index, action: "open", lines: 100,
                        requestId: data.requestId }, { webview: { postMessage: post }, current });
                    break;
                }
            }
        }
        catch (error) {
            post({ type: "workbenchNotice", message: String(error), error: true });
        }
    }
    dispose() {
        if (this.closed)
            return;
        this.closed = true;
        if (this.timer)
            clearTimeout(this.timer);
        this.timer = undefined;
        const panel = this.panel, bar = this.bar;
        this.panel = undefined;
        this.bar = undefined;
        this.ready = false;
        this.location = undefined;
        this.clearProject();
        try {
            panel?.dispose();
        }
        finally {
            bar?.dispose();
        }
    }
}
exports.ExperimentEditor = ExperimentEditor;
