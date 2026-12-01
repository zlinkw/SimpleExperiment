import { businessError, emit, optionalApi } from "./Support";

export async function serverList(): Promise<number> {
  const [status,gpu,servers]=await Promise.all([optionalApi("status"),optionalApi("gpu.list"),optionalApi("server.testAll",{refresh:false})]);
  const serverRecord=asRecord(servers), rows=arrayOf(serverRecord.rows);
  if ((servers === null || serverRecord.ok === false) && !rows.length && asRecord(asRecord(status).topology).workerCount !== 0)
    throw businessError("SERVER_LIST_UNVERIFIED：无法取得配置的 Worker。", String(serverRecord.error || ""));
  emit(collectServers(gpu,servers));return 0;
}
function collectServers(gpu: unknown, servers: unknown): Array<{ id: string; online: string; ssh: string; gpu: string; error?: string }> {
  const byId = new Map<string, { id: string; online: string; ssh: string; gpu: string; error?: string }>();
  const upsert = (id: string, patch: Partial<{ online: string; ssh: string; gpu: string; error: string }>) => {
    if (!id) return;
    const prev = byId.get(id) || { id, online: "unknown", ssh: "unknown", gpu: "unknown" };
    byId.set(id, { ...prev, ...patch, id });
  };
  const gpuRecord = asRecord(asRecord(gpu).gpu || gpu);
  const serverRecord = asRecord(servers);
  for (const item of arrayOf(serverRecord.rows)) {
    const record = asRecord(item);
    const id = String(record.serverId || record.id || "");
    upsert(id, {
      online: record.status === "ok" ? "online" : String(record.status || "unknown"),
      ssh: record.host ? `${record.user ? String(record.user) + "@" : ""}${record.host}:${record.port}` : "configured",
      ...(serverRecord.ok === false && serverRecord.error ? { error: String(serverRecord.error) } : {}),
    });
  }
  for (const [id, value] of Object.entries(gpuRecord)) {
    if (!byId.has(id)) continue;
    const gpus = Array.isArray(value) ? value : asRecord(value).gpus;
    if (Array.isArray(gpus) && gpus.length) upsert(id, { gpu: `${gpus.length}` });
  }
  return Array.from(byId.values());
}

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
