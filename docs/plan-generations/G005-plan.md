# G005 累计试行交付与保留正式验收

> **用户2026-12-01“开始”批准Q1/Q2/Q4–Q7修复及Q3澄清按16–20连续实施，再次“开始”批准Q8插17A。1–22及17A源码/规定检查/Git已闭合；524/124版本/包/源码及真实试行发行已审，用户随后“可以”批准Q9/Q10及收窄Q12，并追加同类现有ID贯通；21–22均已检查/Git闭合，转累计补丁版本与试行交付预检。Q11宽泛结论撤回，不新增兜底。完成实施退出活动清单、证据保留；安装/Reload/正式UI/MCP验收后续联合，整代未结案。完整实现→集中必要检查→终审→普通Git闭合后继续，不重复问已批准批次的继续。**
>
> 本文为原G005计划修订，不新增需求代次、执行或审核角色。已完成实施细目退出活动清单，验收记录和原证保留；完整合并方案与旧详细计划可从SE不可变提交`d6150648aedd4d361e09e63a452174dd4016ab56`的本路径取回，不另建备份文件或metadata提交周期。

## 当前事实与唯一职责

当前两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 本机根 | 已push/fetch核对的master基线 |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator | `4e71cf27c47a364c5987069f57d4ce86ab4bf141` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp | `be917e0178b2a564b06dc9217498ff8673d8c9eb` |

B21两仓各3项、B22 SE16项普通commit/push/fetch闭合，总控亲读原argv/out/err/exit0及实际HEAD=origin/master、空index；mixed/六dirty dist保留。B20原docs状态及root失败记录已随524/124正常交付更正，不改历史。当前产品事实以HEAD及本批实际差异为准。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a22fdc-ad81-7760-9248-6e1d39898c16/local`，Sol/high，独占plan/README、协调/终审。唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23120-a8a4-73a0-b59f-38c51621088f/local`，Terra/high，独占两仓产品/API/MCP/UI/test、execution及串行scopedGit；0压缩时resolved/turn已亲核match/continue，完整背景后正式交权。双方实际priority仅记录不改档。前执行01a22f9d实核7压缩/post5峰300825达自然阈值，停写释放/无在途/旧turn结束后接替；交班时B21未写，新执行现已完成B21–22。01a22caa/01a22b44及旧总控01a22bd5等退役不唤醒。旧rollout有引用/物理安全未证，原位保留不归档/移动/删除。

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

B1–22及17A退出活动实施清单，正式验收仍保留；历史检查不重跑。B1–15完整实现/提交/首错保SE不可变`3a0c410d107780ce4295f543ba8190e5e5ec7e80`本路径，B16–20/17A保`3a24c2dda0dcd30f698f222f09ccebedcfed8a09`本路径及execution；完整获批21–22复核方案和B21首错保`701c6d909ec6de8edaff5e48f0262b029b9add1c`本路径及execution。归并不删除原证/候选或改变覆盖/退役状态。

B11–15修复暂存槽/精确job产物、直连guard、配置保存与接收/逐卡map/分支record、UTF8游标/live输出、批提交结果/请求观察、实际同步授权及全部Worker准备。原候选依次`Temp/g005-b11-index-oxgjevar`、`g005-b12-index-ed5y23qx`、`g005-b13-index-bsg2gdy_`、`g005-b14-index-y1_8ul7w`、`g005-b15-index-e1ep58c3`；24/16/4/9/12不同例最终通过，各build8/VM，SFTP必要语法。B11 spec汇总误识后仅续未跑组；B12 fake缺agentRuntimeDirs等6败fix1；B14三次写前长度失败；B15 fake缺sftpNotStarted两败/文案一败分别fix1，原通过不重跑。原exit/argv/out/err及全部历史首错保各候选与上述不可变登记。

B16–20/17A实现组合查询和LONG生命周期、单Worker未核文件语义、产物发送边界、JSONC自包含运行闭包、可用性/隔离恢复与原生审核、retry完整准备范围、取消controller真实归属、Agent动作实际目标。B18 preparing仅证撤权原位保留/普通ready不重发，未证恢复动作。B20 stop/inspect不误拦Conda/展示/配额，ensure/restart/migrate保完整配置及精确窗口。各批首错/修复/提交详见文末索引。

B21 Q9/Q10/S1：公开下载解析同一来源并贯通API→Host→core；共享A不替换项目B；显式/partial server、projectBinding/SSH保原契约。下载启动前消费已取消controller，以notStarted表示零启动，释放仍共同要求原!outcomeUnknown/资源数0；未知或仍有资源保pending，已发保真实退出/unknown。`Temp/g005-b21-index-hi6ti2c5/sftp`语法0，saved6/6；tar首3过1败exit1为CRLF双空行夹具锚点，唯一修锚点fix1单例1/1，共10不同例最终通过、无timeout，原9过不重跑。saved Node exit0/spec汇总COUNT_UNCONFIRMED脚本exit1分开保留。186输入规范换行零差：extension与saved为CRLF候选/LF index等价，tar逐字节；写前过严字节门停报后按此明确契约继续，不改候选/重测。SFTP `be917e0178b2a564b06dc9217498ff8673d8c9eb`、SE仅3docs `701c6d909ec6de8edaff5e48f0262b029b9add1c`，普通Git各exit0、HEAD=origin/master，原证同级`git21-{sftp,se}-*`。无SE产品build/真实端。

B22 Q12及同类身份链：原生windowId/paneId贯通Agent list-panes、Panel任务/普通窗口/窗格选择及旧状态首次解析后保存、Host/API/MCP请求和回包、Runtime已有观察。已正确的attach/stop、Worker/project/command及operation/instance/controller链保留，无新身份/兜底。`Temp/g005-b22-index-gtfhrizc/se` planner8/jobs0/prereq[]/hookszero、build8 exit0/timedOutfalse/treeconfirmed/jobs[]、Panel模块及render3VM通过。8组8/4/1/2/2/1/3/1共22不同例最终通过：test08首0/1 exit1是旧fixture期待公开查询隐式日志/进度；用户明确“允许”后保原观察断言直调Runtime，另验协议2 queryProject精确身份/running/progress=null/无隐式HTTP，fix1仅该例1/1，原21过不重跑。fix1选参误把argv[5]替换，缺--test-name-pattern；原实际单文件仅该case、stdout1/1/exit0/no timeout，按真实等价范围接受，不改原json/重测。1939输入仅检查后两docs差异，最终最新3docs同步后16项index/candidate逐字节同；SE `4e71cf27c47a364c5987069f57d4ce86ab4bf141`普通commit/push/fetch与最终两rev-parse exit0、HEAD=origin/master、空index，精确16项无dist/删除/mixed，原`git22-01`至`git22-19`与test-*原位保留。SFTP本批无新提交；未验真实端。

已装523/123各一次、未Reload；521/121和522/122旧安装/包/资产保留，不重装/降级/force。B10原`Temp/g005-b10-index-4K6UlU`52项/build8/VM/package13及fixture02/05首错/fix、spec误识/auditENOENT/DEP0169保旧不可变登记。523/123原`g005-b15-index-e1ep58c3`两包、试行Release/下载/客户端与install-*均已审；SFTP包内CRLF/indexLF获准保原包，全Temp搜索拒绝中止不作全盘证明。稳定simpleex-mcp启动器/resolver字节、resolveMcp导出及服务/LocalApiClient文件已核，未调用resolver/握手。旧businessCLI/Draft退役、旧shim ENOENT误判撤回，不恢复。523缺jsonc impl有模块exit1反证；17A及524包已修，未替换安装目录。stopEpoch清零、markJobUnavailable新队列、合法256KiB分页及V2 pending幂等未证缺陷，保原实现；SSH binding缺producer/跨Worker runKey缺消费者/非LONG dispatch观察等撤回线索不复活。

## 524/124累计试行交付

候选`C:/Users/ZLK/AppData/Local/Temp/g005-b20-index-huxyoyhx/{se,sftp}`，唯一SE复用/同根唯一SFTP，隔离四环境/清Git定位/依赖junction。两包各一次npm.cmd run package真实exit0、未重打。SE实际run `se/simple_cluster/reports/test-workflow/2026-12-01T09-30-31-020Z-35360-package/run.json`：8compile/2post/3assemble均exit0/timedOutfalse/treeconfirmed/jobs[]/passed；370项/leak0/missing0/readme违规0，17A真实JSONC后305模块2入口。SFTP仅verify-runtime+assemble，25文件JS语法/Python纯AST/闭包，无其build/全测，npm notice未升级。

| 固定原包/Release | 字节、SHA256、源码 |
| --- | --- |
| [SE v0.5.524](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.524)，se/simple-experiment-0.5.524.vsix | 3189354bytes；`14ce85618481ca2b306b5be99b14a6ec915dc4301218e58b9eeafc2766b6f2fc`；`3a24c2dda0dcd30f698f222f09ccebedcfed8a09` |
| [SFTP v0.2.124](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.124)，sftp/simple-sftp-0.2.124.vsix | 349685bytes；`d336b6afbef25931fd3c9d370acb3a88a24ae6bc0a6f5c34360124ed2758000d`；`03dea79ca7232fea43d274879354f6cee233ac1b` |

精确basename UTF8 checksum97/91bytes，原包字节固定。身份simple-local/universal/engines ^1.100.0及^1.80.0、SE Bootstrap/main/simpleex-mcp及SFTP extension.js、ZIP CRC/无重名、package与index字节、JSONC与功能门vendor、runtime三版本524和两py/manifest摘要、SFTP白名单运行文件均核。定向秘密政策0命中，不证明任意未知秘密。SE6项三docs/package/lock/runtime、SFTP2项package/lock与候选字节及1939/186规范输入相符；两仓各一次普通commit/push/fetch/两rev-parse全0、HEAD=origin/master，总控亲读package/gitdelivery原证。

各一次Release create --prerelease --latest=false真实exit0、draft=false；真实tag/target及仅原VSIX/checksum的大小/digest核符。下载release24-read-we_nuu0h/{se,sftp}与原件逐字节相同、SHA/CRC/身份通过；实际ReleaseClient联网win32-x64，以523/123及524/124输入均up_to_date/updateAvailable=false，普通Latest483/118和权威tag不变、不降级。原package-*/gitdelivery-*/release24-*的完整argv/cwd/out/err/真实exit及说明保留，预检404真实exit1。**524/124未安装**，不以包/发行代宿主验收。

## 累计交付活动范围

用户已批准的21–22完整功能均闭合，继续现任唯一执行/原单写租约，按既有累计交付契约推进新patch/package/试行Release；安装、Reload与正式联合验收依用户继续延期。

| 阶段 | 范围 | 当前门 |
| --- | --- | --- |
| 两仓累计交付 | SE纳B22，SFTP纳B21；版本与原包已审，源码Git及真实试行发行分门审核 | 525/125各一次package及完整性审核通过，准SE6项/SFTP2项串行普通scoped Git；试行Release待Git闭合另门，install/Reload延期，Latest483/118不提升 |

525/125固定原包位于`C:/Users/ZLK/AppData/Local/Temp/g005-b22-index-gtfhrizc/{se,sftp}`：SE `simple-experiment-0.5.525.vsix` 3189889bytes、SHA256 `558fcda5853f40ef7590703793e97857426ddf711a02041cb9a6b24e3cebe222`；SFTP `simple-sftp-0.2.125.vsix` 349877bytes、SHA256 `a06e2308231093aefc26cc5f90d315a80cb257dc0db5a907b121880d35065803`，各UTF8 checksum绑定精确basename。两包各一次package exit0；SE实际run `se/simple_cluster/reports/test-workflow/2026-12-01T11-45-39-133Z-20032-package/run.json` 13门exit0/no timeout/treeconfirmed/jobs[]，含JSONC真实功能、ZIP内容政策及runtime闭包；SFTP25文件语法/纯AST/闭包通过。ZIP CRC/身份/版本/universal/engines/main/bin、SE362个dist/bin文件及JSONC字节、runtime三版本525与Agent/Scheduler摘要、SFTP24个非生成白名单条目和定向秘密检查均已审；不声称任意秘密或真实宿主通过。

原`delivery-selected-compare.py`因SFTP候选CRLF/index LF过严原始bytes断言exit1保留，按Windows既有契约fix1 exit0：SE6项候选/index/工作树逐字节一致，SFTP2项候选/index仅CRLF→LF等价、工作树/index逐字节一致。版本源码/compiled/manifest一致、原包SHA未变，未重包/重跑行为。原证同级`delivery-{package-plan,se-package,sftp-package,identity,selected-compare-fix1}*`。Git仅SE package/lock/RuntimeManifest及最新三docs、SFTP package/lock；先SE后SFTP，各原基线核符后普通commit/push/fetch，任何失败或远端前进停报，不扩大scope或改历史；尚未Git/Release/install。

同类追加是功能身份贯通，不授权全量配置冻结、哈希/指纹、新owner/数据库、额外健康查询、兜底/重试/轮询/框架或以缺guard当缺陷。优先复用既有稳定身份，不把历史/未支持入口扩成新功能；发现需实质改变支持契约先交具体方案。Q11不复活，S2退役闭包收缩后置。22通过后按已有交付契约逐门定累计patch/package/试行Release；安装、Reload、正式UI/MCP及真实端仍延期/未授权。

## 功能与身份复核依据及未决边界

用户要求“做好ID身份识别”“不要做过度的安全方案”“先尽可能把所有功能做好”，已批准Q9/Q10和收窄Q12及同类现有ID贯通。只读复核依据已发HEAD，mixed不当已发事实；127个直接字面量tool所核本机方法均有路由，不包含动态条目的完整执行证明，也非全仓运行通过。完整方案/原行号保不可变B22提交`4e71cf27c47a364c5987069f57d4ce86ab4bf141`本路径，B21–22实际检查/首错见上文与原候选。

Q9原默认下载预览取活动共享A而core取项目配置B，无并发也可分叉；serverID/显式绑定不能证明该无绑定入口同源。B21沿原正确项目来源贯通API/Host/core，保显式/partial server及projectBinding/SSH，不把原同源mapped/Panel重复改造；跨两次API请求仍原确认协议，未声称跨请求冻结。Q10原父controller在ledger/lease等待已取消、子继承却先spawn后监听；B21发送前消费原状态，notStarted零启动且释放仍需无unknown/活动资源。其他发送点未逐条证实同例，不泛化。

Q11“缺guard即可能串项目”撤回：McpHost请求已有固定localPath/source/server，mapped有entry/大小/SHA；ProjectMcpOperations按原root和唯一operationId记录/查询。返回原请求数据不等于错用，不给metadata工具额外sync授权或全配置冻结。SSH binding缺producer、跨Worker runKey缺支持消费者、非LONG dispatch观察等撤回线索不复活。

Q12原任务日志已有commandId/输出目录及Worker过滤，不是只认名字；具体缺口为列表有@window/%pane而选择/捕获仍用session:index，重排或槽复用可换对象。B22贯通既有原生ID至枚举、任务/普通窗口/窗格选择、旧状态首次解析后保存、Host/API/MCP和回包；名字/序号只展示，明确名称输入仍支持。已正确attach/stop及Worker/project/command、operation/instance/controller链保持，不新增身份系统、全量指纹、额外健康探测或多层冻结，错误原样可见。收窄方向/受影响消费者已完成有限检查，不称真实tmux/UI通过。

S1随Q9合并解析已完成；S2退役MCP独占分支/依赖/schema及失效指南后置，不能擅退入口/测试或影响共享helper。Q4 root/实例/controller替换和自然结束、原删除/锁/unknown/防重发无依据移除。stopEpoch清零、markJobUnavailable新队列、256KiB分页及V2 pending幂等未证缺陷，保原实现。功能误阻按实际消费字段处理，不静默扩大权限。524/124未安装，525/125也未安装；安装/Reload、专用安全实例正式Panel/API/MCP和早期延期项仍后续联合，整代未结案。

归并真实失败仍保：B20两次写前断言未写，暂缓到达时Git已完，原docs更正随524累计交付；发行归并两次exit1未写（含人为15500阈值），前轮18090/17734超16200两断言写前失败后整体压缩。只读路径/通配/cwd错误、IndexError/截断已补读；root误读git21-sftp-stage.json exit1，后补原SE日志；本轮rg花括号列表PowerShell ParserError exit1后沿实际调用链补读。均非产品行为失败，不据此伪造通过或新增metadata提交。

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

完整旧实现、真实首错与修复、完整SHA/逐argv/cwd/out/err/exit、run.json与Git日志保SE不可变`3a24c2dda0dcd30f698f222f09ccebedcfed8a09`本路径及execution，原候选原位保留。以下为定位摘要，非新测试/覆盖删减；Temp根同前。

| 批次/候选目录 | 已核结果与首错定位 | 普通Git闭合提交 |
| --- | --- | --- |
| 16 `g005-b16-index-HGYGSv` | 7过/build8/Panel VM；12项/1938输入相符。暂存CR规范、锚点一次和三次写前长度失败保留 | SE `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788` |
| 17 `g005-b17-index-A0F2xv` | 首4例2过2败exit1；prepared改核b失效chunk不发、c仅合法job0/sourceSHA且job1证明不恢复，lost-response fake补第10参branch使第12参inventoryFailures生效，保unknown不重发/settle/完整身份。仅两败fix1 2/2；生产不改求绿/build8/VM，7项/1938输入 | SE `f4f6d41e9090a643fc368535156b17636075aa8d` |
| 17A `g005-17a-index-Ciyrsm` | 原已装模块单次exit1 MODULE_NOT_FOUND原证`g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`；build8含JSONC真实门/VM、好bundle与坏UMD1过，7项/1939输入。两锚点exit1未写；包前门后在524实际过，宿主未验 | SE `1e5fb59f6a4bed2133d25af7b9ce18ca92fadea2` |
| 18 `g005-b18-index-c4HnJH` | 首build exit1/gate02 tsc2两TS2345，成对身份修复且双空未派保留；fix1 build8/VM。test01首0/2 fake缺完成提示，补pending空数组后2/2；02 5/5；03首5/6，仅修fake canonical projectId/添view诊断，败例fix1 1/1；04 2/2、05 1/1，16不同例。21项/1939输入 | SE `896352ca079d12bb113c59b37f6bd91d6bda4463` |
| 19 `g005-b19-index-ymnrclw2` | SFTP语法/13例全0无行为首错，3项/186输入及SE3docs匹配。SE首次预检恰逢root归并、index断言exit1未提交；取最新docs复检成功，原git19-se-*/fix1保留；自然fetch旧123tag无远端ref写 | SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`；SE `98d2a476fc8a6da30ee8259ea80c66e812eb2ebc` |
| 20 `g005-b20-index-huxyoyhx/se` | run `2026-12-01T09-14-25-259Z-10644-build/run.json` build8/VM；01首2过1败，跨realm比较/缺UiCommandCancelled，仅败例fix1 1/1；02首0/3 fixture直接new Function未转译TS，转译后fix1 3/3；03 alias1/1，7不同例。原通过不重跑/生产不改求绿，7项/1939输入，legacy blob663e85b5e44c572c008d727bf772923c6fcdfeb9 | SE `296674cac9852c9768aa1e1039ca67f7419c82c6` |

B20 root两次大段归并写前长度exit1均未写；首次失败后工具编排仍发Git，纠正暂缓到达时原子Git已完成，提交当时原docs。无回滚/amend/metadata补提交，更正已随累计524版本交付纳入。各获准planner均compile8/jobs0/prereq[]/hookszero；最终build门exit0/timedOutfalse/treeconfirmed/jobs[]，行为最终fail/cancel/skip0/no timeout，普通Git已闭合。真实Host/UI/MCP/Worker及各字段现场竞态未验；mixed/六dist/Temp/锁保留。
