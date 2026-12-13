"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.queryProject = queryProject;
const fs = __importStar(require("node:fs"));
const path = __importStar(require("node:path"));
const ExecutionContext_1 = require("./query/ExecutionContext");
const experiments = __importStar(require("./query/Experiments"));
const TaskMonitor_1 = require("./query/TaskMonitor");
const Support_1 = require("./query/Support");
const Logs_1 = require("./query/Logs");
const Artifacts_1 = require("./query/Artifacts");
const Plans_1 = require("./query/Plans");
const Servers_1 = require("./query/Servers");
const Resources_1 = require("./query/Resources");
/** Query structured business results with an isolated project and API context. */
async function queryProject(root, rpc, name, args) {
    const flags = { full: args.full === true,
        ...(args.status ? { status: args.status } : {}), ...(args.type ? { type: args.type } : {}), ...(args.limit !== undefined ? { limit: args.limit } : {}),
        ...(args.format ? { format: args.format } : {}), ...(args.workerId ? { workerId: args.workerId } : {}), ...(args.workflowId ? { workflowId: args.workflowId } : {}),
        ...(args.primary ? { primary: args.primary } : {}),
        ...(args.preset !== undefined ? { preset: args.preset } : {}), ...(args.lines !== undefined ? { lines: args.lines } : {}) };
    const handlers = {
        experiment_list: () => experiments.experimentList(flags), experiment_summary: () => experiments.experimentSummary(flags),
        experiment_active: () => experiments.experimentActive(flags), experiment_tree: () => experiments.experimentTree(flags),
        experiment_status: () => experiments.experimentStatus(args.id, flags), experiment_overview: () => experiments.experimentOverview(flags),
        experiment_health: () => experiments.experimentHealth(flags), experiment_inspect: () => experiments.experimentInspect(args.id, flags),
        experiment_monitor: async () => {
            if (args.workerId !== undefined && !args.workerId.trim())
                throw Error("MCP_WORKER_UNKNOWN");
            if (args.includeObservation !== true)
                return experiments.experimentMonitor(args.id, flags);
            (0, Support_1.emit)(await (0, TaskMonitor_1.monitorTask)(args.id, args.workerId, args.lines === undefined ? 50 : args.lines));
            return 0;
        },
        experiment_config: () => experiments.experimentConfig(args.id, flags),
        experiment_log: () => (0, Logs_1.queryLogs)(args.id, args.lines), experiment_log_window: () => (0, Logs_1.queryLogWindow)(args.id, args.lines), experiment_log_search: () => (0, Logs_1.searchLogs)(args.id, args.query, args.contextLines, args.recentMatches),
        experiment_log_context: () => (0, Logs_1.queryLogContext)(args.id, args.source, args.line, args.column, args.query, args.contextLines),
        artifact_list: () => (0, Artifacts_1.artifactList)(args.id, args.directory, args.extension), artifact_inspect: () => (0, Artifacts_1.artifactInspect)(args.id, args.match),
        resource_available: () => (0, Resources_1.resourceAvailable)(args), server_list: () => (0, Servers_1.serverList)(),
        plan_matrix: () => (0, Plans_1.planMatrix)(args.planFile),
    };
    if (!handlers[name])
        throw Error("MCP_QUERY_UNKNOWN: " + name);
    const projectFile = args.file || (name === "plan_matrix" ? args.planFile : undefined);
    if (projectFile) {
        const file = fs.realpathSync(path.resolve(root, projectFile));
        const relative = path.relative(fs.realpathSync(root), file);
        if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative))
            throw Error("MCP_PROJECT_FILE_REQUIRED");
        flags.file = file;
    }
    let result, emitted = false;
    await ExecutionContext_1.businessContext.run({ root, rpc, emit: value => { result = value; emitted = true; } }, async () => {
        const code = await handlers[name]();
        if (code !== 0)
            throw Error("MCP_QUERY_FAILED: " + name + " (" + code + ")");
    });
    if (!emitted)
        throw Error("MCP_QUERY_RESULT_MISSING: " + name);
    return typeof result === "string" ? { content: result, format: args.format || "text", source: flags.file || "project_query" } : result;
}
