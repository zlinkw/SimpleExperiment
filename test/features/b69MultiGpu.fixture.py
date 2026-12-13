import ast
import json
import os
import pathlib
import re
import shlex
import sys
import types

root = pathlib.Path(sys.argv[1])

def extract(path, names):
    text = path.read_text(encoding="utf-8")
    if "String.raw`" in text:
        text = text.split("String.raw`", 1)[1].rsplit("`;", 1)[0]
    text = re.sub(r"(?m)^\$\{[A-Z_]+\}$", "", text)
    tree = ast.parse(text)
    selected = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names]
    assert {node.name for node in selected} == set(names)
    module = ast.fix_missing_locations(ast.Module(body=selected, type_ignores=[]))
    return compile(module, str(path), "exec")

old_path = root / "test/features/b69OldScheduler.fixture.py"
new_path = root / "src/runtime/TmuxTaskLifecycle.ts"
old, new = {}, {}
exec(extract(old_path, {"task_registered_inventory", "task_stop"}), old)
exec(extract(new_path, {"task_registered_inventory", "task_admission_gpu", "task_admission_gpu_group", "task_assert_group_peers_compatible"}), new)

rows = [{"dead": False, "phase": "group-v1-running", "gpuId": "0", "physicalGpuId": "GPU-A",
         "gpuIds": ["0", "1"], "physicalGpuIds": ["GPU-A", "GPU-B"]}]
for ns in (old, new):
    ns["task_inventory"] = lambda *args, **kwargs: list(rows)
assert new["task_registered_inventory"](["socket"])[0]["physicalGpuIds"] == ["GPU-A", "GPU-B"]
try:
    old["task_registered_inventory"](["socket"])
    raise AssertionError("old scheduler admitted during active group")
except ValueError as exc:
    assert str(exc) == "TASK_GPU_PHASE_UNKNOWN"
rows[0]["dead"] = True
assert old["task_registered_inventory"](["socket"])[0]["dead"]

new.update(gpu_row_id=lambda gpu: gpu["id"], gpu_row_busy=lambda gpu, *_: gpu.get("busy", False))
new["task_memory_info"] = lambda *_: None
gpus = [{"id": str(i), "uuid": "GPU-" + chr(65+i), "memoryTotalMb": 16000, "memoryUsedMb": 0} for i in range(3)]
job = {"gpuIds": ["0", "1"], "gpuUuids": ["GPU-A", "GPU-B"], "minGpuMemoryMb": 1000, "dispatchPolicy": "manual"}
assert new["task_admission_gpu_group"](job, gpus, {"1": 1}) is None
assert new["task_admission_gpu_group"](job, gpus, {}) == ["0", "1"]
assert new["task_admission_gpu"]({"gpuId": "2", "dispatchPolicy": "manual", "_exclusiveGpuIds": ["0", "1"]}, gpus, {"0": 1, "1": 1}) == "2"
assert new["task_admission_gpu"]({"gpuId": "1", "dispatchPolicy": "manual", "_exclusiveGpuIds": ["0", "1"]}, gpus, {"0": 1, "1": 1}) is None

new["re"] = re
new["json"] = json
endpoint = json.dumps({"protocol": 2, "multiGpuGroup": 1})
new["task_tmux"] = lambda *args, **kwargs: "prefix-sch-0123456789abcdef\tqueue\t0\t" + endpoint
new["task_assert_group_peers_compatible"](["socket"])
endpoint = json.dumps({"protocol": 2})
try:
    new["task_assert_group_peers_compatible"](["socket"])
    raise AssertionError("legacy scheduler accepted")
except ValueError as exc:
    assert str(exc) == "MULTI_GPU_DOMAIN_LEGACY_SCHEDULER"

# The old stop path observes and closes its exact task without using admission inventory.
own = {"commandId": "old", "projectId": "p", "workerId": "w", "socketPath": "s", "tmuxWindowId": "@1"}
alive = [own]
old.update(task_explicit_socket=lambda _: "s", task_related_sockets=lambda *_: ["s"],
    task_observation_inventory=lambda *a, **k: list(alive), task_legacy_inventory=lambda *a, **k: [],
    task_controller_sockets=lambda *a: ["s"], task_queue_rpc=lambda *a, **k: {"cancelled": True},
    task_inventory=lambda *a, **k: list(alive), task_tmux=lambda *a, **k: alive.clear())
result = old["task_stop"]("/project", {"targetCommandId": "old", "projectId": "p"}, "w")
assert result["status"] == "completed" and not alive

shell = {}
exec(extract(root / "src/runtime/TaskShellEnvironment.ts", {"task_shell_args"}), shell)
shell.update(os=types.SimpleNamespace(name="posix", path=os.path), shlex=shlex, TASK_SHELL_ENV_FIELDS=("CUDA_VISIBLE_DEVICES",))
env = {"SHELL": "/bin/sh", "TMUX_PANE": "%1", "SIMPLE_EXPERIMENT_TASK_LIFECYCLE": "2",
       "SIMPLE_EXPERIMENT_TASK_GPU_GROUP": "1", "CUDA_VISIBLE_DEVICES": "0,1"}
assert "@se_phase" not in shell["task_shell_args"](["/bin/sh", "-c", "true"], env, "/usr/bin/python3")[2]
body = shell["task_shell_args"](["/bin/sh", "-lc", "true"], env, "/usr/bin/python3", task_pane="%2")[2]
assert "set-option -w -t %2" in body
assert "CUDA_VISIBLE_DEVICES=0,1" in body and "@se_phase group-v1-running" in body
env.pop("SIMPLE_EXPERIMENT_TASK_GPU_GROUP")
assert "@se_phase running" in shell["task_shell_args"](["/bin/sh", "-lc", "true"], env, "/usr/bin/python3", task_pane="%2")[2]

agent = {}
exec(extract(root / "src/clusterAgentRuntime.legacy.ts", {"execute_declared_command"}), agent)
seen = []
fake_os = types.SimpleNamespace(path=os.path, environ={"TMUX_PANE": "%1"}, makedirs=lambda *a, **k: None)
agent.update(os=fake_os, shlex=shlex, task_safe_path=lambda root, name: root + "/" + name,
    resolve_durable_code_sync_proof=lambda *a: None, task_assert_output_available=lambda *a: None,
    task_assert_external_outputs_absent=lambda *a: None, worker_task_console_log=lambda _: "console.log",
    safe_project_path=lambda root, name: root + "/" + name, formal_job_command_env=lambda _: {"TMUX_PANE": "%1"},
    task_option=lambda *a: None, job_shell_environment_prefix=lambda env, args: seen.append(dict(env)) or "env",
    simple_conda_wrapped_args=lambda args, env, task_pane: shell["task_shell_args"](args, env, "/usr/bin/python3", task_pane=task_pane),
    subprocess=types.SimpleNamespace(run=lambda *a, **k: types.SimpleNamespace(returncode=1)))
command = {"commandId": "c", "projectId": "p", "workingDirectory": ".", "outputDir": "out",
           "command": "true", "gpuId": "0", "gpuIds": ["0", "1"]}
assert agent["execute_declared_command"]("/project", command)["status"] == "failed"
assert seen[-1]["CUDA_VISIBLE_DEVICES"] == "0,1" and seen[-1]["SIMPLE_EXPERIMENT_TASK_GPU_GROUP"] == "1"
command.pop("gpuIds")
agent["execute_declared_command"]("/project", command)
assert seen[-1]["CUDA_VISIBLE_DEVICES"] == "0" and "SIMPLE_EXPERIMENT_TASK_GPU_GROUP" not in seen[-1]
print(json.dumps({"ok": True}))
