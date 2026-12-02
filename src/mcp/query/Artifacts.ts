import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import { callApi, businessError, emit } from "./Support";
import { checkedProjectPath, fileExists, projectRoot, readOptionalJson } from "./ProjectData";
import { loadExperiments, localArtifactRecord, pickExperiment, type ExperimentRow } from "./Experiments";

export async function artifactList(experimentId: string, directory?: string, extension?: string): Promise<number> {
  if (directory === ".") directory = "";
  if (directory && (directory.startsWith("/") || directory.includes("\\") || directory.split("/").some(part => !part || part === "." || part === "..")))
    throw businessError("ARTIFACT_FILTER_DIRECTORY_INVALID");
  if (extension && (!/^\.?[^./\\]+$/.test(extension))) throw businessError("ARTIFACT_FILTER_EXTENSION_INVALID");
  const suffix = extension ? (extension.startsWith(".") ? extension : "." + extension).toLowerCase() : "";
  emit((await listArtifacts(experimentId)).filter(row => (!directory || row.path.startsWith(directory + "/"))
    && (!suffix || path.posix.extname(row.path).toLowerCase() === suffix)).map(({ local: _local, ...row }) => row));
  return 0;
}
export async function artifactInspect(id: string, match: "exact" | "name" = "exact"): Promise<number> {
  if (match !== "exact" && match !== "name") throw businessError("ARTIFACT_MATCH_INVALID：match 必须是 exact 或 name。");
  const artifact = await findArtifact(id, match);
  if (!artifact) throw businessError(`artifact not found: ${id}`);
  const local = artifact.local || "";
  const stat = local ? fs.statSync(local) : null;
  if (stat && !stat.isFile()) throw businessError("ARTIFACT_NOT_FILE: " + local);
  const remote = artifact.workerId ? (await workerInventory(artifact.workerId, artifact.path, true))[artifact.path] : undefined;
  if (artifact.workerId && !remote) throw businessError(`artifact not found on Worker: ${artifact.path}`);
  emit({ id, file: artifact.path, size: stat ? stat.size : remote ? remote.size : (artifact.size || ""),
    mtime: stat ? stat.mtime.toISOString() : remote ? new Date(remote.modifiedAtMs).toISOString() : "",
    hash: local ? crypto.createHash("sha256").update(fs.readFileSync(local)).digest("hex") : remote?.sha256 || "",
    ...(artifact.workerId ? { workerId: artifact.workerId } : {}) });
  return 0;
}
interface ArtifactRow { id: string; path: string; size: string; local?: string; workerId?: string; mtime?: string }
interface FileIdentity { size: number; modifiedAtMs: number; sha256?: string }

/** Validate each existing component before following it, including links to outside the project. */
function localArtifactPath(candidate: string): string {
  return checkedProjectPath(candidate, "ARTIFACT_PATH_OUTSIDE_PROJECT");
}

function localArtifactFiles(dir: string, ancestors = new Set<string>()): string[] {
  const physical = fs.realpathSync(dir);
  if (ancestors.has(physical)) throw businessError("ARTIFACT_DIRECTORY_CYCLE: " + dir);
  ancestors.add(physical);
  const files: string[] = [];
  try {
    for (const name of fs.readdirSync(dir)) {
      const file = localArtifactPath(path.join(dir, name));
      if (fs.statSync(file).isDirectory()) files.push(...localArtifactFiles(file, ancestors));
      else files.push(file);
    }
  } finally {
    ancestors.delete(physical);
  }
  return files;
}

async function workerInventory(workerId: string, filePath: string, includeHashes = false): Promise<Record<string, FileIdentity>> {
  const response = asRecord(await callApi("mcp.call", { tool: "sftp_inventory", arguments: { workerId, paths: [filePath], ...(includeHashes ? { includeHashes: true } : {}) } }));
  if (response.ok === false || !response.files || typeof response.files !== "object" || Array.isArray(response.files))
    throw businessError("ARTIFACT_QUERY_UNVERIFIED：Worker 未返回有效文件清单。", String(response.error || ""));
  if (Object.keys(asRecord(response.unverifiedFiles)).length)
    throw businessError("ARTIFACT_QUERY_UNVERIFIED：部分文件未能核实。", JSON.stringify(response.unverifiedFiles));
  return response.files as Record<string, FileIdentity>;
}

async function listArtifacts(experimentId: string, knownExperiments?: ExperimentRow[]): Promise<ArtifactRow[]> {
  const experiments = knownExperiments || await loadExperiments();
  const experiment = pickExperiment(experiments, experimentId);
  const jobs = experiment?.type === "worker_run" ? [experiment] : experiment?.type === "workflow"
    ? experiments.filter(row => row.type === "worker_run" && row.parent_id === experiment.id) : [];
  if (jobs.some(row => row.native_state)) {
    const rows: ArtifactRow[] = [];
    for (const job of jobs) {
      const raw = job.raw || {}, output = job.native_state?.output_dir;
      if (job.native_state?.query_state === "local_intent" && !job.native_state.command_id && !job.worker_id
          && ["pending", "cancelled"].includes(String(raw.status))) continue;
      if (!output || !job.worker_id || typeof raw.command !== "string" || !raw.command.trim())
        throw businessError("ARTIFACT_WORKER_REQUIRED：任务缺少明确的 Worker、声明命令或输出路径。");
      if (raw.outputs !== undefined && (!Array.isArray(raw.outputs) || raw.outputs.some(item => typeof item !== "string")))
        throw businessError("ARTIFACT_QUERY_UNVERIFIED：任务产物声明无效。");
      const declarations = [...new Set([output, ...(raw.outputs || [])].map(value => String(value).replace(/\/+$/, "")))];
      const seen = new Set<string>();
      for (const scope of declarations) {
        if (!scope || scope.startsWith("/") || scope.includes("\\") || scope.split("/").some(part => !part || part === "." || part === ".."))
          throw businessError("ARTIFACT_QUERY_UNVERIFIED：任务产物声明路径无效。", scope);
        const inventory = await workerInventory(job.worker_id, scope);
        const entries = Object.entries(inventory);
        if (entries.some(([filePath, info]) => (filePath !== scope && !filePath.startsWith(scope + "/"))
            || filePath.includes("\\") || filePath.split("/").some(part => !part || part === "." || part === "..")
            || !Number.isSafeInteger(info.size) || info.size < 0 || !Number.isFinite(info.modifiedAtMs)))
          throw businessError("ARTIFACT_PATH_OUTSIDE_RUN: " + scope);
        if (entries.some(([filePath]) => filePath === scope) && entries.some(([filePath]) => filePath !== scope))
          throw businessError("ARTIFACT_QUERY_UNVERIFIED：声明路径的文件类型不一致。", scope);
        if (!entries.length) {
          const state = asRecord(await callApi("mcp.call", { tool: "sftp_tree_state", arguments: { workerId: job.worker_id, relativePath: scope, recursiveEmpty: true } }));
          if (state.ok === false || state.exists !== true || (state.empty !== true && state.recursiveEmpty !== true)) throw businessError("ARTIFACT_QUERY_UNVERIFIED：声明路径不存在、非空或未核实。", scope);
        }
        for (const [filePath, info] of entries) {
          if (seen.has(filePath)) continue;
          seen.add(filePath);
          rows.push({ id: `${job.id}:${filePath}`, path: filePath, size: String(info.size), workerId: job.worker_id,
            mtime: new Date(info.modifiedAtMs).toISOString() });
        }
      }
    }
    return rows;
  }
  const outputDir = experiment?.raw ? String(experiment.raw.outputDir || experiment.raw.runDir || "") : "";
  const localRecord = experiment?.[localArtifactRecord];
  const localOutputDir = localRecord ? String(localRecord.outputDir || localRecord.runDir || "") : "";
  const rows: Array<{ id: string; path: string; size: string; local?: string }> = [];
  let localObserved = false;
  if (localOutputDir) {
    const abs = localArtifactPath(localOutputDir);
    if (fileExists(abs)) {
      localObserved = true;
      const manifestPath = localArtifactPath(path.join(abs, "artifact_manifest.json"));
      const manifest = readOptionalJson<unknown>(manifestPath, {});
      if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw businessError("ARTIFACT_MANIFEST_INVALID: " + manifestPath);
      const declared = (manifest as Record<string, unknown>).files;
      if (declared !== undefined && (!Array.isArray(declared) || declared.some(item => {
        const value = typeof item === "string" ? item : asRecord(item).path;
        return typeof value !== "string" || !value.trim();
      }))) throw businessError("ARTIFACT_MANIFEST_INVALID: " + manifestPath);
      const files = Array.isArray(declared) && declared.length
        ? declared.map((item) => {
            const relative = typeof item === "string" ? item : asRecord(item).path as string;
            const file = localArtifactPath(path.resolve(abs, relative)), stat = fs.statSync(file);
            if (!stat.isFile()) throw businessError("ARTIFACT_NOT_FILE: " + file);
            return { path: file, size: stat.size };
          })
        : localArtifactFiles(abs).map((file) => ({ path: file, size: fs.statSync(file).size }));
      for (const file of files) {
        rows.push({
          id: `${experimentId}:${path.relative(abs, file.path).replace(/\\/g, "/")}`,
          path: path.relative(projectRoot(), file.path).replace(/\\/g, "/") || file.path,
          size: String(file.size ?? ""),
          local: file.path,
        });
      }
    }
  }
  if (!localObserved)
    throw businessError("ARTIFACT_LOCATION_UNVERIFIED：旧记录没有可核实的本机产物；服务器产物需有明确的任务和 Worker 身份。", JSON.stringify({ id: experimentId, declaredPath: outputDir }));
  return rows;
}

async function findArtifact(id: string, matchMode: "exact" | "name"): Promise<{ path: string; size?: string; local?: string; workerId?: string } | null> {
  const experiments = await loadExperiments();
  const prefixes = (values: Array<string | undefined>) => values.filter((value): value is string => Boolean(value) && id.startsWith(`${value}:`)).sort((a, b) => b.length - a.length);
  const idPrefix = prefixes(experiments.map(row => row.id))[0];
  const prefix = idPrefix || prefixes(experiments.flatMap(row => [row.name, row.run_id]))[0];
  const experimentId = prefix || id.split(":")[0];
  const name = id.startsWith(`${experimentId}:`) ? id.slice(experimentId.length + 1) : experimentId;
  if (!prefix) {
    const abs = localArtifactPath(id);
    return fileExists(abs) ? { path: id, size: String(fs.statSync(abs).size), local: abs } : null;
  }
  const listed = await listArtifacts(experimentId, experiments);
  const exact = listed.filter((row) => row.id === id);
  const matches = exact.length || matchMode === "exact" ? exact : listed.filter((row) => row.path.endsWith(name) || path.basename(row.path) === id);
  if (matches.length > 1) throw businessError("ARTIFACT_SELECTION_AMBIGUOUS：存在多个同名产物，请使用精确产物 ID。", JSON.stringify({ id, candidates: matches.map(row => row.id) }));
  const match = matches[0];
  if (match) {
    if (match.workerId) return match;
    if (!match.local) return match;
    const abs = localArtifactPath(match.local);
    const stat = fs.statSync(abs);
    if (!stat.isFile()) throw businessError("ARTIFACT_NOT_FILE: " + abs);
    return { path: match.path, size: String(stat.size), local: abs };
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
