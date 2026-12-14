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
exports.openPlanCleanupPanel = openPlanCleanupPanel;
const vscode = __importStar(require("vscode"));
const node_crypto_1 = require("node:crypto");
const PlanCleanup_1 = require("../features/PlanCleanup");
async function openPlanCleanupPanel(host, planFile, initialOperationId = "", job, isolatedOperationId = "") {
    const selection = job && { ...job };
    const title = isolatedOperationId ? "隔离产物独立永久删除审核" : selection ? "审核并清理失败任务文件" : "审核并清理 PLAN 文件";
    const panel = vscode.window.createWebviewPanel("simpleExperiment.planCleanup", title, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    const nonce = (0, node_crypto_1.randomBytes)(16).toString("hex");
    const initialId = /^[a-f0-9]{48}$/.test(initialOperationId) ? initialOperationId : "";
    const allowedIds = new Set([initialId, isolatedOperationId].filter(Boolean));
    let preview, operationId = "", working = false, reviewCompleted = false;
    let lastReviewOperation;
    let reviewClosed = false, backgroundStarted = false, ownsReview = false;
    let reviewAbort = new AbortController();
    const workspaceAtOpen = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const assertReviewOpen = () => {
        if (reviewClosed || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath !== workspaceAtOpen)
            (0, PlanCleanup_1.cleanupError)("REVIEW_CANCELLED", "审核页面已关闭、取消或工作区已变化，未继续提交。");
    };
    Object.defineProperty(assertReviewOpen, "signal", { get: () => reviewAbort.signal });
    const workspaceSubscription = vscode.workspace.onDidChangeWorkspaceFolders(() => {
        if (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath !== workspaceAtOpen) {
            reviewClosed = true;
            reviewAbort.abort();
            if (ownsReview && operationId && preview?.action === "delete" && !backgroundStarted)
                void host.service.cancel(operationId).then(result => {
                    if (result.reviewCancellationError)
                        throw new Error(result.reviewCancellationError);
                }).catch(error => { void vscode.window.showErrorMessage("原生审核撤销未确认：" + String(error?.message || error)); });
        }
    });
    const settleReview = async (operation) => {
        if (isolatedOperationId && operation.preview.action === "delete" && operation.state === "completed") {
            await host.verifyIsolatedAbsence(isolatedOperationId);
            await host.isolatedReviewEvent(isolatedOperationId, "completed", operation.id);
            reviewCompleted = true;
        }
    };
    const assertScope = (operation) => {
        if (selection && (operation.preview.scope.planFile !== planFile || (0, PlanCleanup_1.cleanupJobKey)(operation.preview.scope.job) !== (0, PlanCleanup_1.cleanupJobKey)(selection)))
            (0, PlanCleanup_1.cleanupError)("JOB_SCOPE_CHANGED");
        if (isolatedOperationId && !(operation.preview.token === isolatedOperationId && operation.preview.action === "isolate"
            || operation.preview.action === "delete" && operation.preview.registeredIsolationOperationId === isolatedOperationId))
            (0, PlanCleanup_1.cleanupError)("ISOLATED_OPERATION_IDENTITY_CHANGED");
    };
    // Register the bridge before loading HTML: the Webview may send its initial
    // history request as soon as its script starts.
    const subscription = panel.webview.onDidReceiveMessage(async (message) => {
        if (!message || typeof message.type !== "string")
            return;
        const concurrent = ["cancel", "poll"].includes(message.type);
        const reply = (value) => panel.webview.postMessage({ ...value, requestId: message.requestId });
        const progress = (value) => { try {
            void Promise.resolve(reply({ ...value, type: "progress" })).catch(() => undefined);
        }
        catch { } };
        if (working && !concurrent) {
            await reply({ type: "error", message: "OPERATION_BUSY：正在预检或处理，请等待当前操作完成。" });
            return;
        }
        if (!concurrent)
            working = true;
        let response;
        let acceptedReplySent;
        try {
            if (isolatedOperationId) {
                if (!["history", "restoreView", "status", "poll", "deleteIsolated", "confirm", "execute", "resume", "cancel", "recheck"].includes(message.type))
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_REVIEW_ONLY");
                if (message.operationId && !allowedIds.has(String(message.operationId)))
                    (0, PlanCleanup_1.cleanupError)("ISOLATED_OPERATION_IDENTITY_CHANGED");
                if (["deleteIsolated", "confirm", "execute", "resume"].includes(message.type))
                    await host.assertIsolatedReview(isolatedOperationId);
            }
            if (message.type === "restoreView") {
                assertReviewOpen();
                if (message.operationId !== undefined || message.phase !== undefined)
                    (0, PlanCleanup_1.cleanupError)("REVIEW_STATE_CHANGED");
                // Restore only the host-owned review; never accept an id or phase from webview state.
                const operation = operationId ? lastReviewOperation : undefined;
                if (operationId) {
                    const rows = await host.service.list();
                    const matches = rows.filter(row => row.id === operationId);
                    if (!operation || matches.length !== 1 || matches[0].state !== operation.state
                        || matches[0].updatedAt !== operation.updatedAt || matches[0].continuedBy || matches[0].restoredBy)
                        (0, PlanCleanup_1.cleanupError)("REVIEW_STATE_CHANGED");
                }
                assertReviewOpen();
                if (operation) {
                    if (operation.id !== operationId)
                        (0, PlanCleanup_1.cleanupError)("OPERATION_IDENTITY_CHANGED");
                    assertScope(operation);
                }
                else if (preview)
                    assertScope({ preview });
                response = { type: "restoredView", operation, preview: operation ? undefined : preview };
            }
            else if (message.type === "poll") {
                const operation = await host.status(String(message.operationId || ""));
                assertScope(operation);
                await settleReview(operation);
                const states = Object.values(operation.targets);
                response = { type: "progress", operationId: operation.id, operation,
                    message: operation.state + " · 已处理 " + states.filter(row => row.state === "completed").length + "/" + states.length + (operation.error ? " · " + operation.error : "") };
            }
            else if (message.type === "history") {
                const rows = await host.service.list();
                response = { type: "history", rows: isolatedOperationId ? rows.filter(row => allowedIds.has(row.id))
                        : selection ? rows.filter(row => row.planFile === planFile && (0, PlanCleanup_1.cleanupJobKey)(row.job) === (0, PlanCleanup_1.cleanupJobKey)(selection)) : rows };
            }
            else if (message.type === "status") {
                if (!message.operationId)
                    (0, PlanCleanup_1.cleanupError)("OPERATION_REQUIRED", "请先选择清理记录，或点击审核文件。");
                const operation = await host.status(String(message.operationId));
                assertScope(operation);
                if (operationId !== operation.id)
                    ownsReview = false;
                operationId = operation.id;
                preview = operation.preview;
                await settleReview(operation);
                response = { type: "operation", operation };
            }
            else if (message.type === "preview" || message.type === "changeMode") {
                if (ownsReview && operationId && preview?.action === "delete" && !backgroundStarted) {
                    const cancelled = await host.service.cancel(operationId);
                    if (cancelled.reviewCancellationError)
                        (0, PlanCleanup_1.cleanupError)("HUMAN_REVIEW_IDENTITY_UNVERIFIED", cancelled.reviewCancellationError);
                }
                ownsReview = false;
                reviewClosed = false;
                reviewAbort = new AbortController();
                backgroundStarted = false;
                const reuseToken = message.type === "changeMode" ? preview?.token : undefined;
                preview = undefined;
                operationId = "";
                preview = await host.service.preview({ planFile, action: message.action, verifiedOnly: message.verifiedOnly, job: selection,
                    ...(reuseToken ? { reuseToken } : {}),
                    ...(message.action === "delete" ? { authorizationMode: "confirmed_paths" } : {}) }, progress);
                response = { type: "preview", preview };
            }
            else if (message.type === "continue") {
                reviewClosed = false;
                reviewAbort = new AbortController();
                backgroundStarted = false;
                if (!operationId)
                    (0, PlanCleanup_1.cleanupError)("OPERATION_REQUIRED", "请先选择历史清理操作。");
                preview = undefined;
                preview = await host.service.continuePreview(operationId, { verifiedOnly: message.verifiedOnly }, progress);
                operationId = "";
                response = { type: "preview", preview };
            }
            else if (message.type === "recheck") {
                if (!operationId)
                    (0, PlanCleanup_1.cleanupError)("OPERATION_REQUIRED", "请先选择历史清理操作。");
                if (isolatedOperationId)
                    await host.recheckIsolatedDelete(isolatedOperationId);
                const operation = await host.status(operationId);
                if (!isolatedOperationId)
                    for (const node of operation.preview.scope.nodes.filter(node => node.kind === "remote"))
                        await host.service.recheckNode(node.id);
                const refreshed = await host.status(operationId);
                await settleReview(refreshed);
                response = { type: "operation", operation: refreshed };
            }
            else if (message.type === "confirm") {
                assertReviewOpen();
                if (!preview)
                    (0, PlanCleanup_1.cleanupError)("CONFIRM_REQUIRED", "请先完成预览并确认精确路径。");
                const operation = await host.service.confirm({ token: preview.token, digest: preview.digest, phase: message.phase, confirm: true,
                    exactTargets: preview.rows.filter(row => row.disposition === preview.action).map(row => row.node.id + ":" + row.absolutePath) }, assertReviewOpen);
                preview = operation.preview;
                operationId = operation.id;
                ownsReview = operation.preview.action === "delete" && operation.preview.confirmations === 2;
                allowedIds.add(operationId);
                if (isolatedOperationId) {
                    await host.isolatedReviewEvent(isolatedOperationId, message.phase === 1 ? "confirmed1" : "confirmed2", operationId);
                    if (message.phase === 1 && operation.preview.confirmations === 2)
                        await host.isolatedReviewEvent(isolatedOperationId, "confirmed2", operationId);
                }
                response = { type: "confirmed", operation };
            }
            else if (["execute", "resume"].includes(message.type)) {
                assertReviewOpen();
                if (!operationId || !preview || preview.confirmations !== (preview.action === "delete" ? 2 : 1))
                    (0, PlanCleanup_1.cleanupError)("CONFIRM_REQUIRED", "请先完成预览并确认精确路径。");
                if (message.type === "resume" && preview.action === "isolate") {
                    const result = await host.autoDeleteIsolated(operationId);
                    const operation = await host.status(operationId);
                    operation.autoDeleteError = result.message || operation.autoDeleteError;
                    response = { type: "operation", operation };
                }
                else {
                    if (isolatedOperationId)
                        await host.isolatedReviewEvent(isolatedOperationId, "executing", operationId);
                    const startedId = operationId;
                    backgroundStarted = true;
                    const work = host.start(startedId);
                    const replySent = new Promise(resolve => { acceptedReplySent = resolve; });
                    void work.then(async (operation) => {
                        await replySent;
                        if (isolatedOperationId) {
                            await settleReview(operation);
                            if (operation.state !== "completed")
                                await host.isolatedReviewEvent(isolatedOperationId, operation.state === "paused" ? "cancelled"
                                    : /BUSY/.test(operation.error || "") ? "busy" : operation.state === "blocked" ? "failed" : "unknown", startedId, operation.error);
                        }
                        await panel.webview.postMessage({ type: "background", operationId: startedId, operation });
                    }).catch(async (error) => {
                        await replySent;
                        const detail = String(error?.message || error);
                        void panel.webview.postMessage({ type: "background", operationId: startedId, error: detail });
                        void vscode.window.showErrorMessage("文件处理未完成：" + detail + "；请查询原请求状态。");
                    });
                    response = { type: "accepted", operationId: startedId };
                }
            }
            else if (message.type === "cancel") {
                reviewClosed = true;
                reviewAbort.abort();
                if (!operationId && working && preview) {
                    response = { type: "error", message: "审核已取消；正在确认原生审核是否撤销。" };
                }
                else {
                    if (!operationId)
                        (0, PlanCleanup_1.cleanupError)("OPERATION_REQUIRED", "当前没有可暂停的操作。");
                    response = { type: "operation", operation: await host.service.cancel(operationId) };
                    if (isolatedOperationId)
                        await host.isolatedReviewEvent(isolatedOperationId, "cancelled", operationId);
                }
            }
            else if (message.type === "restore") {
                if (!operationId)
                    (0, PlanCleanup_1.cleanupError)("OPERATION_REQUIRED", "请先选择历史清理操作。");
                preview = undefined;
                preview = await host.service.restorePreview(operationId);
                response = { type: "preview", preview };
            }
            else if (message.type === "deleteIsolated") {
                if (!operationId && !isolatedOperationId)
                    (0, PlanCleanup_1.cleanupError)("OPERATION_REQUIRED", "请先选择一条隔离待删记录。");
                preview = undefined;
                preview = await host.service.isolatedDeletePreview(isolatedOperationId || operationId, isolatedOperationId ? false : Boolean(message.verifiedOnly));
                allowedIds.add(preview.token);
                if (isolatedOperationId)
                    await host.isolatedReviewEvent(isolatedOperationId, "preview", preview.token);
                operationId = "";
                response = { type: "preview", preview };
            }
            else {
                (0, PlanCleanup_1.cleanupError)("INVALID_REQUEST", "不支持的审核操作。");
            }
        }
        catch (error) {
            const code = error.apiData?.code || error.code;
            response = { type: "error", message: (code ? code + "：" : "") + String(error.message || error) };
            if (reviewClosed)
                void vscode.window.showErrorMessage(String(response.message));
            if (isolatedOperationId && message.type !== "restoreView")
                try {
                    await host.isolatedReviewEvent(isolatedOperationId, /BUSY/.test(String(code || error.message)) ? "busy" : "failed", operationId || preview?.token, String(error.message || error));
                }
                catch (auditError) {
                    response.message = String(response.message || "") + "；独立审核留痕失败：" + String(auditError.message || auditError);
                }
        }
        finally {
            if (!concurrent)
                working = false;
        }
        // Release the request gate before replying: receiving history can send the
        // next preview immediately, even before postMessage itself resolves.
        if (response.type === "confirmed" || response.type === "operation")
            lastReviewOperation = response.operation;
        if (response.type === "accepted")
            lastReviewOperation = undefined;
        try {
            await reply(response);
        }
        finally {
            acceptedReplySent?.();
        }
    });
    panel.onDidDispose(async () => {
        reviewClosed = true;
        reviewAbort.abort();
        workspaceSubscription.dispose();
        subscription.dispose();
        if (ownsReview && operationId && preview?.action === "delete" && !backgroundStarted)
            try {
                const cancelled = await host.service.cancel(operationId);
                if (cancelled.reviewCancellationError)
                    throw new Error(cancelled.reviewCancellationError);
            }
            catch (error) {
                void vscode.window.showErrorMessage("原生审核撤销未确认：" + String(error?.message || error));
            }
        if (isolatedOperationId && !reviewCompleted)
            await host.isolatedReviewEvent(isolatedOperationId, "unknown", operationId || preview?.token, "审核页面已关闭；服务器执行未被自动取消，重开后只查询原请求，不自动重发。").catch((error) => {
                void vscode.window.showErrorMessage("独立删除审核关闭留痕失败：" + String(error.message || error) + "；请重新打开审核查询原请求，勿重复执行。");
            });
    });
    panel.webview.html = `<!DOCTYPE html><html lang="zh"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><style>
body{font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);padding:16px}button,select{font:inherit;margin:4px;padding:8px}table{border-collapse:collapse;width:100%}td,th{border:1px solid var(--vscode-panel-border);padding:8px;text-align:left;overflow-wrap:anywhere}code{font-size:11px}summary{cursor:pointer}#status{white-space:pre-wrap}.warning{color:var(--vscode-editorWarning-foreground)}.actions{position:sticky;bottom:0;background:var(--vscode-editor-background);padding:8px 0;border-top:1px solid var(--vscode-panel-border)}#execute{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}button:disabled{opacity:.5}.steps{font-weight:bold}details{margin:8px 0}.path{white-space:pre-wrap;font-weight:bold}
</style></head><body><h2>${title}</h2><p>${isolatedOperationId ? "仅审核本批已登记隔离操作的旧产物。新任务继续调度；忙、失败或取消仅记录在此，不会自动重试。请完整核对节点和路径，永久删除必须两次确认。" : selection ? "只处理选中失败任务的输出目录和指标文件，保留 PLAN、配置和其他任务文件。清理完成后回到任务卡片，点击重新排队；本页不会启动任务。" : "只处理当前 PLAN 的独占配置与关联产物。PLAN、共享默认配置、其他 PLAN 引用的配置和共享资产保留。可选择移入 clean_dir 或永久删除；切换方式复用本页路径，确认前会重新核对文件。"}</p>
<p class="steps">1. 审核文件 → 2. 确认完整路径 → 3. 删除或移走文件</p>
<select id="action" aria-label="处理方式"><option value="move">移入 clean_dir 文件夹（可恢复）</option><option value="delete">永久删除（不可恢复，需确认两次）</option></select>
<label><input type="checkbox" id="partial">先处理可连接且审核通过的服务器（其余稍后处理）</label><button id="preview">审核文件</button>
<p><select id="history" aria-label="清理记录"><option value="">选择清理记录</option></select><button id="load">查看这次清理</button></p><p id="status" role="status"></p><p id="progress" role="status" aria-live="polite"></p><div id="review"></div>
<div class="actions"><p id="approvalHelp" role="status"></p><button id="confirm" disabled>第一次确认上述完整路径</button><button id="execute" disabled>删除已确认文件</button><button id="cancel" disabled>暂停后续文件处理</button></div>
<details><summary>刷新、继续清理或恢复文件</summary><button id="recheck" disabled>刷新清理状态</button><button id="continue" disabled>重新审核剩余文件</button><button id="resume" disabled>继续处理剩余文件</button><button id="restore" disabled>审核可恢复文件</button><button id="deleteIso" disabled>永久删除已隔离文件（需两次确认）</button></details>
<script nonce="${nonce}">
const api=acquireVsCodeApi();let model=null,operationId='',phase=0,busy=false,executing=false,sequence=0,requestId='',canConfirm=false,canExecute=false,canOperate=false,canCancelReview=false,canContinue=false,canRestore=false,canResume=false,canDeleteIso=false,previewMessage='';
const priorView=api.getState(), restored=priorView?.initialized===true;
const requestEpoch=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const initialOperationId=${JSON.stringify(initialId)};let polling=false;
const isolatedReview=${JSON.stringify(Boolean(isolatedOperationId))};
const branchHumanReview=${JSON.stringify(host.usesBranchHumanReview)};
const get=id=>document.getElementById(id),esc=value=>String(value===undefined?'':value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let startedAt=0,progressText='',progressCount='';
function renderProgress(){get('progress').textContent=(busy?[progressText,progressCount].filter(Boolean).join(' · '):'本次耗时')+(startedAt?' · '+Math.max(0,Math.floor((Date.now()-startedAt)/1000))+' 秒':'')}
const actionName=action=>({delete:'永久删除',move:'移走',restore:'恢复',isolate:'隔离'}[action]||'处理');
const stateName=state=>({ready:'待处理',running:'正在处理文件',paused:'已暂停',partial:'尚有文件未完成',completed:'已完成',blocked:'需要重新审核',confirmation_required:'等待确认',settlement_required:'需要刷新确认结果',pending:'尚未处理',executing:'正在处理',protected:'保留',unverified:'尚未核实'}[state]||state);
function controls(){
get('preview').disabled=get('action').disabled=get('partial').disabled=get('history').disabled=busy;get('load').disabled=busy||!get('history').value;
get('confirm').disabled=busy||!canConfirm;get('execute').disabled=busy||!canExecute;get('cancel').disabled=!(canOperate&&executing||canCancelReview);get('resume').disabled=busy||!canResume;
get('recheck').disabled=busy||!operationId;get('continue').disabled=busy||!canContinue;get('restore').disabled=busy||!canRestore;get('deleteIso').disabled=busy||!canDeleteIso;
if(isolatedReview){get('action').value='delete';get('action').disabled=get('partial').disabled=get('history').disabled=true;get('partial').checked=false;for(const id of ['continue','restore'])get(id).style.display='none';get('preview').textContent='重新审核隔离目标';}
const nativeReview=branchHumanReview||Boolean(model?.rows?.some(r=>r.disposition==='delete'&&r.nativeReviewRequired));
get('confirm').textContent=model?.action==='delete'?(nativeReview&&phase===0?'打开两次永久删除审核':phase===0?'第一次确认：我确认所列路径正确、文件未被占用，并同意永久删除':phase===1?'第二次确认：我确认所列路径正确、文件未被占用，并同意永久删除':'已完成两次确认'):'确认上述完整路径';
get('execute').textContent=actionName(model?.action||get('action').value)+'已确认文件';get('resume').textContent='继续'+actionName(model?.action)+'剩余文件';
get('load').title=busy?'正在处理，请稍候':'选择一条清理记录查看';get('confirm').title=busy?'正在审核，请稍候':canConfirm?'核对上方每个服务器和完整路径后确认':previewMessage||'请先审核文件';
get('execute').title=canExecute?'仅处理上方已经确认的文件':previewMessage||'请先审核并确认完整路径';
get('approvalHelp').textContent=busy?'正在检查路径，请稍候。':canExecute?'路径确认已完成，现在可以点击下方按钮。':canConfirm?'下一步：点击下方“'+get('confirm').textContent+'”。':previewMessage||'先点击“审核文件”，读取要删除的完整路径。';
for(const id of ['cancel','recheck','continue','resume','restore','deleteIso'])get(id).title=get(id).disabled?'先查看已有清理操作；已完成的文件不会重复处理':id==='deleteIso'?'仅把已隔离到 clean 区的内容列入永久删除审核，需两次确认，与新任务互不影响':'';
}
function invalidate(){model=null;operationId='';phase=0;executing=false;canConfirm=canExecute=canOperate=canCancelReview=canContinue=canRestore=canResume=canDeleteIso=false;previewMessage='选择已变化，请点击“审核文件”重新检查路径。';get('review').innerHTML='';controls();}
function send(type,extra){
if(busy&&type!=='cancel')return;const id='request-'+requestEpoch+'-'+(++sequence);
if(type==='cancel'&&busy){get('status').textContent='已请求暂停，当前文件处理结束后不再处理下一个文件。';api.postMessage({type,requestId:id});return}
requestId=id;busy=true;startedAt=Date.now();progressCount='';if(['preview','changeMode','continue','restore','deleteIsolated'].includes(type))invalidate();if(type==='execute'||type==='resume')executing=true;
const labels={history:'正在读取清理记录…',preview:'正在读取文件并审核全部服务器…',status:'正在查询实际清理状态…',continue:'正在重新审核剩余文件…',recheck:'正在查询服务器和文件状态…',confirm:'正在核对已确认的完整路径…',execute:'正在'+actionName(model?.action)+'已确认文件…',resume:'正在检查并继续处理剩余文件…',restore:'正在审核可恢复文件…',deleteIsolated:'正在核对已隔离文件，生成永久删除审核…',cancel:'已请求暂停…'};
progressText=type==='changeMode'?'复用本页路径，核对处理方式…':labels[type]||'正在处理…';get('status').textContent=progressText;renderProgress();controls();api.postMessage({type,requestId:id,action:get('action').value,verifiedOnly:get('partial').checked,...extra})}
const messages=rows=>[...new Set(rows.map(b=>[b.code,b.nodeId,b.detail].filter(Boolean).join('：')))].join(String.fromCharCode(10));
function destinationLabel(row){
  if(!['move','restore','isolate'].includes(row.disposition)||!row.destination)return '';
  const separator=row.node.kind==='local'&&row.node.root.includes(String.fromCharCode(92))?String.fromCharCode(92):'/';
  const target=row.node.root+(row.node.root.endsWith(separator)?'':separator)+row.destination.split('/').join(separator);
  return '<p>移至：'+esc(target)+'</p>';
}
function show(m){
model=m;operationId='';phase=Number(m.confirmations)||0;if(['move','delete'].includes(m.action))get('action').value=m.action;get('partial').checked=Boolean(m.verifiedOnly);
const blockers=(m.blockers||[]).filter(b=>!(m.verifiedOnly&&['OFFLINE_NODE','NODE_UNREACHABLE'].includes(b.code))&&!(m.action==='delete'&&m.scope?.authorizationMode==='confirmed_paths'&&b.independentBatch===true)),eligible=m.rows.some(r=>r.disposition===m.action||m.continuationOf&&['absent','completed'].includes(r.disposition));
const expired=typeof m.expiresAt==='number'&&Date.now()>m.expiresAt;
const visibleRows=m.rows.filter(r=>!['absent','completed'].includes(r.disposition)),noFiles=m.rows.length>0&&visibleRows.length===0;
canConfirm=eligible&&!blockers.length&&!expired;canExecute=canOperate=canCancelReview=canContinue=canRestore=canResume=canDeleteIso=false;
previewMessage=noFiles&&!blockers.length?'所选文件已不存在，无需清理。':expired?'这次审核已过期。请点击“审核文件”重新审核，再确认路径。':blockers.length?'审核未通过，尚不能确认或处理。处理以下原因后重新审核：'+String.fromCharCode(10)+messages(blockers):!eligible?'没有可处理文件；请查看仍存在文件的保留原因。':(m.blockers||[]).some(b=>b.independentBatch===true)?'部分目标未核实，本轮不会处理；请核对其余完整路径后确认。':'审核完成，尚未改动文件。请核对每个服务器及完整路径，再点击确认。';
get('review').innerHTML='<p>'+esc(m.scope?.planFile||'')+'</p><p class="warning">'+esc(messages(m.blockers||[]))+'</p>'+((m.scope?.notices||[]).length?'<details class="warning"><summary>审核说明与保留文件（'+m.scope.notices.length+' 项）</summary>'+esc(messages(m.scope.notices))+'</details>':'')+'<table><thead><tr><th>服务器</th><th>要处理的完整路径</th><th>处理方式 / 保留原因</th></tr></thead><tbody>'+visibleRows.map(r=>'<tr><td>'+esc(r.node.id)+'<br>'+esc((r.node.user||'当前用户')+'@'+(r.node.host||'本机')+(r.node.port?':'+r.node.port:''))+'<details><summary>允许操作的目录</summary>'+esc(r.node.root)+'</details></td><td><div class="path">'+esc(r.absolutePath)+'</div>'+esc((r.type==='directory'?'文件夹':'文件')+' · '+(r.size===undefined?'大小未核实':r.size+' 字节'))+destinationLabel(r)+(m.action==='delete'&&r.isolationAbsolutePath?'<p>隔离后实际删除：<span class="path">'+esc(r.isolationAbsolutePath)+'</span></p>':'')+(m.action==='delete'&&(r.device!==undefined||r.inode!==undefined)?'<p>device='+esc(r.device)+' · inode='+esc(r.inode)+'</p>':'')+'<details><summary>查看关联依据和文件明细</summary>'+esc(r.category||'')+'<br>'+esc((r.evidence||[]).join('；'))+'<br>'+esc((r.dependencies||[]).join('；'))+'<p>文件校验值：<code>'+esc(r.fingerprint||'未核实')+'</code></p>'+esc(JSON.stringify(r.inventory||[]))+'</details></td><td>'+esc(({delete:'永久删除',move:'移入 clean_dir（可恢复）',restore:'恢复到原位置',isolate:'移入 clean 隔离区（新任务立即可用原路径；永久删除需稍后两次确认）',protected:'保留',unverified:'尚未核实，不处理',absent:'已不存在',completed:'已处理'}[r.disposition]||r.disposition)+' '+(r.protectedReason||r.error||''))+'</td></tr>').join('')+'</tbody></table>';controls();
}
function showOperation(operation){
show({...operation.preview,rows:operation.preview.rows.map(row=>operation.targets?.[row.id]?.state==='completed'?{...row,disposition:'completed'}:row)});operationId=operation.id;
const superseded=Boolean(operation.continuedBy||operation.restoredBy),closed=operation.state==='completed',required=model.action==='delete'?2:1;
const targets=Object.values(operation.targets||{}),started=Boolean(operation.executionRequestedAt)||targets.some(t=>t.state==='executing'||t.state==='completed');
const ready=operation.state==='ready'&&!superseded&&!started,allowed=canConfirm;
canConfirm=ready&&allowed&&phase<required;canExecute=ready&&allowed&&phase===required;
executing=operation.state==='running'&&!superseded;canOperate=!closed&&!superseded;canContinue=canOperate&&!executing&&model.action!=='restore';
canResume=canOperate&&!executing&&!ready&&allowed&&phase===required&&!(operation.state==='paused'&&model.action==='delete');
if(model.action==='isolate'&&!superseded&&(operation.parentCleanupOperations||[]).length)canResume=!executing;
canCancelReview=!superseded&&!operation.reviewCancelled&&((operation.parentCleanupOperations||[]).length>0||(model.action==='isolate'&&(operation.autoDeleteGroups||[]).length>0));
if(operation.reviewCancelled&&model.action==='isolate')canResume=false;
get('resume').textContent=model.action==='isolate'?'继续已审核的隔离清理':'继续处理剩余文件';canRestore=model.action==='move'&&!superseded&&(targets.some(t=>t.state==='completed')||model.rows.some(row=>row.disposition==='completed'));
const isolatedRows=(operation.preview.rows||[]).filter(row=>row.disposition==='isolate');
const isolatedTargetsAbsent=isolatedRows.length>0&&isolatedRows.every(row=>(operation.autoDeleteGroups||[]).some(group=>group.token===row.backendToken&&group.nodeId===row.node.id&&group.targetsAbsent===true));
canDeleteIso=model.action==='isolate'&&!superseded&&closed&&!isolatedTargetsAbsent&&targets.length>0&&targets.every(t=>t.state==='completed');
const done=targets.filter(t=>t.state==='completed').length;
const executorFailed=Object.keys(operation.executionFailures||{}).length>0;
const failureLabel=Object.values(operation.executionFailures||{}).every(item=>item.failure?.notStarted===true)?'清理未启动':Object.values(operation.executionFailures||{}).every(item=>item.failure?.code==='TARGET_CHANGED_AFTER_EXIT')?'目标在执行器退出后变化':'执行器报告异常';
const failedTargetsAbsent=model.action!=='isolate'||Object.keys(operation.executionFailures||{}).every(token=>(operation.autoDeleteGroups||[]).some(group=>group.token===token&&group.targetsAbsent===true));
let text=superseded?'这次清理已交给后续操作处理，请选择后续清理记录。':closed?(executorFailed?(failedTargetsAbsent?'失败批次的目标已确认不存在；':'部分目标仍待核实；')+failureLabel+'。'+Object.values(operation.executionFailures||{}).map(item=>item.nodeId+'：'+String(item.failure?.code||'CLEANUP_FAILED')+(Number.isInteger(item.failure?.exitCode)?'（退出码 '+item.failure.exitCode+'）':'')).join('；')+(operation.error?'。':'。详细输出如曾记录，仅在当时会话日志中可见。'):model.action==='isolate'?(isolatedTargetsAbsent?'隔离目标已确认不存在。':(operation.autoDeleteGroups||[]).length?'隔离已完成；后台清理仍待核实。':'旧输出已全部确认移入 clean 隔离区，新任务不受影响；如需永久删除，点击下方“永久删除已隔离文件”，仍需两次确认。'):(operation.executionNotStarted?'目标已确认不存在。':'文件处理完成。')):ready?(canExecute?'已确认完整路径，可以点击“'+actionName(model.action)+'已确认文件”。':canConfirm?(phase===0?'请先确认上方完整路径。':'已完成第一次确认，请再次确认同一批完整路径。'):previewMessage):stateName(operation.state)+'；已处理 '+done+'/'+targets.length+' 项。';
if(!superseded&&closed&&operation.executionNotStarted)text+=String.fromCharCode(10)+'部分目标已确认不存在，对应清理请求未启动。';
if(!superseded&&operation.error)text+=String.fromCharCode(10)+operation.error;
if(!superseded&&operation.autoDeleteError&&operation.autoDeleteError!==operation.error)text+=String.fromCharCode(10)+operation.autoDeleteError;
if(operation.reviewCancelled&&(!operation.reviewCancellationError||operation.reviewCancellationError!==operation.error))text+=String.fromCharCode(10)+(operation.reviewCancellationError||'本机已停止续交，原审核已撤销；剩余目标须重新审核。');
if((operation.pendingNodes||[]).length&&!ready)text+=String.fromCharCode(10)+'尚未完成的服务器：'+operation.pendingNodes.join('、');
previewMessage=text;get('status').textContent=text;controls();
}
get('preview').onclick=()=>send(isolatedReview?'deleteIsolated':'preview');get('confirm').onclick=()=>{if(model&&canConfirm&&!busy)send('confirm',{phase:phase+1})};
get('execute').onclick=()=>{if(canExecute&&!busy)send('execute')};get('resume').onclick=()=>{if(canResume&&!busy)send('resume')};get('cancel').onclick=()=>{if(canOperate||canCancelReview)send('cancel')};get('restore').onclick=()=>{if(canRestore&&!busy)send('restore')};get('deleteIso').onclick=()=>{if(canDeleteIso&&!busy)send('deleteIsolated')};
get('continue').onclick=()=>send('continue');get('recheck').onclick=()=>send('recheck');
get('load').onclick=()=>{if(!get('history').value){get('status').textContent='尚无选中的清理记录，请选择一条记录或点击审核文件。';return}send('status',{operationId:get('history').value})};get('history').onchange=()=>{api.setState({initialized:true,history:get('history').value});controls()};
setInterval(()=>{if(busy)renderProgress();if(executing&&operationId&&!polling){polling=true;api.postMessage({type:'poll',operationId,requestId:'poll-'+(++sequence)})}},1500);
function normalizePoll(m){if(!String(m.requestId||'').startsWith('poll-'))return;polling=false;if(m.operationId&&m.operationId!==operationId)return;if(m.operation&&m.operation.id===operationId&&m.operation.preview.scope?.observationMode==='managed_tmux'&&['completed','partial','paused','blocked'].includes(m.operation.state)){m.type='operation';m.requestId=requestId}else if(m.type==='error'){m.requestId=requestId}}
get('action').onchange=get('partial').onchange=()=>send('changeMode');
window.addEventListener('message',event=>{
const m=event.data;normalizePoll(m);
if(m.type==='background'){if(m.operationId!==operationId)return;if(m.operation)showOperation(m.operation);else{executing=false;get('status').textContent='文件处理未完成：'+m.error;controls()}return}
if(m.type==='progress'){if(!busy&&!executing||(m.operationId?m.operationId!==operationId:m.requestId&&m.requestId!==requestId))return;const targets=Object.values(m.operation?.targets||{}),failed=Object.keys(m.operation?.executionFailures||{}).length>0;progressText=m.operation?(failed?'执行器报告异常':m.operation.executionNotStarted?'目标已不存在，部分请求未启动':stateName(m.operation.state))+' · 已处理 '+targets.filter(t=>t.state==='completed').length+'/'+targets.length+' 项'+(m.operation.error?' · '+m.operation.error:''):m.message;progressCount=typeof m.total==='number'&&m.total>0?(typeof m.completed==='number'?m.completed+'/'+m.total:'共 '+m.total+' 项'):'';get('status').textContent=progressText;renderProgress();return}
if(m.requestId&&m.requestId!==requestId)return;busy=false;renderProgress();
if(m.type==='history'){
get('history').innerHTML='<option value="">选择清理记录</option>'+m.rows.filter(row=>!(row.action==='delete'&&row.state==='completed')).map(row=>'<option value="'+esc(row.id)+'">'+esc(row.planFile+' · '+actionName(row.action)+(row.action==='isolate'?'待删 ':'')+' · '+stateName(row.state)+' · '+row.updatedAt)+'</option>').join('');controls();
if(restored){get('history').value=typeof priorView.history==='string'?priorView.history:'';send('restoreView')}else if(initialOperationId){get('history').value=initialOperationId;send('status',{operationId:initialOperationId})}else send('preview')
}else if(m.type==='restoredView'){if(m.operation)showOperation(m.operation);else if(m.preview){show(m.preview);get('status').textContent=previewMessage}else controls();
/* restoreView does not start a preview */
}else if(m.type==='preview'){show(m.preview);get('status').textContent=previewMessage}
else if(m.type==='accepted'){operationId=m.operationId;executing=true;canConfirm=canExecute=canResume=false;canOperate=true;previewMessage='请求已受理，正在后台处理；实际结果请查看状态。';get('status').textContent=previewMessage;controls()}
else if(m.type==='confirmed'||m.type==='operation'){showOperation(m.operation)}
else{executing=false;canExecute=canConfirm=canResume=false;previewMessage=m.message||'审核未完成，请重新审核文件。';get('status').textContent=previewMessage;controls()}
});api.setState({initialized:true,history:priorView?.history||''});send('history');
</script></body></html>`;
    return panel;
}
