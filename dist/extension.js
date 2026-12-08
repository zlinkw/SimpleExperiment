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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RealtimeTunnelPanelProvider = void 0;
exports.activate = activate;
exports.deactivate = deactivate;
/**
 * src/extension.ts - Facade (Factory Refactor v0.4.92)
 * 瘦身门面：委托给 src/extension/Activation.ts 的工厂化实现
 * 原 22288 行逻辑已迁移至 src/extension/legacy.ts
 */
__exportStar(require("./extension/legacy"), exports);
var legacy_1 = require("./extension/legacy");
Object.defineProperty(exports, "RealtimeTunnelPanelProvider", { enumerable: true, get: function () { return legacy_1.RealtimeTunnelPanelProvider; } });
// 覆盖 activate/deactivate 走工厂路径
const activation = require("./extension/Activation");
const extensionExports = {
    takeChatConfirmation(id, method, params) {
        const bridge = require("./mcp/ChatConfirmations").takeChatHandoff(id, method, params);
        return { ...bridge, window: require("./mcp/ConfirmationWindow").withChatConfirmation(require("vscode")).window };
    },
    async branchCleanupConnectionProjection() {
        const candidate = activation?.getProvider?.();
        const provider = typeof candidate?.branchCleanupConnectionProjection === "function"
            ? candidate : require("./extension/legacy").getLegacyProvider?.();
        if (!provider || typeof provider.branchCleanupConnectionProjection !== "function")
            throw new Error("BRANCH_PROJECTION_UNAVAILABLE");
        return provider.branchCleanupConnectionProjection();
    },
    async recordCleanupExecutionFailure(entry) {
        const candidate = activation?.getProvider?.();
        const provider = typeof candidate?.reportScopeCleanupFailure === "function"
            ? candidate : require("./extension/legacy").getLegacyProvider?.();
        if (!provider || typeof provider.reportScopeCleanupFailure !== "function")
            throw new Error("CLEANUP_OPERATION_LOG_UNAVAILABLE");
        if (!entry || typeof entry.token !== "string" || typeof entry.operationId !== "string" || typeof entry.nodeId !== "string" || !entry.failure)
            throw new Error("CLEANUP_FAILURE_INVALID");
        const error = provider.reportScopeCleanupFailure(entry.token, entry.nodeId, entry.operationId, entry.failure);
        if (error)
            throw new Error(error);
    },
};
async function activate(context) {
    await activation.activate(context);
    return extensionExports;
}
async function deactivate() {
    try {
        if (activation && typeof activation.deactivate === "function") {
            await activation.deactivate();
            return;
        }
    }
    catch (error) {
        console.error("[extension facade] factory deactivate failed", error);
    }
    try {
        const legacy = require("./extension/legacy");
        if (typeof legacy.deactivate === "function")
            await legacy.deactivate();
    }
    catch (error) {
        console.error("[extension facade] legacy deactivate failed", error);
    }
}
