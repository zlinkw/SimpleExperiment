"use strict";
/**
 * Activation - 新的 activate 入口，使用 ServiceFactory 组装，<150 行
 * 搬运自 src/extension.ts activate / activateExtension / deactivate，保持兼容门面可运行
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.activateExtension = activateExtension;
exports.deactivate = deactivate;
exports.getProvider = getProvider;
const ServiceFactory_1 = require("../factories/ServiceFactory");
const ExtensionContext_1 = require("./ExtensionContext");
const ProviderCommands_1 = require("./ProviderCommands");
let _provider;
let _activationDisposables = [];
let _deactivationPromise;
let _activationGeneration = 0;
let _reportedActivationFailures = new Set();
function ownTimeout(context, delayMs, callback) {
    const generation = _activationGeneration;
    let timer = setTimeout(() => {
        timer = undefined;
        if (generation !== _activationGeneration)
            return;
        void Promise.resolve().then(callback).catch((error) => {
            reportActivationFailure("deferred startup task", error);
        });
    }, delayMs);
    const disposable = { dispose: () => { if (timer)
            clearTimeout(timer); timer = undefined; } };
    _activationDisposables.push(disposable);
    context.subscriptions.push(disposable);
}
function reportActivationFailure(stage, error) {
    const message = String(error?.message || error || "未知错误").slice(0, 600);
    const key = `${stage}:${message.slice(0, 180)}`;
    if (_reportedActivationFailures.has(key))
        return;
    _reportedActivationFailures.add(key);
    while (_reportedActivationFailures.size > 16) {
        const oldest = _reportedActivationFailures.values().next().value;
        if (oldest === undefined)
            break;
        _reportedActivationFailures.delete(oldest);
    }
    console.error(`[Activation] ${stage} failed`, error);
    const vscode = tryRequire("vscode");
    void Promise.resolve(vscode?.window?.showErrorMessage?.(`SimpleExperiment 启动失败（${stage}）：${message}`)).catch(() => undefined);
}
function tryRequire(id) {
    try {
        return require(id);
    }
    catch {
        return undefined;
    }
}
async function activate(context) {
    console.log("[Activation] enter", new Date().toISOString(), "process.env.FEATURE_FACTORY_PANEL", process.env.FEATURE_FACTORY_PANEL);
    return activateExtension(context);
}
async function activateExtension(context) {
    _activationGeneration += 1;
    _activationDisposables = [];
    _deactivationPromise = undefined;
    _reportedActivationFailures = new Set();
    console.log("[Activation] enter", new Date().toISOString(), "process.env.FEATURE_FACTORY_PANEL", process.env.FEATURE_FACTORY_PANEL);
    const mod = tryRequire("../config/RenamedExtensionStateMigration");
    await mod?.migrateRenamedExtensionState(context).catch(() => undefined);
    const factoryContext = (0, ExtensionContext_1.toFactoryContext)(context);
    const services = new ServiceFactory_1.DefaultServiceFactory();
    // Provider 仍使用完整的 VS Code context，工厂失败直接交给 Bootstrap 呈现。
    const provider = services.createPanelProvider(context);
    if (!provider || typeof provider.resolveWebviewView !== "function")
        throw new Error("not real provider");
    _provider = provider;
    console.log("[Activation] provider", !!provider, typeof provider?.resolveWebviewView);
    const vscode = require("vscode");
    console.log("[Activation] registerWebviewViewProvider", "simpleExperiment.panel");
    const retainContextWhenHidden = provider.retainPanelContextWhenHidden === true;
    context.subscriptions.push(vscode.window.registerWebviewViewProvider("simpleExperiment.panel", provider, { webviewOptions: { retainContextWhenHidden } }));
    // 注册命令（委托给 CommandFactory）
    (0, ProviderCommands_1.registerProviderCommands)({ factoryContext, commandFactory: services.commands, provider }, context);
    if (typeof vscode.window.createWebviewPanel === "function") {
        const { ExperimentEditor } = require("./ExperimentEditor");
        const editor = new ExperimentEditor(provider, context);
        provider.experimentEditor = editor;
        _activationDisposables.push(editor);
        context.subscriptions.push(editor);
    }
    // 配置变更监听（与原逻辑一致）
    context.subscriptions.push(vscode.window.onDidChangeWindowState((event) => {
        if (event.focused)
            void Promise.resolve().then(() => {
                provider.refreshSharedConnectionSettings();
                return provider.remindSharedConnectionSettings();
            }).catch((error) => reportActivationFailure("shared settings refresh", error));
    }));
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
        void Promise.resolve().then(() => provider?.handleConfigurationChanged?.(e))
            .catch((error) => reportActivationFailure("configuration change", error));
    }));
    context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
        void Promise.resolve().then(() => provider?.handleWorkspaceFoldersChanged?.())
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
function deactivate() {
    if (_deactivationPromise)
        return _deactivationPromise;
    _activationGeneration += 1;
    const provider = _provider;
    _provider = undefined;
    for (const disposable of _activationDisposables.splice(0)) {
        try {
            disposable.dispose();
        }
        catch (error) {
            console.error("[Activation] resource cleanup failed", error);
        }
    }
    _deactivationPromise = (async () => {
        if (!provider?.dispose)
            return;
        let timeout;
        const disposal = Promise.resolve().then(() => provider.dispose?.()).then(() => undefined).catch((error) => {
            console.error("[Activation] provider disposal failed", error);
        });
        await Promise.race([
            disposal,
            new Promise((resolve) => {
                timeout = setTimeout(() => {
                    console.error("[Activation] provider disposal exceeded 5 seconds; VS Code shutdown will continue.");
                    resolve();
                }, 5000);
            }),
        ]);
        if (timeout)
            clearTimeout(timeout);
    })();
    return _deactivationPromise;
}
function getProvider() { return _provider; }
