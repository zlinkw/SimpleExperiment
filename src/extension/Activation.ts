/**
 * Activation - 新的 activate 入口，使用 ServiceFactory 组装，<150 行
 * 搬运自 src/extension.ts activate / activateExtension / deactivate，保持兼容门面可运行
 */

import type { FactoryContext } from "../factories/types";
import { DefaultServiceFactory } from "../factories/ServiceFactory";
import { toFactoryContext } from "./ExtensionContext";
import { registerProviderCommands } from "./ProviderCommands";

let _provider: unknown | undefined;
let _activationDisposables: Array<{ dispose(): unknown }> = [];
let _deactivationPromise: Promise<void> | undefined;
let _activationGeneration = 0;
let _reportedActivationFailures = new Set<string>();

function ownTimeout(context: { subscriptions: { push(...args: unknown[]): unknown } }, delayMs: number, callback: () => unknown): void {
  const generation = _activationGeneration;
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
    timer = undefined;
    if (generation !== _activationGeneration) return;
    void Promise.resolve().then(callback).catch((error) => {
      reportActivationFailure("deferred startup task", error);
    });
  }, delayMs);
  const disposable = { dispose: () => { if (timer) clearTimeout(timer); timer = undefined; } };
  _activationDisposables.push(disposable);
  context.subscriptions.push(disposable);
}

function reportActivationFailure(stage: string, error: unknown): void {
  const message = String((error as any)?.message || error || "未知错误").slice(0, 600);
  const key = `${stage}:${message.slice(0, 180)}`;
  if (_reportedActivationFailures.has(key)) return;
  _reportedActivationFailures.add(key);
  while (_reportedActivationFailures.size > 16) {
    const oldest = _reportedActivationFailures.values().next().value;
    if (oldest === undefined) break;
    _reportedActivationFailures.delete(oldest);
  }
  console.error(`[Activation] ${stage} failed`, error);
  const vscode = tryRequire<any>("vscode");
  void Promise.resolve(vscode?.window?.showErrorMessage?.(`SimpleExperiment 启动失败（${stage}）：${message}`)).catch(() => undefined);
}

function tryRequire<T>(id: string): T | undefined {
  try { return (require as unknown as (x: string) => T)(id); } catch { return undefined; }
}

export async function activate(context: unknown): Promise<void> {
  console.log("[Activation] enter", new Date().toISOString(), "process.env.FEATURE_FACTORY_PANEL", process.env.FEATURE_FACTORY_PANEL);
  return activateExtension(context as unknown as Record<string, unknown> & { subscriptions: { push(...args: unknown[]): unknown } });
}

export async function activateExtension(context: Record<string, unknown> & { subscriptions: { push(...args: unknown[]): unknown } }): Promise<void> {
  _activationGeneration += 1;
  _activationDisposables = [];
  _deactivationPromise = undefined;
  _reportedActivationFailures = new Set<string>();
  console.log("[Activation] enter", new Date().toISOString(), "process.env.FEATURE_FACTORY_PANEL", process.env.FEATURE_FACTORY_PANEL);
  const mod = tryRequire<{ migrateRenamedExtensionState: (c: unknown) => Promise<void> }>("../config/RenamedExtensionStateMigration");
  await mod?.migrateRenamedExtensionState(context).catch(() => undefined);

  const factoryContext: FactoryContext = toFactoryContext(context as unknown as import("./ExtensionContext").ExtensionContextFacade);
  const services = new DefaultServiceFactory();

  // Provider 仍使用完整的 VS Code context，工厂失败直接交给 Bootstrap 呈现。
  const provider: any = services.createPanelProvider(context as any);
  if (!provider || typeof provider.resolveWebviewView !== "function") throw new Error("not real provider");
  _provider = provider;
  console.log("[Activation] provider", !!provider, typeof (provider as any)?.resolveWebviewView);

  const vscode = require("vscode") as typeof import("vscode");
  console.log("[Activation] registerWebviewViewProvider", "simpleExperiment.panel");
  const retainContextWhenHidden = provider.retainPanelContextWhenHidden === true;
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("simpleExperiment.panel", provider, { webviewOptions: { retainContextWhenHidden } })
  );
  // 注册命令（委托给 CommandFactory）
  registerProviderCommands({ factoryContext, commandFactory: services.commands as any, provider }, context);

  if (typeof vscode.window.createWebviewPanel === "function") {
    const { ExperimentEditor } = require("./ExperimentEditor") as typeof import("./ExperimentEditor");
    const editor = new ExperimentEditor(provider, context as unknown as import("vscode").ExtensionContext);
    provider.experimentEditor = editor;
    _activationDisposables.push(editor);
    context.subscriptions.push(editor);
  }

  // 配置变更监听（与原逻辑一致）
  context.subscriptions.push(vscode.window.onDidChangeWindowState((event: { focused: boolean }) => {
        if (event.focused) void Promise.resolve().then(() => {
          provider.refreshSharedConnectionSettings();
          return provider.remindSharedConnectionSettings();
        }).catch((error) => reportActivationFailure("shared settings refresh", error));
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e: unknown) => {
        void Promise.resolve().then(() => (provider as { handleConfigurationChanged?: (e: unknown) => unknown })?.handleConfigurationChanged?.(e))
          .catch((error) => reportActivationFailure("configuration change", error));
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
        void Promise.resolve().then(() => (provider as { handleWorkspaceFoldersChanged?: () => unknown })?.handleWorkspaceFoldersChanged?.())
          .catch((error) => reportActivationFailure("workspace change", error));
  }));

  // 只有注册完成后才启动原有的后台工作。
  void Promise.resolve().then(() => provider?.startLocalApiServer?.())
    .catch((error) => reportActivationFailure("local API startup", error));
  void Promise.resolve().then(() => provider?.reconcileStalePlanRunOperations?.({ reason: "activation" }))
    .catch((error) => reportActivationFailure("stale operation reconciliation", error));
  void Promise.resolve().then(() => provider?.runActivationOnboarding?.())
    .catch((error) => reportActivationFailure("onboarding", error));
  ownTimeout(context, 8000, () => provider?.checkRemoteAgentVersionAndNotify?.(false));
}

export function deactivate(): Promise<void> {
  if (_deactivationPromise) return _deactivationPromise;
  _activationGeneration += 1;
  const provider = _provider as { dispose?: () => unknown } | undefined;
  _provider = undefined;
  for (const disposable of _activationDisposables.splice(0)) {
    try { disposable.dispose(); } catch (error) { console.error("[Activation] resource cleanup failed", error); }
  }
  _deactivationPromise = (async () => {
    if (!provider?.dispose) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const disposal = Promise.resolve().then(() => provider.dispose?.()).then(() => undefined).catch((error) => {
      console.error("[Activation] provider disposal failed", error);
    });
    await Promise.race([
      disposal,
      new Promise<void>((resolve) => { timeout = setTimeout(() => {
        console.error("[Activation] provider disposal exceeded 5 seconds; VS Code shutdown will continue.");
        resolve();
      }, 5000); }),
    ]);
    if (timeout) clearTimeout(timeout);
  })();
  return _deactivationPromise;
}

export function getProvider(): unknown { return _provider; }
