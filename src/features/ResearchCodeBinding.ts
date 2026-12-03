import * as path from "node:path";
import * as fs from "node:fs";
import { readGitIdentity, runGitCommand } from "../project/GitIdentityProbe";
import { projectManagedDirs } from "./ProjectStatePaths";
import type { ResearchNode } from "./ResearchRounds";

export interface ResearchCodeBinding {
  branchRoot: string;
  commit: string;
  baselineCommit: string;
  sources: { nodeId: string; commit: string }[];
}

function originIdentity(root: string): string {
  const result = runGitCommand(root, ['remote', 'get-url', 'origin']);
  if (!result.ok || !result.stdout.trim()) throw new Error('独立副本缺少可核实的 origin 仓库身份。');
  const raw = result.stdout.trim();
  const scp = /^(?:[^@/]+@)?([^/:]+):([^/].*)$/.exec(raw);
  if (scp && !/^[A-Za-z]:[\\/]/.test(raw)) {
    const host = scp[1].toLowerCase(), repository = scp[2].replace(/\/+$/, '').replace(/\.git$/i, '');
    return `${host}/${host === 'github.com' ? repository.toLowerCase() : repository}`;
  }
  try {
    const url = new URL(raw);
    if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol) || !url.hostname || url.search || url.hash) throw new Error('unsupported');
    const host = url.hostname.toLowerCase(), repository = url.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
    if (!repository) throw new Error('empty');
    const port = url.port ? `:${url.port}` : '';
    return `${host}${port}/${host === 'github.com' ? repository.toLowerCase() : repository}`;
  } catch { throw new Error('独立副本的 origin 地址无法核实。'); }
}

export function assertSameResearchRepository(baseRoot: string, targetRoot: string): void {
  const base = readGitIdentity(baseRoot), target = readGitIdentity(targetRoot);
  const norm = (value: string) => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  if (base.error || target.error || !base.toplevel || !target.toplevel || !base.commonDir || !target.commonDir ||
      norm(fs.realpathSync(baseRoot)) !== norm(fs.realpathSync(base.toplevel)) || norm(fs.realpathSync(targetRoot)) !== norm(fs.realpathSync(target.toplevel)))
    throw new Error('登记根目录或 Git 身份无法核实。');
  if (norm(fs.realpathSync(base.commonDir)) === norm(fs.realpathSync(target.commonDir))) return;
  if (originIdentity(baseRoot) !== originIdentity(targetRoot)) throw new Error('独立副本与基线的 origin 仓库身份不一致。');
}

/** Plugin state is excluded from code sync; every other tracked or untracked change remains dirty. */
export function readResearchExecutionIdentity(root: string) {
  const identity = readGitIdentity(root);
  if (identity.error || !identity.toplevel) return identity;
  const excluded = projectManagedDirs(root).map(dir => ':(exclude,top)' + path.relative(root, dir).replace(/\\/g, '/') + '/**');
  const status = runGitCommand(root, ['status', '--porcelain=v1', '--untracked-files=all', '--', '.', ...excluded]);
  if (!status.ok) return { ...identity, error: status.stderr || '无法核实代码工作区状态。' };
  return { ...identity, dirty: Boolean(status.stdout) };
}

/** A successful merge-base proves commit ancestry, not the scientific effect of code. */
export function verifyResearchCodeBinding(root: string, node: ResearchNode, binding: ResearchCodeBinding): void {
  if (!binding || !/^[a-f0-9]{40,64}$/.test(binding.commit) || !/^[a-f0-9]{40,64}$/.test(binding.baselineCommit) ||
      !Array.isArray(binding.sources) || binding.sources.some(row => !row || !/^[a-f0-9]{40,64}$/.test(row.commit)) ||
      JSON.stringify(binding.sources.map(row => row.nodeId)) !== JSON.stringify(node.sources))
    throw new Error("节点代码绑定不完整，请重新核实来源。");
  for (const source of [{ nodeId: "基线", commit: binding.baselineCommit }, ...(node.derivedFrom ? [{ nodeId: node.derivedFrom.nodeId, commit: node.derivedFrom.commit }] : []), ...binding.sources]) {
    const probe = runGitCommand(root, ['merge-base', '--is-ancestor', source.commit, binding.commit]);
    if (probe.code === 1) throw new Error(`目标提交不包含 ${source.nodeId} 的提交 ${source.commit}。`);
    if (!probe.ok) throw new Error(`核实 ${source.nodeId} 的 Git 来源失败：${probe.stderr || `退出 ${probe.code}`}`);
  }
}
