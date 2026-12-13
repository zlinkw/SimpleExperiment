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
exports.sftpReviewDestination = sftpReviewDestination;
exports.openSftpCleanupReview = openSftpCleanupReview;
const vscode = __importStar(require("vscode"));
const node_crypto_1 = require("node:crypto");
const path = __importStar(require("node:path"));
function sftpReviewDestination(node, destination) {
    if (!destination)
        throw Error("CLEANUP_DESTINATION_REQUIRED");
    return (node.kind === "remote" ? path.posix : path).join(node.root, destination);
}
/** The MCP never supplies confirmation factors. Only this local human review bridge can do so. */
function openSftpCleanupReview(root, initial, call) {
    const showDestination = initial.action !== "delete";
    const escape = (value) => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    const rows = initial.targets.map((target) => {
        const destination = showDestination ? `<td class="path">${escape(sftpReviewDestination(initial.node, target.destination))}</td>` : "";
        return `<tr><td>${escape(target.type)}</td><td class="path">${escape(target.absolutePath)}</td>${destination}<td>${target.missing ? "不存在，不执行" : "待审核"}</td></tr>`;
    }).join("");
    const panel = vscode.window.createWebviewPanel("simpleExperiment.fileCleanupReview", "精确文件路径审核", vscode.ViewColumn.Active, { enableScripts: true });
    const nonce = (0, node_crypto_1.randomBytes)(16).toString("hex");
    let busy = false;
    const reply = (value) => panel.webview.postMessage(value);
    const subscription = panel.webview.onDidReceiveMessage(async (message) => {
        if (busy || message?.type !== "confirm")
            return;
        busy = true;
        try {
            if (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath !== root)
                throw Error("WORKSPACE_CHANGED");
            const current = await call("files.cleanup.status", { token: initial.token });
            if (current.digest !== initial.digest || JSON.stringify(current.node) !== JSON.stringify(initial.node))
                throw Error("CLEANUP_TARGET_CHANGED");
            const phase = current.confirmations + 1;
            if (message.phase !== phase || phase > (current.action === "delete" ? 2 : 1))
                throw Error("CONFIRM_REQUIRED");
            const result = await call("files.cleanup.confirm", { token: current.token, digest: current.digest, phase, confirm: true,
                exactTargets: current.targets.filter((target) => !target.missing).map((target) => target.absolutePath) });
            await reply({ type: "confirmed", phase: result.confirmations, required: current.action === "delete" ? 2 : 1 });
        }
        catch (error) {
            await reply({ type: "error", message: String(error.message || error) });
        }
        finally {
            busy = false;
        }
    });
    panel.onDidDispose(() => subscription.dispose());
    const required = initial.action === "delete" ? 2 : 1;
    panel.webview.html = `<!DOCTYPE html><html lang="zh"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><style>
body{font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);padding:20px}td,th{border:1px solid var(--vscode-panel-border);padding:8px;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}button{padding:10px;margin-top:16px}.path{white-space:pre-wrap}#message{white-space:pre-wrap}
</style></head><body><h2 id="title">路径审核</h2><p>项目：${escape(root)}</p><p>节点：${escape(JSON.stringify(initial.node))}</p><p>操作：${escape(initial.action)}。请完整核对下列精确路径。审核后由 AI 接续同一个请求；本页只保存确认，不自动执行。</p>
<table><thead><tr><th>类型</th><th>精确路径</th>${showDestination ? "<th>目的路径</th>" : ""}<th>状态</th></tr></thead><tbody>${rows}</tbody></table>
<p id="message"></p><button id="confirm">确认以上精确路径</button><script nonce="${nonce}">
const api=acquireVsCodeApi(),required=${required};let phase=${Number(initial.confirmations) || 0};const button=document.getElementById('confirm'),title=document.getElementById('title'),message=document.getElementById('message');
function render(){title.textContent='路径审核 '+Math.min(phase+1,required)+' / '+required;button.disabled=phase>=required;button.textContent=phase>=required?'审核已完成':phase===0?'第一次确认以上精确路径':'第二次确认：永久删除以上路径';message.textContent=phase>=required?'已保存确认。AI 可接续原请求并主动查询最终结果。':'确认 '+(phase+1)+' / '+required+'：请逐项核对路径。';}
button.onclick=()=>{button.disabled=true;api.postMessage({type:'confirm',phase:phase+1});};window.addEventListener('message',event=>{const value=event.data;if(value.type==='confirmed'){phase=value.phase;render();}else if(value.type==='error'){message.textContent=value.message;button.disabled=false;}});render();
</script></body></html>`;
}
