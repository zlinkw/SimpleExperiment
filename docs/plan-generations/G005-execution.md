# G005 执行登记

上限 12000 字，达到 10800 字前全文语义归并。计划与写入边界见 [G005-plan](G005-plan.md)；总控维护计划及索引，执行者维护本登记。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本登记随功能批提交，不另建报告或单独提交。

## 当前状态与保护

第1至14批已审核并普通 commit/push/fetch；完整旧提交与首错见下及不可变登记。第15批源码闭合：SE `3a0c410d107780ce4295f543ba8190e5e5ec7e80`、SFTP `e200f4bddc32709d35125e3f5abfde5ab0f50e84`，两仓commit/push/fetch均exit0、HEAD=origin/master。

SE 0.5.523、SFTP 0.2.123 试行发行及本机各一次安装已完成，权威 Latest 仍分别为 0.5.483、0.2.118。真实 UI 与 MCP 验收延期至后续批次完成后一并进行；不操作或重载用户窗口。真实 Worker、SSH、GPU、传输、删除、ref 和远端 Agent 部署未获本轮授权且未验证。

保留两仓原 mixed 改动、SE 六项原 dirty dist（`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`）、全部候选、包、临时文件、junction、日志、事故树 `Temp/g005-batch1-index-tkjqy9nc` 及未结算锁。误跑全测含性能与 WSL 私有 tmux，完整子进程退出及间接副作用未知；不动锁、不重启 WSL。20ms queue clear 取消例、completedPlanWorkerMirror busy transfers、planJobDeleteRequeue 并发双击禁复验；workerPreparation 首轮超时后的唯一获准 8 项复验已用，不改旧时限或性能阈值。

第1至5批完整原始事实和首错见不可变SE提交 `53ac786f5f52f35a6504592d7a5a5636288161d9`、`0804a11513899832b7bc446a1c766f9f666bdb89`、`1228a1f05d67f114b2b5af76ffb491151ba9811b`、`b08e2d679e2b712aa185b66d74348e29d27ee961` 中的本登记。更早原证 `C:/Users/ZLK/.codex/archived_sessions/rollout-2026-11-27T11-58-25-01a21b27-8686-7f52-ab7c-6daebab180ec.jsonl`（27456275字节，SHA256 `30a33316425a8d8594577344dca4813f60fcb6a0a91c974dc1f8fc33b41a4e30`），旧加密摘要不可读，原证及物理引用保留。

第16批Q1/Q3 `Temp/g005-b16-index-HGYGSv/se`：组合查询项目围栏、单Worker未核文件语义；planner/build八门/Panel VM及7例通过。legacy index CR尾空白已规范、未覆盖树；登记锚点一次及三次写前长度断言失败未写。SE `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788` commit/push/fetch均0，原证同级 `git16-*`；真实端未验。

第17批Q2 `Temp/g005-b17-index-A0F2xv/se`：单job/合批发送边界守卫，planner/build八门/Panel VM通过。暂存测试重复HEAD已有confirmFixture，静态审后仅移除index重复项；首轮4例2过2败、exit1：失效成员原b批未发、合法兄弟仅c发送；fake inventory缺branch致unknown错位。仅修精确断言/fixture，fix1两败2/2、exit0无超时；原argv/out/err同级 `test-01`/`test-01-fix1`。SE `f4f6d41e9090a643fc368535156b17636075aa8d` commit/push/fetch均0。用户报已装523缺jsonc ./impl/format，原包同缺；17A有界仅加载parser真实exit1 MODULE_NOT_FOUND、无超时，原证 `Temp/g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`；两次登记锚点不符退出1未写。17A候选 `Temp/g005-17a-index-Ciyrsm/se` planner/build八门/Panel VM、JSONC好bundle/坏UMD限定1例通过；SE `1e5fb59f6a4bed2133d25af7b9ce18ca92fadea2` commit/push/fetch均0。当时包前门和新包未验；已装523未替换，真实UI/MCP未验。

第18批Q6/Q7已闭合：SE `896352ca079d12bb113c59b37f6bd91d6bda4463`，commit/push/fetch均exit0、HEAD=origin/master，证据见候选同级 `git18-*`；保留原生路径人审和实际后台队列，MCP请求不借单次授权派发无关任务。一次只读AST命令因PowerShell引号错误退出1、未写；修正后成功。首次cached diff-check发现legacy空白行，仅规范该处；一次登记归并长度断言失败未写，保原mixed。返修时一次rg通配/错误路径exit1、一次补丁锚点不匹配exit1均未写；首次候选 `Temp/g005-b18-index-c4HnJH/se` build exit1，gate02 tsc exit2：JobAvailability两处Worker可选类型TS2345；run.json及build原日志同级保留，后续门未跑。定向要求Worker与command同时存在才查终态，未派双空保留；原候选build-fix1八门及Panel VM通过，原日志同级。首组test-01 exit1、0/2，假Host缺declaredTaskCompletionMessages；实际写入仅内存fake。补pending无完成提示的夹具后test-01-fix1 2/2、test-02 5/5通过；test-03首轮5/6、exit1，实际路由例请求状态failed但原断言未输出原因。总控核夹具projectId未规范化，修该例并保失败view后test-03-fix1 1/1；test-04 2/2、test-05 1/1，五组最终16个不同例通过，均无超时。所有首错及argv/out/err同候选原test-01、test-01-fix1、test-02、test-03、test-03-fix1、test-04、test-05保留；真实端未验。


第19批Q4按真实controller/record核显式项目根及持久化后身份，未传root保原入口。候选 `Temp/g005-b19-index-ymnrclw2/sftp` 语法0、13/13通过，日志同级；SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`、SE `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc` 两仓commit/push/fetch exit0且HEAD=origin/master。一次长度断言未写，首次SE预检因总控同步计划导致index比较失败未提交，复检成功，日志同级 `git19-*`；README大小写git add未纳后按tracked readme.md入index。真实传输/取消未验。

第20批Q5已闭合：SE `296674cac9852c9768aa1e1039ca67f7419c82c6`，commit/push/fetch exit0且HEAD=origin/master，原证 `Temp/g005-b20-index-huxyoyhx/git20-*`；按Agent stop/inspect实际SSH、项目/安装/状态根、tmux及inspect端点建立动作投影；ensure/restart/migrate保原完整配置围栏。首次选择legacy index时只读 `git show` 因Node默认缓冲ENOBUFS退出、未写legacy index，增缓冲后成功；总控一次只读rg在SFTP目录查SE路径失败，无写入；唯一候选 `Temp/g005-b20-index-huxyoyhx/se`：planner/build八门及Panel模块/render3 VM exit0；首组3例2过1败、exit1无超时，原窗口fake跨realm直接比较及缺UiCommandCancelled导致ReferenceError；总控准仅修fake并复验该败，原 `test-01` 完整保留。原窗口例fix1 1/1；test-02首轮0/3、exit1为fixture未转译原TypeScript即new Function，fix1 3/3；test-03 1/1。最终7不同例通过、均无超时，首错及原argv/out/err保候选同级。总控归并两次写前长度断言exit1均未写，第一次后误发Git门；暂缓到达时提交推送已完成，提交含原plan/README，未改历史，累计交付同步。真实端未验。

累计交付只读预检：现源523/123，拟524/124，本地及远端同/更高对应补丁tag均未见，同名Release API均404；两仓origin及客户端源与既有GitHub一致。拟输出路径与checksum/.writing当前未占（SFTP候选目录尚不存在），未全局搜索。SE package dry-run compile/post/assemble、jobs0/prereq[]/hooks zero；SFTP package为verify-runtime与组装。两次只读rg引用不存在路径及PowerShell通配错误exit1，登记压缩锚点错误和长度断言各exit1，均未写；524/124各一次package exit0：SE十三门及JSONC真实功能门、SFTP 25文件语法/闭包通过；ZIP CRC/身份及runtime、JSONC字节验证通过。SE包3189354字节 SHA256 `14ce85618481ca2b306b5be99b14a6ec915dc4301218e58b9eeafc2766b6f2fc`；SFTP包349685字节 SHA256 `d336b6afbef25931fd3c9d370acb3a88a24ae6bc0a6f5c34360124ed2758000d`，各checksum绑定文件名，包与原日志 `Temp/g005-b20-index-huxyoyhx/{se,sftp}`及同级。总控审核通过，版本Git已获准尚未执行；未获准发行/安装。
## 既有批次验证

第1批 cleanupTransferEntry 首测4过1败1取消，后续20004ms超时因果未证；获准修后6/6，原日志 `Temp/g005-cleanup-delegated-c4e76a6ec2d44b459b28e8ab04de5941/stdout.log`。cleanupObserveBatch误跑default-heap规模例不作验收；构建类型错、误跑和锁阻断等首错见不可变登记。第2批原dirty PulledTaskControl差异归零且无事前字节备份，总控核准保当前行为。

第3至6批首错及最终验证原证：第3批 `Temp/g005-batch3-candidate-wzjek3ut`（类型、误选规模例及零选中修复）；第4批 `Temp/g005-batch4-candidate-zce_ov88/{se,sftp}`（archive换行、候选重建）；第5批 `Temp/g005-b5-{se-index-bkhae0wo,sftp-index-e8n3c8nl}` 与 `Temp/g005-b5-{se-env-wur17n2d,sftp-env-px8flev1}`（只读查询错误未写）；第6批 `Temp/g005-b6-candidate-rc7uhe1b/se`（cat-file阻塞后终止自有进程，假路径及旧科研夹具修后通过）。详细日志与原错误保留，真实UI/MCP延期。

## 试行包、发行和安装

521/121各package/install一次exit0、试行非Latest；原证及警告见B5不可变登记、候选 `Temp/g005-b5-{se-index-bkhae0wo,sftp-index-e8n3c8nl}`、远端副本 `Temp/g005-b5-release-read-6nxdnu0k` 和聊天 `01a22b44-53b6-7d21-8a53-1b83efeb4846`。旧CLI退役，旧shim误判见G004及 `690be905`/`0ff5b277`，不恢复或删除。

## 第7至9批实现与验证

第7–9批原证：第7批 `Temp/g005-b7-index-kfgzr7zi/{se,sftp}`，SE build/Panel VM及六组，SFTP两组通过；agentMcpConfiguration跨realm/文案两次4/5、agentBindingScope假helper首轮2/5，修后均5/5；SFTP缺TypeScript后复用依赖。第8批 `Temp/g005-b8-index-e1xkib__/se`，Panel锚点不唯一及补丁空块失败未写，planner/build/VM、九组38项通过。第9批 `Temp/g005-b9-se-index-wHOGuw`、`Temp/g005-b9-sftp-index-JJWqc9`，误写十个 `Temp/g005-b9-{configureCodeSyncIncludes,listSyncScopeUnion,refreshSyncScopeMetadata,refreshPlanArtifactSyncStatus,syncPendingPlanArtifacts}-{head,work}.txt` 保留；搜索、补丁和文档锚点错误未写，index换行已修，SE build/VM、SFTP语法和13组40项最终通过，第8组首轮2过3败因fake缺协议2 command，fix1 5/5。三批完整日志、实际argv和提交见不可变B15登记，真实端未验。

## 第10批闭合及历史实施事实

传输恢复、确认路径清理和MCP仅假端验证。初始522/122 tag查询exit0无匹配，Release API均404/exit1；只读搜索误用通配和仓库路径报错未写。选择暂存时旧用例不存在，AST查找exit1，前两blob已暂存、目标未写，选新增例后exit0；两份测试index行尾空白已规范LF。初审修结算身份与远端tar租约/SSH复查，SFTP查找TypeScript失败后复用SE依赖。

唯一候选 `Temp/g005-b10-index-4K6UlU/{se,sftp}`；planner compile8、jobs/prereq/hooks 0，SE build八门exit0/tree confirmed、Panel模块与三段VM通过，SFTP语法0。十四组13/5/2/1/3/1/3/1/5/4/1/9/2/2共52通过；argv及日志在同级 `logs`，run.json为 `se/simple_cluster/reports/test-workflow/2026-11-30T16-02-40-510Z-21156-build/run.json`。第2组首轮3过2败、fix1 4过1败（旧退役工具、缺能力和授权夹具），fix2 5/5；第5组首轮及fix1均2过1败（旧审核夹具、跨VM数组），fix2 3/3。首组真实13通过但spec汇总误认0，修汇总未复跑；索引脚本首轮误找修正stdout exit1，改用原stdout。保原断言和日志，未改生产求绿；非dist输入一致。

同候选各package一次exit0，SE十三门及SFTP闭包通过；包字节、SHA256、ZIP身份及完整原证在 `Temp/g005-b10-index-4K6UlU` 同级 `logs/package-*` 与不可变SE提交 `2f27b393080fd2854bb9af5fd79a57b60ad2ed85` 本登记中保留，SFTP未npm build。

源码SE `29613f34365c06117737efdacd291d9e3f9762ea`、SFTP `ea8345e3383283144b7d482c2c819964b0e2988b`均commit/push/fetch exit0且HEAD=origin/master；[SE v0.5.522](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.522)、[SFTP v0.2.122](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.122)各一次试行发行，非Latest，资产/下载副本 `Temp/g005-b10-index-4K6UlU/temp/release-read-c9Sso1` 与原包一致；实际客户端不降级且Latest仍483/118。原argv和输出 `logs/release-*`。随后各一次install:latest exit0，均有Node `url.parse` deprecation warning；安装版本及simpleex-mcp入口存在，日志 `logs/install-*`。未Reload或真实UI/MCP、Worker/SSH验收。

## 第11至13批实施与验证

第11批P1–P3/V1复用槽锁双页审核、直连guard、当前job产物与MCP；补未发送结算和回执，unknown不重发。补丁锚点不符未写、只读比较引号SyntaxError修后0。候选 `Temp/g005-b11-index-oxgjevar/{se,sftp}`，planner/build八门/Panel VM/SFTP语法通过，8组5/3/7/1/1/4/1/2共24通过无超时；首组真实5通过但汇总误识提前停，修汇总仅跑其余7组；原argv/out/err/exit及run.json同级。SFTP未build/verify-runtime/package。SE `2f27b393080fd2854bb9af5fd79a57b60ad2ed85`、SFTP `c064dba3d7482025fe9cc32c6753c2dc34adff2f` 各commit/push/fetch exit0、HEAD=origin/master；fetch自动取得已有522/122 tag，未改远端tag。

前执行 `01a22caa-bd06-7b20-ab0d-884c7617c617` 达接替阈值、停写释放；现执行 `01a22f9d-5809-72e1-95fd-862bd0ae43b0` resolved/turn均Terra/high、match/continue，service tier priority，总控正式交权，原聊天及引用保留。总控独占plan/README，执行者持产品、execution及串行scoped Git。

第12批 `Temp/g005-b12-index-ed5y23qx/se`：planner/build八门/Panel VM、16项最终通过；第二组首轮0/6因fake缺agentRuntimeDirs，fix1 6/6；Windows通配与写入锚点失败未写，Panel暂存错位从HEAD重建index未覆盖树。SE `67a1b907dfab90a45252508f2149cfb3f68d6e34` commit/push/fetch均0，SFTP未改。

第13批P6保UTF-8游标，P7固定项目/client/Worker。只读核对目录拼错未启动、git show超缓冲失败，修后成功未改树。候选 `Temp/g005-b13-index-bsg2gdy_/se`：planner/build八门及Panel VM通过，三组2/1/1通过，无超时或行为首错；完整argv/日志同级，run.json `simple_cluster/reports/test-workflow/2026-12-01T04-15-42-898Z-39224-build/run.json`。Python仅抽函数/import，脚本样本保留，真实端未验。

第13批总控审核后SE `d6150648aedd4d361e09e63a452174dd4016ab56` 普通commit/push/fetch均exit0，HEAD=origin/master；原argv与输出在 `Temp/g005-b13-index-bsg2gdy_/git-*`。第14批实施P8/P9/O1：批提交保停止原因与已提交/未知/未发送，操作回执区分本窗口活动、重载观察中断和结果不可用，原业务状态与请求状态分离；真实端未操作。总控接替 `01a22fdc-ad81-7760-9248-6e1d39898c16` 已交权，原执行租约继续。
第14批 `Temp/g005-b14-index-y1_8ul7w/se`：planner/build/Panel VM及三组9项通过，无行为首错；完整argv/日志和run.json保留同级，真实端未验。
第14批总控审核通过；SE `998185630a1bb72f81a2646ffe1aa20ccd251967` commit/push/fetch均exit0，HEAD=origin/master，原命令和输出在候选同级 `git-*`。三次执行登记归并预检因保守长度断言失败，均未写入；整体归并后UTF8回读通过。

第15批P10/P11及V2：候选 `Temp/g005-b15-index-e1ep58c3/se`，planner/build八门、Panel VM和两组各6例最终通过。首组4过2败因fake未模拟sftpNotStarted，fix1仅2/2；第二组5过1败因连接变化文案，fix1仅1/1。原日志同级，未改生产求绿；两次只读命令解析失败未写。V2只读未证实缺陷，真实端未验。

第15批打包：523/123同名tag、Release及目标包路径未占；全局Temp搜索拒绝访问中止，不声称全盘无同名。两仓各package一次exit0，SE十三门、SFTP闭包25文件通过；原argv/out/err及 `package-identity.json` 在 `Temp/g005-b15-index-e1ep58c3` 同级。包3177724/349382字节，SHA256 `df0ef39e2abf87f838e4438e04717cc17054200893091d02d376089924d0dc35` / `ef37810915b7c21d69ab1a90ae35408fd4b12988bd75623aafd4a7dad7f8650d`，均有精确文件名checksum。两次登记长度断言失败未写；总控核准SFTP包内CRLF与index归一化一致。

第15批两仓源码闭合原argv/out/err见 `Temp/g005-b15-index-e1ep58c3/{se,sftp}-git-*`。523/123试行Release各绑定对应提交、prerelease非Latest，下载包与原包及checksum字节一致；普通更新真实客户端核483/118且不降级，原证同级 `release-*`、`release-read-t8n8t9zn`。两个唯一候选各一次 install:latest exit0，code清单和磁盘身份核523/123；稳定simpleex-mcp入口、resolver导出及523服务/LocalApiClient只读核实，无握手。两次安装均有Node url.parse deprecation warning，完整argv/out/err同级 `install-*`。读取不存在的SE安装脚本及一次登记归并长度预检失败均未写；未Reload，真实UI/MCP及Worker未验。
