"""Isolated functions with in-memory evidence; no runtime entry point or research process."""
import copy
import contextlib
import hashlib
import io
import json
import pathlib
import sys
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "_helpers"))
from extractRuntimeFunctions import extract_runtime_functions
runtime = pathlib.Path(__file__).resolve().parents[2] / "dist/runtime"
agent = extract_runtime_functions(str(runtime / "cluster_agent.py"), [
    "verified_durable_execution_mode", "recover_train_only_completion", "task_queue_job", "execute_declared_command",
])
scheduler = extract_runtime_functions(str(runtime / "cluster_scheduler.py"), ["plan_execution_mode"])
resolved = []
for mode in ("train", "test", "train_test"):
    raw = ("mode: " + mode + "\r\n").encode("utf-8")
    fake_scheduler = SimpleNamespace(yaml=object(), load_plan=lambda _: {"mode": mode}, plan_execution_mode=scheduler.plan_execution_mode)
    with patch.object(agent, "safe_project_path", lambda *args: "virtual"), \
         patch.object(agent, "scalar_scheduler_module", lambda: fake_scheduler, create=True), \
         patch.object(pathlib.Path, "read_bytes", lambda _: raw):
        legacy = {"planFile": "plan.yaml", "planRevision": hashlib.sha256(raw).hexdigest(), "mode": "train_test"}
        assert agent.verified_durable_execution_mode("virtual", legacy) == mode
        assert agent.verified_durable_execution_mode("virtual", {**legacy, "mode": mode, "executionMode": mode}) == mode
        for bad in ({**legacy, "planRevision": "changed"}, {**legacy, "executionMode": "predict"},
                    {**legacy, "executionMode": "test" if mode == "train" else "train"}):
            try:
                agent.verified_durable_execution_mode("virtual", bad)
            except ValueError:
                pass
            else:
                raise AssertionError("unsafe Worker mode accepted")
        resolved.append(mode)
        manifest = {"run.py": "a" * 64}
        declared = "python run.py --mode " + mode
        command = dict(commandId="launch", planFile="plan.yaml", projectId="project", workerId="worker",
                       planRevision=legacy["planRevision"], codeManifest=manifest, codePaths=list(manifest),
                       codeFingerprint=agent.durable_code_manifest_digest(manifest), experimentIndex=0,
                       resultPathPolicy="declared", globalJobId="run:0", workflowId="run", planJobCount=1,
                       outputDir="work/job", workingDirectory=".", outputs=["work/job"], command=declared,
                       mode="obsolete", executionMode="obsolete", options={"mode": "obsolete"})
        with contextlib.ExitStack() as scope:
            for key in ("resolve_durable_code_sync_proof", "task_assert_output_available",
                        "task_assert_external_outputs_absent", "task_option", "task_write_declared_manifest"):
                scope.enter_context(patch.object(agent, key, return_value=None))
            scope.enter_context(patch.object(agent, "task_safe_path", lambda _, relative: relative))
            scope.enter_context(patch.object(agent, "task_inventory", return_value=[]))
            scope.enter_context(patch.object(agent, "formal_job_command_env", return_value={}))
            scope.enter_context(patch.object(agent, "job_shell_environment_prefix", return_value=""))
            scope.enter_context(patch.object(agent, "simple_conda_wrapped_args", lambda args, *a, **kw: args))
            scope.enter_context(patch.object(agent.os, "makedirs"))
            scope.enter_context(patch.dict(agent.os.environ, {"TMUX_PANE": "%1"}, clear=True))
            launch = scope.enter_context(patch.object(agent.subprocess, "run", return_value=SimpleNamespace(returncode=0)))
            job = agent.task_queue_job("virtual", "worker", command)
            assert job["lifecycleProtocol"] == 2 and job["command"] == declared
            assert not {"mode", "executionMode"}.intersection(job) and "mode" not in job["options"]
            assert agent.task_queue_job("virtual", "worker", command) == job
            for change, error in (({"workerId": "other"}, "TASK_OWNER_REQUIRED"),
                                  ({"globalJobId": "other:0"}, "TASK_GLOBAL_JOB_ID_MISMATCH"),
                                  ({"outputDir": "work/job/attempts/old"}, "HISTORICAL_ATTEMPT_READ_ONLY"),
                                  ({"command": " "}, "TASK_COMMAND_REQUIRED")):
                try:
                    agent.task_queue_job("virtual", "worker", {**command, **change})
                except ValueError as exc:
                    assert error in str(exc), str(exc)
                else:
                    raise AssertionError("unsafe declared task accepted")
            launch.assert_not_called()
            result = agent.execute_declared_command("virtual", job)
            assert result == {"commandId": "launch", "status": "completed", "exitCode": 0}
            launch.assert_called_once()
            assert declared in launch.call_args.args[0][-1] and "obsolete" not in launch.call_args.args[0][-1]

output = "work/job"
row = dict(projectId="project", workflowId="run", planFile="plans/train.yaml", planRevision="revision", codeFingerprint="code",
           experimentIndex=0, case="candidate", seed=42, attempt=1, outputDir=output, runKey="command", commandId="command",
           workerId="worker", status="failed", mode="train_test", stage="train_test", finishedAt="done", exitCode=1,
           error="ValueError: Validation-only tuning cannot access test patients; lock parameters in a separate PLAN first")
manifest = dict(selection_only=True, test_accessed=False, selection_metric="roc_auc", selection_candidate="c00", selection_dataset="pad",
                checkpoint_path=output + "/best_model.pth", checkpoint_manifest=output + "/checkpoint_manifest.json",
                config_snapshot=output + "/config_snapshot.yaml", metrics_summary=output + "/metrics_summary.csv")
final_config = {"seed": 42, "train": {"selection_only": True}, "paper": {"case": "candidate"},
                "tuning": {"candidate": "c00"}, "data": {"dataset": "pad"}}
files = {output + "/config.yaml": json.dumps(final_config).encode(), output + "/config_snapshot.yaml": b"# snapshot comment\n" + json.dumps(final_config).encode(),
         output + "/best_model.pth": b"checkpoint", output + "/checkpoint_manifest.json": b"checkpoint-index",
         output + "/artifact_manifest.json": b"manifest",
         output + "/stderr.log": b"Traceback (most recent call last):\nValueError: Validation-only tuning cannot access test patients; lock parameters in a separate PLAN first\n",
         output + "/metrics_summary.csv": b"split,eval_protocol,source,seed,case,metric,value\nval,p100_low,p100_validation_checkpoint,42,candidate,roc_auc,0.8\n"}

def recovery(change=None, confirm=False):
    data = {"jobs": [copy.deepcopy(row)]}
    snapshot = {"tasks": [copy.deepcopy(row)]}
    local_files, local_manifest = dict(files), dict(manifest)
    if change:
        change(data["jobs"][0], snapshot["tasks"][0], local_files, local_manifest)
    before = copy.deepcopy(local_files)
    writes = []
    agent.WORKER_TASK_FAILURE_CACHE.clear()
    def read_json(filename, default):
        if filename == "snapshot": return snapshot
        if filename.endswith("artifact_manifest.json"): return local_manifest
        if filename.endswith("checkpoint_manifest.json"):
            return {"checkpoint_path": manifest["checkpoint_path"], "size_bytes": len(files[output + "/best_model.pth"])}
        return default
    def append(_, task):
        snapshot["tasks"] = [task]
        writes.append("snapshot")
    def stat(filename, *args, **kwargs):
        if filename not in local_files:
            raise FileNotFoundError(filename)
        return SimpleNamespace(st_size=len(local_files[filename]), st_mtime_ns=1)
    def open_file(filename, mode="r", **kwargs):
        return io.BytesIO(local_files[filename]) if "b" in mode else io.StringIO(local_files[filename].decode("utf-8"))
    with patch.object(agent, "read_durable_plan_queue", lambda _: data), \
         patch.object(agent, "write_durable_plan_queue", lambda *args: writes.append("queue")), \
         patch.object(agent, "append_worker_task", append), \
         patch.object(agent, "path_for", lambda *args: "snapshot"), \
         patch.object(agent, "read_json", read_json), \
         patch.object(agent, "verified_durable_execution_mode", lambda *args: "train"), \
         patch.object(agent, "scalar_scheduler_module", lambda: SimpleNamespace(load_config=lambda name: json.loads(local_files[name].decode().splitlines()[-1])), create=True), \
         patch.object(agent, "safe_project_path", lambda _, relative: relative), \
         patch.object(agent, "sha256_file", lambda filename: hashlib.sha256(local_files[filename]).hexdigest()), \
         patch.object(agent.os.path, "isfile", lambda filename: filename in local_files), \
         patch.object(agent.os.path, "islink", lambda _: False), \
         patch.object(agent.os.path, "getsize", lambda filename: len(local_files[filename])), \
         patch.object(agent.os.path, "getmtime", lambda filename: 0 if filename.endswith(".pth") else 1), \
         patch.object(agent.os, "stat", stat), \
         patch("builtins.open", open_file):
        request = {**row, "commandId": "recovery-command", "targetCommandId": "command"}
        if not snapshot["tasks"][0].get("error") and not data["jobs"][0].get("error"):
            agent.WORKER_TASK_FAILURE_CACHE[(output + "/stderr.log", 1, len(local_files.get(output + "/stderr.log", b"")))] = "RuntimeError: stale cached failure"
        preview = agent.recover_train_only_completion("virtual", request, "worker")
        assert not writes and preview["preview"] and not preview["recovered"]
        if not snapshot["tasks"][0].get("error") and not data["jobs"][0].get("error"):
            assert preview["trainingRecovery"]["sha256"][output + "/stderr.log"] == hashlib.sha256(local_files[output + "/stderr.log"]).hexdigest()
        if confirm:
            if output + "/stderr.log" in preview["trainingRecovery"]["sha256"]:
                original_stderr = local_files[output + "/stderr.log"]
                local_files[output + "/stderr.log"] += b"\n"
                try:
                    agent.recover_train_only_completion("virtual", {**request, "confirm": True,
                        "evidenceSignature": preview["evidenceSignature"]}, "worker")
                except ValueError: pass
                else: raise AssertionError("changed failure evidence accepted after review")
                assert not writes
                local_files[output + "/stderr.log"] = original_stderr
            try:
                agent.recover_train_only_completion("virtual", {**request, "confirm": True, "evidenceSignature": "stale"}, "worker")
            except ValueError: pass
            else: raise AssertionError("stale review accepted")
            recovered = agent.recover_train_only_completion("virtual", {**request, "confirm": True,
                "evidenceSignature": preview["evidenceSignature"]}, "worker")
            assert recovered["recovered"] and data["jobs"][0]["status"] == "completed"
            assert data["jobs"][0]["originalExecution"]["exitCode"] == 1
            assert data["jobs"][0]["originalExecution"]["mode"] == "train_test"
            assert agent.recover_train_only_completion("virtual", request, "worker")["recovered"]
        assert local_files == before, "recovery must never modify result/config/checkpoint bytes"

recovery(confirm=True)
def clear_errors(r, t, f, m):
    r.pop("error", None)
    t.pop("error", None)

# Exit-code reconciliation stores no error string; the public task endpoint enriches it from this attempt's stderr.
recovery(clear_errors, confirm=True)
rejected = 0
for change in [lambda r,t,f,m: f.pop(output + "/best_model.pth"),
               lambda r,t,f,m: f.update({output + "/config_snapshot.yaml": json.dumps({**final_config, "seed": 43}).encode()}),
               lambda r,t,f,m: f.update({output + "/metrics_summary.csv": files[output + "/metrics_summary.csv"].replace(b"p100_validation_checkpoint", b"test.py")}),
               lambda r,t,f,m: f.update({output + "/metrics_summary.csv": files[output + "/metrics_summary.csv"].replace(b"val,", b"test,")}),
               lambda r,t,f,m: f.update({output + "/metrics_summary.csv": files[output + "/metrics_summary.csv"].replace(b"candidate,", b"other,")}),
               lambda r,t,f,m: f.update({output + "/metrics_summary.csv": files[output + "/metrics_summary.csv"].replace(b",42,", b",44,")}),
               lambda r,t,f,m: f.update({output + "/metrics_summary.csv": files[output + "/metrics_summary.csv"].replace(b"0.8", b"nan")}),
               lambda r,t,f,m: m.update(test_accessed=True), lambda r,t,f,m: r.update(status="running"),
               lambda r,t,f,m: (clear_errors(r,t,f,m), f.pop(output + "/stderr.log")),
               lambda r,t,f,m: (clear_errors(r,t,f,m), f.update({output + "/stderr.log": b"ValueError: project configuration is broken\n"})),
               lambda r,t,f,m: t.update(error="RuntimeError: CUDA out of memory"),
               lambda r,t,f,m: r.update(stopReason="manual_stop"),
               lambda r,t,f,m: t.update(workerId="foreign-worker")]:
    try: recovery(change)
    except ValueError: rejected += 1
    else: raise AssertionError("unsafe training recovery accepted")
print(json.dumps({"modes": resolved, "recovery": "verified", "rejected": rejected}))
