import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { HostOperationLeaseManager } from "../core/HostOperationLease";

/** POSIX write bits only govern macOS/Linux; Windows st_mode carries no NTFS ACL semantics, so
 * the bit rule is platform-aware (parent r17 返修: a Mac-only permission rule must NEVER reject
 * a Windows project-state write). Real ACL/POSIX enforcement stays platform-native acceptance. */
export function managedWriteBitsAllowed(mode: number, platform: NodeJS.Platform): boolean {
  return platform === "win32" || (mode & 0o022) === 0;
}

/**
 * r17-A single source for plugin-managed per-project paths. The anchor is ALWAYS the
 * verified runtime project root of the project being consumed — never the extension
 * install directory, process cwd, or a shared AppData folder — so two open projects
 * derive disjoint directories and cleanup of one cannot touch the other.
 */
export type ManagedPlugin = "simple-experiment" | "simple-sftp";

export function projectManagedRoot(projectRoot: string): string {
  // An empty root NEVER falls back to cwd or any shared folder — derivation fails closed.
  if (!String(projectRoot || "").trim()) throw Error("缺少有效项目根，未推导项目路径。");
  // r17 返修#1: consumed-project roots are runtime-absolute. A RELATIVE root would let the same
  // logical project derive different trees from different cwds, breaking per-project isolation
  // (清理A触不到B). Only the legacy identity algorithm below keeps path.resolve semantics.
  if (!path.isAbsolute(projectRoot)) throw Error("项目根必须是运行时已解析的绝对路径，未推导项目路径。");
  return path.join(projectRoot, "simple_cluster");
}

function managedSubdir(projectRoot: string, bucket: string, plugin: ManagedPlugin): string {
  return path.join(projectManagedRoot(projectRoot), bucket, plugin);
}

export function projectStateDir(projectRoot: string, plugin: ManagedPlugin): string {
  return managedSubdir(projectRoot, "state", plugin);
}

export function projectCacheDir(projectRoot: string, plugin: ManagedPlugin): string {
  return managedSubdir(projectRoot, "cache", plugin);
}

export function projectLogsDir(projectRoot: string, plugin: ManagedPlugin): string {
  return managedSubdir(projectRoot, "logs", plugin);
}

export function projectTmpDir(projectRoot: string, plugin: ManagedPlugin): string {
  return managedSubdir(projectRoot, "tmp", plugin);
}

export function projectLocksDir(projectRoot: string, plugin: ManagedPlugin): string {
  return managedSubdir(projectRoot, "locks", plugin);
}

/** Every plugin-managed subtree for one project; consumed by the machine-state guard so
 * these paths never enter code-sync scopes as ordinary local differences. */
export function projectManagedDirs(projectRoot: string): string[] {
  // Empty/relative roots stay neutral for the machine-state guard (it never guesses a cwd), and
  // an absolute-but-invalid root is impossible here: derivation shares the same root contract.
  if (!String(projectRoot || "").trim() || !path.isAbsolute(projectRoot)) return [];
  const plugins: ManagedPlugin[] = ["simple-experiment", "simple-sftp"];
  const dirs: string[] = [];
  for (const plugin of plugins) dirs.push(projectStateDir(projectRoot, plugin), projectCacheDir(projectRoot, plugin),
    projectLogsDir(projectRoot, plugin), projectTmpDir(projectRoot, plugin), projectLocksDir(projectRoot, plugin));
  return dirs;
}

export function projectStateFile(projectRoot: string, plugin: ManagedPlugin, group: string, fileName: string): string {
  return path.join(projectStateDir(projectRoot, plugin), group, fileName);
}

/** Same identity derivation the legacy globalStorage layout used (win32 case-folded). */
export function projectStateId(projectRoot: string): string {
  const resolved = path.resolve(projectRoot);
  return crypto.createHash("sha256")
    .update(process.platform === "win32" ? resolved.toLowerCase() : resolved).digest("hex");
}

/** r17 返修#2: every managed segment under the project root must be a REAL directory created
 * level by level — never a recursive mkdir through a symlink/junction. A linked managed tree
 * would write THIS project's facts into another project (cross-root), which the per-project
 * cleanup-isolation contract refuses outright. Managed segments also reject group/other write
 * bits (any group member could swap a subtree for a link between checks) — on POSIX only;
 * Windows st_mode does not carry ACL semantics, so the bit rule is platform-aware there. */
async function ensureRealManagedDirectory(dir: string): Promise<void> {
  try { await fs.mkdir(dir, { mode: 0o700 }); }
  catch (error: any) { if (error?.code !== "EEXIST") throw error; }
  const stat = await fs.lstat(dir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error("项目受管目录不得为链接或非目录：" + dir);
  if (!managedWriteBitsAllowed(stat.mode, process.platform)) throw Error("项目受管目录允许组/其他用户写入：" + dir);
}
export async function ensureProjectManagedDirectory(projectRoot: string, targetDir: string): Promise<void> {
  const managedRoot = projectManagedRoot(projectRoot);
  const relative = path.relative(managedRoot, targetDir);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw Error("迁移目标不在项目受管子树内。");
  let current = managedRoot;
  await ensureRealManagedDirectory(current);
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part);
    await ensureRealManagedDirectory(current);
  }
}
/** r18#5: recomputable per-project caches (code manifest / scope hash) now live INSIDE the
 * consumed project's cache bucket. Their writers pass through this guard: a cache file derived
 * from this project's managed tree gets the same segment-by-segment link/write-bit protection as
 * every other managed write (a symlinked simple_cluster fails closed); a cache path outside this
 * project's managed tree (legacy fixture, arbitrary temp root) is not a project-managed write
 * and keeps its original behavior — it is never silently rewritten into another location. */
export async function ensureProjectManagedCacheFileDirectory(projectRoot: string, cacheFile: string): Promise<void> {
  const managedRoot = projectManagedRoot(projectRoot);
  if (!path.isAbsolute(cacheFile) || !cacheFile.startsWith(managedRoot + path.sep)) return;
  await ensureProjectManagedDirectory(projectRoot, path.dirname(cacheFile));
}
/** Byte-exact one-time copy of whitelisted record files from a KNOWN legacy directory.
 * No business parsing: each copied file keeps its original bytes so the reader keeps its
 * own corrupt-state error semantics. Per-file hard-link publish makes two windows migrating
 * concurrently unable to clobber each other; files already at the target win.
 * One completion marker binds each directory group. Each publication rechecks
 * it under the same short cross-process lease used by marker-scoped consumers. */
export async function ensureProjectDirectorySnapshotsMigrated(projectRoot: string, legacyDir: string, targetDir: string,
  fileNamePattern: RegExp, markerFile?: string, onFilePublished?: (name: string) => Promise<void>): Promise<void> {
  if (!markerFile) return await migrateDirectorySnapshotOnce(projectRoot, legacyDir, targetDir, fileNamePattern, onFilePublished);
  await ensureProjectManagedDirectory(projectRoot, path.dirname(markerFile));
  const finished = await withProjectStateMigrationLease(projectRoot, markerFile, "project-state-migrate", "检查项目旧快照迁移", () => markerExists(markerFile));
  if (finished) return;
  await migrateDirectorySnapshotOnce(projectRoot, legacyDir, targetDir, fileNamePattern, onFilePublished, markerFile);
  await withProjectStateMigrationLease(projectRoot, markerFile, "project-state-migrate", "完成项目旧快照迁移", async () => {
    if (!await markerExists(markerFile)) await publishMigrationMarker(markerFile);
  });
}
/** All marker-scoped operations use one canonical, strict file transaction. */
export async function withProjectStateMigrationLease<T>(projectRoot: string, markerFile: string,
  actionType: string, actionLabel: string, work: () => Promise<T>): Promise<T> {
  const physicalRoot = await fs.realpath(projectRoot);
  const parent = await fs.realpath(path.dirname(markerFile));
  const physicalMarker = path.join(parent, path.basename(markerFile));
  const normalize = (value: string) => process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  const container = path.join(parent, ".ledger-leases");
  try { await fs.mkdir(container, { mode: 0o700 }); }
  catch (error: any) { if (error?.code !== "EEXIST") throw error; }
  const info = await fs.lstat(container);
  if (!info.isDirectory() || info.isSymbolicLink() || normalize(await fs.realpath(container)) !== normalize(container))
    throw Error("项目迁移租约目录身份未核实。");
  const leasePath = path.join(container, process.platform === "win32" ? path.basename(physicalMarker).toLowerCase() : path.basename(physicalMarker));
  return await new HostOperationLeaseManager({ leasePath }).run({
    pluginId: "simple-local.simple-experiment",
    workspaceUri: String(physicalRoot), hostProjectPath: physicalRoot,
    actionType, actionLabel, strictLedger: true,
    resources: [{ server: "project-migration", project: physicalRoot, target: physicalMarker, targetType: "file" }],
  }, work);
}
async function markerExists(markerFile: string): Promise<boolean> {
  try {
    const info = await fs.lstat(markerFile);
    if (info.isSymbolicLink() || !info.isFile()) throw Error("项目迁移标记不是普通文件。");
    return true;
  }
  catch (error: any) { if (error?.code === "ENOENT") return false; throw error; }
}
/** Release one migrated record ONLY inside the same marker scope and only when the completion
 * fact exists; a missing marker means an import may still run — refuse, never guess. */
export async function releaseMigratedProjectSnapshotRecord(projectRoot: string, markerFile: string, recordFile: string):
  Promise<"released" | "not-found" | "pending-migration"> {
  await ensureProjectManagedDirectory(projectRoot, path.dirname(markerFile));
  return await withProjectStateMigrationLease(projectRoot, markerFile, "project-state-release", "释放已迁移的项目记录", async () => {
    if (!await markerExists(markerFile)) return "pending-migration";
    try { await fs.rm(recordFile); return "released"; }
    catch (error: any) { if (error?.code === "ENOENT") return "not-found"; throw error; }
  });
}
async function migrateDirectorySnapshotOnce(projectRoot: string, legacyDir: string, targetDir: string,
  fileNamePattern: RegExp, onFilePublished?: (name: string) => Promise<void>, markerFile?: string): Promise<void> {
  let names: string[];
  try {
    names = await fs.readdir(legacyDir);
  } catch (error: any) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  await ensureProjectManagedDirectory(projectRoot, targetDir);
  for (const name of names.filter(entry => fileNamePattern.test(entry))) {
    const temp = path.join(targetDir, `.migrating-${process.pid}-${Math.random().toString(36).slice(2, 10)}.tmp`);
    // COPYFILE_EXCL: never reuse a surviving temp of any kind (own or foreign).
    await fs.copyFile(path.join(legacyDir, name), temp, fs.constants.COPYFILE_EXCL);
    const publish = async () => {
      if (markerFile && await markerExists(markerFile)) return false;
      try { await fs.link(temp, path.join(targetDir, name)); }
      catch (error: any) { if (error?.code !== "EEXIST") throw error; }
      return true;
    };
    const attempted = markerFile ? await withProjectStateMigrationLease(projectRoot, markerFile,
      "project-state-migrate", "发布项目旧快照记录", publish) : await publish();
    if (!attempted) return;
    if (onFilePublished) await onFilePublished(name);
  }
}
async function publishMigrationMarker(markerFile?: string): Promise<void> {
  if (!markerFile) return;
  try {
    await fs.writeFile(markerFile, JSON.stringify({ schemaVersion: 1, migratedAt: new Date().toISOString() }) + "\n", { flag: "wx", encoding: "utf8" });
  } catch (error: any) {
    if (error?.code !== "EEXIST") throw error; // another window finished the same one-time import
  }
}

export type SnapshotMigrationStatus = "migrated" | "absent" | "present" | "invalid-legacy";

/**
 * One-time, race-safe copy of a KNOWN legacy snapshot into the project location.
 * - New file present (even mid-write elsewhere): never overwrite; the new value wins.
 * - Legacy missing: absent. Legacy unreadable as JSON: invalid-legacy is REPORTED so the
 *   caller keeps the original corrupt-state error semantics instead of a silent empty.
 * - Atomic publish without truncation: content lands in a same-directory temp file and is
 *   hard-linked onto the target; link() fails with EEXIST when another window published
 *   first, so two windows migrating at once cannot clobber each other.
 * The legacy file is only ever read; it is never modified, truncated, or deleted.
 */
export async function ensureProjectSnapshotMigrated(projectRoot: string, legacyFile: string, targetFile: string,
  validate?: (value: unknown) => boolean): Promise<SnapshotMigrationStatus> {
  try {
    await fs.lstat(targetFile);
    return "present";
  } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
  }
  let text: string;
  try {
    text = await fs.readFile(legacyFile, "utf8");
  } catch (error: any) {
    if (error?.code === "ENOENT") return "absent";
    throw error;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return "invalid-legacy";
  }
  if (validate && !validate(value)) return "invalid-legacy";
  await ensureProjectManagedDirectory(projectRoot, path.dirname(targetFile));
  const temp = path.join(path.dirname(targetFile), `.migrating-${process.pid}-${Math.random().toString(36).slice(2, 10)}.json`);
  await fs.writeFile(temp, text, { flag: "wx", encoding: "utf8" }); // never reuse a surviving temp
  try {
    await fs.link(temp, targetFile);
  } catch (error: any) {
    if (error?.code === "EEXIST") return "present";
    throw error;
  }
  return "migrated";
}

/** Temp names for plugin-owned in-flight files; deletion is only ever attempted on paths
 * THIS call built (unique random suffix, exact directory), never on a scan result. */
export function projectTempName(prefix: string): string {
  return `${prefix}-${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Best-effort release of ONE path this operation created. Ownership (that we created
 * this exact path) is the caller's precondition; anything else must not call this. */
export async function releaseProjectTempPath(exactPath: string): Promise<void> {
  await fs.rm(exactPath, { force: true });
}
