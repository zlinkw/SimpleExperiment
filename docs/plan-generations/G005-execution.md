# G005 执行登记

上限 12000 字，达到 10800 字前全文语义归并。计划与写入边界见 [G005-plan](G005-plan.md)；总控维护计划及索引，执行者维护本登记。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本登记随功能批提交，不另建报告或单独提交。

## 当前状态与保护

第21批唯一执行接替 `01a23120-a8a4-73a0-b59f-38c51621088f/local` 已获总控正式交权，前执行停写释放且旧turn结束，原rollout有引用保留。Q9/Q10/S1静态审后保已有unknown/活动资源的租约条件，补真实目标解析及API到core假端链；未操作真实端。

第21批候选 `Temp/g005-b21-index-hi6ti2c5/sftp`：语法检查通过；第一组6/6通过，汇总代码误按TAP解析Node spec导致COUNT_UNCONFIRMED及汇总脚本exit1，Node实际exit0，未重跑。第二组首轮3过1败、exit1，新增夹具以双LF提取CRLF源码失败；经总控批准仅修锚点，fix1只复验该例1/1通过。10个不同例最终通过，均无超时；原argv/cwd/stdout/stderr/exit与fix1同级保留。未运行build、未操作真实端。

Git写前逐字节比较发现候选extension与saved测试为CRLF、index为LF，遂停下且未提交；总控亲核两者仅换行不同并裁定按现有Windows规范化等价继续，remoteTarLease候选与index逐字节一致。未修改已测候选或重跑。

第21批两仓精确3项普通commit/push/fetch均exit0、HEAD=origin/master：SFTP `be917e0178b2a564b06dc9217498ff8673d8c9eb`，SE `701c6d909ec6de8edaff5e48f0262b029b9add1c`；原argv与退出记录见候选同级 `git21-{sftp,se}-*`。总控已审闭合并放行第22批实现；真实UI/MCP/Worker验收及安装仍延期。

第22批Q12：面板任务、窗口及窗格选择携带原生ID，旧窗格目标首次解析后保存窗口和窗格ID；Agent按窗口ID列举窗格，MCP内部窗口捕获使用原ID。候选 `Temp/g005-b22-index-gtfhrizc/se` build八门及Panel VM通过，前7组21项通过；第8组首轮0/1、exit1，旧fixture期望公开查询隐式采集日志，但该路径现只消费协议2原生状态。用户批准同例保留原观察断言并直接调用现有观察函数，另测原生查询身份及无隐式采集；fix1执行参数误把 `--test-name-pattern` 替为模式并保留另一模式，实际运行该文件唯一1例通过，exit0无超时；总控按真实范围接受，22个不同例最终覆盖通过。首错及复验原argv/stdout/stderr/exit同级 `test-08.*`、`test-08-fix1.*`；SE `4e71cf27c47a364c5987069f57d4ce86ab4bf141` commit/push/fetch均0且HEAD=origin/master，真实端未验。多次只读搜索因PowerShell通配、不存在路径及误仓查询报错，均未写。

累计交付版本同步为SE 0.5.525及SFTP 0.2.125；复用上述SE候选、一次SFTP精确index候选，各package一次exit0。SE 13门、SFTP 25文件闭包与语法通过；ZIP CRC、身份、版本、运行文件、定向秘密检查及SHA通过。包分别3189889字节 `558fcda5853f40ef7590703793e97857426ddf711a02041cb9a6b24e3cebe222`、349877字节 `a06e2308231093aefc26cc5f90d315a80cb257dc0db5a907b121880d35065803`，原证同候选目录 `delivery-*`。选中文件比较首轮因SFTP候选CRLF与index LF的原始字节断言exit1；总控核实两版本文件仅换行差异，按Windows契约继续，不重包。包终审后Git写前 `STOP latest docs bytes` 退出且未提交；总控核G005-plan工作树与index仅CRLF/LF差异，按现有契约继续，原证保留。两仓scoped Git待执行，试行发行待审，安装和正式联合验收延期。

第1至14批已审核并普通 commit/push/fetch；完整旧提交与首错见下及不可变登记。第15批源码闭合：SE `3a0c410d107780ce4295f543ba8190e5e5ec7e80`、SFTP `e200f4bddc32709d35125e3f5abfde5ab0f50e84`，两仓commit/push/fetch均exit0、HEAD=origin/master。

SE 0.5.523、SFTP 0.2.123 试行发行及本机各一次安装已完成，权威 Latest 仍分别为 0.5.483、0.2.118。真实 UI 与 MCP 验收延期至后续批次完成后一并进行；不操作或重载用户窗口。真实 Worker、SSH、GPU、传输、删除、ref 和远端 Agent 部署未获本轮授权且未验证。

保留两仓原 mixed 改动、SE 六项原 dirty dist（`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`）、全部候选、包、临时文件、junction、日志、事故树 `Temp/g005-batch1-index-tkjqy9nc` 及未结算锁。误跑全测含性能与 WSL 私有 tmux，完整子进程退出及间接副作用未知；不动锁、不重启 WSL。20ms queue clear 取消例、completedPlanWorkerMirror busy transfers、planJobDeleteRequeue 并发双击禁复验；workerPreparation 首轮超时后的唯一获准 8 项复验已用，不改旧时限或性能阈值。

第1至5批完整原始事实和首错见不可变SE提交 `53ac786f5f52f35a6504592d7a5a5636288161d9`、`0804a11513899832b7bc446a1c766f9f666bdb89`、`1228a1f05d67f114b2b5af76ffb491151ba9811b`、`b08e2d679e2b712aa185b66d74348e29d27ee961` 中的本登记。更早原证 `C:/Users/ZLK/.codex/archived_sessions/rollout-2026-11-27T11-58-25-01a21b27-8686-7f52-ab7c-6daebab180ec.jsonl`（27456275字节，SHA256 `30a33316425a8d8594577344dca4813f60fcb6a0a91c974dc1f8fc33b41a4e30`），旧加密摘要不可读，原证及物理引用保留。

第16批Q1/Q3 `Temp/g005-b16-index-HGYGSv/se`：组合查询项目围栏、单Worker未核文件语义；planner/build八门/Panel VM及7例通过。legacy index CR尾空白已规范、未覆盖树；登记锚点一次及三次写前长度断言失败未写。SE `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788` commit/push/fetch均0，原证同级 `git16-*`；真实端未验。

第17批Q2 `Temp/g005-b17-index-A0F2xv/se`：单job/合批发送边界守卫，planner/build八门/Panel VM通过。暂存测试重复HEAD已有confirmFixture，静态审后仅移除index重复项；首轮4例2过2败、exit1：失效成员原b批未发、合法兄弟仅c发送；fake inventory缺branch致unknown错位。仅修精确断言/fixture，fix1两败2/2、exit0无超时；原argv/out/err同级 `test-01`/`test-01-fix1`。SE `f4f6d41e9090a643fc368535156b17636075aa8d` commit/push/fetch均0。用户报已装523缺jsonc ./impl/format，原包同缺；17A有界仅加载parser真实exit1 MODULE_NOT_FOUND、无超时，原证 `Temp/g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`；两次登记锚点不符退出1未写。17A候选 `Temp/g005-17a-index-Ciyrsm/se` planner/build八门/Panel VM、JSONC好bundle/坏UMD限定1例通过；SE `1e5fb59f6a4bed2133d25af7b9ce18ca92fadea2` commit/push/fetch均0。当时包前门和新包未验；已装523未替换，真实UI/MCP未验。

第18批Q6/Q7：SE `896352ca079d12bb113c59b37f6bd91d6bda4463` commit/push/fetch exit0，候选 `Temp/g005-b18-index-c4HnJH/se`。首次build exit1、gate02 tsc exit2（Worker可选类型TS2345），定向修身份后build-fix1八门/Panel VM通过；test-01首轮0/2缺fake helper，fix1 2/2；test-02 5/5；test-03首轮5/6假projectId未规范，fix1 1/1；test-04 2/2、test-05 1/1，16不同例最终通过。只读AST/rg及补丁锚点错误、登记长度断言均未写；index空白已规范，原mixed保留。全部首错及完整argv/out/err见同级原日志，真实端未验。


第19批Q4按真实controller/record核显式项目根及持久化后身份，未传root保原入口。候选 `Temp/g005-b19-index-ymnrclw2/sftp` 语法0、13/13通过，日志同级；SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`、SE `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc` 两仓commit/push/fetch exit0且HEAD=origin/master。一次长度断言未写，首次SE预检因总控同步计划导致index比较失败未提交，复检成功，日志同级 `git19-*`；README大小写git add未纳后按tracked readme.md入index。真实传输/取消未验。

第20批Q5已闭合：SE `296674cac9852c9768aa1e1039ca67f7419c82c6`，commit/push/fetch exit0且HEAD=origin/master，原证 `Temp/g005-b20-index-huxyoyhx/git20-*`；按Agent stop/inspect实际SSH、项目/安装/状态根、tmux及inspect端点建立动作投影；ensure/restart/migrate保原完整配置围栏。首次选择legacy index时只读 `git show` 因Node默认缓冲ENOBUFS退出、未写legacy index，增缓冲后成功；总控一次只读rg在SFTP目录查SE路径失败，无写入；唯一候选 `Temp/g005-b20-index-huxyoyhx/se`：planner/build八门及Panel模块/render3 VM exit0；首组3例2过1败、exit1无超时，原窗口fake跨realm直接比较及缺UiCommandCancelled导致ReferenceError；总控准仅修fake并复验该败，原 `test-01` 完整保留。原窗口例fix1 1/1；test-02首轮0/3、exit1为fixture未转译原TypeScript即new Function，fix1 3/3；test-03 1/1。最终7不同例通过、均无超时，首错及原argv/out/err保候选同级。总控归并两次写前长度断言exit1均未写，第一次后误发Git门；暂缓到达时提交推送已完成，提交含原plan/README，未改历史，累计交付同步。真实端未验。

累计交付只读预检：现源523/123，拟524/124，本地及远端同/更高对应补丁tag均未见，同名Release API均404；两仓origin及客户端源与既有GitHub一致。拟输出路径与checksum/.writing当前未占（SFTP候选目录尚不存在），未全局搜索。SE package dry-run compile/post/assemble、jobs0/prereq[]/hooks zero；SFTP package为verify-runtime与组装。两次只读rg引用不存在路径及PowerShell通配错误exit1，登记压缩锚点错误和长度断言各exit1，均未写；524/124各一次package exit0：SE十三门及JSONC真实功能门、SFTP 25文件语法/闭包通过；ZIP CRC/身份及runtime、JSONC字节验证通过。SE包3189354字节 SHA256 `14ce85618481ca2b306b5be99b14a6ec915dc4301218e58b9eeafc2766b6f2fc`；SFTP包349685字节 SHA256 `d336b6afbef25931fd3c9d370acb3a88a24ae6bc0a6f5c34360124ed2758000d`，各checksum绑定文件名，包与原日志 `Temp/g005-b20-index-huxyoyhx/{se,sftp}`及同级。版本源码SE `3a24c2dda0dcd30f698f222f09ccebedcfed8a09`、SFTP `03dea79ca7232fea43d274879354f6cee233ac1b`各commit/push/fetch exit0，HEAD=origin/master。524/124各一次试行Release创建exit0，真实tag/两资产/digest和下载副本逐字节、ZIP CRC/身份验证；普通Latest仍483/118且实际ReleaseClient以523/123、524/124均up_to_date、不降级。原命令/日志 `Temp/g005-b20-index-huxyoyhx/release24-*`，下载 `release24-read-we_nuu0h`；发行前两个404真实exit1。总控已终审发行，转合法等待；最后计划归并又两次写前长度断言exit1未写（第二次人为过紧阈值），此前B20另两次未写均保留。未安装/Reload/真实UI/MCP/Worker，正式联合验收待后续安排。
## 既有批次验证

第1批 cleanupTransferEntry 首测4过1败1取消，后续20004ms超时因果未证；获准修后6/6，原日志 `Temp/g005-cleanup-delegated-c4e76a6ec2d44b459b28e8ab04de5941/stdout.log`。cleanupObserveBatch误跑default-heap规模例不作验收；构建类型错、误跑和锁阻断等首错见不可变登记。第2批原dirty PulledTaskControl差异归零且无事前字节备份，总控核准保当前行为。

第3至6批首错及最终验证原证：第3批 `Temp/g005-batch3-candidate-wzjek3ut`（类型、误选规模例及零选中修复）；第4批 `Temp/g005-batch4-candidate-zce_ov88/{se,sftp}`（archive换行、候选重建）；第5批 `Temp/g005-b5-{se-index-bkhae0wo,sftp-index-e8n3c8nl}` 与 `Temp/g005-b5-{se-env-wur17n2d,sftp-env-px8flev1}`（只读查询错误未写）；第6批 `Temp/g005-b6-candidate-rc7uhe1b/se`（cat-file阻塞后终止自有进程，假路径及旧科研夹具修后通过）。详细日志与原错误保留，真实UI/MCP延期。

## 试行包、发行和安装

521/121各package/install一次exit0、试行非Latest；原证及警告见B5不可变登记、候选 `Temp/g005-b5-{se-index-bkhae0wo,sftp-index-e8n3c8nl}`、远端副本 `Temp/g005-b5-release-read-6nxdnu0k` 和聊天 `01a22b44-53b6-7d21-8a53-1b83efeb4846`。旧CLI退役，旧shim误判见G004及 `690be905`/`0ff5b277`，不恢复或删除。

## 第7至9批实现与验证

第7–9批原证：第7批 `Temp/g005-b7-index-kfgzr7zi/{se,sftp}`，SE build/Panel VM及六组，SFTP两组通过；agentMcpConfiguration跨realm/文案两次4/5、agentBindingScope假helper首轮2/5，修后均5/5；SFTP缺TypeScript后复用依赖。第8批 `Temp/g005-b8-index-e1xkib__/se`，Panel锚点不唯一及补丁空块失败未写，planner/build/VM、九组38项通过。第9批 `Temp/g005-b9-se-index-wHOGuw`、`Temp/g005-b9-sftp-index-JJWqc9`，误写十个 `Temp/g005-b9-{configureCodeSyncIncludes,listSyncScopeUnion,refreshSyncScopeMetadata,refreshPlanArtifactSyncStatus,syncPendingPlanArtifacts}-{head,work}.txt` 保留；搜索、补丁和文档锚点错误未写，index换行已修，SE build/VM、SFTP语法和13组40项最终通过，第8组首轮2过3败因fake缺协议2 command，fix1 5/5。三批完整日志、实际argv和提交见不可变B15登记，真实端未验。

## 第10批闭合及历史实施事实

第10批源码、52项、build/VM、包、试行发行、安装与首错原文保不可变SE提交 2f27b393080fd2854bb9af5fd79a57b60ad2ed85 的本登记及候选 Temp/g005-b10-index-4K6UlU；真实UI/MCP和Worker未验。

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
