# G005 由 AI 管理单 seed 验证轮次

### B76 NWPU3 MCP 全流程现场自检（进行中）

2026-12-10 接续：本人授权退役不适用测试/断言。SFTP 仅修回归夹具，未改生产语义：补内容快照、控制根、SSH、ledgerLease、原生审核与主动观察；删除旧改名隔离/历史登记门禁、清理维护路由必须阻塞其他清理、只读查询必须安装远端程序等过期预期。batchDeleteApi 17、fastDeleteGuard 2、cleanupHandle 1、cleanupManaged 2、confirmedPathDelete 4、nestedRepositoryDelete 4、rootChildrenCleanup 3、cleanupExplicitTarget 1、metadataTreeRead 13、transferRecovery 34、transferBusySnapshot 11、cleanupExecuteSelfBusy 5、cleanupReadObserverAdmission 10、isolateBusyFailClosedGate 9、remoteFileProgress 1、transferInactivity 7、localTransferExit 9、testSerialOutputPreservation 3、testSerialFailureMetadata 3、testSerialLogIdentity 6 已通过，完整日志均在 Temp/simpleex-live-selfcheck-20261208-a1，各文件保留首次失败和修复结果。旧 batchDeleteApi 超时夹具经本人“继续”后修复等待错误 action，17 项通过（1796874713550），未加时。
cleanupLargeInventory Windows 项通过；WSL 项 10017ms/ETIMEDOUT，status=null（1796875184224），未重跑或延时。后续只读 WSL ps 返回且未发现该夹具进程。PLAN 三文件尚未通过：planIsolate 当前 8过5败（1796875782398），后两个 tmux 文件未运行。检查发现两个旧 Python 夹具实际删除自建 WSL 临时内容，运行已触及该步骤；不是 FakeOS，不能沿用此前“全部模拟”的说法。已停止这些夹具，向本人提出精确两文件删除覆盖迁移至 FakeOS 的选择；真实分支双确认现场证据保留。仍有完整快照/审核夹具及旧登记状态断言待处理，不把失败删除求绿。当前未提交、打包、发行或安装；SE544/SFTP132 均未交付。

2026-12-09 剩余引用已通过本人新两次精确确认完成删除：confirmation-84034c8c-bed6-4623-ac0a-6cb94c695adc 接续原 MCP operation mcp-e6a8cc54-2cf2-4fab-b8c4-9146f57623fb 成功；git show-ref 已无 refs/heads/codex/mcp-removal-verification，branch_removal_status 返回 idle。首批未知请求、训练分支及 master 保留。下文“引用尚在”是修复前历史状态。


删除复验：首批 codex/mcp-removal-selfcheck 缺少执行器退出凭证，保留全部目标和未知请求，不重发。SFTP 本机管理器也存在 Node/Python Windows 设备号比较问题，修正程序绑定的低 32 位比较；程序核验失败仅在确定尚未启动子进程时写非零退出凭证，未知子进程结果继续拒绝重发。管理器 12、既有未知退出/原生授权/控制根/聊天确认等定向检查通过，首次测试夹具失败日志保留。

新批 codex/mcp-removal-verification 经本人两次精确确认，2026-12-09 实际删除分支目录及其专属 worktree 元数据，两份独立执行器凭证退出码 0，文件系统主动查询均不存在；训练分支、祖先、共享 .git、日志模型和首批未知目标均保留。本地 Git 引用 712dab9e5bb1493197907ea218558fdd4288ec44 尚在：原流程在异步目录请求未结算时先删引用而遭 worktree 占用拒绝，后续只续交路径。SE 0.5.544 修正为引用等待本轮本机路径批次结算，再仅续交原双确认中的未发送引用；失败或未知引用不重发，原生继续确认保留。branchMergedRemovalPrompt 3、branchMcpAuthorization 13 通过；旧现场请求已结束，不回写旧请求或复用为新审核。本轮新包尚未发行或安装。

SFTP 0.2.132 必需 build 仍阻断：cleanupPreviewCapacity 旧夹具已补当前 node.kind、台账租约与原生审核入口且原断言通过；batchDeleteApi 原文件 24 项仅 1 项通过，含缺少内容快照能力/SSH/控制根/原生审核的旧夹具，以及与现行直接删除、内容指纹和退出凭证要求冲突的旧预期。不得削弱生产检查或跳过失败。完整原始日志在 Temp/simpleex-live-selfcheck-20261208-a1/simple-sftp-build-1796798129431.* 与 batchDeleteApi.test-1796798424545.*。SE 0.5.543 既有包保留，后续代码不得覆盖其字节；最终交付须完成有效回归和试行渠道门禁。

2026-12-09 删除只读预览发现 Windows 跨运行时设备编号不一致：同一 NTFS 目录 Node 为 1611411853，Python 为 9970983028447261069，inode 一致，误报目录变化。修复范围仅本机分支及 worktree 元数据预览的 Node/Python 比较，按 libuv 的 VolumeSerialNumber.LowPart 对齐；后端完整设备号、inode、内容指纹、直接父目录及两次本人确认保留。规定验证为 syncScopeDelete 的实际编号和变化拒绝、既有分支授权/删除审核回归、build/Panel VM，以及隔离宿主只读预览和经本人双确认的实际删除。没有删除授权前不执行目标删除；后续补丁单独试行，不覆盖已发布 0.5.542。

2026-12-08 用户重新启动单会话全面自检，禁止子代理。使用独立 SimpleMcpSelfcheck20261208 项目和 NWPU3，单 seed 42；显卡准入为已用低于 10000MiB。覆盖写代码、祖先和分支、合并、祖先更新、参数与 PLAN、自动派发、结果及日志；永久删除仍要求同批精确目标两次本人确认。原科研项目、已有任务与服务、全局阈值和界面结构受保护。按 silent-ui-screenshot 私有桌面验证；用户已通过聊天明确批准仅信任此测试目录，原生 Trust 入口已执行。

真实安装包 SE 0.5.541 启动失败：Plans、ResearchScheduling 和宿主仍裸引用 yaml，开发依赖掩盖了安装包缺模块。本批修正为包内 vendor 引用，在既有闭包检查中拒绝未打包外部依赖，既有测试补充隔离加载和拒绝行为；不改变 YAML 语义。原失败保留 Temp/simpleex-live-selfcheck-20261208-a1。规定验证为相关 PLAN/排程/闭包用例、构建与面板脚本检查、真实隔离宿主及 MCP 全流程；最终修复版本按试行渠道交付。当前 NWPU3 只读预检确认 CUDA 环境可用，未开始训练或更改远端。

现场聊天开关成功后，首次授权确认未送达客户端而超时。确认缺少 originating request ID，依赖可选 GET SSE 的就绪顺序；改为绑定当前 tools/call 的 POST 流，在既有真实 HTTP 双确认测试中关闭可选 GET 复现此边界。本人答复实测超过 SDK 默认一分钟，内部确认等待设为十分钟，取消与超时继续拒绝批准，业务待确认请求保留。原仓闭包测试因 VSCE 枚举历史临时文件超时，保留失败，最终改用隔离组装目录的同一检查。

真实准备流程另发现 SFTP 请求身份校验只读取 localPath，遗漏 Agent 上传传入的 localBase，导致 PROJECT_BINDING_INVALID。修正请求身份采用上传入口的同一优先级，保留项目和 SSH 绑定拒绝；sshPinnedBinding 新例先失败后通过，全文件 10 项及 uploadFilesLedger 1 项通过。修复仍在原 SFTP worktree，正式安装未改。SE 安装闭包同一测试在 assembly-1 四项通过；通用示例 PLAN 改为受支持的 command/matrix/outputs 格式。测试项目 PLAN 经本人确认保存并本机提交 02fe8b1；祖先登记已核实，NWPU3 准备与分支流程继续现场验证。隔离测试模式重启未保留授权，新宿主按插件要求重新取得本人确认；未预确认其他操作。

后续现场准备因不存在 runtime 目录的只读 SSH 返回 1，却被保留为未知传输占用而失败；没有开始训练。修复仅凭前台只读 SSH 的明确退出释放本次租约，255、信号、仍有本地资源及写操作错误继续保留；清单调用传递消费项目，SFTP 保存完整来源。新进程隔离用例覆盖真实 SSH close 和租约函数，先失败后通过；metadataFailureSettlement 2、remoteTarLease 5、metadataTreeRead 13 通过。旧两条缺项目身份的现场记录仍原样保留，MCP reconcile 明确拒绝；不能通过清空状态接续同一目标。目录并发夹具改用隔离租约，保留原容量断言与时间限制；假传输尚未启动的错误明确标记 notStarted，未知远端失败不冒充可重试。

既有 projectFileIndex 回归经补齐当前批量审核夹具后，暴露树删除漏传观察范围，误使其他 Worker 的索引失效；修复通过既有 guard 传递精确范围，不改审核或删除授权。projectFileIndex 15、b26FileOperationsAndTransport 3、sftpCallerContextFence 4、cleanupIndexInvalidation 8、syncScopeDelete 12 通过；所有失败和修复日志保留在上述 Temp。构建八门通过（2026-12-08T11-13-01-639Z-11784-build），面板 vm.Script 零异常。实际私有桌面截图已查看，面板显示 Agent 未就绪和零任务；窄栏存在横向滚动，本轮按用户要求不改界面。

本人批准后，MCP 已创建并登记 codex/mcp-selfcheck 分支；祖先 02fe8b1，分支代码提交 9512e34（隐藏层 32、参数量日志），Python AST 校验通过，未本机训练。路径显示疑问后先取消旧请求，核实原路径正确，再经新请求本人确认成功绑定；seed 42 唯一 PLAN 行已保存。run-5 正常退出，run-6 隔离宿主保留了聊天开关和项目权限。

分支 PLAN 现场预览失败 PROJECT_CONNECTION_CONFIG_REQUIRED：祖先 Worker 来自 VS Code 设置，旧继承逻辑只读插件存储，写入空分支配置。修复创建入口使用同一配置解析逻辑，准备既有 created-worktree 时仅补齐完全空的旧配置，不覆盖独立设置或清空的 Worker 列表；windowScopeIsolation 21、researchBatchPrepareB68 2、branchMcpAuthorization 13 通过，构建八门通过（2026-12-08T12-09-34-345Z-20144-build）。测试 Worker 状态根经本人确认保存为 /data/qgking/zlk/.simple-selfcheck-worker-state-20261208。run-7 因会话中断退出，旧准备只记 observation interrupted；核实空配置未变后，run-8 新请求经本人纯文字确认完成，节点 ready、绑定 9512e34。分支远端代码目录为 /data/qgking/zlk/branch-737883a2910c4b063737b8a487ce039c，Agent 独立目录位于上述状态根的 branches/737883a2910c4b063737b8a487ce039c/worker-1 下。研究运行请求 mcp-selfcheck-branch-run-20261208-01 正等待 PLAN 范围确认；未派发。现场预览另发现 bundled YAML 1.1 将 working_dir 的裸点误读为 NaN，工作目录显示未知；复合命令按既有静态检查契约标为未检查，两项不能冒充远端校验通过。实际派发、结果/日志、合并、祖先更新和双确认删除仍未完成；当前修复未正式提交/发行/安装。

2026-12-09 现场继续。用户已授权测试期间全部非删除确认；生产确认逻辑保留，删除仍须两次本人精确确认。发现并修复 tmux 查询遗漏 socketPath/queryScope、任务轻量身份头重复大字段导致 TASK_WINDOW_IDENTITY_LIMIT，以及 YAML 1.1 裸点误判 NaN。相应定向回归和构建八门、面板 VM 通过；真实计划预览工作目录已为点。首次实际任务在进入训练前退出 1，未产生有效训练结果，原窗口和日志保留。runtime 递增至 0.5.542；同版本不同字节拒绝保护保持。

Agent 精确窗口确认遗漏跨插件直接命令的聊天上下文，现复用一次性交接绑定；原生回退、伪造拒绝、取消释放、SSH 和目标变化保护经两仓定向测试验证。SE Agent 两文件 17 项通过，SFTP 聊天 4 项和原生审核 3 项通过。最新版 silent-ui-screenshot/references/windows-desktop.md 已复读；隔离桌面弹窗按实际 HWND/PID 取消，不要求用户操作日常桌面。run-15 观察器未退出及 run-18 安装更新锁失败均保留；锁释放后 run-19 原生宿主与截图通过，真实 MCP 表单接续精确窗口重启，NWPU3 Agent @5720 与 Scheduler @5709 均确认为 0.5.542。跨项目提交须先建立配置隧道；未连接请求明确失败并保留记录，project_connect 已成功。seed 42 研究节点第三次请求继续，实际训练、结果、合并、祖先更新和双确认删除尚未完成；未提交、发布或安装本轮修复。

现场主链路现已通过：第三次运行在 NWPU3 GPU0 完成单 seed 42 的 30 epoch 训练与测试，真实退出码 0，四项声明产物确证，日志和指标通过 MCP 读取到内存。发现跨分支配额请求遗漏 opId、研究运行缺 executionSource、旧请求判断误读不存在的 PLAN 总状态，均已修复；gpuQuotaScheduling 13、researchRunB64 5、researchGitHostB65 3、researchGitIntegrationB65 1、researchGitMcpB65 1、researchScheduleQueueB69 2 通过，原失败保留。新增运行 mcp-selfcheck-branch-run-20261209-05 使用独立输出 work_dirs/mcp_selfcheck_verified/seed42，commandId 53bbe65f43414151ae071f84174220c5，同样退出 0 且产物完整；队列保存八个实际同步文件的源码清单。第 04 次在入队前取消，测试仓 LF 与 Git blob 已一致，旧结果未覆盖。

真实 MCP 隔离合并已将祖先推进至 712dab9e5bb1493197907ea218558fdd4288ec44，再将祖先更新合并到测试分支 116fc7017e7bf549576b6f9973a7e9e5ced0585e；文件树与已验运行一致，原运行提交不改写。节点已重新绑定，合并后 research_log 仍能读取原任务完整 2122 字节。run-24 私有桌面截图已查看；窄栏溢出保留，不改 UI。独立 codex/mcp-removal-selfcheck 分支仅用于删除验证，未训练；删除相关只读预览待本人答复，永久删除尚未执行，仍须两次精确确认。

SE 0.5.542 在 assembly-1 打包十三门通过（2026-12-09T05-26-38-698Z-5848-package），面板 VM 通过，388 个包内源码文件逐字节一致；3587289 字节，SHA256 62f448656c71e161b1a99ec9b571db98f9c874d9d2ca55b9a008d190a9cf4c78。SFTP 0.2.130 已发布，拒绝覆盖旧包后按 patch 递增到 0.2.131；26 个源码文件一致，360707 字节，SHA256 672d0c65fcb33f7d0a6f11cbb030fc34caa6ac1de7bbe0c780c101b4f4f55973。SFTP c079809 已推送并发布试行版，真实远端 tag/资产摘要已核实；普通更新客户端仍只见 SE483/SFTP118，不降级试行版。SE 源码提交、试行发布及两包安装以 Git/Release/安装回执为准；完整自检仍待删除确认与实际结果，不将待验写成通过。


2026-12-10 回归接续：删除复验分支的目录、worktree 元数据及剩余 ref 均经本人逐批双确认完成；首批 removal-selfcheck 结果未知，保留且不重发。Windows Node/Python device 表达差异按低32位比较，启动前拒绝明确回传 notStarted，分支 ref 删除后置于文件完成。SE544 build八门及相关分支回归通过，SFTP132 原build先失败于旧夹具；获准退役过期断言后逐文件补验，完整原日志保留 Temp/simpleex-live-selfcheck-20261208-a1。两份删除夹具现用FakeOS，planIsolate 13/13；此前旧夹具确曾删除其自行创建的临时文件，已披露，不把历史执行称作模拟。

用户明确无需WSL支持或超时排查，Linux大清单改NWPU3真实验证：nwpu3-large-inventory-20261210-122137，exit0，输入、摘要、篡改拒绝及无删除通过。真实tmux暴露admission内联源码导致command too long、remain-on-exit数字格式及失败重试重复绑定三个产品问题；改复用固化脚本路径、接受1/on、重试仅复用核实为dead的精确pane且不force。两份真实tmux夹具于nwpu3-isolate-tmux-20261210-123536均exit0，保持原10秒子进程/4秒释放期限。先前失败日志122642至123442均保留，含补丁未应用却误跑的一次重复失败；旧private socket experiments/i-5qxh21ib仅观察到@0 bash，未清理。测试只隔离/恢复，永久删除入口拒绝，无真实文件删除。本轮补验runtimeBootstrapGuard1、localCleanupManager12、batchDeleteApi17通过；SE544打包13门通过（2026-12-10T04-38-23-885Z-46448-package），Panel VM通过；重新编译产生的两处JS生成差异及面板manifest已同步回源码，包内388文件相符。SFTP132包内26文件相符，ZIP/身份/秘密排除通过。SE544 SHA256 f8c6a94397a60a1b2266fd80480562657acce4ac2c03cd998b72e674afb23072，SFTP132 SHA256 37e4db7dd1a7015764c972e7a28c0a6a5701fba5e6a086cd98c43d6216fb07cc。SFTP bae57013已普通推送且HEAD=origin/master；SE提交、两包试行发行和安装尚未完成。

### B75 项目聊天代理确认（实现及规定验证通过）

2026-12-08 用户暂缓 NWPU3 现场验证，改为单会话实现聊天代理确认，不启动子代理。保留原生确认；按项目启用并可随时关闭，覆盖首次 AI 项目授权和既有 MCP 操作。永久删除仍需两次本人精确确认，每次完整展示节点、路径、类型及冻结目标；禁止项目授权、旧回复或 confirm=true 绕过。确认使用 MCP 客户端 elicitation，普通工具参数不能代替本人确认；不支持该能力时拒绝代理确认并保留原生入口。SimpleSFTP 复用原审核和执行校验，主目录已有用户改动，修改位于独立 codex/chat-confirmation worktree。后续真实 UI 验证按新版 silent-ui-screenshot 私有桌面流程，不干扰当前桌面。原 NWPU3 项目已建；单 seed 42、显存“已用低于 10000MiB”已确认，尚未修改服务器或启动训练。

本批以授权开关、一次性待确认请求、原生入口回归、双确认与目标变化拒绝、实际 MCP 传输及隔离桌面验证为边界。批准留在宿主 MCP 客户端响应通道，普通 Local API 无批准入口。原始检查日志保留在 Temp/simpleex-chat-confirmation-20261208；真实 HTTP/MCP 确认 9 项、综合 MCP 43 项、窗口隔离 20 项及私有桌面 run-6 通过。用户明确授权删除 4 项已退役结果分析／PLAN 生成测试用例；其余过期夹具补齐所需接口、命令和权限，断言保留。初始基线 10 项失败、夹具错误、Windows HTTP 退出错误及编译失败原证均保留。试行目标为 SE 0.5.541 / SFTP 0.2.130；不得自动改为稳定 Latest，真实服务器部署仍后置。

本批相关回归通过；SFTP 聊天双确认 3 项和既有删除授权 40 项通过，未执行真实删除。SE 构建八门及打包十三门通过，SFTP 打包语法与运行闭包通过。隔离打包首次因依赖 junction 产生不同路径及许可清单，保留失败包；改为实体依赖副本后，最终包内 387/26 个源码产物逐字节一致。SE 包 3585629 字节、SHA256 cc5f9109167956ae4e773c3cc49d2843f0afa3211ce14238bc59158a60bfee25；SFTP 包 360153 字节、SHA256 da410fb806a959a1b36cbeabab84afe619fb58a67fde91eea2f6692507e7854f。检查日志见 se-package-2.log、sftp-package.log 及 packages.json；新增 MCP 确认回归纳入既有 CLI 契约入口。提交、试行发行和安装结果以本批实际 Git/Release/VS Code 状态为准；用户重载及真实聊天客户端表单验证仍待进行，NWPU3 验证继续暂停。

### B74 工作区集中验证与 MCP 自检

2026-12-08 用户要求单会话、大批量检查并提交全部无误的残留改动，暂存区与工作区均须干净。当前基线 90a2eed1。本批统一检查源码、对应 dist、现行消费者与测试夹具，复用已通过结果；退役测试允许删除，先定位再修复重跑已获授权。包含下文六项原保护 dist 的检查与提交授权，保留所有用户改动、原始失败日志和已有科研任务，不执行丢弃或目录清理。

本批规定回归已通过：产物身份、精确停止、GPU 配额与显存准入、Scheduler 重启、清理审核、持久化失败和真实 tmux 消费者均有通过结果；最后定向复验为 consumers-repair49–51，先前通过结果直接复用。修复完成判据缺失 paneId 的误接收，以及审核状态写入失败后错误压缩恢复记录。构建八门和面板脚本已通过；TS7 写入映射中的 dist 文件失败原证保留，采用项目已有 PSG_TSC7_DISABLE=1 编译入口。package 的前十二门通过，第十三门原仓 vsce ls 遍历历史临时文件超时；保留原超时，在源码和完整构建产物的隔离副本执行同一检查通过，覆盖 321 模块、2 入口。最终包 CRC/身份通过，384 个文件与当前产物逐字节一致。0.5.540 包为 3363940 字节，SHA256 245b8fdfb09b35fc707398fa2d34c0ff7f442809a5a37bacd60e65e6485c6473；原始结果见 simple_cluster/reports/selfcheck-20261207（含 package-recovery.txt）与 test-workflow/2026-12-08T08-00-07-509Z-2140-package。本批一次提交推送，实际提交与发行结果以 Git/Release 为准。下一阶段用 NWPU3、小型网络、单 seed 42 验证 MCP 全流程，GPU 阈值临时 10000MiB；此项现场授权覆盖旧计划的现场后置限制，尚未启动训练或更改服务器。

### B73 面板注册当前项目 MCP

SE c49ebd92 已推送并发布 0.5.539 试行版。用户在项目面板选择 Codex、Claude Code 或 Google Antigravity，注册本项目的 stdio 服务。按启动器和规范项目路径识别已有配置，保留服务名、停用状态和授权。Antigravity 同查全局与项目配置，首次写入当前项目。真实 Codex/Claude CLI 在隔离配置中首次注册、第二次原字节未变。Antigravity 检查覆盖面板到 Host 及落盘，真实客户端握手未验。五个旧测试文件共 30 个失败项在 538 基线同名复现；本批注册入口隔离与权限用例通过。下载包 3353427 字节，与固定包逐字节一致，两组网页更新客户端通过。原证 Temp/g005-b73-tt4cfu0g，本机仍为 SE523。

用户批准以下全部 15 项。基线为已发行的 SE 0.5.537（60adce3b）和 SFTP 0.2.129。用户通过 AI 管理分支、组合、调参及派发，面板主要查看显卡、运行状态、日志。现有项目授权、任务队列、冻结运行、已启用 Worker 和实际操作确认继续适用。

| 功能批 | 用户可用行为 | 状态 |
| --- | --- | --- |
| B68 创新分支（1–4） | AI 一次声明整轮与点名的组合，批量准备工作区并绑定就绪提交；从 A1 派生 A2 及选定的新组合；将指定通用修复提交独立应用到所选分支，各目标展示差异及冲突。 | 已推送 SE 923830b1。SDK 实测 [AB,A,B] 按来源就绪、缺 B 时 A 可独立完成，派生只更新点名组合。构建八门、面板脚本和 5 新 9 旧测试文件经修正后通过。原证 Temp/g005-b68-cq16zclg。 |
| B69 并行工作（5–8） | MCP 读整轮待跑、在跑和缺项，依据实测资源与优先级预览分配，一次确认后按节点实际入队并返回逐项回执；未派发搜索项可暂停、改序及缩减预算。 | 已推送 SE 95a630b2。隔离测试覆盖同一 Worker 整组用卡、旧端后来上线时暂缓新准入及结束后恢复。旧端缺能力时不发多卡任务。构建八门、面板脚本及单卡/多卡定向检查通过；既有夹具初次失败、基线与复验见 Temp/g005-b69-tetzei6r。 |
| B70 单 seed 调参（9–11） | 同一项目选定 seed，按类型和值跨分支匹配参数；按预算展开可执行搜索，列出可复用的运行；AI 引用实测结果与日志提出下一批参数，用户可选其中几组。 | 已推送 SE 04d2a226。预算预览区分新增任务、可复用运行及备选；所选建议经确认才进待派。既有产物夹具基线同症状，更新后定向通过。原证见 Temp/g005-b70-0u6v2atk。 |
| B71 对照与选择（12–13） | 在同一条件下对齐基线、独立点和组合的实际指标，附运行及文件来源；列出回答指定比较所缺的最少对照，沿用待跑清单。 | 已推送 SE 77844871。完整参数与 seed 一致时计算差值；读取失败、可复用及补做建议分列。首次旧断言及复验见 Temp/g005-b71-9nihcp9r。 |
| B72 收束与正式验证（14–15） | 按用户选择汇总提升、保留与清理，显示共享权重。用户指定最终完整框架后冻结代码、配置、参数、输入权重；另行明确同意这份冻结版本的多 seed 验证才可生成正式计划。末批累计试行。 | 已推送 SE 7d9a0790 并发行 0.5.538 试行版。确认所选三个 seed 后从同一份冻结 PLAN 生成行和命令。13 项打包检查、下载双资产校验及两组网页客户端检查通过。原证 Temp/g005-b72-na85pnro。磁盘仍为 SE523/SFTP123，未安装、重载或部署 Worker。 |

日常单 seed 取用户实际选择，支持 0。单项和组合代码就绪即可并行，已有运行不因新参数、分支修复或优先级变化而改写。AI 经结构化 MCP 使用既有 Host 能力，无需用户逐节点填参数。面板把轮次、节点和参数关联到已有观察。结果、差值、缩圈依据与补做建议标明来源，缺失为待实验；不内置 AI 模型或复活已退役的科研结果引擎。贯穿用例为基线、A、B、A+B 同一 seed 比较，A 限六组，空卡并行；暂停未派搜索给 D 让位，最后只冻结选中版本。隔离仓、假 Worker、真实 SDK、构建和渲染脚本按各批覆盖；无现场科研运行授权。

## B63–67 已交付

SE 提交依次为 8017a507、3af0e0ce、3701d646、d17922fe、60adce3b。已交付横向节点图与可折叠树、MCP 轮次、选定参数派发、隔离合并与祖先提升、逐机同步及引用和权重的逐位置退役。B66 两旧全量 73/80、11/19，15 个原失败在前版复现，已修正传输首错被复核错误遮蔽。源包、首错、检查及原 Temp 定位见 60adce3b 中本文件及执行登记。537 已实发并核两资产、真实下载和普通网页检查，稳定版仍 483/118；无现场安装、重载和 Worker 部署。

## B59–62 已交付

四批 SE 提交分别为 7aaaf32a、0ac7d29d、513490a9、cd64ab9f。显卡、状态、日志、面板与 AI 共 16 项已通过隔离验证（19、13、15、19 例）及 536 试行发行。历史首错包括 B60 断线证据及二次请求夹具、B61 面板属性断言、B62 漏配 Worker；修复与精确复验留原各批 Temp。完整历史见 cd64ab9f 同路径及执行登记。536 包 3240425 字节，SHA256 94ee2e6a951b3bc14f16ad0f8a19266dea1ad15c2acd370cebea049326c2a393，实下载两资产与原件一致，两组客户端只见稳定 483/118。SFTP 复用 129，现场未安装部署。

## B56–58 显卡、运行状态与日志（已试行交付）

SE 73b6c604、f5424a77、4943df79 已交付显卡、状态和日志 15 项。三批构建与面板检查通过，隔离用例分别 21、11、11 项。旧 Worker 缺窗口退出时间或文件身份时分别显示未知、仅可查看尾部。535 试行包 3221919 字节，SHA256 6dc8decc44c1fc18cf0373083800641985912454610cd5345c1583ef4b138fd8，十三项打包检查通过，两资产实下载一致，两组客户端仅看到稳定 483/118。逐项行为与证据见 cd64ab9f 同路径及各批原 Temp；安装、重载、Worker 部署后置。

## B52–55 日常操作功能扩展（已试行交付）

用户对 533/128 试行之后新提的十五项功能明确“全做”。基线 SE a8f718f6、SFTP 0d737b7c。按已批准的四批实施，继续沿用既有项目、权限、候选、测试、提交及试行交付边界。安装、Reload 和真实服务联合验收后置。

| 批次 | 用户可见结果与验收 | 状态 |
| --- | --- | --- |
| B52 文件传输 | 1 资源管理器多选上传，确认显示项目相对路径和远端落点；2 一次性选择远端文件或目录下载，日常范围保留；3 预览实际命中清单、文件数及总字节；4 连续编辑路径、类型、大小后一次保存或取消 | 四项已实现并终审通过。六个测试文件共 30 例通过，25 个运行文件通过校验。SFTP 已提交并推送 4d68b9fc，fetch 后 HEAD 与 origin/master 一致 |
| B53 PLAN 编辑 | 5 面板参数组合表和总数；6 从重复键跳到精确行列；7 两 PLAN 结构化组合差异和数量；8 选行复制带列名 TSV 或 JSON | 四项已通过终审。切换项目或 PLAN 后拒绝旧结果，重复键定位区分同名 .yaml 和 .yml，组合身份仅比较时计算。构建八项、面板模块及三个渲染脚本、七例定向回归通过。SE d68d6eb4 已推送，fetch 后 HEAD 与 origin/master 一致 |
| B54 任务与产物 | 9 Worker 和父工作流筛选后应用数量限制；10 单任务日志字面查找、上下文和实际检索范围；11 按相对目录及类型筛选产物并保留 ID；12 勾选已有产物、核对 Worker/源路径/本地落点后下载 | 实现已修订。构建及面板脚本通过，前两文件 19 例通过。第三文件单例因夹具未创建临时项目根目录报 ENOENT（退出 1，未超时）；该夹具改建独立临时目录后，单例通过。第四文件八例六过两败，两项旧断言修订后单独复验通过，覆盖未核实与已核实空目录、历史 unknown 与协议 2 当前任务筛选。共 28 个不同用例通过；最终 1949 个非 dist 输入核符。SE 已推送 bf45888d，fetch 后 HEAD 与 origin/master 一致 |
| B55 独立入口 | 13 查看当前窗口传输及手动刷新；14 选择器内编辑服务器并返回列表；15 离线包内容预览、换包及显式选定切换。末批累计两仓试行交付 | 三项通过终审。SE 离线包 6 例、构建八项及渲染三段脚本通过；SFTP 传输及配置 13 例、25 个运行文件校验通过。534/129 两包各一次打包、身份与运行文件校验通过。SE 3203716 字节，SHA256 aeb06b0daeacb8166b5014a85941df3a1e35562299edee7091c0350343470695；SFTP 358304 字节，SHA256 cf6c7457805d113c4e8ceea3725d70f106caa278727a1d15896c072185b2ea5f。SE a75c7fa3 与 SFTP f164ae9e 均已推送并核对提交范围。SFTP 129 一次创建成功，首次读取遇 TLS 超时、tag 查询 EOF。后续只读核实试行 Release 466582779、tag、两资产身份均符。SFTP 只读恢复后下载核验通过；SE 534 一次创建成功，Release 466586136。两个试行版各两项资产，实际下载逐字节一致，包内身份及 CRC 通过。网页客户端按 523/123 与 534/129 两组检查，均仅看到稳定 483/118、无降级。B52–55 十五项完成试行交付；新版安装、Reload 与真实端验收仍后置 |

## 已完成的上一轮十五项

用户对 B46 最终清单明确“全做”。基线 SimpleExperiment 6d92b0df、SimpleSFTP d95c3ee5，532/127 试行已终审。B46 只读盘点从 16 项初选中剔除 B39 已讨论的旧更新方案遗留项，最终 15 项均已批准。以下编号对应面向用户的交付表。

| 批次 | 用户可见结果 | 当前状态 |
| --- | --- | --- |
| B47 | 1 交接绑定原项目和目标，2 同名本地目录重绑需要明确选择，11 多根快捷操作选对项目，13 关闭成功提示保留当前窗口 | B47 规定检查终审通过。六个文件共 29 例、25 个运行文件闭包通过；四项候选与 index 的 Git 内容一致。首次 27 处差异比较基准选错，改用 HEAD 复核全部匹配。SFTP 普通提交 1d25d9c 已推送，HEAD 与 origin/master 一致，主 index 为空，SE 代次文档随下个 SE 功能批纳入 |
| B48 | 3 选择服务器保留并发编辑，6 导入多别名及 Include，7 重导保停用状态，14 刷新后可继续选择并显示活动项 | 别名贯通项目创建及 API 连接。两文件共 10 例、25 个运行文件闭包通过；三个候选文件及两处差异核符。SFTP fbb69c89 已推送并复核范围 |
| B49 | 4 移除最后范围时说明整项目规则，9 文件与目录名全链保真，10 先设过滤再选路径仍保留设置 | 23 个不同用例有通过覆盖，25 个运行文件检查通过，六文件候选及 15 处差异已核。虚拟目录负例三次失败（退出 flush、CRLF、根误判）原证保留；最终按精确文件名验证两种拒绝，零归档字节。SFTP 10d72e35 已推送并核实范围 |
| B50 | 8 两插件支持容器根 /，5 离线导入报出损坏或无可用输入并保留实时模式 | 终审通过。SE 构建 8 门、Panel 模块与 3 个渲染脚本、映射 7 例和离线 5 例；SFTP 映射/集成 10 例、运行文件 25 个。候选 Temp/g005-b50-index-kf6b73bf，SE 1946 非 dist 文件字节一致；SFTP 两候选文件 CRLF 归一等价。两仓普通 Git 已闭合，SE 822c0d6b、SFTP 190ca36a |
| B51 | 12 PLAN 预览标出重复键位置，15 更新通知打开真实详情，累计两插件试行交付 | 单次解析、重复键行列与调度器末值语义通过；查看与继续确认分开。SE 构建 8 门、Panel 模块及渲染 3 脚本、15 个用例终审通过。累计 533/128 两包终审通过，源码已推送（SE a8f718f6、SFTP 0d737b7c），[SE 533](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.533) 与 [SFTP 128](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.128) 试行发行已终审。两仓各一次创建，实际标签均绑定相应提交，下载 VSIX 与 checksum 逐字节相同，包内身份与 CRC 通过。真实网页客户端用 523/123 和 533/128 两组版本均只见 Latest 483/118，无降级；新包未安装、未 Reload 或部署到 Worker |

B51 两个包各打一次。SE 3197002 字节，SHA256 695e556eedef7941dda631b240dc7e9bf312e9064fedac76d7dcf59e7ccaca80；SFTP 354810 字节，SHA256 bdb347f62a1c381ba1ab843f1fee9a268e3a137424d2247fed134fc23e0b2f5d。SE 13 门、SFTP 25 个运行文件，双包身份、ZIP 和精确文件名 checksum 已核。版本准备首轮因 SFTP 换行比较退出 1，限定归一复核后才改版；原证 Temp/g005-b51-index-te49o8us。终审误读 identity.json 后补读真实 delivery-identity.json。安装及真实端仍后置。

完整功能批集中审源码、消费者、夹具和精确参数，再以唯一 index 候选做相应插件的规定检查，普通 scoped Git 闭合，末批累计版本、包身份与试行 Release 核验。现任执行独占产品、execution、index 与 scoped Git，总控独占 plan/README 及终审。保护两仓既有 mixed、六份 dist、事故锁与用户窗口。安装、Reload、正式 Host/UI/MCP 和真实服务器联合验收仍后置。前批历史按下文与原提交/候选保留。

## B45 已闭合

两个 SFTP 查询的项目身份核验随 SE 6d92b0df、532 试行交付；六入口矩阵通过。准备脚本语法错误及原 create 422、限定修订后的实际下载和网页客户端验证保留于 SE a8f718f6 同路径及 Temp/g005-b45-index-1796211512291，未安装或连接真实 Worker。

## B44 已完成：Release 网页检查与本地中午更新

SE 6518eb16、531/127 试行发行与真实网页客户端已终审，Latest 483/118 不变。每运行 Host 每日中午一次，错过不补，手动检查及包校验保留。平台文件名识别首败、限定修复、28 个有效用例与包验证保留于 SE 6d92b0df 同路径及原 Temp/g005-b44-index-1796209898079。安装和真实现场仍后置。

## B39–43已完成：十项与530试行交付

用户“全做”的十项已完成规定检查、普通scoped Git及累计530试行交付；不是当前待办。完整初查依据/方案/逐名argv、准备误查及各阶段原文保不可变SE6518eb161342d90778490690dcb636b45143fd70与2d7c97da2b7e5df3cac211f0e6ff4fcd17a46615同路径/execution、各原Temp，不移删。四批和B43均planner8/jobs0/prereq[]/hooks0、build8/Panel模块及实际render3VM/精选输入原bytes终审通过。

| 批次/提交/候选Temp后缀 | 已交付行为与实际检查 |
| --- | --- |
| B39 94c63ddc/7M；g005-b39-index-8f58cac2 | 本机journal重载结算、无plan限流安装停止、初始状态栏；保未完成原批门禁。15例通过，build08-32-46-133Z-34448。只读误查旧panel脚本exit1保留。此时无自动联网，后由B44新授权替代。 |
| B40 8bacf0b4/6M+1A；g005-b40-index-qgixjy4h.z41 | 四SFTP读取前后核owner/root/client/Worker且不加sync权限；history根/child/两JSON物理边界、合法内部链接保留。A1及B三旧例通过；新例OS文件symlink EPERM/exit1/no timeout，限定精确realpath假对象fix1单例通过，原已过项不重跑。目录Junction真实、OS文件symlink未验。build08-46-26-891Z-16524。 |
| B41 4fde6d1b/5M；g005-b41-index-brb33eux.35q | history子目录stat仅ENOENT缺省、其他错显path/cause；局部来源标记保带worker_id本机日志，真实Worker/runtime/native_state优先，远端空错不读本机同名。六例首轮通过，build08-58-24-416Z-42736。 |
| B42 92cee358/5M；g005-b42-index-2yjzlnwa.wye | 失败窗口/排序优先有效完成时间，缺无效回退updated；native父workflow取失败子项时间，inspect用同轮context且不混入其他行。静态补inspect遗漏并撤未调用recovery改动，非行为首败；两例首轮通过，build09-12-32-646Z-3564。 |
| B43 2d7c97da/12M；g005-b43-index-lheddiua.b0s | limit/lines非负安全整数、保0/未传；本机readTail真实尾行且保终止符/空白/CRLF。A5/B1六例首轮过，build09-20-37-724Z-47076。仅四版本值529→530，一次package09-26-35-416Z-15596十三门全0/no timeout/treeconfirmed/jobs[]、371政策项/305模块2入口闭包/362运行文件bytes/CRC身份/三类定向秘密通过。误取旧脚本和候选非Git diff129原错保，真实仓diffcheck0。 |

各run日期2026-12-02。B43闭合HEAD=origin/master2d7c97da/index空；SFTPd95c3ee复用127。[530试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.530)一次create0绑定2d7，prerelease=true/latest=false/draftfalse；VSIX3194224字节/SHA3bf2d8fced6499ad910b62ce0887eb95e5e8dc344038f4af0814468499a63b16，精确basename两空格UTF8 checksum97字节/SHA4c69d01eb6bd8bb89f2031f4f56e7a96cf6d36f8eb031598d4262e5558300c99。真实tag/恰两uploaded资产、read-Rt5zmc下载逐bytes/ZIP CRC身份通过，Latest及权威tag483/118不变。

B43实际客户端523/123首403 retryAt09:55:12Z；期限后fix1 checkedAt09:58:12.287Z再403 retryAt10:41:11Z，两次exit1/no timeout原证保留。新期限后限定fix2于10:41:38.367Z及530/127组10:41:39.155Z均exit0/up_to_date/两updateAvailablefalse/不降级，原delivery-release-*在B43候选，不称首轮全绿、不重跑。

现行完整功能批流程：连续实现必要消费者→root审实际index/hunk及精确拟测名/argv/依赖/副作用→唯一index候选四环境隔离/清Git变量/复用依赖→planner/build/Panel与规定串行行为→终审→版本/package（运行交付需要时）→冻结三docs随普通scopedGit→试行Release实际源验证。总控独占plan/README/终审，执行独占产品/test/execution/index/Git。真实失败原证保，定向裁定，不超时重试、不逐helper测试/备份Git或metadata提交。SFTP未改复用127；不得提升Latest483/118。现场安装/Reload/UI/MCP及延期竞态后置。

既有排除项不重复算新缺陷：SFTP自有SQLite缓存写入已披露ownCacheWritesOnly，MCP注解是否须补说明尚无契约定论，未证写科研目录或事故；历史unknown当预约、未证项目内跨outputDir违规、无producer旧cache、退役Hub/Draft/result/科研链、纯理论特殊文件。已查公开查询/PLAN/配置Worker/文件日志传输更新，未穷尽每个Panel/Agent现场。只读宽输出截断后补必要段、误查src/mcp/query/ProjectQueries.ts exit128后改实际src/mcp/ProjectQueries.ts，原错保。不作科研结论。

本文cap18000字、90%=16200前整体语义归并；execution cap12000/10800执行独占。本次归并已决B39–43重复方案，原文保上述不可变提交/原Temp；更早18e615e7/98850893/69b16838/312f3cfd同路径按需取。原始证据不改，不新档案或metadata Git。角色空闲遵全局事件规则，不索ACK/轮询/新监控。
## B33–37既有九项交付

九项按五功能批终审、普通Git及528试行交付已闭合，不重开。完整触发/行号/方案、逐例名/argv、包及发行证据和真实首错保不可变SE `4fde6d1b93aac6549554d97aa0a2d4ac5387a3ab` 本路径/execution、SE18e615e7/98850893/69b16838及各原Temp，不以归并替代原证。

B33日志空白/真实换行/单轮full任务rows，保远端空错不回落本机：SE36aaba676f3b17d2014b91405d3ab843dcf2f0e1，6M/5例，Temp/g005-b33-index-4hi7khn3。B34本机history outputDir/深层产物与合法链接/循环边界：SE00c87e18156d97de7f25accc9eaa1778a5ea2116，6M/4例，g005-b34-index-wyq7wakh。B35真实manifest文件/type/stat、可选JSON仅ENOENT缺省且格式错显，保合法files及旧未调用cache契约：SEefa6502103dfe99ca6a2760cf8e08eede960da28，7M/6例，g005-b35-index-P2hUxW。B36三个Host BOM解码保原bytes/hash、非法UTF8 UI拒/API base64及4MiB/stream：SE988508939f8a13b3482627b5348381cd7e61215d，5M/6例，g005-b36-index-pi4Hdv。B37原生取消cancelled/token/digest schema且保成功/error/零delete：SEfcb35736eb265b17b8fb48072bf011b4dd1d715e，8M/2例，g005-b37-index-iGL6iO。

各批build8/Panel模块及render3VM、精选输入原bytes均终审。B33 junction首Path null/exit1→字面路径fix1；B35字符串input配buffer编码首ERR_UNKNOWN_ENCODING/exit1→Buffer fix1；B36 HEAD读取超默认buffer首错→定向buffer修正；原错原位，行为最终通过，B34无本批首错。不复活旧Runtime观察/无producer缓存、不把unknown预约或未证跨outputDir违规计缺陷。

[528试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.528)绑定fcb35736，VSIX3193353字节/SHA256 `2b8d32241a658ab2d4656073c3485a051e223fa1e4bd24f870d95fb4ad94e230`，checksum97字节；一次package13门、371项政策/JSONC305模块2入口/362运行文件/CRC身份/三类定向秘密核符，真实tag/两资产/下载逐bytes通过，SFTP复用127。首隔离APPDATA缺gh认证exit4未create，fix1继承原认证成功；客户端523/123过，528/127首403限流exit1，服务端retryAt02:58:45Z后仅第二组于02:59:09.941Z一次通过/no downgrade。原delivery-release-fix1-*和delivery-release-client-trial-fix1保B37原根；Latest483/118未变，无安装/现场。

## 当前源码、职责与接续

### B38 已交付

B38 移除激活和半小时更新检查，保留手动检查及安装事务。SE 529 绑定 18e615e7。13 例、构建、面板和打包通过。Git 准备时文档换行差异导致首次比对失败，规范 LF 后通过。首次创建试行版返回 HTTP 500，查明槽位和标签为空后一次补发成功，实际下载与客户端通过。后续 B44 引入网页更新源和每日中午按需检查。包身份、原始错误、精确命令与验证记录保存在不可变提交 4943df79 的本文件和 Temp/g005-b38-index-WSk4Mv。

两仓为普通Windows原树，非Pi/managed/自制container，不套worktree/PR。

| 仓库 | 根及既有origin | 已push/fetch闭合master |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `6d92b0df546834e4fbb51bfc9271e3d2eb5485de` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a` |

两仓实际HEAD=origin/master、index空已核；大量原mixed工作树保留，不能当已发候选。B32提交精确SE14M/SFTP2M，B33/B34各SE6M、B35为SE7M、B36为SE5M、B37为SE8M，无D/dist/包/报告/其它mixed。Git后纯发行状态登记仅工作树保留、不另stage/metadata Git；既有发布源码/固定candidate/原VSIX不被新状态文字替换。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a234b6-8ce7-7b00-8234-a15e8ea16ce8/local` 独占 plan、代次索引与终审。B69 推送后前任执行 01a23a77 达到自然接替条件（6 次压缩、post5 峰 300007），已停写，无在途动作。现任唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23b74-b61e-77d1-a6a3-feabfaf4a347/local`，已核实实际与配置均为 Terra/high、0 次压缩，已交付完整背景回执。从 B70 的原候选承接产品、测试、execution、index 和经授权的 scoped Git。旧聊天与证据保留原位；前次交接见 SE 95a630b2 同路径。

旧执行01a23120真实10压缩/post5峰300042自然触发，SFTP Git完成、SE commit前停止所有写并释放，无在途；新执行真实resolved/turn Terra/high双match/continue、0压缩、完整背景回执与标题实核后，总控正式交权，未重放SFTP。原root此前6压缩/post5峰299645时双match/continue；后续接替以本节最新交权为准。旧root01a22fdc与旧执行rollout有引用/物理安全未证均原位，不归档/移动/删除；退休角色不唤醒、不新增角色。通用接续仅按caveman真实阈值。

原每小时automation已在开发交付完成后的心跳按当时调度器要求删除；本次不恢复或另建自动检查。完整派单后仅等必要事件时总控可角色空闲，不索ACK/循环wait/poll/新监控。

## B28–32有效历史与527/127交付

B28整批上传校重/server.id、B29精确产物与未派任务/空树、B30远端日志/启用Worker/PLAN回包、B31profile配置、B32分支产物下载均已终审及普通Git闭合。完整方案、7/7/5/4/4例各自原argv、源码SHA、包身份与真实发行证据保不可变SE `92cee358f68fa189035ba45aa9b4343fad8b906e` 本路径/execution、SE69b16838/fcb35736及原Temp，不重跑或删搬。B30首轮1过1败exit1/no timeout，fake漏mcp.operation且总控漏识；同败例限定fix1通过，原错保g005-b30-index-2x_60eoq，不称首轮全绿。

B32两包各一次package，SE13门/305模块2入口、SFTP25语法/AST/闭包与真实tag/两资产/下载逐bytes/客户端均已通过，原根Temp/g005-b32-index-42tued0n。SE527→69b168386766e34ca2030166a4b9408258fcd1e1，3192742字节/SHA add2d5663394eef9bd67d191a0f7a8487f74146182c5253128342bfad1e4018f；[SFTP127](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.127)→d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a，351430字节/SHA161aec80525b785e9492c7b907842050f5e8ea30c20993b326628ea2c9c5833f。SE1944输入bytes同，SFTP188中版本两项bytes同/其余CRLF等价，不冒称全工作树同；trial/latestfalse，Latest483/118不变，未安装/现场。

## 保留的联合验收与版本事实

实际磁盘已装SE523/SFTP123各一次，未Reload；Host当前运行版本未重新发现，不能推断即523/123。523缺jsonc ./impl/format的单次真实MODULE_NOT_FOUND反证保；17A自包含ESM修复及真实parse/format/modify已纳524以后包，未替换已装目录，不称523可用。524/124至532/127均未安装。此前各包/试行发行原证按SE69b16838同路径及Temp原指针取，不重包/重装/追历史证明链。稳定simpleex-mcp仅核文件与resolveMcp导出，未握手。

B28–32之后保留的联合验收仍为本人安排安装、用户Developer: Reload Window后真实Panel按钮/布局、Host/API/MCP及延期竞态；上方B39–43十项源码及试行交付已完成，现场结果仍未验。本轮不代安装/Reload/关窗或启动另一副本。每目标版本最多安装一次、同版跳过、不force/不降级。将来UI仅专用安全根 `C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use。真实Worker/远端部署未授权，不以包和假端补为通过。原业务CLI/shim/Draft/Hub/科研自动Git/result_*保持退役，Q11宽泛guard结论撤回，S2后置，不恢复科研结果引擎。

## 继续有效的保护和检查边界

六项原保护 dist 已由用户明确允许检查并提交无误内容：dist/cli/ExecutionContext.js、dist/cli/commands/result.js、dist/cli/errors.js、dist/features/Results/ResultParser.js、dist/features/factories/ResultsFactory.js、dist/mcp/Server.js。不丢弃改动。两仓所有mixed、Temp/candidate/junction/脚本/样本/日志/VSIX/SHA/reports/rollout/事故锁原位，不清理/移动。普通scoped Git仅已批准功能批，真实failure/remoteadvance/hook失败停报；不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook，不新metadata周期。

B1事故树Temp/g005-batch1-index-tkjqy9nc误启>=304jobs、303完成203过100败/overall1，完整childtree与WSL未知、BUILD_LOCK_UNSETTLED不解锁/重启/重试/追全仓。completedJobLatestSync20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验，workerPreparationPipeline唯一8项例外已用尽，不用等价新例绕过；B3 fake50001非性能不重跑，B9十个误备份保原Temp不再复制。

有新授权检查才按精确名/argv/依赖/副作用审→唯一index候选四环境隔离/清GIT定位变量/依赖复用。单Node/单文件内外20秒、同一时刻仅一Node/Python行为进程，超时停止不重试，不泛跑全测/WSL/新增性能。Python仅提取必要函数/import，自有.py保留，spawn<=10秒/windowsHide/status0，不长python-c/完整AgentScheduler import-exec/wait_for_plan_queue循环；Windows存活判断用可注入替身。SE必要build及Panel模块/实际render3VM门保留，复用未变有效证据。

未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、/root/autodl-tmp/zlk/MultiModal、原Agent/tmux/隧道、未保存final.md/Generic Untitled-1/Response to Reviewers.tex和默认API稿窗。

任何未来删除设计/执行仍须本人两页完整路径确认、真实节点/路径/固定类型/内容、安全根及直接父目录规范解析，cd核物理父目录后仅./直接子项；变化重审，链接/越界/机器状态拒绝。历史PLAN/owner/资源登记仅提示，不阻断已确认精确路径；旧真实执行器未知只查原请求、不重复发送、不PID扫描。专用.simple-sftp-staging/d-identity/{0,1}为可受控isolate后核状态并独立双页审的传输暂存，但不绕真实protectedPaths、锁/journal/代/路径/槽/非覆盖/直接父目录；兄弟锁/identity父/全staging/AgentWorker机器状态不成目标。当前没有任何真实删除授权。

产品继续保精确项目/分支/Worker/command/范围与真实cancel/error/unknown/partial，不以bool/token/回放替代原生人审；Q17退役deferred只保历史不删/调度，started仅本机发起、returned保真回执、unknown不重发；Q26 HEAD完整binding.failures只证源码绑定不证科研/完成/Git写。已证完成、范围勾选排除、已闭合MCP范围与退出租约不重复修，不新身份/指纹/冻结/缓存/回退/轮询框架。
