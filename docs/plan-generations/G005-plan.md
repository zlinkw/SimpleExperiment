# G005 第20批修复与累计交付、保留正式验收

> **用户2026-12-01“开始”批准Q1/Q2/Q4–Q7修复及Q3澄清按16–20连续实施，再次“开始”批准Q8插17A。1–19及17A源码/规定检查/Git已闭合；当前20完整实现/静态，累计版本/包/试行发行各门未放行。完整实现→集中必要检查→终审→普通Git闭合后继续，不重复问继续。完成实施退出活动清单、证据保留；安装/Reload及正式UI/MCP验收后续联合，整代未结案。**
>
> 本文为原G005计划修订，不新增需求代次、执行或审核角色。已完成实施细目退出活动清单，验收记录和原证保留；完整合并方案与旧详细计划可从SE不可变提交`d6150648aedd4d361e09e63a452174dd4016ab56`的本路径取回，不另建备份文件或metadata提交周期。

## 当前事实与唯一职责

当前两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 本机根 | 已push/fetch核对的master基线 |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator | `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp | `9488481427d5c7cf1f9d773848fa565c252e1198` |

B19两仓各3项源码/docs已闭合，总控亲核原commit/push/fetch exit0、HEAD=origin/master及空index。mixed/六dirty dist保留；每批读plan/execution、必要源码/测试及真实Git状态，不把mixed当已发修复。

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

## 当前第20批Q5与累计交付边界

用户已确认以下Q1/Q2/Q4–Q7最小完整修法及Q3仅澄清契约；原调查均为源码证据，不能补写运行复现。实施沿现有Host/guard/存储/原生审核，完成Panel/API/MCP消费者、schema/result和必要文档；不新通用框架、轮询器、无关门禁或性能/证明工程。新发现超出本轮范围先登记后讨论，不擅自扩展。

已完成Q1/Q3：原组合mcp.query逐次取Host methods可混合项目；B16在authorize前捕获captureProjectContext/root/generation/signal，约束各子RPC前后及最终返回，同根切回/取消可见，保单接口围栏及LONG activation生命周期。单Worker只表示无需跨Worker同步，completed为操作结束，明确syncRequirement=not_required/fileVerification=not_checked及查询入口，catalog/schema/docs一致；未扫描文件或改历史完成证据，新增文件核查另讨论。7项假端通过，真实Host未验。

已完成Q2：B17修主项目单job/prepared原branch-only守卫，贯通Host current及awaited beforeSend队列/租约/完成身份，合批核每个实际贡献成员/路径，post前同步复核current/branch/绑定。保源SHA/机器状态/请求身份、已发事实、合法独立兄弟及unknown不重发，不把Promise塞同步guard。4个不同假端最终通过，真实端与逐字段现场竞态未验。

扩大自查交包后，总控核两仓已发HEAD及实际消费者，新增Q4–Q7均仅源码结论、未运行复现：

- **Q4 SFTP取消的显式项目限定被忽略。** extension.js transfers.cancel在按operationId取record时先核consumerRoot，随后transferId-only才取实际controller/operation，未补核root；同实例传输B可在请求明确限定项目A时仍被cancel。单ID三种寻址是既有支持，不能删；SE MCP强制operationId/instance且自身先核root，不据此声称MCP已越界。最小修法：按最终controller的真实operation统一核显式consumerRoot，归属未知不取消、不匹配identityMismatch；保未传root的原单ID契约及双ID/instance/unknown保护。未来只用假台账核匹配/不匹配/未知/无root及零cancel。
- **Q5 Agent stop/inspect被无关配置变化误阻。** SE apiAgentLifecycle冻完整Worker与shared.condaEnv/tunnel，agentLifecycleForTarget又全量比较config，SSH解析/inspectWindow等待期间改展示/配额或Conda也会取消。SFTP真实归属比对明确排除condaEnv。按action只冻结真正消费的项目/generation、授权、SSH、精确tmux窗口、工作/安装/状态根和所需端点字段；ensure/restart确实消费的启动配置另核，不一概放开。未来内存假端核无关变化仍停原精确窗口、真实目标/授权变化拒绝，不触Agent。
- **Q6 Panel已有job可用性和隔离恢复能力缺MCP入口。** HEAD Panel实际按钮进JobAvailability.changeJobAvailabilityFromUi（标记/撤销）和OutputIsolationRecoveryHost.fromUi（重新核实/恢复中断审核）；catalog无对应tool或任意invoke，action_catalog不能执行。task_retry要求旧Worker/command及失败终态，不能替代无Worker/command的pending、撤销标记或中断审核。补精确PLAN/job接口并复用原Host、原因输入/原生审核，贯通Gateway/schema/result/取消/动态授权与项目围栏；现Host无MCP权限检查不等于可直接裸接。隔离恢复保完整路径双页确认、原锁/实际执行器和safe-delete-paths，不接受参数替代人审、不授权任何真实删除。未来fake Host覆盖未发标记/恢复、隔离审核、取消/撤权/身份变化，保既有合法队列契约。
- **Q7 task_retry兼容源码准备分支误阻全授权重试。** Gateway父scope为全部启用Worker，retryExactTaskFromUi子workers却仅原/新Worker；ManualDispatchHost在所选Worker未声明planCodeScope=1时保留ensureCodeReadyForRun→全部Worker sync→authorizedRemoteTargets链。即使父grant齐全，同Worker重试+另一Worker或换Worker+第三Worker仍被子scope拒绝，不是越权；新能力分支不能套此结论。修法区分任务目标与完整准备范围，原生审核展示完整准备目标并按原父grant逐项复核，保全部Worker准备、仅派选中job及后台隔离，不静默扩授权。未来假端核2/3Worker、缺grant、取消及新能力/兼容两分支。

**Q8已批准17A并完成源码/检查/Git。** 已装523缺`./impl/format`，独立更新仍可用；B15包/已装jsonc index相同且只有index/LICENSE，UMD别名require四impl未被esbuild打入，旧裸require闭包扫描漏检，故不能称523面板可用。17A取固定3.3.1 module元数据ESM入口生成自包含CJS，保LICENSE/消费者路径/build-output；在原构建第3门及包前verifier复用实际parse/format/modify，不新依赖/扫描框架、不手补已装或历史资产。单次原错exit1及新独立好bundle/坏UMD拒绝1项通过原证见下；未启动Host/UI。新包前门实际执行留末批package，安装/Reload及正式验收延期，只读rg通配错误保留。

本轮同时排除：stopEpoch结束会清零，不能推成停止一次后永久禁用；Queue.markJobUnavailable返回新队列，不是人审前修改原队列；project_file_read保256KiB分页、版本与完整性，不把正常分页当截断。分支运行/召回/转移/停止、SFTP恢复/结算、公开文件和状态读写已作相关链审读，未充分证实的疑点不升级；尤其普通状态写原项目后明确回报已写不单凭无统一guard就定故障。未穷尽全部路径，未查到不能写全仓无问题。

## 已批准的第16–20批顺序

| 批次 | 用户功能终点 | 当前状态 |
| --- | --- | --- |
| 16 Q1/Q3 | 组合MCP查询始终绑定原项目，单Worker明确无需跨Worker同步且文件未核查，查询/Panel/API/MCP语义一致 | 已完成，7项/build8/Panel VM及SE `c7f0bfcf`普通Git闭合 |
| 17 Q2 | 单job及prepared合批在实际产物传输前完整复核授权、取消、范围和贡献成员 | 已完成，原2过+两败fix1 2过，build/VM及SE `f4f6d41e`普通Git闭合 |
| 17A Q8 | JSONC实际vendor自包含并可加载，原包缺impl启动故障有精确回归和构建/包门拦截 | 已完成，1例/build8/Panel VM及SE `1e5fb59f`普通Git闭合 |
| 18 Q6/Q7 | job可用性/隔离恢复有完整等价MCP能力，合法重试按真实全部准备范围审核与授权 | 已完成16不同例/build8/Panel VM与21项普通Git，SE `896352ca`；原首错保留 |
| 19 Q4 | SFTP全部既有取消寻址形式对显式项目限定一致核验，归属未知不取消 | 已完成13/13及JS语法，无首错；两仓各3项Git闭合，未真实取消 |
| 20 Q5 | Agent stop/inspect不因无关Conda/展示/配额误阻，实际目标/窗口/根/授权保护保留 | 当前仅完整实现/静态交包，未行为/build/候选/Git/真实Agent |

实施/检查/Git门按下节。当前20，不混入新范围，不按文件数拆批或再问继续。末批累计新补丁/package/试行Release逐门，先核版本未占；两仓配套不遗漏，Latest483/118不提升。安装/Reload及正式验收后续一起做，不自动安装或部署Worker。真实发行失败据实报阻断，不改源绕过或以包/安装代验收。

## 全批次门禁与保护

**实施/检查/Git。** 总控独占plan/README，执行独占产品/execution；不新执行/审核代理。完整批次一次交实际index/选择性hunk、面板→Host/API/MCP映射、错误/未验、精确单文件正向完整测试名/逐argv/依赖与读写/子进程副作用。审核后只建该批一次精确候选，隔离APPDATA/LOCALAPPDATA/TEMP/TMP、清Git定位变量、复用依赖；实际planner compile8/jobs0/prereq[]/hooks zero后SE build及Panel模块和真实render3脚本VM。SFTP按实际变化选择必要语法/闭包，不盲跑npm build。

Node/Python同一时刻单进程，单文件`node --test --test-force-exit --test-timeout 20000`，外层20秒，超时立即停报不重试；原argv/输出/退出/首错保留，不0选中冒充通过。Python只抽必要函数/import，写自有Temp脚本保留，spawn<=10s/windowsHide/status0，不python -c长脚本、不完整import/exec Agent/Scheduler，Windows存活判断用fake。不新增性能/规模阈值、WSL或隐式全测；复用有效证据，只有新修改/真实失败/具体未解问题才定向补验，不削断言/调超时/为求绿改生产。

检查通过交实际结果和候选/index一致性后，总控放行普通scoped非交互commit→push origin master→fetch、HEAD=origin/master才闭合。先核master/upstream/既有正确origin/真实远端基线，暂存仅本批，无dist/删除/无关mixed/生成报告；任何真实Git失败或远端前进停报，不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook。无独立metadata周期、额外HEAD备份或历史证明审计。

**现场与禁例。** 六原dirty dist不stage/overwrite/restore/delete：`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`。两仓全部mixed、Temp/候选/junction/日志/VSIX/SHA/脚本样本/rollout及事故锁原位保留，不额外删除/搬移。

B1事故树`Temp/g005-batch1-index-tkjqy9nc`误启>=304jobs，303完成203过100败、整体exit1，完整childtree和WSL未知，BUILD_LOCK_UNSETTLED不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一8项例外已8/8用尽，不用等价新例绕过。B3单fake50001误选不纳验收/不重跑。B9误建10个方法HEAD/工作文本留Temp原位，不再复制。失败/误跑/未知见execution及原日志，不因归并隐瞒。

**真实端禁项。** 未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研运行/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件和默认API窗口。后续真实UI仅专用安全根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use，不代Reload/关用户窗或装另一副本。

**删除设计。** confirmed_paths本人在两页完整路径确认，真实节点/路径/固定类型/内容、安全根与直接父目录规范解析、cd并核物理父目录后仅`./直接子项`；目标实际变化重审，链接/越界/机器状态拒绝。历史PLAN/任务/归属/资源登记仅提示，不能阻断用户已确认精确路径；实际旧清理执行器未证明退出不重复发送，unknown只查原请求，不按PID/句柄扫描。P1分类裁定仍保：专用`.simple-sftp-staging/d-identity/{0,1}`为传输暂存，非一概机器状态；可受控isolate后核状态并独立双页删除，但不绕真实protectedPaths。锁内journal/代/路径、槽锁、非覆盖、直接父目录保护保留，兄弟锁/identity父目录/全staging根/Agent和Worker控制状态不成目标。实际配置重叠仍拒绝，不能借移动规避保护；本轮没有任何真实删除授权。

**产品边界。** 每批以真实面板动作与可读信息为母集，补齐Host/API/Gateway/catalog/schema/result和必要文档，同项目/分支/Worker/command/范围与cancel/error/unknown/partial语义；原生人审不由bool/token/回放替代。MCP同能力是完成条件，不只补catalog。SSH binding缺真实producer、跨Worker runKey缺支持消费者、非LONG task_dispatch无已证观察缺口均撤出，不凭假设复活；旧CLI/Draft/Hub/科研Git自动链保持退役，旧科研解析/收集死代码不当活跃故障。已发完成事实、范围勾选排除、B9范围MCP、空SSH用户及B10退出结算/remoteTar租约不重复修。

第16–19及17A原证均保原候选、execution和对应不可变提交同路径，不另备份/重建证明链：
- B16 `Temp/g005-b16-index-HGYGSv/se`，3/4共7通过，build8/Panel模块及render3 VM通过，无行为首错/超时；run `2026-12-01T06-27-02-297Z-31972-build`。12项字节/1938规范输入相符，SE `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788`普通Git闭合。暂存CR更正、锚点及检查后三次写前长度失败均保留。
- B17 `Temp/g005-b17-index-A0F2xv/se`首4例exit1/2过2败；prepared原全轮零发送断言过宽，改核b失效chunk未发、c仅合法job0路径/sourceSHA且job1不恢复证明；lost-response fake补第10参branch使第12参inventoryFailures生效，保unknown不重发/settle/完整身份。仅两败fix1 2/2，原两过不重跑，生产未改求绿。build8/Panel VM通过，run `2026-12-01T06-44-47-048Z-28316-build`；7项/1938输入相符，SE `f4f6d41e9090a643fc368535156b17636075aa8d`普通Git闭合，legacy `ce5cc1ca1f1f81acf672e6150ea4e40b8fc151ab`。原test-01/fix1/git17-*保留。
- 17A 单次已装parser纯模块复现exit1/MODULE_NOT_FOUND ./impl/format，原`Temp/g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`；未启动扩展。`Temp/g005-17a-index-Ciyrsm/se` build8含JSONC真实功能门、Panel VM及独立好vendor/坏UMD拒绝1例通过，无行为首错/超时，run `2026-12-01T07-19-05-491Z-38096-build`；7项/1939输入相符，SE `1e5fb59f6a4bed2133d25af7b9ce18ca92fadea2`普通Git闭合，原git17a-*保留。两次锚点exit1未写；包前新门尚未package执行，未替换523或证明现场恢复。
- B18 `Temp/g005-b18-index-c4HnJH/se`首build exit1/gate02 tsc=2，两条TS2345；修Worker/command成对身份，双空未派保留，复用assertCurrent。build-fix1八门/Panel VM通过，run `2026-12-01T08-33-58-967Z-11228-build`；原08-30-59-917Z-15524-build与build.*保留。test01首0过2败因fake缺完成提示helper，仅补pending空数组后fix1 2/2；test02 5/5。test03首5过1败，原operation_get断言未显原因，仅修fake canonical项目身份并添view诊断，失败例fix1 1/1，原5过不重跑；test04 2/2、test05 1/1，最终16不同例通过，均无超时。原test-*/fix1、input-compare-final.json保留；21项字节/1939输入相符，SE `896352ca079d12bb113c59b37f6bd91d6bda4463`普通Git闭合，原git18-*及candidate-compare，legacy `3bd6073618fa5231c193d91cdad76ad8f0aaa34b`。preparing只证保留/普通ready不重发，未验恢复动作/真实端。
- B19 `Temp/g005-b19-index-ymnrclw2/sftp` checkout/两JS语法/精确13项全exit0，13通过、无行为首错/超时，stderr空；186规范输入、SFTP3项字节/SE三docs快照相符。SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`、SE `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc`各普通Git闭合/HEAD=origin/master/空index，总控亲核，原git19-sftp-*/git19-se-fix1-*。SE首次预检恰遇root归并，工作树/index断言exit1未提交；按最新字节复检成功，原git19-se-*保留。SFTP自然fetch已有123 tag，无远端ref写。controller resourceOrigin有原生产来源，原controller自然dispose不误阻剩余目标，替换/改属/root漂移仍拒绝；旧单ID/instance/settled/unknown保留，无真实取消。SFTP选择性extension blob `87307a9af116a90bb07fbf759229a673daf7b601`。未重测SE产品或SFTP build/package。
上述planner均compile8/jobs0/prereq[]/hooks zero，获准build门均exit0/timedOutfalse/treeconfirmed/jobs[]；通过行为例fail/cancel/skip0。各原argv/cwd/完整stdout/stderr/真实exit、首错及只读/写前失败保留，不以归并掩盖。各批均无真实端、安装或Reload；原mixed/六dist/Temp/锁仍保护。

当前第20批Q5静态已审，build8/Panel VM通过；首组2过1败，无超时。旧窗口VM夹具跨realm/异常类修复后fix1通过；第二组0/3因动态TS未转译，原test-01/02保留，修夹具仅复验三败再续第三组：实际5项（legacy选择性blob `663e85b5e44c572c008d727bf772923c6fcdfeb9`、三测试、execution），候选前取总控最新plan/README纳入。stop/inspect两层共用实际动作目标投影，保项目root/generation、启用Worker、实际SSH及绑定来源、工作/安装/Agent状态根和tmux前缀；inspect另冻结真实health endpoint/token。真实captureProjectContext/projectContextIsCurrent仅root/generation，resetClient不递增世代；不把假fixture的client替换当实际实现修改。SFTP workerStateDir仅启动消费，stop/inspect不以其或Conda/展示/配额作归属门禁。ensure/restart/migrate原完整配置/shared/绑定保护保留。精确window/原生审核、实际beforeAgentMutation和已发送回执不减。

下一动作：唯一执行按已交完整正向pattern串行运行agentMcpConfiguration 3项、mcpAgentContract 3项、agentPreparationLifecycle仅alias直连1项，共7项；单Node单文件内外20s，超时停报不重试。先唯一index候选、四环境隔离/清Git变量/复用依赖，planner compile8/jobs0/prereq[]/hooks zero→build8→Panel模块与真实render3 VM。新增fixture仅自有Temp空目录/内存fake，保原证，无真实SSH/Agent/网络/Python/WSL或性能项；不选准备8项/禁例。实际结果/index/输入比较交总控终审后才裁Git。第一组3不同项已通过，第二组3失败、第三组未跑；未Git/版本/包/发行/安装/Reload/真实端；累计交付仍逐门，安装和正式联合验收保留后续。
