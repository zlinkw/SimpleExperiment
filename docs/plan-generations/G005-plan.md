# G005 第23–27批实施与保留正式验收

> 用户2026-12-01最新“开始”已批准Q13–Q26十四项及S3按B23–27连续实施。先补支持功能，再贯通现有ID，最后有依据收缩，不加兜底/通用身份框架/指纹/冻结/轮询。B1–22及17A源码、规定检查、Git已闭合，525/125累计试行发行已审未装。B23完整实现及集中检查终审通过，现放普通scoped Git门，尚未提交推送；闭合后依序继续B24–27，不逐批重问。安装/Reload/正式UI/MCP后续联合，整代未结案。

## 当前基线、职责与接续

两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 本机根/既有origin | 已闭合master基线 |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `ab40de3a0ab8358ee317986bea669f82cfdd10de` |

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a231cb-3b80-79d2-bc13-340f01ab2566/local`，Sol/high，独占plan/README、协调/终审。唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23120-a8a4-73a0-b59f-38c51621088f/local`，Terra/high，原两仓产品/API/MCP/UI/test、execution及串行scopedGit单写租约继续。双方resolved/实际turn已核match/continue，priority仅记不改。

旧root01a22fdc实核9压缩/post5峰301542自然触发，停全部新项目动作、无业务在途；新root0压缩资格/完整背景通过、标题受支持设写回读后，旧root明确release总控及同id automation管理。旧turn结束/rollout物理引用与字节安全实际核后才可归档，有引用原位保留，不移动/删证。前执行01a22f9d/01a22caa/01a22b44及更旧总控退役不唤醒。接续唯一遵caveman，不扩大业务授权或新建角色。

同id ACTIVE hourly跟随现总控，以本文阶段/指针为准；一次紧凑检查，active不打断、合法待审/在途未知不唤醒或重放。完整派单成功、总控只等交包时角色空闲合法，不循环wait/poll或索ACK。本文cap18000、90%=16200前全文语义归并；execution cap12000/10800由执行独占。保首错/退出码/未知/未测/原证和保护，不另建报告、备份或metadata Git周期。

## 已完成事实、交付与保留验收

B1–22及17A规定开发检查、普通scopedGit闭合，退出活动实施清单，不等于全仓测试或现场验收。完整功能/逐批SHA/首错/逐argv/cwd/out/err/exit与禁例在不可变SE `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26` 的本路径及execution；早期详案见 `d6150648aedd4d361e09e63a452174dd4016ab56`、B15 `3a0c410d107780ce4295f543ba8190e5e5ec7e80`、B20 `3a24c2dda0dcd30f698f222f09ccebedcfed8a09` 同路径，原候选/报告/事故锁不动，不重跑未变证明链。

B21 `Temp/g005-b21-index-hi6ti2c5`：同来源预览执行、取消等待后零spawn，释放仍需无unknown/活动资源。saved6过，tar首3过1败exit1（CRLF锚）→唯一败fix1过，10不同例最终过；Node0/spec汇总COUNT_UNCONFIRMED1分开保。候选extension/saved CRLF/indexLF经审等价、tar字节同，过严比较停报后Git闭合：SE701c6d909ec6de8edaff5e48f0262b029b9add1c/SFTPbe917e0178b2a564b06dc9217498ff8673d8c9eb，git21-*保留。

B22 `Temp/g005-b22-index-gtfhrizc/se`：现有@window/%pane贯通枚举/选择/旧target首次解析保存/捕获/回包/Runtime，正确attach/stop不变；build8/Panel模块+render3VM、22不同例最终过。test08首0/1 exit1旧fixture误期待query隐式日志，用户“允许”后同例保Runtime并核协议2身份/running/progress=null/无隐式HTTP；fix1实际无pattern但文件唯一例，按真实范围接受，不改原json/不重跑21过。16项字节同、SE4e71cf27c47a364c5987069f57d4ce86ab4bf141闭合，test-*/git22-*保。Q11宽泛结论撤回，不加全配置冻结/新指纹。

524/124和525/125各一次package、普通Git、试行Release/真实下载/实际客户端已审，均未安装。524原包/首错及SHA在`Temp/g005-b20-index-huxyoyhx` package-*/gitdelivery-*/release24-*，下载release24-read-we_nuu0h；两预检404真实exit1。Release [SE524](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.524)绑定3a24c2dda0dcd30f698f222f09ccebedcfed8a09，[SFTP124](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.124)绑定03dea79ca7232fea43d274879354f6cee233ac1b。

525/125原包在`C:/Users/ZLK/AppData/Local/Temp/g005-b22-index-gtfhrizc/{se,sftp}`：

| Release/源码 | 字节/SHA256 |
| --- | --- |
| [SE525](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.525)，4edd31cc1263a0ebe187f79a6eecae51e6f2ee26 | 3189889；`558fcda5853f40ef7590703793e97857426ddf711a02041cb9a6b24e3cebe222` |
| [SFTP125](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.125)，ab40de3a0ab8358ee317986bea669f82cfdd10de | 349877；`a06e2308231093aefc26cc5f90d315a80cb257dc0db5a907b121880d35065803` |

SE package run `se/simple_cluster/reports/test-workflow/2026-12-01T11-45-39-133Z-20032-package/run.json`13门全0/no timeout/treeconfirmed/jobs[]，含真实JSONC/ZIP政策/runtime闭包；SFTP25语法/纯AST/闭包、CRC/身份/universal/engine/main/bin/定向秘密检查过，不证任意秘密或真实宿主。selected-compare SFTP CRLF/indexLF断言1→核等价fix1 0；Git前plan同类比较STOP未提交→核等价续。SE6/SFTP2各commit/push/fetch0、HEAD=origin/master/空index，无重包重测。两create0、tag绑定上表SHA、draft=false/prerelease=true/latest=false，仅精确VSIX+basename checksum；下载delivery-release-read-tdfa08kf同原字节/CRC。真实win32-x64 ReleaseClient以523/123和525/125输入均up_to_date/updateAvailable=false不降级。完整资产digest/字节比较/API/tag/create/download/client及两占用404真实exit1在delivery-*与上述不可变原登记。

**已装仍SE523/SFTP123各一次，未Reload。** 523 jsonc缺./impl/format的单次MODULE_NOT_FOUND反证保；17A自包含ESM及真实parse/format/modify已纳524/525，安装目录未替换，不能凭旧闭包称523可用。稳定simpleex-mcp只核文件/resolveMcp导出，未执行握手；旧businessCLI/shim/Draft/Hub/科研自动Git不恢复，旧shim ENOENT误判撤回、不改shim/重装。B10的52项/build8/VM3/package13与522/122原发行安装及首错留原`Temp/g005-b10-index-4K6UlU`/不可变登记，不重测。

权威Latest保持SE483=`0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP118=`23cbf92918c7b63cf4674a4159c3f06120037e5d`，无具体版本提升许可。源码、包、发行、安装、宿主验收与Worker部署各自报告。**安装/Reload/真正Panel按钮布局/实际Host与MCP及延期现场竞态后续联合，整代未结案。** 届时用户Reload后专用安全实例重发现，不催/代Reload；真实端未授权/未验，远端未更新。

## 已批准方案与批次

母集覆盖启动/更新/注册、项目配置/Worker、PLAN保存选择/校验/批运行/停止清队列、派发召回转移重试/产物、祖先分支登记运行/本地记录/HEAD、Agent/tmux/日志/TensorBoard、文件范围/索引/传输/观察，及SFTP共享配置/目标/浏览/下载上传交接/双Worker/取消对账/清理桥。SE99字面按钮有分发、37贡献命令含Bootstrap两更新，SFTP11公开/2内部命令/树和快捷按钮有handler；计数仅入口覆盖，不冒充行为。以下为源码可达结论，现场未验。

### A 先补现有业务能力

- **Q15 登记移除缺MCP。** Panel携branchProjectId→原生确认→BranchProjectService.forget(kind,id)，只改登记不动目录/Git；catalog/Gateway/state_set/action_catalog无等价执行，branch_removal不是替代。补祖先/分支精确ID入口，复用Host/服务/确认，补schema/result/docs，不做文件删除。
- **Q17 本机待派PLAN批停止清队列缺MCP。** plan_stop要求Worker/operation且排除local提交，task_stop需command，不能处理无远端身份的真实本机pending。复用Panel stopAllPlans/stopAndClearPlans与PlanStopClearBatchHost，一次批次确认、planFiles或all、逐项结果/partial/unknown/取消；远端仍精确停止，本机清队列不删PLAN/配置/产物，不伪造Worker/command。
- **Q26 分支本地查询/HEAD核对缺主动MCP。** compareBranchResults从登记根磁盘队列汇总完成事实/任务/源码溯源；verifyBranchHeadBinding核所选PLAN executionSource与实际HEAD。project_state(full)仅含最近UI缓存，branch_runs为单根远端查询、file_read为通用读文件，都不等价。提取共享只读业务入口，沿登记root/planId与BranchHeadBinding返真实缺失/损坏/不一致/观察时间；不恢复科研分析/自动Git，不新摘要/扫描体系。

Q17实施前契约校正：HEAD distributedStopTargets(1807–1829)明确退役deferred只保历史，调度刷新legacy20354–55不调度/改写。stopAllPlans(25438–40)虽把其planFile纳入选择，不证明它是停止/清除目标；原派单把其泛称可清延期队列不准确。沿现有真实pending/job/operation能力，不删除/复活deferred，不改变退役测试；结果明确保留历史，不伪称清除。该项为源码契约澄清，无运行失败/新授权请求，不阻塞其余实现。

### B 配置、目标与已有身份

- **Q18 共享配置保存丢记录。** readSharedServers默认过滤disabled，选择/导入/save/delete/setActive用过滤表整体写回；JSON/I/O错变空表还可覆盖原数据。写操作读完整表并保其他记录，展示/选择按原语义过滤，真正缺文件才初始化、错误可见，列表能管理禁用记录。不造新存储。
- **Q21 精确server ID被显示名抢匹配。** resolver把ID/label/裁剪后缀混合按表顺序找，前一label等于目标ID可取错。先既有精确ID，再原支持名称兼容；明确ID不能落到另一记录显示名，不新指纹。
- **Q20 创建/更新预览与实际分叉。** project.create预览显式B、实际优先活动A；target.update预览活动A+patch、实际项目B+patch。各按真实执行目标解析一次并贯通预览/配置写入，显式优先、默认保原选择，更新合并工作区配置；不增跨请求冻结或确认协议。
- **Q13 上传operation丢Worker ID。** SE精确选Worker，SFTP upload.workspace origin重建漏server.id，取消/对账按连接反查，同连接双Worker原请求却unknown。贯通已有ID到独立/MCP上传origin/列表/cancel/reconcile，保无ID调用/连接核验/退出证明，不新身份。

### C 文件支持完整性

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
| B23 | Q15/Q17/Q26：补业务能力，完整Host/API/Gateway/catalog/schema/LONG/result/docs | 登记两kind；无Worker本机pending、退役deferred保持原历史、选中/all/取消/逐项结果；本地分支汇总/缺失损坏、精确PLAN源码与HEAD；假端不真停止/Git/删除 |
| B24 | Q18→Q21→Q20→Q13：先完整profile/精确ID，再目标与operation消费者 | 禁用保留/读错、ID-label冲突、活动A/显式B/项目C、partial patch、双Worker同连接上传到取消对账全链 |
| B25 | Q19/Q22/Q25：范围、认证与精确路径真正可用 | 未设/合法空/损坏scope及保存；key到本机SSH/双端relay/原alias；大小写统计/映射/memoryOnly；无真实SSH/私钥复制 |
| B26 | Q24/Q23/Q14/Q16：完整上传、观察及人工长操作 | 遍历错误/成功基线、空目录与失败、三写入口前后通知/路径/错误；长操作与有界查询策略；不真等15秒或写性能阈值 |
| B27 | S3启动收缩及累计交付 | 构造/注册一次、错误可见/独立更新、成功后置与dispose；按既有逐门patch/package/Git/试行Release，不另全仓审计/包后全测 |

## B23终审、原错与当前Git门

Q15 branch_forget→projects.forget→原Panel确认/Admission→BranchProjectService.forget，仅登记不删文件/Git。Q17 plan_stop_clear_batch→plans.stopClearBatch→stopAll/stopAndClearPlans→PlanStopClearBatchHost，真实pending/blocked、selected/all、原批确认/逐行partial/failed/cancelled/unknown、deferred保留。复用batch.current→stopBatchCurrent/assertStopBatch，saveDistributedQueue.beforeRename最后异步复读后再核，boundedPromise回调实际发起stop/窗口close前消费；parallel结算在途，started只证本机发起、returned保真实回执，取消后不重发；去重复permission，保非MCP原行为。Q26共享compareBranchResults及verifyBranchHeadBinding/readGitIdentityProbe/BranchHeadBinding，精确登记root+planId/missing/corrupt/完整binding.failures，Panel原8项和余数展示不改；只证源码绑定，不科研结论/Git写。API discover/timeout与Gateway/catalog/schema/LONG/operation_get/docs已贯通。

唯一候选`C:/Users/ZLK/AppData/Local/Temp/g005-b23-index-8hldkevb/se`，四环境隔离/清Git定位变量/复用依赖。同级planner/build/panel-vm/test-a/test-b/test-b-fix1/test-b-fix2/test-c/test-c-fix1的.json/.out/.err保完整argv/cwd/exit。planner0/8compile/jobs0/prereq[]/hooks0；build0，实际run `se/simple_cluster/reports/test-workflow/2026-12-01T13-12-58-367Z-37672-build/run.json`8门全0/timedOutfalse/treeconfirmed/jobs[]/passed；Panel模块+render3VM0，npm notice原文保留。

**10不同例最终覆盖通过，不是首轮全绿。** A mcpBatchBusiness全5/5；B branchProjectRegistry正向3例首2过1败exit1缺mcpInvocation，fix1仅败0/1 exit1缺captureProjectContext，fix2仅败1/1过。旧root误读mixed夹具为候选已记，随后按实际候选补必要VM上下文/registeredRootId/branchExecutionContext/mapLimited、合法协议2fake和HEAD异步window字段，保断言/原错、不改生产求绿。C planStopClear正向spinner过/新batch例首败exit1 Invalid or repeated Plan job.，fake缺command/workingDirectory/outputs且旧helper删协议，未进Host；只新例改真实enqueuePlan合法两job声明，保原生协议2/declared/globalJobId/attempt0和全部断言，fix1仅败1/1过。确定性Promise门防早错挂起，无性能阈值；normal/reviewcancel/requestcancel/grantrevoke/sentcancel核真实Gateway→API→Host→停止/发布，pending/blocked清、deferred留、无关Worker零读stop、取消撤权publication0、已返回stop仍returned/未知不重发。所有轮次无timeout/cancel/skip；9已过不重跑、生产不变不重build，旧deferred例未选/退役不改。

input-compare.json 1940常规非dist tracked输入与index原始bytes同/零差；此后仅execution两次时序更正同步index/candidate，input-compare-fix2.json保14选中candidate/index全bytes同、3代次docs worktree/index同；legacy及两mixed测试worktree/index真实不同，不能说全工作树同。旧/新root亲读原argv/out/exit/run/最终比较，继承未变终审不重复检查。旧root只读引号StopIteration1已补读、归并17036超16200写前断言1未写后成功；新root首版归并16316超16200写前断言1未写后全文重组，原证均保。

**现放SE14项普通scoped Git，尚未执行。** 最新三代次docs由各责任人更新，执行同步原候选/index并核相同；其余11项（mcp-integration、LocalApiClient、LocalApiServer.legacy、PlanStopClearBatchHost、legacy、ProjectGateway、ToolCatalog、ToolResults及三测试）冻结，精确index/blob以最终交包和本次Git派单为准。root本次写完冻结到Git交包，不并发改docs。无D/SFTP Git/重测/新候选/包。核master/upstream/既有origin/真实远端4edd31cc…→commit/push origin master/fetch→HEAD=origin/master/空index；失败或远端前进停报。总控亲审原闭合证据后放B24完整实现/静态反馈，行为/build/候选另按门，不当Git已完成。

正确与排除：Worker增删已有state_set.setupConfig，TensorBoard/attach/stop原生身份正确，两个更新命令属Bootstrap非遗漏；纯展示不机械造MCP。Q11撤回，stopEpoch清零/markJobUnavailable新队列/V2 pending幂等/256KiB分页未证缺陷，不加全配置冻结/metadata sync授权。旧CLI/Hub/Draft/科研自动链退役不复活，S2后置。只读路径/通配/无匹配/截断已必要补读，不算产品失败。

## 全批次门禁与保护

**实施/检查/Git。** 总控独占plan/README，执行独占产品/execution；不新执行/审核代理。完整批次一次交实际index/选择性hunk、面板→Host/API/MCP映射、错误/未验、精确单文件正向完整测试名/逐argv/依赖与读写/子进程副作用。审核后只建该批一次精确候选，隔离APPDATA/LOCALAPPDATA/TEMP/TMP、清Git定位变量、复用依赖；实际planner compile8/jobs0/prereq[]/hooks zero后SE build及Panel模块和真实render3脚本VM。SFTP按实际变化选择必要语法/闭包，不盲跑npm build。

Node/Python同一时刻单进程，单文件`node --test --test-force-exit --test-timeout 20000`，外层20秒，超时立即停报不重试；原argv/输出/退出/首错保留，不0选中冒充通过。Python只抽必要函数/import，写自有Temp脚本保留，spawn<=10s/windowsHide/status0，不python -c长脚本、不完整import/exec Agent/Scheduler，Windows存活判断用fake。不新增性能/规模阈值、WSL或隐式全测；复用有效证据，只有新修改/真实失败/具体未解问题才定向补验，不削断言/调超时/为求绿改生产。

检查通过交实际结果和候选/index一致性后，总控放行普通scoped非交互commit→push origin master→fetch、HEAD=origin/master才闭合。先核master/upstream/既有正确origin/真实远端基线，暂存仅本批，无dist/删除/无关mixed/生成报告；任何真实Git失败或远端前进停报，不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook。无独立metadata周期、额外HEAD备份或历史证明审计。

**现场与禁例。** 六原dirty dist不stage/overwrite/restore/delete：`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`。两仓全部mixed、Temp/候选/junction/日志/VSIX/SHA/脚本样本/rollout及事故锁原位保留，不额外删除/搬移。

B1事故树`Temp/g005-batch1-index-tkjqy9nc`误启>=304jobs，303完成203过100败、整体exit1，完整childtree和WSL未知，BUILD_LOCK_UNSETTLED不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一8项例外已8/8用尽，不用等价新例绕过。B3单fake50001误选不纳验收/不重跑。B9误建10个方法HEAD/工作文本留Temp原位，不再复制。失败/误跑/未知见execution及原日志，不因归并隐瞒。

**真实端禁项。** 未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研运行/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件和默认API窗口。后续真实UI仅专用安全根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use，不代Reload/关用户窗或装另一副本。

**删除设计。** confirmed_paths本人在两页完整路径确认，真实节点/路径/固定类型/内容、安全根与直接父目录规范解析、cd并核物理父目录后仅`./直接子项`；目标实际变化重审，链接/越界/机器状态拒绝。历史PLAN/任务/归属/资源登记仅提示，不能阻断用户已确认精确路径；实际旧清理执行器未证明退出不重复发送，unknown只查原请求，不按PID/句柄扫描。P1分类裁定仍保：专用`.simple-sftp-staging/d-identity/{0,1}`为传输暂存，非一概机器状态；可受控isolate后核状态并独立双页删除，但不绕真实protectedPaths。锁内journal/代/路径、槽锁、非覆盖、直接父目录保护保留，兄弟锁/identity父目录/全staging根/Agent和Worker控制状态不成目标。实际配置重叠仍拒绝，不能借移动规避保护；本轮没有任何真实删除授权。

**产品边界。** 每批以真实面板动作与可读信息为母集，补齐Host/API/Gateway/catalog/schema/result和必要文档，同项目/分支/Worker/command/范围与cancel/error/unknown/partial语义；原生人审不由bool/token/回放替代。MCP同能力是完成条件，不只补catalog。SSH binding缺真实producer、跨Worker runKey缺支持消费者、非LONG task_dispatch无已证观察缺口均撤出，不凭假设复活；旧CLI/Draft/Hub/科研Git自动链保持退役，旧科研解析/收集死代码不当活跃故障。已发完成事实、范围勾选排除、B9范围MCP、空SSH用户及B10退出结算/remoteTar租约不重复修。

## 历史首错定位

以下完整原证及逐argv/cwd/out/err/exit、run.json/Git日志保不可变SE `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26`本路径及execution，Temp原位，非新测试/覆盖删减：

- B16 `g005-b16-index-HGYGSv`：7过/build8/VM；暂存CR更正、锚点一次及三次写前长度失败。
- B17 `g005-b17-index-A0F2xv`：首4例2过2败；prepared保失效b批未发/合法c单job，lost-response fake补branch参数，fix1仅两败2/2。17A `g005-17a-index-Ciyrsm`：原已装模块exit1原证`g005-17a-repro-0c2eb10a79d745eeb46609d08498d86d/repro.*`；好bundle/坏UMD1过/build8/VM，两锚点未写。
- B18 `g005-b18-index-c4HnJH`：首build1/tsc2两TS2345，成对身份修复后build8/VM；test01缺fake完成提示0/2→2/2，test03假projectId首5/6→败例1/1，16不同例最终过。
- B19 `g005-b19-index-ymnrclw2`：SFTP语法/13过；SE首次预检遇root归并比较断言1未提交，取最新docs复检，原git19-se-*/fix1保留。
- B20 `g005-b20-index-huxyoyhx`：build8/VM，首组2过1败跨realm/缺UiCommandCancelled→仅败1/1；次组TS未转译0/3→3/3，alias1/1。root两次写前长度失败未写，暂缓到达时Git已完，原docs更正随524正常交付，无改历史/metadata周期。

历史B11 spec汇总误识仅续未跑组，B12 fake缺agentRuntimeDirs等6败，B14三次写前长度失败，B15 fake缺sftpNotStarted两败/文案一败与两轮定向fix均保不可变原登记。各最终通过不抹首错；保护和禁例见上文，不重跑旧证据。
