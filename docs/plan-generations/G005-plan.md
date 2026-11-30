# G005 后五批实施与联合验收

> **用户2026-11-30最新决定：已完成的第1–5批退出活动计划；验收记录保留在本文，等待后续批次完成后一并验收。**
>
> **用户2026-11-30已确认上述五个修改方向并授权实施，特别要求MCP能力与面板保持一致。本轮编号6–10，不新增需求代次；第6–9批已提交推送闭合，当前唯一活动批次为第10批。**
>
> 后续经确认的批次仍严格顺序推进：当前批完整实现、集中必要验证、总控审核、提交推送后再进入下一批。跨批发现仅登记在所属后批，不能提前实施；接替会话必须继承此边界。联合验收延期不取消开发批次必需的正确性、安全检查和审核。

## 当前阶段与负责人

当前第6–9批已闭合，按已确认方案实施第10批，整代未最终验收。立即Reload不是开发前置；前五批真实UI/MCP验收仍延期至本轮完成后一并进行，不把延期标为通过。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a22bd5-f84b-79a2-9eae-d8279ef2054e/local`，Sol/high，独占本文、代次README、协调及最终审核，不接管产品实现或跑产品测试。唯一执行同题《执行》`01a22caa-bd06-7b20-ab0d-884c7617c617/local`，Terra/high/default，持产品、execution、UI/test及两仓串行Git单写租约。前执行`01a22b44`自然达接替阈值后已停写释放、无在途且实核idle；总控亲核接替者resolved/实际turn均match/continue后正式移交，必要背景依可读原消息与当前文件补齐，不冒称读过加密摘要。总控前任`01a21b35`及历史原证见execution。原同id `automation` hourly/ACTIVE仍指向现总控，按当前指针检查真正意外idle，不能唤醒退休执行、跳批、打断active或重放未知操作。

本文cap18000，达到90%前全文语义归并。保留本轮未决与行动边界，已完成细节只引用可取回的实际记录，不恢复旧覆盖证明链或新增报告。

## 前五批实施与交付结果

已完成通用命令与同步、主线分支和共享资源、受审后台清理链、科研/Git引擎精简与TensorBoard解耦、MCP和打包交付五个功能批。上述已完成条目已从活动计划清空；不删除源码、历史计划文件、日志或现场。

普通Windows原树，两仓master跟踪origin/master；各批已经普通commit/push/fetch核一致。最终SE提交`b08e2d679e2b712aa185b66d74348e29d27ee961`，SFTP提交`fcd1d66bae500616038e9cdac10e9d2eb97dcbea`。第1–4批精确提交、测试范围、首败与修复见[G005执行登记](G005-execution.md)。前五批原详细方案可从SE不可变提交`b08e2d679e2b712aa185b66d74348e29d27ee961:docs/plan-generations/G005-plan.md`取回；本次清空不撤销其中已确认的产品契约。

[SE v0.5.521试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.521)与[SFTP v0.2.121试行](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.121)已发布，均draft=false、prerelease=true、latest=false，绑定上述提交。两包各package一次exit0；必要回归、构建、Panel模块及真实render脚本VM、包身份/运行闭包/秘密排除与真实远端资产读回通过。精确VSIX路径、字节、SHA256、原日志及真实失败均在execution，不冒称全仓测试或真实服务器行为通过。

两版各install:latest一次exit0，code列表及安装目录package确认521/121。稳定`simpleex-mcp`入口及安装目录MCP/LocalApiClient常规文件仅完成磁盘核验，未握手未Reload宿主。旧`simpleex`业务CLI与Draft已明确退役；保留旧shim的ENOENT曾被误判漏包，已纠正，不恢复CLI、不为此522/重包/重装/改旧shim。

## 验收记录：等待后续批次完成后一并验收

| 验收范围 | 当前真实结果 | 后续安排 |
| --- | --- | --- |
| 前五批源码与批准的自动检查 | 已审核、规定范围通过，首败和修后原日志保留 | 后续修改只定向补足受影响覆盖，不因延期重跑整仓 |
| 试行包、GitHub资产及本机安装 | 521/121已核并安装；权威Latest保持483/118，实际更新客户端不降级 | 复用本次有效结果；后续确有运行版本变化才按发行规则办理 |
| 真正Panel渲染、按钮和布局 | 只有候选render/VM检查；安装后真实UI未验 | **等待后续批次完成后一并验收**；届时由用户Reload后使用专用安全宿主 |
| 稳定simpleex-mcp与真实Host对接 | 磁盘入口存在；未握手、未发真实MCP请求 | **等待后续批次完成后一并验收**；明确项目/实例/运行版本，不能打到默认稿件窗口 |
| Worker/SSH/Agent/tmux/GPU、训练、真实传输、删除/ref及远端部署 | 本轮未授权、未验证，远端Worker未更新 | 不自动纳入可执行验收；需要真实对象和相应授权，不能以延期取得权限 |

联合验收只按后续用户确认范围执行；完成时核实际最终版本与受影响功能，不用前一版本通过代替新版本行为。源码、包、发行、安装、运行Host和远端部署继续分开报告。

## 第6–10批：已批准实施范围

本轮只补齐现有功能的可达缺口与真实消费者，不新增科研引擎、通用执行框架、后台轮询或假想兼容层。既有mixed修法必须对照已提交版本和实际调用链审查，不能直接整体收录；已发功能不重做。第10批待证实线索先核记录来源和可达条件，只有实际缺口才修改，已有覆盖充分则复用，不为凑工作量制造修复。

| 批次 | 用户功能终点及受影响链 | 必要覆盖与当前状态 |
| --- | --- | --- |
| 6 普通PLAN与项目识别 | 普通PLAN识别、原文保存、声明预览与静态检查，面板/API/MCP共用单项及批量确认和提交；批准版本固定，范围不扩大，保存与刷新分别回报。 | **已完成开发批次。** SE `cb7bbbc593c0964c4b30e3d9b079a0cc9ba73524`，普通commit/push/fetch均0，HEAD=origin/master；SFTP未变。7组26项及build八门、Panel模块/render三段VM通过，夹具首败和修后原日志保留；实际index源码/测试与候选一致。未新打包安装，真实UI/MCP等待联合验收。 |
| 7 Worker与Agent配置 | 项目Worker配置、合法端点/SSH与代码/Agent状态根贯穿面板/API/MCP；准备不验科研Conda。批准目标与精确窗口冻结，旧缺证据原生确认；停止不受健康或可变配置阻断。 | **已完成开发批次。** SE `935027288a689f53252549ea24c171312771d095`、SFTP `2fcfde14ba53cfd9b82073a212f7f591a1828d26`普通commit/push/fetch均0，各HEAD=origin/master。SE15/SFTP5项、build八门与Panel模块/render三段VM通过，跨仓runtime一致；两夹具首败/修后原日志保留。未新打包安装，真实UI/MCP及远端未验。 |
| 8 任务控制与真实状态 | 执行结束、声明产物、提交回执分开显示；普通停止/重试/已完成后明确再次运行/排队转移均绑定原commandId和实际Worker/window，先确认原任务召回再用新身份派发。主线/分支、UI/API/MCP一致，取消、失败或未知不报成功、不自动重发。 | **已完成开发批次。** SE `2a69ba1901d38a5d084cde97791fcc05047cc1f2`普通commit/push/fetch均0，HEAD=origin/master，22项。唯一候选`Temp/g005-b8-index-e1xkib__/se`：9组38/38、build八门/jobs0及Panel模块/render三段VM通过，无超时或行为首败；总控亲读原argv/日志/run.json并核index一致。原静态失败保留。SFTP未变，未打包安装或真实UI/MCP/远端验证。 |
| 9 同步范围与产物完整性 | Worker间完整work_dirs/work_dir范围与用户选择/排除项贯穿读取、预览、保存、索引、自动最新产物同步和状态复查；默认范围晚到不覆盖用户已编辑选择。保声明tmp/result，不自动落原始指标本机；合法SSH默认用户不生成@host。 | **已完成开发批次。** SE `7ddeb7e3662970e5b90e3be5a1cfd24ed6cd45eb`、SFTP `ca1b3bce8f51f1cbfc2bb02337c2903b8be447b0`各普通commit/push/fetch均0，HEAD=origin/master，总控亲核。唯一候选及原日志见execution；13组40/40、SE build八门/jobs0、Panel及范围树脚本VM、SFTP语法通过。第8组首轮2过3败，补假任务原command/outputs后5/5，首错保留。SE26/SFTP2项与候选一致；真实UI/MCP/远端未验。 |
| 10 传输恢复、清理衔接与本轮交付 | 先确认reconcile/status/剩余资源key、UI/API上传上下文和远端读取登记的实际可达缺口，再最小修复。保原operation/instance/SSH/root/request身份，unknown先查询原请求、不清锁/重放；同范围冲突受控、独立范围可继续，旧产物删除仍走原生双确认，不能混入普通同步。补本轮MCP与面板最终一致性，完成试行包交付。 | **实现、集中验证及两包审核通过，待源码提交推送。** SE20/SFTP14项，唯一候选`Temp/g005-b10-index-4K6UlU/{se,sftp}`；14组52/52、SE build八门/jobs0、Panel模块/真实三段VM及SFTP语法通过。02/05组夹具首错及解析更正保留，生产未改求绿。522/122各package一次exit0，SE13门/jobs0、SFTP内置25文件运行闭包通过；总控亲核真实包字节/SHA/ZIP身份、关键入口与候选一致及原日志。SE包3170205bytes/SHA256 `b404a08a83dec0c0d84aa5bf2af07e0a526244518e54c6c7d1e9c06194c59a6f`；SFTP包347780bytes/SHA256 `6bef9ae8f34673699444455695e10c58021a6021ad2698a771d76d20a3ade05c`，各有精确文件名校验单，路径见execution。尚未源码push、试行Release或安装；后续复用同一包完成发行/真实读回/实际更新客户端/单次安装，用户Reload后联合真实UI/MCP。真实远端仍不授权。 |

### 每批MCP与面板一致性硬条件

- 第9批同步范围采用与面板相同的项目窗口边界。主线或分支在其自身已绑定窗口使用同一套范围读取、保存及预览入口；注册分支沿既有打开/实例选择进入自身宿主，不新增从管理窗跨项目写配置的体系。目标宿主不匹配时明确引导选择该项目窗口，不能借主窗配置、路径或客户端。通用configuration_set/reset涉及同步范围时复用同一保存/重置校验与原生确认，保留原声明scope，不成为旁路。
- 以该批真实面板动作和可读信息为母集，逐项核对Host、LocalApiServer、McpHost/Gateway、ToolCatalog/schema、ToolResults及文档的实际接线。执行者在execution随批记录精简“面板能力→API/实际MCP入口→相同Host/验证证据”；不固定工具数量，不仅改catalog或文案。缺入口时在既有MCP体系最小补齐，不复活旧业务CLI。
- 同一目标、项目/分支、Worker、command、PLAN和声明范围使用同一业务行为；状态、分页、产物、日志、错误和部分结果含义一致，不用当前PLAN重建旧命令、不给历史补造身份。配置/工作区变化、取消、权限撤销在两条链都停止；MCP自动刷新不能扩大节点或分支范围。
- MCP需保原授权及同次原生人审。面板要求用户确认的提交、服务器/路径选择、覆盖、停止危险动作和删除，MCP只能请求同一原生确认，不能用bool/token/replay冒真人；取消不得产生相应读取或写入。声明为可用的MCP能力必须真正可调用，退役入口在两条链都明确拒绝。
- 每批在受审假端验证实际MCP入参转换→Host调用→返回结果，与面板同场景对照；安全/路径/身份检查不以视觉代替。真实Panel/MCP握手仍留联合验收，未验明确记录，不能以静态映射冒运行通过。

### 执行、审核与交付终点

每批由唯一Terra连续实现完整功能和受影响消费者，在execution记录实际改动、MCP对应关系、已知失败/未测及候选；交精确index/hunk和完整测试名、参数、依赖及副作用供总控集中审。总控审范围和真实结果后，执行者按本批规定检查→必要返修→普通scoped commit/push/fetch，完成才进入下一批。不按helper/文件反复测试或Git备份，不把无关mixed、原dist、runtime输出、秘密或删除操作纳提交。

测试名单按真实受影响消费者确定，优先已有适用完整套件；含历史禁例/性能/规模/未知副作用的文件先拆明精确允许项供总控审，不因本轮实施复活禁复验或已用例外。不降低覆盖/断言、改阈值、添加重试或用等价新例绕过禁项。新超时按P0停止并保原证，不盲复跑。编译可按需反馈，最终编译/Panel VM/运行闭包与功能验证在相同精确候选完成；不能在原树build覆盖六dist。

第10批使用核实的空位patch，仅在产品确有改动时同步package/lock/runtime；SE/SFTP各按实际修改打包，配套接口必须可取得。package无隐式全测/install；Release为prerelease=true/latest=false，绑定已验证提交，精确VSIX+文件名.sha256、真实远端资产和实际更新客户端核验。install:latest每目标新版本最多一次，同版skip/no force/不降级；不重复安装521/121。权威483/118不提升。全部批次及前五批延期项在最终安全宿主联合验收后才可结案；未授权远端明确未验，不扩大范围。

## 继续有效的保护与执行边界

- 两仓mixed dirty及六原dirty dist全部原位保留，不整文件stage、覆盖、restore或清理；六项精确路径见execution。原已发功能不能因存在dirty差异就重新当作缺陷；未提交修法只作候选，不代表正确或已交付。
- 全部候选、Temp、日志、VSIX、SHA、junction、事故树和锁保留。旧会话仅在turn完成且物理引用/字节安全后归档，不能确认则原位保留；不删除原证。
- B1误跑≥304job整体exit1，303完成203过100败；完整childtree退出及WSL副作用未知，BUILD_LOCK_UNSETTLED保留，不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一获准8项已8/8用尽。B3单fake50001误选不纳验收、不重跑。精确历史及其余限定许可见execution和不可变批次。
- 测试/构建/打包遵项目P0、build-test-delivery和既有授权：单文件串行单Node/Python、内外20s、超时停不重试，Python只抽函数/imports，spawn<=10s/windowsHide/status0；不隐式全测/WSL/install，不增性能阈值。批内只有按实际风险必要的编译反馈，不提前运行后批测试。
- 无真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/训练/传输/cancel/delete/ref/deploy/grant或共享科研环境写入授权。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件及默认API窗口。未来UI仅专用根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，重新发现实例/PID/端口，不代Reload或关闭用户窗。
- 删除设计仍遵原生双页确认、真实节点/路径/固定类型/内容、安全根/直接父目录及`./直接子项`；清空本计划已完成段落不授权任何文件删除。业务CLI、Draft、Hub和科研/Git自动化保持退役，保留已确认的普通命令、日志、声明产物、分支及同步支持。
- 权威Latest仍SE0.5.483=`0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP0.2.118=`23cbf92918c7b63cf4674a4159c3f06120037e5d`，包身份见release-policy.json；旧520/120及新521/121各已装一次，不force/降级/覆盖历史资产。真实Git失败即停，不reset/rebase/merge/stash/clean/强推/换remote/绕hooks。文档随功能批，不另起metadata提交循环。

下一动作：第10批两包最终审核通过，放行原执行按已审SE20/SFTP14范围逐仓普通scoped commit→push origin master→fetch，实际HEAD须等于origin/master；先核分支/upstream/origin及真实远端仍为已审B9基线，变化或真实Git失败即停报。本文、README和execution按最新真实字节随同功能批，execution新增前语义归并并同步原候选；不预填未知hash，不stage dist、包、日志或无关mixed。不重建候选、重测、重包或安装；收到实际Git结果后再放行绑定该提交的试行Release及后续安装，权威Latest仍483/118。
