"""Bound full result observation to the selected job, retaining broad discovery."""
import ast
import base64
import json
import os
import posixpath
from pathlib import Path
import re
import sys

source = Path(sys.argv[1]).read_text(encoding="utf-8").split("String.raw`", 1)[1].rsplit("`", 1)[0]
names = {"task_inventory", "task_query", "task_safe_path", "task_public_observation", "task_explicit_socket", "task_cleanup_observations"}
nodes = [n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name in names]
assert len(nodes) == len(names)
# A vanished explicit server is unknown, never an empty default-server inventory.
import types
tmux_node = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == "task_tmux")
tmux_scope = {"subprocess": types.SimpleNamespace(run=lambda *a, **kw: types.SimpleNamespace(
    returncode=1, stderr="error connecting: no such file or directory", stdout=""))}
exec(compile(ast.Module(body=[tmux_node], type_ignores=[]), "exact_socket", "exec"), tmux_scope)
try:
    tmux_scope["task_tmux"](["list-panes", "-a"], socket="/tmp/tmux/vanished")
except RuntimeError as exc:
    assert "TMUX_QUERY_FAILED" in str(exc)
else:
    raise AssertionError("missing exact socket was treated as an empty inventory")
stop_node = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == "task_stop")
stop_calls = []
stop_scope = {"os": types.SimpleNamespace(path=posixpath),
              "task_related_sockets": lambda *a: ["/tmp/tmux/default"],
              "task_observation_sockets": lambda: (["/tmp/tmux/default"], "/tmp/tmux/default"),
              "task_controller_sockets": lambda *a: ["/tmp/tmux/default"],
              "task_observation_inventory": lambda *a, **kw: [{"commandId": "c", "projectId": "p", "workerId": "w", "tmuxWindowId": "@1", "socketPath": "/tmp/tmux/default"}],
              "task_legacy_inventory": lambda *a, **kw: [],
              "task_queue_rpc": lambda *a, **kw: {"cancelled": False},
              "task_tmux": lambda *a, **kw: stop_calls.append(a)}
explicit_node = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == "task_explicit_socket")
exec(compile(ast.Module(body=[explicit_node], type_ignores=[]), "socket_selection", "exec"), stop_scope)
exec(compile(ast.Module(body=[stop_node], type_ignores=[]), "stop_fence", "exec"), stop_scope)
try:
    stop_scope["task_stop"]("/project", {"targetCommandId": "c", "projectId": "p", "socketPath": "/tmp/tmux/default"}, "w")
except RuntimeError as exc:
    assert "TASK_CANCEL_UNCONFIRMED" in str(exc)
else:
    raise AssertionError("unconfirmed cancellation fence allowed stop")
assert not stop_calls
root = os.path.realpath("/synthetic-project")
headers = [dict(root=root, lifecycleProtocol=2, commandId=str(i), projectId="project", workerId="w",
                outputDir="work/" + str(i), pane="%" + str(i), _se_payload={"parts": 80}) for i in range(180)]
reads, observations, socket_calls = [], [], []
exit_code = "0"
diagnostics = {"state": "clear", "scanComplete": True, "count": 0}
expect_full = True
def tmux(args, socket=None):
    if args[0] == "capture-pane":
        return "synthetic nonzero exit"
    if args[0] == "list-panes" and "@sftp_cleanup_target" in args[-1]:
        binding = base64.urlsafe_b64encode(json.dumps({"root": root, "relativePath": "work/a", "destination": "work/b"}).encode()).decode()
        return "0\t%98\t@98\t" + binding
    assert args[0] == "list-panes"
    return "\n".join("\t".join([h["pane"], "@" + h["commandId"], "mine-gpu-0", "1", exit_code,
                               base64.urlsafe_b64encode(json.dumps(h).encode()).decode(), "done", "0", "work/log"]) for h in headers)
def read_job(pane, encoded=None, socket=None):
    reads.append(pane)
    socket_calls.append(socket)
    h = json.loads(base64.urlsafe_b64decode(encoded).decode()) if encoded else next(h for h in headers if h["pane"] == pane)
    return {**h, "options": {"fullPayload": True}}
def observe(root, job, row=None):
    observations.append(job["commandId"])
    if row and expect_full:
        assert job["options"]["fullPayload"], "selected result must retain the verified full payload"
    return real_observe(root, job, row)
ns = dict(os=os, base64=base64, json=json, re=re, task_tmux=tmux, task_read_job=read_job,
          task_public_observation=observe, task_option=lambda *args, **kw: "[]", task_queue_session=lambda *args, **kw: "mine-sch",
          task_memory_scheduler_capability=lambda root: 1, now_iso=lambda: "now",
          task_current_socket=lambda: "/tmp/tmux/default",
          task_query_socket=lambda queries: queries[0].get("socketPath", "/tmp/tmux/default"))
exec(compile(ast.Module(body=nodes, type_ignores=[]), "selected_query", "exec"), ns)
ns["task_explicit_socket"] = stop_scope["task_explicit_socket"]
ns["task_observation_sockets"] = lambda: (["/fixture-socket"], "/fixture-socket")
ns["task_report_socket"] = lambda selected=None: selected or "/fixture-socket"
ns["task_observation_inventory"] = lambda root, execution_only=False, strict=False, **kwargs: [
    {**row, "socketPath": "/fixture-socket"} for row in ns["task_inventory"](root, execution_only=execution_only, _strict=strict)]
ns["task_option"] = lambda *args, **kwargs: "[]"
ns["task_queue_session"] = lambda *args, **kwargs: "mine-sch"
real_observe = ns["task_public_observation"]
ns["task_public_observation"] = observe
ns["task_manifest_observation"] = lambda root, job: dict(runId=job["commandId"], status="completed", present=True, verified=True, artifactsComplete=True, identityMatches=True, exitCode=0)
ns["task_log_diagnostics"] = lambda *args: diagnostics
query = {k: headers[0][k] for k in ("commandId", "projectId", "workerId", "outputDir")}
result = ns["task_query"](root, [dict(query, socketPath="/fixture-socket")], selected_only=True)
assert socket_calls and set(socket_calls) == {"/fixture-socket"}
assert result["queryComplete"] and len(result["tasks"]) == 1
assert result["cleanupExecutors"] == [{"socketPath": "/fixture-socket", "paneId": "%98", "windowId": "@98", "relativePath": "work/a", "destination": "work/b"}]
assert result["capabilities"]["manualDispatch"] == 1 and result["capabilities"]["runtimeDiagnostics"] == 0
assert reads == ["%0"] and observations == ["0"], "unrelated logs/manifests/source chunks caused sync timeouts"
assert result["tasks"][0]["successful"]
diagnostics = {"state": "anomalies", "scanComplete": True, "count": 1}
assert ns["task_query"](root, [query], selected_only=True)["tasks"][0]["completionState"] == "verified"
exit_code = "1"
assert ns["task_query"](root, [query], selected_only=True)["tasks"][0]["status"] == "failed"
exit_code = "0"
diagnostics = {"state": "clear", "scanComplete": True, "count": 0}
reads.clear(); observations.clear()
expect_full = False
result = ns["task_query"](root, [query], selected_only=True, observation_only=True)
assert len(result["tasks"]) == 1 and not reads and observations == ["0"], "result progress must not load any launch payload"
reads.clear(); observations.clear()
result = ns["task_query"](root, [query])
assert len(result["tasks"]) == 180 and not reads, "progress discovery must retain all panes without reading launch source chunks"
try:
    ns["task_query"](root, [dict(query, workerId="other")], selected_only=True)
except ValueError as exc:
    assert "OWNER_MISMATCH" in str(exc)
else:
    raise AssertionError("foreign Worker selection accepted")
reads.clear(); observations.clear()
result = ns["task_query"](root, [dict(query, commandId="absent", outputDir="work/missing")], selected_only=True)
assert not reads and observations == ["absent"] and len(result["tasks"]) == 1
print(json.dumps({"ok": True, "selected": 1, "discovered": 180}))
