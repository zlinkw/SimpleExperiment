# Testing

Commands:

- `npm run typecheck`
- `npm run lint`
- `npm run test`
- `npm run test:scenarios`
- `npm run build`
- `npm run package`
- `npm run smoke`
- `npm run acceptance`
- `npm run check:static`

按改动先执行并记录必要测试。`npm run package` 和 `npm run package:assemble` 构建并检查 VSIX，不表示完整测试通过，也不安装或发行。

## 禁止阻塞测试（P0）

### P0 — 禁止会挂起的测试进程

生产代码 `dist/runtime/cluster_scheduler.py` 与 `src/clusterSchedulerRuntime.legacy.ts` 的 `wait_for_plan_queue()` 在前序 Plan 未完成时执行 `while True`，并调用全局 `time.sleep(5)`。只替换 `scheduler.time.sleep` 不能打断它。

编写或修改会启动 Python 的 `node:test` 时：

- 禁止用 `python -c` 执行长脚本；写入临时 `.py` 后运行，测试结束删除。
- 禁止 import 或 exec 完整 `cluster_agent.py`、`cluster_scheduler.py`。只提取被测函数及其 import。
- 调用 `wait_for_plan_queue` 前，前序 Plan 必须已经完成；不得进入 sleep 循环。
- `spawnSync` 必须设置 `timeout <= 10000`、`windowsHide: true`，并断言 `status === 0`。
- Windows 上 `os.kill(pid, 0)` 对存活进程也会抛错，进程存活判断必须可注入测试替身。

运行测试时：

- 先单独运行目标测试文件，禁止一开始执行 `npm test` 或 `node --test test/**/*.test.js`。
- 同一时间只允许一个 node/python 测试进程，禁止并行工具调用。
- 使用 `node --test --test-force-exit --test-timeout 20000 <单个文件>`。
- 20 秒未退出即停止，不重试，不修改生产代码来“修测试”。

Scenario tests use `src/testing/FakeClusterRuntime.ts` and `src/testing/ScenarioRunner.ts`.

Final fake/mock acceptance:

- `npm run acceptance` runs build, typecheck, lint, unit tests, scenario tests, JS syntax checks, CLI status, package, database dependency check, documentation check, and scenario coverage check.
- It writes reports under `simple_cluster/reports/acceptance/`.
- It does not require real SSH servers. Use `docs/manual-acceptance-checklist.md` for optional real cluster checks.

Static check (`scripts/check-static.js`, via `npm run check:static`):

- Checks generic PLAN declarations and local project-relative path boundaries. The UI uses the configured PLAN directory; the CLI accepts `--project <dir>` and `--plan-dir <relative-dir>`.
- Matrix expansion, output overlap, remote paths and command execution are checked separately before submission. A local pass does not establish remote file existence or successful execution.
- `--json` returns the findings and `overall`; errors exit non-zero, as do warnings with `--fail-on-warning`.
- Failed checks write `simple_cluster/check_reports/check-static-latest.md`; successful checks write it only with `--write-md` or `--report-md`. `reportWritten` reports whether the current report was saved.

Scenarios live under `scenarios/` and cover:

- run plan success
- worker offline during run
- Agent restart recovery
- stream journal gap
- delete sync race
- runtime upgrade rollback
