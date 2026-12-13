import json
import os
from pathlib import Path
import shlex
import subprocess
import tempfile

source = (Path(__file__).resolve().parents[2] / 'src/runtime/TaskShellEnvironment.ts').read_text(encoding='utf-8')
start = source.index('TASK_SHELL_ENV_FIELDS =')
end = source.index('\n`;', start)
scope = {'os': os, 'shlex': shlex}
exec(compile(source[start:end], 'task shell', 'exec'), scope)
root = Path(tempfile.mkdtemp(prefix='g007-shell-'))
prefix = root / 'env'
hook = root / 'conda/etc/profile.d/conda.sh'
hook.parent.mkdir(parents=True)
(root / 'conda/bin').mkdir(parents=True)
hook.write_text('conda() { if [ "$1" = shell.posix ]; then echo :; elif [ "$1" = activate ]; then export CONDA_PREFIX="$2"; export ACTIVATION_RAN=yes; else return 9; fi; }\n', encoding='utf-8')
env = {'PATH':'/usr/bin:/bin', 'HOME':str(root), 'SHELL':'/bin/bash', 'CONDA_EXE':str(root / 'conda/bin/conda'),
       'SIMPLE_EXPERIMENT_CONDA_ENV':str(prefix), 'SIMPLE_EXPERIMENT_TASK_LIFECYCLE':'2'}
args = scope['task_shell_args'](['/bin/bash','-c','printf "%s" "$ACTIVATION_RAN"'], env, str(prefix / 'bin/python'))
assert args[0:2] == ['/bin/bash', '-c']
assert '-lc' not in args
result = subprocess.run(args, env=env, capture_output=True, text=True, timeout=3)
assert result.returncode == 0 and result.stdout == 'yes', (result.returncode, result.stderr)
env['CONDA_EXE'] = ''
(root / '.bashrc').write_text('# >>> conda initialize >>>\n    . "' + str(hook) + '"\n# <<< conda initialize <<<\nexport UNRELATED_PROFILE=loaded\n', encoding='utf-8')
args = scope['task_shell_args'](['/bin/bash','-c','test "$ACTIVATION_RAN" = yes && test -z "${UNRELATED_PROFILE:-}"'], env, str(prefix / 'bin/python'))
from_init = subprocess.run(args, env=env, capture_output=True, text=True, timeout=3)
assert from_init.returncode == 0, from_init.stderr
service_env = dict(env, SIMPLE_EXPERIMENT_TASK_LIFECYCLE='')
service = scope['task_shell_args'](['/bin/bash','-c','test "$ACTIVATION_RAN" = yes'], service_env, str(prefix / 'bin/python'), require_activation=True)
assert subprocess.run(service, env=service_env, capture_output=True, text=True, timeout=3).returncode == 0
(root / '.bashrc').write_text('# no Conda initialization\n', encoding='utf-8')
unavailable = subprocess.run(scope['task_shell_args'](['/bin/bash','-c','exit 0'], env, str(prefix / 'bin/python')),
                             env=env, capture_output=True, text=True, timeout=3)
assert unavailable.returncode == 127 and 'cannot activate' in unavailable.stderr
print(json.dumps({'nonLogin':True, 'activated':True, 'missingCondaRejected':True}))
