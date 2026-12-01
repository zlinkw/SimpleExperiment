# G005 第27批启动收缩、累计交付与保留正式验收

> 用户2026-12-01最新“开始”已批准Q13–Q26十四项及S3按B23–27连续实施。先补支持功能，再贯通现有ID，最后有依据收缩，不加兜底/通用身份框架/指纹/冻结/轮询。B1–26及17A规定检查/普通scopedGit闭合；B27 S3/build八门/Panel VM/4例与526/126各一次package及实际包终审通过，原TLS/EOF及限定续核404保留。现放SE10项/SFTP2项普通scoped Git，闭合终审后再放试行Release。安装/Reload/正式UI/MCP后续联合，整代未结案。

## 当前基线与唯一职责

两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 根与既有origin | 已push/fetch闭合master |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `d7398f4671979102797c4697259e6dd905597b16` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `e969f33d6f5ea591cc4400e422d3b47866294262` |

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

## 剩余批准范围与当前B27门

原入口母集已含SE99字面按钮分发/37贡献命令（含Bootstrap两更新）与SFTP11公开/2内部命令及树/快捷按钮；计数只证入口，不冒充行为。B23–26完成项退出活动实施范围，仅剩B27 S3及累计交付；正式安装/Reload/UI/MCP仍保留联合阶段。

**B27 S3与526/126实际包终审通过，现放两仓精确scoped Git。** 原唯一执行两仓产品/测试/execution及串行scopedGit租约继续；总控只plan/README/终审。同一Provider自动构造/注册一次，构造、模块或注册原错交既有Bootstrap呈现，独立两更新命令保留。API/commands/listeners/onboarding/成功后置启动/dispose及公开legacy入口保留，不批量删工厂或旧入口，不新生命周期框架/重试/计时器/开关。总控已亲读实际三TS/新JS及ProviderCommands/ExtensionContext、原两消费者例，冻结四产品/测试blob不变。

唯一候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b27-index-6vjggf05` 两仓checkout/junction0，四环境隔离/清Git定位变量；SE planner compile8/jobs0/prereq[]/hooks zero、真实build0，run `se/simple_cluster/reports/test-workflow/2026-12-01T15-17-01-936Z-26116-build/run.json` 八门exit0/no timeout/treeconfirmed/passed、jobs[]/overall passed；Panel模块和真实render三段script VM0。A单次启动2例、B原AI授权命令/焦点刷新2例，4不同例均exit0/fail-cancel-skip0/外层未超时，无行为首败。TS/VM假VSCode/Provider/Updater/timer，不是真实Host/UI/MCP。总控亲读原argv/cwd/out/err/exit、实际run/VM脚本与input-compare；SE1943常规非dist输入及selected7候选/index原bytes同，三docs中execution工作树仅CRLF等价；SFTP188仅CRLF→LF等价、无其他差异/缺失，index空，mixed差异保。总控误从候选根读VM脚本ENOENT1后在se子目录补读，原工具证保，不影响产品或通过结果。

B27预检与原错：初SE526 Release404/gh1，SFTP126首TLS timeout/gh1→限定一次续核404/gh1。写前两仓master/upstream/既有origin/HEAD/tracking/真实远端基线及目标本地/远端tag核符，SE Release首unexpected EOF/gh1停报无版本/包写→总控准同源唯一fix1真实404/gh1，SFTP同门亦404，包/checksum/writing槽当时不存在；包装Python0与gh1分开。总控亲读原delivery-pre-*，原错误及修复记录保原候选根。只读rg/路径exit123/2、误读SE package-vsix.js exit1后正确package-vsce.js补读保execution；本轮总控把slots元数据误当命令三件读.out报ENOENT1，随后按JSON类型补读，未改产品。

两仓版本package/lock根与packages[空串]及SE CURRENT_RUNTIME_VERSION仅同步526/126，其他配置不变。原候选各一次npm.cmd run package全0/no timeout，SE planner实际8compile+2post+3assemble/jobs0/prereq[]/hooks zero，run `se/simple_cluster/reports/test-workflow/2026-12-01T15-28-33-371Z-34396-package/run.json` 十三门均exit0/treeconfirmed/passed、jobs[]/overall passed；gate12 ZIP内容政策零leak/missing/readme违规，gate13真实JSONC与305本地module/2entry闭包通过。SFTP仅verify-runtime+package-vsix，25文件语法/纯AST/闭包过，未跑npm build。

固定原包在同根se/simple-experiment-0.5.526.vsix（3192026字节，SHA256 `01bb8e66c10bac6f1959ef9db9a481434baca253213cd9aba804d07b5a4e5c89`）及sftp/simple-sftp-0.2.126.vsix（350965字节，SHA256 `001d5eaca35509daa7c753ef669a292156b5a6bca6927d35b482f55f88057713`），各UTF8精确basename .sha256。实际ZIP CRC/371与28无重名、simple-local身份、universal兼容Windows、engine/Bootstrap或extension入口及simpleex-mcp、运行字节/JSONC vendor/runtime版本与Python内容、SFTP白名单一致，定向秘密模式0命中不称任意秘密证明。总控亲读原package/identity命令结果、脚本与gate原文，直接核包SHA/CRC/manifest及12selected候选/index字节和blob。delivery-input-compare核SE1943原bytes同，SFTP188为2原bytes/186仅CRLF等价、无差异缺失；选中12均原bytes同，execution工作树仅换行等价，mixed/六dist不纳。包后只同步docs，不重包/重测，真实Host/UI/MCP未验。

当前Git门：仅SE三docs、package/lock、RuntimeManifest、三S3 TS及新启动测试共10项，SFTP仅package/lock2项；冻结非docs blob，root写完后取最新三docs同步候选/index。写前核原两仓master/upstream/origin/真实远端基线及cached diff-check，先SFTP后SE各一次普通commit→push origin master→fetch→实际HEAD=origin/master与空index，原argv/out/err/exit保git27-*。失败/远端前进/hook错误停，不冲突处理；无D/dist/包/报告/无关mixed。完成交闭合原证总控审，当前不放Release/install/Reload/真实端。

**累计交付顺序仍属于同一B27功能批，不拆metadata或S3提前Git周期。** 可先只读核两仓package/lock/runtime当前版本、真实更新源/origin/平台/既有tag与同名Release资产占用，提出各新patch与准确路径，不改版本/资产。静态审→原候选S3必要检查与planner compile8/jobs0/prereq[]/hooks0/build/Panel模块+render3 VM→总控审→经预检选新patch并同步package/lock/runtime→同一候选package及必要VSIX身份/平台/依赖闭包/秘密排除→总控审→两仓普通scoped Git闭合→总控审→既有GitHub源试行Release→真实tag/提交/资产名/大小/SHA/下载CRC与实际更新客户端不降级验证。每个目标版本一次package，不覆盖旧tag/资产，不先写版本凑交付；真实失败保原证停报，必要返修另裁定。B23–26已测源码证据复用，不全仓审计/独立包后冒烟；SFTP累计变化需新包不可漏。试行必须prerelease=true/latest=false/draft=false，权威Latest483/118不提升，实际已装仍523/123未Reload，安装及真实UI/MCP不在本门。

### B26已闭合及必要原证

Q24 walkLocalFiles透传readdir原错，全量/保存增量在传输及成功基线前退出，保ignore/嵌套Git/合法空；Q23单次SSH先捕获find输出保失败stderr/exit，成功才原sort，空目录仍[]；Q14三写入口纳既有mutation前后失效/刷新，expectedDownloadScope.paths及local/source/destination/server消费者贯通，memoryOnly/无范围全失效保；Q16真实人工长业务白名单沿原无静默截断策略，状态/配置/列表15s及MCP mcp.call原0保。无新探活/重试/身份/缓存。静态rg通配exit123、默认缓冲ENOBUFS1后16MiB语法0保execution，非行为首败。

唯一候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b26-index-1mmp5emw`：checkout/junction实核0，planner compile8/jobs0/prereq[]/hooks zero；真实build run `se/simple_cluster/reports/test-workflow/2026-12-01T14-51-01-829Z-32948-build/run.json` 八门exit0/no timeout/treeconfirmed/passed、jobs[]/overall passed，Panel模块/render3 VM过。A2/2过；B原manifest精确一例缺Node Buffer，0/1 exit1/no timeout，实际isSafeRemoteManagedPath→旧VM夹具，原test-b保，总控静态漏识已承认。仅该同例一行sandbox.Buffer=Buffer、不改共享helper/生产/断言/名/选择，test-b-fix1 1/1 exit0后C3/3 exit0；6不同例最终覆盖，无timeout/cancel/skip，非首轮全绿，A/build/VM未重跑。总控亲读原argv/cwd/out/err/exit、实际候选fixture/修订hunk、build/run与VM脚本。输入SE1942原bytes同；SFTP188为修订测试1 bytes同/187仅CRLF→LF等价，selected7/4直接核同契约、无缺失/其他差异，mixed工作树差异保。

SFTP `e969f33d6f5ea591cc4400e422d3b47866294262` 精确3M+1A，SE `d7398f4671979102797c4697259e6dd905597b16` 精确6M+1A，先SFTP后SE各一次普通commit/push origin master/fetch全0、实际HEAD=origin/master/空index。总控亲读同根git26-{sftp,se}-01-branch至17-commit-scope原argv/out/err/exit、10-candidate及git26-docs-compare，另核现HEAD/scope；写前master/upstream/origin/ls-remote旧基线正确，冻结blob不变，无D/dist/包/报告/无关mixed。三docs候选/index原bytes同、plan/README工作树同、execution仅换行等价；Git后SHA随B27记录，不重测/重建。完整B26方案与原检查门可从不可变SEd7398f46同路径及execution取回，原证保留，真实shell/find/SSH/跨插件宿主未验。

### B25已闭合及必要原证

Q19 scope损坏可见/完整表保存不覆盖其他记录，Q22本机key沿profile/工作区保存/SSH/双端relay及原恢复投影，Q25远端大小写精确/memoryOnly及本机目的地冲突消费者齐。首静态writeWorkspace漏key已补同例假fs保存链，非行为首败；普通scope前确认/marker观察保留。候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b25-index-6g47vvf5` build8/Panel模块/render3VM及21不同例全0/no timeout/cancel/skip，无行为首败；SE1941原bytes同/SFTP187仅换行等价、selected8/6总控直接核过，mixed保。SFTP2537feb73b9f1462b4d0bea71499ce6cc5401dca精确6M、SE590da6abc6e4e9c87eb133b233ffd0d3357bc81f精确7M+1A普通commit/push/fetch全0，HEAD=origin/master/空index；总控亲读git25两仓01-branch至17-commit-scope、10-candidate/git25-docs-compare及现HEAD/scope，无D/dist/包/报告/无关mixed。完整B25方案/失败事实/原门在不可变SE590da6ab同路径和execution，原Temp/日志保留，真实SSH/key读取/跨插件宿主未验。

### E 最后做有依据的收缩

**S3 合并同一Provider的重复自动构造。** ServiceFactory取extension导出的legacy类，Activation失败后又new同类/legacy.activate，facade再legacy.activate。合并自动启动为一次明确构造/注册，原错误交既有Bootstrap业务错误呈现、独立更新保持；保命令/API/onboarding/监听/dispose及公开legacy入口，不批量删工厂。随B/C/D复用已有ID、入口一次目标解析、完整表读取、一处mutation分类/错误传播，减少重建和猜选。S2退役闭包后置，不为长度删保护或仍支持入口/测试。

### 已批准的连续五个完整功能批

| 批次 | 完整功能终点 | 必要有限检查方向 |
| --- | --- | --- |
| B23 已闭合 | Q15/Q17/Q26：业务能力及Host/API/MCP/docs | 10不同例/build8/Panel VM通过，SE6565b990普通Git闭合，完成细目退出活动范围 |
| B24 已闭合 | Q18/Q21/Q20/Q13：完整profile/目标/现有ID | SFTP4例/SE1例通过，SFTP63bf563/SE312f3cfd普通Git闭合，退出活动范围 |
| B25 已闭合 | Q19/Q22/Q25：范围、认证与精确路径可用 | build8/Panel VM/21例通过，SFTP2537feb/SE590da6ab普通Git闭合，完成细目退出活动范围 |
| B26 已闭合 | Q24/Q23/Q14/Q16：上传、浏览、刷新及人工长操作 | build8/Panel VM/6不同例最终过，首败保，SFTPe969f33/SEd7398f46普通Git闭合 |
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
