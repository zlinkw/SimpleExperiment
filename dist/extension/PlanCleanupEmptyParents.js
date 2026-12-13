"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reviewEmptyIsolationParents = reviewEmptyIsolationParents;
/** Explicit review only. Existing contents are never added to the empty-directory scope. */
async function reviewEmptyIsolationParents(host, service, assertCurrent) {
    assertCurrent();
    const pending = host.pendingReview();
    if (pending) {
        const originalReview = [...pending.previews];
        try {
            const blocked = new Set(), invalid = new Set(), unresolved = new Set();
            for (const row of pending.previews) {
                const result = pending.results.find(item => item.token === row.token);
                const backend = row.nativeBackendGroup || row.token;
                if (!result) {
                    blocked.add(backend);
                    unresolved.add(backend);
                    continue;
                }
                if (["accepted", "unknown"].includes(result.state)) {
                    try {
                        Object.assign(result, await service.observeEmptyParentCleanup(row, assertCurrent));
                    }
                    catch (error) {
                        assertCurrent();
                        result.state = "unknown";
                        result.error = String(error?.message || error);
                    }
                }
                if (result.state === "failed") {
                    invalid.add(backend);
                    blocked.add(backend);
                }
                else if (result.state === "unknown" || result.state === "accepted") {
                    blocked.add(backend);
                    unresolved.add(backend);
                }
            }
            const eligible = pending.previews.filter(row => !blocked.has(row.nativeBackendGroup || row.token)
                && pending.results.find(item => item.token === row.token)?.state === "unsent");
            if (eligible.length) {
                const results = await service.executeEmptyParentCleanup(eligible, assertCurrent);
                for (const result of results)
                    Object.assign(pending.results.find(item => item.token === result.token), result);
            }
            pending.previews = pending.previews.filter(row => {
                const state = pending.results.find(item => item.token === row.token)?.state;
                const backend = row.nativeBackendGroup || row.token;
                return state !== "completed" && (!invalid.has(backend) || unresolved.has(backend));
            });
            if (!pending.previews.length)
                host.setPendingReview(undefined);
            else
                host.setPendingReview(pending);
            assertCurrent();
            const failures = pending.results.filter(row => row.state === "failed").map(row => row.token + "：" + (row.error || "失败"));
            const message = (pending.previews.length ? "空目录仍有未发送或待核实的请求；可再次选择此入口查询并继续。"
                : failures.length ? "部分空目录未发送或失败，请重新审核剩余完整路径。" : "已审核的空目录已核实结束。")
                + (failures.length ? " " + failures.join("；") : "");
            if (pending.previews.length || failures.length)
                host.notifyWarn(message);
            else
                host.notifyInfo(message);
            const hasAccepted = pending.results.some(row => row.state === "accepted");
            const unknown = pending.results.some(row => row.state === "unknown") || (pending.previews.length > 0 && !hasAccepted);
            return { status: failures.length ? "failed" : unknown ? "unknown" : hasAccepted ? "submitted" : "completed",
                message, notificationShown: true };
        }
        catch (error) {
            try {
                assertCurrent();
            }
            catch {
                try {
                    await service.cancelEmptyParentReview(originalReview);
                }
                catch (cancelError) {
                    throw new Error(String(error?.message || error) + "；原生审核撤销未确认：" + String(cancelError?.message || cancelError));
                }
            }
            throw error;
        }
    }
    const previews = [], unknown = [];
    for (const item of (await service.list()).filter(row => row.action === "isolate")) {
        try {
            const operation = await service.status(item.id, undefined, assertCurrent);
            previews.push(...await service.prepareEmptyParentCleanup(operation.preview, false, assertCurrent, (node, error) => unknown.push(node.id + "：" + String(error instanceof Error ? error.message : error))));
        }
        catch (error) {
            assertCurrent();
            unknown.push(String(error?.message || error));
        }
    }
    assertCurrent();
    if (!previews.length) {
        const message = unknown.length ? "部分节点或登记状态无法核实，未删除目录：" + unknown.join("；")
            : "未发现已登记产物删除后留下的空目录；未删除任何文件。";
        host.notifyWarn(message);
        return { status: unknown.length ? "unknown" : "completed", message, notificationShown: true };
    }
    const targets = previews.flatMap(row => row.confirmationPaths.map(path => ({ server: row.node.id,
        connection: row.node.kind === "remote" ? row.node.user + "@" + row.node.host + ":" + row.node.port : "本机", path, type: "directory" })));
    const review = await service.reviewEmptyParentCleanup(previews, assertCurrent);
    for (const rejected of review.rejected)
        unknown.push(rejected.reason);
    for (let index = previews.length - 1; index >= 0; index--)
        if (review.rejected.some(row => row.token === previews[index].token))
            previews.splice(index, 1);
    if (!previews.length) {
        const message = "各节点均未核实，未删除目录：" + unknown.join("；");
        host.notifyWarn(message);
        return { status: "unknown", message, notificationShown: true };
    }
    for (const phase of review.native ? [] : [1, 2]) {
        assertCurrent();
        const answer = await host.askRunConfirmation({ phase, title: "永久删除已隔离产物留下的空目录（第 " + phase + " 次确认）",
            groups: [{ value: "delete_empty_parents", label: "永久删除以下空目录；任何目录出现文件即停止", targets }] });
        if (answer !== "delete_empty_parents")
            return { status: "cancelled", message: "已取消空目录审核。" };
        assertCurrent();
        await service.confirmEmptyParentCleanup(previews, phase, assertCurrent);
    }
    try {
        assertCurrent();
    }
    catch (error) {
        if (!review.native)
            throw error;
        try {
            await service.cancelEmptyParentReview(previews);
        }
        catch (cancelError) {
            throw new Error(String(error?.message || error) + "；原生审核撤销未确认：" + String(cancelError?.message || cancelError));
        }
        throw error;
    }
    const results = await service.executeEmptyParentCleanup(previews, assertCurrent);
    if (results.some(row => ["accepted", "unknown", "unsent"].includes(row.state)))
        host.setPendingReview({ previews, results });
    try {
        assertCurrent();
    }
    catch (error) {
        try {
            await service.cancelEmptyParentReview(previews);
        }
        catch (cancelError) {
            throw new Error(String(error?.message || error) + "；原生审核撤销未确认：" + String(cancelError?.message || cancelError));
        }
        throw error;
    }
    const accepted = results.filter(row => row.state === "accepted");
    const completed = results.filter(row => row.state === "completed");
    const unresolved = results.filter(row => row.state === "failed" || row.state === "unknown" || row.state === "unsent");
    const message = "空目录清理：已受理 " + accepted.length + " 项，收到完成回执 " + completed.length + " 项。"
        + (accepted.length ? "可通过请求身份查询：" + accepted.map(row => row.token).join("、") + "。" : "")
        + (unresolved.length ? "未完成或结果未知：" + unresolved.map(row => row.token + "（" + row.state + "）：" + row.error).join("；") : "")
        + (unknown.length ? "另有部分节点未核实，保留未动：" + unknown.join("；") : "");
    if (unresolved.length || unknown.length)
        host.notifyWarn(message);
    else
        host.notifyInfo(message);
    return { status: results.some(row => row.state === "failed") ? "failed"
            : unknown.length || results.some(row => row.state === "unknown") ? "unknown"
                : accepted.length ? "submitted" : unresolved.length ? "unknown" : "completed",
        message, notificationShown: true };
}
