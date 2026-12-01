# G005 第25–27批实施与保留正式验收

> 用户2026-12-01最新“开始”已批准Q13–Q26十四项及S3按B23–27连续实施。先补支持功能，再贯通现有ID，最后有依据收缩，不加兜底/通用身份框架/指纹/冻结/轮询。B1–24及17A规定开发检查与普通scopedGit闭合；525/125试行交付已审未装。B25规定检查已终审通过，现放两仓精确scope普通Git闭合，尚未提交；后续B26–27依序，不逐批重问。安装/Reload/正式UI/MCP后续联合，整代未结案。

## 当前基线与唯一职责

两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 根与既有origin | 已push/fetch闭合master |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `63bf56399763d101226a784ce4c77965ba72bf02` |

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a231cb-3b80-79d2-bc13-340f01ab2566/local`，Sol/high，独占plan/README、协调/终审；唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23120-a8a4-73a0-b59f-38c51621088f/local`，Terra/high，原两仓产品/API/MCP/UI/test、execution及串行scopedGit单写租约继续。双方resolved/实际turn已核match/continue，priority只记不改。旧root01a22fdc实核9压缩/post5峰301542自然触发，新root0压缩资格/完整背景/真实标题通过后正式release；旧turn已completed，当前rollout7处物理引用使其原位保留，不归档/移动/删除。前执行01a22f9d/01a22caa/01a22b44及旧总控退役不唤醒，接续唯一遵caveman，不扩授权/新增角色。

同id ACTIVE hourly跟随现总控，以本文阶段/指针为准；一次紧凑检查，active不打断、合法待审/在途未知不唤醒或重放。完整派单成功、总控仅等交包时角色空闲，不循环wait/poll/索ACK。本文cap18000、90%=16200前全文语义归并，阈值非目标长度；execution cap12000/10800由执行独占。记录随功能批，不另报告/备份/metadata Git/指纹证明系统。

## 保留验收、版本与原证

B1–24及17A退出活动实施清单；规定范围通过不等于全仓或现场验收。完整已决方案、各批SHA、真实首错/返修/argv/cwd/out/err/exit、原候选与禁例保存在不可变SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 的本路径及execution；该快照含B24 Git前全部当前细节。更早完整详案在 `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26`、B20 `3a24c2dda0dcd30f698f222f09ccebedcfed8a09`、B15 `3a0c410d107780ce4295f543ba8190e5e5ec7e80`、`d6150648aedd4d361e09e63a452174dd4016ab56` 同路径。只按需要取回，不重建旧证明链/重跑未变证据，原Temp/事故锁原位。

**实际已装SE523/SFTP123各一次，未Reload。** 523缺jsonc ./impl/format的单次MODULE_NOT_FOUND反证保；17A自包含ESM与真实parse/format/modify已纳524/525，安装目录未替换，不能凭旧闭包称523可用。稳定simpleex-mcp仅核文件/resolveMcp导出，未执行握手；旧businessCLI/shim/Draft/Hub/科研自动Git不恢复，旧shim ENOENT误判撤回，不改shim/重装。

524/124、525/125各一次package、普通Git、试行Release真实tag/资产/下载/CRC/实际更新客户端已审，均未安装。524原证`Temp/g005-b20-index-huxyoyhx`的package-*/gitdelivery-*/release24-*，下载release24-read-we_nuu0h；两预检404真实exit1保留。525原包及delivery-*在`C:/Users/ZLK/AppData/Local/Temp/g005-b22-index-gtfhrizc/{se,sftp}`，固定身份：

| Release/绑定源码 | 字节/SHA256 |
| --- | --- |
| [SE525](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.525)，4edd31cc1263a0ebe187f79a6eecae51e6f2ee26 | 3189889；`558fcda5853f40ef7590703793e97857426ddf711a02041cb9a6b24e3cebe222` |
| [SFTP125](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.125)，ab40de3a0ab8358ee317986bea669f82cfdd10de | 349877；`a06e2308231093aefc26cc5f90d315a80cb257dc0db5a907b121880d35065803` |

SE package13门全0/no timeout/treeconfirmed/jobs[]含真实JSONC/ZIP政策/runtime闭包，SFTP25语法/纯AST/闭包及定向秘密检查通过，不证任意秘密/宿主。selected-compare及Git前plan的CRLF/indexLF过严比较均先停报未提交→核既有Windows等价契约续，首错/fix原证不改，无重包重测。两create0，draft=false/prerelease=true/latest=false，仅VSIX及精确basename checksum；下载delivery-release-read-tdfa08kf同原字节，真实win32-x64 ReleaseClient以523/123及525/125输入均up_to_date/updateAvailable=false、不降级。完整资产digest/API/tag/create/download/client及两占用404真实exit1在delivery-*与上述不可变记录。

权威Latest仍SE483=`0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP118=`23cbf92918c7b63cf4674a4159c3f06120037e5d`，无具体版本提升许可。源码/包/发行/安装/宿主验收/Worker部署分别报告；**安装、用户Reload后专用安全实例的真实Panel按钮布局/Host/MCP及延期现场竞态继续保留，整代未结案。** 不催/代Reload，真实端未授权/未验、远端未更新。

## 已闭合的最近功能与必要失败事实

| 批次/原证根（Temp=C:/Users/ZLK/AppData/Local/Temp） | 已完成事实与保留首错 |
| --- | --- |
| B21 `g005-b21-index-hi6ti2c5` | 下载同来源/取消等待后零spawn，释放仍需无unknown/活动资源；saved6过/tar首3过1败CRLF锚exit1→仅败fix1过，10不同例最终过；Node0/spec汇总COUNT_UNCONFIRMED1分开保，CRLF等价核后两仓Git闭合 |
| B22 `g005-b22-index-gtfhrizc` | 原生@window/%pane贯通，正确attach/stop不变；22不同例/build8/Panel模块+render3VM过。test08首0/1 exit1旧fixture误期待query隐式日志，用户允许同例保Runtime/协议2身份/无隐式HTTP，fix1无pattern但唯一该例，按实际范围接受、原json不改；SE4e71cf27闭合 |
| B23 `g005-b23-index-8hldkevb` | 登记移除/PLAN批停止/本地分支与精确PLAN HEAD入口贯通Host/API/MCP/docs；10不同例/build8/Panel模块+render3VM最终过。A5过，B首2过1败缺mcpInvocation→fix1缺captureProjectContext仍败→fix2过；旧root误读mixed夹具为候选保留，C首spinner过/新例Invalid or repeated Plan job.因缺合法声明→真实enqueuePlan仅败fix1过，不改生产求绿。1940输入/14selected原bytes同，SE6565b990精确14项普通Git闭合。日志实际01-branch至16-commit-scope无git23前缀；未引号upstream ParserError1未启动、总控误前缀ENOENT1补读均保 |
| B24 `g005-b24-index-h7ad51qn` | 完整profile/错误可见与disabled保留、精确ID优先、同对象目标预览执行、已有server.id到upload origin/list及SE按ID+连接取消对账。静态先纠正冲突路径测试、保原冲突拒绝/零写及完整目标字段；junction-se因$args参数Path is null/exit1未建→同根显式路径fix1 0，SFTP一次候选，两依赖Junction正确。syntax3过、SFTPtest-a4/4、SEtest-b精确同连接Worker例1/1，全exit0/no timeout/cancel/skip；SE产品未变复用B23build/Panel。原index行号脚本写前断言1保execution，无行为首败，两端fake非真实端到端 |

B24最终input-compare.json核SE1940输入/4selected candidate-index原bytes同，SFTP187及3selected仅CRLF→LF等价、无其他差异/缺失；三docs中execution工作树仅CRLF等价、plan/README字节同，SE测试/SFTP extension工作树mixed仍不同。总控亲读原证并直接核已测selected，按既有Windows契约接受，不重测/重建。SFTP `63bf56399763d101226a784ce4c77965ba72bf02` 精确3项（extension/readme M、测试A）、SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 精确4M（三docs+增量测试），串行各一次commit/push/fetch全0，HEAD=origin/master/空index。总控亲读原git24-{sftp,se}-01-branch至16-index的argv/out/err/exit、10-candidate及现HEAD/scope，终审闭合，无D/dist/包/报告/无关mixed。两仓原文件/日志保留。

Q17退役deferred仅历史、不删/复活/调度：DistributedPlanQueue1807–1829/legacy20354–55已证，原stopAll枚举PLAN名不证明可清，派单已校正、旧测试未改未选。stop批沿batch.current/assertStopBatch与beforeRename最后异步复读核权限/取消，实际stop/窗口close回调消费、parallel结算，started只证本机发起、returned保真回执、unknown不重发。Q26精确登记root+planId/完整binding.failures，Panel原8项和余数展示不改，只证源码不科研判断/Git写。

其余B1–20/17A全部首错、真实返修及旧SHA沿不可变原登记，不覆写：B16锚点/长度写前失败；B17 prepared/lost-response fixture两败后仅败fix1；17A已装真实模块exit1；B18首build1/tsc2及fixture失败；B19 root同步导致写前比较1；B20 VM/TS夹具失败、root暂缓到达时Git已完（后随524正常更正文档）。B11 spec误识/B12缺helper六败/B14长度/B15两轮fixture与文案失败及旧B10警告保原位。root原归并17036/16316写前长度1与只读引号StopIteration1保原聊天，没有产品写入；不因当前通过抹首错。

## 剩余批准范围与当前B25门

原入口母集已含SE99字面按钮分发/37贡献命令（含Bootstrap两更新）与SFTP11公开/2内部命令及树/快捷按钮；计数只证入口，不冒充行为。完成项退出活动清单，当前仅以下B25–27，仍以实际面板/API/MCP调用链和结果为准。

**B25规定检查终审通过，现放两仓串行普通scoped Git。** Q19保未设范围原行为，已有损坏明确失败/不覆盖其他目标；Q22沿原profile和目标解析贯通本机privateKeyPath到实际SSH及全部受影响观察/传输消费者，保原alias/IdentityFile/sshBinding，本机私钥不复制/不当远端路径；第二跳需要本机key时复用既有本机relay覆盖两端，不仅改getSshArgs。Q25远端原规范路径精确比较，Linux A.txt/a.txt均保留，本机目的地平台冲突保护不放宽，覆盖memoryOnly/SE消费者。只使用已有字段/模块，原两仓单写租约不变。精确index为SFTP6项、SE8项（三docs/四TS/一新JS）；冻结产品/测试后同步当前docs，只建一次两仓候选，四环境隔离/清Git定位变量/复用原依赖。先SE planner compile8/jobs0/prereq[]/hooks0→build→Panel模块与真实render3 VM，再串行SFTP savedDownloadScope 8、sshPinnedBinding 9、mappedBatchDownload精确大小写例1、SE b25SftpPrivateKey 3；Node单文件内外20秒，真失败或超时停报不重试。实际检查结果见下，产品/测试冻结；仅现有SFTP6项、SE8项含最新三docs正常commit→push origin master→fetch，写前核旧基线/正确origin/upstream，闭合前不进B26。无版本/包/发行/安装/Reload/真实端门，不提前B26–27，不新角色/轮询/证明系统。

### C 文件支持完整性

B25唯一候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b25-index-6g47vvf5/{se,sftp}`：checkout/junction原argv及目标核对均0，四环境隔离/清Git定位变量。planner jobs0/prereq[]/hooks zero、compile配置8门；build真实run.json `se/simple_cluster/reports/test-workflow/2026-12-01T14-32-06-565Z-36184-build/run.json` 八门exit0/no timeout/treeconfirmed/passed、jobs[]/overall passed，stderr仅npm新版本通知。Panel模块VM及真实render三script VM过；A scope8、B SSH/key9、C精确大小写1、D SE3，21不同例全exit0/fail0/cancel0/skip0/no timeout，无行为首败。总控亲读全部原argv/cwd/out/err/exit、build stdout/run及VM脚本。input-compare核SE1941常规非dist输入全部原bytes同、SFTP187全部仅CRLF→LF等价/no missing/different；总控直接核已测8/6 selected候选/index，分别bytes同/换行等价，接受既有Windows契约；mixed legacy/extension/旧mapped测试工作树不同保留。记录更正后仅三docs同步原候选，不重测/重build/新候选；执行登记首段旧未放行措辞须改为已检查待Git，与下文结果一致。Git前root docs写完冻结，真Git失败/远端前进停报。

B25首次静态包为两仓各6项index，语法反馈通过，未建候选/运行行为测试。Q19完整表读取及错误透传、Q25远端精确比较与本机平台冲突路径已读；Q22首次writeWorkspace构造实际.vscode/sftp.json遗漏privateKeyPath，退回后已补仅有值时保存，原key同例以内存fs覆盖实际写入→readSftpConfig/普通目标解析→SSH argv及无key原形状。两端原恢复例现覆盖已有request key在投影前后一致、改key可区分及无key原形状；原协议字段顺序一致，无新身份/哈希框架/兼容层。总控亲读修订index/同例/执行登记、精确6/8项及diff-check0，静态门通过；21不同例现已通过，首包静态缺口不算行为失败。普通scope下载前原确认/marker观察保留，不声称零SSH；两端fake不等于真实跨插件/宿主验收。原mixed/六dist与全部现场保留。

- **Q19 损坏下载范围变全量，保存可覆盖其他目标。** optional reader把已有JSON/I/O/结构错当null，普通下载转全项目；writer错误当空表。保文件缺失、有效表无该目标、合法paths=[]的原未设范围行为，已有损坏报错且不写成功配置；required=true不放宽。复用scope读取，无范围冻结/备份库。
- **Q22 公开privateKeyPath仅保存不用于SSH。** 公开参数确存profile，但目标/回读/实际SSH未贯通，依赖该key的配置不可用。贯通原profile→实际本机SSH及观察/传输消费者，保alias/IdentityFile/binding；双Worker远端第二跳不能使用本机key路径或复制私钥，需要本机key时复用原本机relay并覆盖两端。不能只改getSshArgs一行或删参数假装支持。
- **Q25 Linux路径大小写被合并。** projectFileStats以小写键去重A.txt/a.txt，映射下载同样误判重复。远端规范相对路径精确比较，保本机目的地平台冲突保护，覆盖memoryOnly/SE消费者，不新文件ID。

### D 实际结果、刷新与可等待的操作

- **Q24 上传漏文件仍成功。** walkLocalFiles对readdir全部异常return，工作区全量/增量上传可漏目录并发布成功基线。遍历失败按原因上报，不写成功基线，保ignore/嵌套Git排除；manifest专门路径不凭此推断失败。
- **Q23 浏览失败伪装为空。** listRemoteFiles/Dirs的find隐藏stderr、管道sort决定exit，可把不存在/无权限当空。原执行错误透传UI/API/MCP，正常空目录仍[]，不新探活/重试。
- **Q14 三写入口漏刷新。** simpleSftpApiCall分类漏sync.fromRemote/serverToServer/serverToServerBatch，未走原前后索引失效/通知。补同一分类与实际路径，保memoryOnly；缺精确paths用已有空范围全索引失效，不新cache/poller，不夸大永久旧值。
- **Q16 直连长业务API仍被15秒截断。** rpcTimeoutMs未纳tasks.rerun/recall/transfer、分支归档/恢复/运行及其他实际人工长方法。确认可合法超过15秒；按真实方法复用既有无客户端静默截断策略，状态查询仍有界，不新timer/retry。MCP外层mcp.call已0且LONG独立生命周期，不能说这些MCP工具本身必被15秒截断。

### E 最后做有依据的收缩

**S3 合并同一Provider的重复自动构造。** ServiceFactory取extension导出的legacy类，Activation失败后又new同类/legacy.activate，facade再legacy.activate。合并自动启动为一次明确构造/注册，原错误交既有Bootstrap业务错误呈现、独立更新保持；保命令/API/onboarding/监听/dispose及公开legacy入口，不批量删工厂。随B/C/D复用已有ID、入口一次目标解析、完整表读取、一处mutation分类/错误传播，减少重建和猜选。S2退役闭包后置，不为长度删保护或仍支持入口/测试。

### 已批准的连续五个完整功能批

| 批次 | 完整功能终点 | 必要有限检查方向 |
| --- | --- | --- |
| B23 已闭合 | Q15/Q17/Q26：业务能力及Host/API/MCP/docs | 10不同例/build8/Panel VM通过，SE6565b990普通Git闭合，完成细目退出活动范围 |
| B24 已闭合 | Q18/Q21/Q20/Q13：完整profile/目标/现有ID | SFTP4例/SE1例通过，SFTP63bf563/SE312f3cfd普通Git闭合，退出活动范围 |
| B25 | Q19/Q22/Q25：范围、认证与精确路径真正可用 | 未设/合法空/损坏scope及保存；key到本机SSH/双端relay/原alias；大小写统计/映射/memoryOnly；无真实SSH/私钥复制 |
| B26 | Q24/Q23/Q14/Q16：完整上传、观察及人工长操作 | 遍历错误/成功基线、空目录与失败、三写入口前后通知/路径/错误；长操作与有界查询策略；不真等15秒或写性能阈值 |
| B27 | S3启动收缩及累计交付 | 构造/注册一次、错误可见/独立更新、成功后置与dispose；按既有逐门patch/package/Git/试行Release，不另全仓审计/包后全测 |

## 全批次门禁与保护

**实施/检查/Git。** 总控独占plan/README，执行独占产品/execution；不新执行/审核代理。完整批次一次交实际index/选择性hunk、面板→Host/API/MCP映射、错误/未验、精确单文件正向完整测试名/逐argv/依赖与读写/子进程副作用。审核后只建该批一次精确候选，隔离APPDATA/LOCALAPPDATA/TEMP/TMP、清Git定位变量、复用依赖；实际planner compile8/jobs0/prereq[]/hooks zero后SE build及Panel模块和真实render3脚本VM。SFTP按实际变化选择必要语法/闭包，不盲跑npm build。

Node/Python同一时刻单进程，单文件`node --test --test-force-exit --test-timeout 20000`，外层20秒，超时立即停报不重试；原argv/输出/退出/首错保留，不0选中冒充通过。Python只抽必要函数/import，写自有Temp脚本保留，spawn<=10s/windowsHide/status0，不python -c长脚本、不完整import/exec Agent/Scheduler，Windows存活判断用fake。不新增性能/规模阈值、WSL或隐式全测；复用有效证据，只有新修改/真实失败/具体未解问题才定向补验，不削断言/调超时/为求绿改生产。

检查通过交实际结果和候选/index一致性后，总控放行普通scoped非交互commit→push origin master→fetch、HEAD=origin/master才闭合。先核master/upstream/既有正确origin/真实远端基线，暂存仅本批，无dist/删除/无关mixed/生成报告；任何真实Git失败或远端前进停报，不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook。无独立metadata周期、额外HEAD备份或历史证明审计。

**现场与禁例。** 六原dirty dist不stage/overwrite/restore/delete：`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`。两仓全部mixed、Temp/候选/junction/日志/VSIX/SHA/脚本样本/rollout及事故锁原位保留，不额外删除/搬移。

B1事故树`Temp/g005-batch1-index-tkjqy9nc`误启>=304jobs，303完成203过100败、整体exit1，完整childtree和WSL未知，BUILD_LOCK_UNSETTLED不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一8项例外已8/8用尽，不用等价新例绕过。B3单fake50001误选不纳验收/不重跑。B9误建10个方法HEAD/工作文本留Temp原位，不再复制。失败/误跑/未知见execution及原日志，不因归并隐瞒。

**真实端禁项。** 未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研运行/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件和默认API窗口。后续真实UI仅专用安全根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use，不代Reload/关用户窗或装另一副本。

**删除设计。** confirmed_paths本人在两页完整路径确认，真实节点/路径/固定类型/内容、安全根与直接父目录规范解析、cd并核物理父目录后仅`./直接子项`；目标实际变化重审，链接/越界/机器状态拒绝。历史PLAN/任务/归属/资源登记仅提示，不能阻断用户已确认精确路径；实际旧清理执行器未证明退出不重复发送，unknown只查原请求，不按PID/句柄扫描。P1分类裁定仍保：专用`.simple-sftp-staging/d-identity/{0,1}`为传输暂存，非一概机器状态；可受控isolate后核状态并独立双页删除，但不绕真实protectedPaths。锁内journal/代/路径、槽锁、非覆盖、直接父目录保护保留，兄弟锁/identity父目录/全staging根/Agent和Worker控制状态不成目标。实际配置重叠仍拒绝，不能借移动规避保护；本轮没有任何真实删除授权。

**产品边界。** 每批以真实面板动作与可读信息为母集，补齐Host/API/Gateway/catalog/schema/result和必要文档，同项目/分支/Worker/command/范围与cancel/error/unknown/partial语义；原生人审不由bool/token/回放替代。MCP同能力是完成条件，不只补catalog。SSH binding缺真实producer、跨Worker runKey缺支持消费者、非LONG task_dispatch无已证观察缺口均撤出，不凭假设复活；旧CLI/Draft/Hub/科研Git自动链保持退役，旧科研解析/收集死代码不当活跃故障。已发完成事实、范围勾选排除、B9范围MCP、空SSH用户及B10退出结算/remoteTar租约不重复修。
