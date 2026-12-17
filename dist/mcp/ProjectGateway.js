"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectGateway = void 0;
const ToolCatalog_1 = require("./ToolCatalog");
const ProjectAuthorization_1 = require("./ProjectAuthorization");
const ProjectQueries_1 = require("./ProjectQueries");
const Invocation_1 = require("./Invocation");
const node_util_1 = require("node:util");
const ProjectFileRead_1 = require("./ProjectFileRead");
const ChatConfirmations_1 = require("./ChatConfirmations");
const localPlanActions = new Set(["plan_save", "plan_archive", "plan_archive_copy", "plan_restore"]);
const configurationEdits = new Set(["worker_configure", "configuration_set", "configuration_reset"]);
const retiredTools = new Set(["result_collect", "result_list", "result_show", "result_export", "result_parse", "result_compare",
    "metric_list", "metric_show", "metric_leaderboard", "experiment_results", "experiment_diagnose", "flow_get", "flow_update", "plan_build", "task_analyze", "report_template", "task_failure_groups"]);
// A branch target is authorized by the current project grant plus its own
// one-time human review, not by unrelated Workers in the management project.
const branchReviewedActions = new Set(["research_locations", "research_locations_publish", "research_locations_file", "research_weight_sync", "branch_register_ancestor", "branch_register", "branch_create", "branch_open", "branch_forget", "branch_local_summary", "branch_verify_head", "branch_plan_archive", "branch_plan_archive_copy", "branch_plan_restore", "branch_plans", "branch_plan_preview", "branch_file_read", "branch_tensorboard_status", "branch_tensorboard_viewer", "branch_runs", "branch_plan_run", "branch_task_dispatch", "branch_artifact_sync", "branch_artifact_read", "branch_artifact_download", "branch_removal_preview", "branch_removal_status", "branch_removal", "branch_removal_continue", "branch_task_stop", "branch_task_recall", "branch_task_transfer", "branch_task_retry", "branch_tensorboard_start", "branch_tensorboard_stop"]);
function validateDispatch(args) {
    const nonempty = (value) => typeof value === "string" && !!value.trim();
    if (args.distribution === "quota_remaining") {
        const ids = args.workflowIds;
        if (ids !== undefined && (!ids.length || ids.some((id) => !nonempty(id))) || args.workflowId !== undefined && !nonempty(args.workflowId)
            || args.all === true && (args.workflowId !== undefined || ids !== undefined)
            || args.all !== true && args.workflowId === undefined && ids === undefined
            || ["indices", "workerId", "gpuId", "gpuSelection", "stopRunning", "expectedCommands", "preparationWorkerIds"].some(key => Object.hasOwn(args, key)))
            throw Error("MCP_DISPATCH_SCOPE_INVALID: select explicit PLANs or all remaining jobs without a Worker or GPU");
        return;
    }
    if (!nonempty(args.workflowId) || !nonempty(args.workerId) || !Array.isArray(args.indices) || !args.indices.length
        || args.indices.some((index) => !Number.isSafeInteger(index) || index < 0)
        || ["workflowIds", "all"].some(key => Object.hasOwn(args, key))
        || (args.gpuSelection === "automatic" ? args.gpuId !== undefined : !nonempty(args.gpuId)))
        throw Error("MCP_DISPATCH_SELECTION_INVALID: select jobs, a Worker and either a GPU or automatic selection");
    if (args.expectedCommands !== undefined && Object.values(args.expectedCommands).some(value => typeof value !== "string"))
        throw Error("MCP_DISPATCH_EXPECTED_COMMANDS_INVALID");
    if (!Array.isArray(args.preparationWorkerIds) || !args.preparationWorkerIds.length
        || args.preparationWorkerIds.some((id) => !nonempty(id)) || new Set(args.preparationWorkerIds).size !== args.preparationWorkerIds.length
        || !args.preparationWorkerIds.includes(args.workerId))
        throw Error("MCP_DISPATCH_PREPARATION_SCOPE_INVALID: specify all enabled preparation Worker IDs, including the task Worker");
}
function scopedWorkerIds(tool, args, workers) {
    if (tool.name === "task_dispatch" && args.distribution !== "quota_remaining") {
        const requested = args.preparationWorkerIds, actual = workers.map(row => row.id);
        const missing = actual.filter(id => !requested.includes(id)), extra = requested.filter(id => !actual.includes(id));
        if (missing.length || extra.length)
            throw Error(`MCP_DISPATCH_PREPARATION_SCOPE_CHANGED: missing=${missing.join(",")} extra=${extra.join(",")}`);
        return requested;
    }
    return args.location === "local" || localPlanActions.has(tool.name) || tool.name === "research_rounds_change" || tool.name === "research_schedule" || tool.name === "research_tuning" || tool.name === "research_compare" || tool.name === "research_closure" || tool.name === "research_final" || tool.name === "research_run" || tool.name === "research_bind_code" || tool.name === "research_git_create" || tool.name === "research_prepare" || tool.name === "research_fixes" || tool.name === "research_git_integration" || tool.name === "research_locations_github" || tool.name === "research_retire_references" || tool.name === "research_retire_weights" || tool.name === "research_observe" || tool.name === "research_log" || tool.name === "sync_scope_read" || tool.name === "task_availability" || branchReviewedActions.has(tool.name) ? []
        : tool.name === "task_transfer" ? args.preparationWorkerIds : args.serverIds || (args.workerId ? [args.workerId] : args.sourceWorkerId
            ? [args.sourceWorkerId, args.destinationWorkerId] : workers.map(row => row.id));
}
function assertScopedAuthorization(tool, args, grant, root, workers, permission) {
    if (tool.name === "task_retry" || tool.name === "task_dispatch" && args.distribution !== "quota_remaining") {
        (0, ProjectAuthorization_1.assertProjectAuthorization)(grant, root, [], permission);
        const missing = grant?.workers ? workers.filter(worker => !grant.workers.some(row => (0, node_util_1.isDeepStrictEqual)(row, worker))).map(row => row.id) : [];
        if (missing.length)
            throw Error("MCP_WORKER_NOT_AUTHORIZED: " + missing.join(", "));
    }
    (0, ProjectAuthorization_1.assertProjectAuthorization)(grant, root, workers, permission);
}
class ProjectGateway {
    ports;
    constructor(ports) {
        this.ports = ports;
    }
    async catalog() {
        const methods = this.ports.methods();
        const connection = await this.sftpConnection();
        const sftpMethods = connection.methods;
        const tools = ToolCatalog_1.PROJECT_TOOLS.filter(tool => tool.plugin === "sftp" ? sftpMethods.includes(tool.method)
            : ["mcp.authorization", "mcp.sftpConnection", "mcp.query", "mcp.projectFile"].includes(tool.method)
                || tool.method === "mcp.fileReview" && sftpMethods.includes("files.cleanup.status") || Object.hasOwn(methods, tool.method));
        let createOnlyUpload = false;
        if (sftpMethods.includes("upload.files")) {
            try {
                createOnlyUpload = await this.ports.sftp?.uploadFilesCreateOnly?.() === true;
            }
            catch { /* keep the existing ordinary tool only */ }
        }
        if (createOnlyUpload)
            return tools;
        return tools.map(tool => {
            if (tool.name !== "sftp_upload_files")
                return tool;
            const properties = { ...tool.inputSchema.properties };
            delete properties.createOnly;
            return { ...tool, inputSchema: { ...tool.inputSchema, properties } };
        });
    }
    async sftpConnection() {
        if (!this.ports.sftp)
            return { ok: false, methods: [], error: "SimpleSFTP is not connected to this project window" };
        try {
            return { ok: true, methods: await this.ports.sftp.methods() };
        }
        catch (error) {
            return { ok: false, methods: [], error: String(error.message) };
        }
    }
    async authorize(name, argumentsValue) {
        if (retiredTools.has(name))
            throw Error("MCP_TOOL_UNSUPPORTED: " + name + " has been retired");
        const tool = (await this.catalog()).find(row => row.name === name);
        if (!tool)
            throw Error("MCP_TOOL_UNAVAILABLE: " + name);
        if (name === "sftp_upload_files" && !tool.inputSchema.properties?.createOnly
            && argumentsValue?.createOnly === true)
            throw Error("SFTP_CREATE_ONLY_UPLOAD_UNAVAILABLE: 当前 SimpleSFTP 实例不支持防覆盖上传，未转交。");
        (0, ToolCatalog_1.validateToolArguments)(tool.inputSchema, argumentsValue);
        const args = argumentsValue;
        if (tool.name === "task_dispatch")
            validateDispatch(args);
        const requiresConfirmation = tool.inputSchema.required?.includes("confirm")
            || tool.name === "research_tuning" && args.action === "approve"
            || tool.name === "research_schedule" && args.action === "submit"
            || tool.name === "research_final" && args.action !== "preview"
            || tool.name === "research_fixes" && args.action !== "preview";
        if (requiresConfirmation && args.confirm !== true)
            throw Error("CONFIRM_REQUIRED: " + tool.method);
        if (["plan_run_batch", "plan_stop_clear_batch"].includes(tool.name) && !(args.all === true && args.planFiles === undefined || args.all !== true && Array.isArray(args.planFiles) && args.planFiles.length && args.planFiles.every((file) => file.trim())))
            throw Error("MCP_PLAN_BATCH_SELECTION_INVALID: select all or explicit PLAN paths");
        if (tool.name === "branch_forget" && !args.branchProjectId.trim() || tool.name === "branch_verify_head" && (!args.branchRoot.trim() || !args.planId.trim()))
            throw Error("MCP_BRANCH_SELECTION_REQUIRED");
        if (localPlanActions.has(tool.name) && !args.planFile.trim())
            throw Error("MCP_PLAN_SELECTION_REQUIRED");
        if (["task_availability", "task_isolation_recheck"].includes(tool.name) && (!args.planId.trim() || !args.planFile.trim()
            || !Number.isSafeInteger(args.jobIndex) || args.jobIndex < 0 || (tool.name === "task_availability" || args.attempt !== undefined) && (!Number.isSafeInteger(args.attempt) || args.attempt < 0)))
            throw Error("MCP_TASK_SELECTION_INVALID");
        if (tool.name === "branch_open" && !args.branchProjectId.trim())
            throw Error("MCP_BRANCH_SELECTION_REQUIRED");
        if (["task_retry", "task_rerun", "task_recall", "task_transfer"].includes(tool.name) && (!args.planId.trim() || !args.commandId.trim() || !Number.isSafeInteger(args.jobIndex) || args.jobIndex < 0
            || ["task_recall", "task_transfer"].includes(tool.name) && !args.workerId.trim() || tool.name === "task_transfer" && (!args.planFile.trim() || !args.targetWorkerId.trim() || args.workerId === args.targetWorkerId
            || !args.preparationWorkerIds.includes(args.workerId) || !args.preparationWorkerIds.includes(args.targetWorkerId) || new Set(args.preparationWorkerIds).size !== args.preparationWorkerIds.length)))
            throw Error("MCP_TASK_SELECTION_INVALID");
        if (args.location === "worker" && !args.workerId || args.location === "local" && args.workerId)
            throw Error("MCP_FILE_NODE_REQUIRED");
        const grant = this.ports.store.get(ProjectAuthorization_1.AUTHORIZATION_KEY);
        const needsWorkers = tool.permission || tool.additionalPermissions?.length || args.serverIds || args.workerId || args.sourceWorkerId;
        const workers = needsWorkers ? this.ports.workers(tool.name === "worker_configure", configurationEdits.has(tool.name)) : [];
        const ids = scopedWorkerIds(tool, args, workers);
        if (ids.some((id) => !workers.some(row => row.id === id)))
            throw Error("MCP_WORKER_UNKNOWN");
        for (const permission of [tool.permission, ...(tool.additionalPermissions || [])].filter(Boolean))
            assertScopedAuthorization(tool, args, grant, this.ports.root(), workers.filter(row => ids.includes(row.id)), permission);
        return tool;
    }
    async call(name, argumentsValue, context) {
        const root = this.ports.root();
        const queryOwner = ToolCatalog_1.PROJECT_TOOLS.some(tool => tool.name === name && tool.method === "mcp.query")
            ? this.ports.captureQueryContext?.() : undefined;
        const actionOwner = ["task_availability", "task_isolation_recheck", "task_retry"].includes(name)
            ? this.ports.captureQueryContext?.() : undefined;
        const signals = [context?.signal, actionOwner?.signal].filter(Boolean);
        const actionSignal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
        const assertActionCurrent = () => { actionSignal?.throwIfAborted(); actionOwner?.assertCurrent(); if (name !== "chat_confirmation_enable")
            (0, ChatConfirmations_1.assertChatConfirmationCurrent)(); };
        const tool = await this.authorize(name, argumentsValue);
        assertActionCurrent();
        if (root !== this.ports.root())
            throw Error("MCP_WORKSPACE_CHANGED");
        const args = argumentsValue;
        const grant = this.ports.store.get(ProjectAuthorization_1.AUTHORIZATION_KEY);
        if (tool.method === "mcp.authorization")
            return { workspace: root, authorization: grant || null, userCommand: "simpleExperiment.manageAiAuthorization" };
        if (tool.method === "mcp.sftpConnection")
            return this.sftpConnection();
        if (tool.method === "mcp.projectFile") {
            const result = await (0, ProjectFileRead_1.readProjectFile)(root, args.path, args.offset, args.version);
            if (root !== this.ports.root())
                throw Error("MCP_WORKSPACE_CHANGED");
            return result;
        }
        if (tool.method === "mcp.fileReview")
            return this.ports.reviewFiles(args);
        if (tool.method === "mcp.query") {
            const signals = [context?.signal, queryOwner?.signal].filter(Boolean);
            const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
            const assertCurrent = () => {
                signal?.throwIfAborted();
                queryOwner?.assertCurrent();
                if (root !== this.ports.root())
                    throw Error("MCP_WORKSPACE_CHANGED");
            };
            assertCurrent();
            try {
                const result = await (0, ProjectQueries_1.queryProject)(root, async (method, params) => {
                    assertCurrent();
                    const methods = this.ports.methods();
                    if (!Object.hasOwn(methods, method))
                        throw Object.assign(new Error("Method not found: " + method), { apiCode: -32601 });
                    try {
                        return await methods[method](params, undefined, { ...context, signal });
                    }
                    finally {
                        assertCurrent();
                    }
                }, tool.action, args);
                assertCurrent();
                return result;
            }
            catch (error) {
                assertCurrent();
                throw error;
            }
        }
        const scopedWorkers = () => {
            const workers = this.ports.workers(tool.name === "worker_configure", configurationEdits.has(tool.name));
            const ids = scopedWorkerIds(tool, args, workers);
            if (ids.some((id) => !workers.some(row => row.id === id)))
                throw Error("MCP_WORKER_UNKNOWN");
            return workers.filter(row => ids.includes(row.id));
        };
        const selectedWorkers = tool.permission || tool.additionalPermissions?.length ? structuredClone(scopedWorkers()) : [];
        if (tool.requiresUserApproval && !await this.ports.approve?.(tool, args))
            throw Error("MCP_USER_APPROVAL_REQUIRED: " + tool.description);
        if (root !== this.ports.root())
            throw Error("MCP_WORKSPACE_CHANGED");
        // Only tools without a public confirm argument use the host grant as a factor.
        // Cleanup keeps its original stored double-confirmation state.
        const cleanup = tool.method.startsWith("plans.cleanup.") || tool.method.startsWith("files.cleanup.");
        const implicitConfirm = (tool.permission || tool.requiresUserApproval) && !cleanup && !tool.inputSchema.properties?.confirm;
        const params = { ...args, ...(implicitConfirm ? { confirm: true } : {}),
            ...(tool.method === "project.prepare" ? { startSessions: true } : {}),
            ...(tool.method === "plans.cleanup.preview" && args.action === "delete" ? { authorizationMode: "confirmed_paths" } : {}),
            ...(tool.method.startsWith("workflow.") ? { workspace: this.ports.root() } : {}),
            ...(tool.method === "operations.list" ? { filtered: true } : {}),
            ...(tool.method === "invoke" ? { command: tool.action } : {}),
            ...(tool.method === "agents.lifecycle" ? { action: tool.action || "inspect" } : {}) };
        if (tool.name === "task_dispatch" && params.stopRunning !== true)
            delete params.stopRunning;
        const observedWorkers = new Map();
        const invocation = {
            ...(name === "plan_validate" && context?.reportPlanValidationProgress
                ? { reportPlanValidationProgress: context.reportPlanValidationProgress } : {}),
            permission: permission => {
                assertActionCurrent();
                if (root !== this.ports.root())
                    throw Error("MCP_WORKSPACE_CHANGED");
                const workers = scopedWorkers();
                if (!(0, node_util_1.isDeepStrictEqual)(selectedWorkers, workers))
                    throw Error("MCP_WORKER_TARGET_CHANGED");
                assertScopedAuthorization(tool, args, this.ports.store.get(ProjectAuthorization_1.AUTHORIZATION_KEY), root, workers, permission);
            }, permissionFrozen: permission => {
                if (root !== this.ports.root())
                    throw Error("MCP_WORKSPACE_CHANGED");
                (0, ProjectAuthorization_1.assertProjectAuthorization)(this.ports.store.get(ProjectAuthorization_1.AUTHORIZATION_KEY), root, selectedWorkers, permission);
            }, workers: scopedWorkers,
            authorizeWorker: (id, permission) => {
                assertActionCurrent();
                if (root !== this.ports.root())
                    throw Error("MCP_WORKSPACE_CHANGED");
                const worker = this.ports.workers().find(row => row.id === id);
                if (!worker)
                    throw Error("MCP_WORKER_UNKNOWN: " + id);
                const original = observedWorkers.get(id);
                if (original && !(0, node_util_1.isDeepStrictEqual)(original, worker))
                    throw Error("MCP_WORKER_TARGET_CHANGED: " + id);
                (0, ProjectAuthorization_1.assertProjectAuthorization)(this.ports.store.get(ProjectAuthorization_1.AUTHORIZATION_KEY), root, [worker], permission);
                if (!original)
                    observedWorkers.set(id, structuredClone(worker));
            },
        };
        for (const permission of [tool.permission, ...(tool.additionalPermissions || [])].filter(Boolean))
            invocation.permission(permission);
        const result = await Invocation_1.mcpInvocation.run(invocation, () => tool.plugin === "sftp"
            ? this.ports.sftp.call(tool.method, params)
            : this.ports.methods()[tool.method](params, undefined, actionOwner ? { ...context, signal: actionSignal } : context));
        if (tool.name === "project_state" && args.detail !== "full") {
            const fields = ["workspace", "extensionVersion", "topology", "health", "selection", "projectOnboarding", "workerTelemetryStatus", "actionErrors"];
            return { ...Object.fromEntries(fields.filter(key => Object.hasOwn(result, key)).map(key => [key, result[key]])),
                detail: "summary", fullDetailTool: "project_state", fullDetailArguments: { detail: "full" } };
        }
        return result;
    }
}
exports.ProjectGateway = ProjectGateway;
