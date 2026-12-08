/**
 * src/extension.ts - Facade (Factory Refactor v0.4.92)
 * 瘦身门面：委托给 src/extension/Activation.ts 的工厂化实现
 * 原 22288 行逻辑已迁移至 src/extension/legacy.ts
 */
export * from "./extension/legacy";
export { RealtimeTunnelPanelProvider } from "./extension/legacy";
// 覆盖 activate/deactivate 走工厂路径
const activation = require("./extension/Activation");
const extensionExports = {
  takeChatConfirmation(id: string, method: string, params: any) {
    const bridge = require("./mcp/ChatConfirmations").takeChatHandoff(id, method, params);
    return { ...bridge, window: require("./mcp/ConfirmationWindow").withChatConfirmation(require("vscode")).window };
  },
  async branchCleanupConnectionProjection() {
    const candidate = activation?.getProvider?.();
    const provider = typeof candidate?.branchCleanupConnectionProjection === "function"
      ? candidate : require("./extension/legacy").getLegacyProvider?.();
    if (!provider || typeof provider.branchCleanupConnectionProjection !== "function") throw new Error("BRANCH_PROJECTION_UNAVAILABLE");
    return provider.branchCleanupConnectionProjection();
  },
  async recordCleanupExecutionFailure(entry: any) {
    const candidate = activation?.getProvider?.();
    const provider = typeof candidate?.reportScopeCleanupFailure === "function"
      ? candidate : require("./extension/legacy").getLegacyProvider?.();
    if (!provider || typeof provider.reportScopeCleanupFailure !== "function") throw new Error("CLEANUP_OPERATION_LOG_UNAVAILABLE");
    if (!entry || typeof entry.token !== "string" || typeof entry.operationId !== "string" || typeof entry.nodeId !== "string" || !entry.failure)
      throw new Error("CLEANUP_FAILURE_INVALID");
    const error = provider.reportScopeCleanupFailure(entry.token, entry.nodeId, entry.operationId, entry.failure);
    if (error) throw new Error(error);
  },
};
export async function activate(context: any): Promise<typeof extensionExports> {
  await activation.activate(context);
  return extensionExports;
}
export async function deactivate(): Promise<void> {
  try {
    if (activation && typeof activation.deactivate === "function") {
      await activation.deactivate();
      return;
    }
  } catch (error) { console.error("[extension facade] factory deactivate failed", error); }
  try {
    const legacy = require("./extension/legacy");
    if (typeof legacy.deactivate === "function") await legacy.deactivate();
  } catch (error) { console.error("[extension facade] legacy deactivate failed", error); }
}
