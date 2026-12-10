# SimpleExperiment / SimpleSFTP 全面自检结果与修改计划

日期：2026-12-10（Asia/Shanghai）  
性质：单会话检查与实测；只新增本计划，不修改两插件源码、产品测试或界面，不提交产品修复、不打包、发布或安装。

## 结论

本轮确认安装包版本可在隔离 VS Code 中启动，SimpleExperiment 0.5.544 的稳定 MCP launcher 能连接独立测试工作区并返回实时工具目录，SimpleSFTP 0.2.132 已被同一隔离宿主加载。私有桌面窗口归属、MCP `project_status`、项目授权状态、聊天确认状态及入口截图均取得本轮证据。

未完成 NWPU3 训练和核心分支流程：新建测试项目的 `project_authorization` 返回 `authorization: null`；`branch_register_ancestor` 被真实拒绝，错误为 `MCP_AUTHORIZATION_REQUIRED: configuration`。实时状态同时显示无已启用 Worker、无计划文件、工作区尚未识别。这里是产品权限和配置门槛，不是测试授权可以绕过的对象。没有写测试 PLAN、变更 GPU 阈值、创建/合并分支、派发任务或删除文件/ref。下文严格区分实测、接口已发现但未执行、建议及未测。

## 本轮边界与基线

- 仓库：`D:/GitRepo/MCP/zlk-cluster-orchestrator`，HEAD `79cb9a8ce5914a23a691f73b61badcaebf49f802`，检查前后工作区干净；仅本文件为本轮仓库写入。
- SFTP 工作副本：`C:/Users/ZLK/.codex/worktrees/chat-confirmation/simple-sftp`，HEAD `bae57013d7a7436e4106304a4210aa140eaf60ac`、`codex/chat-confirmation`；既有三个未跟踪 SHA 文件保留，未编辑。
- 产品版本：隔离真实 VS Code 扩展宿主读取 SE `0.5.544`、SFTP `0.2.132`。本机日常窗口未重载；不据磁盘版本推断它已加载新版。没有安装或更新任何版本。
- 本轮临时测试工作区：`D:/GitRepo/SimpleMcpSelfcheck20261210`；独立私有数据及运行证据位于 `C:/Users/ZLK/AppData/Local/Temp/simpleex-selfcheck-20261210-b1`。测试目录是新建且独立的；没有复用或覆盖 2026-12-08 的结果。该工作区不是 Git 仓库，尚未创建 PLAN、测试分支或远端配置。
- UI：按最新版 `silent-ui-screenshot` 的隔离桌面方式启动真实 VS Code Extension Development Host；归属桌面为 `CodexValidation7036f72c61ea47db88b2789ce5968321`。观察器确认测试窗口属于该桌面，未出现在输入桌面，运行期间前台不是测试窗口。截图已逐张查看：`C:/Users/ZLK/AppData/Local/Temp/CodexUiCaptures/ui-417cdc84d089c690f16efb278a389a80.png`。观察器和宿主均退出 0，运行器 `passed=true`。
- MCP：本地 `simpleex-mcp-launcher.cjs --workspace D:/GitRepo/SimpleMcpSelfcheck20261210` 经官方 SDK 客户端握手，服务端 `simple-experiment 0.5.544`，实时工具目录成功返回。当前 Codex 对话的 `ALL_TOOLS` 没有挂载 SimpleExperiment/SimpleSFTP 原生工具；因此聊天里的工具调用流程未通过当前会话直接完成。独立连接只证明 launcher/API 可用，不冒称当前聊天客户端接入通过。
- 证据引用：上一轮 `C:/Users/ZLK/AppData/Local/Temp/simpleex-live-selfcheck-20261208-a1` 和 `docs/plan-generations/G005-plan.md` B76 仅用于理解背景，不作为本轮实测结果，不覆盖旧计划历史。

## 主机与科研现场核实

通过 `ssh -G -o ClearAllForwardings=yes NWPU3` 核实别名解析为 `qgking@10.70.50.180:22`。本轮 SSH 使用 `ClearAllForwardings=yes`，避免触发别名中既有 forward。远端自报主机 `user-Super-Server`，用户 `qgking`，home `/home/qgking`；确认测试安全根 `/data/qgking/zlk` 存在，且非 home/root。实际科研项目为 `/data/qgking/zlk/MultiModal`，存在 Git、`experiments/simple_project.yaml` 和多份 PLAN。它当前 HEAD 为 `1db6529c9108083964f497b22f860546acf760d4`。历史分支 `/data/qgking/zlk/branch-737883a2910c4b063737b8a487ce039c` 仍存在，但不是本轮训练目标；未向其写入。

远端 `nvidia-smi` 观察到 3 张 RTX 3090，显存总量各 24576 MiB；当次已用分别为 1593、1333、1717 MiB，均低于本轮确认阈值 10000 MiB。该数值是已用显存上限语义。当前只做一次现场采样，不能推断后续可用性。没有读取到目标测试 Worker 配置，因此阈值现值、作用域、修改和恢复均为**未测**；本轮未修改阈值、Conda、Agent、Scheduler、tmux 或科研数据。

## 功能覆盖及本轮证据

状态定义：**实测通过**表示本轮调用/观察获得真实结果；**实测拒绝**是有价值的产品边界证据，不代表流程通过；**接口已发现**只代表 live MCP schema 提供入口；**未测**表示未执行；**建议**是后续验收或修改方向，不是已验证缺陷。

| 功能 | 本轮状态与证据 | 结论 / 实施计划 |
| --- | --- | --- |
| AI 编写并保存测试代码 | **未测**。未授权项目、无 Worker；本轮没有向测试工作区写训练实现或参数代码。 | 授权后让 AI 生成可审查的最小 CUDA MLP 测试实现，先在本机检查语法、参数和输出隔离；AI 生成不等于用户认可或训练成功。 |
| 祖先项目登记 | **实测拒绝**。`branch_register_ancestor {}` 返回 `MCP_AUTHORIZATION_REQUIRED: configuration`，要求当前项目窗口执行“SimpleExperiment：管理 AI 项目授权”。 | 保留明确项目授权门槛。取得本人项目授权后，检查祖先选择器、路径确认、真实注册结果及持久化读取。 |
| 分支创建、登记与代码绑定 | **接口已发现，未测**。目录提供 `branch_register`、`branch_create`、`branch_open`、`branch_verify_head`；注册/创建 schema 无目标参数，设计为经 VS Code 选择与确认。测试项目无已登记祖先。 | 人工在原生 VS Code 选择祖先及精确工作树目标；随后 MCP 读取登记、绑定提交和 HEAD 验证。不得由 AI 伪造原生确认。 |
| 分支合并 | **未测**。未发现本轮成功可调用的合并能力证据；未执行 Git 写操作。 | 现场确定实际合并入口和审核约束后再安排。实施前通过 MCP 确认目标分支、提交范围、冲突与结果；当前不能将直接 Git 合并作为 MCP 通过。 |
| 分支及 ref 删除 | **未测，禁止执行**。删除是逐批展示完整精确路径/ref并两次本人确认的操作；本轮无删除授权对象清单。 | 单列后续删除验收；每个阶段独立收集本人确认，验证目标身份变化拒绝和实际状态，未确认则不执行。 |
| 祖先更新 | **未测**。当前测试项目未绑定祖先；没有拉取/同步操作。 | 分支绑定通过后验证从祖先更新、变更预览、冲突/本地改动保护以及更新后代码绑定状态。 |
| 参数与 PLAN 保存、预览、校验 | **接口已发现，未测写入**。工具目录含 `plan_save`、`plan_preflight`；实时 `project_state` 显示 `plansTotalCount=0`、`planDir=experiments/plans`。`server_list` 返回 `result: []`。 | 获得项目授权和 Worker 后，保存单行 seed 42 测试 PLAN；逐项核对保存回读、参数矩阵、预览、完整预检、命令与输出路径。实际显存阈值须先读取来源和作用域，随后只做测试所需变更并恢复本轮改动的旧值。 |
| 自动检查空卡并派发 | **未测**。无 Worker；`project_status.topology.workerCount=0, valid=false`；截图显示“尚无 PLAN…识别项目”及“至少一个启用的执行 Worker”。 | Worker 配置和阈值验证后，用 live GPU 观察确认空闲候选，再验证自动准入、排队和派发。MCP 回执不是运行成功证据；须继续主动查询任务。 |
| 运行状态与恢复 | **接口已发现，未测**。工具目录有任务/运行观察及恢复相关入口；没有本轮提交的 operation、command 或训练。 | 实测正常运行、真实退出码、超时/连接未知、VS Code 重启后恢复与禁止未知提交重复派发；不能重放上一轮 commandId。 |
| 结果与日志获取 | **接口已发现，未测**。目录包含 `experiment_monitor`、`artifact_list`、`artifact_inspect` 等；未提交本轮任务。 | 以本轮精确任务 ID 读取状态、日志与声明产物，并核对退出码及文件完整性；日志内容只作为日志，不推断其未声明的状态。 |
| MCP 项目授权 | **实测状态**。`project_authorization` 返回 `authorization: null`，`userCommand=simpleExperiment.manageAiAuthorization`。本轮没有通过工具或文件设置授权。 | 项目级授权须由本人在原生入口完成，之后重新读取权限范围。授权不得代替独立的文件、配置及训练确认。 |
| 聊天代理确认 | **实测状态**。`chat_confirmation_status` 返回 `enabled=false, pending=[]`。实时目录含 `chat_confirmation_enable/disable/respond`、`project_authorization_manage`；当前 Codex `ALL_TOOLS` 未暴露这些 MCP 工具，未发起审批请求或批准。 | 只有支持 elicitation 的实际 MCP 客户端可以显示确认表单；须验证取消、拒绝、断线和两阶段删除每次独立询问。普通参数或 AI 自述不得当作本人确认。当前聊天缺工具挂载是集成缺口/环境限制，不能以 CLI 假客户端替代。 |

## 发现的阻断与证据等级

1. **P0 流程阻断：测试工作区没有项目授权。** 实际 MCP 写入口返回 `MCP_AUTHORIZATION_REQUIRED`；这是预期权限边界，不能通过加参数、直接 HTTP、改配置文件或 SSH 绕开。受影响的是需授权的注册/准备/保存/运行流程。
2. **P0 流程阻断：没有启用 Worker 和项目识别。** `project_status`、`project_state`、`server_list` 与截图结果一致。训练、GPU 调度、SFTP/Agent 准备均未进入可执行状态。Worker 必须由本人按真实服务器及项目范围配置。
3. **P1 集成限制：本轮 Codex 聊天工具面没有 SimpleExperiment/SimpleSFTP MCP 工具。** 独立稳定 launcher 握手和 schema 查询通过，但不能证明当前聊天能调用；真实客户端 elicitation 往返也未测。后续需要在受支持的 MCP 客户端/当前会话显式注册并验证真实人审表单。
4. **P1 UI 前置条件：** 隔离宿主中的面板能真实渲染并显示项目身份、任务计数、工作区识别与 Worker 阻断；入口不是即开即用。截图只能支持当前状态视觉观察，不代表 PLAN 编辑、按钮全路径或原生确认交互已测。
5. **本轮未发现可归因于源码的新增缺陷。** 对因项目权限、Worker 缺失或真实人审未完成而未触达的功能，不推断代码正确，也不列为已验证能力。

## 建议实施顺序与验收标准

1. **解除合法前置条件（本人参与）**：在隔离测试项目的真实 VS Code 宿主识别工作区，按产品原生流程授予最小必要项目操作权限；本人配置本次 NWPU3 Worker。先通过 MCP 回读项目根、启用 Worker ID、host/user/port、远端项目目录、Conda 选择和调度配置。若当前聊天仍无 MCP 工具，则选择能实际展示 elicitation 的受支持客户端；不伪造客户端响应。
2. **建立测试源与代码绑定**：经原生对话框选择已核实祖先及新测试 worktree；确认分支提交包含 AI 生成的可读训练实现与固定 seed 42 PLAN。MCP 回读祖先/分支登记、HEAD、来源绑定和输出隔离均一致。
3. **计划与阈值预检**：读取并记录 Worker 当前 GPU 阈值与配置作用域；确认限制按“显存已用低于 10000 MiB”解释。写入单 seed 42 PLAN，经保存回读、预览和完整 preflight。若需临时改阈值，只调目标 Worker/项目所需项；执行后验证恢复到本轮旧值。任何 PLAN、配置、命令、路径或代码校验失败均停止派发。
4. **真实派发与生命周期**：经批准的 MCP 工作流自动检查空卡并提交一次测试。保留 operation ID、command ID、MCP 请求结果和真实远端退出码；用主动查询观察运行、恢复/取消边界、日志和结果，不重放状态未知的写操作。只对本轮任务产生的测试产物进行读取/检查。
5. **Git 和删除边界**：分支合并及祖先更新分别记录精确调用、本人确认、提交变化和失败状态；若无受支持 MCP 入口，标为人工 Git 操作/接口缺口，不能冒称 MCP 流程通过。分支目录/ref 删除独立成最终可选阶段，逐批列出全路径、类型和 ref 并由本人两次确认后才执行；否则保留。
6. **聊天确认闭环**：由真实支持 elicitation 的 MCP 客户端先显示完整请求，再提交明确选择；检查拒绝/取消/断开均不批准，批准只续接原 request。删除两阶段均须各自新请求和新确认。回读授权/待确认状态并与实际 operation 结果对齐。

全流程通过标准：每个写操作都从真实 MCP/原生 VS Code 边界发起并保留真实结果；项目、祖先、分支、Worker、seed、PLAN、command、路径和产物身份前后一致；无未授权写入、无重复派发、无未确认删除；GPU 阈值恢复本轮旧值；训练成功以真实退出码与声明产物共同核实；结果和日志通过受支持工具取得。模拟响应、静态 schema、截图、旧轮次运行或 SSH 直连都不能替代各自对应的验收项。

## 本轮失败、未知与未测清单

- **失败/明确拒绝**：`branch_register_ancestor` 返回 `MCP_AUTHORIZATION_REQUIRED: configuration`；MCP launcher 对错误工作区的首次握手因无可达已识别插件实例拒绝，随后在正确隔离宿主中完成连接；隔离桌面首次 UI 运行的调试端口冲突导致观察器找不到渲染器，保留失败目录，改用新端口的新运行目录后完整通过。均不覆盖旧结果。
- **未知**：测试项目如何由本人完成最小授权与 Worker 配置；聊天侧真实 MCP server 能否在实际交互中完成 elicitation；本轮安装版本在日常未重载窗口里的运行状态。
- **未测**：任何训练、配置写入、PLAN 保存/运行、参数自动生成、Worker 准备/同步、显卡动态自动调度、任务恢复、结果/日志获取、分支合并/删除、祖先更新、代理确认表单和删除双确认。
- **未执行的必要权限操作**：授权测试项目、添加 Worker、调整 GPU 阈值。需由本人通过真实界面完成；本轮不将产品权限门槛降级或绕行。
- **清理**：没有删除本轮临时测试目录、工作区或截图，也没有清理任何远端文件、Git 分支/ref 或旧请求。后续清理由用户按精确目标逐批确认。
