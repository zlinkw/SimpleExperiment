"""Only extracted query functions; no server, research command or filesystem mutation."""
import ast, base64, builtins, errno, json, os, pathlib, posixpath, sys, types
source=pathlib.Path(sys.argv[1]).read_text(encoding="utf8").split("String.raw`",1)[1].rsplit("`",1)[0]
names={"task_result_query","task_declaration_query","task_declared_results","task_execution_inventory"}
nodes=[n for n in ast.parse(source).body if isinstance(n,ast.FunctionDef) and n.name in names]
assert len(nodes)==len(names),"lightweight result/declaration queries missing"
calls=[]
def forbidden(*args,**kwargs):raise AssertionError("no historical logs, source payload or repeated tmux query")
def manifest(root,job):
    calls.append(("manifest",job["outputDir"]))
    return dict(runId="command",status="completed",present=True,verified=True,artifactsComplete=True,identityMatches=True,job=dict(index=0,case="case",seed=42))
def logs(*args,**kwargs):
    calls.append(("logs",kwargs.get("terminal")))
    return dict(commandId="command",runId="command",state="clear",count=0,scanComplete=True)
q=dict(commandId="command",projectId="project",workerId="worker",outputDir="work/job",collectionResultCsv="tmp/job.csv",case="case",seed=42,experimentIndex=0)
ns=dict(os=os,json=json,base64=base64,now_iso=lambda:"now",task_safe_path=lambda root,path:path,
        task_manifest_observation=manifest,task_log_diagnostics=logs,task_inventory=forbidden,task_tmux=forbidden,task_memory_scheduler_capability=forbidden)
exec(compile(ast.Module(body=nodes,type_ignores=[]),"lightweight-queries","exec"),ns)
result=ns["task_result_query"]("/project",[q])
assert result["resultsOnly"] and result["queryComplete"] and result["tasks"][0]["observation"]["result"]["verified"]
assert "tmux" not in result["tasks"][0]["observation"] and "executionState" not in result["tasks"][0]
assert calls==[("manifest","work/job")],"artifact receipt must never wait for raw logs: "+str(calls)
assert result["metadataOnly"] and "runtimeDiagnostics" not in result["tasks"][0]["observation"]
calls.clear()
ns["task_log_diagnostics"]=forbidden
ns["task_inventory"]=lambda root,execution_only=False:[dict(q,tmuxPane="%1",tmuxWindowId="@1",tmuxSession="configured-gpu-0",dead=True,exitCode=0,phase="running",gpuId="0")]
ns["task_tmux"]=lambda args: calls.append(("tmux",args[0])) or ""
ns["task_observation_inventory"]=lambda root,**kwargs: ns["task_inventory"](root,execution_only=True)
ns["task_explicit_socket"]=lambda queries: None
def report(selected_socket=None, *, declaration_preflight=False):
    assert declaration_preflight and selected_socket is None
    return "/tmp/tmux-fixture/default"
def cleanup(root, *, declaration_preflight=False):
    assert declaration_preflight and root == "/project"
    calls.append(("tmux","list-panes"))
    return []
ns["task_report_socket"]=report
ns["task_cleanup_observations"]=cleanup
d=dict(index=0,case="case",seed=42,mode="train_test",output_dir="work/job",result_csv="tmp/job.csv")
result=ns["task_declaration_query"]("/project",[d])
assert "executionOnly" not in result and result["capabilities"]["declaredResultQuery"]==1
assert result["capabilities"]["idleGpuAdmission"] is True and result["capabilities"]["queuedJobRecall"] is True
assert result["declaredResults"][0]["completed"] and result["cleanupExecutors"]==[]
assert calls==[("tmux","list-panes"),("manifest","work/job")],calls
print("bounded result and launch declaration reads verified")

# Execute the actual declaration→inventory→socket/cleanup boundary, with no real
# open, flock, sleep, tmux or Worker. The stubbed declaration reader must never
# be called when the inventory is incomplete.
declaration_names = {"task_declaration_query", "task_execution_inventory", "task_observation_inventory",
                     "task_report_socket", "task_observation_sockets", "task_cleanup_observations", "task_explicit_socket"}
declaration_nodes = [n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name in declaration_names]
assert len(declaration_nodes) == len(declaration_names)
socket, other_socket = "/fixture/tmux/main", "/fixture/tmux/other"


def observation_fixture(locks=(), reads=(), opens=(), tmux_error=None):
    locks, reads, opens = list(locks), list(reads), list(opens)
    events, fds = [], set()

    def value(items, default=None):
        item = items.pop(0) if items else default
        if isinstance(item, BaseException):
            raise item
        return item

    def open_registry(registry, flags):
        assert registry.endswith("/.simple-cluster/worker-state/gpu-admission.lock") and flags == 1024
        events.append("open")
        value(opens)
        fd = len(events)
        fds.add(fd)
        return fd

    def flock(fd, flags):
        assert fd in fds and flags == 3
        events.append("flock")
        value(locks)

    def read_registry(fd):
        assert fd in fds
        events.append("read")
        return value(reads, [socket])

    def close(fd):
        events.append("close")
        fds.remove(fd)

    def sleep(delay):
        assert not fds
        events.append(delay)

    def tmux_report(args, **kwargs):
        assert not fds and args == ["tmux", "display-message", "-p", "#{socket_path}"]
        events.append("tmux-socket")
        if tmux_error:
            raise tmux_error
        return types.SimpleNamespace(returncode=0, stdout=socket + "\n", stderr="")

    def inventory(root, **kwargs):
        assert root == "/project" and kwargs["_socket"] in (socket, other_socket)
        events.append("task-panes")
        return []

    def cleanup_panes(args, **kwargs):
        assert args[0] == "list-panes" and kwargs["socket"] in (socket, other_socket)
        events.append("cleanup-panes")
        return ""

    def declarations(root, values, tasks):
        assert root == "/project" and values == [d] and not tasks
        events.append("artifacts")
        return [{"index": 0, "outputDir": "work/job", "exists": False, "completed": False}]

    fake_fcntl = types.SimpleNamespace(LOCK_SH=1, LOCK_NB=2, flock=flock)

    def fixture_import(name, *args, **kwargs):
        return fake_fcntl if name == "fcntl" else builtins.__import__(name, *args, **kwargs)

    scope = {
        "__builtins__": {**vars(builtins), "__import__": fixture_import},
        "os": types.SimpleNamespace(O_RDONLY=0, O_NOFOLLOW=1024, open=open_registry, close=close,
                                   path=types.SimpleNamespace(join=posixpath.join, expanduser=lambda _arg: "/fixture/home",
                                                              normpath=posixpath.normpath, isabs=posixpath.isabs, realpath=lambda path: path)),
        "time": types.SimpleNamespace(sleep=sleep),
        "subprocess": types.SimpleNamespace(run=tmux_report),
        "task_read_socket_registry": read_registry, "now_iso": lambda: "now",
        "task_inventory": inventory, "task_tmux": cleanup_panes, "task_declared_results": declarations,
    }
    exec(compile(ast.Module(body=declaration_nodes, type_ignores=[]), "fixture-declaration-inventory", "exec"), scope)

    def query(declaration=True):
        try:
            return scope["task_declaration_query"]("/project", [d]) if declaration else scope["task_execution_inventory"]("/project")
        finally:
            assert not fds

    return query, events


def busy(code=errno.EAGAIN):
    return BlockingIOError(code, "synthetic nonblocking contention")


def expect_failure(expected, query, events, text=None):
    try:
        query()
    except expected as exc:
        assert text is None or text in str(exc), exc
    else:
        raise AssertionError("incomplete inventory must not return success")
    assert "artifacts" not in events


# All five reads on the declaration-only path (initial, equality check, socket
# report, and cleanup's two reads) get just the single lock-step retries.
locks = [item for round_index in range(5) for item in (busy(errno.EAGAIN if round_index % 2 else errno.EWOULDBLOCK), None)]
query, events = observation_fixture(locks=locks)
value = query()
assert value["queryComplete"] and value["declarationOnly"] and value["socketPath"] == socket
assert value["declaredResults"][0]["exists"] is False
assert events.count("flock") == 10 and events.count("read") == 5 and events.count(0.025) == 5
assert events.count("task-panes") == events.count("cleanup-panes") == events.count("artifacts") == 1

for first_busy_at in range(5):
    query, events = observation_fixture(locks=[None] * first_busy_at + [busy(), busy(), busy()])
    expect_failure(RuntimeError, query, events, "TASK_DECLARATION_REGISTRY_BUSY")
    assert events.count("flock") == first_busy_at + 3 and events.count(0.025) == events.count(0.05) == 1

for settings, expected, locks in (
    ({"opens": [busy()]}, BlockingIOError, 0),
    ({"locks": [PermissionError(errno.EACCES, "denied")]}, PermissionError, 1),
    ({"locks": [busy(errno.EIO)]}, BlockingIOError, 1),
    ({"reads": [busy()]}, BlockingIOError, 1),
    ({"reads": [ValueError("bad registry")]}, ValueError, 1),
    ({"tmux_error": busy()}, BlockingIOError, 1),
):
    query, events = observation_fixture(**settings)
    expect_failure(expected, query, events)
    assert events.count("flock") == locks and not any(isinstance(event, float) for event in events)

for prefix in ([None], [None] * 4):
    query, events = observation_fixture(locks=prefix + [busy(), None],
                                        reads=[[socket]] * len(prefix) + [[socket, other_socket]])
    expect_failure(RuntimeError, query, events, "TASK_SOCKET_REGISTRY_CHANGED")

query, events = observation_fixture(locks=[busy()], opens=[None, FileNotFoundError(errno.ENOENT, "removed")])
expect_failure(RuntimeError, query, events, "TASK_SOCKET_REGISTRY_CHANGED")

query, events = observation_fixture(locks=[busy()])
expect_failure(BlockingIOError, lambda: query(declaration=False), events)
assert events.count("flock") == 1 and not any(isinstance(event, float) for event in events)
print("declaration-only flock contention stays bounded and fails closed")
