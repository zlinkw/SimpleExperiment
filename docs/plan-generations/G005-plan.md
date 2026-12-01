# G005 第15批实施与保留正式验收

> **2026-12-01用户在完整方案讨论后明确回复“开始”，批准P1–P11、O1/O2和V1/V2条件处理。第11–15批严格顺序：完整实现→集中必要验证→总控审核→普通scoped提交推送闭合后才切下一批。第11–14批已闭合，当前第15批完整实现放行；累计打包交付逐门审核，正式验收继续保留。**
>
> 本文为原G005计划修订，不新增需求代次、执行或审核角色。已完成实施细目退出活动清单，验收记录和原证保留；完整合并方案与旧详细计划可从SE不可变提交`d6150648aedd4d361e09e63a452174dd4016ab56`的本路径取回，不另建备份文件或metadata提交周期。

## 当前事实与唯一职责

当前两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 本机根 | 已push/fetch核对的master基线 |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator | `998185630a1bb72f81a2646ffe1aa20ccd251967` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp | `c064dba3d7482025fe9cc32c6753c2dc34adff2f` |

B14完成后总控亲核SE实际11项提交、HEAD=origin/master、空index及原Git日志；SFTP本批未动。原mixed及六dirty dist仍保留。新批须读当前plan/execution和必要源码/测试与真实Git状态，不能把工作树mixed当作已发修复。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a22fdc-ad81-7760-9248-6e1d39898c16/local`，Sol/high，实际service_tier=priority仅记录不改档；自身resolved/turn均match/continue、完整续读后已获旧总控01a22bd5正式释放，独占本文、README、协调及最终审核，不抢产品实现/测试/Git。唯一执行同题《执行》`01a22f9d-5809-72e1-95fd-862bd0ae43b0/local`，Terra/high，实际service_tier=priority仅记录不改档，持产品/API/MCP/UI/test、execution及两仓串行scopedGit单写租约。新执行resolved/turn已由总控亲核match/continue并正式交权，旧01a22caa及更早执行已停写释放、无在途且idle，不唤醒；旧rollout有引用保原位。

原同id ACTIVE hourly automation指向现总控，按本文当前执行指针检查真正意外idle。执行有授权内独立工作不得自行停工；总控完整派单成功且只等交包时结束本轮角色空闲，按必要消息接续，不循环wait/poll、索ACK或重复派发。合法待决/在途未知不重放。接替仅按caveman自然阈值与真实模型门槛，同角色完整背景/停写/租约交权后更新唯一指针，不因交班把G005结案。

本文cap18000、90%=16200前全文语义归并；execution cap12000、90%=10800，由执行独占且达到前整体归并。保实际首错、退出码、未完成/未知、证据路径与保护，复用当前文件/原日志，不另建审计报告、指纹/证明系统或归档工程。记录随完整功能批次提交，不为压缩或metadata单独Git。

## 保留的正式验收与当前交付

| 范围 | 已有事实 | 待办/边界 |
| --- | --- | --- |
| B1–14源码与规定范围开发检查 | 相应批次已审核、提交推送；不是全仓测试 | 新变化仅补实际受影响消费者，不重跑历史证明链 |
| SE522/SFTP122包、试行发行、本机安装 | B10已完成各一次package、试行Release真实读回、实际客户端不降级及各一次install；code与磁盘版本相符 | 不重装/降级/force；B11–14源码变化尚未成为新安装包 |
| 真正Panel按钮/布局与实际Host/MCP | 候选模块及真实render脚本VM通过；已装稳定simpleex-mcp链/文件存在，未握手 | **正式验收继续保留**，待后续约定节点用户Reload后在专用安全实例联合验收，不催立即Reload |
| 真实Worker/SSH/Agent/tmux/GPU、科研运行、传输、删除/ref和远端部署 | 本轮未授权/未验，远端未更新 | 源码、包、安装、延期或假端检查均不授予真实对象权限 |

B10源码：SE`29613f34365c06117737efdacd291d9e3f9762ea`、SFTP`ea8345e3383283144b7d482c2c819964b0e2988b`；唯一候选`C:/Users/ZLK/AppData/Local/Temp/g005-b10-index-4K6UlU/{se,sftp}`，原日志同级logs。规定52项、SE build8/Panel3脚本、package13门/runtime305模块2入口及SFTP自身25文件闭包通过。02/05夹具首错及fix1/fix2、01 spec汇总更正/audit ENOENT保留，未改生产求绿。

- [SE v0.5.522](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.522)：3170205bytes，SHA256 `b404a08a83dec0c0d84aa5bf2af07e0a526244518e54c6c7d1e9c06194c59a6f`。
- [SFTP v0.2.122](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.122)：347780bytes，SHA256 `6bef9ae8f34673699444455695e10c58021a6021ad2698a771d76d20a3ade05c`。

两试行均draft=false/prerelease=true/latest=false，tag指B10已验证提交，精确basename的.sha256与下载包/ZIP相符。实际ReleaseClient以旧/新试行版本为输入均Latest483/118、updateAvailable=false，不降级。各install:latest一次exit0，DEP0169警告保留；未Reload/真实握手。业务simpleex CLI及Draft明确退役，旧shim ENOENT误判已更正，不恢复CLI、不改旧shim；稳定入口simpleex-mcp。

权威Latest仍SE0.5.483=`0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP0.2.118=`23cbf92918c7b63cf4674a4159c3f06120037e5d`；无具体版本提升授权，不因泛泛“可以”或开发通过提升。源码push、包、远端Release、本机安装、真实宿主验收及Worker部署分别报告，不以其中一项代另一项。

## 已完成批次的验收记录

| 批次 | 已完成用户功能与结果 | 源码闭合与必要证据 |
| --- | --- | --- |
| 11 P1–P3、V1 | 当前项目精确job产物核查/同步MCP与面板共Host；122实际暂存能力、受控隔离后独立原生双页永久删除审核；直连guard头/NUL名单分流。确定未发送登记可结算，unknown不重发；MCP保cancelled/submitted/unknown/failed/completed及token，非零执行器错误与路径gone分别显示。V1实际controller取消与API signal可分离，局部写前/返回后复核已验证。 | SE`2f27b393080fd2854bb9af5fd79a57b60ad2ed85`（16项）、SFTP`c064dba3d7482025fe9cc32c6753c2dc34adff2f`（3项），各commit/push/fetch exit0、HEAD=origin/master。候选`Temp/g005-b11-index-oxgjevar/{se,sftp}`，8组5/3/7/1/1/4/1/2共24通过，build8/Panel模块+3脚本/SFTP语法通过；index逐字节/非dist1937、186一致。首组Node真实5通过、汇总误识spec后停止，修汇总仅续2–8，原输出保留不重跑。 |
| 12 P4/P5/O2 | MCP完整逐卡map沿原规范化保存/读取，合法0/继承/清除及原生确认；本机保存与每Worker not_sent/unconfirmed/failed/received分开；分支操作返回实际record。profile队列实际update前可选guard及冻结grant保本次新配置，未发布失效/已保存后变化分别回报，旧消费者原行为保留。 | SE`67a1b907dfab90a45252508f2149cfb3f68d6e34`（16项），commit/push/fetch exit0、HEAD=origin/master；SFTP未改。候选`Temp/g005-b12-index-ed5y23qx/se`，2/6/6/2共16通过，build8/Panel模块+3脚本通过，index逐字节/非dist1937一致。第二组首轮exit1、0过6败，fake Host缺agentRuntimeDirs；仅补必要fixture依赖后fix1为6/6，原断言/首错保留，生产未改、不复跑第一组。 |
| 13 P6/P7 | 两Agent日志入口共用UTF8字节页；初尾回看<=3字节仍覆盖已知EOF，非零since严格核完整跨界字符后回首字节，未完整尾字节留续读，非法字节replace，byte游标与普通页上限保留。API/MCP/Panel同项目signal/Worker/client，缓存前复核和disconnect世代；不因无关配额/显示名取消同源读取。 | SE`d6150648aedd4d361e09e63a452174dd4016ab56`（9项），commit/push/fetch exit0、HEAD=origin/master；SFTP未改。候选`Temp/g005-b13-index-bsg2gdy_/se`，2/1/1共4项通过、无行为首错，build8/Panel模块+3脚本通过；index逐字节/非dist1938一致。原run.json为2026-12-01T04-15-42-898Z-39224-build/run.json，Git日志同级git-*，Python脚本/样本保留。只读cwd拼写及git show缓冲不足错误见execution，不作产品失败/行为通过证据。 |

上述Temp均在`C:/Users/ZLK/AppData/Local/Temp/`；原argv/cwd/完整stdout/stderr/退出、首错和候选保留，总控已亲读实际结果/提交范围。B1–10完整旧提交、批次原证及失败在execution和不可变历史；B5最终SE b08e2d679e2b712aa185b66d74348e29d27ee961/SFTP fcd1d66bae500616038e9cdac10e9d2eb97dcbea，521/121已试行各安装一次。B6/7/8/9规定26/20/38/40项及build/VM已审闭合，不因新批重跑；其完整SHA见execution及B13原计划。未把旧G004结案或追补为当前开发前置。

## 第14批已完成的验收记录

P8保真实停止原因及已提交/unknown/not_sent/remaining，不重派或回滚；partial与取消不冒充实验失败。P9沿既有元数据区分当前active、重载interrupted/unknown及终态结果unavailable；O1保tool_request和receiptProvesExperimentCompletion=false，请求成功与原业务failed/cancelled/unknown/partial分开，Host/API/MCP/Panel同义。不持久完整payload、不重放或新增轮询器。

SE`998185630a1bb72f81a2646ffe1aa20ccd251967`（11项）普通commit/push/fetch均exit0、HEAD=origin/master，总控亲核实际提交/空index及原Git日志。唯一候选`Temp/g005-b14-index-y1_8ul7w/se`，3组6/2/1共9通过，fail/cancel/skip0、exit0、无超时或行为首错；build八门及Panel模块+真实render3脚本VM均通过。原run.json为`simple_cluster/reports/test-workflow/2026-12-01T04-37-27-769Z-20816-build/run.json`，argv/cwd/out/err及git-*同级保留；11项index/候选字节一致、非dist1938规范行尾一致。execution归并三次长度断言写前失败、后整体归并通过，原证保留。SFTP未改，未新包/发行/安装，真实UI/MCP未验；已完成实施退出活动清单，不重跑本批。

## 当前活动第15批：派发授权、范围与累计交付

P10/P11完整实现、集中必要检查及523/123累计打包已最终审核通过，V2只读裁定关闭；当前仅放行两仓本批普通scoped Git闭合，尚未放行远端发行/安装。已核新版本tag/Release未占用，真实404/只读预检及失败保留，不覆盖历史资产。

**P10**仅修写入授权检查通过后await期间撤权的窗口。原“初始无sync也能上传”已撤回：syncCodeTargets→confirmRemoteWriteTargets→authorizedRemoteTargets实际先核sync和每个写Worker。复用原授权，在本次实际写目标及发送边界重核；等待后撤权停止新写，不增加无关检查。

**P11**显式task_dispatch的所选Worker范围，与原运行契约要求准备全部启用Worker不一致，实际写确认正确拒绝其他准备目标，形成合法请求误阻。保全部Worker准备，不为通过缩到单Worker；明确区分任务目标与本次preparationWorkerIds/实际准备范围，原生审核完整准备目标并逐项核原grant，缺哪些授权就报哪些，不静默扩大grant/借其他窗口或把一次scope借给无关后台任务。quota_remaining原本全Worker范围不能套同误阻结论；普通独立后台队列不受本次scope误伤、不借tick越权。不兜底要求所有无关Worker/agents权限。需真实Gateway→Host→假准备/同步/派发有限覆盖。

**V2只作契约验证。** DistributedPlanQueue同prior终态与pending互斥的退休例外是死条件，但外层实际拦本机未派pending重复声明；不能据此推论合法重跑受阻/重复派发或直接删防重派。先核真实迁移契约、可达状态及最小假端清单供总控授权，证实不成立就如实关闭，不为完成条目制造产品改动；不改已有可信终态/unknown边界。

第15批首轮静审：11项index与必要生产链未定位必须返修的产品缺陷，尚未运行行为/build。补测仅扩既有两套件：P10模拟SFTP异步准备后撤grant/目标并实际调用发送guard；P11实际Local API外部内部标记不能跳原生确认，已结束MCP调用之外的普通ready派发不受单次scope误伤，并补准备IDs非法组合。补完再交精确清单审核，不建候选。V2总控已亲核真实enqueuePlan外层pending防重及同workflow幂等，条件项关闭为未证实缺陷、保原代码；不修旧fixture或新增测试，不记运行通过。

覆盖增量已完成并亲审，生产blob不变：legacy `5ea8a91ef09a7a7cf06cf19154dfe9ac485bd940`。集中检查两组各6项：codeSyncContextFence仅normal/write/grant-revoked/target-revoked/send-grant-revoked/send-target-revoked；mcpTaskDispatch精确6个具名例，含真实Gateway/Host、直接API取消和独立普通ready派发。单Node单文件内外20秒串行，无真实端；先核planner compile8/jobs0/prereq[]/hooks0，再build八门及Panel模块+真实render3脚本VM。11项精确index、四环境隔离、清Git定位变量、依赖复用及原完整日志要求不变；有真实失败按具体影响返修，不复跑有效前批。完整结果与候选一致性交回再裁Git。

第15批验证审核结果：唯一候选`Temp/g005-b15-index-e1ep58c3/se`，build八门和Panel模块/真实render3脚本VM通过；run.json为`simple_cluster/reports/test-workflow/2026-12-01T05-00-27-232Z-33272-build/run.json`。第1组首轮exit1、4过2败，fake发送guard缺实际接口的sftpNotStarted标注，误入unknown路径缺helper；仅补真实契约标注，原错误/零发送断言保留，两个失败例fix1为2/2。第2组首轮exit1、5过1败，quota分支真实“项目、GPU 配额或连接已变化”未被断言接纳；仅补该文案，原拒绝/零发送断言保留，该例fix1为1/1。合并覆盖12个不同用例通过，无超时，不重跑原9个通过例、未改生产求绿。原argv/cwd/out/err/exit在同级test-01/02及各fix1，首错保留。总控亲读原证及两fixture修复，并内存核11项index/候选字节一致、非dist1938规范行尾一致；纯fixture变化复用有效build。SFTP本轮尚未打包；B11配套源码变化须纳累计交付，全部真实端及正式UI/MCP仍未验。

累计包已各一次package通过，位于同一`Temp/g005-b15-index-e1ep58c3/{se,sftp}`：SE`simple-experiment-0.5.523.vsix`3177724bytes、SHA256`df0ef39e2abf87f838e4438e04717cc17054200893091d02d376089924d0dc35`；SFTP`simple-sftp-0.2.123.vsix`349382bytes、SHA256`ef37810915b7c21d69ab1a90ae35408fd4b12988bd75623aafd4a7dad7f8650d`。各UTF8 checksum绑定精确basename。SE package13门exit0/treeconfirmed/jobs[]、370包项路径门无泄漏/缺项、305模块2入口闭包；SFTP package仅25文件闭包+组装，无npm build。package run.json为`se/simple_cluster/reports/test-workflow/2026-12-01T05-07-54-530Z-37900-package/run.json`，原日志同级。总控独立核ZIP/bytes/SHA/身份、SE runtime523及两py哈希、SFTP运行文件一致；14/2项index/候选字节一致，1938/186输入规范行尾一致。SFTP包内package.json为CRLF、Git index为LF，逐字归一化后相同且版本语义一致；裁定保已核原包，不重打/改字节，后续上传安装只用上述SHA。全Temp同名探测因访问拒绝中止，不作全局不存在证明；仅实际输出路径空及打包器拒覆盖有效，不再扩大搜索。其余只读/归并首错见execution；不据打包通过称真实UI/MCP通过。

累计交付在第15批完整功能及必要检查结束后分门办理。B11已有SFTP产品变化，不能因B12–14仅SE便漏发配套修复；按两仓实际累计变化核未占用patch，同步package/lock/runtime并各一次package，复用有效检查，不为每个旧批重复出包。包身份/版本/平台/实际入口运行闭包/敏感排除及校验单完成后，普通源码commit/push/fetch，再绑定已验证提交发布prerelease=true/latest=false、draft=false的既有GitHub试行Release，实际tag/资产/下载bytes与SHA/精确basename清单核对，用真实ReleaseClient确认普通Latest仍权威且不对已装试行降级，然后每新版本一次显式install:latest、核code/磁盘版本和稳定MCP入口，停止操作Panel，等待用户实际Reload再联合验收。package不能隐式全测/install/upload；不提升483/118，不覆盖tag/包/资产，不重装522/122、不降级/force。

常规发行和安装已有授权，不重复问用户；权限/网络/资产/配套/校验失败如实报告具体状态，不能宣称交付完成或改源绕过。真实Worker/Agent部署仍无授权。各门须完整实际交包后总控裁决，不能因打包/安装把正式验收补写通过。

## 全批次门禁与保护

**实施/检查/Git。** 总控独占plan/README，执行独占产品/execution；不新执行/审核代理。完整批次一次交实际index/选择性hunk、面板→Host/API/MCP映射、错误/未验、精确单文件正向完整测试名/逐argv/依赖与读写/子进程副作用。审核后只建该批一次精确候选，隔离APPDATA/LOCALAPPDATA/TEMP/TMP、清Git定位变量、复用依赖；实际planner compile8/jobs0/prereq[]/hooks zero后SE build及Panel模块和真实render3脚本VM。SFTP按实际变化选择必要语法/闭包，不盲跑npm build。

Node/Python同一时刻单进程，单文件`node --test --test-force-exit --test-timeout 20000`，外层20秒，超时立即停报不重试；原argv/输出/退出/首错保留，不0选中冒充通过。Python只抽必要函数/import，写自有Temp脚本保留，spawn<=10s/windowsHide/status0，不python -c长脚本、不完整import/exec Agent/Scheduler，Windows存活判断用fake。不新增性能/规模阈值、WSL或隐式全测；复用有效证据，只有新修改/真实失败/具体未解问题才定向补验，不削断言/调超时/为求绿改生产。

检查通过交实际结果和候选/index一致性后，总控放行普通scoped非交互commit→push origin master→fetch、HEAD=origin/master才闭合。先核master/upstream/既有正确origin/真实远端基线，暂存仅本批，无dist/删除/无关mixed/生成报告；任何真实Git失败或远端前进停报，不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook。无独立metadata周期、额外HEAD备份或历史证明审计。

**现场与禁例。** 六原dirty dist不stage/overwrite/restore/delete：`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`。两仓全部mixed、Temp/候选/junction/日志/VSIX/SHA/脚本样本/rollout及事故锁原位保留，不额外删除/搬移。

B1事故树`Temp/g005-batch1-index-tkjqy9nc`误启>=304jobs，303完成203过100败、整体exit1，完整childtree和WSL未知，BUILD_LOCK_UNSETTLED不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一8项例外已8/8用尽，不用等价新例绕过。B3单fake50001误选不纳验收/不重跑。B9误建10个方法HEAD/工作文本留Temp原位，不再复制。失败/误跑/未知见execution及原日志，不因归并隐瞒。

**真实端禁项。** 未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研运行/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件和默认API窗口。后续真实UI仅专用安全根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use，不代Reload/关用户窗或装另一副本。

**删除设计。** confirmed_paths本人在两页完整路径确认，真实节点/路径/固定类型/内容、安全根与直接父目录规范解析、cd并核物理父目录后仅`./直接子项`；目标实际变化重审，链接/越界/机器状态拒绝。历史PLAN/任务/归属/资源登记仅提示，不能阻断用户已确认精确路径；实际旧清理执行器未证明退出不重复发送，unknown只查原请求，不按PID/句柄扫描。P1分类裁定仍保：专用`.simple-sftp-staging/d-identity/{0,1}`为传输暂存，非一概机器状态；可受控isolate后核状态并独立双页删除，但不绕真实protectedPaths。锁内journal/代/路径、槽锁、非覆盖、直接父目录保护保留，兄弟锁/identity父目录/全staging根/Agent和Worker控制状态不成目标。实际配置重叠仍拒绝，不能借移动规避保护；本轮没有任何真实删除授权。

**产品边界。** 每批以真实面板动作与可读信息为母集，补齐Host/API/Gateway/catalog/schema/result和必要文档，同项目/分支/Worker/command/范围与cancel/error/unknown/partial语义；原生人审不由bool/token/回放替代。MCP同能力是完成条件，不只补catalog。SSH binding缺真实producer、跨Worker runKey缺支持消费者、非LONG task_dispatch无已证观察缺口均撤出，不凭假设复活；旧CLI/Draft/Hub/科研Git自动链保持退役，旧科研解析/收集死代码不当活跃故障。已发完成事实、范围勾选排除、B9范围MCP、空SSH用户及B10退出结算/remoteTar租约不重复修。

下一动作：唯一执行仅完成两仓本批普通scoped commit→push origin master→fetch并核HEAD=origin/master，保14/2项精确范围及上述原包；结果交回再裁试行Release和安装。当前不发行/安装或真实端，正式UI/MCP验收继续保留；不重测、不重打包。
