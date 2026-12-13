import json
from pathlib import Path

source = (Path(__file__).resolve().parents[2] / 'src/runtime/TmuxTaskLifecycle.ts').read_text(encoding='utf-8')
start = source.index('def task_stop_observe_after_error(')
end = source.index('\n`;', start)
state = {'rows': [], 'cancelled': ['cmd'], 'sockets': ['/socket']}
scope = {'json': json,
         'task_explicit_socket': lambda commands: '/socket',
         'task_related_sockets': lambda root, worker, selected: state['sockets'],
         'task_controller_sockets': lambda root, worker, sockets: ['/socket'],
         'task_observation_inventory': lambda *args, **kwargs: state['rows'],
         'task_legacy_inventory': lambda *args, **kwargs: [],
         'task_queue_session': lambda *args, **kwargs: 'session',
         'task_option': lambda *args, **kwargs: json.dumps(state['cancelled'])}
exec(compile(source[start:end], 'stop recovery', 'exec'), scope)
recover = scope['task_stop_observe_after_error']
command = {'targetCommandId': 'cmd', 'projectId': 'project', 'workerId': 'worker'}
rows = [{'commandId': 'cmd', 'projectId': 'project', 'workerId': 'worker', 'tmuxWindowId': '@9', 'socketPath': '/socket'}]
def call():
    return recover('/project', command, 'worker', OSError(11, 'resource unavailable'), {'/socket'}, ['/socket'], rows, [])
result = call()
assert result['status'] == 'completed' and result['stoppedTasks'][0]['closedWindowIds'] == ['@9']
assert 'resource unavailable' in result['recoveredStopError']
for key, value in [('rows', rows), ('cancelled', []), ('sockets', ['/other'])]:
    original = state[key]
    state[key] = value
    try:
        call()
    except RuntimeError:
        pass
    else:
        raise AssertionError('unconfirmed stop accepted: ' + key)
    state[key] = original
print(json.dumps({'confirmed': True, 'unconfirmedRejected': True}))
