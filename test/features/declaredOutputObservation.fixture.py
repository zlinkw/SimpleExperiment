import ast
import json
import os
import re
import shlex
import sys
import tempfile
import types
from pathlib import Path

source = Path(sys.argv[1]).read_text(encoding="utf-8")
if sys.argv[2:] == ["--multipart-identity"]:
    import base64
    import hashlib
    tree = ast.parse(source[source.index("def task_write_job("):source.index("def task_safe_path(")])
    stored = {}
    def option(target, key, value=None):
        if value is None: return stored[key]
        stored[key] = value
    def tmux(args):
        return re.sub(r"#\{@se_([^}]+)\}", lambda match: stored[match[1]], args[-1])
    env = dict(base64=base64, hashlib=hashlib, json=json, re=re, task_option=option, task_tmux=tmux)
    exec(compile(tree, "multipart-identity", "exec"), env)
    job = dict(commandId="c"*32, projectId="c:/users/zlk/.codex/worktrees/mcp-selfcheck-20261208/simplemcpselfcheck20261208--codex-mcp-selfcheck",
               workerId="nwpu3-selfcheck", root="/data/qgking/zlk/branch-"+"7"*32, pane="%5710", lifecycleProtocol=2,
               command="python train.py --config configs/base.yaml --output-dir work_dirs/mcp_selfcheck/seed42 --seed 42 --mode train && python train.py --config configs/base.yaml --output-dir work_dirs/mcp_selfcheck/seed42 --seed 42 --mode test",
               outputDir="work_dirs/mcp_selfcheck/seed42", outputs=["work_dirs/mcp_selfcheck/seed42/"+name for name in ("metrics.csv","model.pt","config_snapshot.yaml","env_snapshot.json")],
               planFile="experiments/plans/acceptance.yaml", codeFingerprint="a"*64, planRevision="b"*64,
               options={"description":"large source metadata"*200})
    for key in ("codeSyncProofId", "codeScopeFingerprint", "codeScopeProofId", "codeScopeManifestDigest", "manifestDigest"):
        job[key] = "f"*64
    env["task_write_job"]("%5710", job)
    header = json.loads(base64.urlsafe_b64decode(stored["job"]))
    assert len(stored["job"]) <= 3072
    for key in ("commandId", "projectId", "root", "pane", "workerId", "outputs", "codeFingerprint", "planRevision"):
        assert header[key] == job[key]
    assert "codeSyncProofId" not in header
    assert env["task_read_job"]("%5710") == job
    first = "job_"+header["_se_payload"]["sha256"][:16]+"_0"
    stored[first] = "corrupt"
    try: env["task_read_job"]("%5710")
    except RuntimeError as error: assert "TASK_WINDOW_PAYLOAD_INCOMPLETE" in str(error)
    else: raise AssertionError("corrupted launch proofs accepted")
    import runpy
    runpy.run_path(str(Path(__file__).with_name("taskWindowIdentityLimit.fixture.py")))
    print("multipart identity cases passed")
    sys.exit(0)
if sys.argv[2:] == ["--root-publication"]:
    import base64
    import pathlib
    import threading
    import uuid
    all_functions = ast.parse(source[source.index("def task_safe_path("):source.rindex("`")])
    selected = [n for n in all_functions.body if isinstance(n, ast.FunctionDef) and n.name in ("task_queue_accept", "task_queue_serve")]
    events = []
    fail_root = False
    def option(pane, name, value=None):
        if value is None: return ""
        events.append((name, value))
        if name == "root" and fail_root: raise RuntimeError("root write failed")
        if name == "endpoint": raise RuntimeError("endpoint captured")
    def tmux(args):
        if args[0] == "display-message": return "$1"
        if args[0] == "new-window": return "%1"
        return ""
    env = {"os": os, "sys": sys, "re": re, "json": json, "shlex": shlex, "pathlib": pathlib,
           "base64": base64, "threading": threading, "uuid": uuid, "__file__": "agent.py",
           "task_option": option, "task_tmux": tmux, "task_write_job": lambda *a: None,
           "task_inventory": lambda *a, **kw: [], "BaseHTTPRequestHandler": object,
           "ThreadingHTTPServer": lambda *a: types.SimpleNamespace(server_address=("127.0.0.1", 1234)),
           "task_runtime_files": lambda root: []}
    exec(compile(ast.Module(body=selected, type_ignores=[]), "root-publication", "exec"), env)
    root = os.path.realpath(os.curdir)
    job = {"planFile":"p.yaml", "commandId":"c", "projectId":"p", "experimentIndex":0}
    env["task_queue_accept"](root, "w", {}, "@1", prepared=job.copy())
    assert events.index(("root", root)) < events.index(("phase", "queued"))
    events.clear(); fail_root = True
    try: env["task_queue_accept"](root, "w", {}, "@1", prepared=job.copy())
    except RuntimeError as error: assert "root write failed" in str(error)
    else: raise AssertionError("task root failure was ignored")
    assert not any(name == "phase" and value == "queued" for name, value in events)
    os.environ["TMUX_PANE"] = "%2"
    events.clear(); fail_root = False
    try: env["task_queue_serve"](root, "w")
    except RuntimeError as error: assert "endpoint captured" in str(error)
    else: raise AssertionError("endpoint was not reached")
    assert events[0] == ("root", root) and events[1][0] == "endpoint"
    events.clear(); fail_root = True
    try: env["task_queue_serve"](root, "w")
    except RuntimeError as error: assert "root write failed" in str(error)
    else: raise AssertionError("scheduler root failure was ignored")
    assert not any(name == "endpoint" for name, _ in events)
    print("root publication cases passed")
    sys.exit(0)
tree = ast.parse(source[source.index("def task_safe_path("):source.index("\n\ndef task_inventory(")] + "\n" +
                 source[source.index("def task_result_query("):source.index("\n\ndef task_declaration_query(")])
namespace = {"os": os, "re": re, "json": json, "now_iso": lambda: "2026-01-01T00:00:00Z"}
rows = []
namespace["task_inventory"] = lambda root, _settle_exit=False: rows
exec(compile(tree, "extracted-runtime", "exec"), namespace)
root = tempfile.mkdtemp(prefix="g005-declared-output-")
Path(root, "out").mkdir()
Path(root, "out", "result.txt").write_text("ok", encoding="utf-8")
Path(root, "extra.txt").write_text("external", encoding="utf-8")
job = {"commandId": "c", "projectId": "p", "workerId": "w", "workflowId": "flow", "experimentIndex": 0, "outputDir": "out",
       "command": "echo ok", "outputs": ["out/result.txt"], "collectionResultCsv": "extra.txt"}
rows.append({**job, "dead": True, "exitCode": 0})
query = namespace["task_result_query"]
def observe(value):
    result = query(root, [value])
    assert result["capabilities"]["declaredOutputObservation"] == 1
    return result["tasks"][0]["observation"]
assert observe(job)["artifactIssue"] == "declared_manifest_missing"
namespace["task_write_declared_manifest"](root, job)
assert "command" not in json.loads(Path(root, "out", "artifact_manifest.json").read_text(encoding="utf-8"))["simpleExperiment"]["identity"]
assert "extra.txt" in json.loads(Path(root, "out", "artifact_manifest.json").read_text(encoding="utf-8"))["simpleExperiment"]["files"]
assert observe(job)["result"]["artifactsComplete"] is True
rows.clear()
assert observe(job)["result"]["artifactsComplete"] is True
rows.append({**job, "dead": True, "exitCode": 0})
rows[0]["collectionResultCsv"] = "missing.csv"
assert observe({**job, "collectionResultCsv": "missing.csv"})["artifactIssue"] == "declared_output_missing"
rows[0]["collectionResultCsv"] = job["collectionResultCsv"]
result_path = Path(root, "out", "result.txt")
old_mtime = result_path.stat().st_mtime_ns
result_path.write_text("no", encoding="utf-8")
os.utime(result_path, ns=(old_mtime + 1000000000, old_mtime + 1000000000))
assert observe(job)["resultQueryError"] == "DECLARED_OUTPUT_METADATA_CHANGED"
result_path.write_text("different size", encoding="utf-8")
assert observe(job)["artifactIssue"] == "declared_output_changed"
try:
    namespace["task_write_declared_manifest"](root, job)
except FileExistsError:
    pass
else:
    raise AssertionError("existing manifest must never be overwritten")
missing = {**job, "outputs": ["out/missing.txt"]}
rows[0]["outputs"] = missing["outputs"]
assert observe(missing)["artifactIssue"] == "declared_output_missing"
rows[0]["outputs"] = job["outputs"]
assert observe({**job, "commandId": "other"})["artifactIssue"] == "declared_output_identity_conflict"
rows.clear()
assert observe(job)["artifactIssue"] == "declared_output_changed"
Path(root, "out", "artifact_manifest.json").write_text("{broken", encoding="utf-8")
assert observe(job)["artifactIssue"] == "declared_manifest_invalid"
rows.append({**job, "dead": False})
assert observe(job)["artifactIssue"] == "declared_manifest_invalid"
agent = Path(sys.argv[2]).read_text(encoding="utf-8")
runner = agent[agent.index("def execute_declared_command("):agent.index("\ndef execute_worker_command(")]
run_root = tempfile.mkdtemp(prefix="g005-declared-runner-")
os.environ["TMUX_PANE"] = "%fixture"
def fake_run(*args, **kwargs):
    Path(run_root, "out", "result.txt").write_text("output", encoding="utf-8")
    Path(run_root, "extra.txt").write_text("external", encoding="utf-8")
    return types.SimpleNamespace(returncode=0)
namespace.update({"sys": sys, "shlex": shlex, "subprocess": types.SimpleNamespace(run=fake_run),
    "resolve_durable_code_sync_proof": lambda *a: None, "task_assert_output_available": lambda *a: None,
    "task_assert_external_outputs_absent": lambda *a: None, "worker_task_console_log": lambda *a: "logs/console.log",
    "safe_project_path": lambda root, relative: os.path.join(root, relative), "formal_job_command_env": lambda *a: {},
    "task_option": lambda *a: None, "job_shell_environment_prefix": lambda *a: "",
    "simple_conda_wrapped_args": lambda args, env: args})
exec(compile(ast.parse(runner), "extracted-declared-runner", "exec"), namespace)
run_job = {**job, "workingDirectory": "."}
assert namespace["execute_declared_command"](run_root, run_job)["exitCode"] == 0
rows[:] = [{**run_job, "dead": True, "exitCode": 0}]
observation = namespace["task_result_query"](run_root, [run_job])["tasks"][0]["observation"]
assert observation["result"]["artifactsComplete"] is True

# A selector is not proof of a window: only the current managed inventory can
# bind the command and declared output to the pane.
inventory_node = next(n for n in ast.parse(source[source.index("def task_safe_path("):source.rindex("`")]).body
                      if isinstance(n, ast.FunctionDef) and n.name == "task_execution_inventory")
inventory_rows = []
legacy_rows = []
namespace.update({"task_inventory": lambda *a, **kw: list(inventory_rows),
                  "task_observation_inventory": lambda *a, **kw: list(inventory_rows),
                  "task_current_socket": lambda: "/tmp/tmux/default",
                  "task_explicit_socket": lambda queries: None,
                  "task_report_socket": lambda selected=None: selected or "/tmp/tmux/default",
                  "task_observation_sockets": lambda: (["/tmp/tmux/default"], None),
                  "task_legacy_inventory": lambda *a, **kw: [{**row, "socketPath": "/tmp/tmux/default"} for row in legacy_rows],
                  "task_query_socket": lambda queries: queries[0].get("socketPath", "/tmp/tmux/default"),
                  "local_stop_tmux_inventory": lambda root: list(legacy_rows),
                  "task_option": lambda *a, **kw: "[]", "task_queue_session": lambda *a, **kw: "queue"})
exec(compile(ast.Module(body=[inventory_node], type_ignores=[]), "extracted-inventory", "exec"), namespace)
selector = {**job, "tmuxPane": "%99", "tmuxWindowId": "@99", "observedManagedWindow": True,
            "dead": True, "exitCode": 0, "phase": "running"}
inventory = namespace["task_execution_inventory"]
round_result = inventory(root, [selector])
assert round_result["socketPath"] == "/tmp/tmux/default"
missing = round_result["tasks"][0]["observation"]
assert missing["tmux"] is None and not missing.get("observedManagedWindow")
legacy_rows.append({"pane": "%3", "window": "@3", "session": "legacy", "dead": "1", "exitCode": "0", "command": "c", "project": "p"})
legacy = inventory(root, [selector])["tasks"][0]["observation"]
assert legacy["tmux"]["paneId"] == "%3" and not legacy.get("observedManagedWindow")
legacy_rows.clear()
inventory_rows.append({**selector, "tmuxPane": "%4", "tmuxWindowId": "@4"})
managed = inventory(root, [selector])["tasks"][0]["observation"]
assert managed["tmux"]["paneId"] == "%4" and managed["observedManagedWindow"] is True
print(json.dumps(observation))
