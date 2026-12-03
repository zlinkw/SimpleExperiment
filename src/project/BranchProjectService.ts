/**
 * src/project/BranchProjectService.ts - verification/registration orchestration for the ancestor +
 * innovation-branch registry (block A). Pure Node: the extension host supplies the dialogs and the
 * user's preview confirmations; this service re-checks reality on every mutation and refuses when
 * the recorded identity drifted, the directory got dirty/diverged for a stop-required operation, or
 * the exact target already exists. It never resets, rebases, stashes, force-updates or deletes.
 *
 * It also exposes the narrow read projections block B/C will consume: registered roots, branch
 * identity with live git state, and (via LocalApiClient instances discovery) live windows per root.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Worker } from "node:worker_threads";
import {
  AncestorProjectRecord,
  BranchProjectFile,
  BranchProjectRecord,
  BranchProjectStore,
  branchProjectFileDigest,
  canonicalComparablePath,
  createBranchPreviewDigest,
  newRecordId,
  sameComparablePath,
} from "./BranchProjectStore";
import {
  AncestorRelation,
  GitIdentity,
  checkBranchNameFree,
  compareAncestorRelation,
  createWorktreeBranch,
  listWorktrees,
  readGitIdentity,
  runGitCommand,
} from "./GitIdentityProbe";

export interface AncestorVerification {
  record: AncestorProjectRecord;
  /** Live git read at verification time; toplevel "" means unavailable right now. */
  git: { toplevel: string; commonDir: string; branch: string; detached: boolean; headCommit: string; dirty: boolean; remotes: Array<{ name: string; url: string }> };
  /** "verified" | "missing" | "not-a-repository" | "identity-drift" | "dirty" | "detached" | "error". */
  state: string;
  /** Target branch drifted away or HEAD moved off the recorded branch/detached. */
  errors: string[];
  verifiedAt: string;
}

export interface BranchVerification {
  record: BranchProjectRecord;
  git: { toplevel: string; commonDir: string; branch: string; detached: boolean; headCommit: string; dirty: boolean; remotes: Array<{ name: string; url: string }> };
  /** "verified" | "missing" | "not-a-repository" | "identity-drift" | "detached" | "error". */
  state: string;
  relation: AncestorRelation;
  /** Honest verification posture: research validation is a separate pipeline; this only proves git identity. */
  researchValidated: false;
  errors: string[];
  verifiedAt: string;
}

export interface RegistryProjection {
  /** Current window's workspace root (what this extension host is bound to), for card routing. */
  currentWorkspaceRoot: string;
  fileDigest: string;
  storagePath: string;
  ancestors: AncestorVerification[];
  branches: BranchVerification[];
  verifiedAt: string;
}

export interface CreateBranchPreview {
  digest: string;
  ancestorLabel: string;
  ancestorRoot: string;
  baseRef: string;
  baseCommit: string;
  branch: string;
  targetPath: string;
  warnings: string[];
}

export interface CreateBranchRequest {
  ancestorId: string;
  branch: string;
  targetParentDir: string;
  confirmDigest: string;
  baseCommit?: string;
}

export interface CreateBranchResult {
  ok: boolean;
  message: string;
  record?: BranchProjectRecord;
}

function nowIso(): string { return new Date().toISOString(); }

function gitSnapshot(identity: GitIdentity) {
  return { toplevel: identity.toplevel, commonDir: identity.commonDir, branch: identity.branch, detached: identity.detached, headCommit: identity.headCommit, dirty: identity.dirty, remotes: identity.remotes };
}

export class BranchProjectService {
  private readonly store: BranchProjectStore;
  private readonly currentWorkspaceRootProvider: () => string;

  constructor(store: BranchProjectStore, currentWorkspaceRootProvider: () => string) {
    this.store = store;
    this.currentWorkspaceRootProvider = currentWorkspaceRootProvider;
  }

  get storagePath(): string { return this.store.filePath; }

  fileDigest(): string { return branchProjectFileDigest(this.store.load()); }

  /**
   * Lightweight registered-roots list (no git probing) for the unified dispatch domain check and
   * member queue reads; roots keep the recorded casing so per-project queue paths derive exactly.
   */
  registryInventory(): { ancestors: string[]; branches: string[] } {
    const file = this.store.load();
    return { ancestors: file.ancestors.map((row) => row.gitRoot), branches: file.branches.map((row) => row.workspaceRoot) };
  }

  /** Stable registration identity for an explicitly selected project root. */
  registeredRootId(root: string): string | undefined {
    const file = this.store.load();
    return file.ancestors.find(row => sameComparablePath(row.gitRoot, root))?.id
      || file.branches.find(row => sameComparablePath(row.workspaceRoot, root))?.id;
  }

  registeredBranch(id: string): BranchProjectRecord | undefined {
    return this.store.load().branches.find(row => row.id === id);
  }

  registeredBranchFresh(id: string): BranchProjectRecord | undefined {
    return new BranchProjectStore(this.store.filePath).load().branches.find(row => row.id === id);
  }

  registeredAncestor(id: string): AncestorProjectRecord | undefined {
    return this.store.load().ancestors.find(row => row.id === id);
  }

  /** Locate only the Git record that still points at an already absent registered worktree. */
  previewMissingBranchWorktree(id: string) {
    const file = this.store.load(), branch = file.branches.find(row => row.id === id);
    const ancestor = file.ancestors.find(row => row.id === branch?.ancestorId);
    if (!branch || !ancestor) throw new Error("分支或祖先登记已变化，请重新预览。");
    const target = path.resolve(branch.workspaceRoot), parent = path.dirname(target);
    try { fs.lstatSync(target); throw new Error("分支目录已重新出现，请重新预览。"); }
    catch (error: any) { if (error?.code !== "ENOENT") throw error; }
    if (!sameComparablePath(fs.realpathSync.native(parent), parent)) throw new Error("分支父目录包含链接，不能核实剩余 worktree。");
    const identity = readGitIdentity(ancestor.gitRoot);
    if (identity.error || !identity.commonDir) throw new Error("无法核实祖先共享 Git 目录。");
    const worktrees = listWorktrees(ancestor.gitRoot);
    if (!worktrees.ok) throw new Error(`无法核实 worktree 登记：${worktrees.error}`);
    if (!worktrees.worktrees.some(row => sameComparablePath(row.path, target))) return undefined;
    const metadataParent = path.join(path.resolve(identity.commonDir), "worktrees");
    if (!sameComparablePath(fs.realpathSync.native(metadataParent), metadataParent)) throw new Error("worktree 元数据父目录包含链接。");
    const matches: Array<{ parent: string; target: string; leaf: string; device: string; inode: string; locked: boolean }> = [];
    for (const leaf of fs.readdirSync(metadataParent)) {
      const metadata = path.join(metadataParent, leaf), info = fs.lstatSync(metadata, { bigint: true });
      if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("worktree 元数据类型不明，不能核实剩余登记。");
      const pointer = path.join(metadata, "gitdir"), before = fs.lstatSync(pointer);
      if (!before.isFile() || before.isSymbolicLink() || before.size > 4096) throw new Error("worktree 反向指针不可核实。");
      const backlink = fs.readFileSync(pointer, "utf8").trim(), after = fs.lstatSync(pointer);
      if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || before.mtimeMs !== after.mtimeMs)
        throw new Error("worktree 反向指针已变化，请重新预览。");
      if (!backlink || !sameComparablePath(path.resolve(metadata, backlink), path.join(target, ".git"))) continue;
      let locked = false;
      try { fs.lstatSync(path.join(metadata, "locked")); locked = true; }
      catch (error: any) { if (error?.code !== "ENOENT") throw error; }
      matches.push({ parent: metadataParent, target: metadata, leaf, device: String(info.dev), inode: String(info.ino), locked });
    }
    const currentFile = this.store.load();
    if (matches.length !== 1 || JSON.stringify(currentFile.branches.find(row => row.id === id)) !== JSON.stringify(branch)
      || JSON.stringify(currentFile.ancestors.find(row => row.id === branch.ancestorId)) !== JSON.stringify(ancestor))
      throw new Error("剩余 worktree 登记身份不唯一或已变化，请重新预览。");
    try { fs.lstatSync(target); throw new Error("分支目录已重新出现，请重新预览。"); }
    catch (error: any) { if (error?.code !== "ENOENT") throw error; }
    return { commonDir: path.resolve(identity.commonDir), worktreeMetadata: matches[0] };
  }

  /** Read-only first step for removing a registered independent branch copy. */
  previewBranchRemoval(id: string) {
    const file = this.store.load();
    const branch = file.branches.find(row => row.id === id);
    if (!branch) throw new Error("分支登记不存在，请刷新。");
    const ancestor = file.ancestors.find(row => row.id === branch.ancestorId);
    if (!ancestor) throw new Error("分支的祖先登记不存在，无法核实共享仓库。");
    const target = path.resolve(branch.workspaceRoot);
    const parent = path.dirname(target);
    const leaf = path.basename(target);
    if (target === parent || sameComparablePath(target, os.homedir()) || !leaf || leaf === "." || leaf === "..")
      throw new Error("分支目录不是安全的直接子目录。");
    const stat = fs.lstatSync(target, { bigint: true });
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("分支目录不是普通目录，不能预览整体删除。");
    const physicalParent = fs.realpathSync.native(parent);
    const physicalTarget = fs.realpathSync.native(target);
    if (!sameComparablePath(parent, physicalParent) || !sameComparablePath(target, physicalTarget)
      || !sameComparablePath(path.join(physicalParent, leaf), physicalTarget))
      throw new Error("分支目录或父目录包含链接，不能预览整体删除。");
    const contains = (outer: string, inner: string) => {
      const normalize = (value: string) => process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
      const relative = path.relative(normalize(outer), normalize(inner));
      return relative === "" || relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
    };
    const protectedRoots = [...file.ancestors.map(row => row.gitRoot), ...file.branches.filter(row => row.id !== id).map(row => row.workspaceRoot)];
    const overlaps = (left: string, right: string) => contains(left, right) || contains(right, left);
    const currentRoot = this.currentWorkspaceRootProvider();
    if (currentRoot) {
      if (overlaps(target, currentRoot)) throw new Error("待删目录与当前工作区重叠，不能整体删除。");
      try {
        if (overlaps(target, fs.realpathSync.native(currentRoot))) throw new Error("待删目录与当前工作区重叠，不能整体删除。");
      } catch (error: any) { if (error?.code !== "ENOENT") throw error; }
    }
    const identity = readGitIdentity(target);
    if (identity.error || !sameComparablePath(identity.toplevel, target))
      throw new Error(`分支 Git 身份不可核实：${identity.error || "仓库根与登记不一致"}`);
    for (const root of protectedRoots) {
      let physical: string;
      try { physical = fs.realpathSync.native(root); }
      catch (error: any) { if (error?.code === "ENOENT") continue; throw error; }
      if (overlaps(target, physical)) throw new Error(`待删目录与其他项目重叠：${root}`);
      const other = readGitIdentity(root);
      if (other.error || !other.commonDir) throw new Error(`无法核实其他登记项目的共享 Git 目录：${root}`);
      if (overlaps(target, other.commonDir) || overlaps(target, fs.realpathSync.native(other.commonDir)))
        throw new Error(`待删目录与其他项目的共享 Git 目录重叠：${other.commonDir}`);
    }
    const status = runGitCommand(target, ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--untracked-files=all"]);
    if (!status.ok) throw new Error(`无法读取分支未提交修改：${status.stderr}`);
    const worktrees = listWorktrees(ancestor.gitRoot);
    if (!worktrees.ok) throw new Error(`无法核实 worktree 登记：${worktrees.error}`);
    const worktree = worktrees.worktrees.find(row => sameComparablePath(row.path, target));
    let worktreeMetadata: { parent: string; target: string; leaf: string; device: string; inode: string; locked: boolean } | null = null;
    if (worktree) {
      const gitDir = runGitCommand(target, ["rev-parse", "--absolute-git-dir"]);
      if (!gitDir.ok || !gitDir.stdout.trim()) throw new Error("无法核实该 worktree 的 Git 元数据位置。");
      const metadata = path.resolve(gitDir.stdout.trim());
      const metadataParent = path.join(path.resolve(identity.commonDir), "worktrees");
      const metadataLeaf = path.basename(metadata);
      if (!sameComparablePath(path.dirname(metadata), metadataParent) || !metadataLeaf || metadataLeaf === "." || metadataLeaf === "..")
        throw new Error("worktree Git 元数据不在共享仓库的直接子目录中。");
      const metadataInfo = fs.lstatSync(metadata, { bigint: true });
      if (!metadataInfo.isDirectory() || metadataInfo.isSymbolicLink()
        || !sameComparablePath(fs.realpathSync.native(metadataParent), metadataParent)
        || !sameComparablePath(fs.realpathSync.native(metadata), metadata))
        throw new Error("worktree Git 元数据路径包含链接或身份异常。");
      const pointer = path.join(metadata, "gitdir"), pointerInfo = fs.lstatSync(pointer);
      if (!pointerInfo.isFile() || pointerInfo.isSymbolicLink() || pointerInfo.size > 4096)
        throw new Error("worktree Git 元数据反向指针不可核实。");
      const backlink = fs.readFileSync(pointer, "utf8").trim();
      const pointerAfter = fs.lstatSync(pointer);
      if (pointerAfter.dev !== pointerInfo.dev || pointerAfter.ino !== pointerInfo.ino || pointerAfter.size !== pointerInfo.size || pointerAfter.mtimeMs !== pointerInfo.mtimeMs)
        throw new Error("worktree Git 元数据反向指针已变化，请重新预览。");
      if (!backlink || !sameComparablePath(path.resolve(metadata, backlink), path.join(target, ".git")))
        throw new Error("worktree Git 元数据不属于该分支目录。");
      let locked = false;
      try { fs.lstatSync(path.join(metadata, "locked")); locked = true; }
      catch (error: any) { if (error?.code !== "ENOENT") throw error; }
      worktreeMetadata = { parent: metadataParent, target: metadata, leaf: metadataLeaf,
        device: String(metadataInfo.dev), inode: String(metadataInfo.ino), locked };
    }
    const currentFile = new BranchProjectStore(this.store.filePath).load();
    const current = currentFile.branches.find(row => row.id === id);
    const currentAncestor = currentFile.ancestors.find(row => row.id === branch.ancestorId);
    const after = fs.lstatSync(target, { bigint: true });
    if (!current || JSON.stringify(current) !== JSON.stringify(branch) || JSON.stringify(currentAncestor) !== JSON.stringify(ancestor)
      || !sameComparablePath(current.workspaceRoot, target)
      || after.dev !== stat.dev || after.ino !== stat.ino || !after.isDirectory() || after.isSymbolicLink())
      throw new Error("分支登记或目录在预览期间发生变化，请重新预览。");
    return { branch, parent: physicalParent, target: physicalTarget, leaf, dirty: identity.dirty,
      status: status.stdout, git: { branch: identity.branch, detached: identity.detached, headCommit: identity.headCommit },
      commonDir: identity.commonDir, worktree: worktree || null, worktreeMetadata,
      device: String(stat.dev), inode: String(stat.ino), modifiedAt: Number(stat.mtimeMs) };
  }

  /** Git inspection may be slow; keep it off the extension host's event loop. */
  previewBranchRemovalInBackground(id: string): Promise<ReturnType<BranchProjectService["previewBranchRemoval"]>> {
    return this.branchRemovalWorker(id, false);
  }
  previewMissingBranchWorktreeInBackground(id: string): Promise<ReturnType<BranchProjectService["previewMissingBranchWorktree"]>> {
    return this.branchRemovalWorker(id, true);
  }
  private branchRemovalWorker(id: string, missing: boolean): Promise<any> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, "BranchRemovalWorker.js"), {
        workerData: { registryPath: this.store.filePath, currentRoot: this.currentWorkspaceRootProvider(), id, missing },
      });
      let settled = false;
      worker.once("message", message => {
        settled = true;
        if (message?.ok === true) resolve(message.value);
        else reject(new Error(String(message?.error || "分支删除预览失败。")));
      });
      worker.once("error", error => { if (!settled) { settled = true; reject(error); } });
      worker.once("exit", code => {
        if (!settled) { settled = true; reject(new Error(`分支删除预览未返回结果（退出码 ${code}）。`)); }
      });
    });
  }

  /** Read-only verification of every registered record. Never writes to any registered directory. */
  verifyAll(): RegistryProjection {
    const file = this.store.load();
    const verifiedAt = nowIso();
    const ancestors: AncestorVerification[] = [];
    const ancestorById = new Map<string, AncestorProjectRecord>();
    for (const record of file.ancestors) {
      ancestorById.set(record.id, record);
      ancestors.push(this.verifyAncestor(record, verifiedAt));
    }
    const branches: BranchVerification[] = [];
    for (const record of file.branches) {
      const ancestor = ancestorById.get(record.ancestorId);
      branches.push(this.verifyBranch(record, ancestor, verifiedAt));
    }
    return {
      currentWorkspaceRoot: String(this.currentWorkspaceRootProvider() || ""),
      fileDigest: branchProjectFileDigest(file),
      storagePath: this.store.filePath,
      ancestors,
      branches,
      verifiedAt,
    };
  }

  private verifyAncestor(record: AncestorProjectRecord, verifiedAt: string): AncestorVerification {
    const base: AncestorVerification = { record, git: gitSnapshot({ toplevel: "", commonDir: "", notARepository: false, branch: "", detached: false, headCommit: "", dirty: false, remotes: [], error: "" } as GitIdentity), state: "error", errors: [], verifiedAt };
    if (!fs.existsSync(record.gitRoot)) { base.state = "missing"; base.errors.push("登记的祖先目录不存在。"); return base; }
    const identity = readGitIdentity(record.gitRoot);
    base.git = gitSnapshot(identity);
    if (!identity.toplevel) { base.state = identity.notARepository ? "not-a-repository" : "error"; base.errors.push(identity.error || "无法读取 Git 身份。"); return base; }
    // A fatal probe step (common-dir/status) after a successful toplevel still carries identity.error;
    // dirty=false then only means "unreadable", never "clean". Such a repository is never verified.
    if (identity.error) { base.state = "error"; base.errors.push(`Git 状态读取失败，身份与干净状态未核实：${identity.error}`); return base; }
    if (!sameComparablePath(identity.toplevel, record.gitRoot)) { base.state = "identity-drift"; base.errors.push(`目录实际 Git 根为 ${identity.toplevel}，与登记不一致。`); return base; }
    if (identity.detached) { base.state = "detached"; base.errors.push("祖先当前处于 detached HEAD；请在干净分支状态下继续。"); return base; }
    if (identity.branch !== record.targetBranch) { base.state = "identity-drift"; base.errors.push(`当前分支 ${identity.branch || "?"} 与登记目标分支 ${record.targetBranch} 不一致。`); return base; }
    if (identity.dirty) { base.state = "dirty"; base.errors.push("祖先工作区存在未提交修改；分支管理仍可读取，但创建/合并确认前必须先处理。"); return base; }
    base.state = "verified";
    return base;
  }

  private verifyBranch(record: BranchProjectRecord, ancestor: AncestorProjectRecord | undefined, verifiedAt: string): BranchVerification {
    const emptyGit = gitSnapshot({ toplevel: "", commonDir: "", notARepository: false, branch: "", detached: false, headCommit: "", dirty: false, remotes: [], error: "" } as GitIdentity);
    const base: BranchVerification = { record, git: emptyGit, state: "error", relation: "unavailable", researchValidated: false, errors: [], verifiedAt };
    if (!fs.existsSync(record.workspaceRoot)) { base.state = "missing"; base.errors.push("登记的分支副本目录不存在。"); return base; }
    const identity = readGitIdentity(record.workspaceRoot);
    base.git = gitSnapshot(identity);
    if (!identity.toplevel) { base.state = identity.notARepository ? "not-a-repository" : "error"; base.errors.push(identity.error || "无法读取 Git 身份。"); return base; }
    // Same rule as ancestors: a failed status/common-dir read is never presented as verified-clean.
    if (identity.error) { base.state = "error"; base.errors.push(`Git 状态读取失败，身份与干净状态未核实：${identity.error}`); return base; }
    if (!sameComparablePath(identity.toplevel, record.workspaceRoot)) { base.state = "identity-drift"; base.errors.push(`目录实际 Git 根为 ${identity.toplevel}，与登记不一致。`); return base; }
    if (identity.detached) { base.state = "detached"; base.errors.push("分支副本当前处于 detached HEAD。"); return base; }
    if (identity.branch !== record.branch) { base.state = "identity-drift"; base.errors.push(`当前分支 ${identity.branch || "?"} 与登记分支 ${record.branch} 不一致。`); return base; }
    if (ancestor) {
      const ancestorIdentity = readGitIdentity(ancestor.gitRoot);
      base.relation = compareAncestorRelation(ancestorIdentity, identity);
    }
    base.state = "verified";
    if (identity.dirty) base.errors.push("分支副本存在未提交修改（照常显示，不影响读取）。准备提示：本机运行状态 simple_cluster/state/（本扩展的队列/状态目录）也会让 Git 报未跟踪——请先用本机 Git 排除规则排除该状态目录再提交科研代码；该目录可能含科研源码，请勿忽略整个 simple_cluster/，本插件不代改 Git 配置，这些状态文件也不应提交。");
    return base;
  }

  /** Registers an existing directory as the ancestor project after the caller's user confirmation. */
  async registerAncestor(input: { label: string; gitRoot: string; remoteName?: string; remoteUrl?: string }): Promise<AncestorProjectRecord> {
    const gitRoot = path.normalize(String(input.gitRoot || ""));
    if (!fs.existsSync(gitRoot)) throw new Error("所选目录不存在。");
    const identity = readGitIdentity(gitRoot);
    if (!identity.toplevel) throw new Error(identity.notARepository ? "所选目录不是 Git 仓库，不能登记为祖先项目。" : (identity.error || "无法读取 Git 身份。"));
    if (identity.error) throw new Error(`Git 状态读取失败，无法核实干净状态与身份，不能登记为祖先项目：${identity.error}`);
    if (!sameComparablePath(identity.toplevel, gitRoot)) throw new Error(`所选目录的实际 Git 根为 ${identity.toplevel}；请打开该根目录再登记。`);
    if (identity.detached || !identity.branch) throw new Error("祖先项目当前处于 detached HEAD 或无当前分支；请先切换到目标分支后再登记。");
    const file = this.store.load();
    this.assertRootsFree(file, gitRoot, "");
    const record: AncestorProjectRecord = {
      id: newRecordId(`ancestor|${gitRoot}`),
      label: String(input.label || "").trim() || path.basename(gitRoot),
      gitRoot,
      targetBranch: identity.branch,
      remoteName: String(input.remoteName || "").trim().slice(0, 200),
      remoteUrl: String(input.remoteUrl || "").trim().slice(0, 600),
      registeredAt: nowIso(),
      updatedAt: nowIso(),
    };
    await this.store.mutate((current) => { this.assertRootsFree(current, gitRoot, ""); return { ...current, ancestors: [...current.ancestors, record] }; });
    return record;
  }

  /** Registers an existing independent copy (worktree or clone) as an innovation branch. */
  async registerBranch(input: { ancestorId: string; label: string; workspaceRoot: string }): Promise<BranchProjectRecord> {
    const workspaceRoot = path.normalize(String(input.workspaceRoot || ""));
    const file = this.store.load();
    const ancestor = file.ancestors.find((row) => row.id === input.ancestorId);
    if (!ancestor) throw new Error("请先登记祖先项目。");
    if (!fs.existsSync(workspaceRoot)) throw new Error("所选目录不存在。");
    const identity = readGitIdentity(workspaceRoot);
    if (!identity.toplevel) throw new Error(identity.notARepository ? "所选目录不是 Git 仓库；创新分支必须是带分支的仓库副本。" : (identity.error || "无法读取 Git 身份。"));
    if (identity.error) throw new Error(`Git 状态读取失败，无法核实身份，不能登记为创新分支：${identity.error}`);
    if (!sameComparablePath(identity.toplevel, workspaceRoot)) throw new Error(`所选目录的实际 Git 根为 ${identity.toplevel}；请打开该根目录再登记。`);
    if (identity.detached || !identity.branch) throw new Error("该副本处于 detached HEAD；创新分支必须停留在自己的分支上。");
    if (sameComparablePath(identity.toplevel, ancestor.gitRoot)) throw new Error("该目录就是祖先项目本身；创新分支需要独立副本。");
    this.assertRootsFree(file, workspaceRoot, "");
    const worktrees = listWorktrees(ancestor.gitRoot);
    // A separate clone may still share one object database via alternates; relation classification
    // stays in compareAncestorRelation (separate-repository is reported honestly, never guessed).
    const isWorktreeOfAncestor = worktrees.ok && worktrees.worktrees.some((row) => sameComparablePath(row.path, identity.toplevel));
    const record: BranchProjectRecord = {
      id: newRecordId(`branch|${workspaceRoot}`),
      label: String(input.label || "").trim() || `${ancestor.label}/${identity.branch}`,
      ancestorId: ancestor.id,
      workspaceRoot,
      branch: identity.branch,
      createdFromCommit: identity.headCommit,
      source: isWorktreeOfAncestor ? "created-worktree" : "registered-existing",
      registeredAt: nowIso(),
      updatedAt: nowIso(),
    };
    await this.store.mutate((current) => {
      const parent = current.ancestors.find(row => row.id === ancestor.id);
      if (!parent || !sameComparablePath(parent.gitRoot, ancestor.gitRoot)) throw new Error("祖先登记已变化，请重新登记。");
      this.assertRootsFree(current, workspaceRoot, "");
      return { ...current, branches: [...current.branches, record] };
    });
    return record;
  }

  /** Forget-only removal of a registration. Never touches files, branches, worktrees or commits. */
  async forget(kind: "ancestor" | "branch", id: string): Promise<void> {
    const file = this.store.load();
    if (kind === "branch") {
      if (!file.branches.some((row) => row.id === id)) throw new Error("该分支登记已不存在，请刷新。");
      await this.store.mutate((current) => {
        if (!current.branches.some(row => row.id === id)) throw new Error("该分支登记已不存在，请刷新。");
        return { ...current, branches: current.branches.filter((row) => row.id !== id) };
      });
      return;
    }
    const attached = file.branches.filter((row) => row.ancestorId === id);
    if (attached.length > 0) throw new Error(`该祖先下还有 ${attached.length} 个分支登记；请先逐项移除分支登记。`);
    if (!file.ancestors.some((row) => row.id === id)) throw new Error("该祖先登记已不存在，请刷新。");
    await this.store.mutate((current) => {
      if (!current.ancestors.some(row => row.id === id) || current.branches.some(row => row.ancestorId === id))
        throw new Error("祖先登记或其分支已变化，请刷新。");
      return { ...current, ancestors: current.ancestors.filter((row) => row.id !== id) };
    });
  }

  /** Settle only the registration whose identity was frozen by the full-selection workflow. */
  async forgetBranchIfMatching(frozen: { branch: Pick<BranchProjectRecord, "id" | "ancestorId" | "workspaceRoot" | "branch" | "source">;
    ancestor: Pick<AncestorProjectRecord, "id" | "gitRoot"> }, assertNodes: () => void): Promise<void> {
    await this.store.mutate(current => {
      const branch = current.branches.find(row => row.id === frozen.branch.id);
      const ancestor = branch && current.ancestors.find(row => row.id === branch.ancestorId);
      if (!branch || !ancestor || branch.ancestorId !== frozen.branch.ancestorId
        || !sameComparablePath(branch.workspaceRoot, frozen.branch.workspaceRoot) || branch.branch !== frozen.branch.branch
        || branch.source !== frozen.branch.source || ancestor.id !== frozen.ancestor.id
        || !sameComparablePath(ancestor.gitRoot, frozen.ancestor.gitRoot))
        throw new Error("分支或祖先登记已变化，不能移除登记；请重新查询。");
      assertNodes();
      return { ...current, branches: current.branches.filter(row => row.id !== branch.id) };
    });
  }

  /** Read-only preview for creating a new branch worktree; the returned digest must be re-sent. */
  previewCreateBranch(input: { ancestorId: string; branch: string; targetParentDir: string; baseCommit?: string }): CreateBranchPreview {
    const file = this.store.load();
    const ancestor = file.ancestors.find((row) => row.id === input.ancestorId);
    if (!ancestor) throw new Error("请先登记祖先项目。");
    const verification = this.verifyAncestor(ancestor, nowIso());
    if (verification.state === "missing" || verification.state === "not-a-repository" || verification.state === "error" || verification.state === "identity-drift" || verification.state === "detached")
      throw new Error(`祖先项目状态为 ${verification.state}：${verification.errors.join(" ")}`);
    const branch = String(input.branch || "").trim();
    const nameCheck = checkBranchNameFree(ancestor.gitRoot, branch);
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    if (nameCheck.exists) throw new Error(`分支 ${branch} 已存在；不会覆盖。`);
    const parent = path.normalize(String(input.targetParentDir || ""));
    if (!fs.existsSync(parent)) throw new Error("目标父目录不存在。");
    const targetPath = path.join(parent, `${path.basename(ancestor.gitRoot)}--${branch.replace(/[\\/]/g, "-")}`);
    if (fs.existsSync(targetPath)) throw new Error(`目标目录 ${targetPath} 已存在；不会覆盖。`);
    const warnings: string[] = [];
    if (verification.state === "dirty") warnings.push("祖先工作区当前有未提交修改：新分支只从已提交的基点创建，不会携带未提交内容。");
    const baseCommit = input.baseCommit || verification.git.headCommit;
    if (input.baseCommit && (!/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(input.baseCommit) || !runGitCommand(ancestor.gitRoot, ["cat-file", "-e", `${input.baseCommit}^{commit}`]).ok))
      throw new Error("所选基线提交在祖先仓库中不可用。");
    const baseRef = input.baseCommit || ancestor.targetBranch;
    return {
      digest: createBranchPreviewDigest({ ancestorId: ancestor.id, ancestorRoot: ancestor.gitRoot, baseRef, baseCommit, branch, targetPath }),
      ancestorLabel: ancestor.label,
      ancestorRoot: ancestor.gitRoot,
      baseRef,
      baseCommit,
      branch,
      targetPath,
      warnings,
    };
  }

  /**
   * Executes the previewed creation after the user confirmed the digest. Everything is rechecked
   * against drift immediately before the write; a mismatched digest or identity is a hard refusal.
   */
  async confirmCreateBranch(input: CreateBranchRequest): Promise<CreateBranchResult> {
    const preview = this.previewCreateBranch(input);
    if (!input.confirmDigest || input.confirmDigest !== preview.digest)
      throw new Error("祖先状态、分支名或目标目录在确认后发生了变化；请重新预览确认。");
    const file = this.store.load();
    const ancestor = file.ancestors.find((row) => row.id === input.ancestorId);
    if (!ancestor) throw new Error("祖先登记已不存在；操作已停止。");
    const created = createWorktreeBranch({ ancestorRoot: ancestor.gitRoot, baseRef: preview.baseRef, branch: preview.branch, targetPath: preview.targetPath });
    if (!created.ok) throw new Error(`${created.error}${created.detail ? ` ${created.detail}` : ""}`);
    const now = nowIso();
    const record: BranchProjectRecord = {
      id: newRecordId(`branch|${preview.targetPath}`),
      label: `${ancestor.label}/${preview.branch}`,
      ancestorId: ancestor.id,
      workspaceRoot: preview.targetPath,
      branch: preview.branch,
      createdFromCommit: preview.baseCommit,
      source: "created-worktree",
      registeredAt: now,
      updatedAt: now,
    };
    try {
      await this.store.mutate((current) => {
        const parent = current.ancestors.find(row => row.id === ancestor.id);
        if (!parent || !sameComparablePath(parent.gitRoot, ancestor.gitRoot) || parent.targetBranch !== ancestor.targetBranch)
          throw new Error("祖先登记已变化。");
        this.assertRootsFree(current, record.workspaceRoot, "");
        return { ...current, branches: [...current.branches, record] };
      });
    } catch (error: any) {
      throw new Error(`worktree 已创建于 ${record.workspaceRoot}，但分支登记未确认：${error?.message || String(error)}。请查询登记并检查该目录。`);
    }
    return { ok: true, message: `已创建本机 worktree 分支并登记：${preview.targetPath}`, record };
  }

  private assertRootsFree(file: BranchProjectFile, root: string, _excludeId: string): void {
    const key = canonicalComparablePath(root);
    if (file.ancestors.some((row) => canonicalComparablePath(row.gitRoot) === key)) throw new Error(`目录 ${root} 已登记为祖先项目。`);
    if (file.branches.some((row) => canonicalComparablePath(row.workspaceRoot) === key)) throw new Error(`目录 ${root} 已登记为分支项目。`);
  }
}
