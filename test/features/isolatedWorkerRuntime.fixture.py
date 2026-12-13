"""Only selected Agent functions. No real tmux, account, registry, or task process."""
import ast
import base64
import hashlib
import io
import json
import pathlib
import posixpath
import re
import shlex
import stat
import sys
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import Mock

source = pathlib.Path(__file__).resolve().parents[2] / "dist" / "runtime" / "cluster_agent.py"
names = {"task_configure_isolation", "task_isolated_child_env", "task_isolated_pane", "task_isolated_gpu_session",
         "task_gpu_admission_lock", "task_related_sockets", "task_observation_sockets", "task_live_transfer_ranges",
         "task_queue_command", "task_queue_accept", "task_queue_endpoint", "gpu_collector_command", "gpu_collector_session",
         "fixed_gpu_window_name", "_normalize_gpu_id_for_window", "project_state_namespace", "execute_declared_command",
         "simple_runtime_env", "simple_runtime_python", "simple_conda_env_name"}
nodes = [node for node in ast.parse(source.read_text(encoding="utf-8")).body
         if isinstance(node, ast.FunctionDef) and node.name in names]
assert names == {node.name for node in nodes}
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(source), "exec"))

root = "/sandbox/project"
install = root + "/.simple-agent"
state = root + "/.simple-agent-state"
__file__ = install + "/simple_cluster/runtime/cluster_agent.py"
socket = "/tmp/tmux-101/default"
registry = "/account/.simple-cluster/worker-state/gpu-admission.lock"
scope = "SIMPLE_EXPERIMENT_ISOLATED_PROJECT"
env = {scope: root, "HOME": state + "/home", "TMPDIR": state + "/tmp", "TMUX": socket + ",52,1",
       "TMUX_PANE": "%11", "PATH": "/usr/bin:/bin", "SIMPLE_EXPERIMENT_AGENT_INSTALL_DIR": install,
       "SIMPLE_EXPERIMENT_WORKER_STATE_DIR": root + "/.simple-worker-state",
       "SIMPLE_EXPERIMENT_AGENT_TOKEN": "never-forward", "BASH_ENV": "/account/init", "ENV": "/account/env"}
sys.modules["pwd"] = SimpleNamespace(getpwuid=lambda uid: SimpleNamespace(pw_dir="/account"))
sys.modules["fcntl"] = SimpleNamespace(flock=lambda *_: None, LOCK_NB=1, LOCK_SH=2, LOCK_EX=4)
directory = SimpleNamespace(st_mode=stat.S_IFDIR | 0o700, st_uid=101)
lock = SimpleNamespace(st_mode=stat.S_IFREG | 0o600, st_uid=101, st_nlink=1, st_dev=51, st_ino=19)
mounts = "1 0 8:1 / / rw - ext4 /dev/mock rw\n"
link = None
observed = []


def lstat(path):
    if path.endswith("/transfer-admission"):
        observed.append(path)
        raise FileNotFoundError()
    return lock if path == registry else directory


def open(path, **kwargs):
    assert path == "/proc/self/mountinfo"
    return io.StringIO(mounts)


path = Mock(wraps=posixpath)
path.realpath = lambda name: "/outside" if link == name else name
path.lexists = lambda _: True
os = SimpleNamespace(path=path, sep="/", getuid=lambda: 101, environ=env, lstat=lstat, umask=lambda _: None,
                     O_RDONLY=0, O_RDWR=2, O_NOFOLLOW=4, O_CREAT=8, close=lambda _: None,
                     fstat=lambda _: lock, makedirs=lambda name, **_: observed.append(name))
os.open = lambda name, flags, *args: observed.append((name, flags)) or 10
AGENT_STATE_DIR = state + "/projects/" + project_state_namespace(root)
env["SIMPLE_EXPERIMENT_AGENT_STATE_DIR"] = AGENT_STATE_DIR
agent_dir = lambda _: AGENT_STATE_DIR
task_tmux = lambda args: socket
task_read_socket_registry = lambda _: [socket]
task_read_socket_entries = lambda _: []
subprocess = SimpleNamespace(run=lambda *a, **k: SimpleNamespace(returncode=0, stdout=socket))


def rejects(call, code):
    try:
        call()
    except (ValueError, RuntimeError, OSError) as exc:
        assert code in str(exc), exc
    else:
        raise AssertionError(code)


def configure():
    task_configure_isolation(root, AGENT_STATE_DIR)


for key in (scope, "HOME", "TMPDIR", "SIMPLE_EXPERIMENT_WORKER_STATE_DIR", "SIMPLE_EXPERIMENT_AGENT_STATE_DIR"):
    original, env[key] = env[key], "/outside"
    rejects(configure, "TASK_ISOLATED_")
    env[key] = original
rejects(lambda: task_configure_isolation(root, "/outside"), "TASK_ISOLATED_PATH_INVALID")
link = env["HOME"]
rejects(configure, "TASK_ISOLATED_PATH_INVALID")
link = None
mounts += "2 1 8:1 / " + env["TMPDIR"] + " rw - ext4 /dev/mock rw\n"
rejects(configure, "TASK_ISOLATED_MOUNT_INVALID")
mounts = mounts.splitlines()[0]
directory.st_uid = 102
rejects(configure, "TASK_ISOLATED_DIRECTORY_INVALID")
directory.st_uid = 101
directory.st_mode = stat.S_IFDIR | 0o755
rejects(configure, "TASK_ISOLATED_DIRECTORY_INVALID")
directory.st_mode = stat.S_IFDIR | 0o700
lock.st_nlink = 2
rejects(configure, "TASK_ISOLATED_ADMISSION_INVALID")
lock.st_nlink = 1
assert not observed
configure()
assert "BASH_ENV" not in env and "ENV" not in env
assert task_observation_sockets() == ([socket], socket)
assert task_related_sockets(root, "worker", socket) == [socket]
with task_gpu_admission_lock() as pair:
    assert pair == (socket, [socket])
assert task_live_transfer_ranges() == []
assert observed == [(registry, 4), (registry, 4), (registry, 6), posixpath.dirname(registry) + "/transfer-admission"]
os.fstat = lambda _: SimpleNamespace(st_dev=51, st_ino=20, st_nlink=1)
rejects(lambda: task_gpu_admission_lock().__enter__(), "TASK_ISOLATED_ADMISSION_CHANGED")

remote_resource_prefix = lambda: "simple"
gpu = fixed_gpu_window_name(None, "0")
collector = gpu_collector_session("worker", root)
env[scope] = "/sandbox/second"
assert gpu != fixed_gpu_window_name(None, "0")
assert collector != gpu_collector_session("worker", env[scope])
rejects(lambda: task_queue_command(root, "worker"), "TASK_ISOLATED_PROJECT_INVALID")
env.pop(scope)
assert fixed_gpu_window_name(None, "0") == "simple-gpu-0"
assert gpu_collector_session("worker", root) == gpu_collector_session("worker", "/another")
env[scope] = root
rejects(lambda: simple_runtime_python({scope: root, "SIMPLE_EXPERIMENT_CONDA_ENV": "/outside"}), "TASK_ISOLATED_CONDA_UNSUPPORTED")
task_queue_session = lambda *_: "queue"
endpoint = {"root": root, "workerId": "worker"}
task_tmux = lambda args: json.dumps(endpoint)
rejects(lambda: task_queue_endpoint(root, "worker"), "SCHEDULER_ISOLATION_MISMATCH")
endpoint["isolatedProject"] = root
assert task_queue_endpoint(root, "worker") == endpoint


def check_launch(argv, expected):
    assert argv[:6] == ["/usr/bin/env", "-u", "BASH_ENV", "-u", "ENV", "/bin/sh"]
    assert argv[6] == "-c"
    words = shlex.split(argv[7])
    assert words[:5] == ["exec", "/usr/bin/env", "-i", "TMUX=$TMUX", "TMUX_PANE=$TMUX_PANE"]
    assert expected in words and "-lc" not in words and "never-forward" not in argv[7]
    for key in ("HOME", "TMPDIR", "TEMP", "TMP", scope, "SIMPLE_EXPERIMENT_WORKER_STATE_DIR"):
        assert key + "=" + env[key] in words


check_launch(task_queue_command(root, "worker"), "task-queue")
launch = gpu_collector_command("worker", root)
assert launch[:2] == ["-c", root]
check_launch(launch[2:], "gpu-collector")
commands = []


def task_tmux(args):
    commands.append(args)
    return {"display-message": "$5", "new-window": "%6", "show-options": root}.get(args[0], "")


task_option = task_write_job = lambda *args: None
job = {"planFile": "plan", "commandId": "cmd", "projectId": "project"}
task_queue_accept(root, "worker", {}, "%5", prepared=job)
check_launch(commands[1][commands[1].index("--") + 1:], "task-runner")
commands.clear()
def session_probe(argv, **kwargs):
    assert argv == ["tmux", "has-session", "-t", "=" + gpu + ":"]
    return SimpleNamespace(returncode=1)


subprocess.run = session_probe
task_isolated_gpu_session(root, gpu)
check_launch(commands[0][commands[0].index("/usr/bin/env"):], "--noprofile")
assert "--norc" in commands[0][-1]
assert commands[1:] == [
    ["set-option", "-t", "=" + gpu + ":", "@se_isolated_root", root],
    ["show-options", "-v", "-t", "=" + gpu + ":", "@se_isolated_root"],
]
subprocess.run = lambda *a, **k: SimpleNamespace(returncode=0)
commands.clear()
task_isolated_gpu_session(root, gpu)
assert commands == [["show-options", "-v", "-t", "=" + gpu + ":", "@se_isolated_root"]]
task_tmux = lambda args: "/another"
rejects(lambda: task_isolated_gpu_session(root, gpu), "TASK_ISOLATED_GPU_SESSION_INVALID")

task_safe_path = safe_project_path = posixpath.join
worker_task_console_log = lambda _: "logs/output.log"
resolve_durable_code_sync_proof = task_assert_output_available = task_assert_external_outputs_absent = lambda *_: None
formal_job_command_env = lambda _: {}
job_shell_environment_prefix = lambda *_: ""
simple_conda_wrapped_args = lambda args, *_a, **_k: args
subprocess.run = lambda *args, **kwargs: observed.append(kwargs["env"]) or SimpleNamespace(returncode=9)
result = execute_declared_command(root, dict(job, workingDirectory=".", outputDir="out", command="true"))
assert result["exitCode"] == 9
child = observed[-1]
assert all(child[key] == env[key] for key in ("HOME", "TMPDIR", "TEMP", "TMP", scope, "SIMPLE_EXPERIMENT_WORKER_STATE_DIR"))
assert "SIMPLE_EXPERIMENT_AGENT_TOKEN" not in child and "BASH_ENV" not in child
