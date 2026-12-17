import csv
import io
import math
import os
from pathlib import Path
import subprocess
from types import SimpleNamespace
from unittest.mock import patch

source = (Path(__file__).parents[2] / 'src/clusterAgentRuntime.legacy.ts').read_text(encoding='utf-8')
start = source.index('def collect_local_gpu():')
end = source.index('\ndef gpu_history_path(', start)
scope = dict(csv=csv, io=io, math=math, os=os, subprocess=subprocess, SYSTEM_GPU_PROCESSES=set(), now_iso=lambda: 'now')
exec(source[start:end], scope)

for power, expected in [('253.56', 253.56), ('0.00', 0.0), ('[N/A]', None)]:
    def run(args, **_kwargs):
        if args[0] != 'nvidia-smi': raise AssertionError(args)
        if args[1].startswith('--query-gpu='):
            assert 'power.draw' in args[1]
            return SimpleNamespace(returncode=0, stdout='0, uuid, card, 100, 24000, 97, 73, ' + power, stderr='')
        return SimpleNamespace(returncode=0, stdout='', stderr='')
    with patch.object(subprocess, 'run', run):
        rows, error = scope['collect_local_gpu']()
    assert not error and len(rows) == 1, (rows, error)
    assert rows[0].get('powerWatts') == expected, rows
    assert rows[0]['temperature'] == 73 and rows[0]['utilizationPercent'] == 97
