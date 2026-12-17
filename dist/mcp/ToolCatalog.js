"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROJECT_TOOLS = void 0;
exports.validateToolArguments = validateToolArguments;
const ToolResults_1 = require("./ToolResults");
const text = (description) => ({ type: "string", description });
const texts = (description) => ({ type: "array", items: text(description) });
const boolean = { type: "boolean" };
const integer = { type: "integer" };
const object = { type: "object" };
const configurationKey = text("Fully qualified simpleExperiment.* key from configuration_list, for example simpleExperiment.showAdvancedCommands; respect its declared scope");
const sftpConfigurationKey = text("Fully qualified simpleSftp.* key returned by sftp_configuration_list");
const plan = { planFile: text("Saved project-relative PLAN YAML path") };
const task = { workerId: text("Configured enabled Worker ID"), commandId: text("Original command ID") };
const operation = { operationId: text("Existing operation ID, returned by the host") };
const fileNode = { location: { type: "string", enum: ["local", "worker"] }, workerId: task.workerId };
const token = { token: text("Original project-owned cleanup token") };
const fileTarget = { type: "object", properties: { relativePath: text("Exact project-relative path"), type: { type: "string", enum: ["file", "directory"] } }, required: ["relativePath", "type"], additionalProperties: false };
const logSource = { type: "object", properties: { scope: { type: "string", enum: ["worker_tail", "local_file"] }, workerId: task.workerId, runKey: text("Exact Worker run key"), path: text("Exact local history file"), startByte: { type: "integer", minimum: 0 }, endByte: { type: "integer", minimum: 0 }, fileIdentity: text("Original file identity") }, required: ["scope", "startByte", "endByte", "fileIdentity"], additionalProperties: false };
function tool(name, method, description, properties = {}, required = [], permission, action, plugin = "experiment") {
    const additionalPermissions = ["workflow.plan", "workflow.run", "plans.runBatch", "plan.validate", "project.bootstrap", "tasks.retry", "tasks.rerun", "tasks.transfer", "projects.branchRun", "projects.branchManualDispatch", "projects.branchTransfer", "projects.branchRetry", "projects.branchArtifactSync", "projects.branchRemoval", "projects.branchRemovalContinue", "research.retire.references", "research.retire.weights", "research.locations.weightSync"].includes(method) ? ["sync", "agents"]
        : ["projects.branchRemovalPreview", "projects.branchRemovalStatus", "tasks.artifactStatus", "tasks.artifactSync", "tasks.artifactStageRelease", "tasks.artifactStageReview", "tasks.isolationRecheck"].includes(method) ? ["sync"]
            : ["sync.scope.read", "sync.scope.preview", "sync.scope.save", "research.locations.github"].includes(method) ? ["configuration"] : ["research.git.create", "research.git.integration", "research.prepare", "research.fixes"].includes(method) ? ["experiment"] : [];
    const reviewedBranchRead = ["branch_plans", "branch_plan_preview", "branch_file_read", "branch_removal_preview", "branch_removal_status"].includes(name);
    return { name, method, description, plugin, permission, action, additionalPermissions,
        ...(reviewedBranchRead ? { requiresUserApproval: true } : {}),
        inputSchema: { type: "object", properties, required, additionalProperties: false }, outputSchema: (0, ToolResults_1.toolOutputSchema)(name) };
}
function approvalTool(name, method, description, properties, required = [], plugin = "sftp") {
    return { ...tool(name, method, description + "; requires an exact-target user approval in VS Code", properties, required, undefined, undefined, plugin), requiresUserApproval: true };
}
exports.PROJECT_TOOLS = [
    tool("project_status", "status", "Current project and running plugin identity"),
    tool("action_catalog", "actions.list", "Inspect actual host actions; catalog flags do not grant permission"),
    tool("project_state", "state", "Panel state. Summary returns project, readiness and current selections; request full for every panel field", { detail: { type: "string", enum: ["summary", "full"] } }),
    tool("project_authorization", "mcp.authorization", "Inspect the user-managed project authorization; this tool cannot change it"),
    tool("chat_confirmation_status", "mcp.confirmations.status", "Read this project's chat confirmation switch and pending prompts. Show each prompt in full and wait for a new explicit human reply."),
    tool("chat_confirmation_enable", "mcp.confirmations.enable", "Request permission to enable chat confirmations for this project. Does not enable until the user approves the returned pending request."),
    tool("chat_confirmation_disable", "mcp.confirmations.disable", "Disable this project's chat confirmations immediately and cancel pending prompts. Native confirmations remain available."),
    tool("chat_confirmation_respond", "mcp.confirmations.respond", "Ask the MCP client to show a human confirmation form for one pending request and the proposed answer. Only the client's accepted form can approve; tool arguments never count as human consent. Each deletion phase requires its own form.", {
        requestId: text("Exact pending request ID"), decision: { type: "string", enum: ["confirm", "cancel"] },
        selection: texts("Proposed choice IDs for human review"), value: text("Proposed input for human review"), paths: texts("Proposed absolute paths for human review"),
    }, ["requestId", "decision"]),
    tool("project_authorization_manage", "mcp.authorization.manage", "Request project grant or revocation through the enabled chat channel; waits for a separate human confirmation", { action: { type: "string", enum: ["grant", "revoke"] } }, ["action"]),
    tool("research_rounds", "research.rounds.read", "Read this project's verification rounds, user notes, combination sources and selected PLAN rows"),
    tool("research_rounds_change", "research.rounds.change", "Edit the same project rounds shown in the panel; revision must match the last read. Notes are user text, not run evidence", {
        revision: { type: "integer", minimum: 0 }, action: { type: "string", enum: ["createRound", "declareRound", "deriveNode", "renameRound", "createNode", "editNode", "selectRows", "setVisibility"] },
        requestId: text("Stable declaration or version derivation ID; retry with the identical request"),
        combinationIds: texts("Explicit combinations to derive with the selected source replaced; other combinations remain unchanged"),
        baseline: { type: "object", properties: { name: text("Baseline name") }, required: ["name"], additionalProperties: false },
        nodes: { type: "array", description: "All innovations and explicitly selected combinations; sources reference keys in this declaration", items: { type: "object", properties: { key: text("Unique declaration key"), name: text("Node name"), kind: { type: "string", enum: ["innovation", "combination"] }, innovation: text("Innovation description"), sources: texts("Selected source keys") }, required: ["key", "name", "kind", "sources"], additionalProperties: false } },
        hidden: { type: "boolean", description: "Hide or restore a node without deleting its sources or run history" },
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), name: text("Editable round or node name"),
        kind: { type: "string", enum: ["baseline", "innovation", "combination"] }, baselineId: text("Exact baseline node ID; baseline creation captures the current project's Git HEAD"), sources: texts("All selected source node IDs for a combination"),
        innovation: text("Free-text innovation description"), resultNote: text("Free-text result note, not verified run evidence"),
        evidenceLinks: texts("Optional references"), weights: { type: "array", description: "Selected exact project-relative weight files, optionally bound to a node run", items: { type: "object", properties: { path: text("Project-relative file path"), runId: text("Optional run ID on this node") }, required: ["path"], additionalProperties: false } }, planFile: text("Saved project-relative PLAN path"), indices: { type: "array", items: { type: "integer", minimum: 0 } },
        expectedIdentities: texts("Optional identities from the panel matrix preview, in selected-row order"),
        expectedParameters: { type: "array", items: { type: "object", additionalProperties: true }, description: "Optional exact combinations returned by plan_matrix, in selected-row order; mismatch rejects a changed PLAN" }
    }, ["revision", "action"], "experiment"),
    tool("research_matrix", "research.matrix", "List or preview PLANs from the node's bound code root; returns the exact row identities to select through research_rounds_change", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), planFile: text("Optional relative PLAN path; omit to list")
    }, ["roundId", "nodeId"]),
    tool("research_bind_code", "research.bind", "Verify and bind a registered branch commit to a round node after native confirmation. Combination bindings record all source commits and require each to be an ancestor", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), branchRoot: text("Exact registered branch root"), confirm: { type: "boolean" }
    }, ["roundId", "nodeId", "branchRoot", "confirm"], "experiment"),
    tool("research_git_compare", "research.git.compare", "Compare the frozen source node commit toward a target node commit in the same round; missing local objects or multiple merge bases require an isolated preparation", {
        roundId: text("Exact round ID"), sourceNodeId: text("Source node ID"), targetNodeId: text("Target node ID"), currentSource: { type: "boolean", description: "For a baseline source, compare the current ancestor HEAD instead of its original baseline" }
    }, ["roundId", "sourceNodeId", "targetNodeId"]),
    tool("research_retire_references", "research.retire.references", "Review removal of the node's exact registered local and/or GitHub branch reference in the native two-page review; the node and files remain", {
        roundId: text("Exact round ID"), nodeId: text("Exact bound node ID"), local: boolean, remote: boolean, confirm: boolean
    }, ["roundId", "nodeId", "local", "remote", "confirm"], "configuration"),
    tool("research_retire_weights", "research.retire.weights", "Review exact selected copies of a declared node weight in the native two-page confirmation; shared references are displayed and an unknown previous request is not repeated", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), path: text("Exact declared relative weight path"), runId: text("Optional associated run ID"), locations: texts("Explicit local and/or enabled Worker IDs"), confirm: boolean
    }, ["roundId", "nodeId", "path", "locations", "confirm"], "experiment"),
    tool("research_locations", "research.locations.observe", "Actively inspect the node's bound local version, optional exact GitHub ref, and enabled Worker code and selected weight content; inaccessible locations remain unknown", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), githubRef: text("Optional exact GitHub refs/heads/... reference")
    }, ["roundId", "nodeId"], "sync"),
    tool("research_locations_publish", "research.locations.publish", "Review and publish the node's exact bound code to explicitly selected Workers that still differ; active task protections and native confirmation apply", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), serverIds: texts("Explicit selected Worker IDs"), confirm: boolean
    }, ["roundId", "nodeId", "serverIds", "confirm"], "sync"),
    tool("research_locations_file", "research.locations.file", "Review an exact current Worker file or retrieve it to a previously absent local path without overwrite; requires native path confirmation", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), workerId: text("Enabled Worker ID"), path: text("Exact project-relative file or directory path; . lists the project root"), mode: { type: "string", enum: ["list", "read", "download"] }, confirm: boolean
    }, ["roundId", "nodeId", "workerId", "path", "mode", "confirm"], "sync"),
    tool("research_locations_github", "research.locations.github", "Review and publish the node's exact clean commit to a specified GitHub branch by ordinary fast-forward", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), githubRef: text("Exact refs/heads/... target"), confirm: boolean
    }, ["roundId", "nodeId", "githubRef", "confirm"], "sync"),
    tool("research_weight_sync", "research.locations.weightSync", "Review a node weight and explicitly select its local or Worker source and destination Workers; omitting source and destinations uses the existing completed-run artifact flow", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), runId: text("Optional exact node run ID"), path: text("Exact node weight path"),
        sourceId: text("local or exact enabled Worker ID"), serverIds: texts("Exact destination Worker IDs"), confirm: boolean
    }, ["roundId", "nodeId", "path", "confirm"], "experiment"),
    tool("research_fixes", "research.fixes", "Preview and apply selected individual source commits independently to selected node branches in isolated workspaces; conflicts remain for review", {
        action: { type: "string", enum: ["preview", "start", "continue", "apply", "batchContinue", "batchApply"] }, phase: { type: "string", enum: ["ready", "review"] }, roundId: text("Exact round ID"), sourceNodeId: text("Bound source node ID"),
        commits: texts("Exact non-merge commits from the source history"), targets: { type: "array", items: { type: "object", properties: { nodeId: text("Target node ID"), parentDir: text("Isolated workspace parent"), operationId: text("Stable operation ID") }, required: ["nodeId"], additionalProperties: false } },
        nodeId: text("Target node for continuing an operation"), operationId: text("Original operation ID"), confirm: boolean
    }, ["action", "roundId", "sourceNodeId"], "experiment"),
    tool("research_prepare", "research.prepare", "Review once and create or reuse registered workspaces for selected nodes; explicitly ready nodes are verified and bound, while others stay pending", {
        roundId: text("Exact round ID"), confirm: boolean,
        items: { type: "array", items: { type: "object", properties: { nodeId: text("Exact node ID"), branchRoot: text("Existing registered workspace"), branch: text("New branch name"), parentDir: text("Parent directory for new workspace"), ready: boolean }, required: ["nodeId"], additionalProperties: false } }
    }, ["roundId", "items", "confirm"], "experiment"),
    tool("research_git_create", "research.git.create", "Create a registered worktree for the selected innovation or combination node from its frozen baseline, after native confirmation", {
        roundId: text("Exact round ID"), nodeId: text("Innovation or combination node ID"), operationId: text("Optional completed integration ID to create a branch from its exact commit for verification"), confirm: boolean
    }, ["roundId", "nodeId", "confirm"], "configuration"),
    tool("research_git_integration", "research.git.integration", "Prepare, inspect or continue an exact node integration in an isolated worktree; each Git write requires native review, and unknown results are observed without replay", {
        action: { type: "string", enum: ["start", "continue", "apply"] }, roundId: text("Exact round ID"), nodeId: text("Source or combination node ID"),
        targetNodeId: text("Exact target node ID for start"), targetRoot: text("Exact registered target root for start"), operationId: text("Original operation ID for continuation"),
        evidence: texts("Selected evidence links or run IDs; on apply may replace the original selection with evidence for the final tree"), currentSource: { type: "boolean", description: "For baseline follow-up, freeze the current ancestor HEAD as source" }, confirm: boolean
    }, ["action", "roundId", "nodeId", "confirm"], "configuration"),
    tool("research_run", "research.run", "Submit only the saved PLAN rows for a node through the registered branch's existing confirmation and queue. Reuse requestId to inspect an earlier request without re-dispatch", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), branchRoot: text("Exact registered branch root under the node's baseline"),
        planFile: text("Saved project-relative PLAN path"), requestId: text("Stable unique request identity; retries must reuse it"), confirm: { type: "boolean", description: "Request the existing native confirmations" }
    }, ["roundId", "nodeId", "branchRoot", "planFile", "requestId", "confirm"], "experiment"),
    tool("research_schedule", "research.schedule", "Set, preview or submit a round's explicit single-seed schedule; submission requires native review and preserves existing output review", {
        action: { type: "string", enum: ["set", "status", "preview", "submit"] }, roundId: text("Exact round ID"), revision: { type: "integer", minimum: 0 }, seed: { type: "integer" }, budget: { type: "integer", minimum: 0 }, confirm: boolean,
        items: { type: "array", items: { type: "object", properties: { id: text("Stable item ID"), nodeId: text("Node ID"), planFile: text("Selected PLAN"), index: { type: "integer", minimum: 0 }, priority: { type: "number" }, minMemoryMb: { type: "number", minimum: 0 }, cardCount: { type: "integer", minimum: 1 }, rerunOf: text("Original verified run ID for an explicit rerun"), state: { type: "string", enum: ["pending", "paused", "excluded"] } }, required: ["id", "nodeId", "planFile", "index", "priority", "minMemoryMb", "cardCount", "state"], additionalProperties: false } }
    }, ["action", "roundId"], "experiment"),
    tool("research_tuning", "research.tuning", "Match explicit typed PLAN conditions, inspect reusable verified runs, review sourced suggestions and approve selected pending rows; never dispatches", {
        action: { type: "string", enum: ["preview", "propose", "approve"] }, roundId: text("Exact round ID"), seed: integer,
        targets: { type: "array", items: { type: "object", properties: { nodeId: text("Bound node ID"), planFile: text("Saved relative PLAN"), priority: { type: "number" }, minMemoryMb: { type: "number", minimum: 0 }, cardCount: { type: "integer", minimum: 1 } }, required: ["nodeId", "planFile"], additionalProperties: false } },
        fixed: { type: "object", additionalProperties: true, description: "Exact shared PLAN scalar conditions, preserving types" }, vary: { type: "object", additionalProperties: { type: "array", items: {} }, description: "Explicit varying PLAN values" },
        budget: { type: "integer", minimum: 0 }, perNodeBudget: { type: "object", additionalProperties: { type: "integer", minimum: 0 } }, queueBudget: { type: "integer", minimum: 0 },
        suggestions: { type: "array", items: { type: "object", properties: { id: text("Unique suggestion ID"), reason: text("Reason grounded in selected sources"), condition: { type: "object", additionalProperties: true }, evidence: { type: "array", items: { type: "object", properties: { kind: { type: "string", enum: ["log", "result"] }, nodeId: text("Source node"), runId: text("Source run"), jobIndex: { type: "integer", minimum: 0 }, workerId: text("Source Worker for result"), path: text("Exact result file path") }, required: ["kind", "nodeId", "runId", "jobIndex"], additionalProperties: false } } }, required: ["id", "reason", "condition", "evidence"], additionalProperties: false } },
        selected: { type: "array", items: { type: "object", properties: { nodeId: text("Target node"), index: { type: "integer", minimum: 0 }, commit: text("Preview commit"), planRevision: text("Preview PLAN revision"), identity: text("Preview row identity"), parameters: { type: "object", additionalProperties: true }, suggestionId: text("Optional sourced suggestion ID"), rerunOf: text("Explicit verified source run for a new rerun"), priority: { type: "number" }, minMemoryMb: { type: "number", minimum: 0 }, cardCount: { type: "integer", minimum: 1 } }, required: ["nodeId", "index", "commit", "planRevision", "identity", "parameters", "priority", "minMemoryMb", "cardCount"], additionalProperties: false } },
        requestId: text("Stable approval request ID"), confirm: boolean
    }, ["action", "roundId", "seed", "targets", "fixed", "vary", "budget"], "experiment"),
    tool("research_compare", "research.compare", "Compare explicitly selected completed runs and exact current Worker result files; reports incomparable conditions and only the missing selected controls without dispatching", {
        roundId: text("Exact round ID"), seed: integer, condition: { type: "object", additionalProperties: true, description: "Explicit shared typed PLAN conditions" }, metric: text("User-selected metric name"),
        selector: { type: "object", properties: { format: { type: "string", enum: ["json", "csv"] }, path: texts("Exact JSON property path"), column: text("Exact CSV column"), row: { type: "integer", minimum: 0 } }, required: ["format"], additionalProperties: false },
        targets: { type: "array", items: { type: "object", properties: { nodeId: text("Round node ID"), planFile: text("Saved PLAN"), runId: text("Exact completed node run ID; omit for missing control"), jobIndex: { type: "integer", minimum: 0 }, workerId: text("Original Worker"), path: text("Exact declared output file"), priority: { type: "number" }, minMemoryMb: { type: "number", minimum: 0 }, cardCount: { type: "integer", minimum: 1 } }, required: ["nodeId", "planFile"], additionalProperties: false } },
        pairs: { type: "array", items: { type: "object", properties: { left: text("Reference node ID"), right: text("Comparison node ID") }, required: ["left", "right"], additionalProperties: false } },
        budget: { type: "integer", minimum: 0 }, perNodeBudget: { type: "object", additionalProperties: { type: "integer", minimum: 0 } }
    }, ["roundId", "seed", "condition", "metric", "selector", "targets", "pairs", "budget"], "experiment"),
    tool("research_closure", "research.closure", "Preview only the user's selected promote, retain or cleanup choices and registered shared weight references; use existing exact-location actions for actual operations", {
        roundId: text("Exact round ID"), choices: { type: "array", items: { type: "object", properties: { nodeId: text("Exact node ID"), action: { type: "string", enum: ["promote", "retain", "cleanup"] } }, required: ["nodeId", "action"], additionalProperties: false } }
    }, ["roundId", "choices"], "experiment"),
    tool("research_final", "research.final", "Preview or freeze a selected final framework, then separately request native approval for the listed multi-seed formal plan; no run is dispatched", {
        action: { type: "string", enum: ["preview", "freeze", "formalPlan"] }, roundId: text("Exact round ID"), nodeId: text("Selected final node ID"), planFile: text("Selected saved PLAN"), index: { type: "integer", minimum: 0 }, seed: integer,
        configPaths: texts("Explicit local project-relative configuration files"), inputWeights: { type: "array", items: { type: ["string", "object"], properties: { location: { type: "string", enum: ["local", "worker"] }, workerId: text("Enabled Worker ID when location is worker"), path: text("Registered project-relative weight path") }, required: ["location", "path"], additionalProperties: false }, description: "Local relative strings or exact local/Worker locations; Worker inventory uses existing authorization and confirmation" }, freezeId: text("Exact current freeze ID"), seeds: { type: "array", items: integer }, confirm: boolean
    }, ["action", "roundId"], "experiment"),
    tool("research_observe", "research.observe", "Actively query the exact node run and its task identities through the existing branch confirmation. Completion and result evidence remain separate", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), runId: text("Exact node run ID"), confirm: { type: "boolean" }
    }, ["roundId", "nodeId", "runId", "confirm"], "experiment"),
    tool("research_log", "research.log", "Read the current Worker log tail for the exact node run and task index after native confirmation; reports byte scope when supplied by Worker", {
        roundId: text("Exact round ID"), nodeId: text("Exact node ID"), runId: text("Exact node run ID"), jobIndex: { type: "integer", minimum: 0 }, confirm: { type: "boolean" }
    }, ["roundId", "nodeId", "runId", "jobIndex", "confirm"], "experiment"),
    tool("project_registry", "projects.registry", "Inspect registered ancestor and branch projects"),
    tool("branch_register_ancestor", "projects.registerAncestor", "Choose and confirm an existing ancestor project in VS Code", { suggestedDirectory: text("Optional absolute directory for the user to approve before Git inspection") }, [], "configuration"),
    tool("branch_register", "projects.registerBranch", "Choose and confirm an existing branch project in VS Code", { suggestedDirectory: text("Optional absolute directory for the user to approve before Git inspection") }, [], "configuration"),
    tool("branch_create", "projects.createBranch", "Choose and confirm a new branch worktree and its exact local target in VS Code", {}, [], "configuration"),
    tool("branch_open", "projects.openBranch", "Confirm opening an exact registered project in a new VS Code window", { branchProjectId: text("Exact registered project ID") }, ["branchProjectId"], "configuration"),
    tool("branch_forget", "projects.forget", "Remove only one ancestor or branch registration after native confirmation; directories and Git content are retained", { kind: { type: "string", enum: ["ancestor", "branch"] }, branchProjectId: text("Exact registered project ID") }, ["kind", "branchProjectId"], "configuration"),
    tool("branch_local_summary", "projects.compareLocal", "Actively refresh local task completion and source provenance across registered roots; no remote query", {}, [], "experiment"),
    tool("branch_verify_head", "projects.verifyHead", "Read-only comparison of the selected registered root and exact PLAN's verified source manifest with its current Git HEAD", { branchRoot: text("Exact registered project root"), planId: text("Exact PLAN ID in that root's local queue") }, ["branchRoot", "planId"], "experiment"),
    tool("branch_removal_preview", "projects.branchRemovalPreview", "Read the exact local and configured Worker branch directories, Git state and protected path conflicts; this does not authorize or execute deletion. After independently verifying that a registered branch was merged, ask the user whether to review removal with branch_removal_preview and branch_removal; do not claim a merge or offer cleanup as a merge result when it failed or is unknown", { branchProjectId: text("Exact registered branch ID") }, ["branchProjectId"], "experiment"),
    tool("branch_removal", "projects.branchRemoval", "Open the host's two human reviews for selected registered branch paths, worktree metadata and optional Git references", { branchProjectId: text("Exact registered branch ID"), nodeIds: { type: "array", items: text("Exact Worker ID or local; may be empty") }, worktree: { type: "boolean", description: "Include associated local worktree metadata; defaults to false and requires the workspace to be absent before removal" }, localRef: { type: "boolean", description: "Include the local branch reference; defaults to false" }, githubRef: { type: "boolean", description: "Include the GitHub branch reference; defaults to false" } }, ["branchProjectId", "nodeIds"], "experiment"),
    tool("branch_removal_continue", "projects.branchRemovalContinue", "Review and continue only unsent targets from the existing approved branch removal; unknown submissions are never resent", { branchProjectId: text("Exact registered branch ID") }, ["branchProjectId"], "experiment"),
    tool("branch_removal_status", "projects.branchRemovalStatus", "Actively query an unfinished branch removal; never resends it", { branchProjectId: text("Exact registered branch ID") }, ["branchProjectId"], "experiment"),
    tool("branch_plans", "projects.branchPlans", "List PLANs from the selected registered project without requiring its window to be open", { branchRoot: text("Exact registered project root") }, ["branchRoot"], "experiment"),
    tool("branch_plan_preview", "projects.branchPreview", "Inspect a registered project's local PLAN and configured Worker roots; this does not validate or contact Workers", { branchRoot: text("Exact registered project root"), planFile: plan.planFile }, ["branchRoot", "planFile"], "experiment"),
    tool("branch_plan_archive", "projects.branchPlanArchive", "Confirm and archive an inactive PLAN in the selected registered project", { branchRoot: text("Exact registered project root"), planFile: plan.planFile }, ["branchRoot", "planFile"], "configuration"),
    tool("branch_plan_archive_copy", "projects.branchPlanArchiveCopy", "Confirm a copy of a selected PLAN into that project's archive", { branchRoot: text("Exact registered project root"), planFile: plan.planFile }, ["branchRoot", "planFile"], "configuration"),
    tool("branch_plan_restore", "projects.branchPlanRestore", "Confirm restoration of one registered project's archived PLAN without starting it", { branchRoot: text("Exact registered project root"), planFile: plan.planFile }, ["branchRoot", "planFile"], "configuration"),
    tool("branch_plan_run", "projects.branchRun", "Review and submit one saved PLAN using the registered branch's own Workers and queue; exact targets and output conflicts require confirmation in VS Code", { branchRoot: text("Exact registered project root"), planFile: plan.planFile }, ["branchRoot", "planFile"], "experiment"),
    tool("branch_task_dispatch", "projects.branchManualDispatch", "Select and confirm one exact branch task, Worker and GPU in VS Code before dispatch", { branchRoot: text("Exact registered project root") }, ["branchRoot"], "experiment"),
    tool("branch_artifact_read", "projects.branchArtifactRead", "Read a current file inside an exact branch task's declared artifact scope, after native confirmation of branch, Worker, SSH and path; does not establish historical log provenance", { branchRoot: text("Exact registered project root"), workflowId: text("Exact workflow ID"), workerId: text("Worker recorded for the task"), commandId: text("Original command ID"), path: text("Exact project-relative file path") }, ["branchRoot", "workflowId", "workerId", "commandId", "path"], "sync"),
    tool("branch_artifact_download", "projects.branchArtifactDownload", "Confirm and stream a current declared branch task artifact to its project path without overwriting", { branchRoot: text("Exact registered project root"), workflowId: text("Exact workflow ID"), workerId: text("Worker recorded for the task"), commandId: text("Original command ID"), path: text("Exact project-relative file path") }, ["branchRoot", "workflowId", "workerId", "commandId", "path"], "sync"),
    tool("branch_artifact_sync", "projects.branchArtifactSync", "Select a completed branch task and confirm its exact Worker and artifact scopes in VS Code before synchronization", { branchRoot: text("Exact registered project root") }, ["branchRoot"], "experiment"),
    tool("branch_runs", "projects.branchRuns", "Confirm and query one registered project's tasks using its own Worker configuration; failed observations remain unknown", { branchRoot: text("Exact registered project root") }, ["branchRoot"], "experiment"),
    tool("branch_task_retry", "projects.branchRetry", "Review and retry one exact failed or cancelled branch task; the host rechecks its original identity and output conflicts", {
        branchRoot: text("Exact registered project root"), workflowId: text("Exact workflow ID"), targetWorkerId: text("Original Worker ID"), commandId: task.commandId, jobIndex: integer,
    }, ["branchRoot", "workflowId", "targetWorkerId", "commandId", "jobIndex"], "experiment"),
    tool("branch_task_transfer", "projects.branchTransfer", "Confirm an exact queued task recall, then separately select and confirm its new Worker and GPU; an unconfirmed recall is never resent", {
        branchRoot: text("Exact registered project root"), workflowId: text("Exact workflow ID"), targetWorkerId: text("Original Worker ID"), commandId: task.commandId, jobIndex: integer,
    }, ["branchRoot", "workflowId", "targetWorkerId", "commandId", "jobIndex"], "experiment"),
    tool("branch_task_recall", "projects.branchRecall", "Confirm and recall exactly one queued branch task; unknown existing requests are observed without resending", {
        branchRoot: text("Exact registered project root"), workflowId: text("Exact workflow ID"), targetWorkerId: text("Original Worker ID"), commandId: task.commandId, jobIndex: integer,
    }, ["branchRoot", "workflowId", "targetWorkerId", "commandId", "jobIndex"], "experiment"),
    tool("branch_task_stop", "projects.branchStop", "Review the exact registered branch task and its configured server in VS Code, then stop only that command", {
        branchRoot: text("Exact registered project root"), workflowId: text("Exact queued workflow ID"),
        targetWorkerId: text("Worker ID in the branch project"), commandId: task.commandId,
    }, ["branchRoot", "workflowId", "targetWorkerId", "commandId"], "experiment"),
    tool("project_instances", "projects.instances", "Inspect known project windows; each call still uses its bound live instance"),
    tool("project_file_read", "mcp.projectFile", "Read a project-relative local file as base64 in 256 KiB pages; continue with nextOffset and version until null", { path: text("Exact project-relative file path"), offset: integer, version: text("Version from the preceding page; required for a nonzero offset") }, ["path"]),
    tool("branch_file_read", "projects.branchFileRead", "Read a local file within an exact registered branch in 256 KiB base64 pages", { branchRoot: text("Exact registered project root"), path: text("Branch-relative file path"), offset: integer, version: text("Version from the preceding page; required for a nonzero offset") }, ["branchRoot", "path"], "experiment"),
    tool("project_connect", "invoke", "Start the configured enabled Workers' background tunnels", {}, [], "agents", "startAllConnections"),
    tool("project_prepare", "project.prepare", "Prepare the current project and configured enabled Workers", {}, [], "agents"),
    tool("project_bootstrap", "project.bootstrap", "Recognize and prepare the current project; after confirmation this may connect to and prepare enabled Workers", plan, [], "configuration"),
    tool("project_bootstrap_operation", "project.bootstrap.operation", "Query project bootstrap", operation, ["operationId"]),
    tool("plan_list", "plans.list", "List current and archived PLANs"),
    tool("plan_save", "plans.save", "Review and save exact PLAN text in the current project; saving does not submit a task", { ...plan, text: text("Complete PLAN text to save") }, ["planFile", "text"], "configuration"),
    tool("plan_archive", "invoke", "Archive the selected PLAN after the user confirms its exact source and destination in VS Code", { planFile: plan.planFile }, ["planFile"], "configuration", "archivePlan"),
    tool("plan_archive_copy", "invoke", "Copy the selected PLAN to an archive after the user confirms its exact source and destination in VS Code", { planFile: plan.planFile }, ["planFile"], "configuration", "archivePlanCopy"),
    tool("plan_restore", "invoke", "Restore a selected archived PLAN after the user confirms its exact source and destination in VS Code; does not start it", { planFile: plan.planFile }, ["planFile"], "configuration", "restoreArchivedPlan"),
    tool("plan_preflight", "workflow.plan", "Run the complete PLAN preflight, including required synchronization and directory creation", plan, ["planFile"], "experiment"),
    tool("plan_validate", "plan.validate", "Validate one saved PLAN through the normal host workflow", plan, ["planFile"], "experiment"),
    tool("plan_run", "workflow.run", "Submit a saved PLAN, or resume the same operationId after checking its original outcome. Review in VS Code or, when chat confirmation is enabled, check chat_confirmation_status during submission even after the tool receipt finishes. Query tasks for actual execution", { ...plan, ...operation }, ["planFile"], "experiment"),
    tool("plan_submission_cancel", "workflow.cancelSubmission", "Cancel a recoverable submission only when it is proven not to have crossed its confirmation gate; does not stop tasks", operation, ["operationId"], "experiment"),
    tool("plan_run_batch", "plans.runBatch", "Review and submit all current PLANs or an explicit selection through the same native batch confirmation as the panel", { planFiles: texts("Exact saved project-relative PLAN paths"), all: boolean }, [], "experiment"),
    tool("plan_stop_clear_batch", "plans.stopClearBatch", "Review and stop selected PLANs or all active PLANs and clear confirmed local queue entries; retain PLANs, artifacts and retired deferred history", { planFiles: texts("Exact saved project-relative PLAN paths"), all: boolean }, [], "experiment"),
    tool("plan_filter", "plans.filter", "Preview PLAN selection by structured criteria", { query: text("Search text"), status: texts("PLAN status"), ...plan, planId: text("Exact PLAN identity"), archived: boolean, limit: integer, needsChoice: boolean }),
    tool("task_list", "tasks.list", "Actively query Worker tasks and their native completion evidence; workflow progress precedes filters and limit", { workerId: text("Exact Worker ID"), workflowId: text("Exact parent workflow ID"), commandId: text("Exact task command ID"), jobIndex: { type: "integer", minimum: 0, description: "Exact PLAN child index" }, compact: { type: "boolean", description: "Return concise task facts and detail identity; omit command, diagnostics and Worker snapshots" }, plan: text("PLAN path or name contains"), case: text("Case contains"), seed: { type: ["string", "number"] }, name: text("Find PLAN, case, workflow or command name"), activeState: { type: "string", enum: ["running", "queued"] }, groupWaiting: boolean, includeEvidence: boolean, includeHistory: boolean, terminal: { type: "string", enum: ["all", "completed", "failed", "cancelled"], description: "Optional observed terminal tasks" }, finishedAfter: text("Inclusive ISO completion time"), finishedBefore: text("Inclusive ISO completion time"), limit: { type: "integer", minimum: 0, description: "Maximum task rows; zero returns none" } }),
    tool("task_failure_logs", "tasks.failureLogs", "Read short logs and confirmed failure evidence for selected exact tasks; one observation per Worker and errors per task", { targets: { type: "array", items: { type: "object", properties: { workerId: task.workerId, workflowId: text("Exact workflow ID"), commandId: task.commandId, index: { type: "integer", minimum: 0 } }, required: ["workerId", "workflowId", "commandId", "index"], additionalProperties: false } }, lines: { type: "integer", minimum: 0 } }, ["targets"]),
    tool("task_observe_changes", "tasks.observeChanges", "Actively observe a project or one Worker and compare with the explicitly supplied previous observation of the same scope", { workerId: task.workerId, previous: { type: "object", description: "The observation returned by the previous call for this exact project and Worker scope" } }),
    tool("panel_shared_reference", "panel.sharedReference", "Read the one reference explicitly shared by the user in this project window; no clipboard or background capture"),
    tool("project_tool_check", "mcp.projectToolCheck", "Check the current project window, version, granted permissions and available tools. Tool visibility alone never authorizes execution."),
    tool("panel_location", "mcp.panelLocation", "Return a window-specific link to an exact task, GPU or transfer. Offer the link to the user. Do not open it automatically.", {
        kind: { type: "string", enum: ["task", "gpu", "transfer"] }, ...task, workflowId: text("Original workflow ID"),
        index: { type: "integer", minimum: 0 }, gpuId: text("GPU index"), ...operation, operationInstanceId: text("Original transfer instance"),
    }, ["kind"]),
    tool("task_log_search_many", "tasks.logSearch", "Search literal text in the returned log window of each selected exact task; each result carries its own range and errors", { targets: { type: "array", items: { type: "object", properties: { workerId: task.workerId, workflowId: text("Exact workflow ID"), commandId: task.commandId, index: { type: "integer", minimum: 0 } }, required: ["workerId", "workflowId", "commandId", "index"], additionalProperties: false } }, query: text("Non-empty literal text"), recentMatches: { type: "integer", minimum: 0 }, contextLines: { type: "integer", minimum: 0 } }, ["targets", "query"]),
    tool("task_availability", "tasks.availability", "Mark one exact job unavailable or restore it after the same native reason and confirmation as the panel; unstarted jobs need no Worker or command ID", {
        planId: text("Exact PLAN queue ID"), planFile: plan.planFile, jobIndex: integer, attempt: integer, commandId: text("Original command ID; omit for an undispatched job"),
        action: { type: "string", enum: ["mark", "restore"] }
    }, ["planId", "planFile", "jobIndex", "attempt", "action"], "experiment"),
    tool("task_isolation_recheck", "tasks.isolationRecheck", "Recheck one pending job's output isolation and enter the existing native path review where needed; no tool argument replaces user confirmation", {
        planId: text("Exact PLAN queue ID"), planFile: plan.planFile, jobIndex: integer, attempt: integer, commandId: text("Original command ID; omit for an undispatched job")
    }, ["planId", "planFile", "jobIndex"], "experiment"),
    tool("job_artifact_status", "tasks.artifactStatus", "Check the exact completed job's declared artifacts within the selected Worker sync scope, without transfers. With one enabled Worker, no cross-Worker sync is needed and files are not checked", { planId: text("Exact PLAN workflow ID"), jobIndex: integer, commandId: task.commandId }, ["planId", "jobIndex", "commandId"], "experiment"),
    tool("job_artifact_sync", "tasks.artifactSync", "Review the exact completed job, scopes and enabled Workers before retrying synchronization. With one enabled Worker, no cross-Worker sync is needed and files are not checked", { planId: text("Exact PLAN workflow ID"), jobIndex: integer, commandId: task.commandId }, ["planId", "jobIndex", "commandId"], "experiment"),
    tool("job_artifact_stage_release", "tasks.artifactStageRelease", "Review and isolate the exact job's observed stale staging slot on its destination Worker; permanent deletion requires separate native review and two confirmations", { planId: text("Exact PLAN workflow ID"), jobIndex: integer, commandId: task.commandId, workerId: task.workerId }, ["planId", "jobIndex", "commandId", "workerId"], "experiment"),
    tool("job_artifact_stage_review", "tasks.artifactStageReview", "Check the original staging isolation request and open the native permanent-deletion review with two confirmations", { token: text("Original staging isolation token"), workerId: task.workerId }, ["token", "workerId"], "experiment"),
    tool("task_stop", "tasks.stop", "Stop exactly one job by its original command ID; preserve other jobs, logs and artifacts", {
        ...task, workflowId: text("Original workflow ID, when present"),
    }, ["workerId", "commandId"], "experiment"),
    tool("task_retry", "tasks.retry", "Review and explicitly retry one selected new-protocol job; native confirmation shows every enabled Worker needed for preparation and the selected task Worker", {
        planId: text("Exact existing PLAN queue ID"), jobIndex: integer, commandId: text("Original job command ID")
    }, ["planId", "jobIndex", "commandId"], "experiment"),
    tool("task_rerun", "tasks.rerun", "Review an explicitly selected completed task and run only that task using the current PLAN after native confirmation and output review", {
        planId: text("Exact PLAN queue ID"), jobIndex: integer, commandId: text("Original job command ID")
    }, ["planId", "jobIndex", "commandId"], "experiment"),
    tool("task_recall", "tasks.recall", "Review and recall one exact queued task; an unknown existing request is observed without resending", {
        planId: text("Exact PLAN queue ID"), jobIndex: integer, workerId: task.workerId, commandId: task.commandId
    }, ["planId", "jobIndex", "workerId", "commandId"], "experiment"),
    tool("task_transfer", "tasks.transfer", "Review the exact queued task and select an authorized Worker before recall and dispatch with a new command identity", {
        planId: text("Exact PLAN queue ID"), planFile: text("Exact PLAN path"), jobIndex: integer, workerId: task.workerId, commandId: task.commandId,
        targetWorkerId: text("Proposed target Worker; the user must select and confirm it in VS Code"),
        preparationWorkerIds: texts("Exact enabled Worker IDs required by normal preparation")
    }, ["planId", "planFile", "jobIndex", "workerId", "commandId", "targetWorkerId", "preparationWorkerIds"], "experiment"),
    tool("plan_stop", "invoke", "Stop one exact operation on its Worker. For protocol 2 use the running job's commandId as operationId. This does not stop every task sharing the PLAN file.", {
        workerId: task.workerId, ...plan, ...operation,
        manualStopType: text("Optional user-supplied stop reason; it does not determine task success"),
    }, ["workerId", "planFile", "operationId"], "experiment", "stopExperiment"),
    tool("task_dispatch", "tasks.dispatch", "Dispatch selected jobs to one Worker after native review of all enabled preparation Workers, or freeze remaining jobs for quota allocation. Explicit dispatch requires preparationWorkerIds matching all enabled Workers.", {
        workflowId: text("Existing workflow ID"), workflowIds: texts("Existing workflow IDs for quota allocation"), all: { ...boolean, description: "Select all remaining PLANs for quota allocation" },
        distribution: { type: "string", enum: ["explicit_gpu", "quota_remaining"] }, indices: { type: "array", items: integer, description: "Nonnegative job indices for selected-job dispatch" },
        workerId: task.workerId, preparationWorkerIds: texts("Exact IDs of all enabled Workers that normal preparation must cover"), gpuId: text("GPU ID; omit for automatic selection"), gpuSelection: { type: "string", enum: ["automatic", "specific"] },
        stopRunning: { ...boolean, description: "Explicitly request stopping selected running jobs before dispatch" }, expectedCommands: { ...object, description: "Original command IDs keyed by job index for exact stop review" },
    }, [], "experiment"),
    tool("task_preflight", "tasks.preflight", "Read-only preflight of one existing Worker task. environmentOnly requires preflightPaneIsolation on the Worker to keep the Agent window out of the task inventory.", { ...task, environmentOnly: boolean, completedOutputVerify: boolean }, ["workerId", "commandId"]),
    tool("task_preflight_status", "tasks.preflight.status", "Read the original preflight or its cancellation receipt by operationId on the same Worker", { workerId: task.workerId, ...operation }, ["workerId", "operationId"]),
    tool("task_preflight_cancel", "tasks.preflight.cancel", "Request cancellation of an active read-only preflight by its original operationId. Check the returned operationId with task_preflight_status, then verify the original preflight separately", { workerId: task.workerId, ...operation }, ["workerId", "operationId"], "experiment"),
    tool("operation_list", "operations.list", "Observe operation receipts and real completion status", { ...operation, ...plan, status: text("Operation status"), offset: integer, limit: integer }),
    tool("operation_get", "mcp.operation", "Observe a long tool request, including interrupted observation or unavailable result; request success does not prove experiment completion", operation, ["operationId"]),
    tool("gpu_status", "gpu.list", "Current Worker GPU observations; refresh reads only the specified Worker", { workerId: task.workerId, refresh: boolean }),
    tool("gpu_history", "gpu.history", "Recorded GPU observations; specify Worker, GPU and optional time interval", { serverId: task.workerId, gpuId: text("Exact GPU index"), start: { type: ["string", "number"] }, end: { type: ["string", "number"] }, maxPoints: integer }),
    tool("gpu_compare", "gpu.compare", "Compare independent recorded GPU samples on one time axis without interpolation", { targets: { type: "array", items: { type: "object", properties: { serverId: task.workerId, gpuId: text("Exact GPU index") }, required: ["serverId", "gpuId"] } }, start: { type: ["string", "number"] }, end: { type: ["string", "number"] }, maxPoints: integer }, ["targets"]),
    tool("log_read", "live.output", "Read selected task output; continue with offset and fileIdentity, or read the adjacent previous page with before and fileIdentity, in the same project, Worker and runKey", { workerId: task.workerId, runKey: text("Original run key"), since: integer, fileIdentity: text("Previously returned file identity when continuing"), resume: boolean, before: { type: "integer", minimum: 1, description: "Exclusive byte end of the adjacent earlier page; use the previous startByte" }, until: { type: "integer", minimum: 0, description: "Optional exclusive byte end for a previously returned window" } }, ["workerId", "runKey"]),
    tool("tmux_list", "tmux.list", "List actual windows of a configured Worker", { workerId: task.workerId }, ["workerId"]),
    tool("tmux_capture", "tmux.capture", "Read the complete available capture of the selected Worker window or pane", { workerId: task.workerId, window: text("Native tmux window ID, pane ID, or supported explicit target") }, ["workerId", "window"]),
    tool("tensorboard_status", "tensorboard.status", "Query the configured Worker's project-owned TensorBoard window and listener", { workerId: task.workerId }, ["workerId"]),
    tool("tensorboard_start", "tensorboard.start", "Start this project's TensorBoard using the configured environment; verify listener and proxy without opening a browser", { workerId: task.workerId }, ["workerId"], "experiment"),
    tool("tensorboard_stop", "tensorboard.stop", "Close only this project's verified TensorBoard window; preserve Agent, Scheduler and experiment windows", { workerId: task.workerId }, ["workerId"], "experiment"),
    tool("tensorboard_viewer", "tensorboard.viewer", "Return a short-lived local viewer link bound to this workspace; native view requires a ready TensorBoard service; never opens the browser", {
        workerId: task.workerId, view: { type: "string", enum: ["scalars", "native"] },
    }, ["workerId"]),
    tool("branch_tensorboard_status", "projects.branchTensorboardStatus", "Query TensorBoard for one Worker of a registered branch", { branchRoot: text("Exact registered project root"), targetWorkerId: text("Worker ID in the branch") }, ["branchRoot", "targetWorkerId"], "experiment"),
    tool("branch_tensorboard_viewer", "projects.branchTensorboardViewer", "Return a short-lived viewer link for a registered branch without opening a browser", { branchRoot: text("Exact registered project root"), targetWorkerId: text("Worker ID in the branch"), view: { type: "string", enum: ["scalars", "native"] } }, ["branchRoot", "targetWorkerId"], "experiment"),
    tool("branch_tensorboard_start", "projects.branchTensorboardStart", "Start TensorBoard for one registered branch after the user confirms the exact target in VS Code", { branchRoot: text("Exact registered project root"), targetWorkerId: text("Worker ID in the branch") }, ["branchRoot", "targetWorkerId"], "experiment"),
    tool("branch_tensorboard_stop", "projects.branchTensorboardStop", "Stop only the confirmed branch TensorBoard on one Worker", { branchRoot: text("Exact registered project root"), targetWorkerId: text("Worker ID in the branch") }, ["branchRoot", "targetWorkerId"], "experiment"),
    tool("server_test", "server.testAll", "Check all configured enabled Worker connections", { refresh: boolean }),
    tool("agent_inspect", "agents.lifecycle", "Inspect assigned Agent services", { serverIds: texts("Configured Worker ID"), isolatedTmuxSocket: text("Optional absolute private tmux socket under one Worker's project directory") }, ["serverIds"]),
    ...["ensure", "stop", "restart", "migrate"].map(action => tool("agent_" + action, "agents.lifecycle", `${action} only the configured Workers' assigned Agent windows` +
        (["ensure", "restart"].includes(action) ? "; requires the packaged runtime to be deployed: run project_prepare first after a plugin upgrade or runtime hash mismatch" : ""), { serverIds: texts("Configured Worker ID"), ...(action === "migrate" ? { migrationDigests: object,
            isolatedTmuxSocket: text("Private socket from the same single-Worker inspection, if used"),
            isolatedClosedWindow: { type: "object", description: "Original legacyMigration.tmuxWindow for a migration interrupted after closing the window. Requires the same private socket and Worker digest. Rechecks the stopped service without closing it again." } } : {}) }, ["serverIds"], "agents", action)),
    tool("configuration_list", "config.list", "Inspect plugin configuration"),
    tool("state_keys", "state.list", "Inspect available plugin state keys and their storage scope"),
    tool("state_value", "state.get", "Read one plugin state value", { key: text("Declared state key") }, ["key"]),
    approvalTool("state_set", "state.set", "Change an explicitly declared writable plugin state key", { key: text("Declared writable state key"), value: {} }, ["key", "value"], "experiment"),
    approvalTool("state_reset", "state.reset", "Reset an explicitly declared writable plugin state key", { key: text("Declared writable state key") }, ["key"], "experiment"),
    tool("configuration_get", "config.get", "Read a VS Code configuration value; effective shared Worker settings are available through state_value setupConfig", { key: configurationKey }, ["key"]),
    tool("configuration_set", "config.set", "Set a global, workspace or workspaceFolder configuration value using its declared scope", { key: configurationKey, value: {}, scope: { type: "string", enum: ["global", "workspace", "workspaceFolder"] } }, ["key", "value", "scope"], "configuration"),
    tool("configuration_reset", "config.reset", "Reset a configuration value at its declared scope", { key: configurationKey, scope: { type: "string", enum: ["global", "workspace", "workspaceFolder"] } }, ["key", "scope"], "configuration"),
    tool("sync_scope_read", "sync.scope.read", "Read the effective automatic sync selection in this project window; open a registered branch in its own project window first", { mode: { type: "string", enum: ["local", "workers"] } }, ["mode"], "sync"),
    tool("sync_scope_preview", "sync.scope.preview", "List one directory in the current project's sync tree, querying only the explicitly named Workers; an empty list reads only local files", { mode: { type: "string", enum: ["local", "workers"] }, relativePath: text("Project-relative directory or ."), serverIds: texts("Explicit enabled Worker IDs") }, ["mode", "relativePath", "serverIds"], "sync"),
    tool("sync_scope_save", "sync.scope.save", "Save automatic sync selection after exact project and path review in VS Code", { mode: { type: "string", enum: ["local", "workers"] }, paths: texts("Selected project-relative paths"), excluded: texts("Excluded descendants") }, ["mode", "paths", "excluded"], "sync"),
    tool("worker_configure", "workers.configure", "Save the current project's configured Worker settings; other projects keep their own settings", {
        workerId: text("Configured Worker ID, including a disabled Worker"), patch: { type: "object", properties: {
                condaEnvMode: { type: "string", enum: ["inherit", "system", "path"] }, condaEnv: text("Absolute research environment path"),
                workerHost: text("SSH hostname"), workerUser: text("SSH user, empty uses SSH default"), workerSshPort: integer,
                sshConfigAlias: text("OpenSSH alias"), savedSessionPath: text("Saved Xshell session path"), savedSessionForwardIndex: integer,
                agentSessionPath: text("Agent session path"), authMethod: { type: "string", enum: ["password", "key", "auto"] }, privateKeyPath: text("Local private key file path; never key contents"),
                remoteAgentHost: text("Agent bind host"), remoteTelemetryPort: integer, localForwardPort: integer,
                agentProjectDir: text("Remote project parent"), projectWorkDir: text("Remote project code directory"),
                agentInstallDir: text("Remote Agent installation directory"), agentStateDir: text("Remote Agent state directory"), workerStateDir: text("Remote Worker state directory"),
                enabled: boolean, maxConcurrentGpus: {}, gpuJobsPerCard: integer, gpuMinFreeMemoryGb: { type: "number" }, gpuMaxConcurrentCards: integer,
                gpuCardOverrides: { type: "object", description: "Complete per-card map; empty map clears overrides, empty fields inherit", additionalProperties: { type: "object", properties: { gpuJobsPerCard: { type: ["number", "string"] }, gpuMinFreeMemoryGb: { type: ["number", "string"] } }, additionalProperties: false } },
            }, additionalProperties: false },
    }, ["workerId", "patch"], "configuration"),
    tool("panel_diagnostics", "panel.diagnostics", "Inspect current panel health and render evidence"),
    tool("cleanup_list", "plans.cleanup.list", "List existing protected cleanup requests"),
    tool("cleanup_review", "mcp.cleanup.review", "Review an existing PLAN cleanup preview through the enabled chat channel. Deletion still uses the companion's two exact-path confirmations; this tool never executes deletion.", { ...token, digest: text("Exact digest returned by cleanup_preview") }, ["token", "digest"], "sync"),
    tool("cleanup_status", "plans.cleanup.status", "Observe an existing cleanup request", operation, ["operationId"]),
    tool("cleanup_preview", "plans.cleanup.preview", "Build a protected path preview for user review", { ...plan, action: { type: "string", enum: ["move", "delete", "isolate"] }, verifiedOnly: boolean }, ["planFile"]),
    tool("cleanup_continue", "plans.cleanup.continue", "Continue collecting the same cleanup preview", { ...operation, verifiedOnly: boolean }, ["operationId"]),
    tool("cleanup_recheck", "plans.cleanup.recheck", "Recheck one node of an existing cleanup preview", { nodeId: text("Exact preview node ID") }, ["nodeId"]),
    tool("cleanup_cancel", "plans.cleanup.cancel", "Cancel an existing cleanup request", operation, ["operationId"], "sync"),
    tool("cleanup_resume", "plans.cleanup.resume", "Continue an existing human-confirmed cleanup request", operation, ["operationId"], "sync"),
    tool("cleanup_restore_preview", "plans.cleanup.restore", "Preview restoration from the original cleanup operation", operation, ["operationId"]),
    tool("cleanup_execute", "plans.cleanup.execute", "Execute the existing cleanup request after the required human path confirmations", operation, ["operationId"], "sync"),
    tool("file_cleanup_preview", "files.cleanup.preview", "Freeze exact file targets for human review; does not delete or confirm", {
        ...fileNode, action: { type: "string", enum: ["move", "delete", "restore", "isolate"] },
        observationMode: { type: "string", enum: ["managed_tmux"], description: "Use managed tmux observation for this preview" }, targets: { type: "array", items: {
                ...fileTarget, properties: { ...fileTarget.properties, destination: text("Exact project-relative destination"), archiveBatch: text("Exact archive batch identity") },
            } },
    }, ["location", "action", "targets"], undefined, undefined, "sftp"),
    tool("file_cleanup_inspect", "files.cleanup.inspect", "Observe one exact project file target", { ...fileNode, target: fileTarget, presenceOnly: boolean, allowMissing: boolean }, ["location", "target"], undefined, undefined, "sftp"),
    tool("file_cleanup_observe_batch", "files.cleanup.observeBatch", "Actively observe a batch of exact project paths without deleting them", {
        ...fileNode, observationId: text("Identity of this observation round"), rootIdentity: object,
        readConcurrency: { type: "integer", description: "Use 1 or 2 concurrent reads; defaults to 1" }, targets: { type: "array", items: { ...fileTarget, properties: { ...fileTarget.properties,
                    key: text("Unique target key. Omitted keys receive decimal numbers in request order."), backendToken: text("Original preview token, if observing a frozen request"), backendIndex: integer,
                    backendDigest: text("Original frozen backend digest"), device: { type: ["string", "number"], description: "Original device identity" }, inode: { type: ["string", "number"], description: "Original inode identity" },
                    isolationRelativePath: text("Original preview isolation path"), fingerprint: text("Original preview content identity"),
                } } },
    }, ["location", "observationId", "targets"], undefined, undefined, "sftp"),
    tool("file_cleanup_review", "mcp.fileReview", "Open local human path review for a frozen file request; permanent deletion needs both review pages", { ...fileNode, ...token }, ["location", "token"]),
    ...["status", "check", "verify"].map(action => tool("file_cleanup_" + action, "files.cleanup." + action, "Observe the original file cleanup request", {
        ...fileNode, ...token, ...(action !== "status" ? { index: integer } : {}),
    }, ["location", "token", ...(action !== "status" ? ["index"] : [])], undefined, undefined, "sftp")),
    ...["execute", "settle"].map(action => tool("file_cleanup_" + action, "files.cleanup." + action, "Continue the original file cleanup after stored human confirmations; no confirmation factors accepted", {
        ...fileNode, ...token, digest: text("Original frozen preview digest"), index: integer,
    }, ["location", "token", "digest", "index"], "sync", undefined, "sftp")),
    tool("sftp_status", "status", "Inspect the same-window SimpleSFTP service", {}, [], undefined, undefined, "sftp"),
    tool("sftp_connection", "mcp.sftpConnection", "Inspect availability or the actual connection error of the companion SimpleSFTP instance"),
    tool("sftp_servers", "servers.list", "List configured SimpleSFTP server profiles", {}, [], undefined, undefined, "sftp"),
    tool("sftp_target", "target.show", "Inspect the current workspace transfer target", {}, [], undefined, undefined, "sftp"),
    tool("sftp_transfers", "transfers.list", "Observe the current window's transfers", {}, [], undefined, undefined, "sftp"),
    tool("sftp_configuration_list", "config.list", "Inspect companion plugin configuration", {}, [], undefined, undefined, "sftp"),
    tool("sftp_configuration_get", "config.get", "Read one companion plugin configuration", { key: sftpConfigurationKey }, ["key"], undefined, undefined, "sftp"),
    approvalTool("sftp_configuration_set", "config.set", "Change a global companion plugin setting", { key: sftpConfigurationKey, value: {} }, ["key", "value"]),
    approvalTool("sftp_configuration_reset", "config.reset", "Reset a global companion plugin setting", { key: sftpConfigurationKey }, ["key"]),
    approvalTool("sftp_server_activate", "servers.setActive", "Change the global active server profile", { id: text("Configured SimpleSFTP profile ID") }, ["id"]),
    approvalTool("sftp_server_save", "servers.save", "Create or update a server profile", { server: {
            type: "object", properties: { id: text("Profile ID"), label: text("Display name"), host: text("SSH host"), port: integer,
                username: text("SSH account"), remotePath: text("Absolute remote project root"), privateKeyPath: text("Existing local key path"),
                enabled: boolean, sshConfigHost: text("OpenSSH host alias"), sshConfigAlias: text("OpenSSH host alias") }, additionalProperties: false,
        }, setActive: boolean }, ["server"]),
    approvalTool("sftp_server_delete", "servers.delete", "Remove a server profile record", { id: text("Exact profile ID") }, ["id"]),
    approvalTool("sftp_server_import", "servers.importSshConfig", "Import SSH profiles into the global server directory", {}),
    approvalTool("sftp_target_update", "target.update", "Change this workspace's SFTP target", { patch: {
            type: "object", properties: { host: text("SSH host"), port: integer, username: text("SSH account"), remotePath: text("Absolute remote project root"), privateKeyPath: text("Existing local key path") }, additionalProperties: false,
        } }, ["patch"]),
    approvalTool("sftp_confirmation_reset", "confirmations.reset", "Reset the companion plugin's remembered path prompts", {}),
    tool("sftp_transfer_reconcile", "transfers.reconcile", "Observe the original transfer outcome without supplying retry commands", { ...operation, operationInstanceId: text("Original transfer instance") }, ["operationId", "operationInstanceId"], "sync", undefined, "sftp"),
    tool("sftp_transfer_cancel", "transfers.cancel", "Cancel an exact transfer owned by this project window", { ...operation, operationInstanceId: text("Original transfer instance"), transferId: text("Transfer ID"), reason: text("Reason") }, ["operationId", "operationInstanceId"], "sync", undefined, "sftp"),
    ...[
        ["sftp_tree", "sync.projectTree", "List the selected Worker's project tree"],
        ["sftp_tree_state", "sync.projectTreeState", "Inspect the project tree observation state"],
        ["sftp_inventory", "sync.projectInventory", "Inspect scoped project content identities"],
        ["sftp_file_stats", "sync.projectFileStats", "Inspect selected project file metadata"],
    ].map(([name, method, description]) => tool(name, method, description, {
        workerId: task.workerId, relativePath: text("Project-relative directory"), paths: texts("Project-relative path"),
        ...(method === "sync.projectInventory" ? { includeHashes: { type: "boolean", description: "Hash only the explicitly supplied paths to obtain identities for memory reads; metadata is returned by default" } } : {}),
        ...(method === "sync.projectTreeState" ? { recursiveEmpty: { type: "boolean", description: "Also verify that the complete directory subtree contains no files or excluded entries" } } : {}),
    }, ["workerId", ...(method === "sync.projectFileStats" ? ["paths"] : [])], undefined, undefined, "sftp")),
    tool("sftp_plan_logs", "sync.planLogPaths", "List log paths belonging to the exact PLAN state", {
        workerId: task.workerId, ...plan, statePath: text("Project-relative Scheduler state path"),
    }, ["workerId", "planFile", "statePath"], undefined, undefined, "sftp"),
    tool("sftp_download_scope", "downloadScope.configure", "Save the current project's download scope", {
        workerId: task.workerId, paths: texts("Project-relative path"), extensions: texts("File extension"), maxFileSizeMB: { type: "number" },
    }, ["workerId"], "sync", undefined, "sftp"),
    tool("sftp_handoff", "handoff.markReady", "Upload this project and mark its handoff ready", { workerId: task.workerId }, ["workerId"], "sync", undefined, "sftp"),
    tool("sftp_from_remote", "sync.fromRemote", "Download this project's saved selected scope from its configured Worker", { workerId: task.workerId }, ["workerId"], "sync", undefined, "sftp"),
    tool("sftp_remote_directories", "remote.listDirs", "List directories inside the selected Worker's configured project root", { workerId: task.workerId, relativePath: text("Project-relative directory, empty for root") }, ["workerId"], "sync", undefined, "sftp"),
    tool("sftp_download_mapped", "sync.downloadMappedPaths", "Read exact declared files into memory without saving them locally; each batch is at most 4 MiB and requires source size and SHA256", {
        workerId: task.workerId, entries: { type: "array", items: { type: "object", properties: {
                    remotePath: text("Source path within the configured Worker project"), localRelativePath: text("Project-relative logical destination"),
                    bytes: integer, sha256: text("Required SHA256 from sftp_inventory with includeHashes or the source manifest"),
                }, required: ["remotePath", "localRelativePath", "bytes", "sha256"], additionalProperties: false } },
    }, ["workerId", "entries"], "sync", undefined, "sftp"),
    tool("sftp_upload_files", "upload.files", "Upload exact workspace files to the configured Worker", {
        workerId: task.workerId, files: texts("Project-relative source file"),
        createOnly: { type: "boolean", description: "Create one destination file only; never overwrite. Provide exactly one project-relative source file. Requires a compatible SimpleSFTP instance." },
    }, ["workerId", "files"], "sync", undefined, "sftp"),
    tool("sftp_upload_workspace", "upload.workspace", "Upload this workspace with its existing configured upload scope", { workerId: task.workerId }, ["workerId"], "sync", undefined, "sftp"),
    tool("sftp_download_paths", "sync.downloadPaths", "Download exact declared paths from the configured Worker to this workspace", {
        workerId: task.workerId, paths: texts("Project-relative path"),
    }, ["workerId", "paths"], "sync", undefined, "sftp"),
    tool("sftp_worker_sync", "sync.serverToServerFpsync", "Sync exact project paths between configured Workers", {
        sourceWorkerId: task.workerId, destinationWorkerId: task.workerId, paths: texts("Project-relative path"),
        compression: { type: "string", enum: ["auto", "gzip", "zstd", "none"] },
    }, ["sourceWorkerId", "destinationWorkerId", "paths"], "sync", undefined, "sftp"),
    tool("sftp_worker_directory", "sync.serverToServer", "Sync one declared project directory between configured Workers without deletion", {
        sourceWorkerId: task.workerId, destinationWorkerId: task.workerId, relativePath: text("Project-relative subdirectory"),
    }, ["sourceWorkerId", "destinationWorkerId", "relativePath"], "sync", undefined, "sftp"),
    tool("sftp_worker_batch", "sync.serverToServerBatch", "Sync an explicit project file batch between configured Workers", {
        sourceWorkerId: task.workerId, destinationWorkerId: task.workerId, relativePaths: texts("Project-relative file"),
    }, ["sourceWorkerId", "destinationWorkerId", "relativePaths"], "sync", undefined, "sftp"),
    ...["list", "summary", "active", "tree", "overview", "health"].map(action => tool("experiment_" + action, "mcp.query", "Structured experiment view: " + action, { full: boolean, ...(action === "list" ? {
            workerId: text("Exact Worker ID"), workflowId: text("Exact parent workflow ID"), status: text("Exact experiment status filter"), type: { type: "string", enum: ["workflow", "worker_run"] }, limit: { type: "integer", minimum: 0, description: "Maximum number of experiments; zero returns none" },
        } : {}) }, [], undefined, "experiment_" + action)),
    ...["status", "inspect", "monitor", "config", "log"].map(action => tool("experiment_" + action, "mcp.query", "Structured one-shot experiment " + action + "; never starts a background watch" + (action === "log" ? "; remote output is limited to the last 256 KiB by the Worker" : ""), { id: text("Exact experiment or command ID"), full: boolean, ...(["log", "monitor"].includes(action) ? { lines: { type: "integer", minimum: 0, description: "Number of trailing lines; zero returns none" } } : {}), ...(action === "monitor" ? { includeObservation: boolean, workerId: task.workerId } : {}) }, ["id"], undefined, "experiment_" + action)),
    tool("experiment_log_window", "mcp.query", "Read recent task log lines with source and range; local history and Worker tail are distinct", { id: text("Exact experiment or command ID"), lines: { type: "integer", minimum: 0, description: "Trailing lines; default 50" } }, ["id"], undefined, "experiment_log_window"),
    tool("experiment_log_search", "mcp.query", "Find literal text in one task log with context and searched scope; Worker logs are the returned tail, up to 256 KiB", { id: text("Exact experiment or command ID"), query: text("Literal text"), contextLines: { type: "integer", minimum: 0, description: "Context lines on each side; default 2" }, recentMatches: { type: "integer", minimum: 0, description: "Return the latest N literal occurrences; matchCount covers the searched window. Omit for the legacy matching-line count." } }, ["id", "query"], undefined, "experiment_log_search"),
    tool("experiment_log_context", "mcp.query", "Expand an exact line and UTF-16 column within the original returned log source range", { id: text("Exact experiment ID"), source: logSource, line: { type: "integer", minimum: 1 }, column: { type: "integer", minimum: 1 }, query: text("Original literal query"), contextLines: { type: "integer", minimum: 0 } }, ["id", "source", "line", "column", "query"], undefined, "experiment_log_context"),
    ...["artifact_list", "artifact_inspect"].map(name => tool(name, "mcp.query", "Inspect artifact metadata", { id: text("Exact experiment or artifact ID"),
        ...(name === "artifact_list" ? { directory: text("Project-relative directory; includes descendants"), extension: text("File extension, with or without dot") } : {}),
        ...(name === "artifact_inspect" ? { match: { type: "string", enum: ["exact", "name"], description: "Use name for explicit legacy filename matching; default is exact ID" } } : {}) }, ["id"], "results", name)),
    tool("resource_available", "mcp.query", "Inspect GPU telemetry and observed task allocations. Set workerId when using refresh=true. Omit refresh to inspect all Workers. Idle observations do not reserve GPUs or grant admission. minCards or minFreeGiB groups qualifying cards by Worker", { workerId: task.workerId, refresh: boolean, minFreeMb: { type: "number", minimum: 0 }, minFreeGiB: { type: "number", minimum: 0 }, minCards: { type: "integer", minimum: 1 }, includeTaskQueries: boolean, sortFree: boolean }, [], undefined, "resource_available"),
    tool("server_list", "mcp.query", "Inspect configured servers", {}, [], undefined, "server_list"),
    tool("plan_matrix", "mcp.query", "Preview the saved PLAN's declared parameter combinations without submitting or validating it", plan, ["planFile"], undefined, "plan_matrix"),
];
function validateToolArguments(schema, value, location = "arguments") {
    if (Array.isArray(schema.type)) {
        if (!schema.type.some(type => typeof value === type && (type !== "number" || Number.isFinite(value))))
            throw Error(location + " must be " + schema.type.join(" or "));
    }
    else if (schema.type === "object") {
        if (!value || typeof value !== "object" || Array.isArray(value))
            throw Error(location + " must be an object");
        const row = value;
        for (const key of schema.required || [])
            if (!Object.hasOwn(row, key))
                throw Error(location + "." + key + " is required");
        for (const [key, item] of Object.entries(row)) {
            const property = schema.properties?.[key];
            if (!property && schema.additionalProperties === false)
                throw Error("Unknown " + location + "." + key);
            if (property)
                validateToolArguments(property, item, location + "." + key);
            else if (schema.additionalProperties && typeof schema.additionalProperties === "object")
                validateToolArguments(schema.additionalProperties, item, location + "." + key);
        }
    }
    else if (schema.type === "array") {
        if (!Array.isArray(value))
            throw Error(location + " must be an array");
        if (schema.items)
            for (const item of value)
                validateToolArguments(schema.items, item, location);
    }
    else if (schema.type === "integer") {
        if (!Number.isSafeInteger(value))
            throw Error(location + " must be an integer");
        if (schema.minimum !== undefined && value < schema.minimum)
            throw Error(location + " must be at least " + schema.minimum);
    }
    else if (schema.type && typeof value !== schema.type)
        throw Error(location + " must be " + schema.type);
    if (schema.enum && !schema.enum.includes(value))
        throw Error(location + " has an unsupported value");
}
