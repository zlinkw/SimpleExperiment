// Serialized by the editor workbench. Keep browser dependencies inside this factory.
export function createExperimentCodex(vscode: { postMessage(message: any): void }, getTask: (pos: number) => any) {
    let status: any;
    let sequence = 0;
    let pendingStatus = 0;
    let dialog: HTMLDialogElement | undefined;
    let context: any;
    let current = 0;
    let activeScope: string | undefined;
    const styles = document.createElement("style");
    styles.textContent = [
        ".cx-sheet{background:var(--surface);color:var(--ink);border:1px solid var(--line);padding:14px 16px;border-radius:6px;width:min(460px,90vw);max-height:88vh;overflow:auto;overflow-wrap:anywhere;font:inherit;box-sizing:border-box}",
        ".cx-sheet::backdrop{background:rgba(0,0,0,.24)}",
        ".cx-sheet .cx-head,.cx-sheet .cx-actions{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}",
        ".cx-sheet .cx-head{justify-content:space-between;font-weight:600;margin-bottom:5px}",
        ".cx-sheet .cx-head button{color:var(--muted);font-size:18px;background:none;border:0;padding:0 5px;line-height:22px}",
        ".cx-sheet dl{display:grid;grid-template-columns:max-content minmax(0,1fr);margin:8px 0}",
        ".cx-sheet dt,.cx-sheet dd{padding:6px 0;line-height:1.5;border-bottom:1px solid var(--line);margin:0}",
        ".cx-sheet dt{color:var(--muted);padding-right:14px}.cx-sheet dd{text-align:right;min-width:0}",
        ".cx-sheet .cx-actions{margin-top:12px}.cx-sheet .cx-note{color:var(--muted);font-size:12px;margin:5px 0;line-height:1.55}",
        ".cx-sheet .cx-link,[data-experiment-codex] .cx-link{background:none;border:0;color:var(--blue);padding:3px 0}",
        ".cx-sheet .cx-link:hover,[data-experiment-codex] .cx-link:hover{text-decoration:underline}",
        ".cx-sheet .cx-ok{color:var(--green)}.cx-sheet pre{background:var(--vscode-editor-background);padding:8px;font:12px/1.6 var(--vscode-editor-font-family,monospace)}",
        ".cx-sheet input,.cx-sheet textarea{color:var(--ink);box-sizing:border-box;max-width:100%}",
    ].join("\n");
    document.head.append(styles);

    function send(action: string, payload = {}) {
        const request = ++sequence;
        if (action === "status") pendingStatus = request;
        else current = request;
        vscode.postMessage({ command: "experimentCodex", action, project: status?.project, ...payload, request });
    }
    function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
        const node = document.createElement(tag);
        node.textContent = text;
        return node;
    }
    function button(label: string, run: () => void) {
        const node = element("button", label);
        node.type = "button";
        node.addEventListener("click", run);
        return node;
    }
    function link(label: string, run: () => void) {
        const node = button(label, run);
        node.className = "cx-link";
        return node;
    }
    function note(text: string) {
        const node = element("div", text);
        node.className = "cx-note";
        return node;
    }
    function facts(panel: HTMLElement, rows: string[][]) {
        const table = element("dl");
        for (const [key, value, tone] of rows) {
            const content = element("dd", value);
            if (tone) content.className = tone;
            table.append(element("dt", key), content);
        }
        panel.append(table);
    }
    function paint() {
        for (const slot of Array.from(document.querySelectorAll<HTMLElement>("[data-experiment-codex]"))) {
            const project = status?.project?.split(/[\\/]/).pop();
            const open = link(project ? "MCP · " + project + " · 窗口 " + status.window : "MCP 连接", () =>
                send(status ? "details" : "status"));
            open.title = status ? status.project + "\n" + status.state : "查看项目连接";
            slot.replaceChildren(open);
            if (status?.pending.length) slot.append(button("待本人确认 " + status.pending.length, () => send("details")));
        }
    }
    function show(title: string) {
        dialog?.close();
        const sheet = element("dialog");
        dialog = sheet;
        sheet.className = "cx-sheet";
        sheet.setAttribute("aria-label", title);
        const close = button("×", () => sheet.close());
        close.title = "关闭";
        close.setAttribute("aria-label", "关闭");
        const heading = element("div");
        heading.className = "cx-head";
        heading.append(element("strong", title), close);
        sheet.append(heading);
        sheet.addEventListener("close", () => {
            sheet.remove();
            if (dialog === sheet) { dialog = undefined; context = undefined; current = 0; }
        });
        document.body.append(sheet);
        sheet.showModal();
        return sheet;
    }
    function details(data: any) {
        const panel = show("MCP 连接");
        const labels: Record<string, string> = { experiment: "实验运行", sync: "同步", configuration: "配置", agents: "Agent", results: "结果" };
        panel.append(note(status.project + " · 窗口 " + status.window));
        facts(panel, [
            ["项目入口", "simpleex-mcp · stdio"],
            ["注册状态", status.registration],
            ["运行实例", status.state + " · " + status.version],
            ["激活核对", status.localCheck ? status.localCheck.message + " · " + new Date(status.localCheck.at).toLocaleTimeString() :
                "当前项目尚未核对", status.localCheck?.ok ? "cx-ok" : ""],
            ["最近握手", status.handshake ? new Date(status.handshake.at).toLocaleString() +
                (status.handshake.versionMatches ? " · 版本一致" : " · 版本不匹配，请重连") : "本窗口尚未收到工具查询"],
            ["SimpleSFTP", data.sftp?.ok ? "同窗口可用" : data.sftp?.error || "待核验", data.sftp?.ok ? "cx-ok" : ""],
            ["Codex 附件", data.attach ? "命令可用" : "手动复制引用"],
            ["项目授权", "基础查询 · " + (status.permissions.map((p: string) => labels[p]).join("、") || "操作权限未授予")],
            ["确认位置", status.chat ? "聊天表单" : "VS Code 原生"],
            ["表单支持", !status.handshake ? "待核验" : status.handshake.form ? "客户端报告支持" : "客户端未报告支持"],
        ]);
        if (status.pending.length) {
            panel.append(element("strong", "待本人确认"));
            for (const row of status.pending) {
                panel.append(element("p", [row.title, row.tool, row.operationId].filter(Boolean).join(" · ")),
                    button("打开 Codex", () => send("review", { requestId: row.requestId })));
            }
            panel.append(element("p", "请在发起操作的对话中核对原确认表单。客户端不支持表单时请使用原生审核。"));
        }
        const actions = element("div");
        actions.className = "cx-actions";
        actions.append(link("核对连接", () => send("details")), link("管理 AI 项目授权", () => send("manage")),
            link("注册项目 MCP", () => send("register")));
        panel.append(actions);
    }
    function prepare(preview?: any) {
        const { target } = context;
        const panel = show("加入 Codex 输入区");
        panel.append(note(status.project + " · 窗口 " + status.window));
        facts(panel, target.kind === "gpu" ?
            [["显卡", target.workerId + " · GPU " + target.gpuId], ["采样时间", context.observedAt || "未知"]] :
            [["任务", target.workerId + " · " + target.commandId + " · #" + target.index], ["工作流", target.workflowId]]);
        let range = () => ({});
        if (preview) {
            const number = (value: number, label: string) => {
                const node = element("input");
                node.type = "number";
                node.min = String(preview.first);
                node.max = String(preview.last);
                node.valueAsNumber = value;
                node.required = true;
                node.setAttribute("aria-label", label);
                node.style.width = "7em";
                return node;
            };
            const from = number(preview.first, "首行");
            const to = number(preview.last, "末行");
            const area = element("pre");
            area.style.cssText = "overflow:auto;max-height:28vh;white-space:pre-wrap;overflow-wrap:anywhere";
            const change = () => {
                to.setCustomValidity(from.valueAsNumber > to.valueAsNumber ? "末行不能早于首行" : "");
                area.textContent = from.validity.valid && to.validity.valid ?
                    preview.lines.slice(from.valueAsNumber - preview.first, to.valueAsNumber - preview.first + 1)
                        .map((text: string, i: number) => (from.valueAsNumber + i) + "  " + text).join("\n") : "";
            };
            from.oninput = to.oninput = change;
            change();
            panel.append("日志引用 · 第 ", from, " 至 ", to, " 行", area);
            range = () => ({ from: from.valueAsNumber, to: to.valueAsNumber });
        }
        const question = element("textarea");
        question.setAttribute("aria-label", "附加问题");
        question.style.cssText = "box-sizing:border-box;display:block;width:100%;margin:12px 0";
        question.placeholder = "附加问题（可选）";
        const suggested = preview ? "查这条日志" : target.kind === "gpu" ? "这张卡还有多少可用显存？" : "为什么排队？";
        const submit = button("加入输入区", () => {
            if (Array.from(panel.querySelectorAll("input")).some(input => !input.reportValidity())) return;
            submit.disabled = true;
            send("attach", { ...context, ...range(), question: question.value });
        });
        panel.append(link(suggested, () => { question.setRangeText(suggested, question.selectionStart, question.selectionEnd, "end"); question.focus(); }), question, submit);
    }
    document.addEventListener("click", event => {
        const trigger = (event.target as Element)?.closest<HTMLElement>("[data-codex-task],[data-codex-log],[data-codex-gpu]");
        if (!trigger) return;
        if (!status) { send("status"); return; }
        const data = trigger.dataset;
        if (data.codexGpu !== undefined) {
            context = { target: { kind: "gpu", workerId: data.worker, gpuId: data.codexGpu }, observedAt: data.observed };
        } else {
            const { project, row, page } = getTask(Number(data.codexTask ?? data.codexLog)) || {};
            const log = data.codexLog !== undefined;
            if (!row || project !== status.project || (log && page?.state !== "visible")) {
                show("项目或任务已变化").append(element("p", "请重新选择当前任务或打开日志。"));
                return;
            }
            const { workerId, workflowId, commandId, index } = row;
            context = { target: { kind: "task", workerId, workflowId, commandId, index }, log, revision: page?.revision };
            if (log) { send("preview", context); return; }
        }
        prepare();
    });
    function reset() {
        dialog?.close();
        dialog = undefined;
        context = undefined;
        status = undefined;
        pendingStatus = 0;
        current = 0;
    }
    window.addEventListener("message", event => {
        const data = event.data;
        if (data?.type === "workbenchProblem") {
            reset();
            paint();
            return;
        }
        if (data?.type !== "experimentCodex") return;
        if (activeScope !== undefined && activeScope !== JSON.stringify([data.root, data.projectGeneration])) return;
        if (data.action === "status") {
            if (!pendingStatus || data.request !== pendingStatus) return;
            pendingStatus = 0;
            if (data.error) { status = undefined; paint(); return; }
        } else {
            if (!current || data.request !== current) return;
            current = 0;
        }
        if (data.error || data.notice) {
            const panel = show(data.error ? "未完成" : "Codex 输入区");
            panel.append(element("p", data.error || data.notice));
            if (data.content) {
                const text = element("textarea");
                text.readOnly = true;
                text.style.cssText = "width:100%;height:12em";
                text.value = data.content;
                panel.append(text);
                text.select();
            }
            return;
        }
        if (data.status) {
            if (status && status.project !== data.status.project) {
                dialog?.close();
                context = undefined;
                current = 0;
            }
            status = data.status;
            paint();
        }
        if (data.action === "details") details(data);
        if (data.action === "review") dialog?.close();
        if (data.action === "register" || data.action === "manage") send("details");
        if (data.preview && context) prepare(data.preview);
    });
    return {
        render(scope?: string) {
            if (scope !== activeScope) {
                activeScope = scope;
                reset();
            }
            paint();
            if (!pendingStatus) send("status");
        }
    };
}
