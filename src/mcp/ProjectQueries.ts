import * as fs from "node:fs";
import * as path from "node:path";
import { businessContext } from "./query/ExecutionContext";
import * as experiments from "./query/Experiments";
import { monitorTask } from "./query/TaskMonitor";
import { emit } from "./query/Support";
import { queryLogs, queryLogWindow, queryLogContext, searchLogs } from "./query/Logs";
import { artifactList, artifactInspect } from "./query/Artifacts";
import { planMatrix } from "./query/Plans";
import { serverList } from "./query/Servers";
import { resourceAvailable } from "./query/Resources";

/** Query structured business results with an isolated project and API context. */
export async function queryProject(root: string, rpc: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  name: string, args: Record<string, any>): Promise<unknown> {
  const flags: any = { full: args.full === true,
    ...(args.status ? { status: args.status } : {}), ...(args.type ? { type: args.type } : {}), ...(args.limit !== undefined ? { limit: args.limit } : {}),
    ...(args.format ? { format: args.format } : {}), ...(args.workerId ? { workerId: args.workerId } : {}), ...(args.workflowId ? { workflowId: args.workflowId } : {}),
    ...(args.primary ? { primary: args.primary } : {}),
    ...(args.preset !== undefined ? { preset: args.preset } : {}), ...(args.lines !== undefined ? { lines: args.lines } : {}) };
  const handlers: Record<string, () => Promise<number> | number> = {
    experiment_list: () => experiments.experimentList(flags), experiment_summary: () => experiments.experimentSummary(flags),
    experiment_active: () => experiments.experimentActive(flags), experiment_tree: () => experiments.experimentTree(flags),
    experiment_status: () => experiments.experimentStatus(args.id, flags), experiment_overview: () => experiments.experimentOverview(flags),
    experiment_health: () => experiments.experimentHealth(flags), experiment_inspect: () => experiments.experimentInspect(args.id, flags),
    experiment_monitor: async () => {
      if (args.workerId !== undefined && !args.workerId.trim()) throw Error("MCP_WORKER_UNKNOWN");
      if (args.includeObservation !== true) return experiments.experimentMonitor(args.id, flags);
      emit(await monitorTask(args.id, args.workerId, args.lines === undefined ? 50 : args.lines)); return 0;
    },
    experiment_config: () => experiments.experimentConfig(args.id, flags),
    experiment_log: () => queryLogs(args.id, args.lines), experiment_log_window: () => queryLogWindow(args.id, args.lines), experiment_log_search: () => searchLogs(args.id, args.query, args.contextLines, args.recentMatches),
    experiment_log_context: () => queryLogContext(args.id, args.source, args.line, args.column, args.query, args.contextLines),
    artifact_list: () => artifactList(args.id, args.directory, args.extension), artifact_inspect: () => artifactInspect(args.id, args.match),
    resource_available: () => resourceAvailable(args), server_list: () => serverList(),
    plan_matrix: () => planMatrix(args.planFile),
  };
  if (!handlers[name]) throw Error("MCP_QUERY_UNKNOWN: " + name);
  const projectFile = args.file || (name === "plan_matrix" ? args.planFile : undefined);
  if (projectFile) {
    const file = fs.realpathSync(path.resolve(root, projectFile));
    const relative = path.relative(fs.realpathSync(root), file);
    if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) throw Error("MCP_PROJECT_FILE_REQUIRED");
    flags.file = file;
  }
  let result: unknown, emitted = false;
  await businessContext.run({ root, rpc, emit: value => { result = value; emitted = true; } }, async () => {
    const code = await handlers[name]();
    if (code !== 0) throw Error("MCP_QUERY_FAILED: " + name + " (" + code + ")");
  });
  if (!emitted) throw Error("MCP_QUERY_RESULT_MISSING: " + name);
  return typeof result === "string" ? { content: result, format: args.format || "text", source: flags.file || "project_query" } : result;
}
