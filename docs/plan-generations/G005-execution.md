# G005 执行登记

上限 12000 字，达到 10800 字前全文语义归并。计划与写入边界见 [G005-plan](G005-plan.md)；总控维护计划及索引，执行者维护本登记。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本登记随功能批提交，不另建报告或单独提交。

## 当前状态与保护

第1至10批已审核并普通 commit/push/fetch；完整旧提交与首错见下及各不可变登记。当前仅第11批实施，基线 SE `29613f34365c06117737efdacd291d9e3f9762ea`、SFTP `ea8345e3383283144b7d482c2c819964b0e2988b`，HEAD=origin/master。

SE 0.5.522、SFTP 0.2.122 试行发行及本机各一次安装已完成，权威 Latest 仍分别为 0.5.483、0.2.118。真实 UI 与 MCP 验收延期至后续批次完成后一并进行；不操作或重载用户窗口。真实 Worker、SSH、GPU、传输、删除、ref 和远端 Agent 部署未获本轮授权且未验证。

保留两仓原 mixed 改动、SE 六项原 dirty dist（`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`）、全部候选、包、临时文件、junction、日志、事故树 `Temp/g005-batch1-index-tkjqy9nc` 及未结算锁。误跑全测含性能与 WSL 私有 tmux，完整子进程退出及间接副作用未知；不动锁、不重启 WSL。20ms queue clear 取消例、completedPlanWorkerMirror busy transfers、planJobDeleteRequeue 并发双击禁复验；workerPreparation 首轮超时后的唯一获准 8 项复验已用，不改旧时限或性能阈值。

第1、2批原始事实和完整首错见不可变 SE 提交 `53ac786f5f52f35a6504592d7a5a5636288161d9` 中本登记；第3批见 `0804a11513899832b7bc446a1c766f9f666bdb89`；第4批逐项原执行记录见 `1228a1f05d67f114b2b5af76ffb491151ba9811b`；第5批实施及集中验证当时原记录见 `b08e2d679e2b712aa185b66d74348e29d27ee961`。更早原证 `C:/Users/ZLK/.codex/archived_sessions/rollout-2026-11-27T11-58-25-01a21b27-8686-7f52-ab7c-6daebab180ec.jsonl`，27456275 字节，SHA256 `30a33316425a8d8594577344dca4813f60fcb6a0a91c974dc1f8fc33b41a4e30`；旧加密摘要不可读，不补造证明，原证及物理引用保留。

## 既有批次验证

第1批 cleanupTransferEntry 首测 4 通过、1 失败、1 取消，后续 20004ms 超时，因果未证；获准修后 6/6，原日志 `Temp/g005-cleanup-delegated-c4e76a6ec2d44b459b28e8ab04de5941/stdout.log`。cleanupObserveBatch 曾未预读误跑 default-heap scale，不作验收；第1批构建类型错误、误跑和锁阻断及其余首错见上述不可变登记。第2批原 dirty 的 PulledTaskControl 差异归零且无事前字节备份，总控核准保当前行为。

第3批候选 `Temp/g005-batch3-candidate-wzjek3ut`；SE 构建首错两处类型错误，修后及后台身份修复后通过，日志 `se-build.log`、`se-build-fix1.log`、`se-build-fix2.log`；Panel VM、SE 165例、SFTP受审62例及运行闭包通过，SFTP全测 build 未运行。nativeDeleteAuthorization 误选规模例38过2败，仅消费声明50001的假对象，不纳验收、不复跑；修假控制根/SSH后2/2。hostOperationLease 首选0项，修后2/2。日志在候选同级 `test-logs`、`sftp-runtime-closure.log`，无新超时。

第4批退役科研引擎和插件 Git 自动化，保日志、文件、声明产物与 TensorBoard；SFTP 未选覆盖时独占发布并保留失败现场，详见不可变登记。

第4批候选 `Temp/g005-batch4-candidate-zce_ov88/{se,sftp}`；SFTP archive换行核验失败未写，重复预检因SE非空拒绝，空SFTP候选以原blob重建。SE build八门两次及Panel VM、SFTP语法和mappedNoOverwritePublish 4/4通过，未运行其npm build。首错 `logs/03、04、09`、修后 `logs/13、14、15` 保留，详见不可变登记；Python仅抽函数/import，第二SFTP例在自有Temp以原overwrite=true rename覆盖。

## 第5、6批记录

第5批 MCP 与面板共用普通项目、任务和产物，退役科研引擎与插件 Git 自动化；候选 `Temp/g005-b5-se-index-bkhae0wo`、`Temp/g005-b5-sftp-index-e8n3c8nl`。SE build及Panel VM、SFTP 25文件运行闭包和13组检查最终通过；首错、完整名称与副作用见第5批不可变登记，日志 `Temp/g005-b5-se-env-wur17n2d`、`Temp/g005-b5-sftp-env-px8flev1`。只读 AST ENOBUFS、PowerShell查询及Python引号/锚点报错无对应写入。

第6批普通项目识别、PLAN 保存和检查、批量确认及分支预览与 MCP 对齐。唯一候选 `Temp/g005-b6-candidate-rc7uhe1b/se`；首次 cat-file 双管道阻塞后终止自有进程，同目录逐对象重建。planner compile 8、jobs 0、prereq 0、hooks 0，build 八门及 Panel VM 通过。单文件七组依次 11/11、3/3、4/4、3/3、3/3、1/1、1/1，最终 exit 0。首错 mcpOrdinaryPlan 6/11 为假路径不存在，修后 11/11；mcpProjectOpsContract 2/3 为旧科研夹具，补普通声明并保留旧格式拒绝后 3/3；日志在候选同级 `logs`。未改生产代码求绿。Git 闭合见上，真实 UI/MCP 延期。

## 试行包、发行和安装

获准同步版本后 SE 0.5.521、SFTP 0.2.121 各 package 一次 exit 0，无隐式测试、安装或发行；身份、平台、运行闭包和秘密排除通过，完整检查见 B5 不可变登记。SE `Temp/g005-b5-se-index-bkhae0wo/simple-experiment-0.5.521.vsix` 3146573 字节，SHA256 `adb0a03c0a1a45c8297907a980efe699268b506a1c34cd7797b10d16fa3892e0`；SFTP `Temp/g005-b5-sftp-index-e8n3c8nl/simple-sftp-0.2.121.vsix` 342886 字节，SHA256 `b9ccc89347b92c7c7ef907335eadec6cd31f5da9a951f3b701adf320947803b8`；各 `.vsix.sha256` 绑定精确文件名。

两仓前五批普通 commit/push/fetch 均exit0。[SE 0.5.521](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.521)绑定 `b08e2d67…`，[SFTP 0.2.121](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.121)绑定 `fcd1d66…`，均prerelease、非Latest，含VSIX及checksum。远端副本 `Temp/g005-b5-release-read-6nxdnu0k` 的身份、大小、SHA和ZIP通过；实际ReleaseClient对已装520/120查询Latest 483/118，均不降级。

经批准在原候选各一次 `npm run install:latest`，SE521/SFTP121均exit0，VS Code成功、无force/重装/降级；两次有 Node `url.parse` deprecation warning，原输出在执行聊天 `01a22b44-53b6-7d21-8a53-1b83efeb4846`。安装版本和 `simpleex-mcp.cmd` 入口及已装MCP server/API文件已核，真实宿主未重载、MCP未握手。

安装后只读检查旧 `simpleex` 业务 CLI 时，旧全局 shim 因已安装包无 `dist/cli.js` 报 ENOENT；最初误判为漏包。经核 G004-execution 及 `690be905`/`0ff5b277` 的明确决定，业务 CLI 已退役且源码已删除，旧 dist 和 shim 仅保留现场；本代不恢复、不修改或删除旧 shim，不为此重打包、重装或发布新版本。

## 第7至9批实现与验证

第7批贯通Worker配置及Agent生命周期的面板/API/MCP项目、Worker、SSH和原生确认；审核补停止窗口身份、项目/分支绑定、所选Worker SSH及MCP配置。候选 `Temp/g005-b7-index-kfgzr7zi/{se,sftp}`，SE planner compile8、jobs/prereq/hooks 0，build八门及Panel三段VM通过；SE六组5/1/1/2/1/5、SFTP两组2/3通过，单文件内外20秒、最终exit0。SFTP未npm build，Python抽函数/import、spawn≤10s/windowsHide/status0。首错 agentMcpConfiguration两次4/5，分别为跨realm假对象及预期中文与实际 `MCP_WORKER_TARGET_CHANGED` 不符；agentBindingScope首轮2/5因假端缺helper，修夹具后均5/5。SFTP静态组装首因缺TypeScript失败，复用SE依赖成功；原日志在候选同级 `logs`。SE `935027288a689f53252549ea24c171312771d095`、SFTP `2fcfde14ba53cfd9b82073a212f7f591a1828d26` 普通commit/push/fetch exit0，HEAD=origin/master；真实端未操作。

第8批按持久证据区分提交、执行及产物，停止、重试和转移绑定身份并人审，转移先核召回再用新commandId；复审补queued投影及确认期Worker端点、项目和授权复核。Panel选择暂存曾锚点不唯一exit1、空块补丁失败，均未写入。候选 `Temp/g005-b8-index-e1xkib__/se` 的2384个index blob核对；planner compile8、jobs/prereq/hooks 0，build八门及Panel模块/3段VM exit0，tree confirmed；九组1/3/2/6/10/3/1/8/4共38通过、无超时或首败，日志同级 `logs/test-01` 至 `test-09`，run.json为 `se/simple_cluster/reports/test-workflow/2026-11-30T13-10-45-308Z-8236-build/run.json`。候选dist为构建输出，原六dist未写；SFTP未测试或构建，审核后SE commit/push/fetch exit0且HEAD=origin/master，真实端未验。

第9批范围读/预览/保存的面板、API `sync.scope.read/preview/save` 与MCP `sync_scope_read/preview/save` 共用绑定和人审；同步覆盖Worker输出树与用户范围，不扩手工选择。审读时误写十个 `Temp/g005-b9-{configureCodeSyncIncludes,listSyncScopeUnion,refreshSyncScopeMetadata,refreshPlanArtifactSyncStatus,syncPendingPlanArtifacts}-{head,work}.txt`，违背不做HEAD备份，保留现场；后续仅内存比较。只读搜索路径/花括号错误、一次补丁及三次文档锚点错误未写；一次index行尾空白已规范，候选无.git只读status报错，均非行为测试。候选 `Temp/g005-b9-se-index-wHOGuw`、`Temp/g005-b9-sftp-index-JJWqc9`，日志 `Temp/g005-b9-check-DvOk1a/logs`；planner compile8、jobs/prereq/hooks 0，SE build八门、Panel三段及范围树VM、SFTP语法通过，未运行SFTP全闭包或npm build。13组40项最终通过无超时；第8组首轮exit1、2过3败，假任务缺协议2 command，补身份及证明后fix1 exit0、5/5，首错日志保留。候选非dist与index一致，原六dist未写。SE `7ddeb7e3662970e5b90e3be5a1cfd24ed6cd45eb`、SFTP `ca1b3bce8f51f1cbfc2bb02337c2903b8be447b0` commit/push/fetch exit0、HEAD=origin/master；真实UI/MCP/远端未验。

## 第10批闭合及历史实施事实

传输恢复、确认路径清理和MCP仅假端验证。初始522/122 tag查询exit0无匹配，Release API均404/exit1；只读搜索误用通配和仓库路径报错未写。选择暂存时旧用例不存在，AST查找exit1，前两blob已暂存、目标未写，选新增例后exit0；两份测试index行尾空白已规范LF。初审修结算身份与远端tar租约/SSH复查，SFTP查找TypeScript失败后复用SE依赖。

唯一候选 `Temp/g005-b10-index-4K6UlU/{se,sftp}`；planner compile8、jobs/prereq/hooks 0，SE build八门exit0/tree confirmed、Panel模块与三段VM通过，SFTP语法0。十四组13/5/2/1/3/1/3/1/5/4/1/9/2/2共52通过；argv及日志在同级 `logs`，run.json为 `se/simple_cluster/reports/test-workflow/2026-11-30T16-02-40-510Z-21156-build/run.json`。第2组首轮3过2败、fix1 4过1败（旧退役工具、缺能力和授权夹具），fix2 5/5；第5组首轮及fix1均2过1败（旧审核夹具、跨VM数组），fix2 3/3。首组真实13通过但spec汇总误认0，修汇总未复跑；索引脚本首轮误找修正stdout exit1，改用原stdout。保原断言和日志，未改生产求绿；非dist输入一致。

同候选各package一次exit0，SE十三门、SFTP内置25文件闭包通过，SFTP未npm build；详情同级 `logs/package-*`，SE run.json位于 `se/simple_cluster/reports/test-workflow/2026-11-30T16-14-31-665Z-23324-package`。SE包3170205字节SHA256 `b404a08a83dec0c0d84aa5bf2af07e0a526244518e54c6c7d1e9c06194c59a6f`，SFTP包347780字节SHA256 `6bef9ae8f34673699444455695e10c58021a6021ad2698a771d76d20a3ade05c`，均附对应文件名checksum，ZIP身份、入口、源码一致和受限秘密模式通过。

源码SE `29613f34365c06117737efdacd291d9e3f9762ea`、SFTP `ea8345e3383283144b7d482c2c819964b0e2988b`均commit/push/fetch exit0且HEAD=origin/master；[SE v0.5.522](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.522)、[SFTP v0.2.122](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.122)各一次试行发行，非Latest，资产/下载副本 `Temp/g005-b10-index-4K6UlU/temp/release-read-c9Sso1` 与原包一致；实际客户端不降级且Latest仍483/118。原argv和输出 `logs/release-*`。随后各一次install:latest exit0，均有Node `url.parse` deprecation warning；安装版本及simpleex-mcp入口存在，日志 `logs/install-*`。未Reload或真实UI/MCP、Worker/SSH验收。

## 第11批实现与审核

用户批准第11–15批后仅放行11；P1复用暂存槽锁内journal校验、受管隔离与双页删除审核，不豁免受保护路径；P2修直连guard头和NUL名单；P3贯通当前项目精确job状态、同步及MCP原生人审。V1针对原controller取消与API signal可能分离，在发送前及状态返回后复核；保原退出保护。真实宿主、Worker、SSH、传输、删除均未操作。

初审修确定未发送的本机登记结算及MCP审核结构化状态，unknown不重发；复审补直接完成回执的执行器非零失败，保token、退出与输出。一次补丁锚点不符未写，修正后应用；五项JS语法exit0，一次只读内存比较命令引号SyntaxError，修正后exit0。没有以静态检查冒充行为验证。

唯一候选 `Temp/g005-b11-index-oxgjevar/{se,sftp}`。planner compile8、jobs/prereq/hooks 0；SE build八门exit0、无超时、tree confirmed，Panel模块及真实渲染3段VM通过，SFTP语法0。8组各5/3/7/1/1/4/1/2，共24通过、fail/cancel/skip均0、无超时；原argv/out/err/exit与run.json在候选同级。首组真实5通过但汇总误识spec输出提前停续，修汇总后仅跑其余7组，未重跑首组。SE16/SFTP3暂存项与候选逐字节一致，非dist输入1937/186项规范换行后无差异；总控审核通过，不重测。未运行SFTP build/verify-runtime/package。

前执行 `01a22caa-bd06-7b20-ab0d-884c7617c617` 达自然接替阈值，停写无在途并释放；现执行 `01a22f9d-5809-72e1-95fd-862bd0ae43b0` 的resolved/turn均Terra/high，match/continue，实际service tier priority；总控正式交权，保原聊天及引用。总控独占plan/README，本执行持产品、execution与两仓串行scoped Git。第11批Git闭合已获放行，尚待执行；第12–15批未启动，未打包、发行、安装或真实UI/MCP验收。

第11批经总控放行并核准，两仓各commit/push/fetch exit0且HEAD=origin/master：SE `2f27b393080fd2854bb9af5fd79a57b60ad2ed85`（16项）、SFTP `c064dba3d7482025fe9cc32c6753c2dc34adff2f`（3项）。fetch自动取得既有远端522/122标签，未改远端tag；完整argv及输出在执行聊天，旧原证保留。

## 第12批实施与待审

总控审核第11批并切第12批，SE/SFTP基线为上列SHA。P4接MCP逐卡完整map、空值继承/空map清除、回执与既有保存核心；确认保原项目/Worker和完整patch，保存前复核，异步保存固定原项目并在完成后复核，已写后授权或项目变化明确报告已保存。P5投影已有策略写记录，区分未发送、已发送未确认、失败和明确接收，并显示在面板及MCP完整状态；不修改重试期限。O2返回服务实际登记的祖先/分支记录或创建结果。有限假端已编写，尚未运行行为测试、build或候选；真实端未操作。

只读搜索曾误用Windows通配路径报错；一次写入锚点不符未写，修正后成功。选择暂存Panel时零上下文补丁因省略中间hunk偏移插错位置，审diff发现后以HEAD内存精确替换重建index，未覆盖工作树；最终index待总控审。对暂存TS/JS做静态解析均零诊断，不代表真实渲染或行为通过。全部原mixed、六dist、临时现场及日志保留。

初审返修：项目profile实际排队回调的update前接可选授权与身份guard，确认配置及签名写均使用原root和冻结grant；队列未发布时失效不写本次配置，已发布后失效明确报告已保存。未传guard的旧调用方不变；补真实队列与假存储的撤权/切项目例、MCP结果schema校验，尚未运行。

第12批唯一候选 `Temp/g005-b12-index-ed5y23qx/se`，隔离四环境并复用依赖；index 2390项初始规范换行一致。planner compile8/jobs0/prereq[]/hooks zero；build八门exit0、tree confirmed、无超时，run.json在候选 `simple_cluster/reports/test-workflow/2026-12-01T03-44-24-194Z-38108-build`；Panel模块与实际渲染3段VM exit0。定向四组最终2/6/6/2共16通过，fail/cancel/skip0、exit0无超时，argv和完整日志在候选同级 `test-01` 至 `test-04`。第2组首轮exit1、0过6败，假Host缺agentRuntimeDirs；补同夹具必要helper后 `test-02-fix1` 6/6，首错保留，产品未改求绿。真实宿主、Worker、SSH、构建后Git与发行未验。
