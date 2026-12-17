"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.waitForCodeSyncProof = waitForCodeSyncProof;
class ProofQueryDeadline extends Error {
}
/** Registration is at most one request. Reattaching to the original ID is read-only. */
async function waitForCodeSyncProof(ports) {
    const idleMs = ports.idleMs ?? 30000;
    // Keep the advisory window for legitimately slow verification, but bound unchanged observations.
    const stallMs = ports.stallMs ?? idleMs * 4;
    const queryMs = ports.queryMs ?? Math.min(idleMs, 10000);
    const pollMs = ports.pollMs ?? 500;
    const who = `${ports.workerId} 原同步操作 ${ports.operationId}`;
    let lastProgressAt = performance.now(), notified = false;
    let processedFiles = 0, processedBytes = 0, totalFiles = 0;
    const report = (text) => {
        try {
            ports.progress?.(text);
        }
        catch { /* Advisory only. */ }
    };
    const unknown = (reason) => Object.assign(new Error(`${who}：同步登记结果未知（已核对 ${processedFiles}/${totalFiles}）；原操作保留，未重复上传。原因：${reason}`), { code: "CODE_SYNC_PROOF_OUTCOME_UNKNOWN", operationId: ports.operationId, workerId: ports.workerId, processedFiles, totalFiles });
    const tally = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
    ports.assertCurrent();
    report(`${who}：开始查询代码同步登记状态`);
    // Losing a POST response is harmless. Active queries own the outcome, even on reattachment.
    const submit = ports.submit;
    if (submit) {
        ports.assertCurrent();
        void submit().catch(() => { });
    }
    for (;;) {
        ports.assertCurrent();
        const elapsed = performance.now() - lastProgressAt;
        const remaining = stallMs - elapsed;
        if (remaining <= 0)
            throw unknown("文件核实持续无新进展");
        if (elapsed >= idleMs && !notified) {
            notified = true;
            report(`${who}：文件核实暂未取得新进展，继续查询原操作`);
        }
        const controller = new AbortController();
        let timer;
        let state;
        try {
            const deadline = new Promise((_, reject) => {
                timer = setTimeout(() => {
                    reject(new ProofQueryDeadline("单次状态查询超时"));
                    controller.abort();
                }, Math.min(queryMs, remaining));
            });
            state = await Promise.race([Promise.resolve().then(() => ports.query(controller.signal)), deadline]);
        }
        catch (error) {
            clearTimeout(timer);
            ports.assertCurrent();
            if (error instanceof ProofQueryDeadline || performance.now() - lastProgressAt >= idleMs)
                throw unknown(String(error?.message || error));
            await new Promise(resolve => setTimeout(resolve, Math.max(0, Math.min(pollMs, idleMs - (performance.now() - lastProgressAt)))));
            continue;
        }
        finally {
            clearTimeout(timer);
        }
        ports.assertCurrent();
        if (state?.status === "unknown")
            throw unknown(String(state.queryError || state.status));
        if (state?.operationId !== ports.operationId || state.workerId !== ports.workerId || state.projectId !== ports.projectId
            || state.manifestDigest !== ports.manifestDigest || state.scopeSignature !== ports.scopeSignature)
            throw new Error(`Worker ${ports.workerId} 同步登记身份不一致：${ports.operationId}`);
        const files = tally(state.processedFiles), bytes = tally(state.processedBytes);
        if (files > processedFiles || bytes > processedBytes) {
            lastProgressAt = performance.now();
            notified = false;
            processedFiles = Math.max(processedFiles, files);
            processedBytes = Math.max(processedBytes, bytes);
        }
        totalFiles = Math.max(totalFiles, tally(state.totalFiles));
        report(`${who}：核对同步文件 ${processedFiles}/${totalFiles}`);
        if (state.queryError)
            throw unknown(String(state.queryError));
        if (state.status === "completed" || state.status === "failed") {
            if (!Number.isSafeInteger(state.totalFiles) || state.totalFiles <= 0
                || !Number.isSafeInteger(state.processedFiles) || state.processedFiles < 0
                || state.processedFiles > state.totalFiles || state.totalFiles !== totalFiles
                || state.processedFiles !== processedFiles || ports.expectedFiles !== undefined && state.totalFiles !== ports.expectedFiles)
                throw unknown("登记回执文件计数不一致");
        }
        if (state.status === "completed") {
            if (state.error !== undefined || state.result?.ok !== true || state.processedFiles !== state.totalFiles
                || state.result.fileCount !== state.totalFiles)
                throw unknown("完成回执不完整或有冲突");
            return state.result;
        }
        if (state.status === "failed" && (typeof state.error !== "string" || !state.error.trim() || state.result !== undefined))
            throw unknown("失败回执不完整或有冲突");
        if (state.status === "failed")
            throw Object.assign(new Error(`${ports.workerId} 同步登记失败：${state.error || "未提供原因"}；操作 ${ports.operationId}`), { code: "CODE_SYNC_PROOF_FAILED", operationId: ports.operationId, workerId: ports.workerId });
        if (!["queued", "accepted", "running"].includes(state.status))
            throw unknown(String(state.queryError || state.status || "缺少状态"));
        await new Promise(resolve => setTimeout(resolve, Math.max(0, Math.min(pollMs, stallMs - (performance.now() - lastProgressAt)))));
    }
}
