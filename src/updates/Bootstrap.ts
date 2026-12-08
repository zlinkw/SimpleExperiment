import { ComponentUpdate, PluginUpdatePlan, planPairedUpdates, componentUpdateForInstalledVersion,
  EXPERIMENT_EXTENSION_ID, SFTP_EXTENSION_ID, EXPERIMENT_UPDATE_REPO, SFTP_UPDATE_REPO, normalizeReleaseVersion, compareSemanticVersions } from "../features/ExtensionUpdates";
import { ReleaseClient, RateLimitedError, assertUpdateUrl } from "./ReleaseClient";
import { PackageStore } from "./VerifiedPackage";
import { UpdateGate } from "./UpdateGate";
import { UpdateJournal, UpdateTransaction, TRANSACTION_KEY } from "./UpdateTransaction";
import * as path from "node:path";
import * as fs from "node:fs";
import { defaultHostOperationLeasePath } from "../core/HostOperationLease";

export const CHECK_COMMAND = "simpleExperiment.checkPluginUpdates";
export const INSTALL_COMMAND = "simpleExperiment.installPluginUpdates";
const STATUS_KEY = "simpleExperiment.pluginUpdateStatus";
const RETRY_KEY = "simpleExperiment.pluginWebUpdateRetryAt";
let service: ReturnType<typeof registerUpdater> | undefined;
let status: PluginUpdatePlan = { status: "unknown", message: "尚未检查配套更新。", checkedAt: "" };
let business: any;
export function getUpdater() { return service; }
export function getUpdateStatus() { return structuredClone(status); }
export function assertBusinessAllowed(): void {
  if (service?.blocked) throw new Error("配套插件正在更新或等待补装/重载，暂不接受新的本机业务操作；远端训练保持运行。");
  try {
    const file = defaultHostOperationLeasePath(), stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 65536) throw new Error("本机更新租约身份无效。");
    const row = JSON.parse(fs.readFileSync(file, "utf8"));
    if (row.actionType === "paired-plugin-update" && Date.parse(row.expiresAt) > Date.now()) throw new Error("另一窗口正在配套更新；暂不接受新的本机业务操作。");
  } catch (error: any) { if (error.code !== "ENOENT") throw error; }
}

export function validateUpdateComponents(components: ComponentUpdate[]): void {
  const ids = [SFTP_EXTENSION_ID, EXPERIMENT_EXTENSION_ID], repos = [SFTP_UPDATE_REPO, EXPERIMENT_UPDATE_REPO];
  if (!Array.isArray(components) || components.length !== 2) throw new Error("配套更新记录无效。");
  for (let i = 0; i < 2; i++) {
    const c = components[i], a = c?.vsix;
    if (c?.id !== ids[i] || c.repo !== repos[i] || !c.latestVersion || normalizeReleaseVersion(c.latestVersion) !== c.latestVersion || !a || !Number.isSafeInteger(a.size) || a.size < 22 || a.size > 128 * 1024 * 1024
      || !/^sha256:[a-f0-9]{64}$/i.test(a.digest || "")) throw new Error("配套更新记录的身份、大小或 SHA-256 无效。");
    assertUpdateUrl(a.url, c.repo);
    componentUpdateForInstalledVersion(c, "0.0.0");
  }
}

/** Independent update entry: no project, tunnel or business panel is needed. */
export function registerUpdater(context: any, vscode: any, client?: ReleaseClient, options: any = {}) {
  const current = (id: string) => String(vscode.extensions.getExtension(id)?.packageJSON?.version || "0.0.0");
  // Keep proven web rate limits across reloads; the client awaits the async save.
  const retryStore = {
    load: async () => Number(context.globalState.get(RETRY_KEY, 0)) || 0,
    save: async (at: number) => { await context.globalState.update(RETRY_KEY, at); },
  };
  const releaseClient = client || new ReleaseClient(fetch, Date.now, retryStore);
  const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 20);
  status = { status: "unknown", message: "尚未检查配套更新。", checkedAt: "" };
  bar.command = CHECK_COMMAND; bar.text = "$(cloud-download) 配套更新：未检查"; bar.tooltip = status.message; bar.show();
  const initialJournal: UpdateJournal | undefined = context.globalState.get(TRANSACTION_KEY);
  let blocked = Boolean(initialJournal && (initialJournal.installationRequested || initialJournal.completed?.length || ["installing", "reload_required"].includes(initialJournal.status)));
  let gateActive = false, disposed = false, lastPlan: PluginUpdatePlan | undefined;
  let checking: Promise<PluginUpdatePlan> | undefined, installing: Promise<any> | undefined, installAfterCheck = false;
  const notices = new Set<string>();
  const gate = options.gate || new UpdateGate();
  const store = options.store || new PackageStore(path.join(context.globalStorageUri.fsPath, "updates", "verified"), releaseClient, vscode.version);
  async function acquireGate() {
    if (compareSemanticVersions(current(SFTP_EXTENSION_ID), "0.2.69") < 0) throw new Error("配套更新需要 SimpleSFTP 0.2.69 的传输等待协议；请先安装配套包并重载，不能中断旧版传输。");
    await gate.begin(context.globalStorageUri.fsPath); gateActive = true; blocked = true;
  }
  async function publish(value: PluginUpdatePlan) {
    if (disposed) return;
    status = structuredClone(value);
    bar.text = `$(cloud-download) 配套更新：${({ unknown: "未检查", checking: "检查中", up_to_date: "已是最新", update_available: "可更新", installing: "更新中", reload_required: "需重载", error: "失败" })[value.status]}`;
    bar.tooltip = value.message;
    await context.globalState.update(STATUS_KEY, status);
    try { require.cache[require.resolve("../extension/Activation")]?.exports.getProvider()?.postState?.(); } catch { /* Do not load business to report an update. */ }
  }
  function planForJournal(journal: UpdateJournal): PluginUpdatePlan {
    validateUpdateComponents(journal.components);
    return planPairedUpdates(componentUpdateForInstalledVersion(journal.components[1], current(EXPERIMENT_EXTENSION_ID)),
      componentUpdateForInstalledVersion(journal.components[0], current(SFTP_EXTENSION_ID)));
  }
  async function reconcileInitialJournal() {
    if (!initialJournal || !["failed", "installing", "reload_required"].includes(initialJournal.status)) return;
    try {
      const frozen = planForJournal(initialJournal);
      if (frozen.status === "update_available") {
        await publish({ ...status, message: "上次配套更新未完成；请手动检查并补装原批次。" });
        return;
      }
      await context.globalState.update(TRANSACTION_KEY, undefined);
      blocked = false;
      await publish({ ...status, message: "上次配套更新已完成；尚未检查新的更新。" });
    } catch (error: any) {
      await publish({ ...status, status: "error", message: `更新记录核对失败：${error.message}` });
    }
  }
  const initialization = reconcileInitialJournal();
  const transaction = new UpdateTransaction({
    readJournal: () => context.globalState.get(TRANSACTION_KEY),
    saveJournal: async (value: UpdateJournal) => { await context.globalState.update(TRANSACTION_KEY, value); },
    currentVersion: current,
    beginGate: async () => {
      await acquireGate();
      await publish({ ...status, status: "installing", message: "等待本地操作完成；现有传输继续，远端训练保持运行。" });
    },
    waitForTransfers: async signal => gate.wait(signal),
    endGate: async () => { await gate.end(); gateActive = false; blocked = false; },
    prepare: async component => { await publish({ ...status, status: "installing", message: `下载并验证 ${component.label} ${component.latestVersion}。` }); return store.prepare(component); },
    verify: async (file, component) => store.verify(file, component),
    install: async file => { await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(file)); },
    reload: async () => { await publish({ ...status, status: "reload_required", message: "配套更新已安装，需要重载窗口生效。" }); await vscode.commands.executeCommand("workbench.action.reloadWindow"); },
  });
  async function checkCore(manual: boolean, fromInstall = false): Promise<PluginUpdatePlan> {
    if (installing && !fromInstall) return status;
    await initialization;
    await publish({ ...status, status: "checking", message: "正在检查 Windows 配套插件公开稳定 Release。" });
    try {
      const journal: UpdateJournal | undefined = context.globalState.get(TRANSACTION_KEY);
      if (journal && ["failed", "installing", "reload_required"].includes(journal.status)) {
        const frozen = planForJournal(journal);
        if (frozen.status === "update_available") {
          lastPlan = frozen;
          if (journal.installationRequested || journal.completed.length || journal.status !== "failed") await acquireGate();
          await publish({ ...frozen, message: "上次配套更新未完成；点击安装补齐原批次，随后重载。" });
          return status;
        }
        if (gateActive) { await publish({ ...frozen, status: "reload_required", message: "更新组件已安装，请重载窗口后继续。" }); return status; }
        // A new Extension Host sees the installed disk versions after reload.
        await context.globalState.update(TRANSACTION_KEY, undefined);
        blocked = false;
      }
      lastPlan = await releaseClient.check(current, manual); await publish(lastPlan);
      const key = `simpleExperiment.update.notified.${lastPlan.sftp?.latestVersion}:${lastPlan.experiment?.latestVersion}`;
      const firstNotice = !notices.has(key) && !context.globalState.get(key, false);
      if (!fromInstall && lastPlan.status === "update_available" && (firstNotice || manual)) {
        if (firstNotice) { notices.add(key); await context.globalState.update(key, true); }
        const reviewedPlan = lastPlan;
        const choice = await vscode.window.showInformationMessage(reviewedPlan.message, "查看更新");
        if (choice === "查看更新") {
          const detail = [reviewedPlan.experiment, reviewedPlan.sftp].map(component => component
            ? `${component.label} ${component.currentVersion} → ${component.latestVersion}\n来源：${component.releaseUrl || component.repo}\nSHA256：${component.vsix?.digest?.replace(/^sha256:/i, "") || "未提供"}`
            : "更新组件信息不可用。").join("\n\n");
          const next = await vscode.window.showInformationMessage("配套更新详情", { modal: true, detail }, "继续到安装确认", "关闭");
          if (next === "继续到安装确认") installAfterCheck = true;
        }
      } else if (manual && !fromInstall) void vscode.window.showInformationMessage(lastPlan.message);
      return status;
    } catch (error: any) {
      if (error instanceof RateLimitedError) {
        // A proven quota window is a deferral, not a check failure. Publish the existing
        // unknown state with an explicit deferred message (never leave the API/panel/
        // globalState stuck on "checking", never relabel stale data as latest).
        const when = new Date(error.retryAt).toLocaleString();
        const deferred = `GitHub 限流中；请在 ${when} 后手动检查更新；此前的检查结果不能视为最新。`;
        await publish({ ...status, status: "unknown", message: deferred });
        bar.text = "$(cloud) 配套更新：限流中";
        bar.tooltip = deferred;
        if (manual) void vscode.window.showWarningMessage(deferred);
        return status;
      }
      await publish({ ...status, status: "error", message: `检查失败：${error.message}` });
      if (manual) void vscode.window.showErrorMessage(status.message);
      throw error;
    }
  }
  function startCheck(manual: boolean, fromInstall: boolean): Promise<PluginUpdatePlan> {
    if (checking) return checking;
    checking = checkCore(manual, fromInstall).finally(() => { checking = undefined; });
    void checking.then(() => {
      if (installAfterCheck) {
        installAfterCheck = false;
        void install().catch(error => vscode.window.showErrorMessage(`更新失败：${error.message}`));
      }
    }, () => { installAfterCheck = false; });
    return checking;
  }
  function check(manual = false): Promise<PluginUpdatePlan> { return startCheck(manual, false); }
  const clock = options.clock || { now: () => Date.now(), setTimeout, clearTimeout };
  let noonTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleNoon() {
    const now = new Date(clock.now()), next = new Date(now);
    next.setHours(12, 0, 0, 0);
    if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
    noonTimer = clock.setTimeout(() => {
      if (disposed) return;
      const currentTime = new Date(clock.now());
      if (currentTime.getFullYear() === next.getFullYear() && currentTime.getMonth() === next.getMonth()
        && currentTime.getDate() === next.getDate() && currentTime.getHours() === 12 && currentTime.getMinutes() === 0)
        void check(false).catch(() => undefined);
      scheduleNoon();
    }, next.getTime() - now.getTime());
    noonTimer?.unref?.();
  }
  scheduleNoon();
  async function installCore() {
    await initialization;
    if (!lastPlan) await startCheck(true, true);
    const journal: UpdateJournal | undefined = context.globalState.get(TRANSACTION_KEY);
    if (!lastPlan && !(journal && ["failed", "installing", "reload_required"].includes(journal.status))) return status;
    const components = journal && ["failed", "installing", "reload_required"].includes(journal.status) ? journal.components : [lastPlan!.sftp!, lastPlan!.experiment!];
    validateUpdateComponents(components);
    const plan = planPairedUpdates(componentUpdateForInstalledVersion(components[1], current(EXPERIMENT_EXTENSION_ID)), componentUpdateForInstalledVersion(components[0], current(SFTP_EXTENSION_ID)));
    if (plan.status !== "update_available") { await publish(plan); return plan; }
    const detail = components.map(c => `${c.label} ${current(c.id)} → ${c.latestVersion}\n${c.vsix!.url}\nSHA256 ${c.vsix!.digest!.slice(7)}`).join("\n\n");
    const answer = await vscode.window.showWarningMessage(`安装并重载窗口以应用配套插件更新？\n\n${detail}`, { modal: true }, "安装并重载", "取消");
    if (answer !== "安装并重载") return plan;
    const controller = new AbortController();
    try {
      if (vscode.window.withProgress) return await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "配套插件更新", cancellable: true }, async (_: any, cancellation: any) => {
        const subscription = cancellation.onCancellationRequested(() => controller.abort(new Error("用户取消更新；已安装组件需重载核对。")));
        try { return await transaction.install(components, controller.signal); } finally { subscription.dispose(); }
      });
      return await transaction.install(components, controller.signal);
    } catch (error: any) {
      await publish({ ...status, status: "error", message: error.message });
      const answer = await vscode.window.showErrorMessage(error.message, ...(blocked ? ["重载后补装"] : []));
      if (answer === "重载后补装") await vscode.commands.executeCommand("workbench.action.reloadWindow");
      throw error;
    }
  }
  function install(): Promise<any> {
    if (installing) return installing;
    installing = installCore().finally(() => { installing = undefined; }); return installing;
  }
  function disposeTimer() { disposed = true; if (noonTimer !== undefined) clock.clearTimeout(noonTimer); }
  context.subscriptions.push(bar, vscode.commands.registerCommand(CHECK_COMMAND, () => check(true)), vscode.commands.registerCommand(INSTALL_COMMAND, install),
    { dispose: disposeTimer });
  return { check, install, initialize: () => initialization, dispose: () => { disposeTimer(); return gate.end(); }, get blocked() { return blocked; } };
}

export async function activateWithBusiness(context: any, vscode: any, loadBusiness: () => any, client?: ReleaseClient, options?: any): Promise<any> {
  service = registerUpdater(context, vscode, client, options);
  await service.initialize();
  try { business = loadBusiness(); return await business.activate(context); }
  catch (error: any) { void vscode.window.showErrorMessage(`业务面板启动失败，独立更新命令仍可用：${error.message}`); }
}
export async function activate(context: any): Promise<any> { return activateWithBusiness(context, require("vscode"), () => require("../extension")); }
export async function deactivate(): Promise<void> { try { await business?.deactivate?.(); } finally { await service?.dispose(); service = undefined; } }
