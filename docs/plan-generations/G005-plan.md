# G005 累计试行交付与保留正式验收

> **用户2026-12-01“开始”批准Q1/Q2/Q4–Q7修复及Q3澄清按16–20连续实施，再次“开始”批准Q8插17A。1–20及17A源码/规定检查/Git已闭合；524/124累计版本及两包已审，当前普通scoped Git；试行发行待下一门。完整实现→集中必要检查→终审→普通Git闭合后继续，不重复问继续。完成实施退出活动清单、证据保留；安装/Reload及正式UI/MCP验收后续联合，整代未结案。**
>
> 本文为原G005计划修订，不新增需求代次、执行或审核角色。已完成实施细目退出活动清单，验收记录和原证保留；完整合并方案与旧详细计划可从SE不可变提交`d6150648aedd4d361e09e63a452174dd4016ab56`的本路径取回，不另建备份文件或metadata提交周期。

## 当前事实与唯一职责

当前两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 本机根 | 已push/fetch核对的master基线 |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator | `296674cac9852c9768aa1e1039ca67f7419c82c6` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp | `9488481427d5c7cf1f9d773848fa565c252e1198` |

B20 SE精确7项已闭合，SFTP保持B19。总控亲核原commit/push/fetch exit0、HEAD=origin/master；B20提交包含当时原plan/README，不含总控失败的后续归并，记录更正随累计交付批纳入。mixed/六dirty dist保留；每批读plan/execution、必要源码/测试及真实Git状态，不把mixed当已发修复。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a22fdc-ad81-7760-9248-6e1d39898c16/local`，Sol/high，实际service_tier=priority仅记录不改档；自身resolved/turn均match/continue、完整续读后已获旧总控01a22bd5正式释放，独占本文、README、协调及最终审核，不抢产品实现/测试/Git。唯一执行同题《执行》`01a22f9d-5809-72e1-95fd-862bd0ae43b0/local`，Terra/high，实际service_tier=priority仅记录不改档，持产品/API/MCP/UI/test、execution及两仓串行scopedGit单写租约。新执行resolved/turn已由总控亲核match/continue并正式交权，旧01a22caa及更早执行已停写释放、无在途且idle，不唤醒；旧rollout有引用保原位。

原同id ACTIVE hourly automation指向现总控，按本文当前执行指针检查真正意外idle。执行有授权内独立工作不得自行停工；总控完整派单成功且只等交包时结束本轮角色空闲，按必要消息接续，不循环wait/poll、索ACK或重复派发。合法待决/在途未知不重放。接替仅按caveman自然阈值与真实模型门槛，同角色完整背景/停写/租约交权后更新唯一指针，不因交班把G005结案。

本文cap18000、90%=16200前全文语义归并；execution cap12000、90%=10800，由执行独占且达到前整体归并。保实际首错、退出码、未完成/未知、证据路径与保护，复用当前文件/原日志，不另建审计报告、指纹/证明系统或归档工程。记录随完整功能批次提交，不为压缩或metadata单独Git。

## 保留的正式验收与当前交付

| 范围 | 已有事实 | 待办/边界 |
| --- | --- | --- |
| B1–15源码与规定范围开发检查 | 相应批次已审核、提交推送；不是全仓测试 | 新变化仅补实际受影响消费者，不重跑历史证明链 |
| SE523/SFTP123累计包、试行发行、本机安装 | B11–15累计两包各一次package、试行Release真实读回、实际客户端不降级及各一次install均已审；code与磁盘版本523/123相符 | 不重装/降级/force；宿主尚未Reload，不能据磁盘版本称真实宿主已运行新版 |
| 真正Panel按钮/布局与实际Host/MCP | 候选模块及真实render脚本VM通过；已装稳定simpleex-mcp链/文件存在，未握手 | **正式验收继续保留**，待后续约定节点用户Reload后在专用安全实例联合验收，不催立即Reload |
| 真实Worker/SSH/Agent/tmux/GPU、科研运行、传输、删除/ref和远端部署 | 本轮未授权/未验，远端未更新 | 源码、包、安装、延期或假端检查均不授予真实对象权限 |

B10源码SE`29613f34365c06117737efdacd291d9e3f9762ea`/SFTP`ea8345e3383283144b7d482c2c819964b0e2988b`，原候选`Temp/g005-b10-index-4K6UlU/{se,sftp}`及logs。52项/build8/Panel3/package13和闭包、522/122各一次试行发行/下载客户端核验/安装已审；fixture02/05首错及fix1/fix2、spec汇总更正/audit ENOENT/DEP0169均保execution及不可变B15计划，不重测。未Reload/握手。旧业务simpleex CLI/Draft退役，旧shim ENOENT误判已撤回，不恢复/改shim/重装；稳定入口simpleex-mcp。

权威Latest仍SE0.5.483=`0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP0.2.118=`23cbf92918c7b63cf4674a4159c3f06120037e5d`；无具体版本提升授权，不因泛泛“可以”或开发通过提升。源码push、包、远端Release、本机安装、真实宿主验收及Worker部署分别报告，不以其中一项代另一项。

## 已完成批次及交付原证

已完成实施退出活动清单，不重跑；详细真实首错/完整argv/提交记录在execution、下列原候选及不可变B13/B15提交同路径。所有Temp原位保留，不能因精简摘要隐藏失败或把未验写成通过。

| 批次 | 已完功能与源码 | 规定检查与原证 |
| --- | --- | --- |
| 11 P1–P3/V1 | 当前项目精确job产物核查/同步共Host；受控暂存隔离及独立双页审核；直连guard头/NUL分流。SE`2f27b393080fd2854bb9af5fd79a57b60ad2ed85`16项、SFTP`c064dba3d7482025fe9cc32c6753c2dc34adff2f`3项 | `Temp/g005-b11-index-oxgjevar/{se,sftp}`，24通过/build8/Panel3/SFTP语法；index字节、非dist1937/186相符。首组真实5过、spec汇总误识后修汇总仅续其余组，未重跑首组。 |
| 12 P4/P5/O2 | 逐卡map、保存与各Worker接收状态、分支实际record；profile实际排队update前guard。SE`67a1b907dfab90a45252508f2149cfb3f68d6e34`16项 | `Temp/g005-b12-index-ed5y23qx/se`，16通过/build8/Panel3；首轮第二组exit1/6败为fake缺agentRuntimeDirs，仅补fixture后fix1 6/6，不改生产、不复跑首组。 |
| 13 P6/P7 | UTF8字节页/初尾回看/未完整尾字节和非法字节；实时输出项目/client/Worker围栏及缓存世代，不误拦配额/显示名。SE`d6150648aedd4d361e09e63a452174dd4016ab56`9项 | `Temp/g005-b13-index-bsg2gdy_/se`，4通过/build8/Panel3，无行为首错。run.json为2026-12-01T04-15-42-898Z-39224-build；cwd拼写/只读git show缓冲失败保留，增缓冲后成功。 |
| 14 P8/P9/O1 | 批提交保停止原因、已提交/unknown/not_sent/remaining，不重发；请求与业务状态、重载观察及结果可用性分层。SE`998185630a1bb72f81a2646ffe1aa20ccd251967`11项 | `Temp/g005-b14-index-y1_8ul7w/se`，9通过/build8/Panel3，无行为首错；run.json 2026-12-01T04-37-27-769Z-20816-build。execution三次长度断言写前失败后归并通过。 |
| 15 P10/P11/V2 | 代码同步实际发送边界动态授权；显式task_dispatch完整准备Worker、人审和单次tick范围。V2外层pending防重复/同workflow幂等有效，未证缺陷保代码、未造测试。SE`3a0c410d107780ce4295f543ba8190e5e5ec7e80`14项、SFTP`e200f4bddc32709d35125e3f5abfde5ab0f50e84`2项 | `Temp/g005-b15-index-e1ep58c3/{se,sftp}`。12不同例最终通过/build8/Panel3；原首组exit1/4过2败，fake guard漏sftpNotStarted，仅补契约并复跑两败2/2；次组exit1/5过1败，实际“项目、GPU 配额或连接已变化”未被断言接纳，仅补文案、复跑该败1/1。原9过不重跑、生产未改求绿。原test-01/02及fix1、se/sftp-git-*保留。 |

各批普通commit/push/fetch均exit0、HEAD=origin/master，scope/index已审；SFTP 12–14未改。B1–10旧完整事实/首错在execution及相应不可变提交；B5 SE b08e2d679e2b712aa185b66d74348e29d27ee961/SFTP fcd1d66bae500616038e9cdac10e9d2eb97dcbea，521/121各装一次；B6/7/8/9规定26/20/38/40项及build/VM已审，不重测。旧G004不追补为新开发前置。

523/123累计各package一次；SE package13门exit0/timedOutfalse/treeconfirmed/jobs[]，370包项路径门无泄漏/缺项、305模块2入口闭包；SFTP仅25文件闭包+组装，无npm build。原package run.json在B15候选`se/simple_cluster/reports/test-workflow/2026-12-01T05-07-54-530Z-37900-package/run.json`。总控核ZIP/bytes/SHA/身份、runtime523两py哈希与SFTP运行文件，14/2 index字节、1938/186非dist规范行尾相符。SFTP包内package.json CRLF与index LF仅换行差异，裁定保已核原包，不重打/改字节；全Temp扫描访问拒绝中止不作全盘不存在证明，不扩大搜索。两只读PowerShell/Node引号失败、两次登记写前长度断言、无.git候选status失败均保execution。

- [SE v0.5.523](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.523)，绑定SE B15提交，`simple-experiment-0.5.523.vsix`3177724bytes，SHA256`df0ef39e2abf87f838e4438e04717cc17054200893091d02d376089924d0dc35`。
- [SFTP v0.2.123](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.123)，绑定SFTP B15提交，`simple-sftp-0.2.123.vsix`349382bytes，SHA256`ef37810915b7c21d69ab1a90ae35408fd4b12988bd75623aafd4a7dad7f8650d`。

两Release各含精确basename checksum，draft=false/prerelease=true/latest=false；真实tag/资产/API和下载副本`Temp/g005-b15-index-e1ep58c3/release-read-t8n8t9zn/{se,sftp}`与原包/checksum逐字节一致，SHA/ZIP CRC/身份通过。实际ReleaseClient以522/122及523/123输入均up_to_date/updateAvailable=false，Latest483/118权威tag相符。原release-*完整输出/exit保留，预检404不冒充0。

B15两候选各一次显式install:latest exit0，code清单和磁盘523/123相符，DEP0169 url.parse警告保留。稳定simpleex-mcp.cmd→launcher/resolver与523 bin字节一致，resolveMcp导出function但未调用，dist/mcp/server.cjs、dist/api/LocalApiClient.js存在；原install-*保留。误找SE安装脚本、一次登记归并写前断言保留。未Reload/真实Host/MCP握手，旧目录/退役CLI shim不动。用户明确安装验收保留后续一起做，不催Reload、不由新批实施替代正式验收。

## 已完成实施、当前累计交付

用户已批准Q1/Q2/Q4–Q7按16–20及Q3契约澄清、Q8插17A，现实施退出活动清单，开发检查和未验事实保留：
- B16 Q1/Q3：组合MCP查询在authorize前捕获原项目root/generation/signal，各子RPC及最终返回核对，同根切回/取消可见；LONG保宿主activation生命周期。单Worker只表示无需跨Worker同步，明确fileVerification=not_checked与查询入口，不扫描文件/改历史完成证据。
- B17 Q2：主项目单job/prepared合批贯通同步current及awaited beforeSend队列/租约/完成证明，逐个实际贡献成员/路径复核，保源SHA/机器状态/请求身份、合法独立兄弟、已发事实和unknown不重发；不把Promise塞同步guard。
- 17A Q8：523原包及已装parser只有index/LICENSE，UMD别名require四impl漏打包/旧闭包扫描漏检。固定3.3.1 metadata.module ESM生成自包含CJS，保LICENSE/消费者/build-output，原构建第3门与包前verifier共用真实parse/format/modify。原错纯模块单次exit1及好bundle/坏UMD拒绝例保留；新包前门待实际package，未手补已装/历史包，不能声称523面板恢复。
- B18 Q6/Q7：Panel可用性标记/恢复、隔离重新核实/中断审核共享真实Host/原生原因与路径审核，并贯通API/MCP/catalog/schema/result；pending无Worker/command合法，终态查询按实际Worker授权。guard贯穿队列发布和实际Worker查询、原生审核；不以tool参数冒充人审，不借单次MCP授权跑全局tick。retry区分选中job与完整全部准备Worker，父/子scope及原生预览一致，兼容/新能力路径保留。preparing仅证撤权后保原位及普通ready不重发，未运行证明恢复动作。
- B19 Q4：SFTP所有既有取消寻址统一核实际operation/controller的显式consumerRoot；不符identityMismatch、归属未知不cancel，保无root单ID/双ID/instance/settled/unknown。原resourceOrigin有生产来源，等待后复核record/root/controller；自然dispose不误阻剩余原成员，替换/改属拒绝、不吸入新目标。SE原MCP已有完整身份核验，不宣称其此前越权。
- B20 Q5：stop/inspect两层按真实SSH及绑定来源、项目root/generation、启用Worker、工作/安装/Agent状态根及tmux投影；inspect另保health endpoint/token。无关Conda/展示/配额不误阻，真实projectContext原只核root/generation、resetClient未改；workerStateDir仅启动消费。ensure/restart/migrate仍原完整配置/绑定，精确window/权限/beforeAgentMutation/发后真实结果保留。

排除结论保留：stopEpoch结束清零不证明永久禁用；markJobUnavailable返回新队列不等于人审前改原队列；project_file_read合法256KiB分页不是截断。SSH binding缺producer、跨Worker runKey缺消费者、非LONG task_dispatch无已证观察缺口均不复活；未充分证实的分支/状态读写疑点不凑问题，不称全仓无缺陷。V2保pending防重复，P1专用暂存与机器状态分类/confirmed_paths裁决不变。

**524/124累计版本与包已终审，准入普通scoped Git。** 两仓版本文件一致，SE package/lock/runtime=0.5.524，SFTP package/lock=0.2.124；版本预检同名tag/Release/资产/精确路径未占，真实404/exit1及只读/登记错误保留，不冒充0。两候选位于`C:/Users/ZLK/AppData/Local/Temp/g005-b20-index-huxyoyhx/{se,sftp}`，复用唯一SE，同根唯一SFTP，四环境隔离/清Git定位变量/原依赖junction。各一次npm.cmd run package均exit0，未重打/安装。
SE候选package-planner实际8compile/2post/3assemble、jobs0/prereq[]/hooks zero；run `se/simple_cluster/reports/test-workflow/2026-12-01T09-30-31-020Z-35360-package/run.json`共13门exit0/timedOutfalse/treeconfirmed/jobs[]/overall passed。gate12真实370项/leakHits0/missing0/readme违规0；gate13经17A实际JSONC parse/format/modify后305模块/2入口闭包通过。SFTP仅verify-runtime+assemble，25文件JS语法/Python纯AST/闭包通过，未其npm build/全测。原package-planner/se-package/sftp-package的argv/cwd/out/err/exit同级保留，npm notice未升级。
固定SE包`se/simple-experiment-0.5.524.vsix`3189354bytes，SHA256 `14ce85618481ca2b306b5be99b14a6ec915dc4301218e58b9eeafc2766b6f2fc`；SFTP `sftp/simple-sftp-0.2.124.vsix`349685bytes，SHA256 `d336b6afbef25931fd3c9d370acb3a88a24ae6bc0a6f5c34360124ed2758000d`。UTF8精确basename .sha256为97/91字节、正常LF，原包不得换字节/重打。身份simple-local、universal、engines ^1.100.0/^1.80.0、SE Bootstrap/main与simpleex-mcp bin、SFTP extension.js均核，ZIP CRC/无重名、package.json字节与候选/index一致；包内JSONC等于真实功能门已验vendor。SE runtime三版本524、Agent/Scheduler与manifest摘要、SFTP运行白名单字节均核；路径政策及私钥/GitHub token定向模式0命中，不证明任意未知秘密。总控亲读run/gate日志/包身份/bytes/SHA/CRC/checksum/JSONC及实际版本diff，未运行宿主/额外冒烟。
SE6/SFTP2项index与候选逐字节一致，1939/186非dist规范输入无差，三docs工作树/index规范一致，原package-input-compare.json保留，cached diff-check0。Git前仅同步最新三docs不重package/行为/build。SE范围三代次docs、package.json、package-lock.json、src/runtime/RuntimeManifest.ts；SFTP仅package.json/lock，已提交产品不重复stage。核master/upstream/既有origin及真实远端基线SE `296674cac9852c9768aa1e1039ca67f7419c82c6`、SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`、精确6/2项无删除/dist/mixed/生成报告后，各一次普通commit→push origin master→fetch并核HEAD=origin/master。真实Git失败/远端前进停报，不改历史/remote/绕hook；两原包/hash复核保留，无metadata周期。此门不准tag/Release上传/install/Reload/真实端。
后续版本/package→总控审核→普通两仓scoped Git闭合→试行Release/真实远端与实际ReleaseClient逐门。Latest483/118不提升/降级。安装、Reload和正式UI/MCP及前期延期项仍留后续联合验收；无自动Worker部署，不以源码/包/发行当整代验收。

## 全批次门禁与保护

**实施/检查/Git。** 总控独占plan/README，执行独占产品/execution；不新执行/审核代理。完整批次一次交实际index/选择性hunk、面板→Host/API/MCP映射、错误/未验、精确单文件正向完整测试名/逐argv/依赖与读写/子进程副作用。审核后只建该批一次精确候选，隔离APPDATA/LOCALAPPDATA/TEMP/TMP、清Git定位变量、复用依赖；实际planner compile8/jobs0/prereq[]/hooks zero后SE build及Panel模块和真实render3脚本VM。SFTP按实际变化选择必要语法/闭包，不盲跑npm build。

Node/Python同一时刻单进程，单文件`node --test --test-force-exit --test-timeout 20000`，外层20秒，超时立即停报不重试；原argv/输出/退出/首错保留，不0选中冒充通过。Python只抽必要函数/import，写自有Temp脚本保留，spawn<=10s/windowsHide/status0，不python -c长脚本、不完整import/exec Agent/Scheduler，Windows存活判断用fake。不新增性能/规模阈值、WSL或隐式全测；复用有效证据，只有新修改/真实失败/具体未解问题才定向补验，不削断言/调超时/为求绿改生产。

检查通过交实际结果和候选/index一致性后，总控放行普通scoped非交互commit→push origin master→fetch、HEAD=origin/master才闭合。先核master/upstream/既有正确origin/真实远端基线，暂存仅本批，无dist/删除/无关mixed/生成报告；任何真实Git失败或远端前进停报，不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook。无独立metadata周期、额外HEAD备份或历史证明审计。

**现场与禁例。** 六原dirty dist不stage/overwrite/restore/delete：`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`。两仓全部mixed、Temp/候选/junction/日志/VSIX/SHA/脚本样本/rollout及事故锁原位保留，不额外删除/搬移。

B1事故树`Temp/g005-batch1-index-tkjqy9nc`误启>=304jobs，303完成203过100败、整体exit1，完整childtree和WSL未知，BUILD_LOCK_UNSETTLED不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一8项例外已8/8用尽，不用等价新例绕过。B3单fake50001误选不纳验收/不重跑。B9误建10个方法HEAD/工作文本留Temp原位，不再复制。失败/误跑/未知见execution及原日志，不因归并隐瞒。

**真实端禁项。** 未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研运行/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件和默认API窗口。后续真实UI仅专用安全根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use，不代Reload/关用户窗或装另一副本。

**删除设计。** confirmed_paths本人在两页完整路径确认，真实节点/路径/固定类型/内容、安全根与直接父目录规范解析、cd并核物理父目录后仅`./直接子项`；目标实际变化重审，链接/越界/机器状态拒绝。历史PLAN/任务/归属/资源登记仅提示，不能阻断用户已确认精确路径；实际旧清理执行器未证明退出不重复发送，unknown只查原请求，不按PID/句柄扫描。P1分类裁定仍保：专用`.simple-sftp-staging/d-identity/{0,1}`为传输暂存，非一概机器状态；可受控isolate后核状态并独立双页删除，但不绕真实protectedPaths。锁内journal/代/路径、槽锁、非覆盖、直接父目录保护保留，兄弟锁/identity父目录/全staging根/Agent和Worker控制状态不成目标。实际配置重叠仍拒绝，不能借移动规避保护；本轮没有任何真实删除授权。

**产品边界。** 每批以真实面板动作与可读信息为母集，补齐Host/API/Gateway/catalog/schema/result和必要文档，同项目/分支/Worker/command/范围与cancel/error/unknown/partial语义；原生人审不由bool/token/回放替代。MCP同能力是完成条件，不只补catalog。SSH binding缺真实producer、跨Worker runKey缺支持消费者、非LONG task_dispatch无已证观察缺口均撤出，不凭假设复活；旧CLI/Draft/Hub/科研Git自动链保持退役，旧科研解析/收集死代码不当活跃故障。已发完成事实、范围勾选排除、B9范围MCP、空SSH用户及B10退出结算/remoteTar租约不重复修。

## 第16–20及17A原证索引

完整历史和细节保SE不可变B20提交`296674cac9852c9768aa1e1039ca67f7419c82c6`本路径及execution；以下原候选/argv/cwd/stdout/stderr/真实exit/首错/修复记录全部保留，不重建备份/证明链：
- B16 `Temp/g005-b16-index-HGYGSv`：3/4共7通过、build8/Panel VM；12项/1938输入相符；SE `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788`。暂存CR、锚点及三次写前长度失败保留。
- B17 `Temp/g005-b17-index-A0F2xv`：首4例2过2败/exit1；prepared原全轮零发送断言过宽，改核b失效chunk未发、c仅合法job0/sourceSHA且job1不恢复证明；lost-response fake补第10参branch使第12参inventoryFailures生效，保unknown不重发/settle/完整身份。仅两败fix1 2/2，原两过不重跑，生产未改求绿；build8/VM、7项/1938输入一致；SE `f4f6d41e9090a643fc368535156b17636075aa8d`。
- 17A `Temp/g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`原模块单次exit1/MODULE_NOT_FOUND；`Temp/g005-17a-index-Ciyrsm` build8含真实JSONC门/VM及1例通过，7项/1939输入一致；SE `1e5fb59f6a4bed2133d25af7b9ce18ca92fadea2`。两锚点exit1未写保留，包前新门尚未package执行，未验宿主。
- B18 `Temp/g005-b18-index-c4HnJH`：首build exit1/gate02 tsc=2两条TS2345，成对Worker/command修复、双空未派保留；build-fix1八门/VM通过。test01首0/2因fake缺完成提示helper，仅补pending空数组后fix1 2/2；test02 5/5；test03首5/6，仅修fake canonical项目身份并添view诊断，失败例fix1 1/1，原5过不重跑；test04 2/2、test05 1/1，共16不同例最终通过。21项/1939输入一致；SE `896352ca079d12bb113c59b37f6bd91d6bda4463`。
- B19 `Temp/g005-b19-index-ymnrclw2`：SFTP checkout/两JS语法/13例全exit0、无首错，186输入/3项字节及SE三docs快照相符。SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`、SE `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc`；SE首次预检遇root归并，工作树/index断言exit1未提交，按最新字节复检成功，原git19-se-*/fix1保留。SFTP自然fetch已有123 tag，无远端ref写。
- B20 `Temp/g005-b20-index-huxyoyhx/se`：build8/VM0，run `2026-12-01T09-14-25-259Z-10644-build/run.json`；test01首2过1败/exit1，窗口fake跨realm比较且缺UiCommandCancelled，失败例fix1 1/1；test02首0/3 exit1，fixture直接new Function未转译原TS，转译后fix1 3/3；test03 alias 1/1，最终7不同例通过。原两过不重跑、生产不改求绿/不重build，7项字节/1939规范输入无差，原input-compare-final.json/test-*/planner/build/panel-vm保留。SE `296674cac9852c9768aa1e1039ca67f7419c82c6`精确7项普通commit/push/fetch全0、HEAD=origin/master，总控亲读git20-*。legacy blob `663e85b5e44c572c008d727bf772923c6fcdfeb9`。root随后两次大段归并写前长度断言exit1均未写；第一次失败后工具编排仍发Git派单，纠正暂缓到达时原子Git已完成，提交为当时原docs，无回滚/amend/metadata补提交，本批更正随累计交付纳入。

各获准planner均compile8/jobs0/prereq[]/hooks zero；最终build门exit0/timedOutfalse/treeconfirmed/jobs[]，行为最终fail/cancel/skip0/无超时；各批普通Git均已闭合。首错/只读错误/未写失败、原run.json及git-*留各候选同级。真实Host/UI/MCP/Worker和各字段现场竞态未验，全部mixed/六dist/Temp/锁保留，安装验收不因源码闭合消失。
