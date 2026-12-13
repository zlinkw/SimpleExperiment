import ast
import hashlib
import json
import os
from pathlib import Path
import tempfile
import types

root = Path(__file__).resolve().parents[2]
agent = (root / 'src/clusterAgentRuntime.legacy.ts').read_text(encoding='utf-8')
start = agent.index('def task_manual_shell_capable(')
end = agent.index('\ndef staged_job_preflight_capable(', start)
fixture = Path(tempfile.mkdtemp(prefix='g007-capability-'))
scheduler = fixture / 'cluster_scheduler.py'
report = {'status': 'absent'}
scope = {'os': os, 'cluster_scheduler_path': lambda _: str(scheduler),
         'task_shell_environment_capable': lambda _: True, 'task_runtime_files_match_disk': lambda _: True,
         'task_scheduler_runtime_report': lambda *_: report}
exec(compile(agent[start:end], 'capability', 'exec'), scope)
capable = scope['task_manual_shell_capable']
scheduler.write_text('TASK_MANUAL_SHELL_PROTOCOL = 1\n', encoding='utf-8')
assert capable(str(fixture))
report.update(status='current', taskManualShell=0)
assert not capable(str(fixture))
report['taskManualShell'] = 1
assert capable(str(fixture))
scope['task_runtime_files_match_disk'] = lambda _: False
assert not capable(str(fixture))
scope['task_runtime_files_match_disk'] = lambda _: True
scheduler.write_text('TASK_SHELL_ENVIRONMENT_PROTOCOL = 1\n', encoding='utf-8')
assert not capable(str(fixture))
report['status'] = 'unknown'
scheduler.write_text('TASK_MANUAL_SHELL_PROTOCOL = 1\n', encoding='utf-8')
assert not capable(str(fixture))

source = (root / 'src/runtime/TmuxTaskLifecycle.ts').read_text(encoding='utf-8')
start = source.index('def task_queue_rpc(')
end = source.index('\ndef task_assert_output_available(', start)
calls = []
endpoint = {'host':'127.0.0.1', 'port':1, 'secret':'fixture', 'epoch':'e', 'transferAdmission':1,
            'globalResourcePrefix':1, 'runtimeFiles':{'fixture':'identity'}}
class Response:
    def __enter__(self): return self
    def __exit__(self, *_): pass
    def read(self, _): return b'{"ok":true,"value":"accepted"}'
request = types.SimpleNamespace(Request=lambda *args, **kwargs: object(),
    urlopen=lambda *args, **kwargs: calls.append('sent') or Response())
rpc_scope = {'json':json, 'urllib':types.SimpleNamespace(request=request), 'task_queue_endpoint':lambda *_:endpoint,
    'task_runtime_files':lambda _:{'fixture':'identity'}, 'task_runtime_files_match_disk':lambda _:True,
    'task_session_prefix':lambda:'fixture'}
exec(compile(source[start:end], 'queue rpc', 'exec'), rpc_scope)
rpc = rpc_scope['task_queue_rpc']
for marker, current in [(0,True),(1,False)]:
    endpoint['taskManualShell'] = marker
    rpc_scope['task_runtime_files_match_disk'] = lambda _, current=current:current
    try: rpc('/p','w','accept',{})
    except RuntimeError as exc: assert 'SCHEDULER_UPDATE_REQUIRED' in str(exc)
    else: raise AssertionError('old or changed runtime accepted')
    assert not calls
endpoint['taskManualShell'] = 1
rpc_scope['task_runtime_files_match_disk'] = lambda _:True
assert rpc('/p','w','accept',{}) == 'accepted' and calls == ['sent']
endpoint['taskManualShell'] = 0
assert rpc('/p','w','cancel',{}) == 'accepted', 'old task cancellation must not use new-submit gate'
print(json.dumps({'mixedRuntimeRejected':True,'matchingAccepted':True,'oldCancellationAllowed':True}))
