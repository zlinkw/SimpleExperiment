/** Native business results stay intact. Only arrays use the transport's existing { result } envelope. */
type Schema = Record<string, unknown>;
const string: Schema = { type: "string" }, number: Schema = { type: "number" }, boolean: Schema = { type: "boolean" };
const value: Schema = { description: "Native JSON value; its type follows the selected configuration or business field." };
const object = (properties: Record<string, Schema> = {}, required: string[] = []): Schema =>
  ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: true });
const array = (items: Schema): Schema => ({ type: "array", items });
const strings = array(string), record = (items: Schema): Schema => ({ type: "object", additionalProperties: items });
const nullable = (schema: Schema): Schema => ({ anyOf: [schema, { type: "null" }] });
const error = object({ ok: { const: false }, error: string, code: { anyOf: [string, number] }, detail: value }, ["ok"]);
const outcome = (schema: Schema): Schema => ({ anyOf: [schema, error] });

// The same declaration controls host scheduling and the advertised request receipt.
export const LONG_TOOLS = new Set(["research_final", "research_compare", "research_tuning", "research_schedule", "research_bind_code", "research_fixes", "research_prepare", "research_git_create", "research_git_integration", "research_run", "research_observe", "research_log", "task_availability", "task_isolation_recheck", "job_artifact_status", "job_artifact_sync", "job_artifact_stage_release", "job_artifact_stage_review", "sync_scope_read", "sync_scope_preview", "sync_scope_save", "configuration_set", "configuration_reset", "branch_register_ancestor", "branch_register", "branch_create", "branch_open", "branch_forget", "branch_local_summary", "branch_verify_head", "branch_plan_archive", "branch_plan_archive_copy", "branch_plan_restore", "branch_plans", "branch_plan_preview", "branch_file_read", "branch_tensorboard_status", "branch_tensorboard_viewer", "branch_runs", "project_prepare", "project_connect", "plan_preflight", "plan_validate", "plan_save", "plan_run_batch", "plan_stop_clear_batch", "plan_archive", "plan_archive_copy", "plan_restore", "task_retry", "branch_plan_run", "branch_task_dispatch", "branch_artifact_sync", "branch_artifact_read", "branch_artifact_download", "branch_removal_preview", "branch_removal_status", "branch_removal", "branch_removal_continue",
  "agent_ensure", "agent_stop", "agent_restart", "agent_migrate", "task_stop", "task_rerun", "task_recall", "task_transfer", "branch_task_stop", "branch_task_recall", "branch_task_transfer", "branch_task_retry", "plan_stop", "sftp_upload_files", "sftp_upload_workspace", "sftp_download_paths", "sftp_worker_sync",
  "sftp_worker_directory", "sftp_worker_batch", "sftp_download_mapped", "sftp_download_scope", "sftp_handoff", "sftp_from_remote", "sftp_transfer_reconcile", "sftp_transfer_cancel", "file_cleanup_execute",
  "artifact_list", "artifact_inspect", "tensorboard_start", "tensorboard_stop", "branch_tensorboard_start", "branch_tensorboard_stop", "research_locations", "research_locations_publish", "research_locations_file", "research_locations_github", "research_weight_sync", "research_retire_references", "research_retire_weights"]);

const operation = { operationId: string, status: string, error: string, startedAt: string, finishedAt: string };
for (const name of ["chat_confirmation_enable", "project_authorization_manage", "worker_configure", "file_cleanup_review", "cleanup_review",
  "project_bootstrap", "plan_run", "task_dispatch", "state_set", "state_reset", "cleanup_resume", "cleanup_execute", "file_cleanup_settle",
  "sftp_configuration_set", "sftp_configuration_reset", "sftp_server_activate", "sftp_server_save", "sftp_server_delete", "sftp_server_import", "sftp_target_update", "sftp_confirmation_reset"]) LONG_TOOLS.add(name);
const receipt = object({ ok: { const: true }, operationId: string, status: { const: "running" }, requestScope: { const: "tool_request" },
  receiptProvesExperimentCompletion: { const: false }, nextTool: { const: "operation_get" }, nextArguments: object({ operationId: string }, ["operationId"]) },
  ["ok", "operationId", "status", "requestScope", "receiptProvesExperimentCompletion", "nextTool", "nextArguments"]);
const plan = object({ planId: string, planFile: string, revision: string });
const task = object({ lifecycleProtocol: number, projectId: string, planFile: string, workflowId: string, commandId: string, index: number, attempt: number, kind: string, recoveryConflict: boolean,
  case: string, seed: value, source: string, historicalStatus: string, executionObservedState: string, executionEvidence: object({ state: string, recordedState: string, currentSource: string, currentObservedAt: string, currentError: string, exitCode: number, terminalProvenAt: string, completionVerifiedAt: string }), artifactEvidence: object({ state: string, recordedState: string, currentSource: string, currentQueryAt: string, currentObservedAt: string, currentError: string, completionVerifiedAt: string }),
  workerId: string, gpuId: value, outputDir: string, command: string, workingDirectory: string, outputs: strings, collectionResultCsv: string, status: string, executionState: string, resultState: string,
  completionState: string, exitCode: nullable(number), observedExitCode: number, structuredError: object({ code: string, message: string, reason: string, source: string }), successful: boolean, queryState: string, queryError: string, finishedAt: string, completionTime: string, completionTimeSource: string, failureObserved: boolean, lastObservedAt: string, waitReason: string, waitReasonSource: string,
  verifiedCompletion: object({ verifiedAt: string }), stopIntent: object({ commandId: string, workerId: string, state: string }),
  runtimeDiagnostics: object({ state: string, scanComplete: boolean, count: number, reason: string }), artifactSync: object(), artifactError: string });
const nativeState = object({ lifecycle_protocol: number, project_id: string, workflow_id: string, command_id: string, worker_id: string,
  output_dir: string, result_csv: string, execution_state: string, result_state: string, completion_state: string, successful: boolean,
  exit_code: nullable(number), query_state: string, query_error: string, verified_at: string, stop_requested: boolean });
const experiment = object({ id: string, type: string, name: string, status: string, health_status: string, plan: string,
  worker_id: string, worker: nullable(object({ id: string, host: string })), gpu: nullable(object({ id: string })),
  stage: string, progress: nullable(object()), native_state: nativeState, native_summary: object(), observation_source: string,
  updated_at: string, recentLogs: string });
const snapshot = { snapshot_id: string, snapshot_time: string, runtime_version: string, observation_source: string };
const config = object({ key: string, type: { anyOf: [string, strings] }, scope: string, default: value, value, secret: boolean,
  sync: object({ status: string, errors: strings }, ["status", "errors"]) }, ["key"]);
const state = object({ key: string, label: string, store: string, writable: boolean, value }, ["key"]);
const resultRow = object({ id: string, experimentId: string, status: string, metric: string, value, metrics: record(value),
  source: string, current: boolean, observedAt: nullable(string), updated: string, outputFiles: strings });
const artifact = object({ id: string, path: string, size: value });
const agent = object({ id: string, ok: boolean, status: string, runningVersion: string, message: string,
  tmuxWindow: object({ server: string, session: string, windowId: string, windowName: string }),
  schedulerRuntime: object({ status: string, windowId: string, runningVersion: string, runtimeFiles: record(string) }) });
const cleanupPreview = object({ token: string, digest: string, action: string, scope: object(), rows: array(object({ nodeId: string,
  relativePath: string, absolutePath: string, type: string, disposition: string, error: string })), blockers: array(object()),
  verifiedOnly: boolean, expiresAt: number, confirmations: number }, ["token", "digest", "action", "rows"]);
const cleanupOperation = object({ id: string, preview: cleanupPreview, state: string, targets: record(object({ state: string, receipt: value, error: string })),
  pendingNodes: strings, error: string, reviewCancelled: boolean, reviewCancellationError: string, executionOutcome: string, executionNotStarted: boolean,
  executionFailures: record(object({ nodeId: string, operationId: string, failure: object() })),
  autoDeleteState: string, autoDeleteError: string, autoDeleteOperationId: string, failureLogError: boolean,
  autoDeleteGroups: array(object({ nodeId: string, token: string, digest: string, state: string, operationId: string,
    error: string, targetsAbsent: boolean, destinations: strings })),
  updatedAt: string, continuedBy: string, restoredBy: string }, ["id", "state"]);
const filePreview = object({ token: string, digest: string, action: string, node: object({ id: string, kind: string, root: string }),
  rootIdentity: object(), targets: array(object({ relativePath: string, type: string, missing: boolean, fingerprint: string })),
  states: strings, confirmations: number, expiresAt: number, observations: array(object()), statusQueryError: string,
  executionOutcome: string, notStarted: boolean, batchExecutorFailed: object(), executorFailure: object(), parentExecutorFailed: object(),
  executionFailureLogError: string, failureLogError: { anyOf: [string, boolean] } }, ["token", "digest"]);
const fileExecution = object({ ok: boolean, state: string, operationId: string, receipt: value, settled: boolean,
  alreadyCompleted: boolean, reason: string, notStarted: boolean, targetsAbsent: boolean, executorFailure: object(),
  failureLogError: { anyOf: [string, boolean] } });
const fileObservation = object({ rootIdentity: object(), target: object({ relativePath: string, type: string, missing: boolean, fingerprint: string }),
  state: string, executorsChecked: boolean, executors: array(object()), queryError: string });
const server = object({ id: string, label: string, host: string, user: string, username: string, port: number, remotePath: string, privateKeyPath: string, sshConfigHost: string, source: string, enabled: boolean });
const tensorboard = object({ status: string, endpointId: string, branchRoot: string, running: nullable(boolean), listening: nullable(boolean),
  port: number, tmuxSession: string, windowId: string, closedWindowIds: strings, logPath: string, message: string, proxyVerified: boolean }, ["status", "endpointId"]);
const transfer = object({ id: string, operationId: string, status: string, error: string });
const transferResult = object({ ok: boolean, operationId: string, localPath: string, remotePath: string, transferred: number,
  fileCount: number, byteCount: number, skipped: boolean, files: value, errors: array(value), message: string });

const results: Record<string, Schema> = {};
function assign(names: string[], schema: Schema): void { for (const name of names) results[name] = schema; }
assign(["tensorboard_status", "tensorboard_start", "tensorboard_stop", "branch_tensorboard_status", "branch_tensorboard_start", "branch_tensorboard_stop"], tensorboard);
assign(["tensorboard_viewer", "branch_tensorboard_viewer"], object({ url: string, workspace: string, workerId: string, view: { enum: ["scalars", "native"] } }, ["url", "workspace", "workerId", "view"]));
assign(["project_status"], object({ ok: boolean, name: string, version: string, workspace: string, connectionMode: string,
  topology: object(), pid: number, timestamp: string }, ["ok", "name", "version", "workspace", "pid"]));
assign(["action_catalog"], object({ actions: array(object({ command: string, safe: boolean, confirm: boolean, action: string })), count: number }, ["actions", "count"]));
assign(["project_state"], object({ workspace: object(), extensionVersion: string, topology: object(), health: value, selection: object(),
  projectOnboarding: object(), gpuQuotaPolicyStatus: object(), workerTelemetryStatus: array(object()), actionErrors: array(object()), detail: string,
  fullDetailTool: string, fullDetailArguments: object(), planFileInput: string, planStatusSummaries: array(object()), distributedPlans: array(object()) }, ["workspace", "extensionVersion"]));
assign(["project_authorization"], object({ workspace: string, authorization: nullable(object({ workspace: object(), workers: array(server), permissions: strings, grantedAt: string })), userCommand: string }, ["workspace", "authorization", "userCommand"]));
assign(["research_rounds", "research_rounds_change"], object({ schemaVersion: number, project: string, revision: number,
  rounds: array(object({ id: string, name: string, nodes: array(object({ id: string, kind: string, name: string, innovation: string,
    resultNote: string, evidenceLinks: strings, sources: strings, baselineId: string, baselineVersion: object({ root: string, commit: string, branch: string, dirty: boolean }),
    codeBinding: object({ branchRoot: string, commit: string, baselineCommit: string, sources: array(object({ nodeId: string, commit: string })) }),
    runs: array(object({ id: string, branchRoot: string, planFile: string, commit: string, planRevision: string, indices: array(number), selectedParameters: array(object()), operationId: string, workflowId: string, status: string, error: string })),
    hidden: boolean, weights: array(object({ path: string, runId: string }, ["path"])), selections: array(object({ planFile: string, index: number, parameters: object(), identity: string })) })) })) },
  ["schemaVersion", "project", "revision", "rounds"]));
assign(["research_matrix"], object({ branchRoot: string, planFile: string, plans: strings, preview: object({ count: number, matrix: object(), combinations: array(object()) }), identities: strings }, ["branchRoot"]));
assign(["research_git_compare"], object({ roundId: string, sourceNodeId: string, targetNodeId: string, sourceName: string, targetName: string,
  source: object({ root: string, commit: string }, ["root", "commit"]), target: object({ root: string, commit: string }, ["root", "commit"]),
  status: string, reason: string, mergeBases: strings, changes: array(object({ status: string, paths: strings }, ["status", "paths"])), mergePreview: string },
  ["roundId", "sourceNodeId", "targetNodeId", "source", "target", "status", "mergeBases", "changes"]));
assign(["research_git_integration"], object({ operation: object(), observation: object(), message: string }, ["operation", "message"]));
assign(["research_locations"], object({ roundId: string, nodeId: string, observedAt: string, expectedCommit: string, actual: object(), localMatches: boolean,
  github: object(), weights: array(object()), localWeights: object(), weightErrors: object(), workers: array(object()) }, ["roundId", "nodeId", "observedAt", "expectedCommit", "actual", "localMatches", "github", "weights", "localWeights", "weightErrors", "workers"]));
assign(["research_locations_publish"], object({ ok: boolean, direction: string, expectedCommit: string, synced: strings, pending: strings, held: strings, skipped: strings, message: string }, ["ok", "direction", "expectedCommit", "synced", "skipped", "message"]));
assign(["research_locations_file"], object({ ok: boolean, mode: string, workerId: string, path: string, localPath: string, bytes: number, sha256: string, encoding: string, content: string, exists: boolean, entries: array(object()) }, ["ok", "mode", "workerId", "path"]));
assign(["research_retire_weights"], object({ ok: boolean, state: string, references: object(), completed: strings, failed: strings, unknown: strings, unexecuted: strings, errors: strings }, ["ok", "state", "references", "completed", "errors"]));
assign(["research_retire_references"], object({ ok: boolean, state: string }, ["ok", "state"]));
assign(["research_locations_github"], object({ ok: boolean, ref: string, commit: string, previous: string, message: string }, ["ok", "ref", "commit", "previous", "message"]));
assign(["research_weight_sync"], object({ ok: boolean, direction: string, roundId: string, nodeId: string, runId: string, path: string, sourceId: string, synced: number, excluded: number, syncedWorkers: strings, skippedWorkers: strings, errors: strings }, ["ok", "direction", "roundId", "nodeId", "path", "synced", "excluded", "errors"]));
assign(["research_fixes"], object({ previews: array(object()), results: array(object()), operation: object(), observation: object(), message: string, cancelled: boolean }));
assign(["research_prepare"], object({ results: array(object()) }, ["results"]));
assign(["research_git_create"], object({ ok: boolean, message: string, record: object(), roundId: string, nodeId: string }, ["ok", "roundId", "nodeId"]));
assign(["research_bind_code"], object({ binding: object({ branchRoot: string, commit: string, baselineCommit: string, sources: array(object({ nodeId: string, commit: string })) }), message: string }, ["binding", "message"]));
assign(["research_run"], object({ ok: boolean, root: string, operationId: string, workflowId: string, status: string, reused: boolean, run: object() }, ["ok"]));
assign(["research_schedule"], object({ schemaVersion: number, project: string, revision: number, rounds: array(object()), cancelled: boolean, previews: array(object()), results: array(object()), nodes: array(object()), observations: array(object()) }));
assign(["research_tuning"], object({ seed: number, revision: number, draft: array(object()), plan: object(), differences: array(object()), unavailable: array(object()), suggestions: array(object()), reused: boolean, requestId: string, schedule: object(), added: strings, excludedOldItems: strings, cancelled: boolean }));
assign(["research_closure"], object({ roundId: string, revision: number, choices: array(object()), note: string }, ["roundId", "revision", "choices"]));
assign(["research_final"], object({ snapshot: object(), freeze: object(), freezeId: string, seeds: array(number), runs: array(object()), note: string, cancelled: boolean }, []));
assign(["research_compare"], object({ roundId: string, revision: number, seed: number, condition: object(), metric: string, rows: array(object()), comparisons: array(object()), missing: strings, tuning: object(), tuningRequest: object(), note: string }, ["roundId", "revision", "seed", "rows", "comparisons", "missing"]));
assign(["research_observe"], object({ run: object(), observedAt: string, roots: array(object()) }, ["run", "observedAt", "roots"]));
assign(["research_log"], object({ branchRoot: string, workflowId: string, jobIndex: number, workerId: string, commandId: string, text: string, startByte: number, offset: number, fileSize: number, source: string }, ["branchRoot", "workflowId", "jobIndex", "workerId", "commandId", "text", "source"]));
assign(["branch_register_ancestor", "branch_register", "branch_create"], object({ ok: boolean, record: object(), message: string }, ["ok", "record"]));
assign(["branch_open"], object({ ok: boolean }, ["ok"]));
assign(["branch_forget"], object({ ok: boolean, kind: string, branchProjectId: string }, ["ok", "kind", "branchProjectId"]));
assign(["branch_local_summary"], object({ refreshedAt: string, reason: string, error: string, roots: array(object({ root: string, label: string, queueState: string, error: string, plans: array(object()) })) }, ["refreshedAt", "roots"]));
assign(["branch_verify_head"], object({ root: string, planId: string, planFile: string, checkedAt: string, ok: boolean, headCommit: string, branch: string, dirty: boolean, provenanceCommit: string, sameRunCommit: boolean, coveredFiles: number, coveredBytes: number, failures: array(object()), reason: string, note: string }, ["root", "planId", "planFile", "checkedAt", "ok", "headCommit", "sameRunCommit", "failures"]));
assign(["project_registry"], object({ currentWorkspaceRoot: string, storagePath: string, fileDigest: string, ancestors: array(object()), branches: array(object()), verifiedAt: string }, ["currentWorkspaceRoot", "ancestors", "branches"]));
assign(["branch_removal_preview"], object({ branchProjectId: string, local: object(), workers: array(object()), configurationErrors: array(object()), readOnly: boolean },
  ["branchProjectId", "local", "workers", "configurationErrors", "readOnly"]));
assign(["branch_removal", "branch_removal_continue"], object({ ok: boolean, state: string }, ["ok", "state"]));
assign(["branch_removal_status"], object({ state: string, message: string, failures: strings,
  executionFailures: array(object({ token: string, operationId: string, nodeId: string, code: string, exitCode: number, pathsAbsent: boolean })) }, ["state"]));
assign(["branch_artifact_read"], object({ branchRoot: string, workflowId: string, workerId: string, commandId: string, path: string,
  bytes: number, sha256: string, encoding: string, content: string, source: { const: "current_selection" }, originalLogVerified: { const: false } },
  ["branchRoot", "workflowId", "workerId", "commandId", "path", "bytes", "sha256", "encoding", "content", "source", "originalLogVerified"]));
assign(["branch_artifact_download"], object({ ok: boolean, branchRoot: string, workflowId: string, workerId: string, commandId: string,
  path: string, localPath: string, bytes: number, sha256: string, source: { const: "current_selection" }, originalLogVerified: { const: false } },
  ["ok", "branchRoot", "workflowId", "workerId", "commandId", "path", "localPath", "bytes", "sha256", "source", "originalLogVerified"]));
assign(["branch_artifact_sync"], object({ ok: boolean, synced: number, excluded: number, errors: strings }, ["ok", "synced", "excluded", "errors"]));
assign(["job_artifact_status", "job_artifact_sync", "job_artifact_stage_release"], object({ status: string, message: string, token: string,
  syncRequirement: { enum: ["not_required"] }, fileVerification: { enum: ["not_checked"] }, nextTool: string, fileQuery: string }, ["status", "message"]));
assign(["job_artifact_stage_review"], object({ status: { enum: ["cancelled", "submitted", "unknown", "failed", "completed"] }, message: string, token: string }, ["status", "message", "token"]));
assign(["branch_plans"], object({ root: string, planDir: string, plans: array(object({ planFile: string, planId: string, name: string, status: string, updatedAt: string, metadataTruncated: boolean })) }, ["root", "planDir", "plans"]));
assign(["branch_plan_preview"], object({ root: string, planDir: string, planFile: string, planId: string, command: string, outputs: strings, workingDirectory: string,
  outputDir: string, metadataTruncated: boolean, entrypoint: object(), workers: array(object({ id: string, projectRoot: string, host: string,
    user: string, port: number, condaEnv: string }, ["id", "projectRoot"])),
  topology: object(), bindingWarning: string, queueState: string, matchingRuns: number, remoteValidated: boolean },
  ["root", "planDir", "planFile", "planId", "command", "outputDir", "metadataTruncated", "workers", "queueState", "matchingRuns", "remoteValidated"]));
assign(["branch_plan_run"], object({ ok: boolean, root: string, operationId: string, workflowId: string, status: string },
  ["ok", "root", "operationId", "status"]));
assign(["plan_archive", "plan_archive_copy", "plan_restore", "branch_plan_archive", "branch_plan_archive_copy", "branch_plan_restore"], object({ ok: boolean, source: string, destination: string, action: string }, ["ok", "source", "destination", "action"]));
assign(["task_recall", "branch_task_recall"], object({ status: string, source: string, message: string }, ["status"]));
assign(["task_retry", "task_rerun"], object({ status: string, message: string, code: string, operationId: string }, ["status"]));
assign(["task_retry"], object({ status: string, message: string, code: string, operationId: string, taskWorkerId: string, preparationWorkerIds: strings }, ["status"]));
assign(["task_availability", "task_isolation_recheck"], object({ status: string, message: string }, ["status"]));
assign(["report_template"], object({ sections: strings, note: string }, ["sections", "note"]));
assign(["branch_runs"], object({ refreshedAt: string, reason: string, error: string, roots: array(object({ root: string, label: string, error: string,
  operations: array(object({ operationId: string, type: string, status: string, message: string, planFile: string,
    workflowId: string, workerId: string, commandId: string, outputDir: string, startedAt: string, finishedAt: string })) })) }, ["refreshedAt", "roots"]));
assign(["project_instances"], object({ schemaVersion: number, instances: array(object({ instanceId: string, workspace: string, version: string, pid: number, startedAt: string, status: string, error: string })), truncated: boolean, note: string }, ["instances", "truncated"]));
assign(["project_file_read", "branch_file_read"], object({ branchRoot: string, path: string, encoding: string, content: string, offset: number, nextOffset: nullable(number), size: number, modifiedAt: string, version: string }, ["path", "encoding", "content", "offset", "nextOffset", "size", "modifiedAt", "version"]));
assign(["project_connect"], object({ ok: boolean, started: boolean, phase: string, topology: object(), preview: array(object()),
  ports: array(object({ serverId: string, displayName: string, localForwardPort: number, remoteAgentPort: number })) }, ["ok", "started", "phase"]));
assign(["project_prepare"], object({ ok: boolean, operation: string, topology: object(), enabledServers: strings, servers: array(server),
  missing: array(object()), plan: nullable(plan), planSelection: object(), deferredValidation: boolean, test: object() }, ["ok"]));
assign(["project_bootstrap"], object({ ok: boolean, ...operation }, ["ok", "operationId", "status"]));
assign(["project_bootstrap_operation"], object({ ok: boolean, operation: object(operation) }, ["ok", "operation"]));
assign(["plan_list"], object({ planDir: string, detectedProject: object(), plans: array(object()), archivedPlans: array(object()), error: string, source: string }, ["plans", "archivedPlans"]));
assign(["plan_save"], object({ ok: boolean, planFile: string, refreshCompleted: boolean, message: string }, ["ok", "planFile", "refreshCompleted"]));
assign(["plan_run_batch"], object({ status: string, message: string, stopReason: string, selectionOnly: boolean,
  rows: array(object({ planFile: string, operationId: string, status: string, message: string })), remaining: strings }, ["status", "message", "selectionOnly", "rows", "remaining"]));
assign(["plan_stop_clear_batch"], object({ status: string, message: string, results: array(object({ planFile: string, status: string, message: string,
  stopResults: array(object({ workerId: string, commandId: string, operationId: string, planId: string, jobIndex: number, tmuxTarget: string,
    state: { enum: ["started", "returned"] }, result: value }, ["workerId", "state"])) })) }, ["status", "message"]));
assign(["plan_preflight"], object({ ok: boolean, workspace: string, plan, planSelection: object(), ready: boolean, phase: string,
  blocker: nullable(object()), nextAction: string, calls: array(object()), missing: array(object()) }, ["ok", "ready"]));
assign(["plan_validate"], object({ ok: boolean, plan, planFile: string, missing: array(object()), validation: object(), nextAction: string }, ["ok"]));
assign(["plan_run"], object({ ok: boolean, started: boolean, ...operation, requestScope: string, receiptProvesExperimentCompletion: boolean,
  plan, confirmation: string, nextAction: string, calls: array(object()) }, ["ok", "operationId", "status"]));
assign(["plan_filter"], object({ ok: boolean, source: string, planDir: string, plans: array(object()), count: number, total: number, needsChoice: boolean, error: string }, ["ok"]));
assign(["task_list"], object({ lifecycleProtocol: number, stateSource: string, projectId: string, queriedAt: string, queriedWorkerIds: strings, queueState: string, queryComplete: boolean,
  jobLifecycle: array(task), waitingGroups: array(object({ workerId: string, reason: nullable(string), source: nullable(string), count: number, members: array(task) })), workflowProgress: array(object({ workflowId: string, planFile: string, total: number, completed: number, failed: number, cancelled: number, unfinished: number, unknown: number, missing: number, scope: string, unfinishedTasks: array(task) })), workerTasks: array(object({ workerId: string, queryComplete: boolean, controlIncomplete: boolean, diagnosticsPending: boolean,
    error: string, tasks: array(task) })), schedulerStates: value, experimentTraces: array(object()), operations: value }, ["jobLifecycle", "workerTasks", "projectId"]));
assign(["task_failure_logs"], object({ results: array(object({ workerId: string, workflowId: string, commandId: string, index: number, state: string, exitCode: number, structuredError: object(), runtimeDiagnostics: object(), source: string, startByte: number, offset: number, fileSize: number, recent: object(), logError: string, error: string }, ["workerId", "workflowId", "commandId", "index", "state"])) }, ["results"]));
assign(["task_observe_changes"], object({ observation: object({ projectId: string, queriedAt: string, queriedWorkerIds: strings, queryComplete: boolean, jobLifecycle: array(task) }, ["projectId", "queriedAt", "queriedWorkerIds", "queryComplete", "jobLifecycle"]), comparison: nullable(object()), previousSource: string }, ["observation", "comparison"]));
assign(["panel_shared_reference"], object({ available: boolean, reference: object(), reason: string }, ["available"]));
assign(["task_failure_groups"], object({ projectId: string, queriedAt: string, queriedWorkerIds: strings, queryComplete: boolean,
  groups: array(object({ exitCode: number, diagnosticCode: string, count: number, members: array(object()), representative: object({ workerId: string, workflowId: string, commandId: string, index: number, logReference: object(), logError: string }) }, ["count", "members", "representative"])) }, ["projectId", "queriedAt", "queriedWorkerIds", "queryComplete", "groups"]));
assign(["task_log_search_many"], object({ query: string, results: array(object({ workerId: string, workflowId: string, commandId: string, index: number, scope: string, source: object({ scope: string, workerId: string, runKey: string, fileIdentity: string, startByte: number, endByte: number }), startByte: number, offset: number, fileSize: number, searchedLines: number, matchCount: number, matches: array(object({ line: number, column: number, text: string })), ranges: array(object()), error: string }, ["workerId", "workflowId", "commandId", "index"])) }, ["query", "results"]));
assign(["task_stop"], object({ ok: boolean, workerId: string, commandId: string, workflowId: string, receipt: object(),
  completionSource: string, nextTool: string }, ["ok", "workerId", "commandId", "workflowId"]));
assign(["branch_task_stop"], object({ ok: boolean, root: string, workerId: string, commandId: string, workflowId: string },
  ["ok", "root", "workerId", "commandId", "workflowId"]));
assign(["plan_stop"], object({ ok: boolean, stopped: number, matchedOperations: strings, terminatedSessions: strings, terminatedPids: array(number),
  remainingActiveEvidence: array(object()), reconciledOperations: strings }, ["ok"]));
assign(["task_dispatch", "task_transfer", "branch_task_dispatch", "branch_task_transfer", "branch_task_retry"], object({ ok: boolean, status: string, message: string, workflowId: string, taskWorkerId: string, preparationWorkerIds: strings, indices: array(number),
  fallbackToAutomatic: boolean, allocations: array(object()), jobs: array(object()), results: array(object()) }));
assign(["task_preflight", "task_preflight_status", "task_preflight_cancel"], object({ ...operation, action: string, commandId: string,
  result: value, payload: object(), progress: value, message: string }));
assign(["operation_list"], object({ operations: array(object(operation)), records: array(object(operation)), total: number, offset: number, limit: number, source: string }, ["operations", "records", "total"]));
assign(["gpu_status"], object({ gpu: object(), source: string, gpuHistory: object() }, ["gpu", "source"]));
assign(["gpu_history"], object({ status: string, query: object(), data: object({ series: array(object()), totalPointCount: number }), coverage: object(), fetchedAt: string, error: string }));
assign(["gpu_compare"], object({ series: array(object({ serverId: string, gpuId: string, data: object(), coverage: object() })), interpolation: boolean }));
assign(["log_read"], object({ runKey: string, workerId: string, offset: number, fileIdentity: string, startByte: number, fileSize: number, newRange: object({ startByte: number, endByte: number }), logs: array(object({ key: string, text: string, offset: number })), count: number }, ["logs", "count"]));
assign(["tmux_list"], object({ type: string, ok: boolean, available: boolean, workerId: string, workers: array(object()),
  sessions: array(object({ name: string, windows: array(object({ windowId: string, name: string, panes: array(object({ id: string, target: string })) })) })), error: string, fetchedAt: string }, ["ok", "sessions"]));
assign(["tmux_capture"], object({ type: string, workerId: string, window: string, text: string, ok: boolean, error: string, fetchedAt: string }, ["ok", "workerId", "window", "text"]));
assign(["result_collect"], object({ source: string, planFile: string, results: array(object()), summary: object() }, ["source", "results", "summary"]));
assign(["server_test"], object({ ok: boolean, topology: object(), rows: array(object({ serverId: string, host: string, port: number, user: string, status: string, message: string, nextAction: string })), error: string }, ["ok", "rows"]));
assign(["agent_inspect", "agent_ensure", "agent_stop", "agent_restart", "agent_migrate"], object({ ok: boolean, results: array(agent) }, ["results"]));
assign(["configuration_list", "sftp_configuration_list"], object({ namespace: string, keys: array(config), secretKeys: strings }, ["namespace", "keys"]));
assign(["configuration_get", "sftp_configuration_get"], config);
assign(["configuration_set", "sftp_configuration_set"], object({ ok: boolean, key: string, scope: string, value, secret: boolean,
  savedValue: value, refreshRequested: boolean, refreshError: string, sync: object({ status: string, errors: strings }, ["status", "errors"]) }, ["ok", "key"]));
assign(["configuration_reset", "sftp_configuration_reset", "state_reset"], object({ ok: boolean, key: string, reset: boolean, refreshRequested: boolean, refreshError: string }, ["ok", "key"]));
assign(["sync_scope_read"], object({ root: string, mode: string, paths: strings, excluded: strings, defaults: boolean }, ["root", "mode", "paths", "excluded"]));
assign(["sync_scope_preview"], object({ root: string, mode: string, relativePath: string, serverIds: strings, entries: array(object()), queryErrors: strings, observations: object() }, ["root", "mode", "relativePath", "serverIds", "entries", "queryErrors", "observations"]));
assign(["sync_scope_save"], object({ ok: boolean, root: string, mode: string, paths: strings, excluded: strings, refreshRequested: boolean, refreshError: string }, ["ok", "root", "mode", "paths", "excluded", "refreshRequested"]));
assign(["state_keys"], object({ keys: array(state) }, ["keys"]));
assign(["state_value"], state);
assign(["state_set"], object({ ok: boolean, key: string, value }, ["ok", "key"]));
assign(["worker_configure"], object({ ok: boolean, workerId: string, worker: object(), gpuQuotaPolicy: object() }, ["ok", "workerId", "worker", "gpuQuotaPolicy"]));
assign(["panel_diagnostics"], object({ lifecycle: string, visualMode: string, runningVersion: string, installedVersion: string,
  rendererNeedsReset: boolean, sectionFailures: strings, lastFailure: nullable(object()), stateDelivery: object(), statePostTraffic: object() }, ["lifecycle", "runningVersion", "sectionFailures"]));
assign(["draft_list"], object({ drafts: array(object()), cleanupCandidates: array(object()), error: string, updatedAt: string }));
assign(["draft_validate"], object({ draftPlanPath: string, status: string, configRefs: strings, issues: array(object()) }, ["draftPlanPath", "status"]));
assign(["draft_promotion_preview"], object({ schemaVersion: number, draftPlanPath: string, contentHash: string, debugRunId: string, debugStatus: string, metricsSummary: object(),
  targets: array(object({ kind: string, sourcePath: string, targetPath: string, exists: boolean, sourceHash: string, diff: object({ added: strings, removed: strings }) })),
  conflicts: array(object({ path: string, kind: string })), status: string, targetPlanPath: string }));
assign(["draft_review", "draft_reject"], object({ ok: boolean, draftPlanPath: string, status: string }, ["ok", "draftPlanPath", "status"]));
assign(["draft_cleanup_candidates"], object({ candidates: array(object()) }, ["candidates"]));
assign(["cleanup_list"], array(object({ id: string, state: string, planFile: string, action: string, pendingNodes: strings, updatedAt: string })));
assign(["cleanup_status", "cleanup_cancel", "cleanup_resume", "cleanup_execute"], cleanupOperation);
assign(["cleanup_review"], { anyOf: [cleanupOperation, object({ cancelled: { const: true } }, ["cancelled"])] });
assign(["cleanup_preview", "cleanup_continue", "cleanup_restore_preview"], cleanupPreview);
assign(["cleanup_recheck"], array(object({ operationId: string, nodeId: string, checkedAt: string, state: string, targets: array(object()) })));
assign(["file_cleanup_preview", "file_cleanup_status"], filePreview);
assign(["file_cleanup_inspect", "file_cleanup_check", "file_cleanup_verify"], fileObservation);
assign(["file_cleanup_observe_batch"], object({ ok: boolean, observationId: string, capabilities: object(), entries: array(object()), rootIdentity: object() }, ["ok", "observationId"]));
assign(["file_cleanup_review"], { type: "object", anyOf: [
  object({ requiresUserAction: boolean, token: string, digest: string, requiredConfirmations: number, nextTool: string }, ["requiresUserAction", "token", "digest"]),
  object({ cancelled: { const: true }, token: string, digest: string }, ["cancelled", "token", "digest"]),
] });
assign(["file_cleanup_execute", "file_cleanup_settle"], fileExecution);
assign(["sftp_status"], object({ ok: boolean, plugin: string, version: string, activeServer: nullable(server), api: nullable(object()), serverConfigFile: string }, ["ok", "plugin", "version"]));
assign(["sftp_connection"], object({ ok: boolean, methods: strings, error: string }, ["ok", "methods"]));
assign(["sftp_servers"], object({ ok: boolean, activeServerId: string, servers: array(server) }, ["ok", "servers"]));
assign(["sftp_target", "sftp_target_update"], object({ ok: boolean, localPath: string, host: string, username: string, port: number, remotePath: string, ignoreCount: number, summary: string }, ["ok"]));
assign(["sftp_transfers"], object({ ok: boolean, instanceId: string, transfers: array(transfer), operations: value, settledOperations: value, busy: object() }, ["ok", "transfers"]));
assign(["sftp_server_activate", "sftp_server_save"], object({ ok: boolean, activeServerId: string, server }, ["ok", "server"]));
assign(["sftp_server_delete"], object({ ok: boolean, deletedId: string, activeServerId: string }, ["ok", "deletedId"]));
assign(["sftp_server_import"], object({ ok: boolean, imported: number, activeServerId: string }, ["ok", "imported", "activeServerId"]));
assign(["sftp_confirmation_reset"], object({ ok: boolean, resetCount: number }, ["ok", "resetCount"]));
assign(["sftp_transfer_reconcile", "sftp_transfer_cancel"], object({ ok: boolean, transferId: string, operationId: string, status: string,
  settled: boolean, cancelled: boolean, operationInstanceId: string, instanceId: string }, ["ok"]));
assign(["sftp_tree"], object({ ok: boolean, relativePath: string, exists: boolean, entries: array(object({ path: string, name: string, directory: boolean })) }, ["ok", "entries", "exists"]));
assign(["sftp_tree_state"], object({ ok: boolean, relativePath: string, exists: boolean, empty: boolean, recursiveEmpty: boolean }, ["ok", "exists"]));
assign(["sftp_inventory"], object({ ok: boolean, relativePath: string, files: record(object({ size: number, sha256: string, modifiedAtMs: number })), directories: strings, missing: strings }, ["ok"]));
assign(["sftp_file_stats"], object({ ok: boolean, files: record(object({ size: number, modifiedAtMs: number })), missing: strings }, ["ok", "files", "missing"]));
assign(["sftp_plan_logs"], object({ ok: boolean, paths: strings }, ["ok", "paths"]));
assign(["sftp_download_scope"], object({ ok: boolean, scope: object({ paths: strings, extensions: strings, maxFileSizeMB: number }) }, ["ok", "scope"]));
assign(["sftp_remote_directories"], object({ ok: boolean, remotePath: string, dirs: array(value) }, ["ok", "remotePath", "dirs"]));
assign(["sftp_upload_files", "sftp_upload_workspace", "sftp_download_paths", "sftp_worker_sync", "sftp_worker_directory", "sftp_worker_batch",
  "sftp_handoff", "sftp_from_remote"], transferResult);
assign(["sftp_download_mapped"], object({ ok: boolean, memoryOnly: boolean, byteCount: number,
  entries: array(object({ remotePath: string, bytes: number, sha256: string, dataBase64: string, ok: boolean }, ["remotePath", "bytes", "sha256", "dataBase64", "ok"])) }, ["ok", "memoryOnly", "entries"]));
assign(["experiment_list"], array(experiment));
assign(["experiment_summary"], object({ running_count: number, failed_count: number, success_count: number, workflows: number,
  active_workers: strings, gpu_usage: array(object()), stalled_experiments: strings, recent_failures: array(object()) }, ["running_count", "failed_count", "success_count"]));
assign(["experiment_active"], object({ active_count: number, workflows: array(experiment), runs: array(experiment) }, ["active_count", "workflows", "runs"]));
assign(["experiment_tree"], array(object({ id: string, type: string, stage: string, status: string, children_count: number, children: array(object()) })));
assign(["experiment_overview"], object({ schema_version: string, snapshot: object(snapshot), summary: object(), active: object(), alerts: object(), health: object() }, ["summary", "active", "health"]));
assign(["experiment_health"], object({ schema_version: string, snapshot: object(snapshot), health: object(), alerts: object() }, ["health", "alerts"]));
assign(["experiment_status"], object({ ...experiment.properties as Record<string, Schema>, ...snapshot }, ["id", "status"]));
assign(["experiment_inspect"], object({ schema_version: string, snapshot: object(snapshot), summary: object(), status: object(),
  progress: nullable(object()), health: object(), recentLogs: string, alerts: object() }, ["summary", "status"]));
assign(["experiment_monitor"], object({ ...experiment.properties as Record<string, Schema>, ...snapshot, epoch: nullable(number), batch: nullable(number), loss: nullable(number), latest_message: string,
  taskObservation: object(), gpuObservation: object(), logObservation: object() }, ["id", "status"]));
assign(["experiment_diagnose"], object({ ...experiment.properties as Record<string, Schema>, ...snapshot, reason: strings, last_stage: string, suggestions: strings, evidence: strings }, ["id", "status", "reason"]));
assign(["experiment_config"], object({ id: string, planFile: string, workerId: string, command: string, workingDirectory: string, outputs: strings, outputDir: string, note: string }, ["id", "planFile", "workerId"]));
assign(["experiment_log"], array(object({ timestamp: string, level: string, message: string })));
const logSource = object({ scope: string, workerId: string, runKey: string, path: string, startByte: number, endByte: number, fileIdentity: string }, ["scope", "startByte", "endByte", "fileIdentity"]);
assign(["experiment_log_window"], object({ id: string, scope: string, detail: string, isWorkerTail: boolean, workerId: string, runKey: string, source: logSource, offset: number, fileSize: number, canContinue: boolean, availableLines: number, firstLine: number, lastLine: number, lines: array(object({ timestamp: string, level: string, message: string })) }, ["id", "scope", "detail", "isWorkerTail", "availableLines", "firstLine", "lastLine", "lines"]));
assign(["experiment_log_search"], object({ id: string, query: string, scope: string, detail: string, source: logSource, workerId: string, runKey: string, searchedLines: number, matchCount: number, matches: array(object({ line: number, column: number, text: string })), lines: array(object({ line: number, match: boolean, timestamp: string, level: string, message: string })) }, ["id", "query", "scope", "detail", "searchedLines", "matchCount", "lines"]));
assign(["experiment_log_context"], object({ id: string, scope: string, detail: string, source: logSource, line: number, column: number, firstLine: number, lastLine: number, lines: array(object({ line: number, timestamp: string, level: string, message: string })) }, ["id", "scope", "detail", "source", "line", "column", "firstLine", "lastLine", "lines"]));
assign(["result_list"], array(resultRow));
assign(["result_show"], object({ ...resultRow.properties as Record<string, Schema>, time: nullable(string), config: value, seed: value, checkpoint: value }, ["id", "metrics"]));
assign(["metric_list"], object({ metrics: strings }, ["metrics"]));
assign(["metric_show"], record(number));
assign(["experiment_results"], object({ experiment_id: string, current: boolean, result_ids: strings, metrics: value, output_paths: strings, reason: string }, ["experiment_id", "result_ids", "metrics"]));
assign(["result_export"], object({ id: string, source: string, current: boolean, observedAt: nullable(string), format: string, path: string, content: string }, ["id", "format", "content"]));
assign(["result_compare"], object({ left: string, right: string, metric_difference: record(object({ left: number, right: number, delta: number })), improvement: strings, regression: strings, reason: string }, ["left", "right", "metric_difference"]));
assign(["result_parse"], array(object({ runKey: string, metrics: record(value), source: value })));
assign(["metric_leaderboard"], object({ metrics: strings, board: array(object()) }, ["metrics", "board"]));
assign(["artifact_list"], array(artifact));
assign(["artifact_inspect"], object({ id: string, file: string, size: value, mtime: string, hash: string }, ["id", "file", "size"]));
assign(["resource_available"], array(object({ server: string, gpu: string, available: string, reason: string, utilization: value,
  memoryTotalMb: nullable(number), memoryUsedMb: nullable(number), memoryFreeMb: nullable(number), unit: string, tasks: strings, sampledAt: value, source: value, message: string,
  taskQueries: array(object({ tool: string, arguments: object({ workerId: string, commandId: string }, ["workerId", "commandId"]) }, ["tool", "arguments"])),
  workerId: string, minCards: number, minFreeMb: number, matches: boolean, reservation: boolean, cards: array(object()), observations: array(object()) })));
assign(["server_list"], array(object({ id: string, online: string, ssh: string, gpu: string, error: string })));
assign(["plan_matrix"], object({ count: number, suite: string, cases: number, seeds: number, filteredCount: number,
  planId: string, name: string, matrix: object(), combinations: array(object()), note: string,
  duplicateKeys: array(object({ mapping: string, key: string, locations: array(object({ line: number, column: number }, ["line", "column"])) }, ["mapping", "key", "locations"])) }, ["count"]));
assign(["plan_build"], object({ suite: string, baseConfig: string, seeds: strings, yaml: string }, ["suite", "baseConfig", "seeds", "yaml"]));

assign(["chat_confirmation_status", "chat_confirmation_enable", "chat_confirmation_disable"], object({ workspace: string, enabled: boolean, pending: array(object()) }, ["workspace", "enabled", "pending"]));
assign(["chat_confirmation_respond"], object({ ok: boolean, requestId: string, decision: string, operationId: string }, ["ok", "requestId", "decision", "operationId"]));
assign(["project_authorization_manage"], object({ workspace: string, authorization: nullable(object()), cancelled: boolean }, ["workspace", "authorization"]));
results.operation_get = { ...object({ ...operation, type: string, tool: string, resultAvailable: boolean,
  requestScope: { const: "tool_request" }, receiptProvesExperimentCompletion: { const: false },
  observation: { enum: ["active", "interrupted", "finished"] }, resultAvailability: { enum: ["available", "pending", "unavailable"] }, businessStatus: string, result: value },
  ["operationId", "status", "tool", "resultAvailable"]),
  allOf: [...LONG_TOOLS].map(name => ({ if: { properties: { tool: { const: name } }, required: ["tool"] },
    then: { properties: { result: outcome(results[name]) } } })) };

export function toolOutputSchema(name: string): Schema {
  const native = results[name];
  if (!native) throw Error("MCP_OUTPUT_SCHEMA_MISSING: " + name);
  const success = LONG_TOOLS.has(name) ? receipt : native.type === "array" ? object({ result: native }, ["result"]) : native;
  return { type: "object", description: LONG_TOOLS.has(name)
    ? "Request receipt only. Query operation_get with operationId; its result is the complete native outcome, not experiment completion."
    : "Native structured result. Optional evidence may remain unknown; additional native fields are preserved.", anyOf: [success, error] };
}
