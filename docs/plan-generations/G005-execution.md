# G005 执行登记

上限12000字，10800前全文语义归并；计划见 [G005-plan](G005-plan.md)。Temp=C:/Users/ZLK/AppData/Local/Temp。前两批完整首错、日志、退出码与修复保存在不可变 SE 提交 53ac786f5f52f35a6504592d7a5a5636288161d9 的本登记；第3批完整实施历史及集中验证原文保存在不可变 SE 提交 0804a11513899832b7bc446a1c766f9f666bdb89 的本登记。更早原证 C:/Users/ZLK/.codex/archived_sessions/rollout-2026-11-27T11-58-25-01a21b27-8686-7f52-ab7c-6daebab180ec.jsonl，27456275字节，SHA256 30a33316425a8d8594577344dca4813f60fcb6a0a91c974dc1f8fc33b41a4e30；旧加密摘要不可读的缺口不补造。原证及其物理引用保留。

## 当前状态与边界

前三批已审核、普通提交并 push/fetch，两仓均确认 HEAD=origin/master。第1批 SE 5567146c、SFTP 5b3be4e；第2批 SE 53ac786f5f52f35a6504592d7a5a5636288161d9、SFTP c2b30906d7ecfd1e39b3dbc330c7070a3c8fa320；第3批 SE 0804a11513899832b7bc446a1c766f9f666bdb89、SFTP 2ebe608461df376b5ece690561d0b33f17bb75aa。唯一活动第4批，实际暂存包已获总控审核并批准集中候选验证；验证及首错修复见本节末，提交和推送待总控最终审核。总控维护计划及索引，执行者维护本登记；既有 mixed 差异与六项原 dirty dist 原位保护。试行发行、安装、用户重载及真实 UI/MCP 均未执行。禁止真实 Worker、SSH、GPU、传输、目标删除及 ref 操作。

事故树 Temp/g005-batch1-index-tkjqy9nc、未结算锁及全部日志保留；误跑全测含性能与 WSL 私有 tmux，完整子进程退出及间接副作用未知，不动锁、不重启 WSL。20ms queue clear 取消例、completedPlanWorkerMirror busy transfers、planJobDeleteRequeue 并发双击禁复验；workerPreparation 首轮超时后唯一获准8项复验已用。不改旧时限或性能阈值。前两批不因接替重测。第2批原 dirty 的 PulledTaskControl 差异归零且无事前字节备份，已由总控核准保当前行为。

前两批重点首错：cleanupTransferEntry 首测4通过1失败1取消、后续20004ms超时，因果未证；获准修后6/6，原日志 Temp/g005-cleanup-delegated-c4e76a6ec2d44b459b28e8ab04de5941/stdout.log。cleanupObserveBatch 未预读误跑 default-heap scale，不作验收。第1批构建类型错误、误跑及锁阻断原日志、其他首错和修复见上述不可变登记。

## 第3批验证及保留事实

唯一候选 Temp/g005-batch3-candidate-wzjek3ut，验证时与 index 一致。SE npm build 首次退出1，tsc 两处类型错误；修复后8门通过，产品缺原后台身份处理再修后重建通过，原日志 se-build.log、se-build-fix1.log、se-build-fix2.log；Panel 模块及3段真实渲染脚本 VM 通过。SE 28文件165例通过；SFTP 8文件受审范围62例及运行闭包通过。全部首错、修后日志在候选同级 test-logs 与 sftp-runtime-closure.log。SFTP npm build 含未授权全测，未运行；无真实端、删除或 ref 验证。

筛选偏差：SFTP nativeDeleteAuthorization 负向 pattern 未排除约定规模例，实际40例38过2败；被排除例只消费一个声明50001的假对象，没有真实大目录，不纳验收、不复跑，原日志 test-logs/sftp-08-nativeDeleteAuthorization.test.js.log。两失败按原语义修假控制根与原 SSH 绑定，仅正向精确复验2/2。SE hostOperationLease 首次候选遗漏两项导致0选中；加入已审差异后精确2/2。其他失败和修复均保留原日志，未发生新超时。

第3批贯通 confirmed_paths 原生双页、精确身份和首变更前全后台复核、受管执行器真实退出与主动文件查询、unknown 防重和用户主动续交；状态查询不自动启动下一删除。控制路径、直接父目录和节点/SSH 保护保留。Git 覆盖写入及代码上传核相关未决清理，登记与元数据使用严格短租约；分支全选只在冻结登记和各节点/worktree 主动复核后条件收尾。已发送操作不凭取消伪称停止。完成记录按既有规则裁清单；旧缺身份不猜。详细修复、原局部静态失败与最终真实检查以不可变第3批登记及原日志为准。

## 第4批实施

范围为科研结果/日志语义及插件 Git 自动化退役、TensorBoard 原生与自定义曲线解耦、默认面板和必要消费者。保留真实命令、PLAN 和声明产物、Worker、原始日志、普通文件及最新产物同步；保留分支登记创建、源码身份、精确 ref 收尾与合并后清理提示。历史文件与配置不清理。第5批 MCP 最终对齐及发行未提前实施。

复核发现旧 ResultCollectionHost 仍可从内部直接更新并发布科研总表；现阻止自动启动并让旧手动调用明确返回退役错误，新增纯内存假例。TensorBoard 不再因空或不存在的日志目录猜选其他目录或自动发现项目启动脚本；显式脚本继续支持，配置目录无效时可见报错且不关闭原服务或清除代理，原生与自定义曲线使用同一实际配置。补相应假例与配置说明。现仅修改源码和测试，行为未运行、未构建；原生远端功能仍未验证。一次 Python 单行编辑因引号触发 SyntaxError，未写入；随后以 UTF-8 方式完成。

完成状态待核工作者的刷新选择不再要求旧科研日志扫描完成；当前任务缺失、连接失败、时间未知或观察过期仍要求重查，补纯假例，未运行。

Worker 旧科研结果采集、旧结果摘要及日志语义诊断的显式入口改为清楚拒绝，能力声明不再称支持；普通任务观察及声明产物查询保留。对应假例未运行。

原 executionInventory 假例所在测试含179窗口规模场景，不纳本批执行或暂存；新增同一实际 HTTP 分支的少量 AST 抽取假例放入 scalarGenericCatalog fixture，保普通查询对照，未运行。

面板固定按钮沿用原默认集合，保留既有产物同步入口及已保存布局；本轮未做面板行为或渲染验证。

旧 Git 自动备份 hook 如已由用户装入仓库，退役入口不会删除或修改该历史文件；是否存在及其后续行为未查询，须在范围交审及交付时如实说明。

只读搜索曾因 Windows 未展开通配或误写源码路径退出123/1，未写入；后续按实际路径复核。局部 git diff --check 退出0，不代表行为通过。

当前项目任务产物新增按真实队列选择 Worker 和声明范围的文件列表；列表先读元数据，仅选中文件取内容身份，文本内存打开或经确认无覆盖下载。绑定项目、原 SSH、任务与声明，变化时停止；不读取科研语义。新增纯假端覆盖选择、确认和身份变化，未运行；需随完整范围审核。

旧摘要驱动的产物打开入口明确提示退役并指向普通任务文件；日志尾部保留可得原文。审核发现旧操作只保存 Worker/路径，没有原 SSH 与根身份，Agent 回执也不足以绑定当前 SFTP；原完整日志来源未核实时不自动读取。用户可另选当前 Worker 和项目内精确文件，核对当前 SSH、根与路径后内存打开或经确认无覆盖下载；不能称为已确认的原操作日志。项目外路径不猜，补假例，未运行。

共享传输修复待验证：SFTP 映射下载原先在接收前检查不覆盖，最终 rename 前目标可被其他写入者创建。按总控裁定，未选覆盖时改独占创建目标并从已核暂存流式复制、复核长度与内容并落盘；失败保留暂存及明确列出的部分目标，已选覆盖仍沿用原契约。新增有界本机假端，保留测试临时目录；未运行，不代表竞态已验证或真实传输通过。

旧 mappedBatchDownload 整文件含规模/等待项及真实临时目录移动、junction 切换，不作为本批整文件运行；其中旧父链切换例拦截 rename，未选覆盖的新发布不再调用该 rename，需在范围审查时保留原例并选择安全替代覆盖，不能静默声称已覆盖。

上述 SFTP 源码、新增假端和 SE 产物假端仅通过 node --check；SE legacy、Panel、Agent 和任务 runtime 仅通过 TS transpile 语法检查。两仓局部 git diff --check 为0（SFTP 提示后续换行转换）。这些不是行为验证、类型检查或构建。一次只读 rg 因 PowerShell 不支持花括号展开而语法错误，改用明确文件列表后完成搜索。提取复用下载方法时两次补丁上下文不符，均未写入；按准确边界完成后续编辑。

接替后两仓已部分暂存，SE legacy 采用方法及入口差异筛选，未覆盖工作树；总控更新后的计划与索引已纳暂存。TensorBoard 旧 Python 夹具中 21 项查询由静默截断改为明确拒绝的对应断言，是已选 scalarGenericCatalog 第二例的实际依赖，随本批暂存。原 SFTP 新夹具第二例在新建自有 Temp 内调用一次 overwrite=true 的原 rename 覆盖已建目标；其余临时文件均保留，不声称无覆盖或无移动。

本次筛选脚本第一次因待选 case 锚点不匹配退出1，未写入；修正后因方法插入与替换排序造成 TypeScript 解析失败退出1，未写入；更正排序后解析通过并写入所选暂存。上述仅是筛选及语法结果，不是行为测试或 build。

总控审实际暂存指出分支行残留 PR 按钮及完整日志来源不能用同名 Worker 推断：Panel 仅移除两处旧自动化按钮，保分支打开/预览与已存布局退役提示；同测试新增真实分支行假投影。旧日志保原尾部并显示来源未知，不用 Agent 回执伪造 SSH 身份；新入口由用户重新选当前 Worker 和精确项目内路径，确认绑定后按内容校验读取或显式下载，首次 await 前固定 context/client。相应纯假端覆盖取消、配置/连接切换、当前文件读取与下载；未运行。


### 第4批集中验证（2026-11-30）

总控批准两仓各一次精确 index 候选及下列完整文件，禁止候选外真实端操作、提交和推送。唯一候选 Temp/g005-batch4-candidate-zce_ov88/{se,sftp}，复用各仓 node_modules，隔离 APPDATA、LOCALAPPDATA、TEMP、TMP 并清 GIT_*；原树及所有临时现场保留。SE 初始树 07a50ff1dac26f0c97e940faae5e89492dfa8095；SFTP 树 5a47ebda209fa561e134c06fa44e2d6f9c09978d。SFTP 首次 archive 因 .gitattributes 换行转换导致字节核验失败，未写该文件；随后重复预检因 SE 候选非空拒绝，均未新建候选；以同一空 SFTP 候选从 git cat-file 原始 blob 重建并核验。只读 rg 通配及误读不存在源码路径各退出非零，未影响候选。

SE 构建计划 dry-run 退出0，8门、jobs=0、prereq=0，npm hooks 无自动测试；候选 npm.cmd run build 两次均退出0，各8门通过、测试作业0，第二次为产品返修后重建。编译后的 Panel 模块和真实 render 输出3段脚本逐一 vm.Script 均退出0；SFTP node --check extension.js 退出0，未运行其包含全测的 npm build。构建及首测日志在候选同级 logs/，构建详细门日志在候选 se/simple_cluster/reports/test-workflow/。

以下单文件分别以 node --test --test-force-exit --test-timeout 20000 <文件> 执行，外层20秒且串行。最终 SE：retiredResultCollection 5/5、currentJobArtifactBrowse 9/9、gitAutomationRetirement 5/5、scalarGenericCatalog 4/4、branchScalarScope 3/3、planArchiveUiReadiness 3/3、projectOutputGateDiagnosticsCache 2/2、resultCsvDirectoryConfig 1/1、projectOnboardingSuggestionsCache 4/4、checkStaticGeneric 3/3、check-static 7/7；SFTP mappedNoOverwritePublish 4/4。新 Temp、复制目标和 check-static 自有 junction 保留；SFTP 第二例曾在自有 Temp 使用一次原 overwrite=true rename 覆盖，未操作用户目标。Python 仅抽函数及 import，未整载 Agent/Scheduler；无新超时。

真实首错保留 logs/03、04、09：Git 3/5 为失效提示断言使用不存在的旧文案及 Plan 级产物按钮缺 verified 过滤；改断言为实际退役提示，并将工作树已有的 verified 条件精确并入 index。scalar 3/4 为旧夹具缺 eventDir，补真实字段及虚拟 scalar_child；onboarding 2/4 因筛选漏两个引导函数导致仍要求科研 adapter，精确纳入工作树已实现的两个函数。仅重跑三受影响文件，logs/13、14、15 均退出0；产品改动后重建及 Panel VM 复验通过。原首错、修后日志均保留，不改变阈值。

历史操作缺原 SSH/根来源证据时不自动读取或冒称原日志；显式新选文件只称当前文件。旧外部 Git hook 未扫描、修改或删除。真实 Worker/SSH/传输、宿主 UI/MCP、发行与安装均未执行；历史禁复验/性能/规模项未运行。


## 第5批进行中（尚未集中验证）

前四批已闭合：SE 1228a1f05d67f114b2b5af76ffb491151ba9811b、SFTP 742a135c82396b932c3d3394392d8a78c8c7d92c。第5批在现有 mixed 工作树续做，尚未暂存或建本批候选。计划/README由总控维护。MCP工作树已有科研入口退役及通用查询代码，正逐个核实与Host的实际接线；本轮补分支登记/创建/打开的原生确认与可撤配置授权、原审未发送目标的主动续交、分支自身 PLAN 归档/复制/恢复，以及当前分支声明文件读取的明确项目/SSH/路径确认。历史原日志仍未验证，当前文件同名不代表原来源；用户取消无读取。新增假端未执行。历史路径删除规则沿用 safe-delete-paths 及项目双次原生审核，不做真实删除。

实际 MCP SDK stdio 连接没有可证实的 Codex 后台唤醒接口；工作树现有通知设计仅使用 VS Code 用户消息并基于已观察精确任务事实，不把通知视作执行成功，不能承诺唤醒 AI。SFTP npm package 现含 test-serial，全测未经授权；SE package profile也会触发大量旧测/预热，不能直接运行。后续需按本批受审的实际必要回归和组装链收敛，先交总控审，不伪造全测或收据。

补分支排队任务精确召回与转移入口：先按原 Worker/command/socket 保存并观察原召回，不明状态不重发；明确成功返回本机队列后，按新 command 预留身份让用户另选其他 Worker/GPU 并确认派发，失败报告召回已发生。复用分支独立 context、队列和 SSH 绑定；本轮仅完成实现及假端，尚未运行，待集中审核。

MCP 分支状态原接线会查询所有登记分支且无本次目标审阅；现改为每次指定分支，展示当前 Worker/隧道/项目根并经原生确认后只查该分支，取消与撤权停止；MCP内自动附带的全项目刷新不再扩到其他分支。分支只读 PLAN/本机文件及 TensorBoard 入口补主窗授权和本次确认。新增失败/取消/目标变更假端尚未运行；此前一次只读编辑脚本锚点计数断言失败退出1，写入前停止，按方法范围重试。

总控批准收敛打包生命周期：两仓 package 不再隐式全测，SE 仍构建并检查本轮输入、产物及 VSIX，SFTP 保运行闭包与组装；全测入口保留，发布包采用独占目标不覆盖。实现与相关假例尚待实际 index 审核及集中验证。当前仅语法检查和 diff-check 退出0；一次只读 rg 使用 PowerShell 不支持的花括号语法报解析错误，一次多行 Python 编辑命令因引号报语法错误，均未写入，后者改用补丁。未运行本批行为测试、build 或 package。

分支删除预览和原请求状态原可不经授权发起查询；现要求主窗授权并确认本次实际项目、SSH 节点和目录，发现关联控制根的额外节点须另行确认，撤权或配置变化停止；续办只准原审未发送目标，重新核身份并列出精确 SSH 和路径。新增取消零查询、SSH 变化及合法查询假例尚未执行；原删除双确认和 unknown 不重发不变。本次未连接真实服务器或执行删除。

只读 Node AST 对照首次因 git 输出超过默认缓冲区而 ENOBUFS，未修改文件；增大只读缓冲后取得方法差异。召回后转移另冻结预留 command 身份，变化时不预约或派发；两个假例尚未运行。

总控裁定旧归档经确认可无覆盖恢复 PLAN 原文，关联资产不复制、命令和输出不改写，也不恢复队列或自动启动；当前及旧格式共用来源、manifest、目录和权限复查。对应旧格式、变更、越界和不覆盖假例待集中验证。

主项目任务级重试改为原任务精确声明与原 commandId，先核原任务再设置取消围栏，经原生 Worker/GPU 和产物审核后派发单个 job；同入口供 UI/API/MCP 使用，明确的 PLAN 级再次运行保留。新身份清除旧 socket 和完成证明，原日志身份留历史。新增假例均未运行。另一次只读 rg 使用花括号导致 PowerShell 解析失败，改用独立 glob 后完成；未改变文件。

实际 index 首轮审核返修：主项目和分支精确重试均在预约、准备或同步前主动核原任务终态，读取后重核队列身份，并在停止围栏前再次查询；失败时不借重试触发队列 tick。MCP 分支停止后的刷新已有无指定分支时零查询的授权边界。MCP 删除状态查询结算已查请求时保留登记，提示在管理窗口主动核对完整原选择，不隐式查询未确认节点。新增假例未执行，本批仍未建候选或运行行为测试。

原 VSIX 门禁由工作流读取本批打包输出并注入精确 --vsix；包装器现输出不含目录空格的精确文件名，保留旧包并拒绝覆盖。更新连接文档为实际项目隔离。MCP 任务投影传递协议 2 原声明，普通产物按该任务输出目录及独立声明逐项清单、检查范围并去重，缺证明确失败；相关共享消费者与越界假例待集中验证。额外只读搜索包含一个不存在的源码路径，rg 返回 1，已有结果仍可用。

产物清单空结果须由所选目录的实际 empty 状态确认；精确非根范围的 metadata 查询使用 SimpleSFTP 已有声明产物能力并核配套版本，仍不计算内容哈希。新增真实 McpHost 参数转换、空目录和非空未核负例待集中验证。

第5批候选集中验证：SE 候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b5-se-index-bkhae0wo`，SFTP 候选 `C:/Users/ZLK/AppData/Local/Temp/g005-b5-sftp-index-e8n3c8nl`；原 index blob 分别核实 2376/180 项。SE build 首次 exit 1，TS 报历史结构不支持 historyLogIdentity；移除该重复字段并保留原 command/Worker/日志路径后通过。随后 matrix 假例发现 YAML 1.1 把单字母 y/n 误解析为布尔，与实际 PLAN 的 Python 解析不同；修正布尔标签后编译首报类型收窄错误，修复后 build 八门 exit 0。查询假例发现通用状态掩盖 Worker 原错误，现合并呈现；最终 build 八门 exit 0。全部原日志保留于 `C:/Users/ZLK/AppData/Local/Temp/g005-b5-se-env-wur17n2d`。

集中假例首错及修正：branchMcpAuthorization 跨 VM Set 不同 realm 的 fixture 修正；archivedPlanRestoreWorkflow 越界错误文本匹配补充实际“工作区内文件”，不覆盖断言保留；manualJobDispatch 的现行协议 fixture 补声明 command，阻断重载断言保留；mcpResearchRetirement 的 matrix 修正上述生产解析；mcpNativeLifecycle 补足精确身份及 identityMatches 的真实完成证据，保存冷连接原错误。各受影响文件修后 exit 0；其他已授权 SE 文件与两项名称筛选 exit 0，SFTP packageLifecyclePlan、verify-runtime（25 文件）、extension/package 脚本语法均 exit 0。SE Panel 模块及真实渲染的 3 段 script 经 vm.Script 零异常；build/package 规划均 jobs 0、prereq 0、hooks zero。未执行 package、真实 Worker/SSH、真实 UI/MCP、发行或安装。

版本输入核准后，SE 0.5.521 与 SFTP 0.2.121 各在上述原候选实际运行一次 `npm run package`，均 exit 0，无隐式测试或安装。SE VSIX 3,146,573 字节、SHA256 `adb0a03c0a1a45c8297907a980efe699268b506a1c34cd7797b10d16fa3892e0`；SFTP VSIX 342,886 字节、SHA256 `b9ccc89347b92c7c7ef907335eadec6cd31f5da9a951f3b701adf320947803b8`；同目录以精确文件名生成独占 `.vsix.sha256`。两包身份、版本、universal 平台及 engine 核对；ZIP 校验、SFTP 25 文件闭包、SE ZIP 内容策略与 305 模块运行闭包通过，检查包内私钥标记及敏感文件名无命中，SE Agent/Scheduler 内嵌 runtime/plugin 版本均为 0.5.521。包后 scoped 候选/index 分别 38/4 项一致；原仓六项 dirty dist 仍为原位修改。尚未提交、推送、试行发行或安装，真实 Worker/UI/MCP 未验。
