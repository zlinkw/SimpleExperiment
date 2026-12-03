import itertools
import json
import pathlib
import re
import sys

source = (pathlib.Path(__file__).resolve().parents[2] / "src/clusterSchedulerRuntime.legacy.ts").read_text(encoding="utf-8")
scope = {"Path": pathlib.Path, "itertools": itertools, "re": re}
for name in ("safe_project_relative_path", "declared_command_jobs"):
    start = source.index("def " + name + "(")
    end = source.index("\n\ndef ", start)
    exec(compile("from __future__ import annotations\n" + source[start:end], name, "exec"), scope)

plan = {"plan_id": "p1", "name": "case", "command": "python train.py --seed {matrix.seed} --weights weights/{matrix.weight}.pt",
        "output_dir": "work/{matrix.seed}-{matrix.weight}", "matrix": {"seed": [0, 1], "weight": ["w0", "w1"]}, "worker": "worker"}
print(json.dumps(scope["declared_command_jobs"](plan, pathlib.Path(sys.argv[1])), ensure_ascii=False))
