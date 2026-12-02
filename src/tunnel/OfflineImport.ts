import * as fs from "fs/promises";
import * as path from "path";

export interface OfflineBundle {
  schemaVersion: number;
  importedFrom?: string;
  lastImportedAt?: string;
  snapshot?: unknown;
  results?: unknown;
  diagnostics?: unknown;
  auditTail?: unknown;
  qualityGate?: unknown;
  paperTable?: unknown;
}

export interface OfflineImportResult {
  ok: boolean;
  bundle?: OfflineBundle;
  error?: string;
}

export async function importOfflineBundle(sourcePath: string): Promise<OfflineImportResult> {
  try {
    const stat = await fs.stat(sourcePath);
    if (!stat.isDirectory() && !stat.isFile()) throw new Error(`离线来源不是文件或目录：${sourcePath}`);
    const bundle = stat.isDirectory() ? await importOfflineDirectory(sourcePath) : await readOptionalJson(sourcePath);
    if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
      throw new Error(`离线文件不存在或格式无效：${sourcePath}`);
    }
    if (!stat.isDirectory() && Object.hasOwn(bundle, "snapshot")) {
      assertSnapshotShape((bundle as Record<string, unknown>).snapshot, sourcePath);
    }
    if (!Number.isInteger((bundle as OfflineBundle).schemaVersion)) throw new Error("offline bundle missing schemaVersion");
    if (!hasOfflineContent(bundle as Record<string, unknown>)) throw new Error("离线来源没有可导入内容。");
    return {
      ok: true,
      bundle: {
        ...(bundle as OfflineBundle),
        importedFrom: sourcePath,
        lastImportedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { ok: false, error: `离线来源不存在：${sourcePath}` };
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function hasOfflineContent(bundle: Record<string, unknown>): boolean {
  return Object.entries(bundle).some(([field, value]) => {
    if (["schemaVersion", "importedFrom", "lastImportedAt"].includes(field)) return false;
    if (value === undefined || value === null) return false;
    if (typeof value === "string") return value.trim().length > 0;
    return true;
  });
}

function assertSnapshotShape(snapshot: unknown, source: string): void {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new Error(`离线快照格式无效：${source}`);
  }
}

async function importOfflineDirectory(dir: string): Promise<OfflineBundle> {
  const snapshotFile = path.join(dir, "cluster_snapshot.json");
  const snapshot = await readOptionalJson(snapshotFile);
  if (snapshot !== undefined) assertSnapshotShape(snapshot, snapshotFile);
  const diagnostics = await readOptionalJson(path.join(dir, "diagnostics.json"));
  const auditTail = await readOptionalText(path.join(dir, "audit_tail.jsonl"));
  const results = await readOptionalJson(path.join(dir, "results_summary.json"));
  const qualityGate = await readOptionalJson(path.join(dir, "quality_gate.json"));
  const paperTable = await readOptionalJson(path.join(dir, "paper_table.json"));
  return {
    schemaVersion: Number((snapshot as { schemaVersion?: number } | undefined)?.schemaVersion || 1),
    snapshot,
    diagnostics,
    auditTail,
    results,
    qualityGate,
    paperTable,
  };
}

async function readOptionalJson(file: string): Promise<unknown | undefined> {
  const text = await readOptionalText(file);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`离线 JSON 文件损坏：${file}：${error instanceof Error ? error.message : String(error)}`);
  }
}

async function readOptionalText(file: string): Promise<string | undefined> {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new Error(`读取离线文件失败：${file}：${error instanceof Error ? error.message : String(error)}`);
  }
}
