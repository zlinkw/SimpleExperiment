import base64
import json
import os
import re
from pathlib import Path

source = (Path(__file__).parents[2] / "src/runtime/TmuxTaskLifecycle.ts").read_text(encoding="utf-8")
body = source.split("def task_inventory(", 1)[1].split("\ndef task_read_socket_entries(", 1)[0]
code = "def task_inventory(" + body
job = {"root": "/project", "pane": "%1", "lifecycleProtocol": 2, "commandId": "cmd", "workerId": "a", "projectId": "p"}
encoded = base64.urlsafe_b64encode(json.dumps(job).encode()).decode()
def inventory(dead, value):
    def task_tmux(args, **kwargs):
        assert "#{pane_dead_time}" in args[-1]
        return "\t".join(["%1", "@1", "session", dead, "0", encoded, "running", "0", "", "", "", "", value])
    scope = {"task_tmux": task_tmux, "json": json, "base64": base64, "os": os, "re": re}
    exec(code, scope)
    return scope["task_inventory"](None, execution_only=True, _settle_exit=False)
rows = inventory("1", "1735689600")
assert rows[0]["deadTime"] == 1735689600
assert "deadTime" not in inventory("1", "")[0]
assert "deadTime" not in inventory("0", "1735689600")[0]
print("pane completion time fixture passed")
