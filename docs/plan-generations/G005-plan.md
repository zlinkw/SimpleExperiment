# G005 第16–20批修复与保留正式验收

> **2026-12-01用户在六类源码问题及单Worker状态澄清方案汇总后再次明确“开始”，批准Q1/Q2/Q4–Q7修复和Q3仅澄清契约，按第16–20五个完整功能批连续实施。第16批已检查审核并提交推送闭合，当前仅放行第17批实现；每批完整实现→集中必要检查→总控审核→普通scoped commit/push/fetch闭合后推进下一批，不逐批向用户问继续。已完成实施退出活动清单；安装及正式UI/MCP验收依用户要求留后续联合进行，整代未结案。**
>
> 本文为原G005计划修订，不新增需求代次、执行或审核角色。已完成实施细目退出活动清单，验收记录和原证保留；完整合并方案与旧详细计划可从SE不可变提交`d6150648aedd4d361e09e63a452174dd4016ab56`的本路径取回，不另建备份文件或metadata提交周期。

## 当前事实与唯一职责

当前两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 本机根 | 已push/fetch核对的master基线 |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator | `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp | `e200f4bddc32709d35125e3f5abfde5ab0f50e84` |

B15两仓及B16 SE源码已闭合；B16总控亲核实际12项提交、HEAD=origin/master和原commit/push/fetch均exit0日志，SFTP保持B15。原mixed及六dirty dist仍保留。新批须读当前plan/execution和必要源码/测试与真实Git状态，不能把工作树mixed当作已发修复。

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

B10为SE`29613f34365c06117737efdacd291d9e3f9762ea`、SFTP`ea8345e3383283144b7d482c2c819964b0e2988b`，候选`Temp/g005-b10-index-4K6UlU/{se,sftp}`、原日志同级logs。规定52项、build8/Panel3/package13/runtime305模块2入口及SFTP25文件闭包通过；02/05 fixture首错和fix1/fix2、01 spec汇总更正/audit ENOENT保留，未改生产求绿。522/122各一次试行发行、真实下载/更新客户端核验及安装已闭合，不重跑/重装；各Release链接、包大小/SHA和完整原证在execution及B15不可变提交本计划。DEP0169警告、未Reload/未握手保留。旧业务simpleex CLI/Draft明确退役，旧shim ENOENT漏包误判已更正；不恢复CLI或改旧shim，稳定入口simpleex-mcp。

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

## 当前活动：第17批产物传输发送边界

用户已确认以下Q1/Q2/Q4–Q7最小完整修法及Q3仅澄清契约；原调查均为源码证据，不能补写运行复现。实施沿现有Host/guard/存储/原生审核，完成Panel/API/MCP消费者、schema/result和必要文档；不新通用框架、轮询器、无关门禁或性能/证明工程。新发现超出本轮范围先登记后讨论，不擅自扩展。

Q1调查历史与已完成修法：原组合mcp.query持原root读本机资料，却逐次动态取当前Host methods；tasks.list与operations.list之间可跨项目。第16批已复用captureProjectContext/root/generation/项目信号，在authorize前捕获并约束每个子RPC前后及最终返回，同根切回及请求取消不再返回混合观察；原单接口围栏保留。LONG请求保持activation生命周期，receipt后的外部请求结束不误取消后台。7项假端行为已通过，不补写现场事故或真实Host验收。

执行只读交包后总控亲核已发HEAD，Q2成立于当前项目产物同步：legacy中单job与prepared合批的sync.serverToServerFpsync仅给simpleSftpApiCall传branch?.assertCurrent，主项目无branch则无发送guard；前面await的options.assertCurrent/成员guard不能覆盖helper内部索引准备与能力发现await。SimpleSftpProgressWait实际在beforeSend后、post前同步复核第6参数，已有可复用接口；根变化有requestRoot保护，源哈希及机器状态路径保护保留，不能替代同根撤权/连接/Worker/勾选/取消检查。最小修法为贯通原主项目同步current检查，并在awaited beforeSend重核本批实际贡献job的原异步队列/租约/产物身份检查；prepared不能只核active[0]而漏其余贡献成员。同步第6参数只作同步检查，不能把Promise回调塞入而不await；已发送项不回滚/重派、不能把事后变化说成未发送。必要验证建议分别覆盖单job/合批在能力或索引await中撤权、取消、目标/范围变化零发送，正常一次和已发送后变化的真实结果。当前仅源码核实，未编写/运行测试。

Q3澄清已于第16批完成，不列安全缺陷：单启用Worker无需跨Worker同步，既有completed仅表示本次操作结束，附syncRequirement=not_required、fileVerification=not_checked与任务查询/面板浏览入口；catalog、schema和文档一致。本批未扫描文件，未撤销或冒充历史完成证据；若今后需单Worker实时核查另讨论。

扩大自查交包后，总控核两仓已发HEAD及实际消费者，新增Q4–Q7均仅源码结论、未运行复现：

- **Q4 SFTP取消的显式项目限定被忽略。** extension.js transfers.cancel在按operationId取record时先核consumerRoot，随后transferId-only才取实际controller/operation，未补核root；同实例传输B可在请求明确限定项目A时仍被cancel。单ID三种寻址是既有支持，不能删；SE MCP强制operationId/instance且自身先核root，不据此声称MCP已越界。最小修法：按最终controller的真实operation统一核显式consumerRoot，归属未知不取消、不匹配identityMismatch；保未传root的原单ID契约及双ID/instance/unknown保护。未来只用假台账核匹配/不匹配/未知/无root及零cancel。
- **Q5 Agent stop/inspect被无关配置变化误阻。** SE apiAgentLifecycle冻完整Worker与shared.condaEnv/tunnel，agentLifecycleForTarget又全量比较config，SSH解析/inspectWindow等待期间改展示/配额或Conda也会取消。SFTP真实归属比对明确排除condaEnv。按action只冻结真正消费的项目/generation、授权、SSH、精确tmux窗口、工作/安装/状态根和所需端点字段；ensure/restart确实消费的启动配置另核，不一概放开。未来内存假端核无关变化仍停原精确窗口、真实目标/授权变化拒绝，不触Agent。
- **Q6 Panel已有job可用性和隔离恢复能力缺MCP入口。** HEAD Panel实际按钮进JobAvailability.changeJobAvailabilityFromUi（标记/撤销）和OutputIsolationRecoveryHost.fromUi（重新核实/恢复中断审核）；catalog无对应tool或任意invoke，action_catalog不能执行。task_retry要求旧Worker/command及失败终态，不能替代无Worker/command的pending、撤销标记或中断审核。补精确PLAN/job接口并复用原Host、原因输入/原生审核，贯通Gateway/schema/result/取消/动态授权与项目围栏；现Host无MCP权限检查不等于可直接裸接。隔离恢复保完整路径双页确认、原锁/实际执行器和safe-delete-paths，不接受参数替代人审、不授权任何真实删除。未来fake Host覆盖未发标记/恢复、隔离审核、取消/撤权/身份变化，保既有合法队列契约。
- **Q7 task_retry兼容源码准备分支误阻全授权重试。** Gateway父scope为全部启用Worker，retryExactTaskFromUi子workers却仅原/新Worker；ManualDispatchHost在所选Worker未声明planCodeScope=1时保留ensureCodeReadyForRun→全部Worker sync→authorizedRemoteTargets链。即使父grant齐全，同Worker重试+另一Worker或换Worker+第三Worker仍被子scope拒绝，不是越权；新能力分支不能套此结论。修法区分任务目标与完整准备范围，原生审核展示完整准备目标并按原父grant逐项复核，保全部Worker准备、仅派选中job及后台隔离，不静默扩授权。未来假端核2/3Worker、缺grant、取消及新能力/兼容两分支。

**Q8用户新增现场启动故障，待讨论确认修法/批次。** 用户报已装SE0.5.523业务面板启动失败，vendor/jsonc-parser/index.js缺`./impl/format`，独立更新仍可用。总控只读核原B15 VSIX和安装目录：两者jsonc目录均仅index.js/LICENSE，index逐字节一致，仍含require2("./impl/format|edit|scanner|parser")，相对impl文件均未入包。bundle-semver.js以require.resolve取jsonc的UMD main作为esbuild入口，UMD的require别名保留；既有runtime-closure仅匹配裸require，漏掉require2，故此前包静态闭包通过不证明此依赖可加载。当前523面板可用性已有反证，原Release/安装事实保留，不能称完整交付可用。拟最小修法：复用包元数据module指向的ESM入口产生自包含CJS，补现有构建/包门中对真实vendored jsonc的有界加载及parse/format/modify功能校验；不扩通用扫描框架、不启动真实Host/Worker、不改历史523资产或直接手补安装目录。后续需未占用新补丁包/试行发行，安装/Reload及正式验收仍依用户延期。当前只读定位，未运行模块复现、未修改产品/打包规则/安装状态；第17批原两败fix1继续原边界，不混入Q8。优先插批须先按用户新问题讨论确认约定裁定。只读rg误用Windows通配参数报错无写入，后已按实际路径读取。

本轮同时排除：stopEpoch结束会清零，不能推成停止一次后永久禁用；Queue.markJobUnavailable返回新队列，不是人审前修改原队列；project_file_read保256KiB分页、版本与完整性，不把正常分页当截断。分支运行/召回/转移/停止、SFTP恢复/结算、公开文件和状态读写已作相关链审读，未充分证实的疑点不升级；尤其普通状态写原项目后明确回报已写不单凭无统一guard就定故障。未穷尽全部路径，未查到不能写全仓无问题。

## 已批准的第16–20批顺序

| 批次 | 用户功能终点 | 当前状态 |
| --- | --- | --- |
| 16 Q1/Q3 | 组合MCP查询始终绑定原项目，单Worker明确无需跨Worker同步且文件未核查，查询/Panel/API/MCP语义一致 | 已完成，7项/build8/Panel VM及SE `c7f0bfcf`普通Git闭合 |
| 17 Q2 | 单job及prepared合批在实际产物传输前完整复核授权、取消、范围和贡献成员 | 原2过+两败fix1 2过，共4不同例最终通过，build/VM已审，待Git |
| 18 Q6/Q7 | job可用性/隔离恢复有完整等价MCP能力，合法重试按真实全部准备范围审核与授权 | 待17闭合；保原Native审核/队列/后台范围 |
| 19 Q4 | SFTP全部既有取消寻址形式对显式项目限定一致核验，归属未知不取消 | 待18闭合；无真实传输/取消 |
| 20 Q5 | Agent stop/inspect不因无关Conda/展示/配额误阻，实际目标/窗口/根/授权保护保留 | 待19闭合；无真实Agent/SSH |

每批连续完成完整功能再交静态实现包及精确测试方案，总控审后仅该批唯一index候选集中必要检查，结果亲核再放行普通scopedGit。用户已批准连续实施，不逐批问“继续”；这些是功能批，不按文件数拆小测试/Git周期。当前执行仅17，未放行18–20提前混写。末批后的累计新版本/package/试行Release按原逐门审核，无占用版本先核后定，不逐批打包；当前不自动安装/Reload，安装及正式UI/MCP验收保留后续。两仓配套变化不能遗漏，权威Latest483/118不提升，真实Worker部署未授权。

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

第16批终审：唯一候选`Temp/g005-b16-index-HGYGSv/se`，原两组3/4共7项通过，fail/cancel/skip0、实际exit0且无超时/行为首错。planner compile8/jobs0/prereq[]/hooks zero，build run.json为`simple_cluster/reports/test-workflow/2026-12-01T06-27-02-297Z-31972-build/run.json`，八门exit0/timedOutfalse/treeconfirmed/jobs[]；Panel模块及实际render3脚本VM通过。12项index与候选字节相符，1938非dist输入规范行尾相符，无缺失。原argv/cwd/out/err/exit及input-compare同级保留。检查后execution写前长度断言失败未写，须整体归并补真实结果及该失败，不重测/重建候选。

第16批源码闭合：SE `c7f0bfcf340a3e4a5f31a5fb1e1dc03274621788`，实际12项；普通commit/push/fetch各exit0，HEAD=origin/master，原命令与输出在B16候选同级`git16-*`。execution已归并10055字并保检查后三次写前长度断言失败未写事实；无产品变化或重测，SFTP未Git，未打新包。

第17批静态终审：CompletedJobSyncHost贯通原current同步围栏；单job将原异步身份/租约检查交awaited beforeSend，prepared按本chunk全部实际贡献成员重核原assertCurrent和路径guard，实际post前同步核每成员current/branch/冻结绑定。正常、取消、非首成员完成证据变化、已发送后变化及既有合批/丢回执不重发共4个精确例获准集中检查。原current已覆盖具体撤权/目标/范围，未改变该上游实现，不为每字段另造重复测试；Boolean假端只能证明围栏贯通，不称已逐类真实复现。暂存时重复confirmFixture仅index修正，原mixed保留；无行为结果。

第17批首轮：唯一候选`Temp/g005-b17-index-A0F2xv/se`，planner/build8/Panel模块及render3 VM报通过；原单文件4项exit1，2过2败、cancel/skip0且无超时，原`test-01`输出保留。prepared例非首成员失效后仍有一次发送，原期望全轮零发送过宽；既有独立任务契约允许重新核实后只继续合法成员，必须断言原含失效成员chunk未发、后续发送不含失效成员路径且错误可见，项目/授权/取消全局失效仍零发送。lost-response例的fake refreshSyncScopeStatus漏branch形参，真实调用为branch/boundServers/artifactInventoryFailures，假failures误收boundServers；仅补齐位置，不改原unknown零重发/最终核实断言。生产代码当前不改求绿。

第17批终审：原四例中两过复用、失败两项fix1实际2/2通过，exit0/failcancelSkip0且无超时，原两过未重跑。精确断言已证b失效chunk未发、仅c收到合法job0路径/来源SHA，失效job1未恢复或标synced；原unknown不重发、settle后核实及完整member身份断言保留。实际build run.json为`simple_cluster/reports/test-workflow/2026-12-01T06-44-47-048Z-28316-build/run.json`，八门exit0/timedOutfalse/treeconfirmed/jobs[]，Panel模块/render3 VM通过。7项index与候选字节相符，1938非dist输入规范行尾相符；产品未因首错改动，未重build。

下一动作：第17批审核通过，执行取最新三文档同步原候选，核精确7项和原基线后仅SE普通scoped commit/push/fetch；真实失败/远端前进停报。当前不提前实施18–20或Q8；Q8修法及是否优先插到17闭合后先按用户讨论约定确认。安装及正式验收继续保留，未放行版本/包或真实端；文档随功能批，无metadata周期。
