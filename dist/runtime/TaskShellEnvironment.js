"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TASK_SHELL_ENVIRONMENT_PYTHON = void 0;
/** Shared by Agent and Scheduler, including the final adapter/wrapper launch. */
exports.TASK_SHELL_ENVIRONMENT_PYTHON = String.raw `
TASK_SHELL_ENV_FIELDS = (
    "SIMPLE_EXPERIMENT_FORMAL_JOB_IDENTITY", "SIMPLE_EXPERIMENT_JOB_COMMAND_ID", "SIMPLE_EXPERIMENT_JOB_PROJECT_ID",
    "SIMPLE_EXPERIMENT_MANAGED_JOB", "SIMPLE_EXPERIMENT_CHECKPOINT_TEST_ONLY", "SIMPLE_EXPERIMENT_DISTRIBUTED_RESULTS",
    "SIMPLE_EXPERIMENT_TMUX_SESSION", "SIMPLE_EXPERIMENT_TMUX_LOG_DIR", "SIMPLE_EXPERIMENT_EXIT_CODE_PATH",
    "SIMPLE_EXPERIMENT_CONDA_ENV", "SIMPLE_EXPERIMENT_REQUIRE_CONDA_ENV", "CUDA_VISIBLE_DEVICES", "PYTHONUNBUFFERED",
    "SIMPLE_EXPERIMENT_TASK_LIFECYCLE", "SIMPLE_EXPERIMENT_RUNTIME_LOG_PATH",
)

TASK_EXECUTION_PROBE_CODE = r'''
import json, os, sys
print(json.dumps(dict(python=sys.executable,prefix=sys.prefix,
    identity=os.environ.get('SIMPLE_EXPERIMENT_FORMAL_JOB_IDENTITY','')),ensure_ascii=False))
'''

def task_conda_hook_from_shell_init(env):
    """Read only literal Conda hook paths from the user's standard init block."""
    home = str(env.get("HOME") or os.path.expanduser("~"))
    try:
        with open(os.path.join(home, ".bashrc"), encoding="utf-8") as handle:
            lines = handle.readlines()
    except FileNotFoundError:
        return ""
    inside = False
    hooks = set()
    for line in lines:
        if line.strip() == "# >>> conda initialize >>>":
            inside = True
            continue
        if line.strip() == "# <<< conda initialize <<<":
            inside = False
            continue
        if not inside or not line.lstrip().startswith((". ", "source ")):
            continue
        try:
            words = shlex.split(line, comments=True)
        except ValueError:
            continue
        if len(words) != 2 or words[0] not in (".", "source"):
            continue
        candidate = words[1]
        if (os.path.isabs(candidate) and candidate.endswith("/etc/profile.d/conda.sh")
                and not any(character in candidate for character in ("$", chr(96), "\\", "*", "?", "[", "]")) and os.path.isfile(candidate)):
            hooks.add(candidate)
    if len(hooks) > 1:
        raise RuntimeError("CONDA_INIT_AMBIGUOUS: multiple literal Conda hooks in .bashrc")
    return next(iter(hooks), "")

def task_shell_args(args, env, python, require_activation=False, task_pane=None):
    """Activate the selected environment without loading another login profile."""
    if os.name == "nt":
        return args
    shell = env.get("SHELL") or ("/bin/bash" if os.path.isfile("/bin/bash") else "/bin/sh")
    assignments = []
    for key in TASK_SHELL_ENV_FIELDS:
        value = env.get(key)
        assignments.append("export " + key + "=" + shlex.quote(str(value)) if value not in (None, "") else "unset " + key)
    # Absolute Python selects the launcher; activation also selects its child commands.
    # Bind the selected environment before starting the requested command.
    selected = str(env.get("SIMPLE_EXPERIMENT_CONDA_ENV") or "").strip()
    if selected and os.path.isabs(str(python)):
        controls = list(assignments)
        prefix = os.path.dirname(os.path.dirname(str(python)))
        real_activation = require_activation or env.get("SIMPLE_EXPERIMENT_TASK_LIFECYCLE") == "2"
        init_hook = task_conda_hook_from_shell_init(env) if real_activation else ""
        fallback = ('echo "Conda shell initialization is unavailable; cannot activate the configured environment." >&2; exit 127'
                    if real_activation else
                    'export CONDA_PREFIX="$__simple_task_prefix"; '
                    'for __simple_activate in "$__simple_task_prefix"/etc/conda/activate.d/*.sh; do '
                    'if [ -f "$__simple_activate" ]; then . "$__simple_activate" || exit $?; fi; done')
        assignments.extend([
            "__simple_task_prefix=" + shlex.quote(prefix),
            'if [ "$' + '{CONDA_PREFIX:-}" != "$__simple_task_prefix" ]; then '
            'if ! command -v conda >/dev/null 2>&1 && [ -n "$' + '{CONDA_EXE:-}" ]; then '
            '__simple_conda_hook="$(dirname -- "$CONDA_EXE")/../etc/profile.d/conda.sh"; '
            'if [ -f "$__simple_conda_hook" ]; then . "$__simple_conda_hook" || exit $?; fi; fi; '
            + ('if ! command -v conda >/dev/null 2>&1; then . ' + shlex.quote(init_hook) + ' || exit $?; fi; ' if init_hook else '') +
            'for __simple_conda_hook in "$HOME/miniconda3/etc/profile.d/conda.sh" "$HOME/anaconda3/etc/profile.d/conda.sh" '
            '"$HOME/miniforge3/etc/profile.d/conda.sh" "$HOME/mambaforge/etc/profile.d/conda.sh" '
            '"/opt/conda/etc/profile.d/conda.sh" "/opt/anaconda3/etc/profile.d/conda.sh" "/usr/local/anaconda3/etc/profile.d/conda.sh"; do '
            'if ! command -v conda >/dev/null 2>&1 && [ -f "$__simple_conda_hook" ]; then . "$__simple_conda_hook" || exit $?; fi; done; '
            'if command -v conda >/dev/null 2>&1; then '
            '__simple_conda_setup="$(conda shell.posix hook)" || exit $?; eval "$__simple_conda_setup" || exit $?; '
            'conda activate "$__simple_task_prefix" || exit $?; '
            'else ' + fallback + '; fi; fi',
            'case "$PATH" in "$__simple_task_prefix/bin"|"$__simple_task_prefix/bin":*) ;; '
            '*) export PATH="$__simple_task_prefix/bin:$PATH" ;; esac',
        ])
        assignments.extend(controls)  # Environment hooks cannot replace this job's GPU or identity.
    # Preflight inherits the Agent pane and the same command identity. Only the
    # task runner supplies the window in which the command will actually run.
    if task_pane is not None:
        phase = "group-v1-running" if env.get("SIMPLE_EXPERIMENT_TASK_GPU_GROUP") == "1" else "running"
        assignments.append("tmux set-option -w -t " + shlex.quote(task_pane) + " @se_phase " + phase + " || exit $?")
    # The command renderer supplies a shell body; execute it in this same shell.
    nested = len(args) == 3 and str(args[1]) in ("-c", "-lc") and str(args[0]) == str(shell)
    command = str(args[2]) if nested else "exec " + shlex.join([str(item) for item in args])
    # Research libraries and loader configuration belong to the project. In
    # particular, a proof inherited from an old tmux server must not gate launch.
    body = "; ".join(assignments) + "; unset SIMPLE_EXPERIMENT_NVJITLINK_PROOF; " + command
    return [shell, "-c", body]
`;
