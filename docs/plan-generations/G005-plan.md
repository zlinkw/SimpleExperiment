# G005 B28–32 五批连续实施

> 用户2026-12-02明确：“开始，按这五批连续实施，每批检查通过并提交推送后继续下一批，不用逐批再问。”已批准B28–32全部10项及最后累计试行交付。B28先完整实现/静态交包，按集中检查、终审、普通scoped Git门闭合后直接下一批，不再问用户常规确认。安装/Reload/正式UI/MCP及真实Worker仍后续联合，G005未结案。

## 当前基线与唯一职责

两仓普通Windows原树，非Pi/managed/自制container，不走worktree/PR：

| 仓库 | 根与既有origin | 已push/fetch闭合master |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `978ca2059e2dbd356f1f82916a9f6720a91b543e` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `aef5106545457b85607acd298ff71a9f8d3c0d9c` |

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a231cb-3b80-79d2-bc13-340f01ab2566/local`，Sol/high，独占plan/README、协调/终审；唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23120-a8a4-73a0-b59f-38c51621088f/local`，Terra/high，原两仓产品/API/MCP/UI/test、execution及串行scopedGit单写租约继续。双方resolved/实际turn已核match/continue，priority只记不改。旧root01a22fdc实核9压缩/post5峰301542自然触发，新root0压缩资格/完整背景/真实标题通过后正式release；旧turn已completed，当前rollout7处物理引用使其原位保留，不归档/移动/删除。前执行01a22f9d/01a22caa/01a22b44及旧总控退役不唤醒，接续唯一遵caveman，不扩授权/新增角色。

同id ACTIVE hourly跟随现总控，以本文阶段/指针为准；一次紧凑检查，active不打断、合法待审/在途未知不唤醒或重放。完整派单成功、总控仅等交包时角色空闲，不循环wait/poll/索ACK。本文cap18000、90%=16200前全文语义归并，阈值非目标长度；execution cap12000/10800由执行独占。记录随功能批，不另报告/备份/metadata Git/指纹证明系统。

## 保留验收、版本与原证

B1–24及17A退出活动实施清单；规定范围通过不等于全仓或现场验收。完整已决方案、各批SHA、真实首错/返修/argv/cwd/out/err/exit、原候选与禁例保存在不可变SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 的本路径及execution；该快照含B24 Git前全部当前细节。更早完整详案在 `4edd31cc1263a0ebe187f79a6eecae51e6f2ee26`、B20 `3a24c2dda0dcd30f698f222f09ccebedcfed8a09`、B15 `3a0c410d107780ce4295f543ba8190e5e5ec7e80`、`d6150648aedd4d361e09e63a452174dd4016ab56` 同路径。只按需要取回，不重建旧证明链/重跑未变证据，原Temp/事故锁原位。

**实际已装SE523/SFTP123各一次，未Reload。** 523缺jsonc ./impl/format的单次MODULE_NOT_FOUND反证保；17A自包含ESM与真实parse/format/modify已纳524/525，安装目录未替换，不能凭旧闭包称523可用。稳定simpleex-mcp仅核文件/resolveMcp导出，未执行握手；旧businessCLI/shim/Draft/Hub/科研自动Git不恢复，旧shim ENOENT误判撤回，不改shim/重装。

524/124、525/125各一次package/普通Git/试行Release真实tag、资产、下载CRC及实际客户端已审，均未安装。完整版本身份/失败/比较/Git与发行细节在不可变SE978ca205本路径/execution和原Temp：524 `g005-b20-index-huxyoyhx`，525 `g005-b22-index-gtfhrizc`（delivery-*，下载delivery-release-read-tdfa08kf）。525 SE4edd31cc/SFTPab40de3原包原位；两次CRLF/LF过严比较先停报→按Windows等价续核，真实404/gh1及首错/fix原证不改，不重包重测。各create0/prereleasetrue/latestfalse/draftfalse、精确两资产；实际win32-x64 ReleaseClient以523/123及525/125输入up_to_date/no downgrade，不证明宿主。

权威Latest仍SE483=`0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP118=`23cbf92918c7b63cf4674a4159c3f06120037e5d`，无具体版本提升许可。源码/包/发行/安装/宿主验收/Worker部署分别报告；**安装、用户Reload后专用安全实例的真实Panel按钮布局/Host/MCP及延期现场竞态继续保留，整代未结案。** 不催/代Reload，真实端未授权/未验、远端未更新。

## 已闭合的最近功能与必要失败事实

| 批次/原证根（Temp=C:/Users/ZLK/AppData/Local/Temp） | 已完成事实与保留首错 |
| --- | --- |
| B21 `g005-b21-index-hi6ti2c5` | 下载同来源/取消等待后零spawn，释放仍需无unknown/活动资源；saved6过/tar首3过1败CRLF锚exit1→仅败fix1过，10不同例最终过；Node0/spec汇总COUNT_UNCONFIRMED1分开保，CRLF等价核后两仓Git闭合 |
| B22 `g005-b22-index-gtfhrizc` | 原生@window/%pane贯通，正确attach/stop不变；22不同例/build8/Panel模块+render3VM过。test08首0/1 exit1旧fixture误期待query隐式日志，用户允许同例保Runtime/协议2身份/无隐式HTTP，fix1无pattern但唯一该例，按实际范围接受、原json不改；SE4e71cf27闭合 |
| B23 `g005-b23-index-8hldkevb` | 10不同例/build8/Panel VM最终过，SE6565b990精确14项Git闭合。B缺mcpInvocation→fix1缺captureProjectContext→fix2过；旧root误读mixed夹具；C新例缺合法声明首败→仅败fix1过。未引号upstream ParserError1/no-spawn及root误前缀ENOENT1保原证 |
| B24 `g005-b24-index-h7ad51qn` | profile/精确ID/同目标/上传身份完整，syntax3及SFTP4/SE1例通过、复用B23 build，无行为首败；junction-se Path is null/exit1→同根fix1，原index行号写前断言1保。假端不证真实宿主 |

B24 SFTP63bf56399763d101226a784ce4c77965ba72bf02精确3项、SE312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692精确4M，普通Git全0/HEAD=origin/master/空index终审闭合。SE1940原bytes同/SFTP187仅CRLF等价、mixed保；完整比较关系与git24原证细节在不可变SE978ca205本路径、原Temp，均未删搬。

Q17退役deferred仅历史、不删/复活/调度：DistributedPlanQueue1807–1829/legacy20354–55已证，原stopAll枚举PLAN名不证明可清，派单已校正、旧测试未改未选。stop批沿batch.current/assertStopBatch与beforeRename最后异步复读核权限/取消，实际stop/窗口close回调消费、parallel结算，started只证本机发起、returned保真回执、unknown不重发。Q26精确登记root+planId/完整binding.failures，Panel原8项和余数展示不改，只证源码不科研判断/Git写。

上述归并前完整B1–24/17A、B11–20各首错/返修、总控误读/写前断言/只读失败及SHA保不可变SE978ca205本路径/execution与原Temp/聊天；归并不覆写旧证，不因当前通过抹首错。B1事故与禁止复验边界仍见下方，真实模块失败/现场未验仍保。

## 当前B28续查与已闭合B27

**10项已由总控源码交叉核实；用户已批准B28–32连续实施，B28限定7例集中检查及最终输入终审通过，当前放两仓普通scoped Git，未闭合前不进B29。** 主事实HEAD SE978ca205/SFTPaef5106；实际两仓HEAD=本地origin/master/空index再次核符，未新查远端。按Panel/命令/API/MCP母集，沿配置/Worker/目标、PLAN/分支、任务派发查询停止召回重试转移、Agent/TensorBoard、文件浏览传输清理、权限/长操作/operation/schema核必要producer→consumer。入口计数不证行为覆盖；同根因归一，不拆字段/动作/重名方式凑数，历史已修/退役入口/科研判断/理论加固不计。

| 编号/类型 | 正常可达触发及HEAD源码 | 最小完整修法/边界 |
| --- | --- | --- |
| R28-1 缺陷，精确产物ID误选 | Artifacts.ts86发jobID:完整路径，121–135 exact消失仍endsWith；同声明目录存在另一后缀相同文件，inspect可能返回它 | 已发精确ID只精确匹配，缺失可见；保显式旧名称兼容 |
| R28-2 缺陷，未派任务阻断列表 | legacy4265–4320→Experiments975–1024保无Worker/command的local_intent；Artifacts53–63全部子项要求Worker，使已派文件也不能列 | 只排明确未派任务；真实已派缺身份/未知/失败保真，优先原数组/任务状态，不加通用partial框架 |
| R28-3 能力缺口，分支大文件MCP无法导出 | ToolCatalog63→legacy4131/2644–2740；>4MiB转下载但2702拒apiRead，Panel可确认流式下载，管理root SFTP工具不能替代分支 | 明确branch_artifact_download，复用注册根、workflow/Worker/command/范围、SSH绑定、原生确认/流式/非覆盖；read保4MiB，取消/错误/真实下载路径如实回包 |
| R28-4 缺陷，MCP拦已支持profile字段 | ToolCatalog225–232 server_save additionalPropertiesfalse漏enabled及sshConfigHost/sshConfigAlias；SFTP6078–6115/6802–6845保存支持、公开可列disabled却不能MCP重启用 | 输入schema/结果/docs及必要目标消费者贯通真实profile；字段合计一项，原ID优先、setActive禁停用保，不新存储/猜选 |
| R28-5 缺陷，归档实际结果丢失 | legacy9130–9144三case await后break；原方法24316–24404/34766回source/destination/action；ProjectOperations28转null/succeeded，与ToolResults110/246–251对象结果冲突 | 三动作计一项；mixed已存在return await修订，复用精确hunk不重复实施/整stage；Host→Gateway→operation_get保真实结果、确认/取消/权限/非覆盖 |
| R28-6 缺陷，独立文件上传丢Worker ID | SFTP uploadFiles3401–3410 origin只有连接，原options.server.id仍在；API包装6576–6580已保targets.id。McpHost371–392同连接两Worker无法唯一取消/对账 | 直接upload.files producer贯通已有ID，保无ID调用/unknown/退出证明/不重发。B24修workspace后漏的另一直接入口，本清单仅计一项，不否认API正确 |
| R28-7 缺陷，Worker空日志混本机文件 | Experiments525/598/608 full→1693–1716，远端空后读本机同logPath并作为recentLogs无来源；legacy4936–4966合法空为logs[]；experiment_log1870–1876已保Worker来源 | Worker保持远端空/错误/来源事实；仅本地任务读本地，核raw.runtimeLog原来源，复用原路径不加缓存/探测 |
| R28-8 缺陷，空目录树误判未知 | Artifacts70–85递归inventory无文件后要求tree_state根emptytrue；SFTP1860–1926仅看根首项，只有空子目录时false并报ARTIFACT_QUERY_UNVERIFIED | 给声明范围完整空树明确证据；不能空files直接成功，排除/链接/不可读/缺失/不完整仍可见；mcpNativeLifecycle163–164根空与非空未知断言保 |
| R28-9 缺陷，server_list造在线本机 | Servers3–38零Worker/GPU/server.testAll rows时凭插件status对象补local online；legacy4369–4375/5704–5735证非Worker在线证据，GPU缓存亦不能证在线 | 只真实配置Worker成行、零配置空列表；未知/离线与GPU缓存分开，不新增探活或固定端点 |
| R28-10 缺陷，上传批内重名覆盖 | SFTP3457–3471 basename/remoteName/附加runtime_manifest均未校重；scope5030–5049仅去重；tar-writer9–31保重名entry，extension8126–8285/8290解包exit0后成功返回 | 发起任何远端写入前按实际规范远端路径核完整批，列源/目标冲突并拒整个冲突批；保合法映射/Linux大小写/原覆盖确认，不静默取首末/改名；manifest冲突同根因 |

总控亲读上述HEAD链：SE Artifacts/Experiments/Servers/ToolCatalog同HEAD；归档三case为未发mixed修订；SFTP相关方法同HEAD。上传checksum证字节完整性不能代替目标唯一性，tar退出0后确实回成功。10项均为源码可达结论，未运行行为/shell/find/tar/Host/API/MCP/SSH/Worker，不称已现场复现或真实数据丢失，也不声称全仓无其他问题。

**用户2026-12-02已批准以下五个完整功能批连续实施，不逐批再问。** 先完整实现及受影响消费者→集中必要检查→终审→普通scoped Git闭合，再下一批。不按helper/文件/用例切批，不重复局部备份/测试/提交。

| 已批准批次/功能终点 | 完整实施与必要检查方向（当前未执行） |
| --- | --- |
| B28 上传映射与身份可信，R10/6 | 字符串/remoteName/生成manifest整批校重、直接入口原ID贯通。内存fs/传输fake覆盖冲突零远端发起、合法映射/大小写、direct→ledger/list→SE同连接取消/对账，无ID仍unknown |
| B29 产物列表与精确读取，R1/2/8 | 精确ID不替代、已派/未派混合列表、空树完整证据；真实query/Gateway及inventory/tree假端覆盖文件变更、local_intent、空根/空子树/未知/链接/不可读，保已派错误和原schema |
| B30 状态、日志与回执保真，R7/9/5 | Worker日志不混本机、零配置不造Worker、三归档原回包贯通；full/log空及错误/本地日志、零/有Worker/缓存、实际Host switch→Operation→SDK schema及取消/失败，复用mixed归档hunk |
| B31 MCP完整profile管理，R4 | enabled/SSH alias输入/回读/docs与实际保存/列表/目标解析齐；SDK→Gateway→SFTP handler内存fake核停用/重启用/其他profile保留、别名/host/ID优先，停用仍禁setActive |
| B32 分支产物流式导出与累计交付，R3 | 明确下载入口及catalog/LONG/operation/schema/docs贯通，保小文件read；精确根/任务/Worker/范围、人审、取消/权限变化/已有目标/内容变化/实际下载结果。流fake或隔离Temp有界样本，不真SSH。最后才预检版本槽、各包一次、身份/闭包/定向秘密→scoped Git→试行Release真实源核；不装/Reload/改Latest |

B28终审通过：唯一候选`C:/Users/ZLK/AppData/Local/Temp/g005-b28-index-9lq272ca`，A b24ProfilesAndTargets5例、B uploadFilesLedger1例、C原精确同名Worker1例，共7不同例全exit0/fail-cancel-skip0/no timeout、无行为首败。总控亲读test-{a,b,c}原argv/cwd/out/err/exit及se-checkout/sftp-checkout、junction-{se,sftp}原证；首次误用checkout-se文件名前缀只读ENOENT1后按实际名补读，原错保。无SE生产变更，复用B27 build8/Panel模块/render三VM；假端不证真实跨插件/Host/SSH。input-compare核SE1943原bytes同/SFTP188仅CRLF等价，无其他差异，三docs工作树/index/候选原bytes同；总控另直接核7selected相同关系、cached diff-check0。SFTP精确3M（extension77049c0/readme4f828f0/b24test47b21b3），SE精确4M（三docs及测试fd949898），非docs冻结；只三docs可取最新并同步原候选，不重测/重build/新候选/版本/包。现放Git前再核scope/blob/候选和实际master/upstream/origin/远端基线；Git失败或remoteadvance停报，真实闭合终审后直接B29。

每批先交精确index/选择性hunk、业务映射及实际单文件正向完整名/argv/依赖/副作用，静态审后才放唯一候选；不预称测试通过。SE生产变更按原planner八compile/jobs0/prereq[]/hooks0→build→Panel模块/真实render三VM；SFTP必要语法/闭包，单Node内外20秒串行，复用有效证据/不复禁例/不加性能项。共享接口受影响消费者集中回归；安装/Reload/正式UI/MCP及Worker仍按下方独立边界。

撤回不计：branch_file_read HEAD已有offset/version；uploadFiles无参无选择器因readme88明示API/编排用途不算缺口；project.create要UI打开重授权。旧result_*/results.list/CLI/Draft/Hub/科研分析不恢复。只读错误/撤回保execution：PowerShell通配exit123/2补读，精确替换转义断言1/中文引号SyntaxError未写；总控截断均补必要区间，不冒充完整。前计划曾17093越90%阈同轮归并15804；本轮第一版拟稿16851被写前断言拒绝，无文件写，随后精简后再写。无产品/test/index/测试/build/候选/Git/包/发行或真实端动作。上述仅为只读阶段事实；最新开始授权已取代待决定。原执行单写租约继续，当前B28完整静态交包，后批依前批闭合自动放行，不索ACK/循环唤醒。

**B27 S3、526/126包、两仓Git与试行发行终审闭合，未安装。** 单Provider构造/注册、错误交Bootstrap，保两独立更新命令及API/commands/listeners/onboarding/dispose/公开legacy。原候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b27-index-6vjggf05`；build八门/Panel模块/render三VM/4不同例全0，无行为首败；build run `se/simple_cluster/reports/test-workflow/2026-12-01T15-17-01-936Z-26116-build/run.json`。假端不证Host/UI/MCP。

各一次package，SE13门全0/no timeout/treeconfirmed/jobs[]/passed，run `se/simple_cluster/reports/test-workflow/2026-12-01T15-28-33-371Z-34396-package/run.json`，真实JSONC/305module2entry闭包；SFTP25语法/AST/闭包。身份/CRC/平台/engine/main/bin/运行字节/定向秘密检查通过，不证任意秘密。SE1943原bytes同；SFTP188为2bytes/186CRLF等价、无差异缺失；12selected原bytes同，mixed/六dist未纳，包后只同步docs不重包。

| 固定原包、Release与提交 | VSIX字节/SHA256；basename checksum身份 |
| --- | --- |
| 同根se/simple-experiment-0.5.526.vsix；[SE526](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.526)→978ca2059e2dbd356f1f82916a9f6720a91b543e | 3192026；`01bb8e66c10bac6f1959ef9db9a481434baca253213cd9aba804d07b5a4e5c89`；checksum97字节/SHA `43a7ed0a47ca8d090c9f58eb0ee2e89346d9f1934a8618e22737d97e382f4f56` |
| 同根sftp/simple-sftp-0.2.126.vsix；[SFTP126](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.126)→aef5106545457b85607acd298ff71a9f8d3c0d9c | 350965；`001d5eaca35509daa7c753ef669a292156b5a6bca6927d35b482f55f88057713`；checksum91字节/SHA `7a461060b334651b0df8e8467c5e4d7d89c2b0c65c332bca26216457d0aef75c` |

先SFTP仅package/lock2M、后SE三docs/package/lock/runtime/S3三TS/新测试9M+1A，普通commit/push/fetch全0、HEAD=origin/master/空index；git27-{sftp,se}-01至16（09比较）保原argv/out/err/exit，精确scope/blob/候选相同。各create0显式精确target/prerelease/latestfalse，API draftfalse/prereleasetrue/恰原VSIX+checksum；真实tag精确提交，下载delivery-release-read-j2_xpq6l/{sftp,se}与原件逐字节同、CRC/身份过。Latest/权威tag仍483/118，实际win32-x64 ReleaseClient以523/123及526/126输入均up_to_date/no downgrade/exit0。原delivery-release-*全保，总控亲读及直接核字节/CRC。

首错保留：SFTP126首TLS timeout/gh1→限定一次404/gh1；写前SE526 unexpected EOF/gh1停门→唯一同源fix1真实404/gh1。404的gh1与包装Python0分开。总控误VM根/slots元数据作命令读.out两次ENOENT1后补读；执行rg/路径exit123/2、误SE package-vsix.js exit1后读package-vsce.js，原证均保execution/原Temp/聊天。完整归并前包/Git/首错记录在不可变SE978ca205本路径/execution；发行后事实在原Temp/聊天，不称提交含后续发行。旧证未搬删，未重测/包/装；526/126未装、现场未验。

### B26已闭合及必要原证

Q24遍历错误在传输/成功基线前可见；Q23真实find失败与合法空分开；Q14三写入口/路径/双端消费者刷新齐，memoryOnly保；Q16人工长调用不静默截断，普通查询15s/MCP原0保。无新探活/重试/身份/缓存。完整方案/原门/首错见不可变SEd7398f46、SE978ca205本路径与execution。

候选 `Temp/g005-b26-index-1mmp5emw` build8/Panel VM通过，A2/C3及B仅一例fix1最终6不同例过。B首缺Buffer0/1 exit1、总控静态漏识，原错保；仅同例一行sandbox.Buffer=Buffer、不改共享helper/生产/断言/超时，A/build/VM未重跑。SE1942原bytes同/SFTP188为1bytes+187CRLF等价、selected7/4核过，mixed保。静态rg通配/ENOBUFS1亦保execution。

SFTPe969f33d6f5ea591cc4400e422d3b47866294262精确4项、SEd7398f4671979102797c4697259e6dd905597b16精确7项普通Git全0/HEAD=origin/master/空index终审闭合，原git26-*及比较原证保同根。无D/dist/包/报告/无关mixed；真实shell/find/SSH/跨插件宿主未验。

### B25已闭合及必要原证

Q19完整scope表/错误可见、Q22本机key/保存/SSH/relay/恢复投影、Q25远端精确大小写消费者齐；静态漏writeWorkspace key已补，非行为首败，scope前原确认/marker仍保。Temp/g005-b25-index-6g47vvf5的build8/Panel VM/21例全0，无行为首败；SE1941原bytes/SFTP187换行等价、selected8/6核过，mixed保。SFTP2537feb/SE590da6ab普通Git全0终审闭合；完整SHA/方案/首错及git25原证见不可变SE590da6ab/SE978ca205同路径与原Temp，真实SSH/key/宿主未验。

### 先前批准批次已完成

B23 Q15/Q17/Q26、B24 Q18/Q21/Q20/Q13、B25 Q19/Q22/Q25、B26 Q24/Q23/Q14/Q16、B27 S3与526/126试行已闭合，完整细目/首错/提交/检查见上方及不可变SE978ca205同路径/execution、原Temp。S3单Provider机制已交付，S2退役闭包仍后置，不再恢复旧重复构造、科研/Hub入口或删支持入口。

当前资格实核：总控Sol/high resolved/turn均match、3次压缩/continue；执行Terra/high两处match、7次压缩/post5峰299967/continue，priority只记不改。正常节点按caveman实值，自然触发才同角色安全交班，不提前接替或新增角色。

本次总控从格式化输出提取边界失败使完整补丁不匹配，apply_patch拒绝无文件写；随后边界断言拒写，已改直接UTF8 JSON取原文。保真实只读错误，未碰产品/index。

## 全批次门禁与保护

**实施/检查/Git。** 总控独占plan/README，执行独占产品/execution；不新执行/审核代理。完整批次一次交实际index/选择性hunk、面板→Host/API/MCP映射、错误/未验、精确单文件正向完整测试名/逐argv/依赖与读写/子进程副作用。审核后只建该批一次精确候选，隔离APPDATA/LOCALAPPDATA/TEMP/TMP、清Git定位变量、复用依赖；实际planner compile8/jobs0/prereq[]/hooks zero后SE build及Panel模块和真实render3脚本VM。SFTP按实际变化选择必要语法/闭包，不盲跑npm build。

Node/Python同一时刻单进程，单文件`node --test --test-force-exit --test-timeout 20000`，外层20秒，超时立即停报不重试；原argv/输出/退出/首错保留，不0选中冒充通过。Python只抽必要函数/import，写自有Temp脚本保留，spawn<=10s/windowsHide/status0，不python -c长脚本、不完整import/exec Agent/Scheduler，Windows存活判断用fake。不新增性能/规模阈值、WSL或隐式全测；复用有效证据，只有新修改/真实失败/具体未解问题才定向补验，不削断言/调超时/为求绿改生产。

检查通过交实际结果和候选/index一致性后，总控放行普通scoped非交互commit→push origin master→fetch、HEAD=origin/master才闭合。先核master/upstream/既有正确origin/真实远端基线，暂存仅本批，无dist/删除/无关mixed/生成报告；任何真实Git失败或远端前进停报，不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook。无独立metadata周期、额外HEAD备份或历史证明审计。

**现场与禁例。** 六原dirty dist不stage/overwrite/restore/delete：`dist/cli/ExecutionContext.js`、`dist/cli/commands/result.js`、`dist/cli/errors.js`、`dist/features/Results/ResultParser.js`、`dist/features/factories/ResultsFactory.js`、`dist/mcp/Server.js`。两仓全部mixed、Temp/候选/junction/日志/VSIX/SHA/脚本样本/rollout及事故锁原位保留，不额外删除/搬移。

B1事故树`Temp/g005-batch1-index-tkjqy9nc`误启>=304jobs，303完成203过100败、整体exit1，完整childtree和WSL未知，BUILD_LOCK_UNSETTLED不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一8项例外已8/8用尽，不用等价新例绕过。B3单fake50001误选不纳验收/不重跑。B9误建10个方法HEAD/工作文本留Temp原位，不再复制。失败/误跑/未知见execution及原日志，不因归并隐瞒。

**真实端禁项。** 未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研运行/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件和默认API窗口。后续真实UI仅专用安全根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use，不代Reload/关用户窗或装另一副本。

**删除设计。** confirmed_paths本人在两页完整路径确认，真实节点/路径/固定类型/内容、安全根与直接父目录规范解析、cd并核物理父目录后仅`./直接子项`；目标实际变化重审，链接/越界/机器状态拒绝。历史PLAN/任务/归属/资源登记仅提示，不能阻断用户已确认精确路径；实际旧清理执行器未证明退出不重复发送，unknown只查原请求，不按PID/句柄扫描。P1分类裁定仍保：专用`.simple-sftp-staging/d-identity/{0,1}`为传输暂存，非一概机器状态；可受控isolate后核状态并独立双页删除，但不绕真实protectedPaths。锁内journal/代/路径、槽锁、非覆盖、直接父目录保护保留，兄弟锁/identity父目录/全staging根/Agent和Worker控制状态不成目标。实际配置重叠仍拒绝，不能借移动规避保护；本轮没有任何真实删除授权。

**产品边界。** 每批以真实面板动作与可读信息为母集，补齐Host/API/Gateway/catalog/schema/result和必要文档，同项目/分支/Worker/command/范围与cancel/error/unknown/partial语义；原生人审不由bool/token/回放替代。MCP同能力是完成条件，不只补catalog。SSH binding缺真实producer、跨Worker runKey缺支持消费者、非LONG task_dispatch无已证观察缺口均撤出，不凭假设复活；旧CLI/Draft/Hub/科研Git自动链保持退役，旧科研解析/收集死代码不当活跃故障。已发完成事实、范围勾选排除、B9范围MCP、空SSH用户及B10退出结算/remoteTar租约不重复修。
