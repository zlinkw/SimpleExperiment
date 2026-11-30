# G005 执行登记

上限 12000 字，达到 10800 字前全文语义归并。计划与写入边界见 [G005-plan](G005-plan.md)；总控维护计划及索引，执行者维护本登记。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本次为同批执行事实归并，不另建报告或单独提交。

## 当前状态与保护

第1至9批源码已审查并普通 commit/push/fetch；当前活动第10批。第1批 SE `5567146c`、SFTP `5b3be4e`；第2批 SE `53ac786f5f52f35a6504592d7a5a5636288161d9`、SFTP `c2b30906d7ecfd1e39b3dbc330c7070a3c8fa320`；第3批 SE `0804a11513899832b7bc446a1c766f9f666bdb89`、SFTP `2ebe608461df376b5ece690561d0b33f17bb75aa`；第4批 SE `1228a1f05d67f114b2b5af76ffb491151ba9811b`、SFTP `742a135c82396b932c3d3394392d8a78c8c7d92c`；第5批 SE `b08e2d679e2b712aa185b66d74348e29d27ee961`、SFTP `fcd1d66bae500616038e9cdac10e9d2eb97dcbea`；第6批 SE `cb7bbbc593c0964c4b30e3d9b079a0cc9ba73524`；第7批 SE `935027288a689f53252549ea24c171312771d095`、SFTP `2fcfde14ba53cfd9b82073a212f7f591a1828d26`；第8批 SE `2a69ba1901d38a5d084cde97791fcc05047cc1f2`，三项 Git 命令均 exit 0，HEAD=origin/master，SFTP 不变。

SE 0.5.521、SFTP 0.2.121 试行发行及本机各一次安装已完成，权威 Latest 仍分别为 0.5.483、0.2.118。真实 UI 与 MCP 验收延期至后续批次完成后一并进行；当前分析不要求立即 Reload，停止操作面板，不操作或重载用户窗口。真实 Worker、SSH、GPU、传输、删除、ref 和远端 Agent 部署未获本轮授权且未验证。

保留两仓原 mixed 改动、SE 六项原 dirty dist（`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`）、全部候选、包、临时文件、junction、日志、事故树 `Temp/g005-batch1-index-tkjqy9nc` 及未结算锁。误跑全测含性能与 WSL 私有 tmux，完整子进程退出及间接副作用未知；不动锁、不重启 WSL。20ms queue clear 取消例、completedPlanWorkerMirror busy transfers、planJobDeleteRequeue 并发双击禁复验；workerPreparation 首轮超时后的唯一获准 8 项复验已用，不改旧时限或性能阈值。

第1、2批原始事实和完整首错见不可变 SE 提交 `53ac786f5f52f35a6504592d7a5a5636288161d9` 中本登记；第3批见 `0804a11513899832b7bc446a1c766f9f666bdb89`；第4批逐项原执行记录见 `1228a1f05d67f114b2b5af76ffb491151ba9811b`；第5批实施及集中验证当时原记录见 `b08e2d679e2b712aa185b66d74348e29d27ee961`。更早原证 `C:/Users/ZLK/.codex/archived_sessions/rollout-2026-11-27T11-58-25-01a21b27-8686-7f52-ab7c-6daebab180ec.jsonl`，27456275 字节，SHA256 `30a33316425a8d8594577344dca4813f60fcb6a0a91c974dc1f8fc33b41a4e30`；旧加密摘要不可读，不补造证明，原证及物理引用保留。

## 既有批次验证

第1批 cleanupTransferEntry 首测 4 通过、1 失败、1 取消，后续 20004ms 超时，因果未证；获准修后 6/6，原日志 `Temp/g005-cleanup-delegated-c4e76a6ec2d44b459b28e8ab04de5941/stdout.log`。cleanupObserveBatch 曾未预读误跑 default-heap scale，不作验收；第1批构建类型错误、误跑和锁阻断及其余首错见上述不可变登记。第2批原 dirty 的 PulledTaskControl 差异归零且无事前字节备份，总控核准保当前行为。

第3批候选 `Temp/g005-batch3-candidate-wzjek3ut`；SE 构建首错两处类型错误，修后及后台身份修复后通过，日志 `se-build.log`、`se-build-fix1.log`、`se-build-fix2.log`；Panel VM、SE 165例、SFTP受审62例及运行闭包通过，SFTP全测 build 未运行。nativeDeleteAuthorization 误选规模例38过2败，仅消费声明50001的假对象，不纳验收、不复跑；修假控制根/SSH后2/2。hostOperationLease 首选0项，修后2/2。日志在候选同级 `test-logs`、`sftp-runtime-closure.log`，无新超时。

第4批退役科研引擎和插件 Git 自动化，保日志、文件、声明产物与 TensorBoard；SFTP 未选覆盖时独占发布并保留失败现场，详见不可变登记。

第4批候选 `Temp/g005-batch4-candidate-zce_ov88/{se,sftp}`，初始树 SE `07a50ff1dac26f0c97e940faae5e89492dfa8095`、SFTP `5a47ebda209fa561e134c06fa44e2d6f9c09978d`。SFTP archive 换行核验失败未写，重复预检因 SE 非空拒绝，空 SFTP 候选以原 blob 重建。SE build 八门两次和 Panel VM、SFTP mappedNoOverwritePublish 4/4 与语法通过，未运行其 npm build。首错 `logs/03、04、09`、修后 `logs/13、14、15` 保留，详情见不可变登记。Python 抽函数/import；Temp、复制和 junction 保留，第二 SFTP 例在自有 Temp 用原 overwrite=true rename 覆盖。

## 第5、6批记录

第5批 MCP 与面板共用 PLAN、任务、Worker、普通文件及声明产物，科研引擎和插件 Git 自动化退役。唯一候选 `Temp/g005-b5-se-index-bkhae0wo`、`Temp/g005-b5-sftp-index-e8n3c8nl`；SE build 八门及 Panel VM 通过，SFTP verify-runtime 25 文件通过，未运行其全测 build。12 组 SE 与 1 组 SFTP 修后 exit 0，无新超时；完整首错、名称与副作用见第5批不可变登记，日志 `Temp/g005-b5-se-env-wur17n2d`、`Temp/g005-b5-sftp-env-px8flev1`。只读 AST ENOBUFS、PowerShell 查询及 Python 引号/锚点曾出非行为错误，无对应写入。

第6批普通项目识别、PLAN 保存和检查、批量确认及分支预览与 MCP 对齐。唯一候选 `Temp/g005-b6-candidate-rc7uhe1b/se`；首次 cat-file 双管道阻塞后终止自有进程，同目录逐对象重建。planner compile 8、jobs 0、prereq 0、hooks 0，build 八门及 Panel VM 通过。单文件七组依次 11/11、3/3、4/4、3/3、3/3、1/1、1/1，最终 exit 0。首错 mcpOrdinaryPlan 6/11 为假路径不存在，修后 11/11；mcpProjectOpsContract 2/3 为旧科研夹具，补普通声明并保留旧格式拒绝后 3/3；日志在候选同级 `logs`。未改生产代码求绿。Git 闭合见上，真实 UI/MCP 延期。

## 试行包、发行和安装

获准同步版本后 SE 0.5.521、SFTP 0.2.121 各 package 一次 exit 0，无隐式测试、安装或发行；身份、平台、运行闭包和秘密排除通过，完整检查见 B5 不可变登记。SE `Temp/g005-b5-se-index-bkhae0wo/simple-experiment-0.5.521.vsix` 3146573 字节，SHA256 `adb0a03c0a1a45c8297907a980efe699268b506a1c34cd7797b10d16fa3892e0`；SFTP `Temp/g005-b5-sftp-index-e8n3c8nl/simple-sftp-0.2.121.vsix` 342886 字节，SHA256 `b9ccc89347b92c7c7ef907335eadec6cd31f5da9a951f3b701adf320947803b8`；各 `.vsix.sha256` 绑定精确文件名。

两仓提交前核 branch/upstream/origin 与实际远端未前进，cached diff-check 0；各自普通 commit、push origin/master、fetch 均 exit 0。SE [v0.5.521 试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.521) 直接绑定上述 `b08e2d67…`，SFTP [v0.2.121 试行](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.121) 直接绑定 `fcd1d66…`；两者均 draft=false、prerelease=true、latest=false，含对应 VSIX 和精确 `.vsix.sha256`。GitHub API 核实际 tag、提交、资产、大小和 digest；实际远端下载副本保留在 `Temp/g005-b5-release-read-6nxdnu0k`，复算 SHA、大小、文件名绑定及 ZIP 通过。实际 ReleaseClient 对当时已装 SE 0.5.520/SFTP 0.2.120 查询真实 Latest，取得 0.5.483/0.2.118，两个 updateAvailable=false，不降级；未提升权威版。

经总控批准，在相同原候选依次各执行一次 `npm run install:latest`，SE 0.5.521 和 SFTP 0.2.121 均 exit 0，VS Code 报成功；两次输出有 Node `url.parse` deprecation warning，无 force、重装或降级。实际命令原输出保留于执行聊天 `01a22b44-53b6-7d21-8a53-1b83efeb4846`，不是另造安装日志。`code --list-extensions --show-versions` 与两安装目录 package.json 均确认 `simple-local.simple-experiment@0.5.521` 和 `simple-local.simple-sftp@0.2.121`。稳定 `simpleex-mcp.cmd` 经 launcher 到 resolver，已装 SE 目录内 `dist/mcp/server.cjs` 与 `dist/api/LocalApiClient.js` 存在；尚未握手未重载宿主或运行真实 MCP，不能称运行验收通过。

安装后只读检查旧 `simpleex` 业务 CLI 时，旧全局 shim 因已安装包无 `dist/cli.js` 报 ENOENT；最初误判为漏包。经核 G004-execution 及 `690be905`/`0ff5b277` 的明确决定，业务 CLI 已退役且源码已删除，旧 dist 和 shim 仅保留现场；本代不恢复、不修改或删除旧 shim，不为此重打包、重装或发布新版本。

## 第7批实现、验证与 Git 闭合

Worker 配置与 Agent 生命周期的面板/API/MCP 共用项目、Worker 和 SSH 身份及原生确认；目录按选中项目传递，非本机监听要求 token，精确停止不依赖当前 HTTP。

受控启动以窗口标识、Agent tmux 上下文、nonce、版本和来源确认绑定；旧状态缺绑定由本人选择，不按名称认领。SFTP 静态组装 index 首次因未安装 TypeScript 报错，改用 SE 已有依赖成功；未连接真实 SSH、Worker 或宿主。

首轮审核补停止窗口身份、项目及分支绑定、所选 Worker 的 SSH 核查与 MCP 配置。候选 `Temp/g005-b7-index-kfgzr7zi/{se,sftp}`：index blob 2382/182 项；SE planner compile 8、jobs/prereq/hooks 0，build 八门及 Panel 三段渲染 VM exit 0。仅 SE 108 个候选 dist 与 index 不同，原六 dist 未写；日志在候选同级 `logs`。

单文件内外20秒：SE agentMcpConfiguration 5/5、agentNetworkAuth 1/1、agentConfigParity 1/1、agentPreparationLifecycle SSH 2/2、agentLifecycle 1/1、agentBindingScope 5/5；SFTP agentLifecycle 2/2、agentLifecycleNativeReview 3/3。最终exit0、无超时；argv见执行聊天。SFTP未运行npm build，Python抽函数/import、spawn≤10s/windowsHide/status0；Temp保留，无真实端操作。

真实首错：SE agentMcpConfiguration 两次均 4/5，先因 VM 跨 realm 假对象比较，再因变化错误断言预期中文而实际代码为 `MCP_WORKER_TARGET_CHANGED`；修 fixture 后 5/5。agentBindingScope 首次 2/5，假端缺 `firstNonEmpty` 和 `sftpSharedTargets`，修后 5/5；原首错与修后日志均保留，未改生产代码求绿。审核通过后 SE `935027288a689f53252549ea24c171312771d095`、SFTP `2fcfde14ba53cfd9b82073a212f7f591a1828d26` 各自普通 commit/push/fetch exit 0，HEAD=origin/master；未执行本批发行、安装或真实 UI/MCP。

## 第8批审核及 Git 闭合

面板按持久证据区分提交、执行和产物；停止、重试、再次运行及队列转移绑定身份并经人审，转移先核实召回再使用新 commandId；映射见第8批不可变提交。真实端未操作。

本批静态操作中，Panel 选择性暂存首次因锚点不唯一退出 1，未写入 index，改用唯一上下文后完成；一次移除空块的补丁写入失败，未修改文件。上述均非行为测试；空块无运行效果，保留原状。

初审后修 queued 展示与状态投影，确认期间冻结 Worker 端点并复核项目、端点和 MCP 授权，取消或变化不发送停止。当时尚无构建或行为结果。

复审后重核队列，候选 `Temp/g005-b8-index-e1xkib__/se` 的2384个index blob逐字节核对；build后非dist一致、109个dist为候选构建输出，原六dist未写。planner compile八门、jobs/prereq/hooks 0；build八门exit0、无超时且tree confirmed；Panel模块及3段真实渲染脚本VM exit0。

九组依次1、3、2、6、10、3、1、8、4项，共38/38，exit均0、无超时或首败；argv和日志在候选同级 `logs/test-01` 至 `test-09`，run.json为 `se/simple_cluster/reports/test-workflow/2026-11-30T13-10-45-308Z-8236-build/run.json`。SFTP未测试或构建，真实端未验；审核通过后SE commit/push/fetch均exit0、HEAD=origin/master。

## 第9批审核与 Git 闭合

本批只覆盖用户同步范围、Worker 输出树与对应 MCP 消费者；传输恢复和清理归第10批。审读时误写十个 `Temp/g005-b9-{configureCodeSyncIncludes,listSyncScopeUnion,refreshSyncScopeMetadata,refreshPlanArtifactSyncStatus,syncPendingPlanArtifacts}-{head,work}.txt` 方法文本，违背不做 HEAD 备份边界；未触真实端，文件保留且不作验证。后续比较只在内存执行。

执行者接替为 `01a22caa-bd06-7b20-ab0d-884c7617c617`，前任停写无在途后交权；曾错误提前停工，总控核无外部阻塞后恢复租约。面板、API 和 MCP 范围入口共用绑定与人审；实施初期尚无候选、行为检查或构建，结果见下；真实端未验证。

静态搜索曾因 PowerShell 花括号报 ParserError、Windows 文件通配路径报错，改为明确路径；一次补丁锚点不符未写入，随后修正。一次 index 补丁提示末尾空白，已在 index 内修正。均非行为测试；误建文本及其他现场保留。

面板范围读/预览/保存对应 API `sync.scope.read/preview/save` 与 MCP `sync_scope_read/preview/save`，配置入口共用保存业务。初审四处缺口已返修；静态语法 SE22项、SFTP2项exit0，真实调用未验。

候选 SE `Temp/g005-b9-se-index-wHOGuw`、SFTP `Temp/g005-b9-sftp-index-JJWqc9`，index blob 2387/182项；日志 `Temp/g005-b9-check-DvOk1a/logs`。planner compile8、jobs/prereq/hooks 0；SE build八门、Panel三段及范围树VM通过；SFTP语法0，未运行全闭包或npm build。

13组指定正向40项最终通过、无超时；第8组首轮 exit 1、2过3败，`test-08.stdout/stderr/json` 保留，假任务缺协议2必需 command，补身份并重算证明后 `test-08-fix1` exit 0、5/5，其余首轮通过，未削断言。一次 index 补丁行数错误、三次文档锚点错误均未写；候选无 .git 的只读 status 报错，均非行为测试。候选与 index 已跟踪非 dist 一致，SE 111 个 dist 为候选构建差异、SFTP 无差异；原仓 dist 未写。总控审核通过；SE `7ddeb7e3662970e5b90e3be5a1cfd24ed6cd45eb`、SFTP `ca1b3bce8f51f1cbfc2bb02337c2903b8be447b0` 各自 commit/push/fetch exit 0，HEAD=origin/master；真实 UI/MCP/远端及发行安装未验。

## 第10批实施中

总控切批并继续唯一执行租约，传输恢复、确认路径清理及MCP仅假端验证。SE 0.5.522、SFTP 0.2.122 两种常见tag查询exit0无匹配，Release API均HTTP404/exit1，未发行。初期无候选、行为测试或构建；只读搜索因Windows通配和仓库路径错误报错，未写入。

实施初期修改尚未暂存或审核。已实现传输回执剩余租约、项目绑定、上传上下文、确认路径租约和 MCP 人审/范围复核，并选择性暂存；新增与受影响假端测试尚未运行。`node --check extension.js` exit 0；SE TypeScript transpile 语法诊断 exit 0，均不代表类型检查或行为验证。另有只读搜索路径通配和仓库误指报错，未写入。

选择性暂存测试时，索引中缺少目标旧用例，AST 查找 exit 1；此前两个测试 blob 已暂存、目标文件未写，改为按新增用例选入后 exit 0。两份测试 index 的 CRLF 引起 diff-check 报行尾空白，已仅在 index 正规化为 LF。后续只读误指测试路径报错；均未运行行为测试。

初审返修：结算前拒绝显式请求或重试身份矛盾；补远端 tar 租约与 SSH 复查假端。静态 node --check exit 0；一次在 SFTP 查找 TypeScript 模块失败，改读 SE 既有依赖用于精确暂存。未运行行为测试/build/package。

复审后唯一候选 `Temp/g005-b10-index-4K6UlU/{se,sftp}`；planner 八门、jobs 0、prereq 空、hooks 0；SE build 八门 exit 0、tree confirmed、Panel模块及真实渲染3段VM通过，SFTP语法0。十四组指定52项最终通过，逐组13/5/2/1/3/1/3/1/5/4/1/9/2/2；日志与精确argv在候选同级 `logs`，完整run.json在候选 `se/simple_cluster/reports/test-workflow/2026-11-30T16-02-40-510Z-21156-build/run.json`。第二组首轮exit1、3过2败（旧退役工具及缺能力夹具），fix1 exit1、4过1败（缺配置授权），fix2 5/5；第五组首轮exit1、2过1败（旧审核夹具），fix1 2过1败（跨VM数组），fix2 3/3；原断言与日志保留，未改生产。第一组实际13通过，汇总程序误认spec输出为0，保原记录和修正记录且未复跑。索引核对脚本首轮误找修正stdout exit1，改用原stdout；候选非dist/文档与index一致。真实宿主、远端及package/发行/安装未验。

审核后同候选各执行一次 `npm run package` exit0；SE planner 8 compile、2 post、3 assemble，jobs/prereq/hooks 0，十三门输出及run.json在 `se/simple_cluster/reports/test-workflow/2026-11-30T16-14-31-665Z-23324-package`；SFTP自带闭包核25文件，无npm build。SE `simple-experiment-0.5.522.vsix` 3170205字节 SHA256 `b404a08a83dec0c0d84aa5bf2af07e0a526244518e54c6c7d1e9c06194c59a6f`，SFTP `simple-sftp-0.2.122.vsix` 347780字节 SHA256 `6bef9ae8f34673699444455695e10c58021a6021ad2698a771d76d20a3ade05c`，各附精确basename的 `.sha256`。ZIP身份、入口、选定源码一致及受限秘密模式检查通过，详情和原argv在同级 `logs/package-*`、`se-package.*`、`sftp-package.*`；待总控审，尚未Git/发行/安装/真实端验证。
