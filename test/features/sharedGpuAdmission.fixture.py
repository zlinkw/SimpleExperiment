import ast
import base64
import contextlib
import hashlib
import json
import os
import posixpath
import re
import sys
import types

source = open(sys.argv[1], encoding="utf-8").read()
ast.parse(source.split("String.raw`", 1)[1].rsplit("`;", 1)[0])
budget_source = open(sys.argv[2], encoding="utf-8").read()
ast.parse(budget_source.split("String.raw`", 1)[1].rsplit("`;", 1)[0])
start = source.index("def task_inventory(")
end = source.index("def task_execution_inventory(", start)
tree = ast.parse(source[start:end])
scope = {"os": os, "json": json, "base64": base64, "re": re, "contextmanager": contextlib.contextmanager}
exec(compile(tree, "task-admission-fixture", "exec"), scope)

def header(root, command, pane=None):
    job = {"root": os.path.realpath(root), "lifecycleProtocol": 2, "commandId": command, "projectId": root, "workerId": "w"}
    if pane is not None: job["pane"] = pane
    return base64.urlsafe_b64encode(json.dumps(job).encode()).decode()

scope["task_tmux"] = lambda args: "\n".join([
    "\t".join(["%1", "@1", "gpu", "0", "", header("project-a", "a"), "running", "0", "", "{}"]),
    "\t".join(["%2", "@2", "gpu", "0", "", header("project-b", "b"), "admitted", "0", "", "{}"]),
])
all_rows = scope["task_inventory"](None, execution_only=True, _settle_exit=False)
own_rows = scope["task_inventory"]("project-a", execution_only=True, _settle_exit=False)
assert {row["commandId"] for row in all_rows} == {"a", "b"}
assert [row["commandId"] for row in own_rows] == ["a"]

# Both servers may use the same pane/window IDs. Registered inventories must
# retain their socket and physical device rather than querying the default one.
socket_rows = {
    "/socket-a": "\t".join(["%3", "@3", "gpu", "0", "", header("project-a", "a", "%3"), "running", "0", "", "{}", "", "GPU-same"]),
    "/socket-b": "\t".join(["%3", "@3", "gpu", "0", "", header("project-b", "b", "%3"), "running", "7", "", "{}", "", "GPU-same"]),
}
scope["task_tmux"] = lambda args, socket=None: socket_rows[socket]
registered = scope["task_registered_inventory"](["/socket-a", "/socket-b"])
assert [(row["socketPath"], row["tmuxWindowId"], row["physicalGpuId"]) for row in registered] == [
    ("/socket-a", "@3", "GPU-same"), ("/socket-b", "@3", "GPU-same")]
scope["task_observation_sockets"] = lambda: (["/socket-a", "/socket-b"], "/socket-a")
observed = scope["task_observation_inventory"](None, execution_only=True, strict=True)
assert {(row["socketPath"], row["commandId"]) for row in observed} == {("/socket-a", "a"), ("/socket-b", "b")}
original_tmux = scope["task_tmux"]
scope["task_tmux"] = lambda args, socket=None: socket_rows[socket] if socket == "/socket-b" else (_ for _ in ()).throw(RuntimeError("unrelated socket unavailable"))
assert [row["commandId"] for row in scope["task_observation_inventory"](None, execution_only=True, strict=True, only_socket="/socket-b")] == ["b"]
try:
    scope["task_observation_inventory"](None, execution_only=True, strict=True)
    raise AssertionError("broad inventory cannot claim completeness with an unreachable socket")
except RuntimeError as exc:
    assert "unrelated socket unavailable" in str(exc)
scope["task_tmux"] = original_tmux
saved_socket_b = socket_rows["/socket-b"]
socket_rows["/socket-b"] = socket_rows["/socket-a"]
try:
    scope["task_observation_inventory"](None, execution_only=True, strict=True)
    raise AssertionError("duplicate command ownership across sockets is ambiguous")
except ValueError as exc:
    assert "TASK_SOCKET_OWNER_AMBIGUOUS" in str(exc)
finally:
    socket_rows["/socket-b"] = saved_socket_b

# Equal pane IDs on distinct servers must use the selected server for budget I/O.
budget_nodes = [node for node in ast.parse(budget_source.split("String.raw`", 1)[1].rsplit("`", 1)[0]).body
                if isinstance(node, ast.FunctionDef) and node.name in {"task_budget_read", "task_budget_group", "task_budget_reserve"}]
budget_calls = []
def budget_option(target, name, value=None, socket=None):
    budget_calls.append((target, name, value, socket))
    return "{}"
budget_scope = {"json": json, "task_option": budget_option}
exec(compile(ast.Module(body=budget_nodes, type_ignores=[]), "budget-socket", "exec"), budget_scope)
budget_row = {"commandId": "c", "projectId": "p", "tmuxPane": "%3", "socketPath": "/socket-b",
              "options": {"gpuMemoryBudgetScheduling": 1, "gpuMemoryReservation": {"probe": True}}}
budget_scope["task_budget_read"](budget_row)
budget_scope["task_budget_reserve"](budget_row, {})
assert [call[3] for call in budget_calls] == ["/socket-b", "/socket-b"]

# Execute the scheduler's actual admission transaction with fake window and GPU
# observations. A different project's live reservation must block this queue.
runtime = ast.parse(source.split("String.raw`", 1)[1].rsplit("`;", 1)[0])
socket_scope = {"os": types.SimpleNamespace(path=posixpath)}
socket_node = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_explicit_socket")
exec(compile(ast.Module(body=[socket_node], type_ignores=[]), "posix-socket", "exec"), socket_scope)
controller_fn = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_controller_sockets")
controller_root, controller_worker = os.path.realpath("project-a"), "w"
controller_key = hashlib.sha256((controller_root + "\0" + controller_worker).encode()).hexdigest()[:16]
endpoint = json.dumps({"root": controller_root, "workerId": controller_worker})
controller_env = {"os": os, "hashlib": hashlib, "json": json,
    "task_tmux": lambda args, socket=None: "worker-sch-" + controller_key + "\tqueue\t@3\t0\t" + endpoint if socket == "/socket-b" else ""}
exec(compile(ast.Module(body=[controller_fn], type_ignores=[]), "controller-socket", "exec"), controller_env)
assert controller_env["task_controller_sockets"](controller_root, controller_worker, ["/socket-a", "/socket-b"]) == ["/socket-b"]
controller_env["task_tmux"] = lambda args, socket=None: "worker-sch-" + controller_key + "\tqueue\t@3\t" + ("1" if socket == "/socket-a" else "0") + "\t" + endpoint
assert controller_env["task_controller_sockets"](controller_root, controller_worker, ["/socket-a", "/socket-b"]) == ["/socket-b", "/socket-a"]
controller_env["task_tmux"] = lambda args, socket=None: "\n".join(
    "worker-sch-" + controller_key + "\tqueue\t" + window + "\t0\t" + endpoint for window in ("@3", "@4"))
try:
    controller_env["task_controller_sockets"](controller_root, controller_worker, ["/socket-b"])
    raise AssertionError("two active controllers on one socket cannot share one cancellation receipt")
except ValueError as exc:
    assert "SCHEDULER_OWNER_AMBIGUOUS" in str(exc)
choose = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_admission_gpu")
choose_group = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_admission_gpu_group")
serve = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_queue_serve")
transaction = next(node for node in ast.walk(serve) if isinstance(node, ast.With)
    and any(isinstance(item.context_expr, ast.Call) and isinstance(item.context_expr.func, ast.Name)
            and item.context_expr.func.id == "task_gpu_admission_lock" and item.context_expr.args for item in node.items))
job = {"root": os.path.realpath("project-a"), "projectId": "p-a", "workerId": "label-a", "workflowId": "w", "outputDir": "out",
       "commandId": "queued", "tmuxPane": "%3", "tmuxWindowId": "@3", "dead": False, "phase": "queued", "gpuId": "0",
       "dispatchPolicy": "automatic", "options": {"gpuQuotaScheduling": 1}}
foreign = {"root": os.path.realpath("project-b"), "projectId": "p-b", "workerId": "label-b", "commandId": "running",
           "tmuxPane": "%3", "tmuxWindowId": "@3", "dead": False, "phase": "running", "gpuId": "7", "physicalGpuId": "GPU-0", "socketPath": "/socket-b"}
gpu = {"id": "0", "uuid": "GPU-0", "memoryTotalMb": 10000, "memoryUsedMb": 0}
updated, reserved = [], []
env = {"os": os, "json": json, "root": "project-a", "row": job.copy(), "worker_id": "label-a", "controller": "controller", "remembered": set(), "gpus": [gpu], "error": None,
       "own_socket": "/socket-a", "sockets": ["/socket-a", "/socket-b"],
       "task_registered_inventory": lambda sockets: [{**job, "socketPath": "/socket-a"}, foreign.copy()],
       "gpu_admission_probe": lambda *args: ([gpu], None), "task_budget_update": lambda root, rows, gpus, active_rows: updated.append((rows, active_rows)),
       "task_budget_read": lambda row: {}, "task_budget_order": lambda rows, evidence: rows,
       "task_read_job": lambda pane: job.copy(), "task_option": lambda *args: json.dumps({"gpuQuotaScheduling": 1}),
       "task_gpu_quota_policy": lambda options, gpus: {"gpuJobsPerCard": 1, "gpuMinFreeMemoryGb": 0},
       "gpu_row_id": lambda row: row["id"], "task_budget_reserve": lambda *args: reserved.append(args),
       "task_transfer_conflict": lambda *args: None}
exec(compile(ast.Module(body=[choose, choose_group], type_ignores=[]), "admission-choose", "exec"), env)
once = ast.fix_missing_locations(ast.Module(body=[ast.For(target=ast.Name(id="_once", ctx=ast.Store()),
    iter=ast.List(elts=[ast.Constant(value=1)], ctx=ast.Load()), body=transaction.body, orelse=[])], type_ignores=[]))
exec(compile(once, "admission-transaction", "exec"), env)
assert not reserved, "another socket's identical window ID and differently indexed physical GPU must count"

foreign["gpuId"] = "1"
foreign["physicalGpuId"] = "GPU-1"
job["admissionError"] = "old lock error"
env["row"] = job.copy()
window_changes = []
env.update({"task_session_prefix": lambda: "gpu", "fixed_gpu_window_name": lambda prefix, chosen: prefix + chosen,
            "subprocess": types.SimpleNamespace(run=lambda *args, **kwargs: types.SimpleNamespace(returncode=0)),
            "task_tmux": lambda args: window_changes.append(args) or "$session",
            "task_option": lambda *args: json.dumps({"gpuQuotaScheduling": 1}) if len(args) == 2 else window_changes.append(args)})
exec(compile(once, "independent-admission", "exec"), env)
assert len(reserved) == 1 and reserved[0][1]["id"] == "0"
assert ("@3", "admission_error", "") in window_changes
assert any(change[-1] == "admitted" for change in window_changes)

env["row"] = job.copy()
env["task_registered_inventory"] = lambda sockets: [{**job, "commandId": "replacement", "socketPath": "/socket-a"}]
reserved.clear()
exec(compile(once, "replaced-window", "exec"), env)
assert not reserved, "a replaced window cannot inherit the queued job's admission"

# Fake flock and filesystem: no tmux, GPU, SSH or actual lock file is touched.
held, closed, next_fd = set(), [], iter([7, 8])
fake_fcntl = types.ModuleType("fcntl")
fake_fcntl.LOCK_EX, fake_fcntl.LOCK_NB = 1, 2
def flock(fd, flags):
    if held:
        raise BlockingIOError("busy")
    held.add(fd)
fake_fcntl.flock = flock
sys.modules["fcntl"] = fake_fcntl
related_fn = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_related_sockets")
registry_entries = [{"socket": "/old"}, {"socket": "/other", "root": "/other-project", "workerId": "w"},
                    {"socket": "/known", "root": "/project", "workerId": "w", "controller": "%9", "epoch": "e"}]
registry_os = types.SimpleNamespace(path=posixpath, O_RDONLY=0, O_NOFOLLOW=0, open=lambda *args: 10, close=lambda fd: None)
related_env = {"os": registry_os, "task_read_socket_entries": lambda fd: registry_entries}
fake_fcntl.LOCK_SH = 4
fake_fcntl.flock = lambda *args: None
exec(compile(ast.Module(body=[related_fn], type_ignores=[]), "related-sockets", "exec"), related_env)
assert related_env["task_related_sockets"]("/project", "w", "/original") == ["/original", "/known"]
fake_fcntl.flock = flock
fake_os = types.SimpleNamespace(path=os.path, O_CREAT=1, O_RDWR=2, O_NOFOLLOW=4, SEEK_SET=0, SEEK_END=2,
    makedirs=lambda *args, **kwargs: None, open=lambda *args: next(next_fd),
    lseek=lambda *args: 0, read=lambda *args: b"", write=lambda fd, data: len(data), fsync=lambda fd: None,
    close=lambda fd: (held.discard(fd), closed.append(fd)))
scope["os"] = fake_os
scope["task_tmux"] = lambda args: os.path.abspath("socket-a")
with scope["task_gpu_admission_lock"]():
    try:
        with scope["task_gpu_admission_lock"]():
            raise AssertionError("concurrent admission entered")
    except BlockingIOError:
        pass
    assert held == {7}
assert not held and closed == [8, 7]

changes = []
scope["task_option"] = lambda *args: changes.append(args)
def denied(*args, **kwargs):
    raise PermissionError("lock directory denied")
fake_os.makedirs = denied
queued_row = {"tmuxWindowId": "@3", "commandId": "queued", "projectId": "p-a", "dead": False, "phase": "queued"}
saved_inventory = scope["task_inventory"]
scope["task_inventory"] = lambda *args, **kwargs: [queued_row]
try:
    with scope["task_gpu_admission_lock"](queued_row):
        raise AssertionError("denied lock entered")
except PermissionError:
    pass
assert changes == [("@3", "admission_error", "GPU_ADMISSION_LOCK_FAILED: lock directory denied")]
fake_os.makedirs = lambda *args, **kwargs: None
fake_os.open = lambda *args: 9
with scope["task_gpu_admission_lock"]({"tmuxWindowId": "@3", "admissionError": "old"}):
    assert held == {9}
assert not held

scope["task_inventory"] = saved_inventory
scope["task_tmux"] = lambda args: "\t".join(["%3", "@3", "gpu", "0", "", header("project-a", "queued"),
    "queued", "0", "", "{}", "GPU_ADMISSION_LOCK_FAILED: lock directory denied"])
assert scope["task_inventory"]("project-a", execution_only=True, _settle_exit=False)[0]["admissionError"].startswith("GPU_ADMISSION_LOCK_FAILED")

inventory_fn = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_execution_inventory")
prefix = []
for node in inventory_fn.body:
    if isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == "gpu_sample" for target in node.targets):
        break
    prefix.append(node)
inventory_fn.body = prefix + [ast.Return(value=ast.Name(id="tasks", ctx=ast.Load()))]
env = {"task_explicit_socket": socket_scope["task_explicit_socket"], "task_observation_inventory": lambda *args, **kwargs: [{**queued_row, "workerId": "w", "tmuxPane": "%3", "tmuxSession": "gpu",
        "exitCode": None, "admissionError": "GPU_ADMISSION_LOCK_FAILED: denied", "command": "run"}], "now_iso": lambda: "now"}
exec(compile(ast.fix_missing_locations(ast.Module(body=[inventory_fn], type_ignores=[])), "inventory-observation", "exec"), env)
assert env["task_execution_inventory"]("project-a")[0]["observation"]["tmux"]["admissionError"].endswith("denied")
env.update(re=re, json=json, task_observation_inventory=lambda *args, **kwargs: [],
           task_legacy_inventory=lambda *args, **kwargs: [{"command": "old", "project": "p-a", "pane": "%8", "window": "@8",
                                                    "session": "gpu", "socketPath": "/socket-b", "dead": "0", "exitCode": ""}],
           task_safe_path=lambda *args: (_ for _ in ()).throw(AssertionError("no output path should be invented")),
           task_queue_session=lambda *args, **kwargs: "queue",
           task_option=lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError("scheduler not available")))
legacy_observed = env["task_execution_inventory"]("project-a", [{"commandId": "old", "projectId": "p-a", "workerId": "w", "executionControlOnly": True}])[0]
assert legacy_observed["observation"]["tmux"]["socketPath"] == "/socket-b"
assert "scheduler not available" in legacy_observed["observation"]["cancelQueryError"]
assert "cancelled" not in legacy_observed["observation"]

# Stopping a registered task uses its own socket even when another socket has
# the same tmux window ID. A lost controller receipt leaves the stop unknown.
stop_fn = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_stop")
active = [{"projectId": "p-a", "workerId": "w", "commandId": "cmd", "tmuxWindowId": "@3", "socketPath": "/socket-b"}]
killed = []
def kill(args, socket=None):
    killed.append((socket, args))
    active.clear()
def controller(*args, **kwargs):
    assert kwargs["socket"] == "/socket-b"
    raise RuntimeError("controller unreachable")
controllers = ["/socket-b"]
stop_env = {"json": json, "task_explicit_socket": socket_scope["task_explicit_socket"],
    "task_legacy_inventory": lambda *args, **kwargs: [],
    "task_related_sockets": lambda root, worker, selected: list(controllers) if len(controllers) > 1 else [selected],
    "task_queue_session": lambda root, worker, socket=None: "fixture",
    "task_option": lambda *args, **kwargs: json.dumps({"cancelFenceOnly": 1}),
    "task_observation_sockets": lambda: (["/socket-a", "/socket-b"], "/socket-a"),
    "task_observation_inventory": lambda *args, **kwargs: list(active),
    "task_inventory": lambda *args, **kwargs: list(active) if kwargs.get("_socket") == "/socket-b" else [],
    "task_controller_sockets": lambda *args: list(controllers), "task_queue_rpc": controller, "task_tmux": kill}
exec(compile(ast.Module(body=[stop_fn], type_ignores=[]), "stop-socket", "exec"), stop_env)
try:
    stop_env["task_stop"]("project-a", {"targetCommandId": "cmd", "projectId": "p-a"}, "w")
    raise AssertionError("missing cancellation receipt cannot confirm stop")
except RuntimeError as exc:
    assert "TASK_CANCEL_UNCONFIRMED" in str(exc)
assert killed == [], "unconfirmed fence must never close any window"
controllers[:] = ["/socket-a", "/socket-b"]
fenced = []
def fence(*args, **kwargs):
    fenced.append(kwargs["socket"])
    return {"cancelled": True}
stop_env["task_queue_rpc"] = fence
assert stop_env["task_stop"]("project-a", {"targetCommandId": "missing", "projectId": "p-a", "socketPath": "/socket-b"}, "w")["status"] == "completed"
assert fenced == ["/socket-a", "/socket-b"]
fenced.clear()
def partial_fence(*args, **kwargs):
    fenced.append(kwargs["socket"])
    if kwargs["socket"] == "/socket-a": raise RuntimeError("controller unreachable")
    return {"cancelled": True}
stop_env["task_queue_rpc"] = partial_fence
try:
    stop_env["task_stop"]("project-a", {"targetCommandId": "missing", "projectId": "p-a", "socketPath": "/socket-b"}, "w")
    raise AssertionError("one controller receipt cannot confirm all fences")
except RuntimeError as exc:
    assert "TASK_CANCEL_UNCONFIRMED" in str(exc)
assert fenced == ["/socket-a", "/socket-b"]
controllers[:] = ["/socket-b"]
stop_env["task_queue_rpc"] = fence
result = stop_env["task_stop"]("project-a", {"targetCommandId": "cmd", "projectId": "p-a"}, "w")
assert result["stoppedTasks"][0]["closedWindows"] == [{"socketPath": "/socket-b", "windowId": "@3"}]
controllers[:] = ["/socket-a", "/socket-b"]
controller_checks = iter([["/socket-a", "/socket-b"], ["/socket-a"]])
stop_env["task_controller_sockets"] = lambda *args: next(controller_checks)
try:
    stop_env["task_stop"]("project-a", {"targetCommandId": "missing", "projectId": "p-a", "socketPath": "/socket-b"}, "w")
    raise AssertionError("a changed controller inventory cannot confirm cancellation")
except RuntimeError as exc:
    assert "SCHEDULER_INVENTORY_CHANGED" in str(exc)
stop_env["task_controller_sockets"] = lambda *args: list(controllers)
try:
    stop_env["task_stop"]("project-a", {"targetCommandId": "missing", "projectId": "p-a", "socketPath": "/socket-b", "queuedRecallOnly": True}, "w")
    raise AssertionError("queued recall requires an exact controller")
except RuntimeError as exc:
    assert "TASK_SOCKET_OWNER_UNCONFIRMED" in str(exc)

# Legacy markers on a non-default server retain their exact socket through
# observation, the scheduler fence, closure and the final absence check.
legacy = [{"command": "old", "project": "p-a", "pane": "%8", "window": "@8", "socketPath": "/socket-b"}]
scope["local_stop_tmux_inventory"] = lambda root, socket=None: list(legacy) if socket == "/socket-b" else []
assert scope["task_legacy_inventory"]("project-a") == legacy
query_fn = next(node for node in runtime.body if isinstance(node, ast.FunctionDef) and node.name == "task_query")
query_env = {"task_explicit_socket": socket_scope["task_explicit_socket"], "task_observation_inventory": lambda *args, **kwargs: [],
    "task_legacy_inventory": lambda *args, **kwargs: [{**legacy[0], "session": "gpu", "dead": "0", "exitCode": ""}],
    "local_stop_tmux_inventory": lambda *args, **kwargs: [], "task_safe_path": lambda *args: None,
    "task_public_observation": lambda root, job, row: {"status": "running", "observation": {"tmux": {"socketPath": row["socketPath"]}}},
    "task_option": lambda *args, **kwargs: "[]", "task_queue_session": lambda *args, **kwargs: "queue",
    "task_cleanup_observations": lambda *args, **kwargs: [], "task_report_socket": lambda selected=None: selected or "/socket-a",
    "task_memory_scheduler_capability": lambda root: 1, "now_iso": lambda: "now", "json": json, "re": re}
exec(compile(ast.Module(body=[query_fn], type_ignores=[]), "legacy-query-socket", "exec"), query_env)
query = {"commandId": "old", "projectId": "p-a", "workerId": "w", "outputDir": "work/out", "socketPath": "/socket-b"}
assert query_env["task_query"]("project-a", [query], selected_only=True)["tasks"][0]["observation"]["tmux"]["socketPath"] == "/socket-b"
controllers[:] = ["/socket-b"]
stop_env["task_legacy_inventory"] = lambda *args, **kwargs: list(legacy)
stop_env["local_stop_tmux_inventory"] = lambda root, socket=None: list(legacy) if socket == "/socket-b" else []
def kill_legacy(args, socket=None):
    killed.append((socket, args))
    legacy.clear()
stop_env["task_tmux"] = kill_legacy
result = stop_env["task_stop"]("project-a", {"targetCommandId": "old", "projectId": "p-a", "socketPath": "/socket-b"}, "w")
assert result["stoppedTasks"][0]["closedWindows"] == [{"socketPath": "/socket-b", "windowId": "@8"}]
assert killed[-1] == ("/socket-b", ["kill-window", "-t", "@8"])
