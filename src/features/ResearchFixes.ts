import { runGitCommand, readGitIdentity } from "../project/GitIdentityProbe";
import { readResearchExecutionIdentity } from "./ResearchCodeBinding";
import { assertResearchIntegrationHead, assertResearchIntegrationTarget, researchCommitTree, type ResearchIntegrationPlan } from "./ResearchGitIntegration";

function git(root: string, args: string[]): string {
  const result = runGitCommand(root, args, 60_000);
  if (!result.ok) throw new Error(`Git 操作未确认（${args[0]}，退出 ${result.code}）：${result.stderr || result.stdout}`);
  return result.stdout;
}

/** Only individual non-merge commits are portable as selected changes. */
export function previewResearchFix(root: string, commit: string) {
  if (!/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(commit)) throw new Error("请选择完整提交标识。");
  const parents = git(root, ["rev-list", "--parents", "-n", "1", commit]).trim().split(/\s+/);
  if (parents.length !== 2 || parents[0] !== commit) throw new Error("只能选择有唯一父提交的普通修复提交。");
  const diff = git(root, ["diff", "--no-ext-diff", "--binary", parents[1], commit, "--"]);
  return { commit, parent: parents[1], diff };
}

export function prepareResearchFix(plan: ResearchIntegrationPlan, expectedHead: string, source: { root: string; commit: string }) {
  assertResearchIntegrationHead(plan, expectedHead);
  const identity = readGitIdentity(plan.integrationRoot);
  if (identity.error || identity.dirty) throw new Error("隔离工作区不干净，请先检查。");
  previewResearchFix(source.root, source.commit);
  const result = runGitCommand(plan.integrationRoot, ["-c", "merge.autoStash=false", "cherry-pick", "--no-commit", source.commit], 60_000);
  if (result.timedOut || result.code < 0) throw new Error(`修复操作结果未知，请检查原进程及隔离目录，不要重发：${result.stderr || result.stdout}`);
  const unmerged = git(plan.integrationRoot, ["diff", "--name-only", "--diff-filter=U", "-z"]).split("\0").filter(Boolean);
  if (!result.ok && !unmerged.length) throw new Error(`修复操作结果未知，请检查隔离目录且不要重发：${result.stderr || result.stdout}`);
  return { conflicts: unmerged, detail: result.stdout + result.stderr };
}

export function inspectResearchFix(plan: ResearchIntegrationPlan, expectedHead: string) {
  assertResearchIntegrationHead(plan, expectedHead);
  const conflicts = git(plan.integrationRoot, ["diff", "--name-only", "--diff-filter=U", "-z"]).split("\0").filter(Boolean);
  const unstaged = runGitCommand(plan.integrationRoot, ["diff", "--quiet", "--"]);
  if (!unstaged.ok && unstaged.code !== 1) throw new Error(`读取工作区失败：${unstaged.stderr}`);
  const untracked = git(plan.integrationRoot, ["ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean);
  const staged = git(plan.integrationRoot, ["diff", "--cached", "--no-ext-diff", "--stat", "--"]);
  const tree = conflicts.length ? "" : git(plan.integrationRoot, ["write-tree"]).trim();
  return { conflicts, unstaged: unstaged.code === 1, untracked, staged, tree };
}

export function commitResearchFix(plan: ResearchIntegrationPlan, expectedHead: string, source: string, expectedTree: string): string {
  const review = inspectResearchFix(plan, expectedHead);
  if (review.conflicts.length || review.unstaged || review.untracked.length || review.tree !== expectedTree) throw new Error("隔离内容变化或尚有冲突，请重新审核。");
  git(plan.integrationRoot, ["commit", "-m", `Apply selected fix ${source}`]);
  const head = git(plan.integrationRoot, ["rev-parse", "--verify", "HEAD"]).trim();
  const parents = git(plan.integrationRoot, ["rev-list", "--parents", "-n", "1", head]).trim().split(/\s+/);
  if (parents.length !== 2 || parents[1] !== expectedHead || researchCommitTree(plan.integrationRoot, head) !== expectedTree)
    throw new Error(`修复提交已产生但内容或父提交不符：${head}，请检查隔离工作区。`);
  return head;
}

export function observeResearchFixCommit(plan: ResearchIntegrationPlan, expectedHead: string, expectedTree: string): string | undefined {
  const identity = readGitIdentity(plan.integrationRoot);
  if (identity.error || identity.headCommit === expectedHead) return undefined;
  assertResearchIntegrationHead(plan, identity.headCommit);
  const parents = git(plan.integrationRoot, ["rev-list", "--parents", "-n", "1", identity.headCommit]).trim().split(/\s+/);
  if (parents.length !== 2 || parents[1] !== expectedHead || researchCommitTree(plan.integrationRoot, identity.headCommit) !== expectedTree) throw new Error("隔离提交身份不符，不能推断原操作结果。");
  return identity.headCommit;
}

export function applyResearchFix(plan: ResearchIntegrationPlan, commit: string): void {
  assertResearchIntegrationHead(plan, commit);
  const identity = readGitIdentity(plan.integrationRoot);
  if (identity.error || identity.dirty) throw new Error("隔离工作区不干净。");
  git(plan.integrationRoot, ["merge-base", "--is-ancestor", plan.target.commit, commit]);
  assertResearchIntegrationTarget(plan);
  git(plan.target.root, ["-c", "merge.autoStash=false", "merge", "--no-overwrite-ignore", "--ff-only", commit]);
  const actual = readResearchExecutionIdentity(plan.target.root);
  if (actual.error || actual.dirty || actual.headCommit !== commit || actual.branch !== plan.target.branch) throw new Error("目标更新结果未确认，请检查原分支。");
}
