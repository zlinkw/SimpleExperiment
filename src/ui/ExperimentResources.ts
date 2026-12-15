import * as path from "node:path";

type Send = (message: any) => unknown;
interface ResourceHooks {
    post: Send;
    openTask: (task: any) => void;
    refresh: () => void;
}

// Project the ledger before posting to a webview. In particular, do not forward
// target profiles, connection details, retry parameters or unrelated requests.
export function resourceTransferRows(snapshot: any, root: string) {
    if (!snapshot?.ok || !Array.isArray(snapshot.transfers) || !Array.isArray(snapshot.operations))
        throw new Error("无法确认 SimpleSFTP 的传输列表。");
    const rows: any[] = [];
    const belongs = (value: unknown) => typeof value === "string" && path.isAbsolute(value)
        && path.relative(root, value) === "";
    const operationRows = [...snapshot.operations, ...(snapshot.settledOperations || [])];
    const seen = new Set<string>();
    for (const op of operationRows) {
        const origin = op.origin, id = op.operationId, instance = op.operationInstanceId;
        if (!id || !instance || !belongs(origin?.localPath || origin?.consumerRoot)) continue;
        const method = String(origin.method || "");
        if (!/^(?:upload\.|sync\.(?:download|fromRemote|serverToServer)|handoff\.|download)/.test(method)) continue;
        const publication = snapshot.publications?.find((x: any) =>
            x.operationId === id && x.operationInstanceId === instance)?.publication;
        if (op.status === "settled" && !publication) continue;
        const matches = snapshot.transfers.filter((t: any) => t.operationId === id);
        const t = matches.find((item: any) => item.totalBytes > 0) || matches.at(-1);
        const targets = origin.targets || [];
        const remote = (value: any) => [value?.id || value?.host, value?.remotePath].filter(Boolean).join(" · ");
        const server = remote(targets[0] || origin) || remote(t) || "远端";
        const copy = method.startsWith("sync.serverToServer"), upload = method.startsWith("upload.") || method.startsWith("handoff.");
        const key = JSON.stringify([id, instance]);
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({
            operationId: id, operationInstanceId: instance, status: op.status, publication,
            direction: copy ? "Worker 同步" : upload ? "上传" : "下载",
            source: upload ? root : server, destination: copy ? remote(targets[1]) : upload ? server : root,
            startedAt: t?.startedAt || op.startedAt, phase: t?.phase, stalled: t?.stalled,
            totalBytes: t?.totalBytes, transferredBytes: t?.transferredBytes,
            completedFiles: t?.completedFiles, totalFiles: t?.totalFiles,
            lastProgressAt: t?.lastProgressAt
        });
    }
    return rows.reverse();
}

export async function handleExperimentResourceMessage(host: any, message: any, vscode: any, post: Send) {
    const context = host.captureProjectContext();
    const { action, requestId, projectGeneration, root } = message;
    const current = () => root && context.root === root && projectGeneration === context.generation && host.projectContextIsCurrent(context);
    if (!current()) return;
    if (action === "idle") {
        const worker = host.setupConfig?.workerTunnels?.find((w: any) => w.id === message.worker && w.enabled !== false);
        if (worker && /^\d+$/.test(String(message.gpu)))
            void vscode.window.showInformationMessage(`${worker.displayName || worker.id} · GPU ${message.gpu} 刚刚空闲。`);
        return;
    }
    const assertCurrent = () => { if (!current()) throw new Error("项目已切换，未继续传输操作。"); };
    const call = (name: string, params: any) => host.simpleSftpApiCall(name, params, 0, undefined, undefined, assertCurrent);
    const list = async () => resourceTransferRows(await call("transfers.list", { consumerRoot: root, includePublications: true }), root);
    let notice = "";
    try {
        if (action === "scope" || action === "preview") {
            const response = await vscode.commands.executeCommand(action === "scope"
                ? "simpleSftp.configureDownloadScope" : "simpleSftp.previewDownloadScope", { localPath: root });
            if (response?.error) throw new Error(response.error);
            if (current()) post({ type: "experimentResourceResult", requestId, projectGeneration, root, notice: response?.cancelled ? "已取消" : "" });
            return;
        }
        if (action === "cancel" || action === "reconcile") {
            const { operationId, operationInstanceId } = message;
            const row = (await list()).find(item => item.operationId === operationId && item.operationInstanceId === operationInstanceId);
            if (!row) throw new Error("当前项目中找不到原请求和实例，未执行操作。");
            assertCurrent();
            if (action === "cancel") {
                if (!["running", "draining"].includes(row.status)) throw new Error("传输状态已变化，请核对原请求。");
                const yes = await vscode.window.showWarningMessage(`取消这次${row.direction}？`,
                    { modal: true, detail: `${row.source} → ${row.destination}\n${operationId}\n已写入文件和暂存将保留。` }, "确认取消");
                assertCurrent();
                if (yes !== "确认取消") {
                    post({ type: "experimentResourceResult", requestId, projectGeneration, root, notice: "未请求取消。" });
                    return;
                }
            }
            const res = await call("transfers." + action, { operationId, operationInstanceId, consumerRoot: root });
            notice = res?.reason || (res?.settled === true ? "原请求已结束，文件结果请查看明细。"
                : res?.cancelled === true ? "已请求取消，等待原回执。" : "本次核对未确认结束。");
        } else if (action !== "list") return;
        const rows = await list();
        if (current()) post({ type: "experimentResourceResult", requestId, projectGeneration, root, notice, rows });
    } catch (error) {
        if (current()) post({ type: "experimentResourceResult", requestId, projectGeneration, root,
            error: [notice, error instanceof Error ? error.message : String(error)].filter(Boolean).join(" ") });
    }
}

export function createExperimentResources() {
    const css = `
    .er { font-variant-numeric:tabular-nums; overflow-wrap:anywhere; min-width:0; color:var(--ink); font-size:13px }
    .er .er-group { padding:14px 0; border-block-start:1px solid var(--line) }
    .er .er-group:first-child { border:0; padding-top:0 }
    .er .er-bar,.er .er-head { display:flex; align-items:center; gap:5px 12px; flex-wrap:wrap; padding:4px 0 }
    .er .er-head { gap:5px 8px }
    .er .er-end { margin-inline-start:auto }
    .er [data-er-current] { background:var(--vscode-list-inactiveSelectionBackground); box-shadow:inset 2px 0 var(--blue) }
    .er .er-muted,.er summary { color:var(--muted); font-size:12px }
    .er .er-alert { color:var(--vscode-editorWarning-foreground,#c58b26) }
    .er .er-ok { color:var(--green) }
    .er .er-grid { width:100%; overflow:auto; margin:6px 0 }
    .er .er-grid table { width:100%; table-layout:fixed; border-collapse:collapse; font-size:12px }
    .er .er-grid :is(th,td) { padding:8px; text-align:left; border-bottom:1px solid var(--line); white-space:normal; overflow-wrap:anywhere }
    .er .er-grid th { position:relative; color:var(--muted); font-weight:500; padding-block:5px; background:var(--surface) }
    .er .er-grid tbody tr:hover { background:var(--vscode-list-hoverBackground) }
    .er .er-resize { position:absolute; top:0; right:0; bottom:0; width:7px; cursor:col-resize; touch-action:none; border-right:1px solid var(--line) }
    .er .er-resize:hover { border-color:var(--blue) }
    .er .er-track { height:6px; background:var(--line); border-radius:4px; margin-top:5px; overflow:hidden; display:block }
    .er .er-track i { display:block; height:100%; background:var(--blue); border-radius:inherit }
    .er .er-track.er-load i { background:var(--green) }
    .er .er-link { color:var(--blue); background:none; border:0; padding:2px 0; white-space:normal; max-width:100%; font-size:12px }
    .er .er-link:hover:enabled { text-decoration:underline }
    .er .er-link[aria-disabled=true] { opacity:.6; cursor:default; text-decoration:none }
    .er .icon { vertical-align:middle; flex:none }
    .er .er-link .icon { margin-inline:2px }
    .er summary { cursor:pointer; padding:4px 0 }
    .er summary:hover { color:var(--blue) }
    .er .er-spark { width:155px; height:33px; color:var(--green) }
    .er .er-files { list-style:none; margin:6px 0 10px; padding:0 }
    .er .er-files li { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:7px; padding:7px 0; border-bottom:1px solid var(--line) }
    .er .er-fact { display:grid; grid-template-columns:auto minmax(0,1fr); gap:6px 15px; margin:6px 0 }
    .er .er-fact dd { margin:0 }
    .er .er-bar input[type=checkbox] { width:auto }
    `;
    const esc = (value: unknown) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
    const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
    const array = (v: any): any[] => Array.isArray(v) ? v : [];
    let state: any = {}, tasks: any[] = [], project = "", options: ResourceHooks;
    let pending = "", notice = "", error = "", counter = 0, received = false, fetchedAt = 0;
    let transfers: any[] = [], workers: any[] = [];
    let paintedProject = "", staleTransfers = false;
    type Target = { kind: "gpu"; workerId: string; gpuId: string | number }
        | { kind: "transfer"; operationId: string; operationInstanceId: string };
    let target: Target | undefined, reveal = false;
    function locate(next: Target) {
        target = next;
        reveal = true;
        if (target.kind === "transfer") {
            received = false;
            error = "";
        }
    }
    function scheduleReveal(kind: Target["kind"]) {
        const expected = target;
        if (!reveal || expected?.kind !== kind) return;
        window.requestAnimationFrame?.(() => {
            if (!reveal || expected !== target) return;
            const result = document.querySelector(`.er[data-er-page="${kind}"] [data-er-current]`);
            if (!result) return;
            result.scrollIntoView({ block: "nearest", inline: "nearest" });
            reveal = false;
        });
    }
    const open = new Set<string>(), watches = new Set<string>();
    type Sample = { at: number; util?: number; busy?: boolean };
    const history = new Map<string, Sample[]>();
    const keyOf = (worker: string, card: string) => JSON.stringify([worker, String(card)]);
    const icon = (id: string) => `<svg aria-hidden="true" class="icon"><use href="#i-${id}"/></svg>`;
    const track = (value: number | undefined, load = false) => num(value) === undefined ? ""
        : `<span aria-hidden="true" class="er-track${load ? " er-load" : ""}"><i style="width:${Math.min(100, value!)}%"></i></span>`;
    const action = (op: string, label: string, data = "", disabled = false) => {
        const unavailable = !disabled ? "" : op === "up" || op === "down" ? "disabled" : 'aria-disabled="true"';
        return `<button type="button" class="er-link" data-er="${op}" ${data} ${unavailable}>${op === "list" ? icon("refresh-cw") : ""}${esc(label)}${op === "job" ? icon("arrow-up-right") : ""}</button>`;
    };
    function post(action: string, fields: any = {}) {
        options.post({ command: "experimentResource", action, root: state.workspace.root, projectGeneration: state.projectGeneration, ...fields });
    }
    function request(action: string, row?: any) {
        if (pending || !state.workspace?.root || !options) return;
        pending = "er-" + (++counter);
        post(action, { requestId: pending, operationId: row?.operationId, operationInstanceId: row?.operationInstanceId });
    }
    function details(id: string, title: string, inner: string) {
        return `<details data-er-id="${esc(id)}" ${open.has(id) ? "open" : ""}><summary>${esc(title)}</summary>${inner}</details>`;
    }
    const definitions = [
        ["gpu", "卡号", 68], ["busy", "占用 / 任务", 120], ["util", "负载", 66],
        ["mem", "已用 / 总量", 119], ["free", "可用", 83], ["queue", "排队", 60]
    ] as const;
    type Column = { id: string; label: string; width: number; visible: boolean };
    const columns = new Map<string, Column[]>();
    const storageKey = (worker: string) => "experiment.resources.columns." + JSON.stringify([state.workspace?.root, worker]);
    let storageError = "";
    function getColumns(worker: string) {
        if (columns.has(worker)) return columns.get(worker)!;
        let raw: any[] = [];
        try { raw = array(JSON.parse(window.localStorage.getItem(storageKey(worker)) || "[]")); }
        catch { storageError = "列设置暂不可读，已使用默认值。"; }
        const cols = definitions.map(([id, label, width]) => {
            const saved = raw.find(c => c?.id === id);
            return { id, label, visible: id === "gpu" || saved?.visible !== false, width: Math.min(420, Math.max(56, num(saved?.width) ?? width)) };
        });
        const order = (id: string) => raw.findIndex(c => c?.id === id);
        cols.sort((a, b) => order(a.id) - order(b.id));
        columns.set(worker, cols);
        return cols;
    }
    function save(worker: string) {
        try { window.localStorage.setItem(storageKey(worker), JSON.stringify(getColumns(worker))); storageError = ""; }
        catch { storageError = "当前窗口无法保存列设置。"; }
    }
    let drag: { worker: string; id: string; x: number; start: number; width: number } | undefined;
    function update(next: any, jobs: any[]) {
        const scope = JSON.stringify([next.workspace?.root, next.projectGeneration]);
        if (scope !== project) {
            project = scope;
            target = undefined; reveal = false;
            drag = undefined;
            open.clear(); watches.clear(); history.clear(); columns.clear();
            pending = notice = error = storageError = "";
            received = false; transfers = []; fetchedAt = 0; staleTransfers = false;
        }
        state = next; tasks = array(jobs);
        const active = new Set<string>();
        workers = array(next.setup?.workerTunnels).map(w => {
            const frame = next.gpu?.[w.id];
            const endpoint = array(next.realtime?.endpoints).find(e => e.id === w.id);
            const failed = !!frame?.message || ["stale","offline","error"].includes(frame?.status);
            const at = Date.parse(frame?.updatedAt);
            const fresh = !failed && w.enabled !== false && Number.isFinite(at) && !["快照", "离线导入"].includes(frame?.source);
            const cards = array(frame?.gpus || frame).map(g => {
                const id = String(g.index ?? g.id ?? "—");
                const key = keyOf(w.id, id);
                active.add(key);
                const procs = array(g.processes);
                const busy = fresh ? !!(procs.length || g.processCount > 0 || g.runKey && g.runKey !== "-" || g.busy === true) : undefined;
                const series = history.get(key) || [];
                const previous = series.at(-1);
                if (fresh && (!previous || previous.at < at)) {
                    if (previous?.busy && busy === false && watches.delete(key) && options) post("idle", { worker: w.id, gpu: id });
                    series.push({ at, util: num(g.utilizationPercent), busy });
                    if (series.length > 60) series.shift();
                } else if (!fresh && previous?.busy !== undefined) series.push({ at: previous.at, busy: undefined });
                history.set(key, series);
                return { id, g, busy, procs, key, series };
            });
            return { ...w, frame, failed, fresh, cards, endpoint };
        });
        for (const key of history.keys()) if (!active.has(key)) { history.delete(key); watches.delete(key); }
        if (drag && !workers.some(w => w.id === drag?.worker)) drag = undefined;
    }
function spark(samples: Sample[]) {
        const good = samples.filter(s => s.util !== undefined);
        if (good.length < 2) return '<span class="er-muted">等待更多负载观测</span>';
        const start = good[0].at, end = good.at(-1)!.at;
        const deltas = good.slice(1).map((s, i) => s.at - good[i].at).sort((a, b) => a - b);
        const gap = 2 * deltas[Math.floor((deltas.length - 1) / 2)];
        let line = "", last: number | undefined;
        for (const sample of samples) {
            if (sample.util === undefined) { last = undefined; continue; }
            const x = 150 * (sample.at - start) / (end - start), y = 31 - Math.min(100, sample.util) * .3;
            line += (last === undefined || sample.at - last > gap ? "M" : "L") + x + " " + y;
            last = sample.at;
        }
        return `<svg role="img" aria-label="本窗口近期负载" class="er-spark" viewBox="0 0 150 33"><path d="${line}" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
    }
    function workerHtml(w: any) {
        const config = getColumns(w.id);
        const visible = config.filter(c => c.visible);
        const width = (c: Column) => drag && drag.worker === w.id && drag.id === c.id ? drag.width : c.width;
        const data = `data-er-worker="${esc(w.id)}"`;
        const settings = details("columns-" + w.id, "列设置", config.map((col, i) => {
            const attrs = `${data} data-er-col="${col.id}"`;
            return `<div class="er-bar"><label><input type="checkbox" data-er="visibility" ${attrs} ${col.visible ? "checked" : ""} ${col.id === "gpu" ? "disabled" : ""}> ${col.label}</label>${action("up", "上移", attrs, !i)}${action("down", "下移", attrs, i === config.length - 1)}</div>`;
        }).join(""));
        const connected = ["connected", "online", "ready"].includes(w.endpoint?.streamStatus);
        const status = w.enabled === false ? "未启用" : ["已启用",
            connected ? "已连接" : w.endpoint?.streamStatus || "连接未知",
            w.executionReady === true ? "可执行" : w.executionReady === false ? "暂不可执行" : "就绪未核实"].join(" · ");
        const warning = w.failed ? "最近观测失败 " + (w.frame.message || "") : w.endpoint?.lastError;
        const models = new Map<string, number>();
        for (const { g } of w.cards) {
            const name = String(g.name || "GPU");
            models.set(name, (models.get(name) || 0) + 1);
        }
        const devices = Array.from(models, ([name, count]) => esc(name) + " × " + count).join(" · ");
        const header = `<div class="er-head"><span class="${connected && w.enabled !== false && !warning ? "er-ok" : "er-muted"}">${icon("server")}</span><b>${esc(w.displayName || w.id)}</b>
            <span class="er-muted">${devices}</span><span class="er-muted er-end">${esc(status)}</span></div>`
            + (warning ? `<div class="er-alert">${esc(warning)}</div>` : "");
        if (!w.cards.length || w.enabled === false) return header + '<div class="er-muted">暂无当前 GPU 观测</div>';
        const table = w.cards.map(({ g, id, busy, procs }: any) => {
            const used = num(g.memoryUsedMb), total = num(g.memoryTotalMb);
            const matchesCard = (t: any) => t.workerId === w.id &&
                [t.gpuId, ...array(t.gpuIds)].some(index => index != null && String(index) === id);
            const queue = tasks.filter(t => matchesCard(t) && ["queued","pending","waiting"].includes(t.status));
            const links = new Set<string>();
            let unknown = Number(g.processCount) > procs.length;
            if (w.fresh) for (const proc of procs) {
                const matches = proc.submittedByThisClient && proc.submittedJobCommandId
                    ? tasks.filter(t => t.commandId === proc.submittedJobCommandId && t.workerId === w.id
                        && (t.gpuId == null && !array(t.gpuIds).length || matchesCard(t))) : [];
                if (matches.length !== 1) { unknown = true; continue; }
                const task = matches[0];
                const reference = JSON.stringify([w.id, id, task.workflowId, task.commandId, task.index]);
                links.add(action("job", task.case || task.commandId, `data-er-job="${tasks.indexOf(task)}" data-er-ref="${esc(reference)}"`));
            }
            if (unknown && w.fresh || busy && !links.size) links.add("归属未确认");
            const usage = (n: number | undefined) => n === undefined ? "—" : (n / 1024).toFixed(1);
            const load = num(g.utilizationPercent);
            const memory = total && used !== undefined ? used * 100 / total : undefined;
            const cells: Record<string, string> = {
                gpu: `<b title="${esc(g.name)}">GPU ${esc(id)}</b>`,
                busy: busy === undefined ? "未核实" : busy ? [...links].join(" · ") : '<span class="er-ok">空闲</span>',
                util: load === undefined ? "—" : load + "%" + (w.fresh ? track(load, true) : ""),
                mem: usage(used) + " / " + usage(total) + " GiB" + (w.fresh ? track(memory) : ""),
                free: w.fresh && used !== undefined && total !== undefined && total >= used ? usage(total - used) + " GiB" : "—",
                queue: queue.length ? `<span class="er-alert">${queue.length} 项</span>` : "0"
            };
            const match = target?.kind === "gpu" && target.workerId === w.id && String(target.gpuId) === id;
            return (match ? "<tr data-er-current>" : "<tr>") + visible.map(c => "<td>" + cells[c.id] + "</td>").join("") + "</tr>";
        }).join("");
        const more = w.cards.map(({ id, g, key, series, busy }: any) => {
            const temperature = num(g.temperature), power = num(g.powerWatts);
            const share = !w.fresh ? "" : `<button type="button" class="er-link" data-codex-gpu="${esc(id)}" data-worker="${esc(w.id)}" data-observed="${esc(w.frame.updatedAt)}">${icon("message-square-plus")}加入 Codex</button>`;
            const watch = busy || watches.has(key) ? action("watch", watches.has(key) ? "取消空闲提醒" : "空闲时提醒一次", `${data} data-er-card="${esc(id)}"`) : "";
            return `<div class="er-bar"><b>GPU ${esc(id)}</b>${esc(g.name)} ${temperature !== undefined ? temperature + " °C" : ""} ${power !== undefined ? power + " W" : ""}${spark(series)}${watch}${share}</div>`;
        }).join("");
        const observed = w.fresh ? new Date(w.frame.updatedAt).toLocaleString() : w.frame?.updatedAt || "时间未知";
        return header + `<div class="er-head"><span class="er-muted er-end">${w.fresh ? "观测" : "历史读数，当前占用未知"} · ${esc(observed)}</span>${settings}</div>
            <div class="er-grid" data-er-grid="${esc(w.id)}"><table style="min-width:${visible.reduce((n,c) => n + width(c), 0)}px"><colgroup>${visible.map(c => `<col style="width:${width(c)}px">`).join("")}</colgroup>
            <thead><tr>${visible.map(c => `<th>${c.label}<span class="er-resize" ${data} data-er-col="${c.id}"></span></th>`).join("")}</tr></thead>
            <tbody>${table}</tbody></table></div>` + details("more-" + w.id, "设备详情与空闲提醒", more);
    }
    function gpu() {
        const goal = target?.kind === "gpu" ? target : undefined;
        const found = goal && workers.some(w => w.id === goal.workerId && w.enabled !== false &&
            w.cards.some((c: any) => c.id === String(goal.gpuId)));
        if (goal && found && reveal) open.add("more-" + goal.workerId);
        const missing = goal && !found ? `<div class="er-alert" data-er-current role="status">当前项目没有 ${esc(goal.workerId)} 的 GPU ${esc(goal.gpuId)} 观测。</div>` : "";
        const groups = workers.map(w => `<section class="er-group">${workerHtml(w)}</section>`).join("");
        scheduleReveal("gpu");
        return `<div class="er" data-er-page="gpu">${missing}${storageError ? esc(storageError) : ""}${groups || "尚未配置 Worker"}</div>`;
    }

    function bytes(n: unknown) {
        const value = num(n);
        if (value === undefined) return "—";
        const i = Math.min(4, Math.floor(Math.log(Math.max(value, 1)) / Math.log(1024)));
        return (value / 1024 ** i).toFixed(i ? 1 : 0) + " " + ["B","KiB","MiB","GiB","TiB"][i];
    }
    function progress(row: any) {
        const done = num(row.transferredBytes), total = num(row.totalBytes);
        const elapsed = (Date.parse(row.lastProgressAt) - Date.parse(row.startedAt)) / 1000;
        const speed = row.stalled ? 0 : num(row.speedBytesPerSecond) ?? (elapsed > 0 && done && row.status === "running" ? done / elapsed : 0);
        const seconds = row.stalled ? 0 : num(row.etaSeconds) ?? (speed && total && done !== undefined && done < total ? Math.ceil((total - done) / speed) : 0);
        const eta = !seconds ? "—" : seconds < 60 ? seconds + " 秒" : Math.ceil(seconds / 60) + " 分钟";
        const amount = total && done !== undefined ? Math.min(100, Math.floor(done / total * 100)) + "% · " + bytes(done) + " / " + bytes(total)
            : row.totalFiles && num(row.completedFiles) !== undefined ? String(num(row.completedFiles)) + " / " + String(num(row.totalFiles)) + " 项"
                : done !== undefined ? bytes(done) : "进度未知";
        const bar = total && done !== undefined ? track(done * 100 / total) : "";
        return `${bar}<div class="er-bar er-muted">${esc(amount)} · 均速 ${speed ? bytes(speed) + "/s" : "—"} · 预计剩余 ${eta}</div>`;
    }
    function transferHtml(row: any, match: boolean) {
        const p = row.publication;
        const attrs = `data-er-op="${esc(row.operationId)}" data-er-instance="${esc(row.operationInstanceId)}"`;
        const stages: Record<string, string> = { running: "传输中", draining: "等待结束", settled: "请求已结束", cancelling: "正在取消", outcomeUnknown: "待核对" };
        const stateText = stages[row.status] || row.status || "未知";
        const identity = JSON.stringify([row.operationId, row.operationInstanceId]);
        let info = "";
        const files = [
            { label: "已写入", tone: "er-ok", items: array(p?.completed) },
            { label: "未写入", tone: "er-muted", items: array(p?.notWritten) },
            { label: "待核对", tone: "er-alert", items: array(p?.needsReview) }
        ];
        if (p) {
            const entries = files.map(group => group.items.map(file =>
                `<li>${icon("file")}<span>${esc(file)}</span><span class="${group.tone}">${group.label}</span></li>`).join("")).join("");
            if (entries) info = `<ul class="er-files">${entries}</ul>`;
        }
        info += `<dl class="er-fact"><dt class="er-muted">原请求</dt><dd>${esc(row.operationId)} · ${esc(row.operationInstanceId)}</dd>`;
        const stage = p?.retainedStaging;
        if (stage) info += `<dt class="er-muted">本机暂存</dt><dd>${bytes(stage.bytes)} · ${esc(stage.files)} 个文件${stage.unverified ? " · " + esc(stage.unverified) + " 个待核对" : ""}${stage.files ? "，复用前重新核验" : ""}</dd>`;
        info += "</dl>";
        if (row.operationId && row.operationInstanceId) {
            info += '<div class="er-bar">' + (["running","draining"].includes(row.status) ? action("cancel", "取消本次传输", attrs, !!pending) : "")
                + action("reconcile", "核对原回执", attrs, !!pending) + "</div>";
        }
        if (match && reveal) open.add("op-" + identity);
        const highlight = row.status === "outcomeUnknown" || files[2].items.length ? "er-alert" : "er-muted";
        const publication = p && files.map(f => `<span class="${f.items.length ? f.tone : "er-muted"}">${f.label} ${f.items.length}</span>`).join("");
        return `<section class="er-group" data-er-key="${esc(identity)}" ${match ? "data-er-current" : ""}>
            <div class="er-head">${icon(row.direction === "下载" ? "folder-down" : "server")}<b>${esc(row.direction)}</b>
            <span class="er-end ${highlight}">${esc(stateText)}</span></div>
            <div class="er-muted">${esc(row.source)} → ${esc(row.destination)}</div>
            ${p ? `<div class="er-bar">${p.cancelled ? "已请求取消" : ""}${publication}</div>` : progress(row)}
            ${details("op-" + identity, "传输明细与核对", info)}</section>`;
    }
    function fallbackTransfers() {
        return Object.values<any>(state.fileTransfers || {}).filter(row => row && !["settled","cancelled","completed","failed","done","error"].includes(row.status)
            && !transfers.some(t => t.operationId === row.operationId));
    }
    function summary(): string {
        if (staleTransfers) return "待核对";
        const active = new Set<string>();
        let review = false;
        for (const row of [...transfers, ...fallbackTransfers()]) {
            if (["running", "draining", "cancelling"].includes(row.status) && row.operationId) active.add(row.operationId);
            if (["outcomeUnknown", "unknown"].includes(row.status) || row.stalled || array(row.publication?.needsReview).length ||
                row.publication?.retainedStaging?.unverified) review = true;
        }
        return [active.size ? String(active.size) : "", review ? "待核对" : ""].filter(Boolean).join(" · ");
    }
    function sftp() {
        if (!pending && !error && (!received || transfers.some(row => ["running","cancelling","draining"].includes(row.status)) && Date.now() - fetchedAt > 1000)) request("list");
        const controls = action("list", pending ? "处理中…" : "刷新传输", "", !!pending)
            + action("preview", "预览下载范围", "", !!pending) + action("scope", "编辑下载范围", "", !!pending);
        const fallback = fallbackTransfers().map(t =>
                `<div class="er-group">${esc(t.operation || t.direction || "项目传输")} · ${esc(t.source || (/upload/i.test(t.direction) ? t.localPath || state.workspace.root : t.remotePath) || "—")} → ${esc(t.destination || (/upload/i.test(t.direction) ? t.remotePath : t.localPath || state.workspace.root) || "—")}${progress(t)}</div>`).join("");
        const goal = target?.kind === "transfer" ? target : undefined;
        const hit = goal && received && !error && transfers.find(row => row.operationId === goal.operationId &&
            row.operationInstanceId === goal.operationInstanceId);
        const missing = goal && !hit && !pending && !error
            ? `<div role="status" data-er-current class="er-alert">当前项目找不到原请求 ${esc(goal.operationId)} 的实例 ${esc(goal.operationInstanceId)}。</div>` : "";
        const content = transfers.map(row => transferHtml(row, row === hit)).join("");
        if (hit || missing) scheduleReveal("transfer");
        return `<div class="er" data-er-page="transfer"><div class="er-bar">${controls}</div><div role="status" class="${error ? "er-alert" : "er-muted"}">${esc(error || notice)}</div>${missing}${fallback}${content || (!fallback && !pending && !error && !goal ? "本项目暂无传输记录" : "")}</div>`;
    }

    function controlKey(node: HTMLElement) {
        const d = node.dataset;
        return JSON.stringify([node.tagName, d.er, d.erWorker, d.erCol, d.erCard, d.erOp, d.erInstance,
            d.erRef, d.codexGpu, d.worker, node.closest<HTMLElement>("[data-er-id]")?.dataset.erId]);
    }
    function repaint(current: HTMLElement, html: string, preserve: boolean) {
        const active = document.activeElement as HTMLElement | null;
        const focus = preserve && active && current.contains(active) ? controlKey(active) : undefined;
        const grids = new Map<string, number>();
        if (preserve) for (const grid of Array.from(current.querySelectorAll<HTMLElement>("[data-er-grid]")))
            grids.set(grid.dataset.erGrid!, grid.scrollLeft);
        const scroll = [];
        for (let node = preserve ? current.parentElement : null; node; node = node.parentElement)
            if (node.scrollTop || node.scrollLeft) scroll.push({ node, top: node.scrollTop, left: node.scrollLeft });
        const fragment = document.createElement("template");
        fragment.innerHTML = html;
        const next = fragment.content.firstElementChild as HTMLElement;
        current.replaceWith(next);
        for (const { node, top, left } of scroll) { node.scrollTop = top; node.scrollLeft = left; }
        if (grids.size) for (const grid of Array.from(next.querySelectorAll<HTMLElement>("[data-er-grid]")))
            grid.scrollLeft = grids.get(grid.dataset.erGrid!) || 0;
        if (focus) Array.from(next.querySelectorAll<HTMLElement>("summary,button,input"))
            .find(el => controlKey(el) === focus)?.focus({ preventScroll: true });
    }
    function paint(gpuRoot: HTMLElement, sftpRoot: HTMLElement) {
        const preserve = project === paintedProject;
        function draw(root: HTMLElement, html: string) {
            const current = root.firstElementChild;
            if (current instanceof HTMLElement) repaint(current, html, preserve);
            else root.innerHTML = html;
        }
        draw(gpuRoot, gpu());
        draw(sftpRoot, sftp());
        paintedProject = project;
    }
    function refreshTransfers() {
        const current = document.querySelector?.<HTMLElement>('.er[data-er-page="transfer"]');
        if (current) repaint(current, sftp(), !paintedProject || paintedProject === project);
    }
    function bind(hooks: ResourceHooks) {
        options = hooks;
        window.addEventListener("message", event => {
            const msg = event.data;
            if (!pending || msg?.type !== "experimentResourceResult" || msg.requestId !== pending ||
                msg.root !== state.workspace?.root || msg.projectGeneration !== state.projectGeneration) return;
            pending = ""; notice = msg.notice || ""; error = msg.error || "";
            if (error) staleTransfers = true;
            else if (Array.isArray(msg.rows)) { transfers = msg.rows; received = true; fetchedAt = Date.now(); staleTransfers = false; }
            refreshTransfers();
        });
        document.addEventListener("toggle", e => {
            const node = e.target as HTMLDetailsElement;
            const id = node?.dataset?.erId;
            if (id) node.open ? open.add(id) : open.delete(id);
        }, true);
        document.addEventListener("click", event => {
            const target = (event.target as Element)?.closest<HTMLElement>("[data-er]");
            if (!target || target.getAttribute?.("aria-disabled") === "true") return;
            const { er: op, erWorker: worker, erCard: id, erCol: col, erOp, erInstance, erJob: job } = target.dataset;
            if (op === "job") {
                const selected = tasks[Number(job)];
                if (selected) options.openTask(selected);
                return;
            }
            if (op === "list" || op === "scope" || op === "preview") request(op);
            if (op === "cancel" || op === "reconcile") {
                const row = transfers.find(item => item.operationId === erOp && item.operationInstanceId === erInstance);
                if (row) request(op, row);
            }
            if (worker && op === "watch" && id) {
                const key = keyOf(worker, id);
                if (!watches.delete(key)) watches.add(key);
            }
            if (worker && col && ["up", "down", "visibility"].includes(op || "")) {
                const config = getColumns(worker);
                const i = config.findIndex(c => c.id === col);
                if (i < 0) return;
                if (op === "visibility") config[i].visible = col === "gpu" || (target as HTMLInputElement).checked;
                else {
                    const j = i + (op === "up" ? -1 : 1);
                    if (!config[j]) return;
                    [config[i], config[j]] = [config[j], config[i]];
                }
                save(worker);
            }
            options.refresh();
        });
        document.addEventListener("pointerdown", e => {
            const node = (e.target as Element).closest<HTMLElement>(".er-resize");
            if (!node || e.button !== 0) return;
            const worker = node.dataset.erWorker!, id = node.dataset.erCol!;
            const col = getColumns(worker).find(c => c.id === id);
            if (!col) return;
            e.preventDefault();
            drag = { worker, id, x: e.clientX, start: col.width, width: col.width };
        });
        document.addEventListener("pointermove", e => {
            if (!drag) return;
            drag.width = Math.min(420, Math.max(56, Math.round(drag.start + e.clientX - drag.x)));
            options.refresh();
        });
        const finish = () => {
            if (!drag) return;
            const current = drag;
            drag = undefined;
            const col = getColumns(current.worker).find(c => c.id === current.id);
            if (col && col.width !== current.width) {
                col.width = current.width; save(current.worker);
            }
            options.refresh();
        };
        document.addEventListener("pointerup", finish);
        document.addEventListener("pointercancel", finish);
        window.addEventListener("blur", finish);
    }
    return { bind, update, gpu, sftp, css, locate, paint, summary };
}
