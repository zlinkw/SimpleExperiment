import datetime
import argparse
from collections import deque
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import re
from types import SimpleNamespace
from typing import Any

source = (Path(__file__).parents[2] / 'src/clusterSchedulerRuntime.legacy.ts').read_text(encoding='utf-8')
start = source.index('def probe_idle_gpus(')
end = source.index('\ndef idle_gpus(', start)
namespace = {'Any': Any, 're': re, 'now': lambda: 'fixture-time',
             'availability_age_seconds': lambda worker: 0,
             '_normalize_gpu_numeric_id': lambda value: str(value) if value is not None else '',
             'gpu_is_busy': lambda *args: True}
exec(source[start:end], namespace)
probe = namespace['probe_idle_gpus']
worker = {'id': 'w', 'name': 'test', 'gpuQuotaScheduling': 1, 'gpuJobsPerCard': 1,
          'gpuMinFreeMemoryGb': 5, 'gpuMaxConcurrentCards': 1,
          '_availability': {'updatedAt': 'fixture', 'gpus': [
              {'index': 0, 'memoryTotalMb': 24576, 'memoryUsedMb': 2752, 'utilizationPercent': 99},
              {'index': 2, 'memoryTotalMb': 24576, 'memoryUsedMb': 2752, 'utilizationPercent': 98}]}}
result = probe(worker, {})
assert '2' in result['idle_gpu_ids'], result
assert result['admissionEvidence'] == 'estimate_only', result
occupied = probe(worker, {'owned': {'worker_id': 'w', 'gpu_id': '2'}})
assert not occupied['idle_gpu_ids'], occupied
worker['gpuJobsPerCard'] = 3
over_cap = probe(worker, {'one': {'worker_id': 'w', 'gpu_id': '0'}, 'two': {'worker_id': 'w', 'gpu_id': '2'}})
assert not over_cap['idle_gpu_ids'], over_cap
worker['gpuJobsPerCard'] = 1
worker['_availability']['gpus'][1].pop('memoryTotalMb')
missing = probe(worker, {})
assert '2' not in missing['idle_gpu_ids'], missing
worker['_availability']['gpus'][1]['memoryTotalMb'] = 24576
worker['gpuCardOverrides'] = {'2': {'gpuMinFreeMemoryGb': 23}}
limited = probe(worker, {})
assert '2' not in limited['idle_gpu_ids'] and '0' in limited['idle_gpu_ids'], limited
worker['gpuCardOverrides'] = {'2': {'gpuJobsPerCard': 0}}
disabled = probe(worker, {})
assert '2' not in disabled['idle_gpu_ids'], disabled

# Exercise the actual preview loop with two slots on the selected card and a
# third task pinned elsewhere. No file, process or network operation is used.
worker.pop('gpuCardOverrides')
worker['gpuJobsPerCard'] = 2
jobs = [{'index': i, 'worker': 'w', 'gpu': gpu, 'name': f'job-{i}', 'output_dir': f'out-{i}'}
        for i, gpu in enumerate(('2', '2', '0'))]
class FakePath:
    def __init__(self, _): pass
    def read_text(self, encoding): return json.dumps([worker])
    @staticmethod
    def cwd(): return Path.cwd()
namespace.update(argparse=argparse, deque=deque, json=json, Path=FakePath,
    load_plan=lambda _: {'suite': 'fixture'}, declared_command_jobs=lambda *_: jobs,
    only_indices_for_args=lambda _: [], read_availability_cache=lambda *_: None,
    refresh_missing_worker_availability=lambda *_: None, ordered_workers_for_dispatch=lambda x: x)
start = source.index('def dry_run_plan_mode(')
end = source.index('\ndef ', start + 1)
exec(source[start:end], namespace)
buffer = io.StringIO()
with redirect_stdout(buffer):
    namespace['dry_run_plan_mode'](SimpleNamespace(plan='plan.yaml', workers_json='fixture',
        worker_status_ttl_seconds=180, availability_path='unused'))
result = json.loads(buffer.getvalue())
assert [row['gpuId'] for row in result['assignments']] == ['2', '2'], result
assert result['queuedExperimentIndexes'] == [2], result
assert result['admissionEvidence'] == 'estimate_only', result
