import ast
import json
import os
import pathlib
import stat
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

source = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
ast.parse(source)
runtime_tree = ast.parse(source)
def find_route(name):
    return next(node for node in ast.walk(runtime_tree) if isinstance(node, ast.If) and isinstance(node.test, ast.Compare)
                and isinstance(node.test.left, ast.Name) and node.test.left.id == "route"
                and len(node.test.comparators) == 1 and isinstance(node.test.comparators[0], ast.Constant)
                and node.test.comparators[0].value == name
                and (name != "/api/worker/tasks/query" or any(isinstance(item, ast.Call) and isinstance(item.func, ast.Attribute)
                     and item.func.attr == "read_request_body" for item in ast.walk(node))))
handler = ast.parse("def handle(self): pass").body[0]
def compile_route(name, scope):
    handler.body = [find_route(name)]
    scope["route"] = name
    exec(compile(ast.fix_missing_locations(ast.Module(body=[handler], type_ignores=[])), "http_route", "exec"), scope)
class Request:
    def __init__(self, payload): self.payload = payload
    def read_request_body(self, route): return json.dumps(self.payload).encode("utf-8")
    def send_json(self, value, status=200): return value, status
def forbidden(*args, **kwargs): raise AssertionError("retired collection must not run")
http = {"json": json, "root": "project", "task_query": lambda root, queries, **kwargs: {"tasks": queries},
        "task_collection_query": forbidden, "read_results_summary": forbidden}
compile_route("/api/worker/tasks/query", http)
for payload in ({"declarations": [{"collect": True}]}, {"discovery": {"collect": True}}):
    value, status = http["handle"](Request(payload))
    assert status == 400 and "RESULT_ENGINE_RETIRED" in value["error"]
value, status = http["handle"](Request({"selectedOnly": True, "queries": [{"commandId": "c"}]}))
assert status == 200 and value["tasks"][0]["commandId"] == "c"
compile_route("/api/results/summary", http)
value, status = http["handle"](Request({}))
assert status == 410 and "RESULT_ENGINE_RETIRED" in value["error"]
query_node = next(node for node in runtime_tree.body if isinstance(node, ast.FunctionDef) and node.name == "task_result_query")
query_scope = {}
exec(compile(ast.Module(body=[query_node], type_ignores=[]), "task_result_query", "exec"), query_scope)
try:
    query_scope["task_result_query"]("unused", [], diagnostics_only=True)
    raise AssertionError("retired log analysis must reject the request")
except ValueError as error:
    assert "RUNTIME_LOG_ANALYSIS_RETIRED" in str(error)
section = source[source.index("def scalar_catalog("):source.index("def scalar_query(")]
tree = ast.parse(section)
assert len(tree.body) == 1 and tree.body[0].name == "scalar_catalog"

root = pathlib.Path(tempfile.mkdtemp(prefix="g005-scalar-"))
for name in ("logs/model_seed1", "logs/model_seed2", "logs/plain/events", "logs/.hidden"):
    folder = root / name
    folder.mkdir(parents=True)
    (folder / "events.out.tfevents.fixture").write_text("", encoding="utf-8")

scope = {"os": os, "pathlib": pathlib, "stat": stat}
child_section = source[source.index("def scalar_child("):source.index("def scalar_fields(")]
exec(compile(ast.parse(child_section), "scalar_child", "exec"), scope)
assert scope["scalar_child"](str(root), ".", allow_root=True) == str(root.resolve())
try:
    scope["scalar_child"](str(root), "logs/..", allow_root=True)
    raise AssertionError("a traversal must not stand in for the project root")
except ValueError:
    pass
exec(compile(tree, "scalar_catalog", "exec"), scope)
for missing in ("", "   "):
    try:
        scope["scalar_catalog"](str(root), missing)
        raise AssertionError("missing logdir must not select a guessed directory")
    except ValueError as error:
        assert "logdir is required" in str(error)
try:
    scope["scalar_catalog"](str(root), "missing")
    raise AssertionError("missing logdir must not look empty")
except ValueError as error:
    assert "logdir not found" in str(error)
launch_section = source[source.index("def tb_discover_launch("):source.index("def tensorboard_window(")]
scope.update(TENSORBOARD_BROWSER_PREFIX="/tensorboard", safe_project_path=lambda base, relative: str(pathlib.Path(base) / relative))
exec(compile(ast.parse(launch_section), "tb_discover_launch", "exec"), scope)
with patch.object(os.path, "isfile", side_effect=AssertionError("must not discover a project script")):
    launch, _, selected = scope["tb_discover_launch"](str(root), "logs", 6006, "")
assert launch[1:3] == ["--logdir", str(root / "logs")] and selected == str(root / "logs")
for missing in ("", "missing"):
    try:
        scope["tb_discover_launch"](str(root), missing, 6006, "")
        raise AssertionError("missing native logdir must not select another directory")
    except ValueError as error:
        assert "TENSORBOARD_LOGDIR_" in str(error)
action_section = source[source.index("def tensorboard_action("):source.index("def install_rich_action(")]
proxy = {"service": 6006}
scope.update(require_tensorboard_project=lambda *_: None, remote_resource_prefix=lambda: "owner",
             tb_tmux_session_name=lambda _: "service", TENSORBOARD_PROXY_PORTS=proxy,
             terminal_action=lambda *args: args,
             tensorboard_window=lambda *_: (_ for _ in ()).throw(AssertionError("must not query or close window")))
exec(compile(ast.parse(action_section), "tensorboard_action", "exec"), scope)
failed = scope["tensorboard_action"](str(root), "start-tensorboard", {"logdir": "missing"}, "op", "id")
assert failed[4] == "failed" and "TENSORBOARD_LOGDIR_NOT_FOUND" in failed[5]
assert proxy == {"service": 6006}
query_section = source[source.index("def scalar_query("):source.index("def tb_discover_launch(")]
scope["scalar_file_points"] = lambda path: {"unsupported": False, "mtime": 1, "points": {"loss": {1: 0.5}}}
exec(compile(ast.parse(query_section), "scalar_query", "exec"), scope)
catalog = scope["scalar_catalog"](str(root), "logs")
cases = catalog["plans"][0]["cases"]
assert [row["case"] for row in cases] == ["logs/.hidden", "logs/model_seed1", "logs/model_seed2", "logs/plain/events"]
assert all(row["expectedSeeds"] == 0 and row["outputs"][0]["seed"] == "" for row in cases)
assert all(row["outputs"][0]["eventDir"] == row["case"] for row in cases)
try:
    scope["scalar_query"](str(root), {"planFile": "__unassigned__", "case": "logs/missing", "logdir": "logs"})
    raise AssertionError("a disappeared log run must be reported")
except ValueError as error:
    assert "no longer available" in str(error)
original_lstat = os.lstat
with patch.object(os, "lstat", side_effect=lambda value, *args, **kwargs: SimpleNamespace(st_mode=stat.S_IFLNK)
                  if str(value).endswith("model_seed2" + os.sep + "events.out.tfevents.fixture") else original_lstat(value, *args, **kwargs)):
    filtered = scope["scalar_catalog"](str(root), "logs")
    assert all(row["case"] != "logs/model_seed2" for row in filtered["plans"][0]["cases"])
query = scope["scalar_query"](str(root), {"planFile": "__unassigned__", "case": "logs/model_seed1", "tag": "loss", "logdir": "logs"})
assert query["series"] == [{"seed": "", "updatedAt": 1, "points": [[1, 0.5]]}]
(root / "logs" / "model_seed1" / "events.out.tfevents.second").write_text("", encoding="utf-8")
query = scope["scalar_query"](str(root), {"planFile": "__unassigned__", "case": "logs/model_seed1", "tag": "loss", "logdir": "logs"})
assert "多个 event 文件" in query["warnings"][0]
scope["scalar_file_points"] = lambda path: {"unsupported": False, "mtime": 1, "points": {"loss": {1: 0.5}},
    "truncatedTags": {"loss"}, "offset": 12, "size": 20}
query = scope["scalar_query"](str(root), {"planFile": "__unassigned__", "case": "logs/model_seed1", "tag": "loss", "logdir": "logs"})
assert any("20000" in warning for warning in query["warnings"])
assert any("尚未完整读取" in warning for warning in query["warnings"])
(root / "events.out.tfevents.root").write_text("", encoding="utf-8")
root_catalog = scope["scalar_catalog"](str(root), ".")
assert any(row["case"] == "." for row in root_catalog["plans"][0]["cases"])
root_query = scope["scalar_query"](str(root), {"planFile": "__unassigned__", "case": ".", "tag": "loss", "logdir": "."})
assert root_query["series"][0]["points"] == [[1, 0.5]]
batch = scope["scalar_query"](str(root), {"groups": [{"planFile": "__unassigned__", "case": "logs/model_seed1"},
    {"planFile": "__unassigned__", "case": "logs/model_seed2"}], "tags": ["loss"], "logdir": "logs"})
assert len(batch["groups"]) == 2
for payload in ({"groups": [{}] * 21}, {"tags": ["tag-" + str(i) for i in range(33)]}):
    try:
        scope["scalar_query"](str(root), payload)
        raise AssertionError("an oversized selection must be reported")
    except ValueError:
        pass
new = root / "logs" / "new"
new.mkdir()
(new / "events.out.tfevents.fixture").write_text("", encoding="utf-8")
assert len(scope["scalar_catalog"](str(root), "logs")["plans"][0]["cases"]) == 5
deep = root / "logs" / "1" / "2" / "3" / "4" / "5" / "6" / "7"
deep.mkdir(parents=True)
(deep / "events.out.tfevents.fixture").write_text("", encoding="utf-8")
deep_catalog = scope["scalar_catalog"](str(root), "logs")
assert deep_catalog["truncated"] is False
assert any(row["case"] == "logs/1/2/3/4/5/6/7" for row in deep_catalog["plans"][0]["cases"])
with patch.object(os, "walk", side_effect=PermissionError("unreadable")):
    try:
        scope["scalar_catalog"](str(root), "logs")
        raise AssertionError("unreadable logs must not look empty")
    except PermissionError:
        pass
print("ok")
