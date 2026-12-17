"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderExperimentWorkbench = renderExperimentWorkbench;
const ExperimentIcons_1 = require("./ExperimentIcons");
const node_crypto_1 = require("node:crypto");
const ExperimentProgress_1 = require("./ExperimentProgress");
const ExperimentResources_1 = require("./ExperimentResources");
const ExperimentCodex_1 = require("./ExperimentCodex");
const ExperimentPlans_1 = require("./ExperimentPlans");
// This function is serialized into the webview. Only the explicitly supplied factories run there.
function mountWorkbench(api, progress, resources, codexFactory, plans, glyph) {
    const el = (id) => document.getElementById(id);
    const input = (id) => el(id);
    const escape = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    const labels = { running: "运行中", queued: "排队", pending: "未派发", failed: "失败",
        stopped: "已停止", cancelled: "已取消", completed: "已结束", unknown: "待核对", stopping: "停止中" };
    let state, rows = [], selected = "", pin = "", sequence = 0, page, logRequest = "";
    let pendingAction = "", actionOwner = "";
    let transferFollow;
    const post = (message) => {
        if (!state || (message.root !== undefined && message.root !== state.workspace.root) ||
            (message.projectGeneration !== undefined && message.projectGeneration !== state.projectGeneration))
            return;
        api.postMessage({ ...message, root: state.workspace.root, projectGeneration: state.projectGeneration });
    };
    const target = ({ workerId, workflowId, index, commandId, projectId, planFile }) => ({ workerId, workflowId, index, commandId, projectId, planFile });
    const identity = (row) => JSON.stringify([target(row), row.runKey, row.attempt, row.outputDir]);
    const active = () => rows.find(r => identity(r) === selected);
    // A transfer replaces the execution identity, not the declared job. This
    // key is only for the owning view; every action still sends the exact row.
    const logicalJob = (row) => row?.lifecycleProtocol === 2 && Number.isSafeInteger(row.index) && row.index >= 0 &&
        [row.projectId, row.workflowId, row.planFile, row.globalJobId].every(x => typeof x === "string" && x.length > 0)
        ? JSON.stringify([row.projectId, row.workflowId, row.planFile, row.index, row.globalJobId]) : "";
    const filters = () => rows.filter(row => (!input("status").value || row.status === input("status").value)
        && (!input("worker").value || row.workerId === input("worker").value));
    const notice = (text = "", error = false) => {
        el("notice").textContent = text;
        el("notice").classList.toggle("danger", error);
    };
    const codex = codexFactory({ postMessage: post }, pos => ({ project: state?.workspace?.root, row: rows[pos], page }));
    plans.bind({ post });
    resources.bind({ post, openTask: row => selectUser(row, true), refresh: drawResources });
    el("resourceStyle").textContent = resources.css + progress.css;
    let tab = "Task", listMode = false;
    function layout() {
        const list = tab === "Task" && (listMode || !active());
        const task = !!active() && (tab === "Task" || tab === "Log");
        el("workspace").classList.toggle("list", list);
        el("workspace").classList.toggle("logs", tab === "Log");
        el("backList").hidden = list;
        el("listTitle").hidden = !list;
        el("queueArea").hidden = !list;
        el("gpuArea").hidden = tab !== "Gpu";
        el("transferArea").hidden = tab !== "Transfer";
        el("planArea").hidden = tab !== "Plan";
        el("mcp").hidden = tab !== "Mcp";
        el("task").hidden = !task;
        el("empty").hidden = task || !["Task", "Log"].includes(tab);
        el("progress").hidden = list || tab !== "Task";
        el("taskDetails").hidden = list || tab !== "Task";
        for (const button of Array.from(document.querySelectorAll("[data-tab]"))) {
            button.setAttribute("aria-pressed", String(tab === button.dataset.tab));
        }
    }
    function navigate(next, list = false) {
        tab = next;
        listMode = list;
        layout();
        if (tab === "Gpu" || tab === "Transfer")
            drawResources();
        if (tab === "Task")
            drawProgress();
    }
    el("tabs").onclick = event => {
        const dest = event.target.closest("[data-tab]")?.dataset.tab;
        if (dest)
            navigate(dest);
    };
    el("backList").onclick = el("allTasks").onclick = () => navigate("Task", true);
    el("planLink").onclick = () => navigate("Plan");
    el("allGpu").onclick = () => navigate("Gpu");
    const statusIcon = { running: "circle-play", queued: "clock-3", failed: "circle-x", completed: "circle-check", stopped: "circle-minus" };
    const badge = (row) => '<span class="state ' + escape(row.status) + '">' + glyph(statusIcon[row.status] || "circle-dot") +
        escape(row.verifiedCompletionValid ? "已完成" : labels[row.status] || row.status) + '</span>';
    function elapsed(row) {
        const start = Date.parse(row.startedAt);
        const end = row.status === "running" ? Math.min(Date.now(), Date.parse(row.lastObservedAt) + 30000) : Date.parse(row.finishedAt);
        const seconds = Math.floor((end - start) / 1000);
        return !(seconds >= 0) ? "—" : [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
            .map(n => String(n).padStart(2, "0")).join(":");
    }
    function assignment(row) {
        const gpu = state.gpu?.[row.workerId];
        const cards = Array.isArray(gpu) ? gpu : gpu?.gpus;
        const card = cards?.find((c) => String(c.index ?? c.id) === String(row.gpuId));
        const id = row.workerId ? row.workerId + (row.gpuId == null ? "" : " · GPU " + row.gpuId) : "未分配";
        el("taskInfo").textContent = id;
        el("allocation").textContent = id;
        el("memory").textContent = card?.memoryUsedMb != null && card.memoryTotalMb ?
            (card.memoryUsedMb / 1024).toFixed(1) + " / " + (card.memoryTotalMb / 1024).toFixed(1) + " GB" : "未核实";
    }
    function transferSummary() {
        const summary = resources.summary();
        el("transferCount").textContent = summary;
        el("transferCount").hidden = !summary;
    }
    function drawResources() {
        if (!state)
            return;
        resources.paint(el("gpu"), el("sftp"));
        transferSummary();
    }
    function resetLog() {
        page = undefined;
        logRequest = "";
        input("search").value = "";
        input("follow").checked = false;
        el("logBody").textContent = "";
        el("logInfo").textContent = "";
        el("logOpen").textContent = "读取日志";
    }
    function select(row, reveal = false) {
        const next = row ? identity(row) : "";
        if (next !== selected) {
            selected = next;
            resetLog();
            notice();
            if (pin)
                pin = next;
        }
        if (reveal) {
            input("status").value = "";
            input("worker").value = "";
        }
        render();
        if (reveal)
            navigate("Task");
    }
    function selectUser(row, reveal = false) {
        if ((row ? identity(row) : "") !== selected)
            transferFollow = undefined;
        select(row, reveal);
    }
    function followTransfer(refreshNotice = false) {
        const follow = transferFollow;
        if (!follow)
            return false;
        const matches = rows.filter(row => follow.job ? logicalJob(row) === follow.job : identity(row) === follow.origin);
        const row = matches.length === 1 ? matches[0] : undefined;
        const original = row?.commandId === follow.command && row?.workerId === follow.worker;
        const target = follow.result?.target;
        const queuedLocally = row?.status === "pending" && row.localQueueOnly === true && !row.commandId && !row.workerId &&
            (!target || !row.automaticWorkerId || row.automaticWorkerId === target.workerId);
        const knownSuccessor = !!follow.successor && row?.commandId === follow.successor.command && row?.workerId === follow.successor.worker;
        const confirmedSuccessor = follow.result?.status === "submitted" && !!target && !!row?.workerId && !!row.commandId &&
            row.workerId === target.workerId && row.commandId === target.commandId && row.commandId !== follow.command && !row.blockReason;
        const next = row && (original ? !follow.moved :
            follow.successor ? knownSuccessor :
                (queuedLocally && (follow.moved || !follow.result || follow.result.status === "submitted")) || confirmedSuccessor) ? row : undefined;
        if (next && !original) {
            follow.moved = true;
            if (next.commandId && next.workerId)
                follow.successor = { command: next.commandId, worker: next.workerId };
        }
        const key = next ? identity(next) : "";
        const changed = selected !== key;
        pin = follow.pinned ? key : "";
        select(next);
        if (changed || refreshNotice) {
            if (follow.result)
                notice((next ? "" : "原任务 " + follow.command + " · ") + follow.result.message, follow.result.error);
            else
                notice("正在核对 " + follow.command);
        }
        return true;
    }
    function reset() {
        rows = [];
        transferFollow = undefined;
        pin = selected = pendingAction = actionOwner = "";
        state = undefined;
        tab = "Task";
        listMode = false;
        resetLog();
        progress.render(undefined, undefined);
        input("status").value = input("worker").value = "";
        document.querySelectorAll("dialog").forEach(d => d.close());
        document.querySelectorAll("details[open]").forEach(d => d.removeAttribute("open"));
        notice();
    }
    function drawLog() {
        const body = el("logBody"), query = input("search").value;
        const lines = page?.recent?.lines || (!page && active()?.logTail ? active().logTail.split(/\r?\n/).filter(Boolean).slice(-3) : []);
        const oldTop = body.scrollTop;
        const text = lines.join("\n");
        const parts = query ? text.split(query) : [text];
        body.innerHTML = parts.map(escape).join("<mark>" + escape(query) + "</mark>");
        body.scrollTop = input("follow").checked && !query ? body.scrollHeight : oldTop;
        el("logInfo").textContent = page?.error || (!page ? (lines.length ? "最近观测" : active()?.status === "queued" ? "排队中，尚无运行日志" : "尚未读取") :
            [page.workerId, page.commandId, "最近 " + lines.length + " 行", new Date(page.readAt).toLocaleTimeString(),
                query ? parts.length - 1 + " 处匹配" : ""].filter(Boolean).join(" · "));
        el("logShare").hidden = !page?.recent?.lines?.length;
    }
    function readLog() {
        const row = active();
        if (!row?.commandId || logRequest)
            return;
        logRequest = String(++sequence);
        input("logOpen").disabled = true;
        el("logOpen").textContent = "读取中…";
        post({ command: "experimentLog", requestId: logRequest, target: target(row) });
    }
    function sample(row) {
        if (!row || !page || identity(row) !== selected)
            return row;
        return { ...row, logTail: page.recent?.lines.join("\n"), logReadAt: page.readAt };
    }
    function drawProgress() {
        const data = sample(active());
        if (!page?.error && el("progress").contains(document.activeElement) && el("progress").dataset.owner === selected)
            return;
        el("progress").dataset.owner = selected;
        el("progress").innerHTML = progress.render(state, data);
        progress.mount(el("progress"));
    }
    function drawQueue() {
        const queue = el("queue");
        const oldFocus = queue.contains(document.activeElement);
        const list = filters();
        el("count").textContent = String(rows.length);
        el("summary").textContent = ["running", "queued", "completed", "failed"].map(s => {
            const n = rows.filter(r => r.status === s).length;
            return n ? n + " " + labels[s] : "";
        }).filter(Boolean).join("　");
        queue.innerHTML = list.map(r => {
            const current = identity(r) === selected;
            const percent = progress.percent(sample(r));
            const title = r.case || r.commandId || "任务 " + r.index;
            return `<button data-pos="${rows.indexOf(r)}" aria-pressed="${current}" title="${escape(r.planFile)}">
                <span>${escape(title)}</span><span>${escape(r.workerId || "未分配")}${r.gpuId != null ? " / " + escape(r.gpuId) : ""}</span>
                ${badge(r)}<span class="percent"><i><em style="width:${percent ?? 0}%"></em></i>${percent == null ? "—" : percent + "%"}</span>
                <span>${elapsed(r)}</span></button>`;
        }).join("") || '<p class="muted">没有匹配任务</p>';
        if (oldFocus)
            queue.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
    function render() {
        drawQueue();
        const row = active(), pos = rows.indexOf(row);
        layout();
        const planFile = row?.planFile || state.planOverview?.selected || "查看 PLAN";
        el("planLink").textContent = planFile.split(/[\\/]/).pop();
        el("plans").innerHTML = plans.render(state, row);
        if (!row) {
            progress.render(state, undefined);
            return;
        }
        el("taskName").textContent = row.case || row.commandId || "任务 " + row.index;
        assignment(row);
        el("taskBadge").innerHTML = badge(row);
        el("command").textContent = row.commandId || "未分配";
        el("planName").textContent = row.planFile;
        el("runtime").textContent = elapsed(row);
        el("logName").textContent = (row.case || row.commandId || "任务") + " / " + (row.logPath?.split(/[\\/]/).pop() || "日志");
        el("pin").title = pin ? "取消固定" : "固定任务";
        el("pin").setAttribute("aria-label", el("pin").title);
        el("pin").setAttribute("aria-pressed", String(!!pin));
        const exact = !!row.commandId && !!row.workerId && row.lifecycleProtocol === 2;
        el("identity").textContent = ["项目 " + row.projectId, "PLAN " + row.workflowId, "任务 " + row.index, "命令 " + (row.commandId || "未分配"),
            row.runKey && "运行 " + row.runKey, row.outputDir && "输出 " + row.outputDir].filter(Boolean).join("\n");
        el("evidence").textContent = row.verifiedCompletionValid ? "执行及声明产物已核实 · " + (row.verifiedCompletion?.verifiedAt || "时间未记录") :
            "执行 " + (row.executionState || "未确认") + " · 退出码 " + (row.exitCode ?? "未知") + " · 产物 " + (row.resultState || "未核实");
        el("failure").textContent = [row.error || row.failureDiagnostic?.message || (row.status === "failed" ? "失败原因未上报" : ""),
            row.statusQueryError, row.verificationQueryError, row.artifactError].filter(Boolean).join(" · ");
        el("share").dataset.codexTask = el("logShare").dataset.codexLog = String(pos);
        input("share").disabled = !exact;
        input("logOpen").disabled = !exact || !!logRequest;
        input("follow").disabled = !exact || row.status !== "running";
        if (input("follow").disabled)
            input("follow").checked = false;
        for (const button of Array.from(document.querySelectorAll("[data-action]"))) {
            const action = button.dataset.action;
            button.hidden = action === "transfer" ? !["pending", "queued"].includes(row.status) :
                action === "retry" ? !["failed", "stopped", "cancelled", "unknown"].includes(row.status) :
                    action === "stop" && !["running", "queued", "unknown", "stopping"].includes(row.status);
            button.disabled = !exact || !!pendingAction;
        }
        el("transferInfo").textContent = row.recallRequested ? "召回已请求 · " + (row.recallOperationId || "等待回执")
            : row.manualDispatchNotice || (row.manualDispatch?.stage && !["running", "completed", "failed", "cancelled", "stopped"].includes(row.status)
                ? "派发阶段 · " + row.manualDispatch.stage : "");
        drawProgress();
        if (!page)
            drawLog();
    }
    function filter() {
        const choices = filters();
        const current = active();
        select(pin || choices.includes(current) ? current :
            choices.find(row => row.status === "running") || choices.find(row => row.status === "queued") || choices[0]);
    }
    el("status").onchange = el("worker").onchange = () => { transferFollow = undefined; filter(); };
    el("queue").onclick = e => {
        const button = e.target.closest("[data-pos]");
        if (button) {
            selectUser(rows[Number(button.dataset.pos)]);
            navigate("Task");
        }
    };
    el("queue").onkeydown = e => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key))
            return;
        e.preventDefault();
        const list = filters();
        const offset = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : list.indexOf(active()) + (e.key === "ArrowDown" ? 1 : -1);
        if (list[offset])
            selectUser(list[offset]);
        el("queue").querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
    };
    el("pin").onclick = () => {
        pin = pin ? "" : selected;
        if (transferFollow) {
            transferFollow.pinned = !!pin;
            followTransfer();
        }
        else
            filter();
    };
    el("sidebar").onclick = () => post({ command: "openSidebar" });
    el("logOpen").onclick = readLog;
    el("search").oninput = drawLog;
    el("follow").onchange = () => { if (input("follow").checked)
        readLog(); };
    el("completed").onchange = el("failed").onchange = () => post({ command: "experimentAlerts", completed: input("completed").checked, failed: input("failed").checked });
    el("actions").onclick = e => {
        const button = e.target.closest("[data-action]");
        const row = active();
        if (!button || button.disabled || button.hidden || pendingAction || !row)
            return;
        pendingAction = String(++sequence);
        actionOwner = selected;
        const job = button.dataset.action === "transfer" ? logicalJob(row) : "";
        transferFollow = button.dataset.action === "transfer" ? {
            job: job && rows.filter(candidate => logicalJob(candidate) === job).length === 1 ? job : "",
            origin: selected, worker: row.workerId, command: row.commandId, moved: false, pinned: !!pin
        } : undefined;
        notice("正在核对 " + row.commandId);
        post({ command: "experimentAction", action: button.dataset.action, target: target(row), requestId: pendingAction });
        render();
    };
    window.addEventListener("message", event => {
        const msg = event.data;
        if (msg?.type === "workbenchProblem") {
            reset();
            el("workspace").hidden = true;
            notice(msg.message, true);
            return;
        }
        if (msg?.type === "workbenchState") {
            const next = msg.state;
            if (next.workspace.root !== state?.workspace?.root || next.projectGeneration !== state?.projectGeneration)
                reset();
            state = next;
            el("workspace").hidden = false;
            el("project").textContent = state.workspace.name;
            el("project").title = state.workspace.root;
            rows = (state.distributedPlans || []).flatMap((plan) => plan.jobs.map((job) => ({
                ...job, workflowId: plan.id, planId: plan.id, planFile: plan.planFile, projectId: plan.projectId
            })));
            const workers = Array.from(new Set(rows.map(r => r.workerId).filter(Boolean)));
            const oldWorker = input("worker").value;
            if (oldWorker && !workers.includes(oldWorker))
                workers.unshift(oldWorker);
            const options = '<option value="">全部 Worker</option>' + workers.map(w => `<option>${escape(w)}</option>`).join("");
            if (el("worker").innerHTML !== options) {
                el("worker").innerHTML = options;
                input("worker").value = oldWorker;
            }
            if (state.alerts)
                for (const key of ["failed", "completed"])
                    input(key).checked = state.alerts[key];
            resources.update(state, rows);
            if (!followTransfer()) {
                if (pin && !active()) {
                    pin = "";
                    select(undefined);
                    notice("固定任务已变化，请重新选择。", true);
                }
                else
                    filter();
            }
            drawResources();
            codex.render(JSON.stringify([state.workspace.root, state.projectGeneration]));
            return;
        }
        if (!state || msg?.root !== state.workspace.root || msg.projectGeneration !== state.projectGeneration)
            return;
        if (msg.type === "experimentResourceResult")
            transferSummary();
        if (msg.type === "experimentCodexLocate") {
            const t = msg.target;
            if (t.kind === "task") {
                const found = rows.filter(r => r.workerId === t.workerId && r.commandId === t.commandId && r.index === t.index && r.workflowId === t.workflowId);
                if (found.length === 1)
                    selectUser(found[0], true);
                else
                    notice("无法唯一定位该任务。", true);
            }
            else {
                resources.locate(t);
                navigate(t.kind === "gpu" ? "Gpu" : "Transfer");
            }
        }
        if (msg.type === "taskLogInspectionResult" && logRequest && logRequest === msg.requestId) {
            const result = msg.result, row = active();
            logRequest = "";
            el("logOpen").textContent = "刷新日志";
            input("logOpen").disabled = false;
            if (!row || !Array.isArray(result?.recent?.lines) || result.workerId !== row.workerId || result.commandId !== row.commandId ||
                result.workflowId !== row.workflowId || result.index !== row.index || msg.error) {
                input("follow").checked = false;
                page = { error: msg.error || "日志身份已变化，请重新读取。" };
                progress.render(undefined, undefined);
                if (row) {
                    row.logTail = undefined;
                    row.logReadAt = undefined;
                }
            }
            else
                page = { ...result, readAt: new Date().toISOString(), state: "visible" };
            drawLog();
            drawProgress();
            drawQueue();
        }
        if (msg.type === "experimentActionResult" && pendingAction && msg.requestId === pendingAction) {
            pendingAction = "";
            if (transferFollow) {
                transferFollow.result = { status: msg.status, message: msg.message, error: !!msg.error, target: msg.transferTarget };
                followTransfer(true);
            }
            else {
                if (actionOwner === selected)
                    notice(msg.message, !!msg.error);
                render();
            }
        }
        if (msg.type === "experimentPlanResult" || msg.type === "workbenchNotice")
            notice(msg.message, !!msg.error);
    });
    window.setInterval(() => {
        if (!state || document.hidden)
            return;
        drawProgress();
        if (input("follow").checked && active()?.status === "running" && !document.querySelector("dialog[open]"))
            readLog();
    }, 5000);
    api.postMessage({ command: "workbenchReady" });
}
function renderExperimentWorkbench() {
    const nonce = (0, node_crypto_1.randomBytes)(18).toString("base64");
    return `<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
    <style>
    * {box-sizing:border-box;min-width:0;letter-spacing:0}
    body{--ink:#d3d3d3;--muted:#a7a7a7;--line:#303030;--blue:#76bef9;--green:#67d4a4;--amber:#edb66b;--surface:#181818;
        --editor:#1f1f1f;--hover:#2b2b2b;--selected:#20354a;--accent:#1989e4;--track:#414141;--red:#f28b89;
        color-scheme:dark;background:var(--editor);color:var(--ink);margin:0;padding:0;overflow-wrap:anywhere;
        font:13px/1.5 "Segoe UI","Microsoft YaHei UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
    body.vscode-light,body.vscode-high-contrast-light{color-scheme:light;--ink:#313131;--muted:#616161;--line:#dfdfdf;--blue:#005fb8;--green:#117653;--amber:#9c5900;
        --surface:#f8f8f8;--editor:white;--hover:#eaeaea;--selected:#e8f2fd;--accent:#005fb8;--track:#cecece;--red:#b8322c}
    body[class*="high-contrast"]{--line:var(--vscode-contrastBorder);--editor:var(--vscode-editor-background);--ink:var(--vscode-foreground);--muted:var(--ink)}
    [hidden]{display:none!important}
    #workspace{padding:0 20px 25px;margin:0 auto;max-width:1040px}
    button,input,select,textarea{font:inherit;color:inherit;border:1px solid var(--track);background:var(--surface);border-radius:3px;margin:0;padding:3px 7px;max-width:100%}
    button,summary,select,input[type=checkbox]{cursor:pointer}
    button{display:inline-flex;align-items:center;justify-content:center;gap:5px;color:var(--blue);background:none;border:0;padding:4px 6px}
    button:hover:not(:disabled){background:var(--hover);color:var(--ink)}
    button:disabled{opacity:.55;cursor:default}
    :focus-visible{outline:1px solid var(--accent);outline-offset:-1px}
    input[type=checkbox]{vertical-align:middle;accent-color:var(--accent)}
    summary{color:var(--muted);padding:4px 0}
    summary:hover,.running{color:var(--blue)}
    h2,h3,p,pre,dl,dd{margin:0}
    h2{font-size:19px;font-weight:600} h3{font-size:14px;font-weight:600}
    small,.muted,.state,.bar button,.bar select,summary{font-size:12px}
    .muted,small,.quiet,dt{color:var(--muted)}
    .danger,.failed{color:var(--red)} .completed{color:var(--green)} .queued{color:var(--amber)}
    .bar,.state,nav,.percent,header{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .state{gap:5px}
    .push{margin-left:auto}
    .icon{display:inline-block;width:15px;height:15px;stroke:currentColor;fill:none;stroke-linejoin:round;stroke-linecap:round;stroke-width:1.65;flex:none;vertical-align:middle}
    #notice:not(:empty){padding:6px 20px;border-bottom:1px solid var(--line)}
    #crumb{min-height:29px;font-size:12px;gap:4px}
    #crumb .icon{width:12px;height:12px}
    #crumb #sidebar .icon{width:15px;height:15px}
    header{padding:9px 0;min-height:48px}
    header>button{padding-left:0}
    nav{gap:17px;border-bottom:1px solid var(--line);margin-bottom:6px}
    nav button{border-radius:0;color:var(--muted);padding:8px 0;border-bottom:2px solid transparent}
    nav button[aria-pressed=true]{color:var(--ink);font-weight:600;border-color:var(--accent)}
    #count,#transferCount{border-radius:10px;background:var(--hover);font-weight:400;font-size:11px;min-width:17px;padding:0 4px}
    #taskTop{min-height:32px} #taskInfo{font-size:12px}
    #pin[aria-pressed=true]{color:var(--green)}
    #queueArea{margin:7px 0 17px}
    #queueArea>.bar{margin-bottom:6px}
    #queue{overflow:auto;max-height:48vh}
    #queue button,.columns{display:grid;grid-template-columns:1.55fr 1.08fr .88fr 1.12fr 70px;align-items:center;gap:8px;text-align:left;
        width:100%;border:0;border-left:2px solid transparent;border-bottom:1px solid var(--line);border-radius:0;padding:9px;color:inherit}
    .columns{font-size:12px;color:var(--muted);padding-block:5px}
    #queue button span:last-child,.columns span:nth-last-child(-n+2){text-align:right;font-size:12px}
    #queue button[aria-pressed=true]{background:var(--selected);border-left-color:var(--accent)}
    .percent{display:grid;grid-template-columns:1fr 32px;text-align:right;font-size:12px}
    .percent i,.percent em{display:block;background:var(--track);border-radius:2px;height:4px}
    .percent em{background:var(--blue)}
    .list h2#taskName{font-size:14px}
    #log{background:var(--surface);border:1px solid var(--line);margin:12px 0;padding:8px 12px}
    #log .bar{gap:5px}
    #logInfo{font-size:11px}
    #logName,#identity,#logBody,dialog pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.65 Consolas,"Cascadia Mono",monospace}
    #logBody:not(:empty){max-height:110px;overflow:auto;margin-top:5px}
    .logs #logBody:not(:empty){max-height:65vh}
    #search{width:111px;background:var(--editor);font-size:12px}
    mark{background:var(--vscode-editor-findMatchHighlightBackground,#dcaa3680);color:inherit}
    dl{display:grid;grid-template-columns:84px 1fr;gap:10px 6px;margin:14px 0}
    dl,#evidence{font-size:13px}
    #taskDetails{border-top:1px solid var(--line);margin-top:12px}
    #actions{margin:6px 0 12px}
    #actions button{margin:4px 6px 3px 0}
    #actions [data-action=stop]{color:var(--red)}
    #actions [data-action=transfer]{background:#0073c4;color:#fff}
    #mcp,#planArea,#gpuArea,#transferArea{padding-top:9px}
    #plans details,#mcp details{border-top:1px solid var(--line);margin:6px 0;padding-top:6px}
    #plans summary,#mcp summary{font-size:13px;color:var(--ink)}
    #plans .bar{padding:3px 0}
    #plans strong{display:none}
    dialog::backdrop{background:#0005}
    @media(max-width:580px){#workspace{padding-inline:12px}nav{gap:12px}#queue button,.columns{grid-template-columns:1.4fr 1fr 1fr}
        #queue button .percent{grid-column:1/3}.columns span:nth-last-child(-n+2){display:none}
        #log{padding:7px}#search{width:100px}#taskTop{gap:5px}h2{font-size:17px}}
    </style><style id="resourceStyle"></style></head>
    <body>${ExperimentIcons_1.experimentIcons}
    <div id="notice" role="status">正在读取项目状态…</div>
    <div id="workspace" hidden>
    <div id="crumb" class="bar muted"><span id="project"></span>${(0, ExperimentIcons_1.icon)("chevron-right")} SimpleExperiment
        <span class="push" data-experiment-codex></span><button id="sidebar" class="quiet" title="打开侧栏" aria-label="打开侧栏">${(0, ExperimentIcons_1.icon)("panel-left")}</button></div>
    <header><button id="backList" class="quiet">${(0, ExperimentIcons_1.icon)("arrow-left")} 任务队列</button>
        <h2 id="listTitle" hidden>任务队列</h2><button class="push quiet" id="planLink" title="查看 PLAN 与产物"></button></header>
    <nav id="tabs" aria-label="实验视图"><button id="tabTask" data-tab="Task">任务 <span id="count"></span></button>
        <button id="tabGpu" data-tab="Gpu">GPU</button><button data-tab="Log">日志</button>
        <button id="tabTransfer" data-tab="Transfer">传输 <span id="transferCount" hidden></span></button><button data-tab="Plan">PLAN</button><button id="tabMcp" data-tab="Mcp">MCP</button></nav>
    <aside id="queueArea"><div class="bar"><small id="summary"></small>
        <select class="push" id="status" aria-label="任务状态"><option value="">全部状态</option>
    <option value="running">运行中</option><option value="queued">排队</option><option value="pending">未派发</option>
    <option value="failed">失败</option><option value="completed">已结束</option><option value="stopping">停止中</option>
    <option value="stopped">已停止</option><option value="cancelled">已取消</option><option value="unknown">待核对</option></select></div>
    <details><summary>Worker 筛选</summary><select id="worker" aria-label="Worker"></select></details>
        <div class="columns"><span>任务名称</span><span>Worker / 卡</span><span>状态</span><span>进度</span><span>已用时</span></div>
        <div id="queue"></div></aside>
    <main><section id="empty" class="muted">暂无选中任务</section>
    <section id="task" hidden>
    <div class="bar" id="taskTop"><h2 id="taskName"></h2><span id="taskBadge"></span><span id="taskInfo" class="muted"></span>
        <button id="pin" class="push quiet">${(0, ExperimentIcons_1.icon)("target")}</button>
        <button id="share">${(0, ExperimentIcons_1.icon)("message-square-plus")} 加入 Codex</button></div>
    <div id="failure" class="danger"></div><div class="muted" id="transferInfo"></div>
    <div id="progress"></div>
    <div id="log"><div class="bar">${(0, ExperimentIcons_1.icon)("terminal")}<span id="logName"></span>
        <button class="push" id="logOpen">读取日志</button><button id="logShare" hidden>引用日志 ${(0, ExperimentIcons_1.icon)("arrow-up-right")}</button></div>
        <div class="bar muted"><span id="logInfo"></span><label class="push"><input type="checkbox" id="follow"> 跟随</label>
        <input type="search" id="search" placeholder="查找日志" aria-label="查找当前日志"></div><pre id="logBody" tabindex="0"></pre></div>
    <section id="taskDetails"><dl><dt>任务 ID</dt><dd id="command"></dd><dt>PLAN</dt><dd id="planName"></dd>
        <dt>已用时间</dt><dd id="runtime"></dd><dt>GPU 分配</dt><dd><span id="allocation"></span> · 显存 <span id="memory"></span></dd>
        <dt>完成证据</dt><dd id="evidence"></dd></dl><details id="actions"><summary>任务身份与操作</summary><pre id="identity"></pre>
    <button data-action="check">只核对原任务</button><button data-action="transfer">比较并转移</button><button data-action="retry">重试</button><button data-action="stop">停止任务</button></details>

        <div class="bar"><button id="allTasks">${(0, ExperimentIcons_1.icon)("list")} 全部任务</button><button id="allGpu">${(0, ExperimentIcons_1.icon)("arrow-up-right")} 全部 GPU</button></div>
    </section></section>
    <section id="planArea" hidden><div id="plans"></div></section>
    <section id="gpuArea" hidden><div id="gpu"></div></section>
    <section id="transferArea" hidden><div id="sftp"></div></section>
    <section id="mcp" hidden><div data-experiment-codex></div>
        <details><summary>${(0, ExperimentIcons_1.icon)("bell")} 窗口提醒</summary><label><input type="checkbox" id="failed"> 任务失败</label>　<label><input type="checkbox" id="completed"> 完成核实</label></details>
    </section></main></div>
    <script nonce="${nonce}">(${mountWorkbench.toString()})(acquireVsCodeApi(),(${ExperimentProgress_1.createExperimentProgress.toString()})(),
        (${ExperimentResources_1.createExperimentResources.toString()})(),(${ExperimentCodex_1.createExperimentCodex.toString()}),(${ExperimentPlans_1.createExperimentPlans.toString()})(),(${ExperimentIcons_1.icon.toString()}));</script></body></html>`;
}
