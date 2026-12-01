# G005 执行登记

上限 12000 字，达到 10800 字前全文语义归并。计划与写入边界见 [G005-plan](G005-plan.md)；总控维护计划及索引，执行者维护本登记。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本登记随功能批提交，不另建报告或单独提交。

## 当前状态与保护

用户已批准Q13–Q26及S3连续实施；B23通过终审并完成SE普通Git，B24 Q18/Q21/Q20/Q13已通过有限检查及总控终审，现进入两仓scoped Git门。Q17原派单将延期记录称为待清活动目标，与已发HEAD不符：`DistributedPlanQueue.ts:1807–1829` 不返回退役deferred，`legacy.ts:20354–20355` 不调度或改写；`stopAllPlansFromUi` 曾枚举非superseded记录的PLAN名不等于可删除它们。总控裁定只处理真实pending及现有活动，保留退役历史；本次为方案语义校正，非运行失败。真实端、安装和正式验收仍未执行。

B24总控静态审查发现新项目测试给出的server.remotePath与顶层remotePath冲突，检查前仅修fixture输入，保留冲突拒绝并比较预览和执行完整连接及路径；未发生行为失败。已放有限集中检查，真实结果以下一条原证为准。

B24唯一候选 `Temp/g005-b24-index-h7ad51qn`：SE checkout-index exit0，首次junction命令将路径置于PowerShell -Command后的$args，New-Item报Path is null、exit1；原 `junction-se.{json,out,err}` 保留，总控核路径后裁定同根修正。junction-se-fix1 exit0并核LinkType Junction/Target为原SE node_modules；非产品或行为测试首败。

B24两仓同根精确候选集中检查：SFTP extension与测试、SE测试 node --check 均0；SFTP test-a 4/4、SE test-b精确1/1，均exit0、无失败/取消/跳过/超时。原argv/cwd/out/err/exit在上述候选根 syntax-*、test-{a,b}.{json,out,err}。SE本批无产品变更，复用B23 build/Panel VM；未验真实UI/MCP/Worker或安装。总控已终审通过并放行Git，实际提交与推送尚待执行。

B24选择暂存两处上传ID微调时，首个索引脚本误按工作树相对index的diff行号匹配HEAD行号，断言退出1，未执行索引写；随后从现有index精确替换两处并成功写入。未运行行为测试/build，未触真实端。

B23 SE commit `6565b9902e910706a169920cf564bac74080bba9`，push/fetch均0，HEAD=origin/master，14项；实际原证为 `Temp/g005-b23-index-8hldkevb/01-branch` 至 `16-commit-scope` 的 .json/.out/.err。首次未引号 `@{upstream}` 的 PowerShell ParserError exit1，进程未启动；新总控因交包误加 git23 前缀读取 ENOENT exit1，随后核实实际文件并完成终审。原记录保留。

B23已接入登记移除、整批PLAN停止和主动本地分支/HEAD核对，保原确认及结果。`all`包含blocked与pending，退役deferred不进入活动目标；已发旧 `planStopClear.test.js` 有期望删除退役deferred的旧例，本批未改变或运行。集中build和指定假端用例结果见下，真实端尚未验证。

总控首审后补充批次实际执行与队列发布前的授权/取消检查；已开始的停止与已返回的回执在行结果中区分保留。HEAD核对返回完整失败项，Panel仍按原规则限量展示。真实调用链和SDK schema假端用例已按限定范围检查，总控终审通过。

增量静态复审接受并放行集中检查：写入等待假端增加确定性提前结束诊断，去除已由current执行的重复授权检查；实际执行与发布前检查保留。构建及指定用例结果以本批原始输出为准。

B23候选 `Temp/g005-b23-index-8hldkevb/se`：planner jobs0、build八门及Panel模块/render三脚本VM通过；A组5/5。B组首轮2过1败、exit1无超时，失败为Panel假端缺 `mcpInvocation`；总控裁定补该假端及空本地操作读取，保原断言并定向复验。原 `test-b.*` 保留。

B组fix1仍0/1、exit1，因HEAD候选fixture缺项目上下文；总控此前误将mixed工作树依赖与旧断言视为候选已有。按已发异步窗口进度和本机完成事实契约，定向补足假端依赖、有效协议字段与实际结果字段；原首错和fix1均保留，未改生产或超时。

B组fix2 1/1通过；C组首轮1过1败、exit1无超时，新调用链例因fake任务缺正式入队声明未到产品动作。按总控裁定只将该例改为真实enqueuePlan与合法协议2声明，保原断言，fix1 1/1通过；首错 `test-c.*` 保留。十个不同用例最终均通过，真实UI/MCP/Worker未验。

第21批唯一执行接替 `01a23120-a8a4-73a0-b59f-38c51621088f/local` 已获总控正式交权，前执行停写释放且旧turn结束，原rollout有引用保留。Q9/Q10/S1静态审后保已有unknown/活动资源的租约条件，补真实目标解析及API到core假端链；未操作真实端。

第21批候选 `Temp/g005-b21-index-hi6ti2c5/sftp`：语法检查通过；第一组6/6通过，汇总代码误按TAP解析Node spec导致COUNT_UNCONFIRMED及汇总脚本exit1，Node实际exit0，未重跑。第二组首轮3过1败、exit1，新增夹具以双LF提取CRLF源码失败；经总控批准仅修锚点，fix1只复验该例1/1通过。10个不同例最终通过，均无超时；原argv/cwd/stdout/stderr/exit与fix1同级保留。未运行build、未操作真实端。

Git写前逐字节比较发现候选extension与saved测试为CRLF、index为LF，遂停下且未提交；总控亲核两者仅换行不同并裁定按现有Windows规范化等价继续，remoteTarLease候选与index逐字节一致。未修改已测候选或重跑。

第21批两仓精确3项普通commit/push/fetch均exit0、HEAD=origin/master：SFTP `be917e0178b2a564b06dc9217498ff8673d8c9eb`，SE `701c6d909ec6de8edaff5e48f0262b029b9add1c`；原argv与退出记录见候选同级 `git21-{sftp,se}-*`。总控已审闭合并放行第22批实现；真实UI/MCP/Worker验收及安装仍延期。

第22批Q12：面板任务、窗口及窗格选择携带原生ID，旧窗格目标首次解析后保存窗口和窗格ID；Agent按窗口ID列举窗格，MCP内部窗口捕获使用原ID。候选 `Temp/g005-b22-index-gtfhrizc/se` build八门及Panel VM通过，前7组21项通过；第8组首轮0/1、exit1，旧fixture期望公开查询隐式采集日志，但该路径现只消费协议2原生状态。用户批准同例保留原观察断言并直接调用现有观察函数，另测原生查询身份及无隐式采集；fix1执行参数误把 `--test-name-pattern` 替为模式并保留另一模式，实际运行该文件唯一1例通过，exit0无超时；总控按真实范围接受，22个不同例最终覆盖通过。首错及复验原argv/stdout/stderr/exit同级 `test-08.*`、`test-08-fix1.*`；SE `4e71cf27c47a364c5987069f57d4ce86ab4bf141` commit/push/fetch均0且HEAD=origin/master，真实端未验。多次只读搜索因PowerShell通配、不存在路径及误仓查询报错，均未写。

累计交付SE 0.5.525及SFTP 0.2.125各package一次exit0；SE 13门、SFTP 25文件闭包与语法、ZIP CRC、身份、运行文件、定向秘密检查及SHA通过。包3189889字节 `558fcda5853f40ef7590703793e97857426ddf711a02041cb9a6b24e3cebe222`、349877字节 `a06e2308231093aefc26cc5f90d315a80cb257dc0db5a907b121880d35065803`；原证 `Temp/g005-b22-index-gtfhrizc/delivery-*`。选中文件比较首轮因SFTP候选CRLF与index LF的原始字节断言exit1；Git写前 `STOP latest docs bytes` 退出且未提交，计划工作树CRLF与index LF；总控核实两者仅换行差异并准继续，原证保留。SE `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26`、SFTP `ab40de3a0ab8358ee317986bea669f82cfdd10de` 各commit/push/fetch均0且HEAD=origin/master。两个试行Release各创建exit0，真实tag/两资产/digest、下载逐字节、CRC及身份通过；Latest仍483/118，真实win32-x64客户端以523/123和525/125均up_to_date、不降级。发行前两次404为真实exit1；原说明、命令、下载和核验在同级 `delivery-release-*`、`delivery-release-read-tdfa08kf`。524/124和525/125未安装，已装仍523/123；未Reload，真实UI/MCP/Worker验收延期。

第1至14批已审核并普通 commit/push/fetch；完整旧提交与首错见下及不可变登记。第15批源码闭合：SE `3a0c410d107780ce4295f543ba8190e5e5ec7e80`、SFTP `e200f4bddc32709d35125e3f5abfde5ab0f50e84`，两仓commit/push/fetch均exit0、HEAD=origin/master。

SE 0.5.523、SFTP 0.2.123 试行发行及本机各一次安装已完成，权威 Latest 仍分别为 0.5.483、0.2.118。真实 UI 与 MCP 验收延期至后续批次完成后一并进行；不操作或重载用户窗口。真实 Worker、SSH、GPU、传输、删除、ref 和远端 Agent 部署未获本轮授权且未验证。

保留两仓原 mixed 改动、SE 六项原 dirty dist（`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`）、全部候选、包、临时文件、junction、日志、事故树 `Temp/g005-batch1-index-tkjqy9nc` 及未结算锁。误跑全测含性能与 WSL 私有 tmux，完整子进程退出及间接副作用未知；不动锁、不重启 WSL。20ms queue clear 取消例、completedPlanWorkerMirror busy transfers、planJobDeleteRequeue 并发双击禁复验；workerPreparation 首轮超时后的唯一获准 8 项复验已用，不改旧时限或性能阈值。

第1至5批完整原始事实和首错见不可变SE提交 `53ac786f5f52f35a6504592d7a5a5636288161d9`、`0804a11513899832b7bc446a1c766f9f666bdb89`、`1228a1f05d67f114b2b5af76ffb491151ba9811b`、`b08e2d679e2b712aa185b66d74348e29d27ee961` 中的本登记。更早原证 `C:/Users/ZLK/.codex/archived_sessions/rollout-2026-11-27T11-58-25-01a21b27-8686-7f52-ab7c-6daebab180ec.jsonl`（27456275字节，SHA256 `30a33316425a8d8594577344dca4813f60fcb6a0a91c974dc1f8fc33b41a4e30`），旧加密摘要不可读，原证及物理引用保留。

第16批Q1/Q3 `Temp/g005-b16-index-HGYGSv/se`：组合查询项目围栏、单Worker未核文件语义；planner/build八门/Panel VM及7例通过。legacy index CR尾空白已规范、未覆盖树；登记锚点一次及三次写前长度断言失败未写。SE `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788` commit/push/fetch均0，原证同级 `git16-*`；真实端未验。

第17批Q2 `Temp/g005-b17-index-A0F2xv/se`：单job/合批发送边界守卫，planner/build八门/Panel VM通过。暂存测试重复HEAD已有confirmFixture，静态审后仅移除index重复项；首轮4例2过2败、exit1：失效成员原b批未发、合法兄弟仅c发送；fake inventory缺branch致unknown错位。仅修精确断言/fixture，fix1两败2/2、exit0无超时；原argv/out/err同级 `test-01`/`test-01-fix1`。SE `f4f6d41e9090a643fc368535156b17636075aa8d` commit/push/fetch均0。用户报已装523缺jsonc ./impl/format，原包同缺；17A有界仅加载parser真实exit1 MODULE_NOT_FOUND、无超时，原证 `Temp/g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`；两次登记锚点不符退出1未写。17A候选 `Temp/g005-17a-index-Ciyrsm/se` planner/build八门/Panel VM、JSONC好bundle/坏UMD限定1例通过；SE `1e5fb59f6a4bed2133d25af7b9ce18ca92fadea2` commit/push/fetch均0。当时包前门和新包未验；已装523未替换，真实UI/MCP未验。

第18批Q6/Q7：SE `896352ca079d12bb113c59b37f6bd91d6bda4463` commit/push/fetch exit0，候选 `Temp/g005-b18-index-c4HnJH/se`。首次build exit1、gate02 tsc exit2（Worker可选类型TS2345），定向修身份后build-fix1八门/Panel VM通过；test-01首轮0/2缺fake helper，fix1 2/2；test-02 5/5；test-03首轮5/6假projectId未规范，fix1 1/1；test-04 2/2、test-05 1/1，16不同例最终通过。只读AST/rg及补丁锚点错误、登记长度断言均未写；index空白已规范，原mixed保留。全部首错及完整argv/out/err见同级原日志，真实端未验。


第19批Q4按真实controller/record核显式项目根及持久化后身份，未传root保原入口。候选 `Temp/g005-b19-index-ymnrclw2/sftp` 语法0、13/13通过，日志同级；SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`、SE `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc` 两仓commit/push/fetch exit0且HEAD=origin/master。一次长度断言未写，首次SE预检因总控同步计划导致index比较失败未提交，复检成功，日志同级 `git19-*`；README大小写git add未纳后按tracked readme.md入index。真实传输/取消未验。

第20批Q5已闭合：SE `296674cac9852c9768aa1e1039ca67f7419c82c6`，commit/push/fetch exit0且HEAD=origin/master，原证 `Temp/g005-b20-index-huxyoyhx/git20-*`；按Agent stop/inspect实际SSH、项目/安装/状态根、tmux及inspect端点建立动作投影；ensure/restart/migrate保原完整配置围栏。首次选择legacy index时只读 `git show` 因Node默认缓冲ENOBUFS退出、未写legacy index，增缓冲后成功；总控一次只读rg在SFTP目录查SE路径失败，无写入；唯一候选 `Temp/g005-b20-index-huxyoyhx/se`：planner/build八门及Panel模块/render3 VM exit0；首组3例2过1败、exit1无超时，原窗口fake跨realm直接比较及缺UiCommandCancelled导致ReferenceError；总控准仅修fake并复验该败，原 `test-01` 完整保留。原窗口例fix1 1/1；test-02首轮0/3、exit1为fixture未转译原TypeScript即new Function，fix1 3/3；test-03 1/1。最终7不同例通过、均无超时，首错及原argv/out/err保候选同级。总控归并两次写前长度断言exit1均未写，第一次后误发Git门；暂缓到达时提交推送已完成，提交含原plan/README，未改历史，累计交付同步。真实端未验。

累计交付524/124各一次package、commit/push/fetch及试行Release均exit0；SE十三门及JSONC功能、SFTP25文件闭包、ZIP身份及下载字节通过，普通Latest仍483/118且客户端不降级。版本源码SE `3a24c2dda0dcd30f698f222f09ccebedcfed8a09`、SFTP `03dea79ca7232fea43d274879354f6cee233ac1b`；包、SHA和原日志保 `Temp/g005-b20-index-huxyoyhx/{se,sftp}` 及 `release24-*`，下载 `release24-read-we_nuu0h`，完整历史另见不可变SE提交 `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26`。发行前两个404真实exit1；只读rg错误、登记锚点及多次长度断言失败未写；未安装/Reload/真实UI/MCP/Worker。
## 既有批次验证

第1批 cleanupTransferEntry 首测4过1败1取消，后续20004ms超时因果未证；获准修后6/6，原日志 `Temp/g005-cleanup-delegated-c4e76a6ec2d44b459b28e8ab04de5941/stdout.log`。cleanupObserveBatch误跑default-heap规模例不作验收；构建类型错、误跑和锁阻断等首错见不可变登记。第2批原dirty PulledTaskControl差异归零且无事前字节备份，总控核准保当前行为。

第3至6批首错及最终验证原证：第3批 `Temp/g005-batch3-candidate-wzjek3ut`（类型、误选规模例及零选中修复）；第4批 `Temp/g005-batch4-candidate-zce_ov88/{se,sftp}`（archive换行、候选重建）；第5批 `Temp/g005-b5-{se-index-bkhae0wo,sftp-index-e8n3c8nl}` 与 `Temp/g005-b5-{se-env-wur17n2d,sftp-env-px8flev1}`（只读查询错误未写）；第6批 `Temp/g005-b6-candidate-rc7uhe1b/se`（cat-file阻塞后终止自有进程，假路径及旧科研夹具修后通过）。详细日志与原错误保留，真实UI/MCP延期。

## 试行包、发行和安装

521/121各package/install一次exit0、试行非Latest；原证及警告见B5不可变登记、候选 `Temp/g005-b5-{se-index-bkhae0wo,sftp-index-e8n3c8nl}`、远端副本 `Temp/g005-b5-release-read-6nxdnu0k` 和聊天 `01a22b44-53b6-7d21-8a53-1b83efeb4846`。旧CLI退役，旧shim误判见G004及 `690be905`/`0ff5b277`，不恢复或删除。

## 第7至15批历史原证

第7–15批各批源码、完整校验、真实首错及退出、候选路径、发行安装和未验事项保存在不可变 SE `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26` 的本登记；该提交未改原始证据。第7批原候选 `Temp/g005-b7-index-kfgzr7zi`（夹具跨realm、文案与假helper失败后修复），第8批 `Temp/g005-b8-index-e1xkib__`（锚点失败未写），第9批 `Temp/g005-b9-{se-index-wHOGuw,sftp-index-JJWqc9}`（误写十个Temp文本保留，fake协议身份失败后修复），第10批 `Temp/g005-b10-index-4K6UlU`，第11批 `Temp/g005-b11-index-oxgjevar`（首组汇总误识但实际通过），第12批 `Temp/g005-b12-index-ed5y23qx`（fake缺helper修后通过），第13批 `Temp/g005-b13-index-bsg2gdy_`，第14批 `Temp/g005-b14-index-y1_8ul7w`，第15批 `Temp/g005-b15-index-e1ep58c3`（fake缺helper及连接变化文案失败后修复）。原argv、输出、exit、首错和实际构建结果均保这些候选及不可变登记；历史只读命令、补丁和长度断言失败未写的事实亦保原登记。523/123试行发行和各安装一次成功，尚未Reload，真实UI/MCP/Worker未验。此前执行接替和总控交权事实保留在该登记；当前唯一执行者及总控见本文件当前状态。
