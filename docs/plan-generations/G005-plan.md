# G005 B38取消自动更新检查；现场验收仍后置

> 用户2026-12-02在收到九项问题与五批方案后明确“全做”，现已批准B33–37完整连续实施、每批必要检查/终审/普通提交推送和累计试行交付，不逐批问用户。B28–32十项及527/127已终审闭合；安装/Reload/正式UI与MCP联合验收仍延期，真实Worker/远端操作未授权，G005整代未结案。

## 本次排查边界（B33方案前）

沿用用户此前扩大范围、至少9个独立问题再给方案的要求，检查当前已发布HEAD的支持入口及必要消费者，覆盖MCP/LocalApi/Panel、任务与分支、配置、文件观察和传输。原已修问题只在存在不同可达遗漏时重报，不拆同根因凑数；不足9项继续核查并如实说明，不制造问题。每项交明确触发、实际链路/行号、影响、HEAD与mixed区别、已有覆盖和修法边界；静态推断与受控复现分开。不得以未执行现场为缺陷、恢复退役入口或用全仓审计代替具体调用链检查。

前一只读阶段已完成：唯一执行01a2330a排查及登记，总控亲读HEAD交叉核实九项，均未行为复现；未写产品/test/index或运行检查。现用户已批准实施，下节五批成为当前执行范围，原只读限制不再阻断授权内开发/规定检查/交付。总控独占plan/README及最终审核，唯一执行继续产品/test/execution/index/scopedGit单写租约。完整功能实现后集中交静态包（实际index、精确拟测名/argv/依赖与副作用），总控一次必要审后走唯一候选检查；真实失败按原门保首错、仅必要返修；通过后冻结root文档再交Git门，实际闭合终审后下一批。不逐helper审批、不重复用户许可、不索ACK、不制造轮询/监控。安装/Reload/现场操作仍不属于本轮授权。

本文cap18000字，90%=16200前语义归并；execution cap12000/10800，由执行独占。本轮在阈值前归并B33–36已完成状态；完整方案、原门、首错、返修保不可变SE `988508939f8a13b3482627b5348381cd7e61215d`、`69b168386766e34ca2030166a4b9408258fcd1e1` 同路径/execution及原Temp/聊天，不重建证明链、独立审计/报告或metadata Git。更早入口SE66f8c559、312f3cfd、4edd31cc按需读取，历史未移动删除。

## B33–37九项问题与批准方案

总控已亲读HEAD相关producer/consumer、Gateway/Host/schema和测试，并收到唯一执行最终静态包、亲读4504字execution与两仓空index/未变HEAD。以下九项有支持输入可达的源码依据，实施前均未行为复现。旧R1–R10修复不重复计数；N1是日志来源修复之外的内容保真遗漏，N4是既有小文件读路径遗漏，N7保留精确ID而纠正陈旧manifest真实性。入口类别已收束：catalog含map生成项→Gateway方法过滤→Host/SFTP API→Panel消息，逐类结论及未覆盖保execution；未逐行穷尽全部Agent生命周期或执行取消/竞态，不称全仓穷尽。用户“全做”已批准以下完整方案。

补充范围校准：旧Runtime.ts observationFromCapture/Experiments.applyRuntimeObservations当前loadExperiments不调用，不以其trim扩充N1或恢复旧来源；retainedWorkerRuns/rememberWorkerRuns当前未找到调用，不以N9修改其旧cache契约。未来只改真实支持路径和必要消费者。

B37规定检查、SE528一次package、普通Git及[528试行发行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.528)均终审闭合，提交 `fcb35736eb265b17b8fb48072bf011b4dd1d715e`，HEAD=origin/master/空index、精确8M。唯一原证Temp/g005-b37-index-iGL6iO：build8/Panel模块render3VM、SDK内存链2例/零delete、1944输入及8selected原bytes通过；package13门全0/timedOutfalse/treeconfirmed/jobs[]/passed，371entries政策、真实JSONC及305模块2入口闭包、CRC/无重名/运行身份与362项候选字节、三类定向秘密0命中核符。固定simple-experiment-0.5.528.vsix为3193353字节，SHA256 `2b8d32241a658ab2d4656073c3485a051e223fa1e4bd24f870d95fb4ad94e230`；精确basename checksum97字节、assetSHA `7eb21c7f6d3cc8f0f141dda31c0d58cc83692adfee38992b9a807b3f29c42440`。一次create0，prerelease=true/latest=false/draft=false，真实tag绑定fcb、两uploaded资产及下载与原包逐bytes/ZIP身份核符。首预检因隔离APPDATA缺gh认证exit4，无create；限定fix1继承原用户认证环境后真实404/gh1再create，原错保留。实际win32-x64客户端523/123通过；528/127首次HTTP403限流、整体exit1，按服务端retryAt 02:58:45Z后只续验第二组一次，02:59:09.941Z实得up_to_date/两updateAvailable=false/exit0。原delivery-release-fix1-*及delivery-release-client-trial-fix1保原位，不称首轮全绿。Latest483/118与权威tag未变；SFTP复用127，未安装/Reload/真实端，不重跑已过检查。

已完成批次均由总控亲读原argv/cwd/out/err/run/VM/输入及Git原证，并实核HEAD=origin/master/空index/精确scope；各planner8/jobs0/prereq[]/hooks0、build8全0/timedOutfalse/treeconfirmed/jobs[]/passed、Panel模块及render3VM通过，1944非dist输入和selected candidate/index原bytes同，其他mixed不称同。SFTP各批未写Git。

| 批 | SE普通commit/push/fetch闭合 | 精确scope/不同例数 | 唯一原证（Temp下） |
| --- | --- | --- | --- |
| B33 | 36aaba676f3b17d2014b91405d3ab843dcf2f0e1 | 6M/5例过 | g005-b33-index-4hi7khn3 |
| B34 | 00c87e18156d97de7f25accc9eaa1778a5ea2116 | 6M/4例过 | g005-b34-index-wyq7wakh |
| B35 | efa6502103dfe99ca6a2760cf8e08eede960da28 | 7M/6例过 | g005-b35-index-P2hUxW |
| B36 | 988508939f8a13b3482627b5348381cd7e61215d | 5M/6例过 | g005-b36-index-pi4Hdv |

B33 junction首次$args未传Path null/exit1，同候选显式字面路径fix1成功；B35比对包装字符串input配encoding:buffer在cat-file前ERR_UNKNOWN_ENCODING/exit1，同根独立Buffer fix1比较0；B36首次HEAD读取超默认buffer包装exit1，限定静态修正后检查。原错误栈/脚本/日志均保，不称准备首轮无错；各行为首次通过，B34无本批首错，已过检查不重跑。B33及B36的legacy工作树原mixed与index不同，selected候选仍只取index；B33 fetch仅取得既有527 tag。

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

以下五批按完整用户功能终点组织；B33–37开发及累计试行交付已闭合，不能据此宣称整代或现场验收通过。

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

### B38当前批准功能批

B38功能、规定检查和529包终审通过，尚未Git/发行。唯一候选 `Temp/g005-b38-index-WSk4Mv`，原4M（Bootstrap、两测试、release-delivery）及三版本文件7M已审。planner8/jobs0/prereq[]/hooks0，build原run `se/simple_cluster/reports/test-workflow/2026-12-02T03-12-36-865Z-23776-build/run.json` 八门全0/timedOutfalse/treeconfirmed/jobs[]/passed；Panel模块及实际render3VM过，A7/B4/C2共13例首轮过，fail/cancel/skip/timeout0。原argv/cwd/out/err、driver/compare均同根。版本写前真实master=fcb35736、529本地/远端tag空、Release404/gh1、四输出槽空，Latest/权威483/118未变。仅package/lock两值/runtime528→529，未改依赖。一次package原run `se/simple_cluster/reports/test-workflow/2026-12-02T03-17-28-076Z-33976-package/run.json` 13门全0/timedOutfalse/treeconfirmed/jobs[]/passed；371entries政策/真实JSONC及305模块2入口闭包，CRC/无重名/身份universal/engine/main/bin、runtime组件与362运行文件bytes、三类定向秘密0命中核符。固定 `se/simple-experiment-0.5.529.vsix` 为3193256字节、SHA256 `0807f2f850ddaac51fb0915103ef193a2278b061086e41f0645f34113a6c09ed`，UTF8精确basename两空格checksum原位，root独立核同。1944非dist candidate/index与7selected工作树全bytes同；三代次docs此前仍HEAD输入，Git门才纳最新冻结版本，不冒称已入原包。现放10M普通scoped Git（7已审+三代次docs），不重复检查/重包；Git后再核试行Release，SFTP复用127，不安装/Reload/真实端。

用户2026-12-02明确“把自动检查更新的功能砍掉，后续由用户手动点击检查更新”。总控已交叉亲读两仓HEAD、Bootstrap/ReleaseClient/Activation、legacy手动转发和相关测试：仅SE Bootstrap激活service.check(false)及30分钟setInterval自动触发两仓Release查询。删除两处触发及专用timer/clearInterval，不保自动检查开关；限流文案改为到期后用户手动重查。保disposed、journal恢复/更新门/原生安装确认、CHECK/INSTALL命令与状态栏/Panel/API手动入口、主动安装无plan时的check(true)、业务失败仍可独立手动更新。ReleaseClient限流持久退避、请求超时/ETag/并发是现有手动请求契约，不动；Agent版本提示、focus配置刷新和runtime磁盘不匹配不是本功能，不砍。SFTP无独立自动Release检查，无产品变化复用127，不升空版本。

唯一执行连续完成最小实现/必要用户文档与受影响夹具，交完整静态index/hunk、精确test名/argv/deps/副作用后总控审检查门；Bootstrap和RateLimit既有套件覆盖激活零检查/无定时、manual、业务失败、安装/journal/退避，extensionUpdates核Panel/API两入口，不新增性能/框架/独立报告。唯一index候选、四环境隔离/清Git定位变量/复用依赖，planner8/jobs0/prereq[]/hooks0→build8→Panel模块及实际render3VM→指定单文件内外20秒串行。真实失败保首错停报定向裁定、不改生产求绿、不超时重试。终审后依现有版本槽/package/冻结docs/普通scopedGit/试行Release门累计交付，不拆metadata提交；版本预检后定，Latest483/118不提升。安装/Reload/正式UI/MCP及真实端仍后置。本节是当前活动范围，B33–37已完成条目不重开。

两仓为普通Windows原树，非Pi/managed/自制container，不套worktree/PR。

| 仓库 | 根及既有origin | 已push/fetch闭合master |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `fcb35736eb265b17b8fb48072bf011b4dd1d715e` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a` |

两仓实际HEAD=origin/master、index空已核；大量原mixed工作树保留，不能当已发候选。B32提交精确SE14M/SFTP2M，B33/B34各SE6M、B35为SE7M、B36为SE5M、B37为SE8M，无D/dist/包/报告/其它mixed。Git后纯发行状态登记仅工作树保留、不另stage/metadata Git；既有发布源码/固定candidate/原VSIX不被新状态文字替换。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a234b6-8ce7-7b00-8234-a15e8ea16ce8/local`，Sol/high，独占plan/README/协调终审。旧root01a231cb真实8压缩/post5峰300685自然接替，新root resolved/turn双match、continue、0压缩及完整背景实核后旧root明确release，无项目动作在途；priority只记录。唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a2330a-035f-7d81-99e4-39ccfb78a24f/local`，Terra/high，原两仓产品/API/MCP/UI/test/execution/index/scopedGit单写租约继续，现做B38；合法待审不因idle重派或唤醒。

旧执行01a23120真实10压缩/post5峰300042自然触发，SFTP Git完成、SE commit前停止所有写并释放，无在途；新执行真实resolved/turn Terra/high双match/continue、0压缩、完整背景回执与标题实核后，总控正式交权，未重放SFTP。原root此前6压缩/post5峰299645时双match/continue；后续接替以本节最新交权为准。旧root01a22fdc与旧执行rollout有引用/物理安全未证均原位，不归档/移动/删除；退休角色不唤醒、不新增角色。通用接续仅按caveman真实阈值。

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

## 527/127既有累计交付

B32原候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b32-index-42tued0n`，完整四例名/argv、构建与Panel VM、包身份/运行闭包/定向秘密及两仓Git、下载/客户端原证均在同根。SE527→69b168386766e34ca2030166a4b9408258fcd1e1，包3192742字节、SHA256 `add2d5663394eef9bd67d191a0f7a8487f74146182c5253128342bfad1e4018f`；[SFTP127](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.127)→d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a，包351430字节、SHA256 `161aec80525b785e9492c7b907842050f5e8ea30c20993b326628ea2c9c5833f`。两包各一次package，SE13门及305模块2入口、SFTP25语法/纯AST/闭包通过，非SFTP全测试。各一次create0、prerelease=true/latest=false/draft=false，两原VSIX+精确basename checksum资产；实际tag/下载逐bytes/CRC/身份及win32-x64客户端523/123、527/127均up_to_date/no downgrade通过。原输入比较SE1944全bytes同，SFTP188中版本2项bytes同/其它CRLF等价，非全部工作树一致。总控已亲审，不为接替重验。

完整原方案、四例名/静态夹具时序纠正、逐门字段、16selected/13非代次blob、两Release资产SHA与下载落点、git32原argv/cwd/out/err/exit及各只读/包装首错，在不可变SE `fcb35736eb265b17b8fb48072bf011b4dd1d715e` 本路径及execution、原Temp。历史归并不抹首错，不恢复测试或扩大现场。Latest权威仍SE483 `0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP118 `23cbf92918c7b63cf4674a4159c3f06120037e5d`；无具体提升许可不变。

## 保留的联合验收与版本事实

实际磁盘已装SE523/SFTP123各一次，未Reload；Host当前运行版本未重新发现，不能推断即523/123。523缺jsonc ./impl/format的单次真实MODULE_NOT_FOUND反证保；17A自包含ESM修复及真实parse/format/modify已纳524以后包，未替换已装目录，不称523可用。524/124至528/127均未安装。此前各包/试行发行原证按SE69b16838同路径及Temp原指针取，不重包/重装/追历史证明链。稳定simpleex-mcp仅核文件与resolveMcp导出，未握手。

B28–32之后保留的联合验收仍为本人安排安装、用户Developer: Reload Window后真实Panel按钮/布局、Host/API/MCP及延期竞态；另有上方现已批准的B38开发交付，不误称整轮只剩安装。本轮不代安装/Reload/关窗或启动另一副本。每目标版本最多安装一次、同版跳过、不force/不降级。将来UI仅专用安全根 `C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use。真实Worker/远端部署未授权，不以包和假端补为通过。原业务CLI/shim/Draft/Hub/科研自动Git/result_*保持退役，Q11宽泛guard结论撤回，S2后置，不恢复科研结果引擎。

## 继续有效的保护和检查边界

六原dirty dist绝不stage/overwrite/restore/delete：dist/cli/ExecutionContext.js、dist/cli/commands/result.js、dist/cli/errors.js、dist/features/Results/ResultParser.js、dist/features/factories/ResultsFactory.js、dist/mcp/Server.js。两仓所有mixed、Temp/candidate/junction/脚本/样本/日志/VSIX/SHA/reports/rollout/事故锁原位，不清理/移动。普通scoped Git仅已批准功能批，真实failure/remoteadvance/hook失败停报；不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook，不新metadata周期。

B1事故树Temp/g005-batch1-index-tkjqy9nc误启>=304jobs、303完成203过100败/overall1，完整childtree与WSL未知、BUILD_LOCK_UNSETTLED不解锁/重启/重试/追全仓。completedJobLatestSync20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验，workerPreparationPipeline唯一8项例外已用尽，不用等价新例绕过；B3 fake50001非性能不重跑，B9十个误备份保原Temp不再复制。

有新授权检查才按精确名/argv/依赖/副作用审→唯一index候选四环境隔离/清GIT定位变量/依赖复用。单Node/单文件内外20秒、同一时刻仅一Node/Python行为进程，超时停止不重试，不泛跑全测/WSL/新增性能。Python仅提取必要函数/import，自有.py保留，spawn<=10秒/windowsHide/status0，不长python-c/完整AgentScheduler import-exec/wait_for_plan_queue循环；Windows存活判断用可注入替身。SE必要build及Panel模块/实际render3VM门保留，复用未变有效证据。

未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、/root/autodl-tmp/zlk/MultiModal、原Agent/tmux/隧道、未保存final.md/Generic Untitled-1/Response to Reviewers.tex和默认API稿窗。

任何未来删除设计/执行仍须本人两页完整路径确认、真实节点/路径/固定类型/内容、安全根及直接父目录规范解析，cd核物理父目录后仅./直接子项；变化重审，链接/越界/机器状态拒绝。历史PLAN/owner/资源登记仅提示，不阻断已确认精确路径；旧真实执行器未知只查原请求、不重复发送、不PID扫描。专用.simple-sftp-staging/d-identity/{0,1}为可受控isolate后核状态并独立双页审的传输暂存，但不绕真实protectedPaths、锁/journal/代/路径/槽/非覆盖/直接父目录；兄弟锁/identity父/全staging/AgentWorker机器状态不成目标。当前没有任何真实删除授权。

产品继续保精确项目/分支/Worker/command/范围与真实cancel/error/unknown/partial，不以bool/token/回放替代原生人审；Q17退役deferred只保历史不删/调度，started仅本机发起、returned保真回执、unknown不重发；Q26 HEAD完整binding.failures只证源码绑定不证科研/完成/Git写。已证完成、范围勾选排除、已闭合MCP范围与退出租约不重复修，不新身份/指纹/冻结/缓存/回退/轮询框架。
