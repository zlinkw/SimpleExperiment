const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { readSource } = require("../_helpers/sourceReader");

const root = path.join(__dirname, "../..");
const schedulerPath = path.join(root, "dist/runtime/cluster_scheduler.py");
const agentPath = path.join(root, "dist/runtime/cluster_agent.py");
const agentSource = readSource("src/clusterAgentRuntime.ts");
const schedulerSource = readSource("src/clusterSchedulerRuntime.ts");
const extensionSource = readSource("src/extension.ts");
const panelSource = readSource("src/ui/PanelHtml.ts");
const probeSource = readSource("src/tunnel/XshellTunnelPortProbe.ts");
// r90→r96（两入口分段环境，断言/期望/超时/夹具逐字未动）：本套件同一文件里存在两类相反前提——
// ①"就绪"用例（不带 -S）要求 yaml 真实可见：经项目入口 `node scripts/test-workflow.js check:dev` 时，
//   runner 十键隔离把 USERPROFILE 重定向（用户 site-packages 随之不可见），每批注入的
//   PYTHONPATH=site.getusersitepackages()（test-workflow.js resolvePythonDependencyRoot，r28 机制）
//   是该前提下 yaml 的唯一合法来源，必须保留；窄入口（node --test 直跑）无隔离无注入，真实
//   USERPROFILE 的用户 site 自然可见——保留 PYTHONPATH 对两入口都成立。
// ②"缺 yaml"用例（python -S）要求 yaml 不可见：-S 只跳过 site，不清 PYTHONPATH，runner 的注入会
//   让"缺失"前提变假（r89 该两段红即此），必须剥离——剥离后 -S 下 sys.path 仅脚本目录+stdlib，
//   两入口同样成立（窄入口 -S 本就隐藏 site-packages）。
// 故按用例分段派生两个 env：缺失段用 utf8PythonEnv（剥离），就绪段用 utf8PythonReadyEnv（保留注入）。
const { PYTHONPATH: _inheritedPythonPath, ...utf8PythonBaseEnv } = process.env;
const utf8PythonEnv = { ...utf8PythonBaseEnv, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };
const utf8PythonReadyEnv = { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };
// Exercise only the explicit dependency functions, never exec the complete runtime.
const diagnosticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scheduler-diagnostic-functions-'));
const diagnosticPath = path.join(diagnosticDir, 'probe.py');
fs.writeFileSync(diagnosticPath, [
  'import ast,json,os,pathlib,shlex,sys', 'from typing import Any',
  'try: import yaml', 'except ImportError: yaml=None',
  `source=pathlib.Path(${JSON.stringify(schedulerPath)}).read_text(encoding='utf-8')`,
  "names={'scheduler_dependency_status','require_scheduler_dependencies','simple_conda_env_name'}",
  "nodes=[n for n in ast.parse(source).body if isinstance(n,ast.FunctionDef) and n.name in names]",
  "exec(compile(ast.Module(body=nodes,type_ignores=[]),'isolated-dependency-functions','exec'),globals())",
  "if '--check-dependencies-json' in sys.argv: print(json.dumps(scheduler_dependency_status(),ensure_ascii=False))",
  "else: require_scheduler_dependencies()",
].join('\n'));
function runPython(args, env = utf8PythonEnv) {
  return spawnSync("python", args.map(arg => arg === schedulerPath ? diagnosticPath : arg), { encoding: "utf8", env, timeout: 10000, windowsHide: true });
}

test("scheduler reports actionable PyYAML guidance without a traceback", () => {
  // r96：就绪前提——保留 runner 注入的 PYTHONPATH（见上方两入口分段说明），其余用例仍用剥离后的 env。
  const readyCheck = runPython([schedulerPath, "--check-dependencies-json"], utf8PythonReadyEnv);
  assert.equal(readyCheck.status, 0, readyCheck.stderr || readyCheck.stdout);
  const ready = JSON.parse(readyCheck.stdout.trim());
  assert.equal(ready.ok, true);
  assert.deepEqual(ready.missingModules, []);
  assert.equal(ready.installCommand, "");

  const check = runPython(["-S", schedulerPath, "--check-dependencies-json"]);
  assert.equal(check.status, 0, check.stderr || check.stdout);
  const status = JSON.parse(check.stdout.trim());
  assert.equal(status.ok, false);
  assert.equal(status.environment.kind, "system_python");
  assert.deepEqual(status.missingModules, [{ module: "yaml", package: "PyYAML" }]);
  assert.match(status.installCommand, /-m pip install PyYAML$/);
  assert.match(status.message, /当前执行环境：系统 Python/);
  assert.match(status.message, /缺失模块：yaml \(PyYAML\)/);
  assert.doesNotMatch(status.message, /Traceback/);

  const validation = runPython(["-S", schedulerPath, "--validate-plan", "--plan", "missing.yaml"]);
  assert.equal(validation.status, 1, validation.stderr || validation.stdout);
  assert.match(validation.stderr, /Scheduler 依赖预检失败/);
  assert.match(validation.stderr, /安装命令：/);
  assert.doesNotMatch(validation.stderr, /Traceback/);
});

test("dependency guidance targets an explicitly configured Conda environment", () => {
  const check = runPython(["-S", schedulerPath, "--check-dependencies-json"], {
    ...utf8PythonEnv, SIMPLE_EXPERIMENT_CONDA_ENV: "research", SIMPLE_EXPERIMENT_REQUIRE_CONDA_ENV: "1",
  });
  assert.equal(check.status, 0, check.stderr || check.stdout);
  const status = JSON.parse(check.stdout.trim());
  assert.equal(status.ok, false);
  assert.equal(status.environment.kind, "conda");
  assert.equal(status.environment.name, "research");
  assert.equal(status.installCommand, "conda run -n research python -m pip install PyYAML");
  assert.match(status.message, /当前执行环境：Conda research/);
});

test("explicit dependency diagnostics remain available without automatic Worker or Plan probes", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "simple-experiment-dependency-"));
  const fixture = path.join(directory, "scheduler.py");
  fs.writeFileSync(fixture, [
    "import json, sys",
    "if '--check-dependencies-json' in sys.argv:",
    "    print(json.dumps({'ok': False, 'message': '缺少 yaml；安装命令：python -m pip install PyYAML'}))",
    "else:",
    "    raise SystemExit('scheduler should not run')",
  ].join("\n"), "utf8");
  fs.writeFileSync(path.join(directory, "plan.yaml"), "mode: train\n", "utf8");
  const gateStart = agentSource.indexOf("def require_scheduler_dependencies(root, scheduler, env=None):");
  const gateEnd = agentSource.indexOf("\ndef scheduler_validate_json", gateStart);
  assert.ok(gateStart >= 0 && gateEnd > gateStart, "scheduler dependency gate missing");
  const workerStart = agentSource.indexOf("def _execute_worker_command_unfenced(root, command, worker_id):");
  const workerEnd = agentSource.indexOf("\ndef execute_worker_command", workerStart);
  const worker = agentSource.slice(workerStart, workerEnd);
  const dependencyGate = worker.indexOf("require_scheduler_dependencies(project_dir, scheduler_path, env)");
  const launchPositions = [worker.indexOf("start_job_in_gpu_pane("), worker.indexOf("start_simple_tmux_command(")].filter((index) => index >= 0);
  assert.ok(dependencyGate === -1 && launchPositions.length > 0,
    "Worker launch must not preflight the user's research environment");
  const entryPointStart = agentSource.indexOf("def execute_worker_command(root, command, worker_id):");
  const entryPointEnd = agentSource.indexOf("\ndef worker_command_plan_mode", entryPointStart);
  assert.match(agentSource.slice(entryPointStart, entryPointEnd), /return _execute_worker_command_unfenced\(root, command, worker_id\)/);
  const script = [
    "import json, subprocess, sys",
    "def scheduler_dependency_status(root, scheduler, env=None):",
    "    result = subprocess.run([sys.executable, scheduler, '--check-dependencies-json'], capture_output=True, text=True, timeout=5)",
    "    return json.loads(result.stdout)",
    agentSource.slice(gateStart, gateEnd).trimEnd(),
    "try:",
    `    require_scheduler_dependencies(${JSON.stringify(directory)}, ${JSON.stringify(fixture)})`,
    "except Exception as exc:",
    "    print(json.dumps({'error': str(exc)}, ensure_ascii=False))",
  ].join("\n");
  const scriptPath = path.join(directory, "dependency_gate.py");
  fs.writeFileSync(scriptPath, script, "utf8");
  const result = runPython([scriptPath]);
  // Keep the exact diagnostic fixture and output for audit.
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout.trim());
  assert.match(payload.error, /python -m pip install PyYAML/);
  const validate = agentSource.slice(agentSource.indexOf("def scheduler_validate_json"), agentSource.indexOf("def dry_run_preview_action"));
  const preview = agentSource.slice(agentSource.indexOf("def dry_run_preview_action"), agentSource.indexOf("def selected_worker_id"));
  assert.doesNotMatch(validate, /require_scheduler_dependencies\(root, scheduler, env\)/);
  assert.doesNotMatch(preview, /require_scheduler_dependencies\(root, scheduler\)/);
  assert.match(agentSource, /return task_shell_args\(args, source, simple_runtime_python\(source\), require_activation=require_activation, task_pane=task_pane\)/);
  assert.match(schedulerSource, /return task_shell_args\(args, env, runtime_python_command\(env\), require_activation=require_activation\)/);
});

test("Agent health does not probe the research environment or claim unchecked readiness", () => {
  const healthStart = agentSource.indexOf("def api_health(root, mode=\"realtime\"):");
  const healthEnd = agentSource.indexOf("\ndef api_version", healthStart);
  const dependenciesStart = agentSource.indexOf("def scheduler_dependency_health(root, max_age_seconds=30):");
  const dependenciesEnd = agentSource.indexOf("\ndef require_scheduler_dependencies", dependenciesStart);
  assert.ok(healthStart >= 0 && healthEnd > healthStart);
  assert.ok(dependenciesStart >= 0 && dependenciesEnd > dependenciesStart);
  assert.doesNotMatch(agentSource.slice(healthStart, healthEnd), /scheduler_dependency_health\(root\)/);
  assert.match(agentSource.slice(healthStart, healthEnd), /"schedulerDependencies": \{"checked": False, "automatic": False/);
  assert.match(agentSource.slice(dependenciesStart, dependenciesEnd), /status = scheduler_dependency_status\(root, scheduler, env\)/);
  assert.match(agentSource.slice(dependenciesStart, dependenciesEnd), /SCHEDULER_DEPENDENCY_CACHE/);
});

test("unchecked environments render as project-managed, without a missing or ready claim", () => {
  const start = panelSource.indexOf('    function renderSchedulerDependencyStatus(');
  const end = panelSource.indexOf('    function renderServerSettings(', start);
  assert.ok(start >= 0 && end > start);
  const render = new Function(panelSource.slice(start, end) + '; return renderSchedulerDependencyStatus;')();
  for (const value of [undefined, { checked: false, automatic: false }]) {
    const html = render(value, 'worker');
    assert.match(html, /科研环境由用户和项目管理/);
    assert.doesNotMatch(html, /依赖缺失|已就绪|检测全部|pip install/);
  }
  const compactStart = extensionSource.indexOf('function compactSchedulerDependenciesForWebview(');
  const compactEnd = extensionSource.indexOf('const BOOLEAN_TRUE_TEXTS', compactStart);
  const compact = new Function('objectRecord', 'dropUndefined', 'compactSensitiveText', extensionSource.slice(compactStart, compactEnd) + '; return compactSchedulerDependenciesForWebview;')(
    value => value && typeof value === 'object' ? value : undefined,
    value => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)), value => value);
  const packed = compact({ checked: false, automatic: false });
  assert.equal(packed.checked, false);
  assert.equal(packed.automatic, false);
  assert.match(render(packed, 'worker'), /不自动校验依赖/);
});

test("endpoint probes, onboarding, and UI retain scheduler dependency guidance", () => {
  assert.match(probeSource, /schedulerDependencies: health\.schedulerDependencies/);
  assert.match(extensionSource, /schedulerDependencies: compactSchedulerDependenciesForWebview\(probe\.schedulerDependencies\)/);
  assert.match(extensionSource, /const dependencyIssues = workers\.flatMap/);
  assert.match(extensionSource, /projectBootstrapEndpointReadiness\(options\)/);
  assert.doesNotMatch(extensionSource, /hubSchedulerDependencies/);
  assert.match(panelSource, /const dependencyRows = \[\];\s*workers\.forEach/);
  assert.match(panelSource, /Scheduler 依赖缺失/);
  assert.match(panelSource, /installCommand/);
  assert.match(panelSource, /renderSchedulerDependencyStatus/);
});
