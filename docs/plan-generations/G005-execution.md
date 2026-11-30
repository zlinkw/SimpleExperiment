# G005 执行登记

上限 12000 字，达到 10800 字前全文语义归并。计划与写入边界见 [G005-plan](G005-plan.md)；总控维护计划及索引，执行者维护本登记。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本次为同批执行事实归并，不另建报告或单独提交。

## 当前状态与保护

第1至7批源码已完成审查、普通提交并 push/fetch；当前活动第8批。第1批 SE `5567146c`、SFTP `5b3be4e`；第2批 SE `53ac786f5f52f35a6504592d7a5a5636288161d9`、SFTP `c2b30906d7ecfd1e39b3dbc330c7070a3c8fa320`；第3批 SE `0804a11513899832b7bc446a1c766f9f666bdb89`、SFTP `2ebe608461df376b5ece690561d0b33f17bb75aa`；第4批 SE `1228a1f05d67f114b2b5af76ffb491151ba9811b`、SFTP `742a135c82396b932c3d3394392d8a78c8c7d92c`；第5批 SE `b08e2d679e2b712aa185b66d74348e29d27ee961`、SFTP `fcd1d66bae500616038e9cdac10e9d2eb97dcbea`；第6批 SE `cb7bbbc593c0964c4b30e3d9b079a0cc9ba73524`；第7批 SE `935027288a689f53252549ea24c171312771d095`、SFTP `2fcfde14ba53cfd9b82073a212f7f591a1828d26`。第7批两仓 HEAD=origin/master。

SE 0.5.521、SFTP 0.2.121 试行发行及本机各一次安装已完成，权威 Latest 仍分别为 0.5.483、0.2.118。真实 UI 与 MCP 验收延期至后续批次完成后一并进行；当前分析不要求立即 Reload，停止操作面板，不操作或重载用户窗口。真实 Worker、SSH、GPU、传输、删除、ref 和远端 Agent 部署未获本轮授权且未验证。

保留两仓原 mixed 改动、SE 六项原 dirty dist（`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`）、全部候选、包、临时文件、junction、日志、事故树 `Temp/g005-batch1-index-tkjqy9nc` 及未结算锁。误跑全测含性能与 WSL 私有 tmux，完整子进程退出及间接副作用未知；不动锁、不重启 WSL。20ms queue clear 取消例、completedPlanWorkerMirror busy transfers、planJobDeleteRequeue 并发双击禁复验；workerPreparation 首轮超时后的唯一获准 8 项复验已用，不改旧时限或性能阈值。

第1、2批原始事实和完整首错见不可变 SE 提交 `53ac786f5f52f35a6504592d7a5a5636288161d9` 中本登记；第3批见 `0804a11513899832b7bc446a1c766f9f666bdb89`；第4批逐项原执行记录见 `1228a1f05d67f114b2b5af76ffb491151ba9811b`；第5批实施及集中验证当时原记录见 `b08e2d679e2b712aa185b66d74348e29d27ee961`。更早原证 `C:/Users/ZLK/.codex/archived_sessions/rollout-2026-11-27T11-58-25-01a21b27-8686-7f52-ab7c-6daebab180ec.jsonl`，27456275 字节，SHA256 `30a33316425a8d8594577344dca4813f60fcb6a0a91c974dc1f8fc33b41a4e30`；旧加密摘要不可读，不补造证明，原证及物理引用保留。

## 既有批次验证

第1批 cleanupTransferEntry 首测 4 通过、1 失败、1 取消，后续 20004ms 超时，因果未证；获准修后 6/6，原日志 `Temp/g005-cleanup-delegated-c4e76a6ec2d44b459b28e8ab04de5941/stdout.log`。cleanupObserveBatch 曾未预读误跑 default-heap scale，不作验收；第1批构建类型错误、误跑和锁阻断及其余首错见上述不可变登记。第2批原 dirty 的 PulledTaskControl 差异归零且无事前字节备份，总控核准保当前行为。

第3批唯一候选 `Temp/g005-batch3-candidate-wzjek3ut`；SE 构建首错两处类型错误，修后通过，再修后台身份并重建通过，日志 `se-build.log`、`se-build-fix1.log`、`se-build-fix2.log`；Panel VM 通过。SE 165例、SFTP受审62例及运行闭包通过，SFTP全测 build 未运行。nativeDeleteAuthorization 误选规模例 38过2败，仅消费声明50001的假对象，不纳验收、不复跑；修假控制根/SSH后正向2/2。hostOperationLease 首选0项，修选择后2/2。日志在候选同级 `test-logs`、`sftp-runtime-closure.log`，无新超时。

第4批收敛科研结果与日志语义引擎、插件 Git 自动化，保原始日志、普通文件、声明产物和 TensorBoard 原生目录。旧操作缺原 SSH/根来源时不自动读取或冒称原日志；明确新选当前 Worker 和项目内文件可在核对后内存打开或无覆盖下载。旧外部 Git hook 未扫描、修改或删除。SFTP 未选覆盖时以独占目标发布，错误保暂存和部分目标；原覆盖语义保留。

第4批唯一候选 `Temp/g005-batch4-candidate-zce_ov88/{se,sftp}`，初始树 SE `07a50ff1dac26f0c97e940faae5e89492dfa8095`、SFTP `5a47ebda209fa561e134c06fa44e2d6f9c09978d`。SFTP 首次 archive 换行转换核验失败、未写该文件；重复预检因 SE 候选非空拒绝，同一空 SFTP 候选以原 blob 重建。SE build 八门两次 exit 0、Panel VM 通过，SFTP mappedNoOverwritePublish 4/4、语法通过，未运行 npm build；各文件完整通过数见第4批不可变登记。原首错 `logs/03、04、09`：Git 3/5 提示断言及 Plan 产物缺 verified 过滤；scalar 3/4 假例缺 eventDir；onboarding 2/4 漏纳两个函数。修后三文件 `logs/13、14、15` 均 exit 0，再 build/Panel 通过。Python 仅抽函数/import；Temp、复制和 junction 保留。SFTP 第二例在自有 Temp 用一次原 overwrite=true rename 覆盖，未操作用户目标。

## 第5批实现与验证

MCP 实际消费者对齐现有 PLAN、任务、Worker、普通文件和声明产物；科研 result/metric/diagnose、flow 和 Git 自动化旁路明确退役，原配置与数据保留。分支操作绑定主窗授权、目标分支、Worker/SSH 和原生人审；取消或身份变化停止，删除状态不会静默扩大完整原选择或重发。任务级 retry 只用选中 protocol2 原任务及声明，准备/同步前主动观察原终态、之后复查并设 Scheduler 围栏，未知不新发；PLAN 级再次运行另行审核。旧/新归档仅经确认无覆盖恢复 PLAN 原文，不复制资产或自动启动。通知仅用真实 VS Code 通知及观察事实，不承诺唤醒 AI。

SE 唯一候选 `Temp/g005-b5-se-index-bkhae0wo`、SFTP 唯一候选 `Temp/g005-b5-sftp-index-e8n3c8nl`；按 index 核验 2376/180 项并复用依赖、隔离环境。SE build 八门 exit 0、jobs 0、Panel 模块及3段脚本 VM 通过；SFTP verify-runtime exit 0、25文件及 JS 语法通过，未运行含全测的 npm build。

第5批规定的 12 组 SE 与 1 组 SFTP 检查修后均 exit 0，无新超时；完整名称、数量和副作用见上述不可变登记。首错包括 SE build 结构与 YAML 类型错误、Set realm 假例、归档错误文案、缺命令与身份的假例，均按实际契约修后通过；原记录及日志保留于 `Temp/g005-b5-se-env-wur17n2d`、`Temp/g005-b5-sftp-env-px8flev1`。只读 AST ENOBUFS、PowerShell 查询和 Python 引号/锚点曾出非行为错误，未产生对应写入。

## 第6批实现与集中验证

普通项目识别不依赖 adapter；PLAN 原文保存、入口检查、单项/批量确认和分支预览均与 MCP 对齐。批量确认前冻结声明/revision，准备前复核；保存前项目切换取消，发布后切换区分已保存与未刷新。完整入口映射及本批事实见上述第6批不可变提交。

第6批唯一候选 `Temp/g005-b6-candidate-rc7uhe1b/se` 按 index 复用依赖与隔离环境。首次 cat-file 双管道阻塞后终止自有进程，同目录逐对象重建；不涉及测试超时。planner compile 8、jobs 0、prereq 0、hooks zero；build 八门 exit 0，Panel 模块及 3 段真实渲染脚本 VM 通过，原仓 dist 未写。

单文件串行、内外 20 秒：mcpOrdinaryPlan 11/11、mcpProjectOpsContract 正向3/3、selectedPlanBatch 正向4/4、staticEntrypointProbe 3/3、projectOnboardingPersistence 3/3、projectQuickStartWorkflow 正向1/1、planBatchCodeSyncOnce 正向1/1，最终均 exit 0，无取消或超时。首错 mcpOrdinaryPlan 6/11：假项目路径不存在；改用自有 Temp 后 11/11。mcpProjectOpsContract 首错 2/3：旧科研 PLAN 夹具已不支持运行，补普通声明正例并保留旧格式拒绝后 3/3。首错和修后 stdout/stderr 均在候选同级 `logs`，未改生产代码求绿。审核后 SE `cb7bbbc593c0964c4b30e3d9b079a0cc9ba73524` commit/push/fetch 均成功，HEAD=origin/master；真实 UI/MCP 延期联合验收。

## 试行包、发行和安装

获准同步 package、lock 和 SE runtime 后，SE 0.5.521、SFTP 0.2.121 各在上述原候选实际执行一次 `npm run package`，均 exit 0，无隐式测试、安装或发行。SE 13 门含编译、真实 ZIP 内容策略和运行闭包；SFTP 为 verify-runtime 与 package-vsix。SE 包 `Temp/g005-b5-se-index-bkhae0wo/simple-experiment-0.5.521.vsix` 为 3146573 字节，SHA256 `adb0a03c0a1a45c8297907a980efe699268b506a1c34cd7797b10d16fa3892e0`；SFTP 包 `Temp/g005-b5-sftp-index-e8n3c8nl/simple-sftp-0.2.121.vsix` 为 342886 字节，SHA256 `b9ccc89347b92c7c7ef907335eadec6cd31f5da9a951f3b701adf320947803b8`；各 `.vsix.sha256` 独占创建且绑定精确文件名。两包身份、版本、universal 平台及 VS Code engine（SE `^1.100.0`、SFTP `^1.80.0`）核对；SE ZIP 370 项、内容策略 leakHits 0/missingRequired 0/readmeViolations 0，305 模块及 2 入口运行闭包通过；SFTP 25 文件闭包通过；敏感文件名和私钥标记无命中，SE 包内 Agent/Scheduler runtime/plugin 版本均 0.5.521。

两仓提交前核 branch/upstream/origin 与实际远端未前进，cached diff-check 0；各自普通 commit、push origin/master、fetch 均 exit 0。SE [v0.5.521 试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.521) 直接绑定上述 `b08e2d67…`，SFTP [v0.2.121 试行](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.121) 直接绑定 `fcd1d66…`；两者均 draft=false、prerelease=true、latest=false，含对应 VSIX 和精确 `.vsix.sha256`。GitHub API 核实际 tag、提交、资产、大小和 digest；实际远端下载副本保留在 `Temp/g005-b5-release-read-6nxdnu0k`，复算 SHA、大小、文件名绑定及 ZIP 通过。实际 ReleaseClient 对当时已装 SE 0.5.520/SFTP 0.2.120 查询真实 Latest，取得 0.5.483/0.2.118，两个 updateAvailable=false，不降级；未提升权威版。

经总控批准，在相同原候选依次各执行一次 `npm run install:latest`，SE 0.5.521 和 SFTP 0.2.121 均 exit 0，VS Code 报成功；两次输出有 Node `url.parse` deprecation warning，无 force、重装或降级。实际命令原输出保留于执行聊天 `01a22b44-53b6-7d21-8a53-1b83efeb4846`，不是另造安装日志。`code --list-extensions --show-versions` 与两安装目录 package.json 均确认 `simple-local.simple-experiment@0.5.521` 和 `simple-local.simple-sftp@0.2.121`。稳定 `simpleex-mcp.cmd` 经 launcher 到 resolver，已装 SE 目录内 `dist/mcp/server.cjs` 与 `dist/api/LocalApiClient.js` 存在；尚未握手未重载宿主或运行真实 MCP，不能称运行验收通过。

安装后只读检查旧 `simpleex` 业务 CLI 时，旧全局 shim 因已安装包无 `dist/cli.js` 报 ENOENT；最初误判为漏包。经核 G004-execution 及 `690be905`/`0ff5b277` 的明确决定，业务 CLI 已退役且源码已删除，旧 dist 和 shim 仅保留现场；本代不恢复、不修改或删除旧 shim，不为此重打包、重装或发布新版本。

## 第7批实现、验证与 Git 闭合

面板 Worker 配置经 `workers.configure` 和 MCP `worker_configure` 使用同一项目配置保存；Agent 准备、检查、停止与重启经 `agents.lifecycle` 和 MCP 相应入口进入同一 Host 与 SimpleSFTP，MCP 写操作执行原生确认并冻结项目、Worker 和 SSH 身份。代码根、安装根、状态根按选中项目与 Worker 传递。非本机监听启动要求 token；精确停止不依赖当前 HTTP 或可变连接参数。

受控启动由新建窗口标识、Agent 实际 tmux 上下文、nonce、版本与来源共同确认窗口绑定；旧状态缺绑定时展示实际项目、根和窗口供本人选择，取消不关闭窗口。未知或冲突不会自动按名称认领。静态组装 index 首次在 SFTP 仓解析时因本仓未安装 TypeScript 报模块不存在，改用 SE 已有依赖后成功；非行为测试。未连接真实 SSH、Worker 或宿主，真实 UI/MCP 验收仍延期。

首轮静态审核返修：停止请求固定本轮窗口并锁内对照；原窗口消失回执 absent，不关闭新窗口，空观察后出现窗口也不自动认领。项目准备补齐显式目录及分支独立绑定，只查所选 Worker，确认并复查 SSH；MCP 配置补充别名、会话与认证设置。

唯一候选 `Temp/g005-b7-index-kfgzr7zi/{se,sftp}`：index 原 blob 2382/182 项，复用依赖并隔离四环境、清 Git 定位变量。SE planner build compile 8、jobs 0、prereq 0、hooks zero；`npm run build` 八门 exit 0，Panel 模块及真实渲染 3 段脚本 VM exit 0。构建后 SE 仅 108 个候选 dist 与 index 不同，其他一致；SFTP 全部一致，原六 dist 未写。日志均在候选同级 `logs`，build stderr 仅 npm 更新提示。

单文件按 `node --test --test-force-exit --test-timeout 20000`，外层 20 秒：SE agentMcpConfiguration 5/5、agentNetworkAuth 1/1、agentConfigParity 1/1、agentPreparationLifecycle 两个指定 SSH 名称 2/2、agentLifecycle 指定跨仓 parity 名称 1/1、agentBindingScope 5/5；SFTP agentLifecycle 2/2、agentLifecycleNativeReview 3/3。最终均 exit 0，fail/cancel/skip 0，无超时；指定名称及完整 argv 见本轮执行聊天。SFTP 未运行 npm build，Python 只抽函数/import，spawn ≤10s、windowsHide、status 0；自有 Temp 保留，无真实端操作。

真实首错：SE agentMcpConfiguration 两次均 4/5，先因 VM 跨 realm 假对象比较，再因变化错误断言预期中文而实际代码为 `MCP_WORKER_TARGET_CHANGED`；修 fixture 后 5/5。agentBindingScope 首次 2/5，假端缺 `firstNonEmpty` 和 `sftpSharedTargets`，修后 5/5；原首错与修后日志均保留，未改生产代码求绿。审核通过后 SE `935027288a689f53252549ea24c171312771d095`、SFTP `2fcfde14ba53cfd9b82073a212f7f591a1828d26` 各自普通 commit/push/fetch exit 0，HEAD=origin/master；未执行本批发行、安装或真实 UI/MCP。

## 第8批审核通过，待 Git 闭合

面板状态按相同任务的持久完成证据计数；提交结束、执行结束和声明产物核实分别呈现。停止保留原请求意图并冻结连接，重试与再次运行保留原身份及人工审核。排队转移先核实原任务召回，保留新 commandId 并进入明确选择的 Worker 自动选卡队列；等待时不冒称远端已派发，不继承旧 socket 或完成证明。未知与取消不当作完成，失败不自动重发。

入口映射：面板精确停止、重试→`tasks.stop`/`tasks.retry`→MCP `task_stop`/`task_retry`；已完成任务再次运行→`tasks.rerun`→`task_rerun`；排队召回及转移→`tasks.recall`/`tasks.transfer`→`task_recall`/`task_transfer`，均走现有 Host 和原生确认。转移明确准备 Worker 集合，冻结来源、目标及 SSH，保留权限撤销与连接变化拒绝；分支仍走各自 `branch_task_*` 与原绑定。集中验证见下，真实宿主、MCP 或远端操作未进行。

本批静态操作中，Panel 选择性暂存首次因锚点不唯一退出 1，未写入 index，改用唯一上下文后完成；一次移除空块的补丁写入失败，未修改文件。上述均非行为测试；空块无运行效果，保留原状。

初审后：面板将转移的本机 queued 结果呈为已提交并保留等待说明；移除状态投影重复属性。PLAN 再运行确认期间固定本次 Worker 端点，原请求查询、围栏和队列保存边界重核项目、端点及 MCP 授权；取消或变化不发送停止。当时尚无本批构建或行为结果。

复审后在读取本机队列完成立即重核，随后建立唯一 SE 候选 `Temp/g005-b8-index-e1xkib__/se`，2384 个 index blob 逐字节核对，复用依赖、隔离四环境并清 Git 定位变量；build 后非 dist 输入均一致，候选 109 个 dist 为本次构建输出，原六 dist 未写。planner exit 0，compile 八门、jobs 0、prereq 空、hooks zero；`npm run build` exit 0，八门实际 exit 0、无超时且进程树 confirmed；Panel 模块及 3 段真实渲染脚本 VM exit 0。

本批九组单文件串行测试依核准的完整正向名称，依次选中 1、3、2、6、10、3、1、8、4 项，共 38/38，exit 均 0，fail/cancel/skip 均 0，无超时或首败；原 argv、stdout、stderr 位于候选同级 `logs/test-01` 至 `test-09`，planner/build/Panel 日志在同目录。构建完整 run.json 为候选 `se/simple_cluster/reports/test-workflow/2026-11-30T13-10-45-308Z-8236-build/run.json`。SFTP 未测试或构建；真实 Host/UI/MCP、Worker/SSH/传输/删除及发行安装仍未进行。总控已审核通过，待 Git 闭合。
