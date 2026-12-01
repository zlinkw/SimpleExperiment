# G005 累计试行交付与保留正式验收

> **用户2026-12-01“开始”批准Q1/Q2/Q4–Q7修复及Q3澄清按16–20连续实施，再次“开始”批准Q8插17A。1–20及17A源码/规定检查/Git已闭合；524/124版本/包/源码及真实试行发行已审，用户随后“可以”批准Q9/Q10及收窄Q12，并追加同类现有ID贯通；第21批检查/Git已闭合，第22批现有ID贯通已放行实现。Q11宽泛结论撤回，不新增兜底。完成实施退出活动清单、证据保留；安装/Reload/正式UI/MCP验收后续联合，整代未结案。完整实现→集中必要检查→终审→普通Git闭合后继续，不重复问已批准批次的继续。**
>
> 本文为原G005计划修订，不新增需求代次、执行或审核角色。已完成实施细目退出活动清单，验收记录和原证保留；完整合并方案与旧详细计划可从SE不可变提交`d6150648aedd4d361e09e63a452174dd4016ab56`的本路径取回，不另建备份文件或metadata提交周期。

## 当前事实与唯一职责

当前两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 本机根 | 已push/fetch核对的master基线 |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator | `701c6d909ec6de8edaff5e48f0262b029b9add1c` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp | `be917e0178b2a564b06dc9217498ff8673d8c9eb` |

B21两仓各3项普通commit/push/fetch闭合，总控亲读原argv/out/err/exit0及实际HEAD=origin/master、空index；mixed/六dirty dist保留。B20原docs状态及root失败记录已随524/124正常交付更正，不改历史。当前产品事实以HEAD及本批实际差异为准。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a22fdc-ad81-7760-9248-6e1d39898c16/local`，Sol/high，独占plan/README、协调/终审。唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23120-a8a4-73a0-b59f-38c51621088f/local`，Terra/high，独占两仓产品/API/MCP/UI/test、execution及串行scopedGit；0压缩时resolved/turn已亲核match/continue，完整背景后正式交权。双方实际priority仅记录不改档。前执行01a22f9d实核7压缩/post5峰300825达自然阈值，停写释放/无在途/旧turn结束后接替；交班时B21未写，新执行现已完成B21。01a22caa/01a22b44及旧总控01a22bd5等退役不唤醒。旧rollout有引用/物理安全未证，原位保留不归档/移动/删除。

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

## 已完成实施与原证

B1–21及17A退出活动实施清单，正式验收仍保留；历史检查不重跑。B1–15完整实现/提交/首错保SE不可变`3a0c410d107780ce4295f543ba8190e5e5ec7e80`本路径，B16–20/17A保`3a24c2dda0dcd30f698f222f09ccebedcfed8a09`本路径及execution；完整获批21–22复核方案和B21首错保`701c6d909ec6de8edaff5e48f0262b029b9add1c`本路径及execution。归并不删除原证/候选或改变覆盖/退役状态。

B11–15修复暂存槽/精确job产物、直连guard、配置保存与接收/逐卡map/分支record、UTF8游标/live输出、批提交结果/请求观察、实际同步授权及全部Worker准备。原候选依次`Temp/g005-b11-index-oxgjevar`、`g005-b12-index-ed5y23qx`、`g005-b13-index-bsg2gdy_`、`g005-b14-index-y1_8ul7w`、`g005-b15-index-e1ep58c3`；24/16/4/9/12不同例最终通过，各build8/VM，SFTP必要语法。B11 spec汇总误识后仅续未跑组；B12 fake缺agentRuntimeDirs等6败fix1；B14三次写前长度失败；B15 fake缺sftpNotStarted两败/文案一败分别fix1，原通过不重跑。原exit/argv/out/err及全部历史首错保各候选与上述不可变登记。

B16–20/17A实现组合查询和LONG生命周期、单Worker未核文件语义、产物发送边界、JSONC自包含运行闭包、可用性/隔离恢复与原生审核、retry完整准备范围、取消controller真实归属、Agent动作实际目标。B18 preparing仅证撤权原位保留/普通ready不重发，未证恢复动作。B20 stop/inspect不误拦Conda/展示/配额，ensure/restart/migrate保完整配置及精确窗口。各批首错/修复/提交详见文末索引。

B21 Q9/Q10/S1：公开下载解析同一来源并贯通API→Host→core；共享A不替换项目B；显式/partial server、projectBinding/SSH保原契约。下载启动前消费已取消controller，以notStarted表示零启动，释放仍共同要求原!outcomeUnknown/资源数0；未知或仍有资源保pending，已发保真实退出/unknown。`Temp/g005-b21-index-hi6ti2c5/sftp`语法0，saved6/6；tar首3过1败exit1为CRLF双空行夹具锚点，唯一修锚点fix1单例1/1，共10不同例最终通过、无timeout，原9过不重跑。saved Node exit0/spec汇总COUNT_UNCONFIRMED脚本exit1分开保留。186输入规范换行零差：extension与saved为CRLF候选/LF index等价，tar逐字节；写前过严字节门停报后按此明确契约继续，不改候选/重测。SFTP `be917e0178b2a564b06dc9217498ff8673d8c9eb`、SE仅3docs `701c6d909ec6de8edaff5e48f0262b029b9add1c`，普通Git各exit0、HEAD=origin/master，原证同级`git21-{sftp,se}-*`。无SE产品build/真实端。

已装523/123各一次、未Reload；521/121和522/122旧安装/包/资产保留，不重装/降级/force。B10原`Temp/g005-b10-index-4K6UlU`52项/build8/VM/package13及fixture02/05首错/fix、spec误识/auditENOENT/DEP0169保旧不可变登记。523/123原`g005-b15-index-e1ep58c3`两包、试行Release/下载/客户端与install-*均已审；SFTP包内CRLF/indexLF获准保原包，全Temp搜索拒绝中止不作全盘证明。稳定simpleex-mcp启动器/resolver字节、resolveMcp导出及服务/LocalApiClient文件已核，未调用resolver/握手。旧businessCLI/Draft退役、旧shim ENOENT误判撤回，不恢复。523缺jsonc impl有模块exit1反证；17A及524包已修，未替换安装目录。stopEpoch清零、markJobUnavailable新队列、合法256KiB分页及V2 pending幂等未证缺陷，保原实现；SSH binding缺producer/跨Worker runKey缺消费者/非LONG dispatch观察等撤回线索不复活。

## 524/124累计试行交付

候选`C:/Users/ZLK/AppData/Local/Temp/g005-b20-index-huxyoyhx/{se,sftp}`，唯一SE复用/同根唯一SFTP，隔离四环境/清Git定位/依赖junction。两包各一次npm.cmd run package真实exit0、未重打。SE实际run `se/simple_cluster/reports/test-workflow/2026-12-01T09-30-31-020Z-35360-package/run.json`：8compile/2post/3assemble均exit0/timedOutfalse/treeconfirmed/jobs[]/passed；370项/leak0/missing0/readme违规0，17A真实JSONC后305模块2入口。SFTP仅verify-runtime+assemble，25文件JS语法/Python纯AST/闭包，无其build/全测，npm notice未升级。

| 固定原包/Release | 字节、SHA256、源码 |
| --- | --- |
| [SE v0.5.524](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.524)，se/simple-experiment-0.5.524.vsix | 3189354bytes；`14ce85618481ca2b306b5be99b14a6ec915dc4301218e58b9eeafc2766b6f2fc`；`3a24c2dda0dcd30f698f222f09ccebedcfed8a09` |
| [SFTP v0.2.124](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.124)，sftp/simple-sftp-0.2.124.vsix | 349685bytes；`d336b6afbef25931fd3c9d370acb3a88a24ae6bc0a6f5c34360124ed2758000d`；`03dea79ca7232fea43d274879354f6cee233ac1b` |

精确basename UTF8 checksum97/91bytes，原包字节固定。身份simple-local/universal/engines ^1.100.0及^1.80.0、SE Bootstrap/main/simpleex-mcp及SFTP extension.js、ZIP CRC/无重名、package与index字节、JSONC与功能门vendor、runtime三版本524和两py/manifest摘要、SFTP白名单运行文件均核。定向秘密政策0命中，不证明任意未知秘密。SE6项三docs/package/lock/runtime、SFTP2项package/lock与候选字节及1939/186规范输入相符；两仓各一次普通commit/push/fetch/两rev-parse全0、HEAD=origin/master，总控亲读package/gitdelivery原证。

各一次Release create --prerelease --latest=false真实exit0、draft=false；真实tag/target及仅原VSIX/checksum的大小/digest核符。下载release24-read-we_nuu0h/{se,sftp}与原件逐字节相同、SHA/CRC/身份通过；实际ReleaseClient联网win32-x64，以523/123及524/124输入均up_to_date/updateAvailable=false，普通Latest483/118和权威tag不变、不降级。原package-*/gitdelivery-*/release24-*的完整argv/cwd/out/err/真实exit及说明保留，预检404真实exit1。**524/124未安装**，不以包/发行代宿主验收。

## 第22批活动范围

用户本轮“可以”批准三个功能修正，随后批注要求其它同类身份也贯通。继续现任唯一执行/原单写租约，不新角色。顺序完整实现→审实际index及精确检查→必要检查→终审→普通scoped Git闭合，再下一批；不重复索取已批准范围许可。

| 批次 | 功能终点/范围 | 当前门 |
| --- | --- | --- |
| 22 Q12及同类ID贯通 | windowId/paneId贯通Agent列表、Panel选择/恢复、Host/API/MCP捕获及回包；相邻正确身份链保留，无新兜底 | 终审通过、准SE16项scoped Git。`Temp/g005-b22-index-gtfhrizc` build8/Panel VM、8组22不同例最终通过；test08原0/1 exit1，用户批准保原观察断言直调Runtime并补协议2查询后fix1 1/1，原21过不重跑。fix1选参误写缺--test-name-pattern，实际单文件仅该例、stdout1/1/exit0，无扩覆盖；原argv/首错保留。Git前仅同步最新3docs，生产无变不重测 |

同类追加是功能身份贯通，不授权全量配置冻结、哈希/指纹、新owner/数据库、额外健康查询、兜底/重试/轮询/框架或以缺guard当缺陷。优先复用既有稳定身份，不把历史/未支持入口扩成新功能；发现需实质改变支持契约先交具体方案。Q11不复活，S2退役闭包收缩后置。22通过后按已有交付契约逐门定累计patch/package/试行Release；安装、Reload、正式UI/MCP及真实端仍延期/未授权。

## 功能与身份复核及获批修法依据

用户针对Q12批注：“做好ID身份识别就不可能发生这种事情”，并要求“重新检查所有实现，不要做过度的安全方案，目前不做任何更多的兜底了，先尽可能把所有功能做好”。本轮先重核入口、实际执行和回包身份，停止按缺少guard推导缺陷，不再新增全配置冻结、通用指纹、多层兜底/额外框架。已有安全/权限/删除保护不因本裁决自动删除；只在能说明具体功能用途的负责边界处理。

以当前两仓已发HEAD为准，mixed不当已发事实。已沿当前ToolCatalog字面量入口与本机路由做静态对应检查（127个直接字面量tool声明中，所核本机方法无未解析路由；不包含动态生成条目的完整执行证明）；重点重读tmux任务卡→commandId/输出路径定位→列表windowId/paneId→面板请求→Host→Agent→回包消费、MCP固定来源/路径/长操作记录，以及近期准备派发、产物同步、可用性/隔离恢复Host的实际身份使用。执行者重核SFTP来源解析、API window/instance、server/project/SSH绑定、operation/controller/lease与取消回执。仅源码检查/既有证据复用，未测试/build/现场验收；不声称所有功能已运行通过。

**Q9/Q10已完成，原功能错误结论仍有效。** Q9原sync.fromRemote预览取活动共享配置、core默认取项目sftp.json，支持的A/B差异不需并发即可发生；serverID/显式绑定只对其真实入口生效。本批让原正确的项目来源对象贯通，mapped/Panel原同源不重复修，跨两次独立API请求仍按原确认契约，不声称跨请求冻结。Q10原父controller在ledger/lease等待中已取消，子正确继承却先spawn再注册cancel监听；现启动前消费既有状态。其它传输发送点未逐条证明同例，不泛化；检查结果和原证见B21条目。

**Q11 原“缺guard即可能串项目”的宽泛缺陷结论撤回，退出拟修清单。** McpHost.ts:312–320请求已带固定localPath/source/server，mapped读取还有精确entry/大小/SHA契约；ProjectMcpOperations.ts:12–55按原root和唯一operationId保存结果、查询时核root，不是任意把旧结果当新项目。未把所有消费者现有身份核完就从可选guard未传推导串用，证据不足；返回原请求对应数据本身不构成错误。不得据此给metadata工具增加sync授权、全配置冻结或多层返回复核。权限撤销等既有契约继续保留；没有新证明的功能错误不另立兜底项目。

**Q12 撤回原“同名窗口切换必需全面上下文围栏”的方案，改为稳定ID贯通的具体功能项。** 原表述未充分区分已有身份过滤：PanelHtml:2336–2361任务日志先按commandId/输出目录匹配，4736–4739也核Worker与当前目标；并非只认窗口名字。实际缺口是Agent列表14703同时提供windowId（@N）、panes.id（%N）和session:index展示target，面板resolveJobTmuxWindow仅保session/target，refreshTmuxCapture:2723仍传会话名/序号；Host:28767又按请求字符串回包。列表刷新到发起capture之间，同一窗口重排/移动或关闭后序号复用，会读取旧位置或报错；现有Agent /api/tmux/capture:14566–14583已直接支持稳定@windowId，关闭/附着流程也已有TmuxWindowIdentity，不需要另造保护系统。

最小完整方向是让任务卡、窗口/窗格选择到捕获及回包消费贯通已存在的Worker/窗口或窗格ID，显示名/序号只负责展示；原来支持的直接名称输入继续保留。连接选择与请求/回包按原身份对应，不重新构造全配置指纹、启动额外健康探测或多层冻结。捕获错误照原契约展示，不为了防错阻断正常日志。先核列表生产/选择/捕获/API/MCP消费者与既有小型fake，保证移动/重排读原窗口、关闭不读新占位、正常切换/名称兼容；不是现场复现，也不把更广的跨项目串用当已证事实。复核时未编写或运行新测试；现按第22批门实施。

**功能优先与收缩次序。** 现保留已获批Q9来源一致、Q10取消语义、Q12及同类稳定ID贯通；它们不是新增安全架构。S1仅随Q9合并重复解析。S2退役MCP独占分支/依赖/schema与失效指南后置，不能为收缩影响当前支持入口、共享helper或擅自退役测试；保显式unsupported。Q4现有root/实例/controller替换/自然结束、原删除/锁/unknown/防重发均无依据删除。现有功能若有真实误阻按其实际消费字段修正，不把全配置变化都当目标变化，也不以功能优先名义静默扩大权限。

复核源码结论与B21真实假端通过分开记录；用户已批准21–22范围，现推进22，不以此前合法空闲停止授权工作。检查门逐项审核，全部无关mixed/六dirty dist/Temp/事故锁保护。524/124未安装，安装/Reload/专用安全实例Panel/API/MCP与前期延期项继续后续联合，G005未结案。root仅更新plan/README，execution仍执行独占，三docs随未来获准功能批，不metadata Git。

真实归并失败保留：B20两次写前断言未写，暂缓到达时原子Git已完，原docs更正已随累计交付，不改历史；发行归并两次exit1未写（含人为15500阈值）；前一轮两次长度断言18090/17734超16200均写前exit1后整体压缩。只读路径/通配/cwd错误、取行IndexError与截断已定向补读；本轮root误读不存在git21-sftp-stage.json exit1未写，SE原日志随后补读成功。本次root只读rg使用PowerShell不支持花括号列表ParserError exit1未写，已沿实际Experiments调用链补读。不算产品失败/行为通过。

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
- 17A `Temp/g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`原模块单次exit1/MODULE_NOT_FOUND；`Temp/g005-17a-index-Ciyrsm` build8含真实JSONC门/VM及1例通过，7项/1939输入一致；SE `1e5fb59f6a4bed2133d25af7b9ce18ca92fadea2`。两锚点exit1未写保留，包前新门随后在524 package实际通过，未验宿主。
- B18 `Temp/g005-b18-index-c4HnJH`：首build exit1/gate02 tsc=2两条TS2345，成对Worker/command修复、双空未派保留；build-fix1八门/VM通过。test01首0/2因fake缺完成提示helper，仅补pending空数组后fix1 2/2；test02 5/5；test03首5/6，仅修fake canonical项目身份并添view诊断，失败例fix1 1/1，原5过不重跑；test04 2/2、test05 1/1，共16不同例最终通过。21项/1939输入一致；SE `896352ca079d12bb113c59b37f6bd91d6bda4463`。
- B19 `Temp/g005-b19-index-ymnrclw2`：SFTP checkout/两JS语法/13例全exit0、无首错，186输入/3项字节及SE三docs快照相符。SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`、SE `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc`；SE首次预检遇root归并，工作树/index断言exit1未提交，按最新字节复检成功，原git19-se-*/fix1保留。SFTP自然fetch已有123 tag，无远端ref写。
- B20 `Temp/g005-b20-index-huxyoyhx/se`：build8/VM0，run `2026-12-01T09-14-25-259Z-10644-build/run.json`；test01首2过1败/exit1，窗口fake跨realm比较且缺UiCommandCancelled，失败例fix1 1/1；test02首0/3 exit1，fixture直接new Function未转译原TS，转译后fix1 3/3；test03 alias 1/1，最终7不同例通过。原两过不重跑、生产不改求绿/不重build，7项字节/1939规范输入无差，原input-compare-final.json/test-*/planner/build/panel-vm保留。SE `296674cac9852c9768aa1e1039ca67f7419c82c6`精确7项普通commit/push/fetch全0、HEAD=origin/master，总控亲读git20-*。legacy blob `663e85b5e44c572c008d727bf772923c6fcdfeb9`。root随后两次大段归并写前长度断言exit1均未写；第一次失败后工具编排仍发Git派单，纠正暂缓到达时原子Git已完成，提交为当时原docs，无回滚/amend/metadata补提交，本批更正随累计交付纳入。

各获准planner均compile8/jobs0/prereq[]/hooks zero；最终build门exit0/timedOutfalse/treeconfirmed/jobs[]，行为最终fail/cancel/skip0/无超时；各批普通Git均已闭合。首错/只读错误/未写失败、原run.json及git-*留各候选同级。真实Host/UI/MCP/Worker和各字段现场竞态未验，全部mixed/六dist/Temp/锁保留，安装验收不因源码闭合消失。
