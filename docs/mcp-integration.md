# Windows MCP 接入

### 注册当前项目

在 SimpleExperiment 面板的「运行环境准备」中，选择「注册项目 MCP」，再选择 Codex、Claude Code 或 Google Antigravity。插件使用已安装的稳定 `simpleex-mcp` 启动器绑定当前项目；已有同一项目的配置会显示原名称和停用状态，不会重复添加或自动启用。名称冲突时使用新的名称。Codex 写入用户配置，Claude Code 写入当前项目的本机配置，Antigravity 写入当前项目 `.agents/mcp_config.json`；已打开的客户端按提示刷新或重新连接。注册与「管理 AI 项目授权」分开，注册不会授予项目操作权限。

如需其他支持 stdio MCP 的客户端，使用 Node.js 启动已安装的稳定 `simpleex-mcp-launcher.cjs`，参数为 `--workspace` 和项目绝对路径，并按该客户端自己的配置格式填写；不要引用扩展的版本目录。插件不会为其他客户端猜测配置路径或自动安装。

MCP 连接指定项目的 VS Code 窗口，与面板使用同一 Local API、任务队列和普通文件来源。VS Code 需要打开目标项目并加载 SimpleExperiment；旧业务 CLI 已退役。

最新一批核对剩余32处，新增“重新核实/审核旧产物”的真实拒绝预览1处，当前80实点、31预览、31待补测；8处选择器引用、4处无入口兼容代码及25退役另列。修复输出目录缺失时外置CSV漏审和模式切换漏项，存在性查询失败仍阻断、不存在文件不进入隔离目标；部分提交数量及复核按钮名称同步真实队列，审核进度不再显示undefined。最终源码实机准确显示1个可执行、另1个隔离暂停；可执行任务2756ffce0c0ae29a5afca1421cd5f467退出0、声明产物完整、完整日志clear、verified。永久删除未执行，尚缺本人操作4、外部目标8、用户暂缓1、旧对象5、特定状态13，详见[日常点击清单](manual-acceptance-checklist.md)。源码修复与8套件组合回归已完成，安装版和MCP版本保持0.5.512，未打包或安装更新；最终恢复MultiModal同版Agent @52。

2026-11-16继续验收的源码修复尚未打包：PLAN目录保存后立即刷新目录和监听器，公开列表先完成刷新；PLAN与结果目录读取当前项目文件夹设置；取消记录不再当作错误；原始结果查看使用关闭后释放内容的只读虚拟文档。开发宿主已实测目录切换、新文件发现、取消记录及只读预览。完整330作业通过，后续仅预览文案补跑三个受影响套件通过。安装版及MCP仍为0.5.512，没有再次安装或更新正式Latest。

本轮继续核对剩余47处，补齐取消提交、同请求重试及异常页重载3处完整实点。当前179处源码命中为80实点、30预览、44未实测、25退役；44处另列8处选择器引用、4处无当前入口代码，实际待补测控件模板来源32处，包括本人操作4、外部条件8、暂缓更新1、旧对象/本机调度5、特定错误/等待14。已修复恢复标记和日志诊断丢失、取消后仍可重试、异步取消分类及payload读取错误。GUI重试沿用原提交标识，仅派发1个seed42软件控制任务，真实退出0/产物完整/完整日志clear/verified；最终源码面板ready、sectionFailures为空。验证为286项build加最终4套件补跑，不冒充最终源码330项重跑。引用与兼容代码不当作独立待点按钮，也未自动退役，精确条件见 [日常点击清单](manual-acceptance-checklist.md)。未打包、发行、安装或更改全局MCP配置，最终恢复MultiModal 0.5.512 Agent @45。

## 启动与授权

安装支持 MCP 的 Windows 版本后，稳定入口为 `simpleex-mcp --workspace <项目绝对路径>`。在 Codex 中注册 stdio 服务，配置命令目录内的 Node 启动器，避免依赖不断变化的扩展版本目录。

```toml
[mcp_servers.multimodal]
command = "node"
args = ["C:/Users/ZLK/AppData/Roaming/npm/simpleex-mcp-launcher.cjs", "--workspace", "D:/GitRepo/MultiModal"]
```

命令目录由安装器读取实际 npm global prefix。上例路径需替换为本机安装器报告的目录。每个 MCP 连接绑定一个项目，多个项目分别注册。每次调用前重新核实该项目的唯一存活实例，同版本 VS Code 窗口正常重载后自动读取当前实例，不重试已经发送的写请求。同项目同时打开多个窗口时必须指定 --instance PID:STARTED_AT；显式实例或 discovery 文件绑定保持固定，不自动替换。插件升级改变运行版本后需重新连接 MCP 加载配套版本，业务请求在版本不符时拒绝发送。

在目标 VS Code 窗口的“运行环境准备”点击“管理 AI 项目授权”，或执行同名命令，为当前项目统一授权实验、同步、Agent、配置和结果五类操作。授权保存于该窗口工作区状态，可用同一入口撤销；新调用仍核对当前项目和实际目标。撤销不会自动停止已接受的工作流。也可按下文“项目聊天代理确认”启用项目通道后，通过 MCP 客户端本人确认完成授权或撤销；普通 Local API 不接受批准标志。

服务器、隧道、Conda 和 GPU 配额按项目保存；其他项目的设置不会随当前项目修改。旧共享设置可作为尚未保存项目配置的初始默认，需检查后再使用。队列、结果、同步范围及授权也按项目保存；本机全局资源前缀仍由相应全局配置决定。`worker_configure` 修改当前项目的指定 Worker，执行前须由本人确认实际修改。`gpuCardOverrides` 是按 GPU 编号的完整映射；字段留空继承，空映射清除覆盖，逐卡并行数 0 暂停该卡。返回的 `worker` 是本机保存结果，`gpuQuotaPolicy` 和 `project_state` 的完整状态区分未发送、未确认、失败及服务器已接收；保存本身不代表远端已接收。

同步范围使用当前项目自己的窗口；分支先用 `branch_open` 打开并连接其项目实例。`sync_scope_read` 读取 local 或 workers 的当前选择与排除，`sync_scope_preview` 只查询明确给出的 Worker，`sync_scope_save` 在窗口中展示项目、目标和范围供本人确认后保存。相关 `configuration_set` / `configuration_reset` 同样需要原生确认并展示操作后的实际生效范围。以上范围工具及配置写入先返回请求回执；以回执中的 `operationId` 调用 `operation_get` 获取最终结果或错误，回执本身不表示保存完成。

本地已扫描到 PLAN 时，不要求接入配置或重新跑旧引导来识别项目。隧道连通不能证明当前项目的 Agent 已准备好；检测到端口连接了其他项目 Agent 时，横幅显示实际与预期项目路径，并提供“部署本项目 Agent”。需要两个项目同时在线时，先为它们配置独立端口；不自动切换、重启或迁移服务。

可运行 node scripts/mcp-codex-config.js <项目绝对路径> <simpleex-mcp-launcher.cjs绝对路径> <服务名> 生成 Codex TOML。生成器对普通具名工具逐项设置 approval_mode = approve，其他工具保留 prompt；不会直接修改用户的全局配置。参数来自当前 [OpenAI MCP 配置文档](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) 与 [配置参考](https://learn.chatgpt.com/docs/config-file/config-reference)。插件宿主仍独立核对实际目标。永久删除与覆盖清理由原有路径审核页确认，MCP 只预览和接续已确认请求。

## 工具与完成状态

`branch_forget` 用登记类型和项目 ID 选择项目，仍由 VS Code 原生确认；只移除登记。`plan_stop_clear_batch` 接受明确的 `planFiles` 或 `all`，复用面板的整批确认及逐项结果；保留 PLAN、产物和已退役的延期历史。行结果中的 `stopResults` 保留本机发起停止后的观察：`started` 不证明远端收到，`returned` 带实际返回值。`branch_local_summary` 主动读取各登记根的本机队列和完成事实，`branch_verify_head` 用登记根及精确 PLAN ID 核对现有源码清单与当前 HEAD，均不执行科研分析或 Git 写操作。这些工具先返回请求回执，以 `operation_get` 读取最终业务状态；取消、部分完成和错误以实际结果为准。

`branch_verify_head` 的 `ok` 表示提交树与清单匹配。仅原运行提交已记录且与 HEAD 相同时，`sameRunCommit` 才为真。若 `provenanceCommit` 为空，原运行提交未知。任务是否完成仍以实际执行与产物确证为准。

0.5.498 对项目读取核对实际 Agent 根目录，并在服务端处理前检查绑定路径。共享端口指向另一项目时返回明确归属错误，不能把另一目录中缺失的文件当作本项目产物反证。产物查询将 experiment ID 映射到 PLAN，限制到原任务，读取完整结果列表；未核实的当前结果明确报错。双向切换、实际服务端 403、完成保持及产物列表/检查均已实测；精确停止没有新增健康或版本前置条件。

`tools/list` 返回当前 API 支持的具名工具和参数 schema。常用流程为 `project_status`、`project_authorization`、`plan_list`、`plan_save`、`plan_preflight`、`plan_run`、`plan_run_batch`、`operation_list` 和 `task_list`。保存须在宿主确认实际项目、路径与全文；批量运行须明确选择全部或具体 PLAN，并在宿主确认，提交回执不代表任务完成。分支文件保存需连接该分支的项目窗口。Agent 操作使用精确 `serverIds`。SFTP 文件工具使用配置中的 Worker ID，主机、账号、远端根和本机工作区由宿主填入。

`plan_run` 的操作回执表示提交进度。用主动任务查询取得实际运行和完成证据。科研结果收集入口已退役；普通声明产物通过现有 artifact 工具读取。`project_state` 默认返回摘要，传入 `detail: full` 可以读取完整面板状态。长工具请求先返回 mcp- 操作 ID，通过 operation_get 取得完整结果；状态是工具请求的状态，不能用来证明训练完成。原生 PLAN 提交仍通过 operation_list 与 task_list 查询。完整结果仅保存在本窗口内存，持久记录只保存回执元数据，重载后不会伪装恢复原始指标。业务错误保留原 API 详情，不自动重试写操作。精确停止单个 job 用 task_stop，停止整张 PLAN 用 plan_stop。

`experiment_monitor` 可传 `includeObservation: true`、精确 `workerId` 和任务 command ID，按需读取任务、已核实归属的显卡与最近 `lines` 行日志；`lines: 0` 不读取日志。三部分各自保留来源或错误，显卡采样时间与任务观察时间分别给出，陈旧显卡明确标记。面板可由用户主动分享所选任务、显卡或可见日志引用；本项目窗口内的 AI 可通过 `panel_shared_reference` 取得最后一次明确分享的引用，切换项目后失效。日志查询受原 Worker、文件身份和可见字节范围约束。

`task_observe_changes` 首次返回 observation，再在同一项目和 Worker 范围传回该对象可比较两次主动观察；查询不完整时不将缺席当作消失。失败分组已退役；可通过任务查询读取真实退出码和结构化故障，并按任务读取原日志。

验证轮次面板和 `research_rounds`、`research_rounds_change` 共用当前项目的持久化状态。先读取 revision，再新建轮次和基线；基线记录当前仓库的实际 HEAD 与工作区是否有未提交修改。创新点和组合指定同一基线，组合列出全部来源节点。节点名称、创新说明、手写结果摘要及依据链接可分别编辑；这些文本不等于运行或产物证据。参数行从保存的 PLAN 矩阵按零起始索引选择，已有行记录实际类型和值，重复值仍保留行号；重新选择某份 PLAN 只替换该文件的选择。revision 变化时应重新读取后编辑，面板也接收当前窗口的更新。写入沿用项目的 experiment 授权，不启动任务或执行 Git 修改。

`research_rounds_change` 的 `declareRound` 一次声明基线、创新节点和明确选中的组合，组合按声明键引用同批节点，支持前向引用但拒绝循环。基线取当前 Git 身份；同一 `requestId` 和相同声明可安全重试，内容不同则拒绝。`deriveNode` 从已绑定节点冻结新版本来源，按 `combinationIds` 只派生选定组合并替换该来源；结果列出新旧对应及未选组合，稳定请求可安全重试，原运行和原组合保留。`research_prepare` 以一个本机审核批量创建或复用所列登记工作区；只有显式标为就绪并通过代码核验的节点才绑定；同批组合的来源按冻结 SHA 解析并先绑定，不要求事先绑定或等待运行，未实现和失败项单独返回。

`research_fixes` 只接受来源已绑定历史中的完整普通提交，`preview` 对每个目标显示选定修复与目标版本，`start` 在确认后为各目标创建独立工作区。`batchContinue` 分 `ready`、`review` 阶段集中审核，冲突留在对应隔离目录处理；提交前再次核暂存树。`batchApply` 集中审核已完成目标，逐个按冻结身份快进并更新节点绑定，其他历史运行不变。单个操作亦可用 `continue` / `apply`，结果未知先观察原工作区，不重发。所有真实 Git 写入仍须原项目授权与本机确认。

节点卡片或 `research_bind_code` 可核实并绑定该基线下已登记分支的干净提交；组合绑定冻结每个来源提交，并检查目标包含基线与全部来源。该检查只证明 Git 提交可达，不证明科研效果。来源后来更新时原绑定保留旧提交；需要新版本时重新绑定。`research_matrix` 列出并预览已绑定分支的 PLAN，再用 `research_rounds_change` 保存所选行；面板可直接在节点选择。无矩阵的普通命令是一行。`research_run` 使用该绑定提交和节点已选 PLAN 行，显示实际展开的命令、参数、输出及已有产物确认，然后进入原分支队列；它要求 `confirm: true`、原有项目授权和本机确认。重试应复用 `requestId`。入队不代表已经运行；`research_observe` 或卡片查看状态可主动查询，`research_log` 读取准确任务的 Worker 日志尾部，现有分支文件入口可查看声明范围内的文件。

`research_schedule` 管理轮次的单 seed 待派清单：先设置明确 seed、预算与节点参数行，再预览 Worker、GPU、命令和输出；`submit` 须经本人审核并走原有分支队列及产物确认。已提交及状态未知项不由调参改写。多卡属于同一 Worker 上的一个任务：仅在目标及同机同准入域中已有 Scheduler 支持组协议时派发，任一卡被占则整组等待；旧 Scheduler 遇活动多卡组会暂缓新准入，旧任务仍可查询与停止。它不是跨账号物理隔离保证。插件不自动部署 Worker 或 Scheduler；项目训练命令自行使用收到的 `CUDA_VISIBLE_DEVICES`，不得假设插件替项目配置分布式训练。

`research_tuning` 的 `preview` 指定节点、各自保存的 PLAN、单 seed、共同固定条件、可变维度与预算，按 PLAN 保存的键、标量类型和值匹配，返回准确行、缺失或歧义以及按预算排序的可执行选择和备选；已确证可复用运行不占新运行预算。各节点未指定维度有差异时单独列出，不能当作相同条件。草案缺少资源设置时需补齐优先级、显存和卡数。整数和字符串不互换，整数 0 是合法 seed；浮点数按 PLAN 返回的类型表示传入。确证且代码、PLAN、参数及命令一致的旧运行会列为可复用，明确要求重跑才创建不同意图。`propose` 的建议须逐项引用节点运行的准确任务日志或该任务已确证输出内的 Worker 文件；文件是本轮读取内容，不自动证明历史内容未变或科研效果。`approve` 重新读取所选建议的来源，核对本机显示的参数、版本及预算并由本人确认后，将所选行加入同一待派清单；使用稳定 `requestId` 安全重试。建议之外的条件保持固定，不自动增加 seed 或派发。PLAN 变化时原条件的未派项明确排除并保留快照，已提交项不改写；参数不在保存的 PLAN 中显示缺失，先由用户编辑 PLAN。观察、文件读取及提交仍要求各自已有授权和本人确认。

`research_compare` 指定比较的节点对、单 seed、共同 PLAN 条件、指标及 JSON 路径或 CSV 列与数据行，并逐节点指定准确运行、任务、原 Worker 和声明输出文件。它在本人确认后读取当前文件，返回任务、代码提交、文件路径、内容摘要与读取时间；只有完成确证且完整参数一致的两侧计算差值，条件不同标记不可比，文件未核实不等于零；数据、配置及代码中未记录的其他条件不会自动视为一致。当前文件不证明历史字节未变化。仅对点名比较中未指定运行的节点调用 `research_tuning` 预览最少缺项；已有匹配结果可复用，选择新任务仍须用 `research_tuning` 审核加入待派，不会自动运行或添加 seed。面板显示最近一次比较与各项来源。

`research_git_create` 从节点记录的基线提交创建并登记新 worktree，之后可在节点选择和绑定；指定完成的整合操作 ID 可从整合提交创建验证分支。`research_git_compare` 比较来源提交到目标提交；基线可选择原版本或当前祖先版本。若本地对象不齐或存在多个共同祖先，比较明确标记需要隔离准备，不能把空变化列表理解为无差异。`research_git_integration` 的 `start` 显示来源、目标、初步差异及新隔离目录，并在用户确认后仅从相关本地副本补齐对象。按返回的操作 ID 以 `continue` 检查并逐个合并来源；冲突留在原隔离目录，由用户解决并暂存，提交前展示实际差异并固定暂存树。来源完成后以 `apply` 查看最终差异并单独确认目标快进。创建和整合请求须有 configuration、experiment 授权及 `confirm: true`，并保留各次本机确认。提升祖先时，所选运行须有完成确证，其提交文件树与最终整合树一致；不同则可从整合提交创建分支并重新验证，再选择新的运行依据。其他链接仅作补充，原运行仍绑定原提交。中断后先观察原隔离工作区和目标，不能确认原操作结果时保留未知、不重发。该流程不自动删除隔离目录，也不自动推送远端；目标更新后需重新核实目标节点的代码绑定。

节点权重引用使用相对路径，可选择绑定本节点的一次运行；引用不是文件或运行成功的证明。`research_locations` 主动检查绑定的本机提交、指定 GitHub 完整分支引用及启用 Worker 的代码和所选权重内容；无法读取或核实的位置保持未知。`research_locations_file` 按明确 Worker 和路径列目录、查看当前文件或在本机同路径不存在时取回；本机确认和路径保护仍适用。`research_locations_publish` 只向明确选择且本轮确认有差异的 Worker 发布绑定代码，保留活动任务及原传输门禁；`research_locations_github` 审核精确目标后仅普通快进。`research_weight_sync` 可指定本机或 Worker 来源、权重和目标 Worker，核对内容、路径及活动任务后传输并回查；未选来源和目标时保留绑定已确证运行的原产物同步。其他节点共享路径已有不同内容时不覆盖，不自动判定科研效果。

`research_rounds_change` 的 `setVisibility` 只隐藏或恢复节点，组合来源、绑定和历史运行保留。`research_retire_references` 对所选节点已登记分支的本机或 GitHub 引用启动原生审核，核对原提交与节点绑定；祖先和其他提交不作目标。`research_retire_weights` 选择节点已登记的精确权重路径及本机、Worker 副本，先展示各位置和本轮声明引用，再使用既有两次本机路径审核。组合来源仅提示可能使用该权重；未登记引用和其他项目未知，各位置字节分别列出，不将别名相加。`confirm: true` 只能请求审核，不能代替本人确认；原请求结果未知时先查询，不重发。

`selectRows` 可带 `expectedParameters`，按选中行顺序传入 `plan_matrix` 返回的 combinations；若 PLAN 已变，保存会拒绝。空 indices 清除该 PLAN 的选择，不影响其他 PLAN。面板编辑只提交改动字段；同一字段已被其他位置修改时保留草稿，需用户核对并明确采用草稿后再保存。

`task_dispatch` 指定 job 时，`workerId` 是任务目标，`preparationWorkerIds` 必须列出当前全部启用的准备 Worker；窗口会展示项目、任务目标和完整准备目标供本人确认。授权缺失或目标变化会停止，不缩减正常准备范围。`quota_remaining` 仍使用既有全 Worker 范围，不传该字段。

在项目自己的窗口中，`job_artifact_status` 和 `job_artifact_sync` 使用精确 `planId`、`jobIndex`、`commandId`，复用面板的完成证据、当前勾选和排除范围以及全部启用 Worker。重试前须在原生页面确认目标；返回的长操作 ID 用 `operation_get` 查看实际结果。

仅一台启用 Worker 时，结果的 `syncRequirement: not_required` 表示无需跨 Worker 同步，`fileVerification: not_checked` 表示本次未核查文件；`completed` 只表示该操作结束。可通过 `task_list` 查看任务，在面板使用浏览产物查看文件，历史完成证据保持原义。

`job_artifact_stage_release` 使用同一任务身份和卡点所属的 `workerId`，核对实时暂存槽，经本人确认后提交隔离。使用返回的原请求 `token`、同一 `workerId` 和 `location: "worker"` 调用 `file_cleanup_status`。确认隔离完成后即可重试产物同步。结果未知时只核查原请求，禁止重复提交。

如需永久删除隔离副本，使用原请求 `token` 和同一 `workerId` 调用 `job_artifact_stage_review`，或打开面板中的隔离产物审核。核对完整路径并独立确认两次后才会执行永久删除。

审核结果保留原 token：`cancelled` 表示本人取消，`submitted` 表示删除已受理但尚未确认退出，`unknown` 表示原请求仍待核查，`failed` 显示已知异常，`completed` 仅表示原处理及当前路径状态已核实。请求执行错误仍保留原错误，不自动重发。

`task_recall` 召回指定 Worker、commandId 和索引的排队任务；`task_transfer` 明确提供正常准备所需的全部启用 Worker，并经原生选择与确认，先核实召回，再使用新命令身份派发。`task_rerun` 经原生审核后仅用当前 PLAN 再次运行指定的已完成任务。未知的原请求只重新核查，不自动重发；取消不会派发新任务。执行结束和声明产物完整是分别核实的事实。

`sftp_connection` 显示配套实例的实际连接错误和能力。SimpleSFTP 暂不可用时，SimpleExperiment 自身的查询工具仍可使用。

SFTP 上传、下载、Worker 间同步和下载范围保存会在当前项目窗口展示目标及范围，由本人确认。下载已保存范围时，确认后范围发生变化会停止。`sftp_transfer_reconcile` 和 `sftp_transfer_cancel` 指定原 operationId 与 operationInstanceId，并绑定原项目；恢复只观察原请求，不重发传输。长请求先返回操作回执，再用 `operation_get` 读取实际结果；未知状态保留为未知。

0.5.497 起提供 `tensorboard_status`、`tensorboard_start`、`tensorboard_viewer`、`tensorboard_stop`，均显式指定 `workerId`。启动与停止沿用项目 experiment 授权，实际写入前重新核验；查询和获取链接只读。启动、停止先返回操作 ID，随后用 `operation_get` 获取实际窗口、监听和代理核验结果。viewer 返回绑定当前工作区的短期地址，不自动打开浏览器；native 视图要求服务已经就绪。停止只关闭核实归属的专用 TensorBoard 窗口，保留实验、Agent 与 Scheduler。

管理窗口的 `branch_register_ancestor`、`branch_register`、`branch_create` 和 `branch_open` 复用 VS Code 原生选择与确认；授权撤销会停止后续操作，创建不会连接服务器。注册和创建返回实际登记记录及其规范项目路径；取消或已有目录的错误保留原语义。`branch_open` 必须指定当前登记 ID。

管理窗口可用 `branch_tensorboard_status`、`branch_tensorboard_viewer`、`branch_tensorboard_start`、`branch_tensorboard_stop` 指定已登记的 `branchRoot` 和该分支的 `targetWorkerId`。查询和链接使用该分支自己的连接与项目目录；启动或停止还须用户在 VS Code 确认本次分支、Worker、服务器和目录。主项目和分支曲线页面的原生入口如需启动服务，也会要求用户确认；取消后可手动重试。连接配置变化后应重新打开曲线或重新确认操作。

`branch_runs` 每次指定一个已登记的 `branchRoot`，在 VS Code 确认所列 Worker 和连接后主动查询，未选其他分支不会因此发起查询。`branch_task_recall` 仅召回原排队任务；`branch_task_transfer` 在召回确认后单独确认目标 Worker 和 GPU；`branch_task_retry` 只对指定失败或取消的任务启动审核。

`branch_file_read` 读取已登记分支内的本地文件，以 base64 分页返回；下一页使用上页的 `nextOffset` 和 `version`。登记或分支目录身份变化时需重新查询。 `branch_artifact_read` 则须在原生确认页确认分支、Worker、SSH、远端根和所选声明产物；回执只代表当前所选文件，不证明历史原日志来源。分支 PLAN 可用 `branch_plan_archive`、`branch_plan_archive_copy` 和 `branch_plan_restore` 在该分支自己的目录内经确认处理，不自动运行。`branch_removal_continue` 仅接续原审核中未发送且未受未知请求阻挡的目标，须在原生页面再次确认。

`branch_artifact_download` 按分支、工作流、Worker、原 commandId 和声明内文件路径选择产物，经原生确认后流式下载到分支项目的对应路径，不覆盖已有文件。完成回执包含本机路径与核实的内容信息；已下载后的来源复核失败会明确说明文件已落盘。`branch_artifact_read` 仍限于 4 MiB 内存读取。

归档恢复仅无覆盖恢复 PLAN 原文，不复制关联配置或参数等资产；运行前需检查依赖和输出路径。任务重试绑定所选协议 2 任务的原命令与声明，不会把当前 PLAN 的其他任务加入重试。

任务观察到精确退出事实后，VS Code 通知包含项目、PLAN、Worker、命令和产物目录，并区分声明产物是否已确认。通知本身不会主动唤醒 AI；需要时在当前会话中让 AI 读取任务及产物，再按实际证据分析。

0.5.496 为每个具名工具提供独立 outputSchema；0.5.497 修正实机发现的结果文件列表类型，路径使用字符串数组，允许原生 observedAt 为 null。结构来自同一业务返回值，不删减额外字段。顶层列表沿用 `{ "result": [...] }` 包装；`operation_get.result` 保留原始业务类型，按记录中的 `tool` 区分结果列表、停止回执、预检和同步结果。普通任务查询读取 `task_list.jobLifecycle`，包含原 commandId、Worker、执行状态、产物状态、退出码与本轮 queryState；CLI 视图的 `experiment_status.worker` 则是 `{ "id": "..." }`，不能当作同一扁平结构。

长工具返回 `operationId`、`status: running`、`nextTool: operation_get` 和 `receiptProvesExperimentCompletion: false`。查询区分本宿主 `observation: active`、重载后无法继续观察的 `interrupted`（请求状态 `unknown`）及 `finished`；`resultAvailability` 区分 pending、available 和 unavailable。完整结果仅在 `resultAvailable: true` 时可读，请求失败的原错误也可读取；`businessStatus` 与原始 `result.status` 表示业务结果，可与请求 `succeeded` 并存。请求成功不证明实验完成；实验以原任务退出码、声明产物及完成证据判断。不会重放中断的请求。独立 SFTP 工作区目标未配置时，`sftp_target` 返回实际错误。

`sftp_server_save` 支持 `enabled`、`sshConfigHost` 或 `sshConfigAlias`，返回及列表以 `sshConfigHost` 表示 SSH 别名；停用的配置可列出和重新启用，但不能设为活动服务器。`sftp_target_update` 可设置现有本机 `privateKeyPath`，实际连接仍使用工作区目标。

配置查询、设置和重置都使用目录返回的完整键，如 `simpleExperiment.showAdvancedCommands`；配套插件使用 `simpleSftp.*`。设置还需遵守目录中的 scope。21 项 MCP 定向回归覆盖真实路径列表、可空时间、非法对象拒绝和四个 TensorBoard 工具；另有 6 项 TensorBoard 宿主回归通过，包含撤销授权后写入前拒绝。此前候选结构对 0.5.495 宿主 55 次响应匹配，不等于全部业务通过；0.5.496 新宿主的 result_show 延迟结果被 SDK 拒收，原响应保留，0.5.498 新宿主已完成真实结果详情、导出和产物查询复验。

## 当前实现与验收进度

| 工作 | 状态 |
| --- | --- |
| 项目 MCP stdio、具名工具、宿主授权、Agent 与实验主入口 | 已实现，包含真实 stdio 的定向回归已通过 |
| 逐工具输入与返回结构 | 0.5.496 实测发现结果路径类型错误，0.5.498 两个宿主均核对 138 项声明，结果详情、导出、产物列表和检查及 TensorBoard 实机通过；未实测工具仍不计业务通过 |
| 同窗口 SFTP 文件树、清单、上传、下载、Worker 间同步 | 0.5.491 已实测相对路径、嵌套文件、子目录查询、整项目上传及专用文件下载，内容和未选文件范围匹配；跨 Worker 等剩余入口未全部通过 |
| 全量 CLI 能力对应关系、GUI 依赖参数化 | 已建立映射；保留 UI 的交互入口不计为无人操作通过 |
| 全部静态及动态人工入口实点 | 当前179个来源位置为80实点、30预览、44未实测、25退役；44中另列8选择器引用及4无当前入口代码，剩32个条件控件模板来源。补齐取消、真实单seed同请求恢复、异常页重载；永久删除/覆盖仍未代本人确认，安全设置、外部目标和未出现的条件分支不计通过 |
| MultiModal 单 seed 与通用项目真实验收 | 两项目均已实际退出码 0；通用项目 MCP 准备、提交、收集、导出及面板结果入口已实测；其余入口仍未全部通过，详见 manual-acceptance-checklist.md |
| Windows 试行打包、发布、安装与重载 | 0.5.512完整330作业、10门禁及VSIX核验通过；包3093143字节，SHA256 f14519d1db830b2a5bb1705334b5c0233734649e089ec75f191ca0c1f48c30bf。源码ea66876e已推送，试行Release远端同字节核验通过，已单次安装512；正式Latest仍483。两个原工作区宿主均512，CLI与MCP分别绑定正确项目；两项目Agent512实际准备通过，Generic Scheduler @6保留。安装版两个失败恢复入口已进入完整路径审核页并取消，最终服务恢复MultiModal512 Agent @33，原完成证明及日志核验通过。本轮没有再次打包安装；个人双确认、安全设置、缺少外部目标及其他条件分支仍不记为通过 |

生成当前源码入口与 MCP 对应清单可运行 `node scripts/entry-coverage.js <SimpleSFTP源码根>`。清单中的 mapped 只表示路由存在，实点和实际业务效果需另外核实。未验证项目不记为通过。

独立文件清理使用 file_cleanup_preview → file_cleanup_review，由本人逐页核对完整节点与路径；file_cleanup_execute 只接续后端已存确认，MCP 无 confirm/pathConfirmed/secondConfirmation 入参。PLAN 的原审核页保持不变。

通用项目示例在 examples/mcp-dl-acceptance。日常入口与 CLI 对应矩阵在 windows-entry-coverage.json；当前记录只证明映射，未实测项保持未实测。

### 首轮历史发行证据

Windows 试行版为 [v0.5.491](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.491)，源码提交 1c6c28543eda5f3f85f6358165c3d885451aad45。simple-experiment-0.5.491.vsix 为 3069307 字节，SHA256 为 967a174d54ea64f6f484c9d714211cd5dcff4bfd0ff3505834a5f0036a723fcc。最终 322 项串行回归、实际 ZIP 的 326 个运行模块及两个 Python 运行组件字节/版本/哈希、秘密排除和 vm.Script 均通过。完整记录为 simple_cluster/reports/test-workflow/2026-11-11T11-39-45-090Z-11984-package/run.json，实际总耗时 817771 ms；编译同输入命中且无重新发射，组装复用该产物。首轮 8 个测试模拟配置缺项失败日志保留，定向修正及最终完整检查通过，未修改测试期限或放宽生产校验。

配套 [SimpleSFTP v0.2.119](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.119) 源码 e951233b65a21836e176896640312ebbf67f323b，包 242565 字节、SHA256 cc246074e21df6c2e8c117555eefbfcfae3a6b4c55dc6e9d2105940addf408f4。首轮 cleanupHandle 的 WSL 子进程超时原文保留；准备 WSL 后原用例在原时限内通过，后续未执行项全部补齐，组合覆盖 69 个文件、465 项通过。两个试行 Release 均逐 tag 核对提交与资产，远端重下载与本机包一致。真实 ReleaseClient 仍把旧版更新到正式 0.5.483 / 0.2.118，对 0.5.491 / 0.2.119 不降级。

0.5.491 和 0.2.119 已各安装一次且用户已重载两个窗口、重连 MCP。本轮确认两项目绑定及五类持续授权有效，通知“不再提醒”确认值保持为 true。rjj8 两项目的 Agent 与 Scheduler 已顺序升级并核对 0.5.491 和实际源码哈希；共享端口最终恢复 MultiModal Agent @24，Scheduler @9/@15 与已完成任务 @12/@16 均保留。未更新其他 Worker，未改写 MultiModal 历史结果。

0.5.492 修复 MCP 准备未启动隧道、无 GPU 遥测时服务器列表缺失、普通停止丢失任务记录、终态 PLAN 标签及自动 GPU 容量提示，并修正配置说明和版本核验等待通知。新增定向回归通过；已安装，尚待本人重载后实机复核。普通停止的首次实机失败、剩余界面入口、清理本人双确认及授权撤销验收保留在 manual-acceptance-checklist.md，不能据既有两个成功实验宣称完整接入或全入口通过。

0.5.492 最终打包记录为 simple_cluster/reports/test-workflow/2026-11-11T13-03-31-166Z-48492-package/run.json：322 个串行作业及 13 个门禁全部通过，输入指纹未变，总耗时 835749 ms。编译同输入命中、emitted=0，组装复用已验证产物。simple-experiment-0.5.492.vsix 为 3069809 字节，SHA256 为 3e3682da568706e1520dd4cdeb5aaa130d7a6e55bcc802458777e57205c8878a；实际 ZIP 的 326 个运行模块、runtime 版本和哈希、秘密排除、包内容规范及 vm.Script 均通过。本轮没有再次修改配套 0.2.119。

[v0.5.492 试行 Release](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.492) 与实际 tag 均绑定源码 f04f2dab99e25e5cf51b217448509f6d5f374f5e，draft=false、prerelease=true；VSIX 和精确同名 SHA256 清单均已上传，远端重新下载与本机字节一致。默认未登录 ReleaseClient 的真实检查遇到 GitHub HTTP 403 限流，返回等待至 2026-11-11T13:59:12Z，未改等待策略或伪记通过。使用现有 GitHub 登录凭据进行真实网络请求、交由同一 ReleaseClient 解析，确认 Latest 仍为 0.5.483 / 0.2.118，对 0.5.492 / 0.2.119 不降级；记录 simple_cluster/release-verification/0.5.492/client-check.json 明确标注认证传输，不能当作默认未登录连接已解除限流。

随后显式执行一次 npm run install:latest，退出码 0，code 扩展列表为 0.5.492 / 0.2.119，稳定 simpleex --help 返回成功。安装后停止 SimpleExperiment 面板/API 操作；等待本人 Developer: Reload Window 重载两个项目窗口并重连 MCP。远端已完成本轮授权升级的是 0.5.491，MultiModal Agent @24、Scheduler @9/@15、原任务 @12/@16 保留；没有直接向运行中的 0.5.491 宿主混入 0.5.492 runtime。重载后继续新修复实机复核和剩余入口，不提前记为通过。

## 任务可用性与隔离恢复

`task_availability` 使用精确 PLAN、job 和 attempt 标记或撤销不可用。未派发 job 不要求 Worker 或 commandId。标记原因及确认与面板共用本人审核。

`task_isolation_recheck` 每次只复查一个受阻任务。传入 `planId`、`planFile` 和 `jobIndex`，可附原 `attempt` 和 `commandId`。未派发任务省略 `commandId`。如提示 `DIRTY_EDITOR_TARGET`，先保存对应文件，再重新核实。

分支产物隔离仅适用于当前工作区内已注册分支的本机任务产物。插件核对该分支绑定的独立控制根，只允许隔离 `work_dirs/`、`work_dir/` 或 `tmp/result/` 下的任务产物。需要移走文件时，请先在 SimpleExperiment 本人审核页核对目标，再在 SimpleSFTP 弹窗中逐项核对完整来源路径和目标路径，点击“确认隔离”。MCP 参数不能代替本人确认。隔离不授权永久删除，永久删除仍需单独经过两页本人确认。跨项目及远端分支的移走和恢复仍不开放。

传输忙碌或结果未知时，任务保持受阻。隔离执行或核验失败时，请核对原路径和 `clean` 隔离区，不能仅凭已确认或未提交任务判断文件是否已移动。解除阻断后，未派发任务按原后台调度处理。

`task_retry` 的原生确认列出实际任务 Worker 和全部启用的准备 Worker；授权须覆盖完整准备范围，但只重试所选 job。请求成功不表示远端任务已经完成。

## CLI 对应关系

0.5.492 已重载并完成真实准备：两项目分别经 MCP 建立隧道、升级 Agent/Scheduler，版本与来源哈希匹配，保留原任务和 Scheduler。配置说明、版本核验按钮及通用项目 CSV 打开已实点通过。实机发现的普通停止恢复后 unknown、运行父请求长期 running、ready 预检带 blocker 及命令注册缺陷，已在 0.5.493 修复并通过定向与最终规定回归，现场复验仍待完成。永久删除按本人决定暂不执行；授权撤销仍须本人操作安全设置，未记为通过。详见 manual-acceptance-checklist.md。

0.5.493 最终规定打包范围已通过：322 个串行作业、13 个门禁，输入未变；记录 simple_cluster/reports/test-workflow/2026-11-11T16-20-51-708Z-78620-package/run.json，825319 ms。编译同输入命中、emitted=0，组装消费同一产物。包 simple-experiment-0.5.493.vsix 为 3070455 字节，SHA256 7f3656adf080ec222d3277372b2c465e4c4b21aad0d10eb791166459b945392a；实际 ZIP 379 项、326 个运行模块、两个 Python 组件版本和哈希、秘密排除、包规范及 vm.Script 均通过。附加旧行数门禁的一项既存失败单独保留在验收清单，未算作通过；配套 0.2.119 不变。试行 Release 绑定 3a1c79e918ce30a50f5fa98f51ccd4184e4e9f06，远端下载一致；已安装一次并重载双窗口。版本/日志命令、ready 预检与新旧精确停止已实机通过；两项目 rjj8 Agent/Scheduler 均升级 0.5.493，最终端口恢复 MultiModal。原 Codex MCP 连接需本人重连，新官方 SDK stdio 连接已验证。旧接入检查和取消 PLAN 的界面误判留下一批修复，整体人工入口验收未通过。

| CLI 能力 | MCP 入口或保留方式 |
| --- | --- |
| project status、prepare、bootstrap、bootstrap-operation | project_status、project_prepare、project_bootstrap、project_bootstrap_operation |
| experiment 查询、摘要、树、健康、配置、日志、诊断 | 同名 experiment_* 具名工具；monitor 是单次查询，后续主动查询 |
| experiment run、batch、check、dry-run | plan_run、plan_matrix、plan_preflight；恢复提交传原 operationId |
| experiment stop | task_stop 精确单任务或 plan_stop 整张 PLAN，不能互相代替 |
| experiment retry、resume | 沿用所选 PLAN、checkpoint 与原审核流程；不提供绕开文件审核的原始 action 透传 |
| experiment pause | 原接口不支持或已退役，MCP 不复活 |
| plan list、filter、validate、matrix | plan_* 具名工具；显式 seeds 保存在 PLAN，旧 plan_build 已退役 |
| task dispatch、preflight、logs | task_dispatch、task_preflight/start-status-cancel，以及任务与日志读取；旧 task_analyze 已退役 |
| result、metric、compare | 通用结果汇总和跨版本比较已退役；使用任务产物、项目文件及 `research_compare` 查看可核实的科研节点证据 |
| artifact list、inspect、download | artifact_list、artifact_inspect；远端文件用绑定 Worker 的 sftp_download_paths，原始指标映射读取只入内存 |
| config、state | configuration_*、state_*；Worker 环境和 GPU 设置用 worker_configure；旧 flow 接口已退役，全局或底层 state 写入另需本人确认 |
| gpu、server、resource、tmux、panel diagnostics | gpu_status/history、server_list/test、resource_available、tmux_list/capture、panel_diagnostics |
| agents lifecycle | agent_* 由当前宿主解析项目和专用服务窗口；SFTP 底层 lifecycle 由同一宿主调用 |
| PLAN cleanup 与独立文件 cleanup | cleanup_* 与 file_cleanup_*；确认使用原生人工审核页或已启用的项目聊天通道，两次确认与执行检查一致 |
| sftp status、capabilities、server、config、target、transfers | sftp_*；修改全局 profile 或新目标需本人确认；server config-path 由 status 返回真实元数据 |
| sftp inventory、tree、stats、plan-logs、remote list-dirs | sftp_inventory/tree/tree_state/file_stats/plan_logs/remote_directories，全部绑定项目目录 |
| sftp upload、from-remote、download-paths、download-mapped | sftp_upload_files/upload_workspace/from_remote/download_paths/download_mapped，复用原传输业务 |
| sftp server-to-server、server-batch、fpsync、scope、handoff | sftp_worker_directory/worker_batch/worker_sync/download_scope/handoff |
| sftp project create | 现有 UI 创建或打开新工作区，再建立对应 MCP 连接并授权；当前连接不跨项目写入 |
| actions list、describe 与动态 UI action | action_catalog 提供真实宿主目录；已迁移的业务用具名工具，纯展示、Git 专项授权及未参数化交互保留 UI。safe 字段不是授权 |
| doctor | project_status、server_test、sftp_connection 的真实结果，不启动另一个 CLI 进程 |

`sftp_tree_state` 的 `empty` 表示目录本身没有直接子项。可选 `recursiveEmpty` 请求完整空子树证据；只有子目录均可访问且没有文件、链接或排除的子项时，结果中的 `recursiveEmpty` 才为真。

`artifact_inspect` 默认按 `artifact_list` 返回的精确 ID 查找；需要按旧文件名匹配时显式传入 `match: "name"`，同名多个产物仍需选择精确 ID。

`server_list` 仅列出已启用的 Worker；GPU 缓存不表示连接在线。Worker 日志从该 Worker 查询，空内容不会替换为本机同名文件。`experiment_list.limit` 和 `experiment_log.lines` 接受非负整数，0 返回空列表，省略时不限制数量；负数不再作为切片参数接受。

`tmux_list` 返回窗口 `windowId` 和窗格 `id`。读取列表中的目标时，将原生 `@` 窗口 ID 或 `%` 窗格 ID 传给 `tmux_capture` 的 `window`；已有的显式名称或目标字符串仍可使用。

GUI 与 MCP 共用业务入口；CLI 历史读取与交互入口保留。矩阵中“保留 UI”仍属于人工操作，不能计为 MCP 无人流程通过。

### 整轮收束和最终验证

`research_closure` 只汇总本人选择的提升、保留和清理，以及轮次中已登记的共享权重关系。可用 `research_locations` 查看当前本机及各 Worker 位置，再使用既有整合、权重同步或逐位置退役入口；清理仍需原有精确路径双重确认。

`research_final` 的 `preview` 和 `freeze` 明确选择最终节点、已保存的 PLAN 行、单 seed、本机配置和已登记的本机或指定 Worker 输入权重。冻结记录代码提交、PLAN 和所列文件的内容身份，不证明未列出的外部配置或数据；冻结确认不授权多 seed。之后仅针对该冻结 ID，明确列出三个不同的 seed 并在独立原生确认中同意，`formalPlan` 才生成列明来源的正式验证计划。生成计划不会入队或运行，实际 PLAN 行、命令、输出和执行授权仍须核实。冻结内容变化后需重新冻结并再次同意。
### 项目聊天代理确认

原生 VS Code 确认继续保留。当前项目可以执行 `chat_confirmation_enable`，然后查询 `chat_confirmation_status` 或对应 `operation_get` 中的 `confirmations`。AI 完整展示请求，调用 `chat_confirmation_respond` 提交拟选选项；MCP 客户端必须向本人发起确认表单，并返回明确接受，服务器才接续该次请求。工具参数中的 `confirm`、`userConfirmation` 等不能代替本人确认。客户端不支持 elicitation 时，该通道拒绝批准，使用原生入口。

`plan_run` 的工具回执可能早于提交确认返回。启用聊天确认后，若卡片提示等待 MCP 审核，请查 `chat_confirmation_status`，按原工具操作 ID 核对请求并打开表单。VS Code 此时不弹出重复确认框。完成通知里的「查看日志」和「打开面板」只用于导航，无需审批。

启用通道不等于授予项目写权限。首次项目授权通过 `project_authorization_manage` 单独确认。`chat_confirmation_disable` 随时关闭通道并取消待确认请求；原生“管理 AI 项目授权”命令也提供项目开关。重载不恢复旧的待确认请求，不自动重放操作。带确认的写工具返回操作回执，使用 `operation_get` 查询真实结果。

永久删除依然由 SimpleSFTP 原审核执行两次独立确认。每次显示同批完整节点、路径、类型和目标身份；第二次必须新发起客户端确认，不能复用第一次或历史回复。目标变化、取消、关闭通道、请求失效均不能放行。审核只保存确认，执行仍走原接口及安全根、直接父目录、固定类型、内容变化、最短子路径检查。PLAN 清理使用 `cleanup_review` 接续原预览，文件清理使用 `file_cleanup_review`，都不直接删除。代理通道需要 SimpleSFTP 0.2.130 或后续支持同协议的版本；旧版本会明确拒绝，不回退到未经确认的执行。

批准仅由扩展宿主接收当前 MCP 会话的 elicitation 响应后完成，不提供接收批准标志或批准凭据的 Local API 方法。独立 MCP 进程只转发客户端交互，连接绑定当前窗口和项目；超时、取消和断线不会自动批准。MCP 客户端必须如实展示并返回本人的决定，这与 VS Code 原生 UI 同属受信任的用户交互边界；具有本机代码修改权限的进程不在此协议隔离范围内。密码输入仍使用原生安全输入框。
