import ast
import contextlib
import hashlib
import json
import re
import sys
import types

source = open(sys.argv[1], encoding="utf-8").read()
tree = ast.parse(source)
names = {"lifecycle_contract", "lifecycle_check_owner", "lifecycle_close_tmux", "lifecycle_control", "lifecycle_inspect", "lifecycle_health", "lifecycle_window_evidence"}
functions = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names]
assert len(functions) == len(names)

class Clock:
    def monotonic(self): return 1
    def sleep(self, _seconds): seen.append(("wait",))

class FakeOS:
    environ = {}
    O_RDWR = 1
    O_CREAT = 2
    O_NOFOLLOW = 4
    path = types.SimpleNamespace(join=lambda *parts: "/".join(parts), basename=lambda value: value.rsplit("/", 1)[-1])
    def getuid(self): return 1
    def makedirs(self, *_args, **_kwargs): pass
    def open(self, *_args): return 7
    def fdopen(self, *_args, **_kwargs): return contextlib.nullcontext(types.SimpleNamespace(fileno=lambda: 7))

fake_fcntl = types.SimpleNamespace(LOCK_EX=1, LOCK_NB=2, flock=lambda *_args: None)
sys.modules["fcntl"] = fake_fcntl
class AgentLifecycleError(Exception):
    def __init__(self, code, detail=""):
        self.code = code
        super().__init__(str(detail))
expected = {"windowId": "@12", "windowName": "agent-project", "session": "worker-agent"}
seen, windows, id_lists = [], [expected, expected], ["@12\n@99", "@99"]
def window(_params, legacy=False):
    seen.append(("window", legacy))
    return windows.pop(0)
def tmux(args, allow_absent=False):
    seen.append(("tmux", args))
    return id_lists.pop(0) if allow_absent else ""
def forbidden(*_args, **_kwargs): raise AssertionError("stop must not depend on HTTP or inspection")
contract = {"installDir": "/fake", "stateDir": "/fake/state", "projectDir": "/project", "host": "localhost", "port": 22, "tokenConfigured": True}
owner = {**contract, "host": "other", "port": 23, "tokenConfigured": False}
namespace = {"time": Clock(), "os": FakeOS(), "hashlib": hashlib, "re": re, "json": json,
             "lifecycle_canonical": lambda value, **_kwargs: value, "lifecycle_machine": lambda: "fixture",
             "lifecycle_json": lambda p: {**owner, "tmuxVerified": True, "tmuxWindow": expected} if p.endswith("agent.process.json") else owner,
             "AgentLifecycleError": AgentLifecycleError, "lifecycle_tmux_window": window, "lifecycle_tmux_exact": window,
             "lifecycle_tmux_run": tmux, "lifecycle_tmux_config": lambda _p: {"window": "agent-project"},
             "lifecycle_health": forbidden, "lifecycle_inspect": forbidden}
exec(compile(ast.Module(body=functions, type_ignores=[]), "agent-stop-extracted", "exec"), namespace)
health = namespace["lifecycle_health"]
urls = []
request = types.SimpleNamespace(Request=lambda url, **_kwargs: urls.append(url) or url,
    ProxyHandler=lambda _value: None,
    build_opener=lambda _proxy: types.SimpleNamespace(open=lambda *_args, **_kwargs: types.SimpleNamespace(read=lambda _limit: b'{}')))
namespace["urllib"] = types.SimpleNamespace(request=request)
for host in ("worker.internal", "10.2.3.4", "0.0.0.0", "::"):
    health({"host": host, "port": 24000})
assert urls == ["http://worker.internal:24000/api/health", "http://10.2.3.4:24000/api/health",
                "http://127.0.0.1:24000/api/health", "http://[::1]:24000/api/health"]
namespace["lifecycle_health"] = forbidden
resolve_contract = namespace["lifecycle_contract"]
params = {"projectDir": "/project", "installDir": "/agent", "mode": "worker_telemetry", "workerId": "w", "port": 24000}
for host in ("worker.internal", "10.2.3.4", "0.0.0.0", "[::1]"):
    assert resolve_contract({**params, "host": host})["host"] == host.strip("[]")
for host in ("host/path", "name:123", "bad host"):
    try:
        resolve_contract({**params, "host": host})
        raise AssertionError("invalid host accepted")
    except AgentLifecycleError as error:
        assert error.code == "AGENT_BIND_INVALID"
namespace["lifecycle_contract"] = lambda _p: contract
inspect = namespace["lifecycle_inspect"]
namespace["lifecycle_inspect"] = forbidden
namespace["lifecycle_check_owner"](contract)
result = namespace["lifecycle_control"]({"action": "stop"})
assert result["status"] == "stopped" and result["closedTmuxWindow"] == expected
assert ("tmux", ["kill-window", "-t", "@12"]) in seen and ("wait",) in seen and not windows and not id_lists
windows.append({})
assert namespace["lifecycle_control"]({"action": "stop"})["closedTmuxWindow"] == {}
owner["projectDir"] = "/foreign"
try:
    namespace["lifecycle_control"]({"action": "stop"})
    raise AssertionError("foreign project must not be stopped")
except AgentLifecycleError:
    pass
owner.update(contract)
namespace["lifecycle_files"] = lambda *_args: {}
namespace["lifecycle_health"] = lambda *_args: {"agentIdentity": {"projectDir": "/foreign"}}
windows.append({})
try:
    inspect({})
    raise AssertionError("foreign endpoint must be reported")
except AgentLifecycleError as error:
    assert error.code == "AGENT_ENDPOINT_IN_USE"
print("ok")
