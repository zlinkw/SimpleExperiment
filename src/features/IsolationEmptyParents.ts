import * as path from "node:path";
import { randomBytes } from "node:crypto";
import { cleanupDigest, cleanupError, cleanupRelative, type CleanupNode, type CleanupPorts, type CleanupPreview } from "./PlanCleanup";
import { reviewedBackendQueue } from "./SyncScopeDelete";

export type EmptyParentPreview = { token: string; digest: string; operationId: string; node: CleanupNode; sourceIsolationTokens: string[];
  nativeReviewRequired?: boolean;
  nativeBackendGroup?: string; nativeReviewId?: string; rootIdentity?: Record<string, unknown>; recoverySshBinding?: Record<string, unknown>;
  confirmationPaths: string[]; confirmations: number; targets: Array<{ absolutePath: string; type: "directory" }>;
  confirmationTargets: Array<{ absolutePath: string; type: "file" | "directory" }> };
type Ports = Pick<CleanupPorts, "sftp" | "currentNode">;
async function current(ports: Ports, node: CleanupNode) {
  if (ports.currentNode && cleanupDigest({ ...await ports.currentNode(node.id), error: undefined }) !== cleanupDigest({ ...node, error: undefined }))
    cleanupError("SERVER_IDENTITY_CHANGED");
}
export async function currentParentsAbsent(ports: Ports, row: Pick<EmptyParentPreview, "targets" | "node" | "rootIdentity" | "recoverySshBinding">, assertCurrent?: () => void): Promise<boolean> {
  if (!row.targets.length) return true;
  if (row.node.kind === "remote" && !row.node.sshBinding && !row.recoverySshBinding) return false;
  await current(ports, row.node); assertCurrent?.();
  const paths = row.targets.map((target, index) => {
    const rel = (row.node.kind === "local" ? path : path.posix).relative(row.node.root, target.absolutePath).replace(/\\/g, "/");
    return { key: String(index), relativePath: cleanupRelative(rel), type: "directory" };
  });
  for (let offset = 0; offset < paths.length; offset += 5000) {
    const targets = paths.slice(offset, offset + 5000), observationId = "empty-" + randomBytes(12).toString("hex");
    const response = await ports.sftp("files.cleanup.observeBatch", { node: row.node, rootIdentity: row.rootIdentity,
      observationId, targets, readConcurrency: 1,
      ...(row.recoverySshBinding ? { expectedRecoverySshBinding: row.recoverySshBinding } : {}) }, assertCurrent);
    assertCurrent?.();
    const answers = new Map<string, any>(), duplicates = new Set<string>();
    if (Array.isArray(response?.observations)) for (const item of response.observations) {
      if (typeof item?.key !== "string") continue;
      if (answers.has(item.key)) duplicates.add(item.key); else answers.set(item.key, item);
    }
    const valid = response?.ok === true && response.observationId === observationId && response.capabilities?.batchCleanupObservation === 1
      && cleanupDigest(response.rootIdentity) === cleanupDigest(row.rootIdentity) && Array.isArray(response.observations)
      && response.observations.length === targets.length && targets.every(target => {
        const item = answers.get(target.key);
        return !duplicates.has(target.key) && item && item.relativePath === target.relativePath && item.type === target.type && ["gone", "present", "replaced"].includes(item.status)
          && item.executorsChecked === true && Array.isArray(item.executors) && !item.executors.length && !item.error
          && (row.node.kind !== "local" || item.executorScope === "local_managed_cleanup_and_pending");
      });
    if (!valid) return false;
    if (response.observations.some((item: any) => item.status !== "gone")) throw new Error("目标已变化，原审核失效，请重新预览。");
  }
  return true;
}
export async function observeEmptyParent(ports: Ports, row: EmptyParentPreview, assertCurrent?: () => void): Promise<{ state: "completed" | "unknown" | "failed"; error?: string }> {
  await current(ports, row.node); assertCurrent?.();
  const status = await ports.sftp("files.cleanup.status", { token: row.token, backendDigest: row.digest }, assertCurrent);
  if (status?.token !== row.token || status.digest !== row.digest || status.operationId !== row.operationId || status.statusQueryError
      || cleanupDigest(status.rootIdentity) !== cleanupDigest(row.rootIdentity)) return { state: "unknown" };
  if (status.parentExecutorFailed) {
    const failure = status.parentExecutorFailed;
    const ended = failure.notStarted === true || Number.isInteger(failure.exitCode)
      && (row.node.kind === "local" && failure.endProof === "local_managed_exit" || row.node.kind === "remote" && failure.endProof === "remote_window_exit")
    return ended ? { state: "failed", error: String(failure.code || "CLEANUP_FAILED")
      + (Number.isInteger(failure.exitCode) ? `（退出码 ${failure.exitCode}）` : "") } : { state: "unknown" };
  }
  if (status.isolationParentsCompleted !== true || status.parentReceipt?.operationId !== row.operationId
      || status.parentReceipt?.action !== "prune-isolation-parents" || status.parentReceipt?.phase !== "completed"
      || !(status.notStarted === true || status.parentReceipt.exitCode === 0)) return { state: "unknown" };
  try { return { state: await currentParentsAbsent(ports, row, assertCurrent) ? "completed" : "unknown" }; }
  catch (error: any) {
    if (String(error?.message || error).includes("目标已变化，原审核失效")) return { state: "failed", error: "目标已变化，原审核失效，请重新预览。" };
    throw error;
  }
}
export async function previewEmptyParents(ports: Ports, preview: CleanupPreview, forReplacement: boolean, assertCurrent?: () => void,
  onNodeError?: (node: CleanupNode, error: unknown) => void): Promise<EmptyParentPreview[]> {
  if (preview.action !== "isolate") cleanupError("NOT_ISOLATED_OPERATION");
  const groups = new Map<string, typeof preview.rows>();
  for (const row of preview.rows.filter(row => row.disposition === "isolate")) {
    if (!row.backendToken || !row.rootIdentity || !/^clean_dir\/job-[a-f0-9]{48}\//.test(row.destination)) {
      if (!onNodeError) cleanupError("INVALID_ISOLATION_BINDING");
      onNodeError(row.node, new Error("隔离目标身份未核实")); continue;
    }
    const key = cleanupDigest([row.node, row.destination.split("/")[1]]);
    const group = groups.get(key); if (group) group.push(row); else groups.set(key, [row]);
  }
  const result: EmptyParentPreview[] = [];
  for (const rows of groups.values()) {
    try {
    const node = rows[0].node; await current(ports, node); assertCurrent?.();
    const sourceIsolationTokens = [...new Set(rows.map(row => row.backendToken!))];
    const answer = await ports.sftp("files.cleanup.isolationParentsPreview", { isolationTokens: sourceIsolationTokens, forReplacement,
      finalizedDestinations: rows.map(row => ({ token: row.backendToken, destination: row.destination, ...(forReplacement ? { type: row.type } : {}) })) }, assertCurrent);
    assertCurrent?.();
    if (answer?.eligible === false) continue;
    const allowed = new Set<string>();
    const absolute = (relative: string) => node.kind === "local" ? path.join(node.root, relative) : path.posix.join(node.root, relative);
    for (const row of rows) {
      const parts = cleanupRelative(row.destination).split("/"); parts.pop();
      while (parts.length >= 2) { allowed.add(absolute(parts.join("/"))); parts.pop(); }
    }
    const parents = Array.isArray(answer?.targets) ? answer.targets : [];
    const expected = [...parents.map((row: any) => row.absolutePath), ...(forReplacement ? [...new Set(rows.map(row => absolute(row.destination)))] : [])];
    if (answer?.isolationParentCleanup !== true || answer?.safety?.emptyDirectoriesOnly !== 1 || answer?.safety?.doubleConfirmation !== 1
        || answer?.safety?.parentCwdRequired !== 1 || cleanupDigest(answer.rootIdentity) !== cleanupDigest(rows[0].rootIdentity)
        || cleanupDigest(answer.sourceIsolationTokens) !== cleanupDigest(sourceIsolationTokens)
        || typeof answer.token !== "string" || typeof answer.digest !== "string" || typeof answer.operationId !== "string" || !answer.operationId
        || !Array.isArray(answer.targets) || (!parents.length && !forReplacement)
        || parents.some((row: any) => row.type !== "directory" || !allowed.has(row.absolutePath))
        || new Set(parents.map((row: any) => row.absolutePath)).size !== parents.length
        || cleanupDigest(answer.confirmationPaths) !== cleanupDigest(expected)) cleanupError("SFTP_EMPTY_PARENT_PROTOCOL_REQUIRED", "空目录清理需要 SimpleSFTP 0.2.116 的精确路径双确认协议；未执行删除。");
    result.push({ token: answer.token, digest: answer.digest, operationId: answer.operationId, node, rootIdentity: answer.rootIdentity, sourceIsolationTokens, confirmationPaths: expected,
      ...(answer.recoverySshBinding || answer.node?.sshBinding ? { recoverySshBinding: answer.recoverySshBinding || answer.node.sshBinding } : {}),
      nativeReviewRequired: answer.humanReviewRequired === true || answer.branchRelated === true,
      confirmations: 0, targets: parents.map((row: any) => ({ absolutePath: row.absolutePath, type: "directory" })),
      confirmationTargets: expected.map(absolutePath => ({ absolutePath,
        type: allowed.has(absolutePath) ? "directory" : rows.find(row => absolute(row.destination) === absolutePath)!.type })) });
    } catch (error) {
      assertCurrent?.();
      if (!onNodeError) throw error;
      onNodeError(rows[0].node, error);
    }
  }
  return result;
}
export async function confirmEmptyParents(ports: Ports, previews: EmptyParentPreview[], phase: number, assertCurrent?: () => void): Promise<void> {
  for (const row of previews) {
    await current(ports, row.node);
    assertCurrent?.();
    if (row.confirmations === phase) continue;
    await ports.sftp("files.cleanup.confirm", { token: row.token, digest: row.digest, phase, confirm: true, exactTargets: row.confirmationPaths }, assertCurrent);
    row.confirmations = phase;
  }
}
export async function executeEmptyParents(ports: Ports, previews: EmptyParentPreview[], assertCurrent?: () => void): Promise<Array<{ token: string; state: "accepted" | "completed" | "failed" | "unknown" | "unsent"; removed?: number; error?: string }>> {
  const groups = new Map(previews.map(row => [row.token, row.nativeBackendGroup || row.token]));
  const queue = reviewedBackendQueue(groups);
  return Promise.all(previews.map(async (row, index) => {
    let output: { token: string; state: "accepted" | "completed" | "failed" | "unknown" | "unsent"; removed?: number; error?: string } =
      { token: row.token, state: "unsent", error: "同一节点前一批次尚未结束，未发送；请查询后继续。" };
    if (row.nativeReviewRequired && !row.nativeBackendGroup)
      return { token: row.token, state: "failed" as const, error: "审核节点分组缺失，未发送。" };
    await queue(row.token, async () => {
    let requested = false;
    try {
      await current(ports, row.node);
      if (row.confirmations !== 2) cleanupError("CONFIRM_REQUIRED");
      assertCurrent?.();
      requested = true;
      const result = await ports.sftp("files.cleanup.execute", { token: row.token, digest: row.digest, index: 0 }, assertCurrent);
      if (result?.state === "accepted" && result.token === row.token && result.operationId === row.operationId && row.operationId) {
        output = { token: row.token, state: "accepted" };
        if (!row.nativeBackendGroup || !previews.slice(index + 1).some(other => other.nativeBackendGroup === row.nativeBackendGroup)) return true;
        {
          assertCurrent?.();
          const status = await ports.sftp("files.cleanup.status", { token: row.token, backendDigest: row.digest }, assertCurrent);
          if (status?.token !== row.token || status.digest !== row.digest || status.operationId !== row.operationId
              || cleanupDigest(status.rootIdentity) !== cleanupDigest(row.rootIdentity) || status.statusQueryError) {
            output = { token: row.token, state: "unknown", error: "执行窗口或缺失状态未核实，请重新查询。" };
            return false;
          }
          if (status.isolationParentsCompleted === true && !status.parentExecutorFailed
              && status.parentReceipt?.operationId === row.operationId && status.parentReceipt?.action === "prune-isolation-parents"
              && status.parentReceipt?.phase === "completed" && (status.notStarted === true || status.parentReceipt?.exitCode === 0)
              && await currentParentsAbsent(ports, row, assertCurrent)) {
            output = { token: row.token, state: "completed", removed: Number(status.parentReceipt?.emptyDirectoriesRemoved || 0) }; return true;
          }
          if (status.parentExecutorFailed) {
            const failure = status.parentExecutorFailed;
            const ended = failure.notStarted === true || Number.isInteger(failure.exitCode)
              && (row.node.kind === "local" && failure.endProof === "local_managed_exit"
                || row.node.kind === "remote" && failure.endProof === "remote_window_exit");
            if (!ended) { output = { token: row.token, state: "unknown", error: "执行器退出状态未核实，请重新查询。" }; return false; }
            const absent = status.isolationParentsCompleted === true && await currentParentsAbsent(ports, row, assertCurrent).catch(() => false);
            output = { token: row.token, state: "failed", error: String(status.parentExecutorFailed.code || "清理执行器失败")
              + (Number.isInteger(status.parentExecutorFailed.exitCode) ? `（退出码 ${status.parentExecutorFailed.exitCode}）` : "")
              + (absent ? "；目标已确认不存在。" : "；目标状态请重新查询。")
              + (status.failureLogError ? " 失败记录写入失败。" : " 详细输出如曾记录，仅在当时会话日志中可见。") }; return false;
          }
          if (status.parentOutcome !== "executing") {
            output = { token: row.token, state: "unknown", error: "执行状态未核实，请重新查询。" }; return false;
          }
          return false;
        }
      }
      if (result?.state === "completed" && result.receipt?.phase === "completed"
        && result.receipt?.action === "prune-isolation-parents" && result.receipt?.operationId === row.operationId && row.operationId
        && (result.notStarted === true || result.receipt.exitCode === 0) && await currentParentsAbsent(ports, row, assertCurrent)) {
        output = { token: row.token, state: "completed", removed: Number(result.receipt.emptyDirectoriesRemoved || 0) }; return true;
      }
      cleanupError("EMPTY_PARENT_CLEANUP_UNVERIFIED");
    } catch (error: any) {
      const notStarted = error?.sftpNotStarted === true || error?.apiData?.notStarted === true;
      output = { token: row.token, state: requested && !notStarted ? "unknown" : "failed", error: error instanceof Error ? error.message : String(error) }; return false;
    }
    }, () => {});
    return output;
  }));
}
