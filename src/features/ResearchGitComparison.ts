import { runGitCommand } from "../project/GitIdentityProbe";
import { assertSameResearchRepository } from "./ResearchCodeBinding";

export interface ResearchGitVersion { root: string; commit: string }
export interface ResearchGitComparison {
  source: ResearchGitVersion;
  target: ResearchGitVersion;
  comparisonRoot?: string;
  mergeBases: string[];
  changes: { status: string; paths: string[] }[];
  mergePreview?: string;
  status: "compared" | "needs-isolation";
  reason?: string;
}

/** Compare immutable local objects without fetching or changing either worktree. */
export function compareResearchGitVersions(source: ResearchGitVersion, target: ResearchGitVersion): ResearchGitComparison {
  if (![source.commit, target.commit].every(value => /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(value)))
    throw new Error("来源和目标必须是完整的 Git 提交标识。");
  assertSameResearchRepository(target.root, source.root);
  const roots = [...new Set([target.root, source.root])];
  const root = roots.find(candidate => [source.commit, target.commit].every(commit => {
    const probe = runGitCommand(candidate, ["rev-parse", "--verify", "--quiet", `${commit}^{commit}`]);
    if (!probe.ok && probe.code !== 1) throw new Error(`读取 Git 对象失败：${probe.stderr || `退出 ${probe.code}`}`);
    return probe.ok;
  }));
  if (!root) return { source, target, mergeBases: [], changes: [], status: "needs-isolation", reason: "本机副本未同时包含两个提交；确认隔离准备后可从本机来源导入缺少的对象。" };
  const base = runGitCommand(root, ["merge-base", "--all", target.commit, source.commit]);
  const bases = base.stdout.trim().split(/\s+/);
  if (!base.ok || !bases.length || bases.some(value => !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(value)))
    throw new Error(`无法确定共同祖先：${base.stderr || `退出 ${base.code}`}`);
  const changes = runGitCommand(root, ["diff", "--no-ext-diff", "--name-status", "-z", target.commit, source.commit, "--"]);
  if (!changes.ok) throw new Error(`读取版本差异失败：${changes.stderr || `退出 ${changes.code}`}`);
  const mergePreview = bases.length === 1 ? runGitCommand(root, ["merge-tree", bases[0], target.commit, source.commit]) : undefined;
  if (mergePreview && !mergePreview.ok) throw new Error(`读取合并预览失败：${mergePreview.stderr || `退出 ${mergePreview.code}`}`);
  const fields = changes.stdout.split("\0");
  if (fields.pop() !== "") throw new Error("Git 差异输出不完整。");
  const rows: ResearchGitComparison["changes"] = [];
  for (let i = 0; i < fields.length;) {
    const status = fields[i++], count = /^[RC]/.test(status) ? 2 : 1;
    const paths = fields.slice(i, i + count); i += count;
    if (!status || paths.length !== count || paths.some(value => !value)) throw new Error("Git 差异输出格式无效。");
    rows.push({ status, paths });
  }
  return { source, target, comparisonRoot: root, mergeBases: bases, changes: rows,
    ...(mergePreview ? { mergePreview: mergePreview.stdout, status: "compared" as const } : { status: "needs-isolation" as const, reason: "存在多个共同祖先，需在隔离工作区使用 Git 实际合并确定冲突。" }) };
}
