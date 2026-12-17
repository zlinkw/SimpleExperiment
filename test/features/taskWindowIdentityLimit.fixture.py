"""Regression for the bounded tmux identity header; no process or network calls."""
import ast
import base64
import hashlib
import io
import json
import os
import re
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace

root = Path(__file__).resolve().parents[2]
source = (root / "src" / "runtime" / "TmuxTaskLifecycle.ts").read_text(encoding="utf-8")
start = source.index("\ndef task_write_job(") + 1
stop = source.index("\ndef task_read_job(", start)
written = []
namespace = {
    "base64": base64, "hashlib": hashlib, "json": json,
    "task_option": lambda pane, key, value: written.append((pane, key, value)),
}
exec(compile(source[start:stop], "<task_write_job only>", "exec"), namespace)
job = {
    "commandId": "synthetic-command", "projectId": "fixture-project", "workerId": "fixture-worker",
    "command": "python3 -I -S trainers/g7r2.py",
    "outputs": ["work_dirs/g7r2_seed42/metrics_summary.csv"], "codeManifest": {"x": "X" * 3600},
}
namespace["task_write_job"]("%123", job)
assert len(written) > 2 and written[-1][0:2] == ("%123", "job")
header = json.loads(base64.urlsafe_b64decode(written[-1][2]))
assert header["projectId"] == "fixture-project" and header["workerId"] == "fixture-worker"
assert header["commandId"] == "synthetic-command" and "codeManifest" not in header
assert header["_se_payload"]["parts"] == len(written) - 1
encoded = "".join(value for _, _, value in written[:-1])
assert len(encoded) == header["_se_payload"]["bytes"]
assert hashlib.sha256(encoded.encode("ascii")).hexdigest() == header["_se_payload"]["sha256"]
assert json.loads(base64.urlsafe_b64decode(encoded)) == job
assert len(written[-1][2]) <= 3072
written.clear()
encode = namespace["task_encode_job"]
write = namespace["task_write_job"]

# A legitimate long command and nested output repeat the same paths in the
# header. They must use the authenticated multipart payload instead of failing.
long_dir = "work_dirs/long/" + "/".join("segment_" + str(i) + "_" + "x" * 45 for i in range(4))
long_job = {**job, "pane": "%123", "command": "python " + " ".join([long_dir + "/ok.txt"] * 9),
            "root": "/fixture", "lifecycleProtocol": 2, "outputDir": long_dir, "outputs": [long_dir + "/ok.txt"]}
prefix, parts, wrapper = encode(long_job)
assert prefix and parts and len(wrapper) <= 3072
assert json.loads(base64.urlsafe_b64decode("".join(parts))) == long_job
assert json.loads(base64.urlsafe_b64decode(wrapper))["_se_expand"] is True
chunks = {prefix + str(i): part for i, part in enumerate(parts)}
def fake_tmux(args, **_kwargs):
    if args[0] == "list-panes":
        return "\t".join(["%123", "@1", "session", "0", "", wrapper, "running", "2", "log"])
    assert args[0] == "display-message"
    return "".join(chunks.get(key, "") for key in re.findall(r"#\{@se_([^}]+)\}", args[-1]))
namespace.update(re=re, os=os, task_tmux=fake_tmux)
start = source.index("\ndef task_read_job(") + 1
end = source.index("\ndef task_safe_path(", start)
exec(compile(source[start:end], "<task_read_job>", "exec"), namespace)
start = source.index("\ndef task_inventory(") + 1
end = source.index("\ndef task_read_socket_entries(", start)
exec(compile(source[start:end], "<task_inventory>", "exec"), namespace)
assert namespace["task_read_job"]("%123", wrapper) == long_job
observed = namespace["task_inventory"](None, execution_only=True)
assert len(observed) == 1 and observed[0]["command"] == long_job["command"] and observed[0]["outputs"] == long_job["outputs"]
saved = chunks[prefix + "0"]
chunks[prefix + "0"] = ("A" if saved[0] != "A" else "B") + saved[1:]
try:
    namespace["task_inventory"](None, execution_only=True)
    raise AssertionError("Tampered multipart payload must not be observed")
except RuntimeError as error:
    assert str(error) == "TASK_WINDOW_PAYLOAD_INCOMPLETE"
chunks[prefix + "0"] = saved

def reject(operation):
    try:
        operation()
    except ValueError as error:
        message = str(error)
        assert message.startswith("TASK_WINDOW_IDENTITY_LIMIT: encoded task identity is "), message
        assert "(limit 3072); shorten the command or declared paths" in message, message
    else:
        raise AssertionError("Oversized identity should remain rejected")

def for_pane(pane, size):
    return {**job, "pane": pane, "projectId": "X" * size}

lo, hi = 0, 3200
while lo + 1 < hi:
    mid = (lo + hi) // 2
    try:
        encode(for_pane("%0", mid))
    except ValueError:
        hi = mid
    else:
        lo = mid
edge = for_pane("%0", lo)
assert len(encode(edge)[2]) == 3072 and not written
reject(lambda: encode(for_pane("%0", hi)))
reject(lambda: write("%0", {**edge, "projectId": edge["projectId"] + chr(30028)}))
# Preflight may fit while the real pane exceeds the limit; the writer must reject it.
reject(lambda: write("%1234", {**edge, "pane": "%1234"}))
assert not written, "A rejected identity must not write any pane option"
write("%0", edge)
assert len(written[-1][2]) == 3072
assert json.loads(base64.urlsafe_b64decode(written[-1][2]))["pane"] == "%0"

# Run the real HTTP handler with in-memory I/O, without starting the controller.
start = source.index("def task_queue_serve(")
end = source.index("    server = ThreadingHTTPServer(", start)
serve = ast.parse(source[start:end]).body[0]
handler = next(node for node in serve.body if isinstance(node, ast.ClassDef) and node.name == "Handler")
post = next(node for node in handler.body if isinstance(node, ast.FunctionDef) and node.name == "do_POST")
accepted = {"closed-command"}
actions = []

def prepare(root, worker, payload):
    actions.append(("prepare", payload["commandId"]))
    return {**job, **payload}

def write_option(pane, key, value):
    actions.append(("option", pane, key, json.loads(value)))

def allocate(root, worker, payload, pane, prepared):
    actions.append(("allocate", payload["commandId"]))
    return {"commandId": prepared["commandId"]}

namespace.update(
    secret="fixture-secret", epoch="fixture-epoch", root="fixture-root", worker_id="fixture-worker",
    mutex=nullcontext(), remote_resource_prefix=lambda value: value, os=SimpleNamespace(environ={}),
    remembered=set(), accepted=accepted, controller="%fixture-controller", task_inventory=lambda *a, **kw: [],
    task_queue_job=prepare, task_option=write_option, task_queue_accept=allocate,
    wake=SimpleNamespace(set=lambda: actions.append(("wake",))),
)
exec(compile(ast.Module(body=[post], type_ignores=[]), "<actual do_POST>", "exec"), namespace)

def accept(command_id, command):
    body = json.dumps({
        "epoch": "fixture-epoch", "action": "accept", "globalResourcePrefix": "fixture",
        "payload": {"commandId": command_id, "command": command},
    }).encode("utf-8")
    response = SimpleNamespace(
        headers={"Authorization": "Bearer fixture-secret", "Content-Length": str(len(body))},
        rfile=io.BytesIO(body), wfile=io.BytesIO(), send_response=lambda *_: None,
        send_header=lambda *_: None, end_headers=lambda: None,
    )
    namespace["do_POST"](response)
    return json.loads(response.wfile.getvalue())

# An irreducible identity field remains bounded before fence/window writes.
old_job = job
job = {**job, "projectId": "X" * 3200}
too_large = accept("oversized-command", "echo ok")
job = old_job
assert not too_large["ok"] and too_large["error"].startswith("TASK_WINDOW_IDENTITY_LIMIT: "), too_large
assert accepted == {"closed-command"} and actions == [("prepare", "oversized-command")], actions
actions.clear()
normal = accept("legal-command", job["command"])
assert normal == {"ok": True, "value": {"commandId": "legal-command", "status": "queued", "durableAccepted": True}}, normal
assert actions == [
    ("prepare", "legal-command"), ("option", "%fixture-controller", "accepted", ["closed-command", "legal-command"]),
    ("allocate", "legal-command"), ("wake",),
], actions
actions.clear()
for old_id in ("closed-command", "legal-command"):
    previous = accept(old_id, job["command"])
    assert not previous["ok"] and previous["error"].startswith("TASK_ALREADY_ACCEPTED_WINDOW_CLOSED:"), previous
assert not actions and accepted == {"closed-command", "legal-command"}
print("Bounded tmux identity: multipart SHA, 3072 boundary, UTF-8 overflow, real-pane recheck, no-write rejection; actual handler rejects before fence/window, fences before delivery, and does not replay old IDs")
