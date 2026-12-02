# G005 B33–37九项连续实施；现场验收仍后置

> 用户2026-12-02在收到九项问题与五批方案后明确“全做”，现已批准B33–37完整连续实施、每批必要检查/终审/普通提交推送和累计试行交付，不逐批问用户。B28–32十项及527/127已终审闭合；安装/Reload/正式UI与MCP联合验收仍延期，真实Worker/远端操作未授权，G005整代未结案。

## 本次排查边界（B33方案前）

沿用用户此前扩大范围、至少9个独立问题再给方案的要求，检查当前已发布HEAD的支持入口及必要消费者，覆盖MCP/LocalApi/Panel、任务与分支、配置、文件观察和传输。原已修问题只在存在不同可达遗漏时重报，不拆同根因凑数；不足9项继续核查并如实说明，不制造问题。每项交明确触发、实际链路/行号、影响、HEAD与mixed区别、已有覆盖和修法边界；静态推断与受控复现分开。不得以未执行现场为缺陷、恢复退役入口或用全仓审计代替具体调用链检查。

前一只读阶段已完成：唯一执行01a2330a排查及登记，总控亲读HEAD交叉核实九项，均未行为复现；未写产品/test/index或运行检查。现用户已批准实施，下节五批成为当前执行范围，原只读限制不再阻断授权内开发/规定检查/交付。总控独占plan/README及最终审核，唯一执行继续产品/test/execution/index/scopedGit单写租约。完整功能实现后集中交静态包（实际index、精确拟测名/argv/依赖与副作用），总控一次必要审后走唯一候选检查；真实失败按原门保首错、仅必要返修；通过后冻结root文档再交Git门，实际闭合终审后下一批。不逐helper审批、不重复用户许可、不索ACK、不制造轮询/监控。安装/Reload/现场操作仍不属于本轮授权。

本文cap18000字，90%=16200前语义归并；execution cap12000/10800，由执行独占。完整历史方案、原门、首错、返修及此前全文保不可变SE `69b168386766e34ca2030166a4b9408258fcd1e1` 的本路径/execution与原Temp/聊天，不重建证明链、独立审计/报告或metadata Git。更早入口SE66f8c559、312f3cfd、4edd31cc同路径按需读取，历史文件/证据未移动删除。

## B33–37九项问题与批准方案

总控已亲读HEAD相关producer/consumer、Gateway/Host/schema和测试，并收到唯一执行最终静态包、亲读4504字execution与两仓空index/未变HEAD。以下九项有支持输入可达的源码依据，实施前均未行为复现。旧R1–R10修复不重复计数；N1是日志来源修复之外的内容保真遗漏，N4是既有小文件读路径遗漏，N7保留精确ID而纠正陈旧manifest真实性。入口类别已收束：catalog含map生成项→Gateway方法过滤→Host/SFTP API→Panel消息，逐类结论及未覆盖保execution；未逐行穷尽全部Agent生命周期或执行取消/竞态，不称全仓穷尽。用户“全做”已批准以下完整方案。

补充范围校准：旧Runtime.ts observationFromCapture/Experiments.applyRuntimeObservations当前loadExperiments不调用，不以其trim扩充N1或恢复旧来源；retainedWorkerRuns/rememberWorkerRuns当前未找到调用，不以N9修改其旧cache契约。未来只改真实支持路径和必要消费者。

B36规定检查终审通过、现待普通Git：HEAD efa65021上legacy精选三处解码仅加ignoreBOM:true，冻结blob f233e2da2ea58c74a20006b588771f2a7186b714；测试bd7cd0e6916d678e175a4cb66d4dc80e3c19dd80，连三docs精确5M，SFTP未改。唯一候选Temp/g005-b36-index-pi4Hdv的原argv/cwd/out/err、真实run及VM脚本/比较亲读：planner8/jobs0/prereq[]/hooks0，build8全exit0/timedOutfalse/treeconfirmed/jobs[]/passed，Panel模块/render3VM0、单文件6不同例6过/fail-cancel-skip-timeout0。BOM/普通/空API与UI重编码对应原bytes/hash，非法UTF8的UI拒绝/API base64及4MiB/原身份确认/stream回归保。1944非dist与5selected candidate/index原bytes同，三docs/test工作树同，legacy原mixed不同属预期。HEAD读取超默认buffer包装exit1原栈保，限定静态修正后检查无行为首败；不重跑有效覆盖。Git前同步最终三docs核原基线/scope/两冻结blob/字节关系，闭合后才B37，不提前版本/包/真实端。

B35规定检查及普通Git终审闭合：SE `efa6502103dfe99ca6a2760cf8e08eede960da28`，实际HEAD=origin/master/空index、恰7M，四冻结blob/7selected及三docs原bytes同，SFTP未写。原git35-01至17实际argv/cwd/out/err/exit及docs比较已亲读，commit/push/fetch各exit0，真实scope精确；其余mixed不称同。唯一候选Temp/g005-b35-index-P2hUxW：planner8/jobs0/prereq[]/hooks0，build8全0/timedOutfalse/treeconfirmed/jobs[]/passed，Panel模块/render3VM0、6不同例6过/fail-cancel-skip-timeout0，1944非dist输入原bytes同，原证亲读。比对包装首次字符串input配encoding:buffer在cat-file启动前ERR_UNKNOWN_ENCODING/exit1、原driver/线程完整栈保留；同候选独立Buffer fix1比较0，无行为首败，不重跑已过检查。B37待B36闭合，不提前版本/包/真实端。

B34检查及普通Git终审已闭合：SE `00c87e18156d97de7f25accc9eaa1778a5ea2116`，实际HEAD=origin/master/空index、恰6M，SFTP未写。原git34-01至17（10比较元数据）及docs关系亲读，commit/push/fetch实际exit0；3冻结blob/同候选及三docs原bytes均符。唯一候选Temp/g005-b34-index-wyq7wakh，junction首轮核符；planner8/jobs0/prereq[]/hooks0、build8全0/timedOutfalse/treeconfirmed/jobs[]/passed，Panel模块/render3VM0、4不同例全0，无首败。原argv/out/err/run/VM/input-compare亲读，1944非dist及6selected原bytes同；其余mixed不称同。

| 项 | 触发与真实影响 | HEAD依据及修法边界 |
| --- | --- | --- |
| N1 | Worker日志有缩进/首尾换行或全空白，真实logs数组经通用trim后失真 | Experiments.ts extractLiveLog1559–1571/firstString1616；Host legacy.ts apiLiveOutput4971–4977另会过滤全空白。只让日志字段保原字符串，身份字段trim不变；贯通真实Host响应和full/log消费者，保远端空/错误及来源，不读本机替代 |
| N2 | 本地日志last加末尾换行，experiment_log lines=1取到虚构空记录 | Experiments.ts rawLogRecords1881–1882→Logs.ts slice；正确识别行终止符，保缩进、中间/真实空行、CRLF、零行/空文件和完整输出，不能trim/filter(Boolean)。与N1为独立原因，同批处理 |
| N3 | 用户取消file_cleanup_review原生审核，返回cancelled/token/digest，公开成功schema却必需requiresUserAction | McpHost.ts255→Gateway138→Server41–44，ToolResults194/256–262。明确原生取消分支并贯通客户端schema，不把取消变授权/错误默认成功；删除双页、直接父目录、执行路径不改，假端零删除 |
| N4 | branch_artifact_read读带UTF8 BOM的正常文本，核原bytes/hash后默认TextDecoder吞BOM，content无法复原其身份 | legacy.ts2742–2753及2614/29393三个小文件读消费者。复用已有ignoreBOM:true保U+FEFF；保非法UTF8处理、4MiB限制、base64和原生确认，不重写分页/流下载 |
| N5 | 只有experiments/runs/id历史目录及合法manifest的本地产物无法查询 | Experiments.ts911 symbol仅hub_job_dir，而Artifacts.ts96–98只消费outputDir/runDir。沿已有明确本机历史来源传正确目录，保项目根/链接/远端身份边界，不恢复退役results接口 |
| N6 | 无非空manifest的合法output/a/b/c/file被artifact_list静默漏掉，精确inspect也找不到 | Artifacts.ts34–42/105–108硬编码depth2。完成合法范围遍历、I/O失败可见，保根/链接保护并防目录链接循环；不新增任意深度截断、规模测试或泛用扫描框架 |
| N7 | manifest仍记文件，但文件已由用户移走或不存在，list仍宣称产物，inspect回旧size和空hash/mtime | Artifacts.ts105–115/135–145/14–23。依本轮真实文件/固定类型返回当前状态，缺失明确可辨，不伪作存在；保精确ID/空文件，不改manifest或清理文件 |
| N8 | experiment_status full先查父状态，再二次load查children；两轮之间完成导致同响应父running、子success和旧完成数 | Experiments.ts522–528/161–167/1654–1659/1729–1734。复用同次rows与selected row，不做跨请求缓存/冻结；inspect/monitor原单次状态不误称同缺陷，日志仍是独立观察 |
| N9 | 已存在的experiment_index或manifest读取/JSON失败被当不存在，查询可返回空历史或不完整产物且无错误 | ProjectData.ts21–24，Experiments.ts839/890–891，Artifacts.ts105。调用点区分真正缺失、损坏和I/O失败，必要错误带原路径；历史cache1054/1086的既有可选策略另核，不能把共享helper一改导致合法cache失效或隐藏真实错误，不造通用schema层 |

按以下五个完整用户功能终点连续实施。B33检查及普通Git终审闭合：SE `36aaba676f3b17d2014b91405d3ab843dcf2f0e1`，实际HEAD=origin/master、index空，恰6M（3产品/测试及三docs），SFTP未写。原git33-01至17 argv/cwd/out/err/exit（10比较元数据）及最新docs关系已亲读，各commit/push/fetch exit0，fetch只取得已有v0.5.527 tag。B34完整实现现获门，B35–37待前批闭合。B33唯一候选Temp/g005-b33-index-4hi7khn3：planner compile8/jobs0/prereq[]/hooks0、build八门全exit0/timedOutfalse/treeconfirmed/jobs[]/passed；Panel模块/实际render3VM0，A3/B2共5不同例全0，原证及input-compare亲读。1944非dist tracked/6selected候选index原bytes同，仅legacy工作树mixed不同。junction首$args未传Path null/exit1保原三件，同根显式字面路径fix1 exit0/目标核符；行为首次即过，不称准备首轮无错。未重测/重包或操作真实端。

| 批 | 完整功能与问题 | 必要验证方向及终点 |
| --- | --- | --- |
| B33 | 日志原文/尾行与单次状态查询一致性：N1/N2/N8 | 真实Host logs形状→queryProject full/log；空白/CRLF/末尾换行/空文件、Worker错误/来源及变化的两轮fake；状态只消费同次任务观察，无额外远端请求 |
| B34 | 本机历史与深层产物可达：N5/N6 | 独立history+零文件/多层目录与精确ID；项目外/链接/循环/不可读可见。既有同例后续含退役results断言，未来不整文件盲跑或复活它，选择有效范围 |
| B35 | manifest与本机数据真实状态：N7/N9 | 正常/缺失/损坏/拒绝读/结构错误/陈旧条目/非文件；真缺失默认保留、现存错误可见，B34历史与本地消费者必要回归，cache原承诺保 |
| B36 | 小文件读取字节保真：N4 | API及三个既有Host读消费者的BOM/普通UTF8/非法UTF8/空文件，返回content重编码对应已核bytes/hash；原取消/权限/4MiB及流下载保护保 |
| B37 | 人工审核取消回执一致与累计交付：N3 | 原生取消→Gateway→MCP structuredContent/SDK schema，未取消及错误仍保，两页确认不绕过且fake零执行；五批有效证据集中后按版本槽/包身份/源码Git/试行Release门累计交付 |

每批完整实现受影响调用方、集中精确必要检查、总控审实际diff/原证、普通scoped commit/push/fetch闭合才下一批，不逐helper测试或metadata Git。现有本机三代次docs更新随B33功能批一次纳入，不新建文档提交周期。SE生产改变继续planner8/jobs0/prereq[]/hooks0→build→Panel模块/实际render3VM；行为仅精确选中单文件/内外20秒串行、失败依原门处理，禁例/性能/真实端不扩大。B37累计交付再只读核版本槽/真实更新源与输出槽后定版本，不预定或覆盖历史；若SFTP未变且无需新协议，复用已审127配套包/试行源，不为凑批次升版重包。SE新包按最终index候选各必要package一次，完成运行闭包/身份/秘密排除与Git后仅试行prerelease=true/latest=false；真实tag/提交/精确资产/下载字节及实际更新客户端核验，权威483/118不动。安装/Reload/正式联合验收仍不自动启动。

额外候选A未知任务与resource_available观察含义、B本机manifest同项目跨outputDir路径、C持久noSizeLimit无支持生产入口均不计：未证明违背当前支持契约，不把旧unknown累计成预约/门禁，不把项目根内路径自动定越权，不假造入口。

## 当前源码、职责与接续

两仓为普通Windows原树，非Pi/managed/自制container，不套worktree/PR。

| 仓库 | 根及既有origin | 已push/fetch闭合master |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `efa6502103dfe99ca6a2760cf8e08eede960da28` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a` |

两仓实际HEAD=origin/master、index空已核；大量原mixed工作树保留，不能当已发候选。B32提交精确SE14M/SFTP2M，B33/B34各SE6M、B35为SE7M，无D/dist/包/报告/其它mixed。纯发行状态登记不独立stage/metadata Git，现获准新功能批三docs随该批提交；既有发布源码/固定candidate/原VSIX不被新状态文字替换。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a231cb-3b80-79d2-bc13-340f01ab2566/local`，Sol/high，独占plan/README/协调终审。唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a2330a-035f-7d81-99e4-39ccfb78a24f/local`，Terra/high，承接原两仓产品/API/MCP/UI/test/execution/index/scopedGit单写租约，现按用户批准连续做B33–37；合法待总控静态/检查/Git门不因idle重派或唤醒。

旧执行01a23120真实10压缩/post5峰300042自然触发，SFTP Git完成、SE commit前停止所有写并释放，无在途；新执行真实resolved/turn Terra/high双match/continue、0压缩、完整背景回执与标题实核后，总控正式交权，未重放SFTP。root最近实核6压缩/post5峰299645、Sol/high双match/continue、rotation_due=false，priority只记不改。旧root01a22fdc与旧执行rollout有引用/物理安全未证均原位，不归档/移动/删除；退休角色不唤醒、不新增角色。通用接续仅按caveman真实阈值。

原每小时automation已在开发交付完成后的心跳按当时调度器要求删除；本次不恢复或另建自动检查。完整派单后仅等必要事件时总控可角色空闲，不索ACK/循环wait/poll/新监控。

## 五批功能与规定检查结果

完整原触发链/行号/实施门保SE69b16838本路径；以下仅保最终行为和有效验证，不新排查/凑问题。

| 批次 | 已完成用户功能 | 必要检查及普通Git |
| --- | --- | --- |
| B28 R10/6 | upload.files整批实际目标校重，含basename/remoteName/生成manifest，冲突写前整批拒绝；direct入口贯通已有server.id，保无ID/unknown/不重发 | 7例；SE003ed78e/SFTPa063adf2，原g005-b28-index-9lq272ca |
| B29 R1/2/8 | artifact_inspect默认精确已发ID、缺失不退后缀，显式match=name保名称；仅跳明确未派local_intent无Worker/command的pending/cancelled；recursiveEmpty证完整空树，原empty仍直接目录语义，未知/链接/排除/不可读拒证 | build八门/Panel模块及render3VM/7例；SEf84d3f6a/SFTP046adcd，原g005-b29-index-4fd0bnv3 |
| B30 R7/9/5 | Worker full日志保远端空/错误与来源，不混本机；server_list只真实启用Worker，零配置空、GPU缓存不证在线；三PLAN归档case实际返回值贯通Host/Gateway/Operation，复用mixed精选hunk | build/Panel VM/5不同例最终覆盖；SEfaece262，原g005-b30-index-2x_60eoq。B首1过1败exit1/no timeout，fake漏真实Host已有mcp.operation，总控静态漏识；仅败同例fix1通过，非首轮全绿，原错保 |
| B31 R4 | MCP完整profile支持enabled/SSH alias输入和规范回包、target key真实消费；完整表/ID优先/确认保，disabled禁激活，停用当前选其它enabled或空 | build/Panel VM/4例；SE66f8c559/SFTP02d86ba，原g005-b31-index-wwxunb44 |
| B32 R3 | branch_artifact_download复用注册分支根/精确workflow-Worker-command-path/声明范围、SSH绑定、原生确认及流式非覆盖，返回实际落点/bytes/hash；read保4MiB/文本base64，原Panel保；Gateway分支授权/catalog/LONG/Operation/schema/LocalApi发现与长等待/docs完整 | build/Panel VM/4例、SE527/SFTP127各package一次及两仓Git；原g005-b32-index-42tued0n |

各批计数是各自限定覆盖，跨批重复名字不合称27个不同例。共享接口消费者按有界风险回归，未跑全仓/独立包后冒烟/性能测试或禁例。真实Host/UI/MCP握手/SSH/Worker/跨插件及实际下载未验，不把假端通过写为现场通过；不声称全仓没有其它问题或评价科研指标。

B32唯一候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b32-index-42tued0n`。原stage/checkout/Junction/planner/build/panel-vm/test-a三件及run.json均亲读：planner compile8/jobs0/prereq[]/hooks0，build八门exit0/timedOutfalse/treeconfirmed/jobs[]/overallpassed，Panel模块/实际render三script VM0。四完整名保test-a实际argv：current task browser lists declared files and opens raw text；download requires confirmation and preserves the no-overwrite contract；branch file choice confirms current SSH and never claims historical log identity；branch artifact download preserves task scope, review and actual stream outcome。4/4全0，无行为首败。新case最初声明变化时序错误在静态审阶段纠正为确认后变化，原初始拒绝、确认期间权限/项目/SSH/声明/目标变化、精确身份、取消、已落盘后异常及schema断言保。

原input-compare：SE1944常规非dist输入全原bytes；SFTP188仅CRLF等价。版本后delivery-input-compare：SE1944全原bytes，SFTP188中两版本原bytes、186仅CRLF等价，无其它差异。16selected/13非代次冻结blob及三docs候选/index/工作树关系已另核，legacy worktree mixed不同正确。非同工作树字节不冒称全树一致。

## 527/127累计包与试行发行终审

版本diff仅SE package.json、lock根与packages['']、RuntimeManifest CURRENT_RUNTIME_VERSION及SFTP package/lock两处，未改依赖/政策/脚本。两包各一次npm.cmd run package exit0/no timeout；SE package planner8compile+2post+3assemble/jobs0/prereq[]/hooks0，实际run `se/simple_cluster/reports/test-workflow/2026-12-01T19-09-18-643Z-43784-package/run.json` 13门均exit0/timedOutfalse/treeconfirmed/passed、jobs[]/overallpassed。gate12 entries371/leakHits0/missingRequired0/readmeViolations0，gate13真实JSONC parse/format/modify及305module/2entry运行闭包过；SFTP25语法/纯AST/运行闭包过，没有执行其npm build全测试。

ZIP CRC/无重复/publisher-name-version/engine/main/bin/universal、SE362 runtime/bin候选字节与Agent/Scheduler清单、SFTP24运行白名单加最小README对应均核；三类定向秘密0命中不证明任意未知秘密全无。固定原包、UTF8精确basename两空格SHA及所有Temp保原位，后续未重包换字节。

| 已验证试行Release/绑定源码 | 精确原VSIX与SHA256 |
| --- | --- |
| [SE0.5.527](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.527) →69b168386766e34ca2030166a4b9408258fcd1e1 | simple-experiment-0.5.527.vsix；3192742字节；`add2d5663394eef9bd67d191a0f7a8487f74146182c5253128342bfad1e4018f` |
| [SFTP0.2.127](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.127) →d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a | simple-sftp-0.2.127.vsix；351430字节；`161aec80525b785e9492c7b907842050f5e8ea30c20993b326628ea2c9c5833f` |

先SFTP后SE，各一次create exit0，显式prerelease=true/latest=false、API draft=false，恰原VSIX与basename .sha256两资产。checksum资产分别91/97字节，GitHub资产SHA、真实tag提交均符。下载至原候选delivery-release-read-sftp-78y5o8nm / delivery-release-read-se-92srun8o，原VSIX/checksum逐字节相同、ZIP CRC/无重复/内嵌身份/universal通过，总控另读实际下载与原件确认。写前Release确实HTTP404/gh1且stdout status404 JSON，不冒充exit0；所有原命令/失败/包装退出分开保留。

总控亲读delivery-release-{sftp,se}-01至13与before/after Latest/authority原argv/cwd/out/err/exit、真实API必要字段、verified JSON、执行脚本与notes；实际win32-x64候选ReleaseClient以523/123及527/127两组输入均exit0/up_to_date/updateAvailable=false/no downgrade，非mock/本机Host握手。Latest及权威tag仍：
- SE483 `0fd89fa8be6778daad8398d911cd028d713241e4`。
- SFTP118 `23cbf92918c7b63cf4674a4159c3f06120037e5d`。
没有具体版本提升许可，不改Latest/历史tag/资产。源码push、本机包、远端试行发行均已完成；本机安装/重载及远端部署不是已完成状态。

Git原证git32两仓01–17（10比较元数据）、git32-docs-stage-handover保同根。SE09原ls-files全库输出过宽先屏截断，后按14项原值补读，其它原证完整补全，并另核实际HEAD/blob/candidate/空index。identity命令名delivery-identity-command.json，stdout/stderr实为delivery-identity.out/.err；root误前缀ENOENT1后已按真实目录补读。预检外层误认404 stdout应空、静态夹具、只读误路径/通配、截断JSON解析及多次拟稿/patch写前拒绝未写等真实首错保execution/不可变SE69b16838与原工具记录，归并不抹除、不重复制造检查。

## 保留的联合验收与版本事实

实际磁盘已装SE523/SFTP123各一次，未Reload；Host当前运行版本未重新发现，不能推断即523/123。523缺jsonc ./impl/format的单次真实MODULE_NOT_FOUND反证保；17A自包含ESM修复及真实parse/format/modify已纳524以后包，未替换已装目录，不称523可用。524/124、525/125、526/126、527/127均未安装。此前各包/试行发行原证按SE69b16838同路径及Temp原指针取，不重包/重装/追历史证明链。稳定simpleex-mcp仅核文件与resolveMcp导出，未握手。

B28–32之后保留的联合验收仍为本人安排安装、用户Developer: Reload Window后真实Panel按钮/布局、Host/API/MCP及延期竞态；另有上方现已批准的B33–37开发交付，不误称整轮只剩安装。本轮不代安装/Reload/关窗或启动另一副本。每目标版本最多安装一次、同版跳过、不force/不降级。将来UI仅专用安全根 `C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use。真实Worker/远端部署未授权，不以包和假端补为通过。原业务CLI/shim/Draft/Hub/科研自动Git/result_*保持退役，Q11宽泛guard结论撤回，S2后置，不恢复科研结果引擎。

## 继续有效的保护和检查边界

六原dirty dist绝不stage/overwrite/restore/delete：dist/cli/ExecutionContext.js、dist/cli/commands/result.js、dist/cli/errors.js、dist/features/Results/ResultParser.js、dist/features/factories/ResultsFactory.js、dist/mcp/Server.js。两仓所有mixed、Temp/candidate/junction/脚本/样本/日志/VSIX/SHA/reports/rollout/事故锁原位，不清理/移动。普通scoped Git仅已批准功能批，真实failure/remoteadvance/hook失败停报；不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook，不新metadata周期。

B1事故树Temp/g005-batch1-index-tkjqy9nc误启>=304jobs、303完成203过100败/overall1，完整childtree与WSL未知、BUILD_LOCK_UNSETTLED不解锁/重启/重试/追全仓。completedJobLatestSync20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验，workerPreparationPipeline唯一8项例外已用尽，不用等价新例绕过；B3 fake50001非性能不重跑，B9十个误备份保原Temp不再复制。

有新授权检查才按精确名/argv/依赖/副作用审→唯一index候选四环境隔离/清GIT定位变量/依赖复用。单Node/单文件内外20秒、同一时刻仅一Node/Python行为进程，超时停止不重试，不泛跑全测/WSL/新增性能。Python仅提取必要函数/import，自有.py保留，spawn<=10秒/windowsHide/status0，不长python-c/完整AgentScheduler import-exec/wait_for_plan_queue循环；Windows存活判断用可注入替身。SE必要build及Panel模块/实际render3VM门保留，复用未变有效证据。

未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、/root/autodl-tmp/zlk/MultiModal、原Agent/tmux/隧道、未保存final.md/Generic Untitled-1/Response to Reviewers.tex和默认API稿窗。

任何未来删除设计/执行仍须本人两页完整路径确认、真实节点/路径/固定类型/内容、安全根及直接父目录规范解析，cd核物理父目录后仅./直接子项；变化重审，链接/越界/机器状态拒绝。历史PLAN/owner/资源登记仅提示，不阻断已确认精确路径；旧真实执行器未知只查原请求、不重复发送、不PID扫描。专用.simple-sftp-staging/d-identity/{0,1}为可受控isolate后核状态并独立双页审的传输暂存，但不绕真实protectedPaths、锁/journal/代/路径/槽/非覆盖/直接父目录；兄弟锁/identity父/全staging/AgentWorker机器状态不成目标。当前没有任何真实删除授权。

产品继续保精确项目/分支/Worker/command/范围与真实cancel/error/unknown/partial，不以bool/token/回放替代原生人审；Q17退役deferred只保历史不删/调度，started仅本机发起、returned保真回执、unknown不重发；Q26 HEAD完整binding.failures只证源码绑定不证科研/完成/Git写。已证完成、范围勾选排除、已闭合MCP范围与退出租约不重复修，不新身份/指纹/冻结/缓存/回退/轮询框架。
