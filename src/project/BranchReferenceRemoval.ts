import * as path from "node:path";
import * as fs from "node:fs";
import { listWorktrees } from "./GitIdentityProbe";
import { normalizeGithubTarget, resolveConfirmedPushTargets, runGh, runGitPullRequest, type GithubTarget } from "./BranchPullRequest";

export type BranchReferencePreview = {
  cwd: string; branch: string; ref: string; base: string; remoteName: string; registeredRemoteUrl: string; target: GithubTarget | null;
  repositoryId: string | null; defaultBranch: string | null; localOid: string | null; remoteOid: string | null;
  mergeBase: string; mergeRef: string; selectedWorktree: string; selection: { local: boolean; remote: boolean };
};

const oid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{40}$/i.test(value);
const isGitOid = (value: unknown): value is string => typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value);
const text = (value: Buffer) => value.toString("utf8").trim();
const samePath = (a: string, b: string) => process.platform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

function readOptional(file: string): string | null {
  try { return fs.readFileSync(file, "utf8"); }
  catch (error: any) { if (error?.code === "ENOENT") return null; throw new Error(`无法读取 Git 操作状态：${file}`, { cause: error }); }
}

async function assertNoReservedBranch(cwd: string, ref: string, worktrees: Array<{ path: string; bare: boolean }>) {
  const common = await runGitPullRequest(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd);
  if (common.code !== 0 || !path.isAbsolute(text(common.stdout))) throw new Error("无法核实 Git 工作区状态目录。");
  const commonDir = text(common.stdout);
  const adminRoot = path.join(commonDir, "worktrees");
  let admins: string[];
  try { admins = fs.readdirSync(adminRoot); }
  catch (error: any) { if (error?.code === "ENOENT") admins = []; else throw new Error("无法读取 Git 工作区状态目录。", { cause: error }); }
  const linked = admins.map(name => {
    const admin = path.join(adminRoot, name);
    const pointer = readOptional(path.join(admin, "gitdir"));
    if (!pointer || !pointer.trim() || /[\r\n\0]/.test(pointer.trim())) throw new Error("Git 工作区登记身份未知。");
    return { admin, worktree: path.dirname(path.resolve(admin, pointer.trim())) };
  });
  for (const worktree of worktrees) {
    if (worktree.bare) continue;
    const found = linked.filter(row => samePath(row.worktree, worktree.path));
    if (found.length > 1) throw new Error("Git 工作区登记身份冲突。");
    let admin = found[0]?.admin;
    if (!admin) {
      const actual = await runGitPullRequest(["rev-parse", "--path-format=absolute", "--git-dir"], worktree.path);
      if (actual.code !== 0 || !samePath(text(actual.stdout), commonDir)) throw new Error("Git 工作区操作状态未知。");
      admin = commonDir;
    }
    for (const name of ["rebase-merge/head-name", "rebase-apply/head-name", "BISECT_START"]) {
      if (name === "BISECT_START") {
        try { fs.statSync(path.join(admin, "BISECT_LOG")); }
        catch (error: any) { if (error?.code === "ENOENT") continue; throw error; }
      }
      if (name === "rebase-apply/head-name") {
        try { fs.statSync(path.join(admin, "rebase-apply", "applying")); continue; }
        catch (error: any) { if (error?.code !== "ENOENT") throw error; }
      }
      const value = readOptional(path.join(admin, name));
      if (value === null) {
        if (name === "BISECT_START") throw new Error("Git bisect 分支状态未知。");
        else {
          try { fs.statSync(path.dirname(path.join(admin, name))); throw new Error("Git rebase 分支状态未知。"); }
          catch (error: any) { if (error?.code !== "ENOENT") throw error; }
        }
        continue;
      }
      const branch = value.trim();
      if (!branch || /[\r\n\0]/.test(branch)) throw new Error("Git rebase 或 bisect 状态未知。");
      if (branch === ref || `refs/heads/${branch}` === ref) throw new Error("分支被 rebase 或 bisect 占用，不能删除。");
    }
    const updates = readOptional(path.join(admin, "rebase-merge", "update-refs"));
    if (updates !== null) {
      const lines = updates.replace(/\r\n/g, "\n").split("\n");
      if (lines.at(-1) === "") lines.pop();
      if (lines.length % 3 !== 0) throw new Error("Git rebase 引用状态未知。");
      for (let i = 0; i < lines.length; i += 3) {
        if (!lines[i].startsWith("refs/") || !isGitOid(lines[i + 1]) || !isGitOid(lines[i + 2])) throw new Error("Git rebase 引用状态未知。");
        if (lines[i] === ref) throw new Error("分支被 rebase 引用更新占用，不能删除。");
      }
    }
  }
}

async function graphql(cwd: string, query: string, variables: object) {
  const result = await runGh(["api", "graphql", "--hostname", "github.com", "--input", "-"], cwd, JSON.stringify({ query, variables }));
  let payload: any;
  try { payload = JSON.parse(result.stdout.toString("utf8")); } catch { throw new Error("GitHub 响应不可解析，引用状态未知。"); }
  if (result.code !== 0 || !payload || Array.isArray(payload.errors) && payload.errors.length) {
    const error: any = new Error(`GitHub 引用请求失败：${Array.isArray(payload?.errors) ? payload.errors.map((e: any) => String(e.message || "请求失败")).join("；") : result.stderr || `exit ${result.code}`}`);
    // A resolver error can occur after a mutation ran. Only explicit access,
    // protected-ref or old-OID rejection establishes a definite refusal.
    if (Array.isArray(payload?.errors) && payload.errors.length && payload.data && Object.prototype.hasOwnProperty.call(payload.data, "updateRefs")
      && payload.data.updateRefs === null && payload.errors.every((item: any) => {
        const code = String(item?.type || item?.extensions?.code || "").toUpperCase();
        const message = String(item?.message || "");
        return code === "FORBIDDEN" || /(?:protected branch|protected ref|permission denied|beforeoid.*(?:mismatch|does not match)|(?:expected|old) (?:oid|sha|object).*(?:mismatch|does not match))/i.test(message);
      })) error.graphqlRejected = true;
    throw error;
  }
  return payload.data;
}

const QUERY = `query BranchRemoval($owner:String!,$repo:String!,$ref:String!){repository(owner:$owner,name:$repo){id nameWithOwner defaultBranchRef{name} ref(qualifiedName:$ref){name target{oid}}}}`;
const UPDATE = `mutation BranchRemoval($input:UpdateRefsInput!){updateRefs(input:$input){clientMutationId}}`;

async function readRemote(cwd: string, target: GithubTarget, ref: string) {
  const data = await graphql(cwd, QUERY, { owner: target.owner, repo: target.repo, ref });
  const repo = data?.repository;
  if (!repo || typeof repo.id !== "string" || !repo.id || String(repo.nameWithOwner || "").toLowerCase() !== `${target.owner}/${target.repo}`.toLowerCase()
      || typeof repo.defaultBranchRef?.name !== "string" || !repo.defaultBranchRef.name)
    throw new Error("GitHub 仓库或默认分支身份未核实。");
  if (repo.ref !== null && (!repo.ref || !oid(repo.ref.target?.oid))) throw new Error("GitHub 分支引用身份未核实。");
  return { repositoryId: repo.id, defaultBranch: repo.defaultBranchRef.name, remoteOid: repo.ref ? repo.ref.target.oid.toLowerCase() : null };
}

async function localState(cwd: string, branch: string, selectedWorktree: string) {
  const ref = `refs/heads/${branch}`;
  if (branch.startsWith("-")) throw new Error("分支引用名不合法。");
  const valid = await runGitPullRequest(["check-ref-format", "--branch", branch], cwd);
  if (valid.code !== 0) throw new Error("分支引用名不合法。");
  const symbolic = await runGitPullRequest(["symbolic-ref", "--quiet", ref], cwd);
  if (symbolic.code !== 1) throw new Error(symbolic.code === 0 ? "本地分支是符号引用，不能删除。" : "本地分支引用类型未知。");
  const query = await runGitPullRequest(["rev-parse", "--verify", "--quiet", ref], cwd);
  if (query.code !== 0 && query.code !== 1) throw new Error("本地分支引用查询失败。");
  const localOid = query.code === 1 ? null : text(query.stdout).toLowerCase();
  if (localOid && !isGitOid(localOid)) throw new Error("本地分支引用身份未核实。");
  const worktrees = listWorktrees(cwd);
  if (!worktrees.ok) throw new Error(`无法核实其他 worktree：${worktrees.error}`);
  if (worktrees.worktrees.some(row => row.branch === branch && (!selectedWorktree || !samePath(row.path, selectedWorktree))))
    throw new Error("分支正在其他 worktree 使用，不能删除本地引用。");
  await assertNoReservedBranch(cwd, ref, worktrees.worktrees);
  if (!localOid) return { localOid, mergeBase: "", mergeRef: "" };
  const upstream = await runGitPullRequest(["for-each-ref", "--format=%(upstream)", ref], cwd);
  if (upstream.code !== 0) throw new Error("无法核实本地分支上游。");
  const comparison = text(upstream.stdout) || "HEAD";
  let mergeRef = comparison;
  if (comparison === "HEAD") {
    const head = await runGitPullRequest(["symbolic-ref", "--quiet", "HEAD"], cwd);
    if (head.code !== 0 && head.code !== 1) throw new Error("无法核实当前分支。");
    mergeRef = head.code === 0 ? `HEAD:${text(head.stdout)}` : "HEAD:detached";
  }
  const resolved = await runGitPullRequest(["rev-parse", "--verify", `${comparison}^{commit}`], cwd);
  const mergeBase = text(resolved.stdout).toLowerCase();
  if (resolved.code !== 0 || !isGitOid(mergeBase)) throw new Error("无法核实本地分支的合并基准。");
  const merged = await runGitPullRequest(["merge-base", "--is-ancestor", localOid, mergeBase], cwd);
  if (merged.code !== 0) throw new Error(merged.code === 1 ? "本地分支尚未合并，不能按普通删除移除。" : "本地分支合并状态未知。");
  return { localOid, mergeBase, mergeRef };
}

/** Exact refs and OIDs are read before human review; no local or remote write. */
export async function previewBranchReferences(options: { cwd: string; selectedWorktree: string; branch: string; base: string; remoteName: string; registeredRemoteUrl: string; selection: { local: boolean; remote: boolean } }): Promise<BranchReferencePreview> {
  const { cwd, branch, base, remoteName, registeredRemoteUrl, selectedWorktree, selection } = options;
  if (!selection.local && !selection.remote) throw new Error("未选择分支引用。");
  if (!branch || branch === base || ["main", "master"].includes(branch)) throw new Error("主线或祖先分支不能删除。");
  if (branch.startsWith("-") || (await runGitPullRequest(["check-ref-format", "--branch", branch], cwd)).code !== 0)
    throw new Error("分支引用名不合法。");
  const ref = `refs/heads/${branch}`;
  const local = selection.local ? await localState(cwd, branch, selectedWorktree) : { localOid: null, mergeBase: "", mergeRef: "" };
  if (!selection.remote) return { cwd, branch, ref, base, remoteName, registeredRemoteUrl: "", target: null, selectedWorktree,
    selection: { ...selection }, ...local, repositoryId: null, defaultBranch: null, remoteOid: null };
  if (!remoteName || remoteName.startsWith("-") || /[\x00-\x1f]/.test(remoteName)) throw new Error("登记的 Git 远端名称不合法。");
  const registered = normalizeGithubTarget(registeredRemoteUrl);
  if (!registered) throw new Error("登记的 GitHub 仓库身份不可用。");
  const origin = await runGitPullRequest(["remote", "get-url", remoteName], cwd);
  const current = origin.code === 0 ? normalizeGithubTarget(text(origin.stdout)) : undefined;
  if (!current || current.repoSelector.toLowerCase() !== registered.repoSelector.toLowerCase()) throw new Error("实际 Git 远端与登记仓库不一致。");
  const push = await resolveConfirmedPushTargets(runGitPullRequest, cwd, remoteName, registered);
  if (!push.ok) throw new Error(push.reason || "GitHub 写入仓库身份未核实。");
  const remote = await readRemote(cwd, registered, ref);
  if (remote.defaultBranch === branch) throw new Error("GitHub 默认分支不能删除。");
  return { cwd, branch, ref, base, remoteName, registeredRemoteUrl: registered.displayUrl, target: registered, selectedWorktree, selection: { ...selection }, ...local,
    ...remote, remoteOid: selection.remote ? remote.remoteOid : null };
}

export async function recheckBranchReferences(frozen: BranchReferencePreview) {
  const current = await previewBranchReferences({ cwd: frozen.cwd, selectedWorktree: frozen.selectedWorktree, branch: frozen.branch,
    base: frozen.base, remoteName: frozen.remoteName, registeredRemoteUrl: frozen.registeredRemoteUrl, selection: frozen.selection });
  if (JSON.stringify(current) !== JSON.stringify(frozen)) throw new Error("分支引用、合并状态或仓库身份已变化，请重新审核。");
}

export async function deleteLocalBranchReference(frozen: BranchReferencePreview, assertCurrent: () => void) {
  if (!frozen.selection.local || frozen.ref !== `refs/heads/${frozen.branch}`) throw new Error("本地分支引用身份未核实。");
  if (!frozen.localOid) return { state: "absent" as const };
  const current = await localState(frozen.cwd, frozen.branch, "");
  if (current.localOid !== frozen.localOid || current.mergeBase !== frozen.mergeBase || current.mergeRef !== frozen.mergeRef)
    throw new Error("本地分支或合并状态已变化，请重新审核。");
  assertCurrent();
  const symbolic = await runGitPullRequest(["symbolic-ref", "--quiet", frozen.ref], frozen.cwd);
  if (symbolic.code !== 1) throw new Error("本地分支引用类型已变化或未知，请重新审核。");
  assertCurrent();
  try {
    const result = await runGitPullRequest(["update-ref", "--no-deref", "-d", frozen.ref, frozen.localOid], frozen.cwd);
    if (result.code !== 0) {
      const error: any = new Error(`本地引用删除失败：${result.stderr || `exit ${result.code}`}`);
      if (/cannot lock ref.*(?:is at .* but expected|reference already exists)/i.test(result.stderr)) error.refRejected = true;
      throw error;
    }
    const verify = await observeBranchReference(frozen, "local");
    if (verify.state !== "absent") throw new Error("本地引用删除结果未核实。");
  } catch (error: any) { if (error && typeof error === "object" && !error.refRejected) error.refMutationSent = true; throw error; }
  return { state: "deleted" as const };
}

export async function deleteRemoteBranchReference(frozen: BranchReferencePreview, requestId: string, assertCurrent: () => void) {
  if (!frozen.selection.remote || frozen.ref !== `refs/heads/${frozen.branch}`) throw new Error("GitHub 分支引用身份未核实。");
  if (!frozen.remoteOid) return { state: "absent" as const };
  if (!frozen.target || !frozen.repositoryId) throw new Error("GitHub 仓库身份未核实。");
  const currentBefore = await previewBranchReferences({ cwd: frozen.cwd, selectedWorktree: frozen.selectedWorktree, branch: frozen.branch,
    base: frozen.base, remoteName: frozen.remoteName, registeredRemoteUrl: frozen.registeredRemoteUrl, selection: { local: false, remote: true } });
  if (currentBefore.repositoryId !== frozen.repositoryId || currentBefore.defaultBranch !== frozen.defaultBranch || currentBefore.remoteOid !== frozen.remoteOid)
    throw new Error("GitHub 分支或仓库身份已变化，请重新审核。");
  const input = { repositoryId: frozen.repositoryId, clientMutationId: requestId,
    refUpdates: [{ name: frozen.ref, beforeOid: frozen.remoteOid, afterOid: "0000000000000000000000000000000000000000", force: false }] };
  assertCurrent();
  try {
    const data = await graphql(frozen.cwd, UPDATE, { input });
    if (!data?.updateRefs || data.updateRefs.clientMutationId !== requestId) throw new Error("GitHub 引用删除回执未核实。");
    const current = await readRemote(frozen.cwd, frozen.target, frozen.ref);
    if (current.repositoryId !== frozen.repositoryId || current.remoteOid !== null) throw new Error("GitHub 引用删除后的状态未核实。");
  } catch (error: any) { if (error && typeof error === "object" && !error.graphqlRejected) error.refMutationSent = true; throw error; }
  return { state: "deleted" as const };
}

/** Read only: absence resolves current state without claiming which request removed it. */
export async function observeBranchReference(frozen: BranchReferencePreview, kind: "local" | "github") {
  if (kind === "local") {
    const symbolic = await runGitPullRequest(["symbolic-ref", "--quiet", frozen.ref], frozen.cwd);
    if (symbolic.code === 0) return { state: "present" as const };
    if (symbolic.code !== 1) throw new Error("本地引用当前类型未知。");
    const result = await runGitPullRequest(["rev-parse", "--verify", "--quiet", frozen.ref], frozen.cwd);
    if (result.code === 1) return { state: "absent" as const };
    if (result.code === 0 && isGitOid(text(result.stdout))) return { state: "present" as const, oid: text(result.stdout).toLowerCase() };
    throw new Error("本地引用当前状态未知。");
  }
  if (!frozen.target) throw new Error("GitHub 仓库身份未核实。");
  const result = await readRemote(frozen.cwd, frozen.target, frozen.ref);
  if (result.repositoryId !== frozen.repositoryId) throw new Error("GitHub 仓库身份已变化。");
  return result.remoteOid ? { state: "present" as const, oid: result.remoteOid } : { state: "absent" as const };
}
