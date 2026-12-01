# G005 第11–15批优化实施与保留正式验收

> **2026-12-01用户已在完整方案讨论后明确回复“开始”，批准五个功能方向、两项体验优化及两项条件验证进入实施。**
>
> **第11–15批严格顺序推进，当前仅第13批获准实施。每批完整功能→集中必要验证→总控审核→普通scoped提交推送闭合，才由总控切下一批。正式验收继续保留，不因开发检查通过提前结案。**
>
> 仍属原查修目标的计划修订，不新增需求代次或角色。撤出的SSH binding/runKey/非LONG线索不复活；V1/V2只有真实条件证实才修，不能当既定故障。

## 当前事实、负责人及正式验收

前1–10批开发及规定范围检查已闭合；最终源码SE `29613f34365c06117737efdacd291d9e3f9762ea`、SFTP `ea8345e3383283144b7d482c2c819964b0e2988b`已普通commit/push/fetch，各HEAD=origin/master。522/122试行发行、真实资产读回、实际更新客户端不降级及各一次本机安装已完成。code列表与安装目录package均为522/122；未Reload、未进行真正Panel/MCP握手验收，整代不结案。新排查不要求立即Reload，不把延期当通过。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a22bd5-f84b-79a2-9eae-d8279ef2054e/local`，Sol/high/default，独占本文、代次README、协调与最终审核，不接管产品实现或跑产品测试。唯一执行同题《执行》`01a22f9d-5809-72e1-95fd-862bd0ae43b0/local`，Terra/high，实际service_tier=priority（仅记录，不自动改档），持产品、execution、UI/test及两仓串行Git单写租约。总控已亲核其resolved/实际turn match/continue、完整背景回执及前执行01a22caa已停写释放、无在途且idle，正式交权；旧01a22b44及更早身份同属退休角色，不唤醒。第11、12批Git已闭合，当前接续第13批日志完整性与项目隔离，后批仍待切入。原同id hourly ACTIVE automation仍指向现总控，按当前指针检查真正意外idle；合法待决不重复派发，不重放未知操作。

本文cap18000，90%=16200前全文语义归并。复用原文件与原始证据，不另建审计报告、证明系统或metadata提交循环。详见[G005执行登记](G005-execution.md)及相应不可变功能提交；历史首败、真实退出码、未测和保护不能因归并抹去。

### 保留的正式验收

| 范围 | 当前事实 | 后续 |
| --- | --- | --- |
| 前1–10批源码及规定范围自动检查 | 已审核通过，实际首败/修后原日志保留；不是全仓测试 | 新修改仅定向补受影响覆盖，复用有效证据 |
| 522/122包、试行发行、本机安装 | 已核实完成；权威Latest仍483/118 | 后续确有运行版本变化再按原交付规则办理，不重装旧版 |
| 真正Panel渲染、按钮与布局 | 仅候选render/VM检查，真实宿主未验 | **正式验收继续保留**，在后续约定节点用户Reload后联合验收 |
| 稳定simpleex-mcp与实际Host | 本机入口链及安装目录MCP/LocalApiClient存在；未握手 | **正式验收继续保留**，明确专用项目/实例及真实最终运行版本 |
| Worker/SSH/Agent/tmux/GPU、科研运行、真实传输、删除/ref及远端部署 | 本轮未授权/未验，远端未更新 | 不因延期、源码或安装取得权限；需具体对象及授权 |

## 六条剩余线索的最终静态结论

下表为实施前静态收敛结论，“确认”不代表发生过真实事故。后续各批有限假端/build及提交见批次状态和execution；真实宿主/远端仍未验。

| 线索 | 结论与证据 | 处理 |
| --- | --- | --- |
| 日志请求期间切项目 | **纳入P7。** LocalApiServer.legacy.ts:449–478只绑定连接关闭signal、在调用前核workspace；legacy.ts:3881用activation signal，:4836–4866 await后只查传入signal；项目切换:6395中止另一signal，且:6383先await refreshWorkspace后resetClient。Panel本身:23605有generation/client复核。 | 固定原项目/Worker/client并复用项目取消信号，await后复核；用延迟假响应验证，不宣称真实泄漏事故。 |
| 普通SFTP解析丢sshBinding | 非projectBinding resolver确实未复制字段，但普通MCP Worker目标在legacy.ts:17336–17408没有生产该binding；明确分支路径则用projectBinding。未找到受支持的已绑定输入到此分支。 | **撤出当前修复。** 无真实producer不按假想输入补兼容；以后出现具体公开契约再核。 |
| 不同Worker同runKey | 正式任务以新commandId/randomUUID作runKey，Agent协议2要求相同；未证明支持的旧日志路径会进入同一面板合并/续读。 | **撤出当前修复。** 不以UUID概率碰撞造问题；实际旧记录或消费者证据出现再核。 |
| task_dispatch不是LONG工具 | 本工具直接await结果，mcp.call无短截止，任务已有队列/commandId落盘并可task_list主动查询；未证明已接收结果必然不可观察。 | **撤出缺陷。** 不仅为了统一工具类型加回执或超时，不自动重派未知请求。 |
| chunkStatus前取消/unknown | status可写暂存/journal；但已有原operation/instance/范围guard、API signal/assertCurrent和实际退出保护。token/ledger状态与API signal是否会分离，静态未证实。 | **V1条件验证项。** 确认实施后只用有限内存假端还原真实状态迁移；成立才最小修，不移除旧guard、不真跑大文件。 |
| 队列终态/pending死判断 | DistributedPlanQueue.ts:1327–1333同prior内层终态与外层pending互斥；外层实际保护本地未派pending重复声明，不能推出合法重跑受阻或重复派发。 | **V2契约验证项。** 先明确真实迁移及预期，有限假端后再决定；不直接删防重派条件，不把死代码等同用户故障。 |

手动派发的补充更正：原“没有sync权限仍能上传”结论**撤回**。legacy.ts:16258→confirmRemoteWriteTargets:17170→Invocation.ts:10–20实际在写入前核sync及每个Worker。只保留P10检查通过后await期间撤权的较窄窗口，以及P11全Worker准备与显式单Worker授权范围不一致导致误拒；不是初始权限完全缺失，也未证明无关任务越权。

## 合并后的功能方案

目标是修好当前支持入口中的明确缺口，使MCP与面板共享相同业务、目标、人审和结果；不增加科研引擎、后台轮询、通用恢复框架、假想兼容层或性能目标。HEAD为522/122基线；mixed仅作未验证线索，不能整体纳入或冒称已交付。

### 方向一：同步恢复与暂存处理

- **P1 旧暂存槽入口不兼容。** JobArtifactSyncIdentity.ts:171–187仍要求旧自动回收/一次确认能力；SFTP extension.js:2274–2282实际禁自动回收并要求两次确认。SE legacy.ts:18455–18590因此隐藏入口，内部又仍走旧single_confirmation_release/isolate流程。完整接现行受管审核和真实目标双页确认，贯通能力判断、按钮、Host/API/MCP与结果，不能只放开布尔或自动删除。隔离/永久删除/父目录确认按各自现行契约，不复活历史登记门槛。
- **P2 SFTP非绑定直连同步输入错误。** extension.js:2704–2708前置guard.header，directTarBatchCommand:2537–2544却不消费guard，tar:2391将同stdin作为NUL文件名单，目标未执行guard.command。分离准入头和文件名单，在目标端执行原guard；保原身份、租约、失败/unknown，不把直连缺陷扩大成走relay的全部SE同步。
- **P3 当前项目MCP缺精确job产物恢复。** 面板artifactSyncFromUi（legacy.ts:18418）可按PLAN/job/command核查与重试，catalog的branch_artifact_sync和底层sftp_worker_sync不等价。复用同Host/CompletedJobSyncHost，补当前窗口核查/重试入口、schema/权限/原生确认/长操作回执，保持当前勾选/排除、真实完成证据及partial错误。
- **V1只作条件验证**，按上表处理，不先承诺修改。

第11批P1路径分类裁定：不能仅因路径在simple_cluster下就认定机器状态。SFTP classifyBranchCleanupTarget的本机protectedMachineState（extension.js:536–543）仅核simple_cluster/state/{simple-experiment,simple-sftp}；远端:479–492按配置protectedPaths核，SE投影legacy.ts:32505–32517实际来自Agent install/state、Worker state与Conda。专用.simple-sftp-staging为receiver定义的传输暂存，不对其新增机器状态“例外”，也不放松真正受保护路径。已有P1批准范围内可完整实现精确旧槽审核处理：只取后端本轮确认的d-identity/{0,1}候选，保槽锁与锁内当前journal/代/路径重核、非覆盖及直接父目录规则，原生双页及unknown不重发；兄弟锁文件、identity父目录、全staging根和Agent/Worker/运行控制状态均不得成为删除目标。若实际配置使该槽与受保护路径重叠，仍明确拒绝，不改classification绕过。isolate是既有允许机制，不是全面禁用；禁止的是仅改能力布尔沿用旧single_confirmation_release而不完成当前审核契约。是否复用受控isolate或补同等锁内直删，执行应在同一完整实现中选最小正确路径并交实际差异审核，不能借移动规避状态保护。真实删除仍完全未授权。

应有行为：真实122能力可进入正确审核；取消或目标变化零相应mutation；未知旧请求仅查询不重发；普通项目MCP与面板按同一job得到相同结果；直连名单保持完整且准入拒绝不能写入。验证仅纯构造、实际函数假端和内存transport，不运行SSH/tar/删除。

### 方向二：GPU设置完整性与下发反馈

- **P4 MCP不能配置逐卡参数。** ToolCatalog.ts:158–169严格patch缺gpuCardOverrides，而面板、GpuQuotaScheduling.ts:7–55及保存核心已支持。将可表达的逐卡map接入原schema、原生确认、规范化和结果读取，明确合法0、继承与清除语义，不另造配额体系。
- **P5 主项目配额下发失败不可见。** GpuQuotaPolicyHost.ts:43–49记录error但仅branch返回failures，legacy.ts:19125主项目忽略结果。现有状态/回执显示每个Worker失败/未确认、后续成功及实际生效情况；保现有重试和项目隔离，不把保存配置等同远端已接收，不宣称已发生超额派发。

应有行为：MCP保存/读取能表达面板相同逐卡设置；错值、取消、撤权不保存；本机保存与远端确认分别显示；主线/分支不互相污染。只做规范化、真实Host桥接及fake Worker结果检查，不改性能阈值或连接真实GPU。

### 方向三：日志内容与项目隔离

- **P6 UTF-8跨页损坏。** clusterAgentRuntime.legacy.ts:14489–14507按字节分页后逐页replace解码，中文在页尾或尾部起点可被截断。保字节offset和既有尾读契约，处理跨页/非零起点/后续追加/文件末尾未完整字符及原本非法字节，不丢合法内容、不以任意截断掩盖。
- **P7 切项目后旧日志请求可晚到。** 按六线索结论统一API/MCP/Panel的原项目、Worker、client与generation/项目signal边界；切换明确取消或报错，不返回其他项目的旧响应。不能靠延迟断旧client碰巧终止代替上下文校验。

应有行为：中文跨页仍完整，offset一致且追加可继续读；不同项目/Worker切换时晚到响应被拒。仅抽必要Python函数与假客户端，按P0限时；不import完整Agent，不新增大日志性能场景。

### 方向四：提交与长操作结果准确表达

- **P8 批量停止原因丢失。** SelectedPlanBatchHost.ts:143吞current异常只stopped，:190–194可在无失败row时仍submitted。保真实取消、撤权、项目/连接变化原因，分别回报已提交、未发送、待确认及partial，保rows/remaining，不回滚或重发已提交项。
- **P9 重载后旧MCP回执一直running。** ProjectOperations.ts结果仅在内存，legacy.ts:6959–6965恢复元数据，compactOperationRecords:35100不核活跃执行者。区分本宿主仍在执行与重载后的观察中断/unknown、结果不可用，保原业务身份和查询入口；不自动重放，不存完整敏感payload，不将未知标为失败。
- **O1 可选表达优化。** requestScope=tool_request与receiptProvesExperimentCompletion=false已有明确分层，请求succeeded与result.status失败并存并非吞错。可同时清晰展示请求执行状态与业务结果；不擅改请求成功定义、不推断实验完成。

应有行为：提交前/部分提交后取消与撤权原因可见；重建Host后旧回执不假装活跃，无结果明确不可用；已提交队列与任务保持原状。用假Host/既有操作存储模拟，不新建恢复数据库或轮询器。

### 方向五：派发授权与全Worker准备范围一致

- **P10 路径确认后撤权竞态。** 初始sync/Worker授权已存在，但通过legacy.ts:16258检查后还await配置、状态/预检、库存，最终:16529 upload.workspace使用的guard只核项目/client，不再核本次sync授权。将已有授权复查放在实际写目标及发送边界，等待期间撤权应停止新写，不叠加无关检查。
- **P11 显式单Worker派发被全目标准备误阻。** Gateway只冻结所选worker，ManualDispatchHost fallback却按既有运行契约准备全部启用Worker，写入确认将其他实际目标正常拒绝；quota_remaining的范围本来是全Worker，不能套同结论。保留原全部Worker准备要求，明确区分任务目标与准备Worker范围：本次调用中显式列明并原生审核实际准备范围，复用原grant逐项校验，缺授权明示缺哪些；不静默扩grant、不为了通过只检查所选Worker、不把一次MCP调用范围借给无关后台任务。

应有行为：合法且授权覆盖实际准备范围的派发可用；只授权单卡/单Worker但需其他准备时明确报告范围差异；初检后撤权零后续写；普通独立后台队列不被一次调用的作用域误伤，也不借后台tick扩大本次请求。具体复用现有preparationWorkerIds/原生确认的接口方式在确认后的实施计划中确定；不用加所有无关Worker/agents权限作兜底。以实际Gateway→Host→假同步/派发检查，不能只补catalog。

## 可选项与暂不修改项

**O2 分支操作回执更有用。** 注册/创建方法已经得到具体记录，但legacy.ts:3947–3950包装只回ok。可返回实际项目ID/路径/结果，减少调用方再查registry；保原生选择、取消及同项目边界。已有registry可查询，不算功能完全不可用。

V2队列死判断仅在明确状态契约与有限假端证明后决定是否需要产品变化；不会为“清理死代码”改防重派语义。SSH binding producer、跨Worker runKey与非LONG task_dispatch三项当前撤出，不凭假设扩修。

已发且有效的完成事实、勾选/排除回执、B9范围MCP、空SSH用户、B10退出结算/remoteTar租约不重复修。旧RuntimeLogAnalysis/结果收集自动链已有退役/no-op，残留源码不能当当前隐式科研分析；死的旧pending删除路径也不能误报自动删除。正确区域保持原行为。

## 已批准的连续实施批次

用户“开始”确认的是完整合并方案；常规实现选择由总控/执行按已有契约决定，不重复索取同一许可。按用户功能终点组织以下五批，不以文件数、测试数或机械20%衡量；所有后批变化只能记录，不能抢跑。

| 批次 | 完整功能及归属 | 集中必要验证与完成条件 | 当前状态 |
| --- | --- | --- | --- |
| 11 同步恢复与暂存处理 | P1正确对接当前暂存/删除受管审核，P2直连guard/header分流，P3当前项目精确job产物核查与重试MCP，V1仅条件验证 | 实际122能力→UI/Host与MCP同链；完整目标双页、取消/变更零mutation、unknown不重发；直连准入头/名单完整、拒绝零写；真实Gateway→Host→假SFTP的精确job/范围/回执。全功能完成后交实际index/hunk与精确检查清单，总控审核后同一候选集中验证，普通Git闭合。 | **已闭合：SE2f27b393/SFTPc064dba3，24项/build/VM通过** |
| 12 GPU配置与配置操作结果 | P4逐卡设置MCP贯通，P5配额下发结果可见，O2分支注册/创建回执明确身份 | 原规范化/确认/读取，合法0/继承/清除、撤权/取消，逐Worker失败及后续成功、主分支隔离；分支选择/取消/已存在及实际返回记录。不得连接真实GPU/创建用户真实分支。 | **已闭合：SE67a1b907，16项/build/VM通过；SFTP未改** |
| 13 日志完整性与项目隔离 | P6跨页UTF-8，P7项目/Worker/client信号与晚到响应 | 保原字节offset/尾读，边界中文/未完整尾字节/追加/非法原字节；API/MCP/Panel同身份，refreshWorkspace与disconnect两处延迟假响应均不串项目。只抽必要Python函数，非性能/规模测试。 | **4项/build/VM及结果审核通过，已放行SE本批scoped Git；结果待交，唯一活动批** |
| 14 提交与长操作结果 | P8批量停止原因/部分结果，P9宿主重载后回执，O1请求与业务结果清晰并存 | 提交前/部分提交后取消撤权切换的rows/remaining及真实原因，已提交不回滚重发；重建Host区分活跃/中断/unknown/结果不可用，原requestScope成功定义不变；不持久敏感payload。 | 待第13批闭合后切入 |
| 15 派发授权、准备范围与本轮交付 | P10等待后撤权与实际写边界，P11显式任务/准备Worker范围，V2仅契约验证；累计变更打包发行安装 | Gateway→真实Host→假同步/派发，初检后撤权零新写，原grant及实际准备范围逐项核，显式派发/quota_remaining/独立后台tick不混用；保全部Worker准备及防重复派发。完成累计必要检查/包后按源码push、试行Release、远端读回/实际客户端、单次安装各门交付。 | 待第14批闭合后切入 |

每批开始读当前计划、execution和必要源码/测试及真实Git状态；复用依赖/适用证据，不新建执行者或另审查代理。只修改本批产品及消费者，mixed逐方法/hunk核入，六原dirty dist绝不覆盖。总控独占plan/README，执行独占execution（cap12000/90%=10800，达到前全文语义归并，保失败/原证/当前状态）。真实用户决定或范围变更由总控处理；本地可逆常规选择自主推进。

V1/V2如静态仍不足，先说明支持契约、实际可达状态和最小假端定位的完整case/argv/依赖/副作用供总控授权；仅在该正确性/安全问题影响继续实现时提前做必要有界验证，其余不依赖工作继续。证实不成立或无需改时如实关闭，不为完成条目制造产品修改，不移除已有保护或降低断言。

阶段门：执行整批实现与受影响入口后一次交实际精确index/选择性hunk、面板→API/MCP→同Host映射、错误/未测、必要单文件正向完整测试名和实际命令/依赖/副作用；未经集中检查授权不自行跑全套或禁例。总控审核后只建该批一次精确候选、隔离四环境和Git路径、复用依赖，核真实planner compile8/jobs0/prereq0/hooks0再build及Panel模块/真实render VM；SFTP按实际变化选择必要语法/运行闭包，不盲跑npm build。Node/Python同一时刻单进程，内外20s；超时立即停报不重试，原首错保留，允许范围内最小返修不削覆盖。验证后交真实结果与候选一致性，总控决定普通scoped commit→push→fetch，HEAD=origin/master后才切批；Git任何真实失败/远端前进即停报。

所有改动以实际面板动作及可读信息为母集，贯穿Host/API/Gateway/catalog/schema/results/必要文档，同目标、项目/分支、Worker/command、范围与cancel/error/unknown/partial含义一致；原生人审不能由bool、token或回放代替，退役入口不恢复。用户要求的MCP能力一致性是每批完成条件，不只补catalog。新发现若属后批仅登记，若超出已批准范围先交总控，不擅自扩大。

本轮先完成11–14批源码，不为每批单独增版本/打包安装。第15批累计产品变化确需交付时再核空位递增patch，同步package/lock/runtime，必要回归/build/包身份/平台/闭包/秘密排除后普通源码push→绑定已验证提交的prerelease=true/latest=false Release→真实资产/下载/实际ReleaseClient不降级→每新版本一次显式install:latest。保持483/118权威，不覆盖历史tag/包/资产、不重装522/122；各门由实际完整交包触发总控放行，不重复问用户已授权的发行安装许可。正式Panel/MCP验收仍单独保留，等待后续用户Reload事实与专用安全实例，不由产品检查或安装代替。

## 原交付证据与保护

- B1–5最终SE b08e2d679e2b712aa185b66d74348e29d27ee961/SFTP fcd1d66bae500616038e9cdac10e9d2eb97dcbea，521/121试行发行及各安装一次已完成；更早详细计划可从该SE不可变提交取回。旧simpleex业务CLI/Draft明确退役，旧shim ENOENT误判已更正，不复活CLI或改旧shim；稳定入口simpleex-mcp。
- B6 SE cb7bbbc593c0964c4b30e3d9b079a0cc9ba73524，26项；B7 SE935027288a689f53252549ea24c171312771d095/SFTP2fcfde14ba53cfd9b82073a212f7f591a1828d26，20项；B8 SE2a69ba1901d38a5d084cde97791fcc05047cc1f2，38项；B9 SE7ddeb7e3662970e5b90e3be5a1cfd24ed6cd45eb/SFTPca1b3bce8f51f1cbfc2bb02337c2903b8be447b0，40项；各已普通push/fetch核一致，规定build/Panel VM通过。实际首败/修后、范围与未测见execution/原日志，不因新讨论重跑。
- B10唯一候选`C:/Users/ZLK/AppData/Local/Temp/g005-b10-index-4K6UlU/{se,sftp}`，日志同级logs；52项、SE build八门/jobs0、Panel模块及真实三段脚本VM、SFTP语法通过。02/05组夹具首错及fix1/fix2、01解析更正/audit ENOENT保留，生产未改求绿。各package一次exit0，SE13门/runtime闭包305模块2入口、SFTP内置25文件闭包通过。无隐式全测或install。
- [SE v0.5.522](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.522)包3170205bytes，SHA256 `b404a08a83dec0c0d84aa5bf2af07e0a526244518e54c6c7d1e9c06194c59a6f`；[SFTP v0.2.122](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.122)包347780bytes，SHA256 `6bef9ae8f34673699444455695e10c58021a6021ad2698a771d76d20a3ade05c`。均draft=false/prerelease=true/latest=false，tag绑定本文开头提交，含精确文件名.sha256；总控核真实资产/下载ZIP/原包相等。实际ReleaseClient以旧试行和新目标版本为输入均Latest483/118、updateAvailable=false。各install:latest一次0、code/磁盘一致，DEP0169警告原文保留；未Reload/握手。
- 权威Latest仍SE0.5.483=`0fd89fa8be6778daad8398d911cd028d713241e4`、SFTP0.2.118=`23cbf92918c7b63cf4674a4159c3f06120037e5d`。不得覆盖tag/资产、提升权威、force/降级或同版重复安装。
- 普通Windows原树，非Pi/managed/自制container，不用worktree/PR。两仓mixed、六dirty dist全保留不整stage/overwrite/restore/delete：dist/cli/ExecutionContext.js、dist/cli/commands/result.js、dist/cli/errors.js、dist/features/Results/ResultParser.js、dist/features/factories/ResultsFactory.js、dist/mcp/Server.js。所有Temp/候选/junction/日志/VSIX/SHA/原rollout/事故树锁保留，不额外备份HEAD或清理。
- B1误跑≥304job整体exit1、303完成203过100败，完整childtree及WSL未知，BUILD_LOCK_UNSETTLED不解锁/重启/追全仓失败。completedJobLatestSync 20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验；workerPreparationPipeline唯一8项例外已8/8用尽。B3单fake50001误选不纳验收、不重跑。首错、真实码、误跑/未知均保留，不用等价新例绕过。
- 检查按项目P0及build-test-delivery：单文件串行单Node/Python、内外20s、超时停不重试；Python仅抽函数/import，spawn<=10s/windowsHide/status0，不import完整Agent/Scheduler；不隐式全测/WSL/install、不新增性能阈值。原证复用，新增/失败/具体未解风险才定向补验。
- 未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研运行/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、`/root/autodl-tmp/zlk/MultiModal`、原Agent/tmux/隧道、未保存稿件和默认API窗口。未来真实UI仅专用安全根`C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，重新发现实例/PID/port，不代Reload或关闭用户窗。
- 删除设计必须遵最新confirmed_paths本人双页完整路径确认、真实节点/路径/固定类型/内容、安全根/直接父目录及cd核物理父目录后`./直接子项`。历史PLAN/任务/归属/资源登记仅提示，不阻断用户精确确认删除；旧实际清理执行器未证明退出不重复发送，unknown查询原请求，不按PID/句柄扫描。本轮实施不授权任何真实删除。旧业务CLI/Draft/Hub/科研Git自动链保持退役。
- Git只由现任执行在获准完整批次内串行操作，真实failure/远端前进即停报；不amend/reset/rebase/merge/stash/clean/force/换remote/绕hook。旧会话turn完成且物理引用/字节安全才归档，不确定则原位保留；不为交班删除证据。

第11批当前审核：实际index为SE16/SFTP3项，选择性hunk保持原mixed边界。未发送隔离请求仅凭确定未发送证据结算原root登记，未知仍围栏；共享审核对MCP保留cancelled/submitted/unknown/failed/completed及原token，旧调用者仍为boolean；直接完成及后续查询均独立保留执行器非零失败与路径不存在事实。V1已找到实际controller取消与API signal可分离的生产调用，局部发送前/状态返回后复核待本批假端验证，不宣称发生过真实事故。

第11批唯一候选`C:/Users/ZLK/AppData/Local/Temp/g005-b11-index-oxgjevar/{se,sftp}`。总控亲读同级planner/build/VM及八组原argv/输出/退出、实际run.json：8组5/3/7/1/1/4/1/2共24项均通过、fail/cancel/skip0，无超时；SE八门exit0/tree confirmed/jobs0、Panel模块及真实3段脚本VM通过，SFTP语法通过。首组spec汇总误判仅影响汇总程序，原Node exit0/5通过，未重跑；修汇总后完成其余组。SE16/SFTP3个暂存项与候选逐字节一致，全部非dist输入1937/186项无缺失/差异（checkout换行规范化）；原六dist/mixed保留。不是全仓或真实宿主验收。

第11批两仓普通commit/push/fetch均exit0，SE `2f27b393080fd2854bb9af5fd79a57b60ad2ed85`（16项）、SFTP `c064dba3d7482025fe9cc32c6753c2dc34adff2f`（3项）。总控亲核实际提交范围、master、HEAD=origin/master及空index；无dist或删除纳入。完整Git输出见执行会话原工具记录；执行已自然接替为01a22f9d，旧rollout有引用保留。此前24项/build/VM证据复用，无新包/发行/安装/真实端动作。

第12批结果审核通过：唯一SE候选`C:/Users/ZLK/AppData/Local/Temp/g005-b12-index-ed5y23qx/se`，SFTP未改/未建候选。P4逐卡配置沿原规范化保存与读取，P5原下发记录投影not_sent/unconfirmed/failed/received，O2返回实际登记/创建记录。profile排队存储前的可选guard及冻结grant已复审，未发布失效与真实写后变化分别回报，旧调用者原行为保持。

总控亲读四组原argv/输出/退出及实际build run.json：指定2/6/6/2共16项最终exit0、fail/cancel/skip0、无超时；SE八compile门exit0/tree confirmed/jobs[]，planner jobs0/prereq[]/hooks zero，Panel模块及真实render3段VM通过。第二组首轮exit1、0过6败，假Host缺agentRuntimeDirs；仅补必要fixture依赖后同组fix1为6/6，不削断言/改生产，不重跑第一组。原错及修后日志在候选同级test-02/test-02-fix1；build run.json为2026-12-01T03-44-24-194Z-38108-build/run.json。亲比最终SE16项与候选逐字节一致，1937非dist输入规范换行一致；六dist/mixed/Temp均保留。仅本轮规定检查通过，不是全仓或真实宿主验收。

第12批SE普通commit/push/fetch均exit0，完整提交`67a1b907dfab90a45252508f2149cfb3f68d6e34`、16项；总控亲核实际提交清单、HEAD=origin/master及空index。SFTP未改，仍B11的`c064dba3d7482025fe9cc32c6753c2dc34adff2f`。原检查复用，无新包/发行/安装/真实端动作。

第13批结果审核通过：SE9项、SFTP未改；Agent两路共用UTF8字节页，初始尾页补至多3个回看字节仍覆盖已知EOF，非零since只严格验证完整跨界字符后回首字节；未完整尾字节留续读、非法原字节保replace，byte游标及普通页上限保留。API/MCP/Panel共用项目signal和精确Worker/client，缓存前复核、disconnect提升世代；身份投影不因配额/显示名变化拒绝同源读取。

唯一候选`C:/Users/ZLK/AppData/Local/Temp/g005-b13-index-bsg2gdy_/se`。总控亲读三组原argv/stdout/exit，指定2/1/1共4项均exit0、fail/cancel/skip0、无超时，无行为首错；Python只抽函数、脚本与样本保留。实际2026-12-01T04-15-42-898Z-39224-build/run.json八compile门exit0/tree confirmed/jobs[]/overall passed，planner jobs0/prereq[]/hooks zero，Panel模块及真实render3段script VM通过。亲比SE9个暂存文件与候选逐字节一致，1938非dist输入规范换行无差异；三文档同步，六dist/mixed/全部原证保留。只读cwd拼写及git show缓冲不足的原错误见execution，不作产品失败或行为通过证据。

下一动作：仅SE本批普通scoped commit→push origin master→fetch，先核master/upstream/既有origin与真实远端仍B12的67a1b907。SE9项且无dist/删除/无关mixed，本次plan/README与execution归并同批纳入，不另metadata循环或重测；真实Git失败或远端前进停报。SFTP不提交/推送。交实际SHA及HEAD=origin/master后才切第14批；尚未打包/发行/安装/Reload或触真实Host/UI/MCP/Worker/SSH/GPU/传输/删除/部署，正式验收继续保留。
