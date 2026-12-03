import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { atomicWriteText } from "../state/StateStore";
import { ensureProjectSnapshotMigrated, projectStateFile, projectStateId } from "./ProjectStatePaths";

export type SyncHold = { endpointId: string; deletedAt: string; directory: boolean; codeOwned?: boolean; status?: "pending" | "resolved"; sha256?: string; fileHashes?: Record<string, string>; scopeMode?: "locations"; scopedEndpoints?: string[] };
export type SyncHolds = Record<string, SyncHold>;

export function safeSyncPath(relative: string): string {
  const value = String(relative || "").replace(/\\/g, "/");
  if (!value || value.startsWith("/") || /^[a-z]:/i.test(value) || value.split("/").some((part) => !part || part === "." || part === ".."))
    throw new Error(`同步路径不安全：${relative}`);
  return value;
}

export function holdAppliesToEndpoint(row: SyncHold, endpoint?: string): boolean {
  const broad = row.status !== "resolved" && row.scopeMode !== "locations";
  return broad || !!endpoint && (row.scopedEndpoints || []).includes(endpoint);
}

export function isSyncHeld(relative: string, holds: SyncHolds, endpoint?: string): boolean {
  return Object.entries(holds).some(([held, row]) => holdAppliesToEndpoint(row, endpoint) && (relative === held || row.directory && relative.startsWith(`${held}/`)));
}

/** Add only the endpoint about to cross a reviewed write boundary; legacy holds stay broad. */
export function addLocationHold(holds: SyncHolds, relative: string, endpoint: string, codeOwned: boolean): boolean {
  const current = holds[relative];
  if (current && current.status !== "resolved" && current.scopeMode !== "locations") return false;
  if (current?.scopedEndpoints?.includes(endpoint)) return false;
  holds[relative] = current ? { ...current, scopedEndpoints: [...(current.scopedEndpoints || []), endpoint] }
    : { endpointId: "locations", scopeMode: "locations", scopedEndpoints: [endpoint], deletedAt: new Date().toISOString(), directory: false, codeOwned };
  return true;
}

export function removeAddedLocationHold(holds: SyncHolds, relative: string, endpoint: string): void {
  const row = holds[relative];
  if (!row?.scopedEndpoints?.includes(endpoint)) return;
  const remaining = row.scopedEndpoints.filter(id => id !== endpoint);
  if (remaining.length) row.scopedEndpoints = remaining;
  else if (row.scopeMode === "locations") delete holds[relative];
  else delete row.scopedEndpoints;
}

/** Preserve holds for locations not included in a confirmed synchronization. */
export function recordResolvedSync(holds: SyncHolds, relative: string, resolved: SyncHold, destinationIds: string[]): void {
  let exact: string[] = [];
  for (const [held, row] of Object.entries(holds)) {
    if (held !== relative && !(resolved.directory && held.startsWith(`${relative}/`))) continue;
    const remaining = (row.scopedEndpoints || []).filter(id => !destinationIds.includes(id));
    if (held === relative) { exact = remaining; delete holds[held]; }
    else if (remaining.length) holds[held] = { ...row, scopedEndpoints: remaining };
    else delete holds[held];
  }
  holds[relative] = { ...resolved, ...(exact.length ? { scopedEndpoints: exact } : {}) };
}

export function chosenSyncHash(relative: string, holds: SyncHolds): string | undefined {
  const exact = holds[relative];
  if (exact?.status === "resolved" && !exact.directory) return exact.sha256;
  for (const [held, row] of Object.entries(holds))
    if (row.status === "resolved" && row.directory && relative.startsWith(`${held}/`)) return row.fileHashes?.[relative];
  return undefined;
}

export function filterHeldFiles<T>(files: Record<string, T>, holds: SyncHolds): Record<string, T> {
  return Object.fromEntries(Object.entries(files).filter(([relative]) => !isSyncHeld(relative, holds)));
}

/** r17-A: holds live inside the CONSUMED project; storageRoot only locates the known legacy
 * snapshot for one read-only migration. A corrupt legacy file keeps its original error
 * semantics via "invalid-legacy" — it is never silently replaced by an empty holds set. */
export function syncHoldsStoragePath(storageRoot: string, projectRoot: string): string {
  return projectStateFile(projectRoot, "simple-experiment", "sync-holds", `${projectStateId(projectRoot)}.json`);
}

export function legacySyncHoldsStoragePath(storageRoot: string, projectRoot: string): string {
  const resolved = path.resolve(projectRoot);
  const id = crypto.createHash("sha256").update(process.platform === "win32" ? resolved.toLowerCase() : resolved).digest("hex");
  return path.join(storageRoot, "sync-holds", `${id}.json`);
}

function validSyncHoldsShape(value: unknown): boolean {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function loadSyncHolds(storageRoot: string, projectRoot: string, options: { readOnly?: boolean } = {}): Promise<SyncHolds> {
  const file = syncHoldsStoragePath(storageRoot, projectRoot);
  const legacy = legacySyncHoldsStoragePath(storageRoot, projectRoot);
  const migration = options.readOnly ? undefined : await ensureProjectSnapshotMigrated(projectRoot, legacy, file, validSyncHoldsShape);
  const content = await fs.readFile(file, "utf8").catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    if (options.readOnly) return fs.readFile(legacy, "utf8").catch((legacyError: NodeJS.ErrnoException) => {
      if (legacyError.code === "ENOENT") return "{}";
      throw legacyError;
    });
    return migration === "invalid-legacy" ? undefined : "{}";
  });
  if (content === undefined) throw new Error("同步暂停记录格式无效。");
  const value = JSON.parse(content);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("同步暂停记录格式无效。");
  for (const [relative, row] of Object.entries(value)) {
    safeSyncPath(relative);
    if (!row || typeof row !== "object" || typeof (row as SyncHold).endpointId !== "string") throw new Error("同步暂停记录条目无效。");
    const item = row as SyncHold;
    if (item.scopeMode !== undefined && item.scopeMode !== "locations" || item.scopedEndpoints !== undefined && (!Array.isArray(item.scopedEndpoints) || item.scopedEndpoints.some(id => typeof id !== "string" || !id) || new Set(item.scopedEndpoints).size !== item.scopedEndpoints.length) || item.scopeMode === "locations" && !item.scopedEndpoints?.length)
      throw new Error("同步暂停位置记录无效。");
    if (item.status === "resolved" && (item.directory ? !item.fileHashes || typeof item.fileHashes !== "object" : !/^[a-f0-9]{64}$/i.test(item.sha256 || "")))
      throw new Error("同步保留版本记录无效。");
    for (const [file, hash] of Object.entries(item.fileHashes || {})) if (!safeSyncPath(file) || !/^[a-f0-9]{64}$/i.test(hash)) throw new Error("同步保留目录记录无效。");
  }
  return value;
}

export async function saveSyncHolds(storageRoot: string, projectRoot: string, holds: SyncHolds): Promise<void> {
  const file = syncHoldsStoragePath(storageRoot, projectRoot);
  await atomicWriteText(file, JSON.stringify(holds, null, 2) + "\n");
}

function psLiteral(value: string): string { return `'${value.replace(/'/g, "''")}'`; }

function checkLocalDeleteTarget(root: string, relative: string): void {
  safeSyncPath(relative);
  if (relative.replace(/\\/g, "/").split("/").some(part => [".git", "clean_dir"].includes(part.toLowerCase())))
    throw new Error(`PROTECTED_PATH：仓库元数据或归档区不可作为独立删除目标；阻拦路径：${path.resolve(root, ...relative.replace(/\\/g, "/").split("/"))}`);
}

export function localDeleteScript(root: string, relative: string, expected?: { type: "file" | "directory"; size: string; modifiedTicks: string }): string {
  checkLocalDeleteTarget(root, relative);
  if (expected?.type !== "file") throw new Error("本机目录或未知类型尚未接入完整安全检查，请使用受管双确认清理；未删除任何内容。");
  const full = path.resolve(root, ...relative.split("/"));
  const parent = path.dirname(full);
  const leaf = `./${path.basename(full)}`;
  if (path.relative(root, full).startsWith("..") || full === path.resolve(root)) throw new Error("删除目标超出项目根目录。");
  const identity = expected
    ? `$item=Get-Item -LiteralPath ${psLiteral(leaf)} -ErrorAction Stop; if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'TARGET_CHANGED' }; if ($item -isnot [IO.FileInfo]) { throw 'TARGET_CHANGED' }; if ([string]$item.LastWriteTimeUtc.Ticks -ne ${psLiteral(expected.modifiedTicks)} -or $item.Length -ne ${psLiteral(expected.size)}) { throw 'TARGET_CHANGED' }; `
    : "";
  return `$ErrorActionPreference = 'Stop'; try { Set-Location -LiteralPath ${psLiteral(parent)}; $cwd=[IO.Path]::GetFullPath((Get-Location).ProviderPath).TrimEnd('\\'); if (-not [string]::Equals($cwd, ${psLiteral(parent)}, [StringComparison]::OrdinalIgnoreCase)) { throw 'PARENT_CD_FAILED' } } catch { [Console]::Error.WriteLine('PARENT_CD_FAILED'); exit 75 }; ${identity}Remove-Item -LiteralPath ${psLiteral(leaf)} -ErrorAction Stop`;
}

export async function deleteLocalSyncPath(root: string, relative: string): Promise<string> {
  checkLocalDeleteTarget(root, relative);
  const full = path.resolve(root, ...relative.split("/"));
  const rootStat = await fs.lstat(root).catch((error: NodeJS.ErrnoException) => { throw new Error(`PARENT_CD_FAILED：无法核验项目根目录：${error.message}`); });
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error("PARENT_CD_FAILED：项目根目录不是普通目录；禁止删除。");
  const rootReal = await fs.realpath(root);
  const relativeParent = path.relative(root, path.dirname(full));
  let checkedParent = rootReal;
  for (const part of relativeParent.split(path.sep).filter(Boolean)) {
    checkedParent = path.join(checkedParent, part);
    const component = await fs.lstat(checkedParent).catch((error: NodeJS.ErrnoException) => { throw new Error(`PARENT_CD_FAILED：无法核验父目录 ${checkedParent}：${error.message}`); });
    if (!component.isDirectory() || component.isSymbolicLink() || component.dev !== rootStat.dev)
      throw new Error(`PARENT_CD_FAILED：父目录不是项目内普通目录：${checkedParent}`);
  }
  const parentReal = await fs.realpath(path.dirname(full)).catch((error: NodeJS.ErrnoException) => { throw new Error(`PARENT_CD_FAILED：无法进入父目录 ${path.dirname(full)}：${error.message}`); });
  if (parentReal !== checkedParent) throw new Error(`PARENT_CD_FAILED：物理父目录发生变化：${parentReal}`);
  const within = path.relative(rootReal, parentReal);
  if (within === ".." || within.startsWith(`..${path.sep}`) || path.isAbsolute(within)) throw new Error("删除目标超出项目根目录。");
  const target = await fs.lstat(full, { bigint: true });
  const targetType = target.isDirectory() ? "directory" : target.isFile() ? "file" : undefined;
  if (!targetType || target.isSymbolicLink() || (targetType === "file" && target.nlink > 1n)) throw new Error("删除目标不是独占普通文件/目录，或是符号链接；禁止删除。");
  const modifiedTicks = (621355968000000000n + target.mtimeNs / 100n).toString();
  const recheck = await fs.lstat(full, { bigint: true });
  if (recheck.dev !== target.dev || recheck.ino !== target.ino || recheck.size !== target.size || recheck.mtimeMs !== target.mtimeMs
    || recheck.mtimeNs !== target.mtimeNs || recheck.isSymbolicLink() || recheck.isDirectory() !== (targetType === "directory") || (targetType === "file" && recheck.nlink > 1n)) throw new Error("删除目标身份在执行前发生变化；禁止删除。");
  try { await promisify(execFile)("pwsh.exe", ["-NoProfile", "-NonInteractive", "-Command", localDeleteScript(rootReal, relative, { type: targetType, size: target.size.toString(), modifiedTicks })], { cwd: parentReal, windowsHide: true, timeout: 0 }); }
  catch (error) {
    const detail = `${String(error)} ${String((error as NodeJS.ErrnoException & { stderr?: string }).stderr || "")}`;
    if (detail.includes("PARENT_CD_FAILED")) throw new Error(`PARENT_CD_FAILED：无法进入父目录 ${parentReal}；禁止删除。`);
    if (detail.includes("TARGET_CHANGED")) throw new Error(`删除目标身份已变化，未执行删除：${relative}`);
    throw error;
  }
  try { await fs.lstat(full); } catch (error: any) { if (error?.code === "ENOENT") return full; throw error; }
  throw new Error(`删除后目标仍存在：${relative}`);
}
