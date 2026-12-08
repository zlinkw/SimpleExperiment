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
exports.reviewGitOverwrite = reviewGitOverwrite;
const vscode = __importStar(require("vscode"));
const node_crypto_1 = require("node:crypto");
const GitOverwrite_1 = require("../project/GitOverwrite");
const UiCommandCancelled_1 = require("../core/UiCommandCancelled");
async function reviewGitOverwrite(root, call, executeCleanup, withWriteLease, cancelReview, assertOwner = () => { }) {
    const reviewAbort = new AbortController();
    const assertWorkspace = () => {
        assertOwner();
        reviewAbort.signal.throwIfAborted();
        if (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath !== root)
            throw Error("WORKSPACE_CHANGED：项目已变化；已执行的操作保留，请重新审核。");
    };
    assertWorkspace();
    const preview = await (0, GitOverwrite_1.previewGitOverwrite)(root, call, undefined, assertWorkspace);
    assertWorkspace();
    const panel = vscode.window.createWebviewPanel("simpleExperiment.gitOverwriteReview", "Git 工作区覆盖审核", vscode.ViewColumn.Active, { enableScripts: true });
    const nonce = (0, node_crypto_1.randomBytes)(16).toString("hex");
    const escape = (value) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    let phase = 0, busy = false, settled = false, disposed = false;
    const workspaceSubscription = vscode.workspace.onDidChangeWorkspaceFolders(() => {
        if (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath !== root)
            reviewAbort.abort(Error("WORKSPACE_CHANGED：项目已变化，未继续覆盖。"));
    });
    let reviewIdentity;
    let reviewAwaiting = false;
    const revokeOriginalReview = async (error) => {
        if (!reviewIdentity || !cancelReview)
            return error;
        try {
            const result = await cancelReview(reviewIdentity);
            if (result?.ok !== true || result.token !== reviewIdentity.token || result.reviewId !== reviewIdentity.reviewId
                || !["invalidated", "already_invalidated"].includes(result.state))
                throw Error("撤销结果未核实");
        }
        catch (cancelError) {
            return Error(String(error?.message || error) + "；原生审核撤销未确认：" + String(cancelError?.message || cancelError));
        }
        return error;
    };
    await new Promise((resolve, reject) => {
        const subscription = panel.webview.onDidReceiveMessage(async (message) => {
            if (busy || settled || message?.type !== "confirm" || message.phase !== phase + 1 || phase >= 2)
                return;
            busy = true;
            try {
                assertWorkspace();
                await (0, GitOverwrite_1.assertGitOverwriteCurrent)(preview);
                assertWorkspace();
                if (preview.cleanup) {
                    if (!cancelReview)
                        throw Error("无法撤销原生审核，未打开删除确认。");
                    const current = await call("files.cleanup.status", { token: preview.cleanup.token, consumerRoot: preview.root });
                    assertWorkspace();
                    if (current.token !== preview.cleanup.token || current.digest !== preview.cleanup.digest || current.confirmations !== phase)
                        throw Error("CLEANUP_TARGET_CHANGED");
                    reviewAwaiting = true;
                    const rememberReview = (result) => {
                        if (typeof result?.reviewId === "string" && /^[a-f0-9]{32}$/.test(result.reviewId))
                            reviewIdentity = { token: current.token, digest: current.digest, consumerRoot: preview.root, reviewId: result.reviewId };
                    };
                    const review = await call("files.branchCleanup.review", { signal: reviewAbort.signal,
                        requests: [{ token: current.token, digest: current.digest, consumerRoot: preview.root }] }, rememberReview);
                    reviewAwaiting = false;
                    rememberReview(review);
                    if (review?.ok === true && !reviewIdentity)
                        throw Error("原生审核身份未核实，撤销未确认；未执行覆盖。");
                    if (review?.ok !== true || review.reviewed !== 1 || !Array.isArray(review.rejected) || review.rejected.length)
                        throw new UiCommandCancelled_1.UiCommandCancelled("永久删除审核未完成，未执行覆盖。");
                    assertWorkspace();
                    phase = 1;
                }
                if (disposed)
                    throw new UiCommandCancelled_1.UiCommandCancelled("Git 覆盖审核已关闭，未执行覆盖。");
                phase++;
                await panel.webview.postMessage({ type: "phase", phase });
                if (phase === 2) {
                    await panel.webview.postMessage({ type: "accepted" });
                    if (disposed)
                        throw new UiCommandCancelled_1.UiCommandCancelled("Git 覆盖审核已关闭，未执行覆盖。");
                    assertWorkspace();
                    settled = true;
                    void (0, GitOverwrite_1.executeGitOverwrite)(preview, call, undefined, assertWorkspace, executeCleanup, withWriteLease).then(() => {
                        void panel.webview.postMessage({ type: "complete" });
                        void vscode.window.showInformationMessage("已核实 Git 覆盖完成。");
                    }, async (error) => {
                        error = await revokeOriginalReview(error);
                        void panel.webview.postMessage({ type: "error", message: String(error?.message || error) });
                        void vscode.window.showErrorMessage("Git 覆盖未完成：" + String(error?.message || error));
                    }).finally(() => workspaceSubscription.dispose());
                    resolve();
                }
            }
            catch (error) {
                if (reviewAwaiting && !reviewIdentity && error?.sftpNotStarted !== true)
                    error = Error(String(error?.message || error) + "；原生审核回执未知，撤销未确认。");
                if (!settled)
                    error = await revokeOriginalReview(error);
                settled = true;
                workspaceSubscription.dispose();
                const message = String(error?.message || error);
                if (disposed)
                    void vscode.window.showErrorMessage("Git 覆盖未完成：" + message);
                try {
                    await panel.webview.postMessage({ type: "error", message });
                }
                catch {
                    if (!disposed)
                        void vscode.window.showErrorMessage("Git 覆盖未完成：" + message);
                }
                reject(error);
            }
            finally {
                busy = false;
                if (disposed && !settled && phase < 2) {
                    settled = true;
                    reject(new UiCommandCancelled_1.UiCommandCancelled("Git 覆盖已取消，未执行覆盖。"));
                }
            }
        });
        panel.onDidDispose(() => {
            disposed = true;
            subscription.dispose();
            reviewAbort.abort(new UiCommandCancelled_1.UiCommandCancelled("Git 覆盖页面已关闭；如清理已发送，请查询原请求。"));
            if (!settled)
                workspaceSubscription.dispose();
            if (!settled && !busy) {
                settled = true;
                reject(new UiCommandCancelled_1.UiCommandCancelled("Git 覆盖已取消，未执行覆盖。"));
            }
        });
        const indexRows = preview.indexChanges.filter(file => !preview.writes.includes(file) && !preview.deletes.includes(file))
            .map(file => `<tr><td>仅将暂存区恢复为目标提交，保留当前工作文件</td><td class="path">${escape(preview.root + "/" + file)}</td></tr>`).join("");
        panel.webview.html = `<!DOCTYPE html><html lang="zh"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><style>body{font:var(--vscode-font-size) var(--vscode-font-family);padding:20px;color:var(--vscode-foreground);background:var(--vscode-editor-background)}td,th{border:1px solid var(--vscode-panel-border);padding:8px;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%}button{padding:12px;margin-top:20px}.path{white-space:pre-wrap}</style></head><body><h2 id="heading">Git 覆盖审核 1 / 2</h2><p>项目：${escape(preview.root)}</p><p>分支：${escape(preview.branch)}；来源：${escape(preview.upstream)}；目标提交：${escape(preview.target)}</p><p>${preview.cleanup ? "请先核对下列写入和删除，继续后将在 SimpleSFTP 完成两次永久删除审核。审核完成后执行覆盖。" : "本页需本人两次确认。第二次确认后执行下列写入并更新当前分支与索引。"} 未列出的忽略文件保留，空目录保留。不会执行 git clean 或 reset --hard。</p><table><tr><th>操作</th><th>完整路径</th></tr>${preview.deletes.map(file => `<tr><td>永久删除${preview.writes.includes(file) ? "，随后写入远端版本" : ""}</td><td class="path">${escape(preview.root + "/" + file)}</td></tr>`).join("")}${preview.writes.filter(file => !preview.deletes.includes(file)).map(file => `<tr><td>写入远端版本</td><td class="path">${escape(preview.root + "/" + file)}</td></tr>`).join("")}${indexRows}</table><p id="message">请完整核对项目、提交和每条路径。</p><button id="confirm">${preview.cleanup ? "继续到永久删除审核" : "第一次确认以上精确路径和覆盖目标"}</button><script nonce="${nonce}">const api=acquireVsCodeApi(),button=document.getElementById('confirm'),heading=document.getElementById('heading'),message=document.getElementById('message');let phase=0;button.onclick=()=>{button.disabled=true;api.postMessage({type:'confirm',phase:phase+1});};window.addEventListener('message',event=>{const value=event.data;if(value.type==='phase'){phase=value.phase;heading.textContent='Git 覆盖审核 2 / 2';button.textContent=phase===1?'第二次确认：永久删除并覆盖以上路径':'正在执行';button.disabled=phase!==1;}else if(value.type==='accepted'){message.textContent='请求已受理，正在后台处理；请等待实际结果。';button.disabled=true;}else if(value.type==='complete'){message.textContent='已核实覆盖完成。';button.textContent='覆盖已完成';button.disabled=true;}else if(value.type==='error'){message.textContent=value.message;button.disabled=true;}});</script></body></html>`;
    });
}
