import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { ensureProjectManagedDirectory, projectStateFile, withProjectStateMigrationLease } from "./ProjectStatePaths";
import { atomicWriteText } from "../state/StateStore";

export interface CodeSyncProofBinding {
  workerId: string;
  projectId: string;
  routeDigest: string;
  manifestDigest: string;
  scopeSignature: string;
  expectedFiles?: number;
}
interface Receipt extends CodeSyncProofBinding {
  schemaVersion: 1;
  operationId: string;
  stage: "possible-send" | "terminal";
}

const hex = /^[a-f0-9]{64}$/;
const operation = /^code-sync-proof-[A-Za-z0-9._:-]{1,104}$/;
const same = (a: CodeSyncProofBinding, b: CodeSyncProofBinding) =>
  a.workerId === b.workerId && a.projectId === b.projectId && a.routeDigest === b.routeDigest
  && a.manifestDigest === b.manifestDigest && a.scopeSignature === b.scopeSignature
  && (a.expectedFiles === undefined || b.expectedFiles === undefined || a.expectedFiles === b.expectedFiles);

function validBinding(v: any): v is CodeSyncProofBinding {
  return typeof v?.workerId === "string" && !!v.workerId && v.workerId.length <= 160
    && typeof v.projectId === "string" && !!v.projectId && v.projectId.length <= 4096
    && (v.expectedFiles === undefined || Number.isSafeInteger(v.expectedFiles) && v.expectedFiles > 0)
    && [v.routeDigest, v.manifestDigest, v.scopeSignature].every(s => typeof s === "string" && hex.test(s));
}
function receiptPath(root: string, workerId: string) {
  const workerKey = createHash("sha256").update(workerId).digest("hex");
  return projectStateFile(root, "simple-experiment", "code-sync-proof-intents", workerKey + ".json");
}
async function readReceipt(file: string, workerId: string): Promise<Receipt | undefined> {
  let info: Awaited<ReturnType<typeof fs.lstat>>;
  try { info = await fs.lstat(file); }
  catch (error: any) { if (error?.code === "ENOENT") return undefined; throw error; }
  if (!info.isFile() || info.isSymbolicLink() || info.nlink > 1 || info.size > 16384)
    throw new Error("代码同步登记记录身份未核实；未发送新请求。");
  const parent = path.dirname(file);
  if (path.normalize(await fs.realpath(file)) !== path.join(await fs.realpath(parent), path.basename(file)))
    throw new Error("代码同步登记记录路径已变化；未发送新请求。");
  const handle = await fs.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  let row: any;
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.nlink > 1 || opened.size > 16384 || opened.dev !== info.dev || opened.ino !== info.ino)
      throw new Error("代码同步登记记录读取期间已变化；未发送新请求。");
    const bytes = Buffer.alloc(opened.size + 1);
    const result = await handle.read(bytes, 0, bytes.length, 0);
    if (result.bytesRead !== opened.size) throw new Error("代码同步登记记录长度变化；未发送新请求。");
    row = JSON.parse(bytes.subarray(0, result.bytesRead).toString("utf8"));
  } finally { await handle.close(); }
  if (!validBinding(row) || (row as Receipt).schemaVersion !== 1 || row.workerId !== workerId
    || typeof (row as Receipt).operationId !== "string" || !operation.test((row as Receipt).operationId)
    || !["possible-send", "terminal"].includes((row as Receipt).stage))
    throw new Error("代码同步登记记录不完整；未发送新请求。");
  return row as Receipt;
}
function checkPending(row: Receipt | undefined, binding: CodeSyncProofBinding) {
  if (!row || row.stage !== "possible-send") return undefined;
  if (!same(row, binding))
    throw new Error("CODE_SYNC_PROOF_PENDING_CONFLICT: 原操作 " + row.operationId + " 的 Worker、代码或路径绑定已变化；未覆盖或发送新登记。");
  return row;
}

/** Checking the original target is read-only. Missing records are never
 * inferred after a failed read or malformed binding. */
export async function pendingWorkerCodeSyncBinding(root: string, binding: CodeSyncProofBinding) {
  if (!validBinding(binding)) throw new Error("代码同步登记绑定无效；未发送新请求。");
  const file = receiptPath(root, binding.workerId);
  const parent = path.dirname(file);
  try {
    const actual = await fs.realpath(parent);
    const expected = path.join(await fs.realpath(root), path.relative(root, parent));
    if (path.normalize(actual) !== path.normalize(expected))
      throw new Error("代码同步登记目录路径已变化；未发送新请求。");
  } catch (error: any) { if (error?.code === "ENOENT") return undefined; throw error; }
  const row = await readReceipt(file, binding.workerId);
  if (row?.stage !== "possible-send") return undefined;
  if (row.projectId !== binding.projectId || row.routeDigest !== binding.routeDigest)
    throw new Error("CODE_SYNC_PROOF_PENDING_CONFLICT: 原操作 " + row.operationId + " 的项目或 Worker 路径已变化；未查询或重发。");
  return row;
}

export async function pendingWorkerCodeSyncProof(root: string, binding: CodeSyncProofBinding): Promise<string | undefined> {
  return checkPending(await pendingWorkerCodeSyncBinding(root, binding), binding)?.operationId;
}

/** Claim-before-POST. A crash between local publication and the POST remains
 * outcome unknown; a later window must only ask about the original Worker ID. */
export async function beginWorkerCodeSyncProof(root: string, binding: CodeSyncProofBinding, proposedId: string, assertCurrent: () => void) {
  if (!validBinding(binding) || !operation.test(proposedId))
    throw new Error("代码同步登记绑定无效；未发送新请求。");
  const file = receiptPath(root, binding.workerId);
  await ensureProjectManagedDirectory(root, path.dirname(file));
  return withProjectStateMigrationLease(root, file, "code-sync-proof-intent", "记录原代码同步登记身份", async () => {
    assertCurrent();
    const existing = checkPending(await readReceipt(file, binding.workerId), binding);
    if (existing) return { operationId: existing.operationId, send: false };
    const receipt: Receipt = { schemaVersion: 1, ...binding, operationId: proposedId, stage: "possible-send" };
    await atomicWriteText(file, JSON.stringify(receipt) + "\n", { beforeRename: async () => assertCurrent() });
    return { operationId: proposedId, send: true };
  });
}

/** Only the freshly verified terminal response can retire this exact intent.
 * Quietly leaving an older completion alone cannot clear a newer claim. */
export async function finishWorkerCodeSyncProof(root: string, binding: CodeSyncProofBinding, operationId: string, assertCurrent: () => void) {
  if (!validBinding(binding) || !operation.test(operationId))
    throw new Error("代码同步登记终态绑定无效；保留原请求。");
  const file = receiptPath(root, binding.workerId);
  await ensureProjectManagedDirectory(root, path.dirname(file));
  await withProjectStateMigrationLease(root, file, "code-sync-proof-intent", "登记代码同步的确证终态", async () => {
    assertCurrent();
    const row = await readReceipt(file, binding.workerId);
    if (!row || row.operationId !== operationId || !same(row, binding) || row.stage === "terminal") return;
    await atomicWriteText(file, JSON.stringify({ ...row, stage: "terminal" }) + "\n", { beforeRename: async () => assertCurrent() });
  });
}
