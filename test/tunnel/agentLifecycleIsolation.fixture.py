"""Run the transport controller with in-memory Linux files, sockets and tmux responses."""
import importlib.util
import errno
import io
import json
import posixpath
import stat
import sys
from pathlib import PurePosixPath
from types import SimpleNamespace

spec = importlib.util.spec_from_file_location("agent_lifecycle", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
params = json.load(sys.stdin)
root, state, install, sock = [params[key] for key in ("projectDir", "stateDir", "installDir", "isolatedTmuxSocket")]
owner = state + "/agent.owner.json"
lock = install + "/agent-control.lock"
session = dict(agentInstallDir=install, agentStateDir=state, agentVersion="fixture", startedAt="start")
health = dict(session, mode=params["mode"], runtimeVersion=session["agentVersion"], projectRoot=root)
files = {
    state + "/agent.session.json": json.dumps(session).encode(),
    state + "/worker_availability.json": json.dumps({"workers": [{"workerId": params["workerId"]}]}).encode(),
    state + "/worker_task_snapshot.json": b'{"tasks":[{"commandId":"retained","status":"queued"}]}',
    install + "/simple_cluster/runtime/cluster_agent.py": b"agent",
    install + "/simple_cluster/runtime/cluster_scheduler.py": b"scheduler",
}
initial = files.copy()
# The fake filesystem uses Linux inode types even on Windows.
if not stat.S_ISSOCK(0o140000):
    sys.modules["stat"] = SimpleNamespace(S_ISSOCK=lambda mode: mode & 0o170000 == 0o140000)
socket_info = SimpleNamespace(st_dev=1, st_ino=2, st_mode=0o140600, st_uid=5, st_nlink=1)
mounts, links, calls, writes = [], set(), [], []
pane = ["51", params["tmuxSession"], "@3", params["tmuxWindow"], "%8", root, sock]
live = True
residual = False
tcp_live = False


class Path(PurePosixPath):
    def is_symlink(self):
        return str(self) in links

    def resolve(self, strict=True):
        return self

    def glob(self, pattern):
        assert str(self) == state and pattern == "worker_commands_*.jsonl"
        return []


def lstat(path):
    assert path == sock
    if not live and not residual:
        raise FileNotFoundError(path)
    return socket_info


def read(path, mode="r", **kwargs):
    if path == "/proc/self/mountinfo":
        return io.StringIO("".join("1 2 3 4 " + name + " 6\n" for name in mounts))
    assert mode == "rb"
    return io.BytesIO(files[path])


def create(path, flags, mode):
    assert path in (lock, owner) and mode == 0o600 and flags & m.os.O_NOFOLLOW
    if path == lock and not flags & m.os.O_CREAT:
        assert lock in files
    if path == owner:
        assert not live and path not in files and flags & m.os.O_EXCL
    writes.append(path)
    return path


class Handle(io.StringIO):
    def fileno(self):
        return self.path

    def close(self):
        if not self.closed:
            files[self.path] = self.getvalue().encode()
        super().close()


def handle(path, mode, **kwargs):
    h = Handle()
    h.path = path
    return h


def tmux(args, **kwargs):
    global live
    assert live and args[:3] == ["tmux", "-S", sock] and "TMUX" not in kwargs["env"]
    calls.append(args[3:])
    if args[3] == "list-panes":
        assert args[4:6] == ["-a", "-F"]
        return SimpleNamespace(returncode=0, stdout="\t".join(pane) + "\n")
    assert args[3:] == ["kill-window", "-t", "@3"]
    live = False
    return SimpleNamespace(returncode=0, stdout="")


def opener(proxy, no_redirect):
    assert isinstance(no_redirect, m.urllib.request.HTTPRedirectHandler)
    rejected("AGENT_HEALTH_INVALID", lambda: no_redirect.redirect_request(None))
    def request(req, timeout):
        assert req.full_url == "http://127.0.0.1:24000/api/health"
        return io.BytesIO(json.dumps(health if live else {}).encode())
    return SimpleNamespace(open=request)


def rejected(code, fn):
    try:
        fn()
    except m.AgentLifecycleError as exc:
        assert exc.code == code, exc
    else:
        raise AssertionError("missing rejection: " + code)


class Probe:
    def __init__(self, family, kind):
        self.family = family
        assert kind == 1

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def settimeout(self, value):
        assert value > 0

    def connect_ex(self, endpoint):
        assert endpoint == (sock if self.family == 2 else (params["host"], params["port"]))
        return 0 if live or (tcp_live and self.family != 2) else errno.ECONNREFUSED


m.socket = SimpleNamespace(AF_INET=1, AF_UNIX=2, SOCK_STREAM=1, socket=Probe)
m.os = SimpleNamespace(
    environ={"TMUX": "other"}, getuid=lambda: 5, listdir=lambda path: list(files),
    path=SimpleNamespace(join=posixpath.join, basename=posixpath.basename, dirname=posixpath.dirname,
                         isdir=lambda path: path in (root, state, install, posixpath.dirname(sock)),
                         exists=files.__contains__, isfile=files.__contains__, islink=links.__contains__,
                         lexists=lambda p: (live or residual) if p == sock else p in files, samestat=posixpath.samestat,
                         expanduser=lambda p: "/home/user"),
    lstat=lstat, stat=lambda p: SimpleNamespace(st_dev=1, st_ino=3, st_mode=0o700, st_uid=5,
                                                st_size=len(files.get(p, b"")), st_nlink=1),
    O_RDWR=1, O_WRONLY=2, O_NOFOLLOW=4, O_EXCL=8, O_CREAT=16, open=create, fdopen=handle, fsync=lambda fd: None)
m.pathlib = SimpleNamespace(Path=Path)
m.open, m.lifecycle_machine = read, lambda: "machine"
m.subprocess = SimpleNamespace(run=tmux)
m.urllib.request.build_opener = opener
sys.modules["fcntl"] = SimpleNamespace(LOCK_EX=1, LOCK_NB=2, flock=lambda *a: None)

inspect = lambda: m.lifecycle_control(params)["evidence"]["migration"]
for field, value in (("stateDir", "/outside"), ("installDir", "/project2"), ("isolatedTmuxSocket", "/tmp/default")):
    rejected("AGENT_PATH_INVALID", lambda: m.lifecycle_control(dict(params, **{field: value})))
links.add(posixpath.dirname(sock))
rejected("AGENT_PATH_LINK", inspect)
links.clear()
mounts.append(install + "/simple_cluster")
rejected("AGENT_PATH_INVALID", inspect)
mounts.clear()
socket_info.st_mode = 0o100600
assert inspect()["blocked"] == "AGENT_TMUX_SOCKET_INVALID"
socket_info.st_mode = 0o140600
socket_info.st_uid = 6
assert inspect()["blocked"] == "AGENT_TMUX_SOCKET_INVALID"
socket_info.st_uid = 5
assert not calls and not writes
original_pane = pane.copy()
for index, value in ((1, "other-agent"), (3, "research"), (5, "/elsewhere"), (6, "/tmp/default")):
    pane[index] = value
    assert inspect()["blocked"] == "AGENT_TMUX_WINDOW_CHANGED"
    pane[:] = original_pane
pane[-1] += "\n" + "\t".join(original_pane)
assert inspect()["blocked"] == "AGENT_TMUX_WINDOW_AMBIGUOUS"
pane[:] = original_pane
health["runtimeVersion"] = "other"
assert inspect()["blocked"] == "AGENT_LEGACY_HEALTH_CONFLICT"
health["runtimeVersion"] = session["agentVersion"]
scheduler = install + "/simple_cluster/runtime/cluster_scheduler.py"
files.pop(scheduler)
assert inspect()["blocked"] == "AGENT_RUNTIME_PROOF_REQUIRED"
files[scheduler] = initial[scheduler]
proof = inspect()
assert proof["activeTasks"] == ["retained"] and files == initial and not writes
migrate = dict(params, action="migrate", migrationDigest=proof["digest"])
socket_info.st_ino += 1
rejected("AGENT_MIGRATION_CONFIRM_REQUIRED", lambda: m.lifecycle_control(migrate))
socket_info.st_ino -= 1
pane[4] = "%9"
rejected("AGENT_MIGRATION_CONFIRM_REQUIRED", lambda: m.lifecycle_control(migrate))
pane[:] = original_pane
assert not writes and live
result = m.lifecycle_control(migrate)
assert result["status"] == "migrated" and result["closedTmuxWindow"] == proof["tmuxWindow"]
assert writes == [lock, owner] and json.loads(files[owner])["isolatedTmuxSocket"] == sock
assert all(files[p] == old for p, old in initial.items())
assert [cmd for cmd in calls if cmd[0] != "list-panes"] == [["kill-window", "-t", "@3"]]
assert m.lifecycle_control(params)["status"] == "absent"
regular = {key: value for key, value in params.items() if key != "isolatedTmuxSocket"}
rejected("AGENT_STATE_OWNER_CONFLICT", lambda: m.lifecycle_control(regular))

# tmux 3.0a may leave a refused Unix socket after the only window exits.
files.pop(owner)
live = residual = True
calls.clear()
result = m.lifecycle_control(migrate)
assert result["status"] == "migrated" and m.lifecycle_control(params)["status"] == "absent"
assert [cmd for cmd in calls if cmd[0] != "list-panes"] == [["kill-window", "-t", "@3"]]

# Finishing a previously closed service must never issue another tmux command.
files.pop(owner)
calls.clear()
writes.clear()
resume = dict(migrate, isolatedClosedWindow=proof["tmuxWindow"])
check = dict(resume, action="inspect")
assert m.lifecycle_control(check)["evidence"]["migration"]["digest"] == proof["digest"]
assert m.lifecycle_control(dict(check, migrationDigest="a" * 64))["evidence"]["migration"]["blocked"] == "AGENT_MIGRATION_CONFIRM_REQUIRED"
live = True
rejected("AGENT_TMUX_STOP_UNCONFIRMED", lambda: m.lifecycle_control(resume))
live = False
tcp_live = True
rejected("AGENT_TMUX_STOP_UNCONFIRMED", lambda: m.lifecycle_control(resume))
tcp_live = False
socket_info.st_ino += 1
rejected("AGENT_TMUX_WINDOW_CHANGED", lambda: m.lifecycle_control(resume))
socket_info.st_ino -= 1
rejected("AGENT_MIGRATION_CONFIRM_REQUIRED", lambda: m.lifecycle_control(dict(resume, migrationDigest="f" * 64)))
files[scheduler] = b"changed"
rejected("AGENT_MIGRATION_CONFIRM_REQUIRED", lambda: m.lifecycle_control(resume))
files[scheduler] = initial[scheduler]
assert not calls and not writes
assert m.lifecycle_control(resume)["resumedAfterClose"]
assert not calls and writes == [lock, owner] and all(files[p] == old for p, old in initial.items())
print("ok")
