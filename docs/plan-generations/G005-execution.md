# G005 执行登记

上限 12000 字，达到 10800 字前全文语义归并。计划与写入边界见 [G005-plan](G005-plan.md)；总控维护计划及索引，执行者维护本登记。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本登记随功能批提交，不另建报告或单独提交。

## 当前状态与保护

第1至14批已审核并普通 commit/push/fetch；完整旧提交与首错见下及不可变登记。当前第15批开发和打包审核通过、待两仓Git闭合，基线 SE `998185630a1bb72f81a2646ffe1aa20ccd251967`、SFTP `c064dba3d7482025fe9cc32c6753c2dc34adff2f`。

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

SE521/SFTP121各package及install一次exit0，身份、平台、闭包、秘密排除和远端副本验证通过，试行非Latest。包分别为 `Temp/g005-b5-se-index-bkhae0wo/simple-experiment-0.5.521.vsix`（3146573字节，SHA256 `adb0a03c0a1a45c8297907a980efe699268b506a1c34cd7797b10d16fa3892e0`）和 `Temp/g005-b5-sftp-index-e8n3c8nl/simple-sftp-0.2.121.vsix`（342886字节，SHA256 `b9ccc89347b92c7c7ef907335eadec6cd31f5da9a951f3b701adf320947803b8`）；checksum绑定文件名，远端副本 `Temp/g005-b5-release-read-6nxdnu0k`。Node deprecation warning及原输出见执行聊天 `01a22b44-53b6-7d21-8a53-1b83efeb4846`；未Reload。旧CLI退役，旧shim ENOENT误判漏包已在G004及 `690be905`/`0ff5b277` 更正，不恢复或删除。

## 第7至9批实现与验证

第7批贯通Worker配置、Agent生命周期和原生确认；审核补窗口、项目/分支及SSH身份。候选 `Temp/g005-b7-index-kfgzr7zi/{se,sftp}`，SE planner compile8、jobs/prereq/hooks 0，build八门及Panel三段VM通过；SE六组5/1/1/2/1/5、SFTP两组2/3通过，单文件内外20秒、最终exit0。SFTP未npm build，Python抽函数/import、spawn≤10s/windowsHide/status0。首错 agentMcpConfiguration两次4/5，分别为跨realm假对象及预期中文与实际 `MCP_WORKER_TARGET_CHANGED` 不符；agentBindingScope首轮2/5因假端缺helper，修夹具后均5/5。SFTP静态组装首因缺TypeScript失败，复用SE依赖成功；原日志在候选同级 `logs`。SE `935027288a689f53252549ea24c171312771d095`、SFTP `2fcfde14ba53cfd9b82073a212f7f591a1828d26` 普通commit/push/fetch exit0，HEAD=origin/master；真实端未操作。

第8批提交/执行/产物及停止重试转移绑定身份、人审与授权。Panel暂存锚点不唯一exit1及空块补丁失败均未写。候选 `Temp/g005-b8-index-e1xkib__/se`：2384项index核对，planner compile8/jobs0/prereq[]/hooks zero，build八门及Panel模块/3段VM通过；九组1/3/2/6/10/3/1/8/4共38通过、无超时或首败，日志同级 `logs/test-01`至`test-09`，run.json `se/simple_cluster/reports/test-workflow/2026-11-30T13-10-45-308Z-8236-build/run.json`。原六dist未写；SFTP未测试或构建，SE commit/push/fetch均0、HEAD=origin/master，真实端未验。

第9批面板/API/MCP同步范围读、预览和保存共用绑定及人审，覆盖Worker输出树和用户范围。审读时误写十个 `Temp/g005-b9-{configureCodeSyncIncludes,listSyncScopeUnion,refreshSyncScopeMetadata,refreshPlanArtifactSyncStatus,syncPendingPlanArtifacts}-{head,work}.txt`，违背不做HEAD备份，保留现场；后续仅内存比较。只读搜索路径/花括号错误、一次补丁及三次文档锚点错误未写；一次index行尾空白已规范，候选无.git只读status报错，均非行为测试。候选 `Temp/g005-b9-se-index-wHOGuw`、`Temp/g005-b9-sftp-index-JJWqc9`，日志 `Temp/g005-b9-check-DvOk1a/logs`；planner compile8、jobs/prereq/hooks 0，SE build八门、Panel三段及范围树VM、SFTP语法通过，未运行SFTP全闭包或npm build。13组40项最终通过无超时；第8组首轮exit1、2过3败，假任务缺协议2 command，补身份及证明后fix1 exit0、5/5，首错日志保留。候选非dist与index一致，原六dist未写。SE `7ddeb7e3662970e5b90e3be5a1cfd24ed6cd45eb`、SFTP `ca1b3bce8f51f1cbfc2bb02337c2903b8be447b0` commit/push/fetch exit0、HEAD=origin/master；真实UI/MCP/远端未验。

## 第10批闭合及历史实施事实

传输恢复、确认路径清理和MCP仅假端验证。初始522/122 tag查询exit0无匹配，Release API均404/exit1；只读搜索误用通配和仓库路径报错未写。选择暂存时旧用例不存在，AST查找exit1，前两blob已暂存、目标未写，选新增例后exit0；两份测试index行尾空白已规范LF。初审修结算身份与远端tar租约/SSH复查，SFTP查找TypeScript失败后复用SE依赖。

唯一候选 `Temp/g005-b10-index-4K6UlU/{se,sftp}`；planner compile8、jobs/prereq/hooks 0，SE build八门exit0/tree confirmed、Panel模块与三段VM通过，SFTP语法0。十四组13/5/2/1/3/1/3/1/5/4/1/9/2/2共52通过；argv及日志在同级 `logs`，run.json为 `se/simple_cluster/reports/test-workflow/2026-11-30T16-02-40-510Z-21156-build/run.json`。第2组首轮3过2败、fix1 4过1败（旧退役工具、缺能力和授权夹具），fix2 5/5；第5组首轮及fix1均2过1败（旧审核夹具、跨VM数组），fix2 3/3。首组真实13通过但spec汇总误认0，修汇总未复跑；索引脚本首轮误找修正stdout exit1，改用原stdout。保原断言和日志，未改生产求绿；非dist输入一致。

同候选各package一次exit0，SE十三门、SFTP内置25文件闭包通过，SFTP未npm build；详情同级 `logs/package-*`，SE run.json位于 `se/simple_cluster/reports/test-workflow/2026-11-30T16-14-31-665Z-23324-package`。SE包3170205字节SHA256 `b404a08a83dec0c0d84aa5bf2af07e0a526244518e54c6c7d1e9c06194c59a6f`，SFTP包347780字节SHA256 `6bef9ae8f34673699444455695e10c58021a6021ad2698a771d76d20a3ade05c`，均附对应文件名checksum，ZIP身份、入口、源码一致和受限秘密模式通过。

源码SE `29613f34365c06117737efdacd291d9e3f9762ea`、SFTP `ea8345e3383283144b7d482c2c819964b0e2988b`均commit/push/fetch exit0且HEAD=origin/master；[SE v0.5.522](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.522)、[SFTP v0.2.122](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.122)各一次试行发行，非Latest，资产/下载副本 `Temp/g005-b10-index-4K6UlU/temp/release-read-c9Sso1` 与原包一致；实际客户端不降级且Latest仍483/118。原argv和输出 `logs/release-*`。随后各一次install:latest exit0，均有Node `url.parse` deprecation warning；安装版本及simpleex-mcp入口存在，日志 `logs/install-*`。未Reload或真实UI/MCP、Worker/SSH验收。

## 第11至13批实施与验证

第11批P1复用暂存槽锁内journal与双页删除审核；P2修直连guard头和NUL名单；P3贯通当前项目精确job状态、同步及MCP人审，V1复核取消。审核补未发送登记结算、MCP状态、执行器非零回执；unknown不重复发送。一次补丁锚点不符未写，五项JS语法0；只读内存比较引号SyntaxError修后0。唯一候选 `Temp/g005-b11-index-oxgjevar/{se,sftp}`，planner compile8/jobs0/prereq[]/hooks zero，SE build八门、Panel模块及3段VM、SFTP语法0；8组5/3/7/1/1/4/1/2共24通过、无超时。首组真实5通过但汇总误识spec提前停止，修汇总仅跑其余7组；原argv/out/err/exit及run.json保存在候选同级，非dist输入一致。SFTP未build/verify-runtime/package。SE `2f27b393080fd2854bb9af5fd79a57b60ad2ed85`、SFTP `c064dba3d7482025fe9cc32c6753c2dc34adff2f` 各commit/push/fetch exit0、HEAD=origin/master；fetch自动取得已有522/122 tag，未改远端tag。

前执行 `01a22caa-bd06-7b20-ab0d-884c7617c617` 达接替阈值、停写释放；现执行 `01a22f9d-5809-72e1-95fd-862bd0ae43b0` resolved/turn均Terra/high、match/continue，service tier priority，总控正式交权，原聊天及引用保留。总控独占plan/README，执行者持产品、execution及串行scoped Git。

第12批P4贯通逐卡map、继承和清除及原确认保存；P5区分策略未发送、未确认、失败、接收；O2返回实际分支登记或创建结果。profile排队回调在真实update前接可选guard，撤权/切项目且未发布时不写本次配置，已发布后变化明确报告已保存。只读搜索误用Windows通配、一次写入锚点不符未写；Panel零上下文选择补丁偏移插错，审diff后以HEAD内存重建index，未覆盖工作树。候选 `Temp/g005-b12-index-ed5y23qx/se` planner compile8/jobs0/prereq[]/hooks zero，build八门exit0/tree confirmed/无超时、Panel模块及渲染3段VM通过；四组2/6/6/2共16通过、fail/cancel/skip0、exit0无超时。第2组首轮exit1、0过6败，假Host缺agentRuntimeDirs；补必要夹具后fix1 6/6，首错及argv/out/err在候选同级，产品未改求绿。SE `67a1b907dfab90a45252508f2149cfb3f68d6e34` commit/push/fetch均exit0且HEAD=origin/master；SFTP未改。

第13批P6保UTF-8字节游标、边界字符和非法字节语义；P7固定项目/client/Worker连接，取消及缓存前复核，不误拦配额或显示名。只读暂存核对曾工作目录拼写错误未启动、git show超Node默认缓冲失败；增大只读缓冲后成功，未改工作树。

唯一候选 `Temp/g005-b13-index-bsg2gdy_/se`，四环境隔离、清Git定位变量、依赖junction；planner compile8/jobs0/prereq[]/hooks zero。build八门exit0、无超时、tree confirmed、jobs[]、overall passed，run.json `simple_cluster/reports/test-workflow/2026-12-01T04-15-42-898Z-39224-build/run.json`；Panel模块及真实渲染3段VM exit0。三组2/1/1共4通过，fail/cancel/skip均0、实际exit0、无超时，无行为首错；完整argv/cwd/out/err/exit在候选同级 `test-01` 至 `test-03`。Python仅抽单函数/import，保留临时脚本及样本。候选构建无真实宿主、Worker、SSH或传输；未发行、安装、Reload或正式UI/MCP验收。

第13批总控审核后SE `d6150648aedd4d361e09e63a452174dd4016ab56` 普通commit/push/fetch均exit0，HEAD=origin/master；原argv与输出在 `Temp/g005-b13-index-bsg2gdy_/git-*`。第14批实施P8/P9/O1：批提交保停止原因与已提交/未知/未发送，操作回执区分本窗口活动、重载观察中断和结果不可用，原业务状态与请求状态分离；真实端未操作。总控接替 `01a22fdc-ad81-7760-9248-6e1d39898c16` 已交权，原执行租约继续。
第14批唯一候选 `Temp/g005-b14-index-y1_8ul7w/se`，隔离四环境及依赖junction；planner compile8/jobs0/prereq[]/hooks zero，build八门exit0、tree confirmed、jobs[]、overall passed，run.json `simple_cluster/reports/test-workflow/2026-12-01T04-37-27-769Z-20816-build/run.json`；Panel模块及真实render3段VM通过。三组6/2/1共9通过、fail/cancel/skip0、exit0无超时，无行为首错，原argv/cwd/out/err在候选同级test-01至03；正式宿主/Worker/SSH未验。
第14批总控审核通过；SE `998185630a1bb72f81a2646ffe1aa20ccd251967` commit/push/fetch均exit0，HEAD=origin/master，原命令和输出在候选同级 `git-*`。三次执行登记归并预检因保守长度断言失败，均未写入；整体归并后UTF8回读通过。

第15批P10复核同步发送前grant及每目标，P11显式派发确认全部Worker准备并逐项授权，独立后台tick保留。V2只读裁定未证实缺陷，不修改、不新增测试。候选 `Temp/g005-b15-index-e1ep58c3/se`：planner compile8/jobs0、build八门和Panel模块及渲染3脚本VM通过；两组最终6/6及6/6，无超时。首组4过2败，fake未模拟发送前错误的sftpNotStarted，补齐后仅复跑两项2/2；第二组5过1败，旧断言未涵盖实际服务器队列连接变化文案，补精确文案后仅复跑1/1；产品未改，原argv/out/err/exit保存在候选同级 test-01/02 及 fix1。两次只读命令因PowerShell变量/Node引号解析失败未写入。总控已审核通过；真实端未验。

第15批打包：SE 0.5.523、SFTP 0.2.123 的tag/Release及目标包路径未占；全局Temp扫描遇拒绝访问后中止，未声称全盘无同名。两仓版本已暂存，各package一次exit0；唯一候选同级 `se-package`/`sftp-package` 原argv/out/err及 `package-identity.json` 保留。SE十三门0/jobs0，SFTP闭包25文件通过。包3177724/349382字节，SHA256 `df0ef39e2abf87f838e4438e04717cc17054200893091d02d376089924d0dc35` / `ef37810915b7c21d69ab1a90ae35408fd4b12988bd75623aafd4a7dad7f8650d`，各有精确文件名checksum。两次登记归并长度断言失败未写；总控核准SFTP包内CRLF与index归一化一致并审核通过，现放行两仓Git，尚未执行，未发行/安装。
