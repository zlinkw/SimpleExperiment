import ast
import json
from pathlib import Path
import posixpath
import re
import stat
import sys
from types import ModuleType, SimpleNamespace

source = Path(__file__).resolve().parents[2].joinpath("src/runtime/TmuxTaskLifecycle.ts").read_text(encoding="utf-8")
script = source.split("String.raw`", 1)[1].rsplit("`", 1)[0]
tree = ast.parse(script)
functions = [node for node in tree.body if isinstance(node, ast.FunctionDef)
             and node.name in {"task_live_transfer_ranges", "task_transfer_conflict"}]
assert len(functions) == 2

def check(locked, record, code_paths):
    data = json.dumps(record).encode("utf-8")
    info = SimpleNamespace(st_mode=stat.S_IFREG | 0o600, st_nlink=1, st_dev=1, st_ino=2, st_size=len(data))
    directory = SimpleNamespace(st_mode=stat.S_IFDIR | 0o700)
    state = {"offset": 0}
    def read(fd, count):
        start = state["offset"]
        state["offset"] += count
        return data[start:start + count]
    fake_path = SimpleNamespace(join=posixpath.join, dirname=posixpath.dirname, isabs=posixpath.isabs,
        normpath=posixpath.normpath, commonpath=posixpath.commonpath, realpath=posixpath.normpath,
        expanduser=lambda path: "/account")
    fake_os = SimpleNamespace(path=fake_path, O_RDWR=2, O_NOFOLLOW=4,
        lstat=lambda path: directory if path.endswith("transfer-admission") else info,
        listdir=lambda path: ["a" * 32 + ".json"], open=lambda *args: 5,
        fstat=lambda fd: info, read=read, close=lambda fd: None)
    fcntl = ModuleType("fcntl")
    fcntl.LOCK_EX, fcntl.LOCK_NB = 1, 2
    def flock(fd, flags):
        if locked:
            raise BlockingIOError()
    fcntl.flock = flock
    sys.modules["fcntl"] = fcntl
    scope = {"os": fake_os, "re": re, "json": json,
             "task_safe_path": lambda root, item: posixpath.join(root, item)}
    exec(compile(ast.Module(body=functions, type_ignores=[]), "task-transfer-functions", "exec"), scope)
    return scope["task_transfer_conflict"]("/project", {"outputDir": "runs/one", "outputs": [], "codePaths": code_paths})

record = {"schemaVersion": 1, "operationId": "operation", "instanceId": "instance", "root": "/project",
          "paths": ["/project/src/a.py"]}
assert check(True, record, ["src/a.py"]) == ("operation", "/project/src/a.py")
assert check(True, record, ["src/b.py"]) is None
assert check(False, record, ["src/a.py"]) is None
try:
    check(True, {**record, "instanceId": ""}, ["src/a.py"])
except ValueError as error:
    assert "TRANSFER_ADMISSION_RECORD_INVALID" in str(error)
else:
    raise AssertionError("invalid active identity must not be released")
print("scheduler transfer admission cases passed")
