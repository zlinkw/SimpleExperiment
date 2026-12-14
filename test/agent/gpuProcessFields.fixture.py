"""Run only the production GPU wire functions and response writers on synthetic data."""
import ast
import copy
import gzip
import io
import json
import math
import os
import re
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlparse


source = (Path(__file__).resolve().parents[2] / "dist/runtime/cluster_agent.py").read_text(encoding="utf-8")
tree = ast.parse(source)
functions = [node for node in tree.body if isinstance(node, ast.FunctionDef)
             and (node.name.startswith("gpu_wire_") or node.name in ("task_budget_number", "sse_idle_sleep_seconds"))]
serve = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "serve_http")
handler = next(node for node in serve.body if isinstance(node, ast.ClassDef) and node.name == "Handler")
functions.extend(node for node in handler.body if isinstance(node, ast.FunctionDef)
                 and node.name in ("send_json", "send_sse_stream"))
exec(compile(ast.Module(body=functions, type_ignores=[]), "gpu-wire", "exec"))


class Response:
    def __init__(self, path, fields=None):
        self.path = path
        self.headers = {"X-Simple-Low-Traffic": "1", "Accept-Encoding": "gzip"}
        if fields is not None:
            self.headers["X-Simple-Gpu-Fields"] = fields
        self.wfile = io.BytesIO()
        self.sent = {}

    def send_response(self, status):
        assert status == 200

    def send_header(self, key, value):
        self.sent[key] = value

    def end_headers(self):
        pass


def request(path, payload, fields=None):
    response = Response(path, fields)
    send_json(response, payload)
    body = response.wfile.getvalue()
    assert int(response.sent["Content-Length"]) == len(body)
    return json.loads(gzip.decompress(body) if response.sent.get("Content-Encoding") == "gzip" else body)


managed = dict(pid="312", processName="python", process_name="private-alias", usedMemoryMb=500,
               user="operator", command="python train.py --token credential", cwd="/private",
               pluginManaged=True, jobCommandId="run-1", jobProjectId="project")
row = dict(index=0, memoryUsedMb=1800, processes=[managed, dict(managed, pid=312),
           dict(managed, pid="313", jobProjectId=""), dict(managed, pid="314", pluginManaged=False)],
           processCount=4, procs=[dict(command="stale")])
sample = dict(gpu=[row], gpus=[row], generatedAt="sample-time")
original = copy.deepcopy(sample)
default = request("/api/gpu", sample)
assert default["gpu"] == default["gpus"]
assert default["gpus"][0]["processes"][0] == dict(pid="312", processName="python", usedMemoryMb=500)
for fields in ("", "none", "none,user", "unsupported"):
    masked = request("/api/gpu?worker=w", sample, fields)["gpu"][0]
    assert masked["processes"] == [{}, {}, {}, {}] and "procs" not in masked
    assert masked["processCount"] == 4 and masked["memoryUsedMb"] == 1800
    assert masked["managedAllocations"] == [
        dict(indices=[0, 1], jobCommandId="run-1", jobProjectId="project", allocatedMb=500)]
grouped = dict(index=0, processes=[
    managed, dict(managed, pid=314, jobCommandId="run-2", usedMemoryMb=0),
    dict(managed, pid=315, usedMemoryMb=125), dict(managed, pid=312),
    dict(managed, pid=316, jobProjectId="other", usedMemoryMb=200)])
other_card = dict(index=1, processes=[dict(managed, usedMemoryMb=75)])
by_worker = request("/api/gpu", {"gpu": {"w": [grouped, other_card], "w2": [row]}}, "name")["gpu"]
assert "usedMemoryMb" not in json.dumps(by_worker)
assert by_worker["w"][0]["managedAllocations"] == [
    dict(indices=[0, 2, 3], jobCommandId="run-1", jobProjectId="project", allocatedMb=625),
    dict(indices=[1], jobCommandId="run-2", jobProjectId="project", allocatedMb=0),
    dict(indices=[4], jobCommandId="run-1", jobProjectId="other", allocatedMb=200)]
assert by_worker["w"][1]["managedAllocations"] == [
    dict(indices=[0], jobCommandId="run-1", jobProjectId="project", allocatedMb=75)]
assert by_worker["w2"][0]["managedAllocations"] == default["gpu"][0]["managedAllocations"]
published = request("/api/gpu", sample, "user, command,unknown")["gpu"][0]["processes"][0]
assert published == dict(user="operator", command="python train.py --token <redacted>")
for command in ('curl -H "Authorization: Bearer credential"', 'python --api-key=credential',
                'tool --password "first credential"', 'TOKEN=credential tool',
                'https://user:credential@example.org', 'env CLIENT_SECRET=credential'):
    assert "credential" not in gpu_wire_command(command)
assert gpu_wire_command("python train.py --config local") == "python train.py --config local"
legacy = {"gpu": {"w": [{"procs": [{"process_name": "python", "used_memory_mb": 333}]}]}}
assert request("/api/gpu", legacy)["gpu"]["w"][0]["processes"] == [dict(processName="python", usedMemoryMb=333)]
task = {"command": "unrelated-task", "output": {"processes": ["user-data"]}}
for path in ("/api/worker/tasks", "/api/worker/tasks/query", "/api/worker/tasks/diagnostics"):
    reply = request(path, {"gpuSample": sample, "tasks": [task]}, "pid")
    assert reply["tasks"] == [task] and reply["gpuSample"]["gpus"][0]["processes"][0] == {"pid": "312"}
assert request("/api/worker/availability", {"workers": [sample]}, "none")["workers"][0]["gpu"][0]["processes"][0] == {}
snapshot = request("/api/snapshot", {"gpu": [row], "scheduler": {"workers": {"w": sample}}}, "none")
assert snapshot["gpu"][0]["processes"][0] == snapshot["scheduler"]["workers"]["w"]["gpu"][0]["processes"][0] == {}
events = [{"type": "gpu_snapshot", "seq": 1, "payload": sample},
          {"type": "worker_task_snapshot", "seq": 2, "payload": {"tasks": [task], "gpuSample": sample}},
          {"type": "worker_availability", "seq": 3, "payload": {"workers": [sample]}},
          {"type": "log_tail", "seq": 4, "payload": task}]
public_events = request("/api/events", {"events": events}, "none")["events"]
assert public_events[-1] == events[-1]
assert "credential" not in json.dumps(public_events)
receipt = request("/api/operations/example", {"events": events, "latestEvent": events[0], "payload": sample}, "none")
assert receipt["payload"] == receipt["latestEvent"]["payload"] == public_events[0]["payload"]

MAX_AGENT_SSE_EVENT_BYTES = MAX_AGENT_SSE_BATCH_BYTES = 1024 * 1024
root = "fixture"
def read_events_since(root, since, limit, cursor):
    if since == 4:
        raise BrokenPipeError()
    assert since == 0
    return events

response = Response("/api/events/sse", "none")
send_sse_stream(response, 0)
assert [json.loads(line[6:]) for line in response.wfile.getvalue().splitlines() if line] == public_events
assert sample == original
