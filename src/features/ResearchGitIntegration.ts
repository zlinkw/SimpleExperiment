import * as fs from "node:fs";
import * as path from "node:path";
import { readGitIdentity, runGitCommand } from "../project/GitIdentityProbe";
import { assertSameResearchRepository, readResearchExecutionIdentity } from "./ResearchCodeBinding";
import type { ResearchGitVersion } from "./ResearchGitComparison";

export interface ResearchIntegrationPlan {
  target: ResearchGitVersion & { branch: string };
  sources: ResearchGitVersion[];
  integrationRoot: string;
}

function git(root: string, args: string[]) {
  const result = runGitCommand(root, args, 60_000);
  if (!result.ok) throw new Error(`Git 操作未确认（${args[0]}，退出 ${result.code}）：${result.stderr || result.stdout}`);
  return result.stdout;
}

function samePath(a: string, b: string): boolean {
  const left = path.resolve(a), right = path.resolve(b);
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** Verify the selected checked-out target without changing it. */
export function assertResearchIntegrationTarget(plan: ResearchIntegrationPlan): void {
  const identity = readResearchExecutionIdentity(plan.target.root);
  if (identity.error || !identity.toplevel || !samePath(fs.realpathSync(identity.toplevel), fs.realpathSync(plan.target.root)) ||
      identity.detached || identity.branch !== plan.target.branch || identity.headCommit !== plan.target.commit || identity.dirty)
    throw new Error("目标分支、提交或工作区状态已变化，请重新预览。");
  for (const source of plan.sources) {
    if (!/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(source.commit)) throw new Error("来源提交标识无效。");
    assertSameResearchRepository(plan.target.root, source.root);
    git(source.root, ["cat-file", "-e", `${source.commit}^{commit}`]);
  }
}

/** Create an independent worktree; imported local objects never update source refs. */
export function createResearchIntegration(plan: ResearchIntegrationPlan): void {
  if (!plan.sources.length || !path.isAbsolute(plan.integrationRoot)) throw new Error("请选择来源及隔离工作区。");
  const parent = path.dirname(plan.integrationRoot);
  let occupied = false;
  try { fs.lstatSync(plan.integrationRoot); occupied = true; } catch (error: any) { if (error?.code !== "ENOENT") throw error; }
  if (!samePath(fs.realpathSync(parent), parent) || occupied)
    throw new Error("隔离工作区的父目录无法核实或目标已存在。");
  for (const root of [plan.target.root, ...plan.sources.map(row => row.root)]) {
    const relative = path.relative(fs.realpathSync(root), parent);
    if (!relative || relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
      throw new Error("隔离工作区不能创建在现有代码工作区中。");
  }
  assertResearchIntegrationTarget(plan);
  git(plan.target.root, ["worktree", "add", "--detach", plan.integrationRoot, plan.target.commit]);
  for (const source of plan.sources) {
    const available = runGitCommand(plan.integrationRoot, ["rev-parse", "--verify", "--quiet", `${source.commit}^{commit}`]);
    if (!available.ok && available.code !== 1) throw new Error(`读取隔离对象失败：${available.stderr || `退出 ${available.code}`}`);
    if (!available.ok) git(plan.integrationRoot, ["fetch", "--no-tags", "--no-write-fetch-head", source.root, source.commit]);
  }
}

/** Reconcile a possibly interrupted creation without repeating a Git write. */
export function inspectResearchIntegrationCreation(plan: ResearchIntegrationPlan): { ready: boolean; missing: string[] } {
  if (!fs.existsSync(plan.integrationRoot)) throw new Error("隔离工作区尚不可见；原创建结果未知，请先检查原操作，不能重复创建。");
  assertResearchIntegrationHead(plan, plan.target.commit);
  const identity = readGitIdentity(plan.integrationRoot);
  if (identity.error || identity.dirty) throw new Error("隔离工作区尚未处于干净状态，请先检查原准备操作。");
  const missing = plan.sources.filter(source => {
    const probe = runGitCommand(plan.integrationRoot, ["rev-parse", "--verify", "--quiet", `${source.commit}^{commit}`]);
    if (!probe.ok && probe.code !== 1) throw new Error(`读取隔离对象失败：${probe.stderr || `退出 ${probe.code}`}`);
    return !probe.ok;
  }).map(source => source.commit);
  return { ready: missing.length === 0, missing };
}

/** Called only after the user confirms the original interrupted process has ended. */
export function completeResearchIntegrationObjects(plan: ResearchIntegrationPlan): void {
  const observed = inspectResearchIntegrationCreation(plan);
  for (const source of plan.sources.filter(item => observed.missing.includes(item.commit))) {
    assertSameResearchRepository(plan.target.root, source.root);
    git(source.root, ["cat-file", "-e", `${source.commit}^{commit}`]);
    git(plan.integrationRoot, ["fetch", "--no-tags", "--no-write-fetch-head", source.root, source.commit]);
  }
}

/** Read a possibly interrupted merge or commit; never sends another merge. */
export function researchCommitTree(root: string, commit: string): string {
  return git(root, ["rev-parse", "--verify", `${commit}^{tree}`]).trim();
}

export function observeResearchIntegrationStep(plan: ResearchIntegrationPlan, expectedHead: string, source: ResearchGitVersion, expectedTree?: string) {
  const identity = readGitIdentity(plan.integrationRoot), target = readGitIdentity(plan.target.root);
  if (identity.error || target.error || !identity.commonDir || !target.commonDir || !identity.detached ||
      !samePath(fs.realpathSync(identity.commonDir), fs.realpathSync(target.commonDir)) || !samePath(identity.toplevel, plan.integrationRoot) ||
      !samePath(fs.realpathSync(plan.integrationRoot), plan.integrationRoot))
    throw new Error("隔离工作区身份无法核实。");
  if (identity.headCommit !== expectedHead) {
    const parents = git(plan.integrationRoot, ["rev-list", "--parents", "-n", "1", identity.headCommit]).trim().split(/\s+/);
    if (parents.length === 3 && parents[1] === expectedHead && parents[2] === source.commit && expectedTree && researchCommitTree(plan.integrationRoot, identity.headCommit) === expectedTree)
      return { status: "committed" as const, head: identity.headCommit };
    throw new Error("隔离工作区 HEAD 已变化，不能推断原操作结果。");
  }
  const mergeHead = runGitCommand(plan.integrationRoot, ["rev-parse", "--verify", "MERGE_HEAD"]);
  if (mergeHead.ok && mergeHead.stdout.trim() === source.commit) return { status: "review" as const, head: expectedHead };
  if (mergeHead.ok) throw new Error("隔离工作区正在处理其他来源。");
  const included = runGitCommand(plan.integrationRoot, ["merge-base", "--is-ancestor", source.commit, expectedHead]);
  if (included.ok) return { status: "included" as const, head: expectedHead };
  if (included.code !== 1) throw new Error(`无法核实来源：${included.stderr}`);
  return { status: "unknown" as const, head: expectedHead };
}

/** Require the isolated worktree to retain the exact repository and expected HEAD. */
export function assertResearchIntegrationHead(plan: ResearchIntegrationPlan, expectedHead: string): void {
  const target = readGitIdentity(plan.target.root), integration = readGitIdentity(plan.integrationRoot);
  if (target.error || integration.error || !target.commonDir || !integration.commonDir || !integration.toplevel ||
      !samePath(fs.realpathSync(target.commonDir), fs.realpathSync(integration.commonDir)) ||
      !samePath(fs.realpathSync(integration.toplevel), fs.realpathSync(plan.integrationRoot)) ||
      !integration.detached || integration.headCommit !== expectedHead)
    throw new Error("隔离工作区身份或 HEAD 已变化，不能继续。");
}

export function prepareResearchIntegrationSource(plan: ResearchIntegrationPlan, expectedHead: string, source: ResearchGitVersion) {
  assertResearchIntegrationHead(plan, expectedHead);
  if (!plan.sources.some(row => row.root === source.root && row.commit === source.commit)) throw new Error("来源不属于冻结的组合。");
  const identity = readGitIdentity(plan.integrationRoot);
  if (identity.error || identity.dirty) throw new Error("隔离工作区有未提交的修改，请先处理。");
  const pending = runGitCommand(plan.integrationRoot, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"]);
  if (pending.ok || pending.code !== 1) throw new Error("隔离工作区已有合并或合并状态未知，请先检查。");
  const already = runGitCommand(plan.integrationRoot, ["merge-base", "--is-ancestor", source.commit, expectedHead]);
  if (already.ok) return { status: "included" as const, head: expectedHead, conflicts: [] as string[], detail: "" };
  if (already.code !== 1) throw new Error(`无法核实来源：${already.stderr}`);
  const result = runGitCommand(plan.integrationRoot, ["-c", "merge.autoStash=false", "merge", "--no-overwrite-ignore", "--no-ff", "--no-commit", source.commit], 60_000);
  const mergeHead = runGitCommand(plan.integrationRoot, ["rev-parse", "--verify", "MERGE_HEAD"]);
  const unmerged = runGitCommand(plan.integrationRoot, ["diff", "--name-only", "--diff-filter=U", "-z"]);
  if (!mergeHead.ok || mergeHead.stdout.trim() !== source.commit || !unmerged.ok)
    throw new Error(`合并状态未确认，请检查隔离目录 ${plan.integrationRoot}，不要重复执行：${result.stderr || result.stdout}`);
  const conflicts = unmerged.stdout.split("\0").filter(Boolean);
  if (!result.ok && !conflicts.length)
    throw new Error(`合并未确认，请检查隔离目录 ${plan.integrationRoot}：${result.stderr || result.stdout}`);
  return { status: conflicts.length ? "conflicts" as const : "ready" as const, head: expectedHead, conflicts, detail: `${result.stdout}${result.stderr}` };
}

export function inspectResearchIntegrationSource(plan: ResearchIntegrationPlan, expectedHead: string, source: ResearchGitVersion) {
  assertResearchIntegrationHead(plan, expectedHead);
  const mergeHead = git(plan.integrationRoot, ["rev-parse", "--verify", "MERGE_HEAD"]).trim();
  if (mergeHead !== source.commit || !plan.sources.some(row => row.root === source.root && row.commit === source.commit))
    throw new Error("隔离工作区的合并来源已变化。");
  const conflicts = git(plan.integrationRoot, ["diff", "--name-only", "--diff-filter=U", "-z"]).split("\0").filter(Boolean);
  const unstaged = runGitCommand(plan.integrationRoot, ["diff", "--quiet", "--"]);
  if (!unstaged.ok && unstaged.code !== 1) throw new Error(`无法读取未暂存修改：${unstaged.stderr}`);
  const staged = git(plan.integrationRoot, ["diff", "--cached", "--no-ext-diff", "--stat", "--"]);
  const untracked = git(plan.integrationRoot, ["ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean);
  const tree = conflicts.length ? "" : git(plan.integrationRoot, ["write-tree"]).trim();
  return { conflicts, unstaged: unstaged.code === 1, untracked, staged, tree };
}

export function commitResearchIntegrationSource(plan: ResearchIntegrationPlan, expectedHead: string, source: ResearchGitVersion, expectedTree: string): string {
  const preview = inspectResearchIntegrationSource(plan, expectedHead, source);
  if (preview.conflicts.length || preview.unstaged || preview.untracked.length) throw new Error("请先解决冲突并暂存所有修改，再检查合并内容。");
  if (preview.tree !== expectedTree) { const error: any = new Error("暂存内容已变化，请重新审核。"); error.code = "REVIEW_TREE_CHANGED"; throw error; }
  git(plan.integrationRoot, ["-c", "core.editor=true", "commit", "--no-edit"]);
  const head = git(plan.integrationRoot, ["rev-parse", "--verify", "HEAD"]).trim();
  const parents = git(plan.integrationRoot, ["rev-list", "--parents", "-n", "1", head]).trim().split(/\s+/);
  if (parents.length !== 3 || parents[1] !== expectedHead || parents[2] !== source.commit || researchCommitTree(plan.integrationRoot, head) !== expectedTree)
    throw new Error(`提交已产生但父提交或内容不符，请检查隔离目录 ${plan.integrationRoot}：${head}`);
  return head;
}

/** Apply only the reviewed integration commit as a fast-forward to the frozen target. */
export function applyResearchIntegration(plan: ResearchIntegrationPlan, integrationCommit: string): void {
  assertResearchIntegrationHead(plan, integrationCommit);
  const identity = readGitIdentity(plan.integrationRoot);
  if (identity.error || identity.dirty) throw new Error("隔离工作区存在未提交修改，不能应用。");
  const pending = runGitCommand(plan.integrationRoot, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"]);
  if (pending.ok || pending.code !== 1) throw new Error("隔离工作区存在未完成的合并或状态未知。");
  for (const commit of [plan.target.commit, ...plan.sources.map(row => row.commit)])
    git(plan.integrationRoot, ["merge-base", "--is-ancestor", commit, integrationCommit]);
  assertResearchIntegrationTarget(plan);
  git(plan.target.root, ["-c", "merge.autoStash=false", "merge", "--no-overwrite-ignore", "--ff-only", integrationCommit]);
  const after = readResearchExecutionIdentity(plan.target.root);
  if (after.error || after.dirty || after.headCommit !== integrationCommit || after.branch !== plan.target.branch)
    throw new Error("Git 已返回，但目标最终状态未确认，请手动检查后再继续。");
}
