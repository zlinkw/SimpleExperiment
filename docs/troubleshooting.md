# 故障排查

## 独立 Worker 的运行目录

仅在专属服务启动环境显式指定 `SIMPLE_EXPERIMENT_ISOLATED_PROJECT` 时启用目录隔离。它必须等于项目物理根。Agent、Scheduler、采集器和任务沿用原账户的默认 tmux 服务，使用独立窗口。普通 Worker 无需更改配置。

- 在项目内准备当前账户独有的目录，权限为 0700。设置 `HOME` 为项目下的 `.simple-agent-state/home`，`TMPDIR` 为 `.simple-agent-state/tmp`，`SIMPLE_EXPERIMENT_WORKER_STATE_DIR` 为 `.simple-worker-state`。各变量均使用完整绝对路径。
- `SIMPLE_EXPERIMENT_AGENT_INSTALL_DIR` 指向项目内的安装目录。`SIMPLE_EXPERIMENT_AGENT_STATE_DIR` 指向 `.simple-agent-state/projects/` 下按项目物理路径计算的专属命名空间。不要将旧状态目录直接复用到新项目。
- 配套 SimpleSFTP 的受控传输环境使用同一项目标识。调度和传输仍共用登录账户原有的准入锁。遇到 `TASK_ISOLATED_*` 或 `TRANSFER_ISOLATED_*` 时，先核实目录、挂载、权限和原锁身份。不要手动新建或移除锁。

目录隔离约束服务及其启动环境。任务自身仍以登录账户运行，只执行已核对写入范围的命令。

## GPU job 归属

0.5.268 的“我的 GPU”以本机持久队列中的实际派发记录为准，逐 job 核对新鲜 Worker 回执的 commandId、workflow、attempt、case、seed、Worker 和输出目录，再关联 GPU 进程。相同 Plan 名称、共享登录用户以及通用插件启动标记均不能认领进程；仅从服务器发现的任务也不会自动成为“我的任务”。未匹配的进程继续显示为占用，不会增加本机的服务器预排队份额。

新 Agent 为启动的 job 传递 commandId 和 projectId，并在 GPU 采样中返回该身份及进程工作目录。升级前已经运行的任务通过回执绑定的精确输出目录、配置路径、case 和 seed 兼容识别；不停止或重启训练。回执过期、身份冲突或证据不足时不认领。任务重试和跨 Worker 派发按当前 attempt 的身份重新匹配。

优先运行 `SimpleExperiment：打开面板` 后的“自检”。

常见状态：

- `Agent stale`：实时流心跳超时。插件会保留 last-known-good 数据。请部署最新版 runtime 或重启 Agent。
- Worker 不可达：核对该 Worker 当前本机转发端点、远端 Agent 地址与端口、认证和项目身份；不创建或回退到旧控制节点。
- `Worker degraded`：只有该 Worker 过期或离线，其他 Worker 继续工作。
- `Runtime outdated`：runtime manifest 或 hash 不一致。请运行“部署最新版 Agent 到全部服务器”。
- `Direct fallback disabled`：插件已禁用直接远端回退路径，所有访问必须走本机 Xshell 隧道。

需要定位问题时，运行“生成脱敏调试包”。调试包包含脱敏后的配置、诊断、操作记录、错误、审计日志尾部、runtime 状态、Agent 状态和自检结果，不包含实验产物或大日志。

## 远端执行与 tmux 会话识别

若 tmux 3.0a 已列出专属会话，读取项目标记却提示 `no such session`，请核对实际运行的 Worker 版本。隔离任务现在使用带结尾分隔符的精确会话目标读取和设置选项。首次创建 GPU 会话时，空窗口使用项目内的隔离环境，不加载个人登录脚本。若仍报 `TASK_ISOLATED_GPU_SESSION_INVALID`，请检查会话所属项目，不要改写标记或关闭整个 tmux 服务。

协议 2 使用前台任务窗口。选择系统 Python 时不激活 Conda。单任务环境预检要求 Worker 提供 `preflightPaneIsolation`，缺少能力时不会发送该预检。详见[任务启动环境](worker-command-start.md)。旧版登录脚本、日志重定向和 Python 兼容问题见[历史排查记录](bash-lc-pitfalls.md)，修改运行时模板前请核对其中第 7 节。

---

## 运行进度（execution）与面板渲染踩坑

下列坑与面板 Webview（`src/ui/PanelHtml.ts`）的运行进度渲染、外层模板转义、vsix 安装路径相关，
记录在此防止再犯。改 Webview 模板或打包脚本前必读。

### 1. 外层模板转义：内层 JS 的 "\n" 被外层模板解释为换行 → Invalid token

**现象**：面板渲染失败，控制台报 `Invalid or unexpected token`，错误定位指向 `PanelHtml.ts` 外层
`return \`...<script>...\`` 模板内部某行的 JS 代码。

**根因**：`PanelHtml.ts` 最外层是模板字符串 `return \`...<script> ... </script>\``。模板字符串内层再写
JS 时，若直接裸写 `"\n"`（双引号包裹的反斜杠 n），外层模板会把它当作**真实换行符**解析，破坏内层
`<script>` 的语句结构，导致脚本出现非法 token。

**正确写法**（内层需要换行符时，不要裸写 `"\n"`，改用 `String.fromCharCode(10)` 或 `\\n` 双转义）：

```ts
const full = stack ? message + String.fromCharCode(10) + stack : message;
```

或在内层反引号/字符串中写成 `\\n`（两层转义，落盘后才变成真正的 `\n`）。判断标准：凡是拼进
`return \`...\`` 外层模板的内层脚本，换行字面量都不能以单引号/双引号内的单个 `"\n"` 出现。

相关代码：`src/ui/PanelHtml.ts:2526-2535`（catch 块已用 `String.fromCharCode(10)` 拼接 `message + stack`，
见 2529 行）。

### 2. payload 空指针：((op.payload || {}) && ...) 左半永远为真 → Cannot read properties of undefined

**现象**：渲染调度占位卡（`renderSchedulerPlaceholderCard`）时报
`Cannot read properties of undefined (reading 'logPath')`。

**根因**：原始写法 `const logPath = (op.payload || {}) && op.payload.logPath`。当 `op.payload` 为
`undefined` 时，左半 `(op.payload || {})` 求值为 `{}`（真值），短路运算继续向右取
`op.payload.logPath`，即 `undefined.logPath`，直接抛错。

**正确写法**（让左半在 `op.payload` 为空时整体为假，用 `op.payload &&` 短路）：

```ts
const logPath = String((op.logPath || (op.payload && op.payload.logPath)) || "").trim();
```

或最小修复：`((op.payload || {}) && op.payload.logPath)` → `(op.payload && op.payload.logPath)`。

相关代码：`src/ui/PanelHtml.ts:9501`。

### 3. VSIX 安装路径与运行中版本不一致

**现象**：在 `MultiModal` 目录执行 `code --install-extension simple-experiment-*.vsix` 报
`ENOENT: no such file or directory`（找不到 vsix）。

**根因**：`code --install-extension <path>` 以**当前终端工作目录**解析相对路径；在 `MultiModal` 等错误目录
执行时，该目录下不存在 `simple-experiment-*.vsix`，于是 file not found。

**正确做法**：开发发布先运行 `npm run package`，再单独运行 `npm run install:latest`。安装脚本从仓库根目录定位 VSIX；它会查询已安装版本，同版本输出“已安装，跳过重复安装”，旧版本只安装一次并验证结果，较新版本则拒绝降级。不要使用 `--force` 重装同一版本。

VS Code 扩展安装会改写磁盘目录，而已运行的 Extension Host 仍保留旧代码。若运行版本与已安装版本不一致，面板显示“SimpleExperiment 已更新”和两个版本号，并提供 **重载窗口**。这是等待窗口重载的安全状态，不要继续操作旧面板。

如果安装过程中 Webview 心跳失败，插件会写入有限的 `panelLifecycle` 诊断，记录运行/已安装版本、文档与视图代次、可见性及恢复原因；同版本普通 Webview 故障仍使用常规恢复页。

### 4. 外层模板剥离坑（P0）：26 处正则 `\` 被外层 ``return `...<script>...` `` 吞噬 → 握手超时 `Unexpected token const`

**严禁** 在 `src/ui/PanelHtml.ts` 最外层 `return `...<script>...</script>`` 模板字符串内部裸写单反斜杠正则/字符串。

**现象**：
- 面板打开后长时间白屏，握手超时；DevTools 控制台报 `Unexpected token 'const'` / `Invalid or unexpected token`，堆栈指向内层 `<script>` 顶部。
- 实际是 26 处正则（如 `/\s+/` `/\d+/` `/\./` `/\//` `/\{/` `/\}/` `/\(/` 等）与 `"\n"` 字符串在外层模板解析阶段被吞噬，落盘后变为 `/s+/` `/d+/` 非法语法，导致整个 Webview 脚本解析失败、握手回调永不注册。

**根因**：
- `PanelHtml.ts` 最外层是 JS 模板字符串 `` return `<!doctype ...><script> ... </script>` ``。
- JS 模板字符串会先对内容做转义预处理：`\s`→`s`（`\s` 非合法转义被剥掉 `\`）、`\n`→真实换行、`\.`→`.`、`\/`→`/`。内层脚本写入的正则/字符串经此一层剥离后已与源码不一致。
- 例如源码写 `const re = /\s+/`，落盘后变为 `const re = /s+/`；源码写 `"\n"`，落盘后变为真实换行把语句切断。

**正确写法（二选一，择一即合规）**：

1. **双写转义（推荐用于正则）**：内层脚本中所有 `\` 都写成 `\\`，经外层剥离一层后恰好还原。
   ```ts
   // 源码（PanelHtml.ts 内层脚本）应写：
   const ws = /\\s+/;
   const date = /\\d{4}-\\d{2}-\\d{2}/;
   const dot = /\\./;
   const slash = /\\//;
   const nl = "\\n"; // 或 "\\t"
   // 落盘后还原为 /\s+/ /\d{4}-\d{2}-\d{2}/ /\./ /\// "\n"
   ```

2. **`String.fromCharCode` 规避（推荐用于换行拼接）**：已有先例 `PanelHtml.ts:2529`
   ```ts
   // 严禁： message + "\n" + stack   // 会被外层模板展开为真实换行
   // 正确：
   const full = stack ? message + String.fromCharCode(10) + stack : message;
   ```

**门禁（提交前必跑，双重校验缺一不可）**：
1. `npm run build` 内置语法门禁：`node -c dist/extension.js && node -c dist/ui/PanelHtml.js`（见 `package.json#scripts.build`），**严禁** 跳过 build 直接提交。
2. `vm.Script` 二次校验（捕捉 `node -c` 漏过的模板剥离后语法断裂）：
   ```powershell
   node -e "new (require('vm').Script)(require('fs').readFileSync('dist/ui/PanelHtml.js','utf8'))"
   ```
   必须零异常退出；任一失败即视为 P0 回归。

**自检清单**：
- [ ] 全局搜索外层模板区间内的 `/\` 与 `"\`，确认无裸 `\s` `\d` `\w` `\.` `\/` `\{` `\}` `\(` `\)` `\n` `\t`
- [ ] `npm run build` 通过
- [ ] `node -c dist/ui/PanelHtml.js` 通过
- [ ] `vm.Script` 校验通过

相关代码：`src/ui/PanelHtml.ts` 全文件（外层 `return `...``）；修复对照 `PanelHtml.ts:2529`（`String.fromCharCode(10)` 正确示例）。

> 交叉引用：`docs/bash-lc-pitfalls.md` 亦强调脚本拼装时的转义剥离风险；`AGENTS.md#红线约束-P0` 为提交强约束。

### 5. 禁止硬编码隧道端口-P0：`10890`/`127.0.0.1:18765` 写死导致隧道不可用与校验无回调

**严禁** 在业务逻辑中硬编码 `10890` 或假设 `127.0.0.1:18765` 为唯一 Agent 地址。隧道由用户每服务器通过 Xshell/SSH 配置（`*.xsh`、`~/.ssh/config`、`settings.json` per-server host/port/forward）动态决定。

**现象**：
- 用户自定义隧道端口（如非 18765）时，写死 `127.0.0.1:18765` 导致 `校验 Agent 版本` 点击无反应（`worker_telemetry` 模式下 `/health` vs `/api/health` 路径不一致，前端无回调）。
- 写死 `10890` 导致部分机器隧道检测失效；GPU tmux 窗口 `无法打开`，job 调度静默失败（`ModuleNotFoundError: torch` 未回传到 UI，任务列表 `pending` 无报错）。

**正确做法**（见 `AGENTS.md#P0`）：
1. 所有探活/校验/版本比对读取 `XshellRealtimeTunnelConfig`/`TunnelEndpointPortAssignment` 的 `localForwardHost/localForwardPort` 与 `remoteAgentHost/remoteAgentPort`，动态拼装 `http://${host}:${port}`，不得回退到固定端口检测。
2. `TunnelGateway`/`XshellTunnelSetup` 不得 `throw` 限制只能 `127.0.0.1`；`XshellTunnelPortProbe` 的 `base` 与 `tcpOpen` 必须用 `resolveProbeHost(config)` 动态 host，健康探测走 `fetchHealthWithFallback`（`/api/health` → `/health` → `/api/version` 兼容降级）。
3. Agent 侧：`/health` 与 `/api/health`（以及 `/version`/`/api/version`）互为别名；`worker_telemetry` 白名单必须包含健康与版本接口，否则前端校验 404 无回调。

**门禁**：`Select-String -Pattern "10890"` 在 `src/**`/`dist/**` 业务逻辑零命中；`npm run build` 与 `vm.Script` 双重校验通过。

相关代码：`src/tunnel/XshellTunnelPortProbe.ts`（`resolveProbeBase/fetchHealthWithFallback`）、`src/tunnel/TunnelGateway.ts`（`normalizeHost/localBaseUrl`）、`src/tunnel/XshellTunnelSetup.ts`（动态 host）、`src/extension.ts#verifyDeployedAgentRuntime`（动态 `base` + 兼容降级）、`src/clusterAgentRuntime.ts`（`route in ("/api/health","/health")` 与 worker_telemetry 白名单）。

> 交叉引用：`AGENTS.md#P0 — 禁止硬编码隧道端口/IP`、`docs/adr/003-tunnel-dynamic-endpoint.md`。

### 6. GPU 空闲判定与调度容量（P1–P4/Q3/P7）

- **判忙统一（三端镜像）**：`util < 5% 且显存 < 200MB` 为空闲，任一 ≥ 阈值即忙；每服务器 `gpuIdleUtilThreshold/gpuIdleMemThresholdMb` 覆盖，全局默认 5%/200MB；字段缺失回退进程数（`processes/procs/processCount`）。
- **capacity=auto**：`maxConcurrentGpus` 空/`auto`/0 表示占用全部显卡（=总数）；显式值 clamp `1..总数`；总数 0 则 cap 0；存量显式 `1` 保留为显式。
- **reason 四值**：`可用 / 目前无空卡 / 暂无显卡数据 / GPU查询失败`；`gpuError/totalGpus/capacitySource` 随可用性透传，`write_availability_batch` 保留。
- **调度探活 5 步**：缺失 → 硬错（`GPU_QUERY_FAILED`）→ stale → 零卡 → 重算（`gpu_is_busy`）；`allowed_gpu_ids` 分支已删除；`dispatch_probe` 有界 MAX200（`_record_probe`），快探（5s 短睡前探）不记入。
- **熔断（P4）**：仅 `GPU_QUERY_FAILED`/`probe_error` 硬错计数，全员硬错连续 2 轮才 fail 整队，否则清零；TTL/stale/无空卡仅换人不失败（Q3：TTL 默认 180s 仅换人）。
- **热加载（P7）**：`reload_worker_runtime_config()` 重读阈值/TTL；`control.json` 写入 `{"action":"config_updated"}` 触发调度器不中断重载。
- **面板**：Worker 表单无“允许 GPU”输入；`并发占卡上限(auto=全部)` 为文本框（`auto`/空/0=全部，min 0）；GPU 状态四态着色（可用 ok / 目前无空卡 warn / 暂无显卡数据 warn / GPU查询失败 error）；P0 禁止裸斜杠（`\\s` 等双写）。
- **门禁**：`npm run build` + `node -c dist/extension.js && node -c dist/ui/PanelHtml.js` + `vm.Script` 零异常。
# Plan 调度与重连状态（0.5.182）

全局配置中的 Plan 调度模式只影响新提交的 Plan；已提交的 Plan 保存自己的模式。

- **本机按空卡派发（默认）**：未发现可用空卡时，job 留在本机队列，不提前绑定服务器。派发前 Agent 再次检查指定 GPU；明确拒收后可选择其他空卡。断联时未派发任务等待本机重连，已接收任务继续由服务器执行。
- **预派发到服务器队列**：按每台服务器的空卡数和本人占用的 GPU 数计算比例，每张 GPU 只计一次，其他用户及混合占用不增加份额。任务进入各 Agent 的持久队列，按服务器本地 GPU 策略等待运行。关机前确认卡片显示“已托管，可关机”；未确认的回执仍保留原 commandId，不盲目重复提交。

运行进度独立于派发与产物操作，每 2 秒读取各服务器任务快照。超过 5 秒没有可信快照或读取失败时，活动任务显示“待核实”，保留所有者及身份；恢复连接后合并所有服务器的最新状态。GPU 没有进程不等于任务成功，最终状态以 Agent 的任务记录为准。网络中断无法保证即时更新，但不会把旧的运行状态当成新证据。

此状态刷新不下载指标、权重或产物；结果下载及汇总仍由用户手动触发。服务器需更新到配套 Agent，支持持久队列及空卡接收校验。

## 已有 job 临时显示为“待生成 job”（0.5.267）

后台失败 attempt 收尾、结果同步或下载操作曾被误认为新 Plan 提交，会暂时遮住已恢复的 job，直到后台操作结束。现在只有校验、dry-run 和提交操作可以建立新提交阶段。操作关联的 workflow 与已恢复队列相同，或仅更新了进度时间时，继续显示已有 job；身份补齐也会立即触发卡片刷新。真正较新的提交仍单独显示，不将旧运行的成功数计入新运行。此修复只更新本机面板，不停止、重启或重新派发任务。

## 预派发任务召回到本机队列

协议 2 的召回要求 Worker 提供 `queuedRecallExact`，并核实原命令仍在对应 tmux 服务中排队。若任务已经启动，召回不会改为中止。整份 PLAN 召回会先将尚在本机等待的任务标记为本机调度，再逐项处理服务器上的排队任务。部分失败时已完成的修改仍保留。

- **回执不明**。恢复原 Worker 连接，点 **重试召回**。已有请求只查询原结果，保留原 Worker、命令和请求身份，不重复发送召回。
- **多个窗口同时刷新**。确认服务器已撤出后，插件只更新最新队列中的原任务。若其他窗口已完成同一次召回，会复用其预留的新命令编号。仅看到“本机待派”不足以确认是同一次操作。
- **提示身份已变化**。重新核对项目、PLAN、任务索引和 Worker。任务已重新派发、被停止或已有新运行时，旧回执不能覆盖当前任务。请勿手工重写队列。

## 已消失的 job 窗格阻止中止并清理

0.5.254 修复任务退出或用户先关闭窗格后，精确停止仍因旧 pane ID 不存在而报“tmux 标签未确认关闭”的问题。停止前读取完整 tmux pane 清单并校验任务所属会话；可信清单确认窗格已消失时返回 `paneClosed: true` 和 `paneAlreadyMissing: true`。实际关闭后再次读取清单确认消失，重复停止保持幂等。查询失败、超时、清单格式异常、身份不匹配或窗格仍存在时保留原记录并报告具体原因。

本机仍要求完整 job 身份与停止后的可信终态快照，保持两次确认；不会通过结束共享 GPU 会话来绕过失败。此修复位于 Worker Agent，更新本机插件并重载窗口后，还需更新对应 Worker Agent，随后重试原 Plan 的“终止并清理”。

0.5.255 补齐项目级停止回执的 `projectId`、`codeFingerprint` 与全部持久 job 身份及 `planJobCount`。0.5.254 虽能确认旧窗格已消失，但回执遗漏项目和代码指纹，本机仍会拒收并显示 `stopped=0 matched=1`。新回执只从可信任务快照取值，不借用停止请求补身份；Agent 同时校验项目级完整身份。本机把“Agent 停止失败”和“成功回执身份缺失”分别报告。回归覆盖真实 Python 回执序列化、本机身份校验、后续终态查询和队列清除，不只检查 Agent 返回 `completed`。

0.5.256 修复清理提示成功后卡片又变成“待核实”的问题。远端终态任务作为审计记录继续保留；本机在清除队列的同一次持久化写入中记录完整 job 身份，后续刷新和冷启动恢复不再收录这些已确认清除的终态记录。标记绑定项目、workflow、Plan 路径及 revision、代码指纹、作业序号、case、seed、attempt、Worker、commandId、runKey 和 outputDir，并覆盖已核实的历史重试。未确认条目、活动或待核实回执、新运行和不同身份仍保持可见，部分清理不会把已确认清除的序号再次算作缺失。此修复在本机，0.5.255 Worker Agent 可继续使用；重载本机扩展后，对此前恢复回来的卡片再执行一次原有的两次确认清理。

## TMUX 总览出现旧窗口与日志读取（0.5.257）

总览的窗口来自服务器当前 tmux 清单，未绑定任务的旧 `run-*` 窗口可能仍存在于服务器，并不是本机保存的历史标签正文。清理任务标签只关闭已核实身份的目标，不按窗口名称猜测归属。总览将这些窗口和基础控制台默认折叠为“其他服务器窗口”，用户仍可展开并选择明确目标查看。

总览与空闲 GPU 只刷新窗口元信息，不读取任何窗格历史。读取日志只针对当前选中的、仍存在的任务窗口或明确窗格；窗口消失后不会回退到基础控制台或另一旧窗口。返回总览立即释放显示中的旧日志，迟到回包不能恢复正文。本机只持久化所选 Worker 和目标等界面状态，窗口清单在内存中按最新快照替换，捕获正文不落盘。

0.5.276 按当前配置的 tmux 前缀识别 GPU 会话。只有 `<配置前缀>-gpu-<编号>` 计入 GPU 卡片；其他前缀、普通会话及未绑定任务的基础/旧窗口统一放入下方一个折叠区，每个原始窗口只列一次。共享服务器上的不同前缀代表不同命名空间，不能单凭前缀证明创建者的个人身份。

真实 GPU 卡片右上角提供关闭角标，先显示全部精确窗口、Worker、窗口 ID 与 pane ID，由用户确认后逐个关闭。空闲占位卡没有远端会话，不显示关闭角标；稳定身份缺失时明确禁用。关闭期间每步重新核实窗口集合、配置前缀、任务身份和窗格进程，新窗口或任务变化时停止；仅编号变化时追踪原稳定 ID。保留原有逐窗关闭和清理任务标签入口，不自动关闭任何会话。此次展示层修复不要求重新部署已有支持稳定窗口身份的 Worker Agent。

## 关闭标签后的实际窗口确认（0.5.258）

折叠旧窗口不能替代服务器上的实际关闭。总览中的历史窗口即使已失去任务快照，也提供单独的关闭按钮；确认框展示 Worker、窗口名称与稳定身份。批量清理仍仅针对已核实的任务窗口，不按 `run-*` 名称自动清理。

关闭请求在确认前冻结窗口 ID 与 pane ID，执行时重新核实名称和窗格，Agent 使用 `@window_id` 关闭。关闭后以原 ID 消失作为成功证据，不用可能重新编号的 `session:index` 判断。连接断开或超时后只读取新清单核实，不能对旧编号自动重复执行关闭。列表失败或不完整不构成窗口已消失的证据，失败保留并报告具体原因。

本机和 Worker Agent 均需更新到 0.5.258；旧 Agent 未提供窗口 ID 时关闭入口明确要求更新，不继续执行。历史窗口此前为何没有关闭，必须结合当时的真实回执核实，不能仅凭当前窗口清单判定。

## 分布式 PLAN 模式与已有训练恢复

0.5.259 将校验返回的 `validation.execution_mode` 保存为队列的 `executionMode`。派发、手动重试、自动重试及跨 Worker 重分配都使用该值；Worker 按原 PLAN 的 SHA256 revision 再核验一次。`train` 不进入测试阶段，`test` 不进入训练阶段。

旧队列缺少模式时，只从内容哈希与原 revision 完全相同的 PLAN 恢复，或使用新版 Worker 的明确模式回执。原 PLAN 不可核实时暂停新派发。已运行进程保留原命令，不自动停止或重训。旧 Worker 已接收但未启动的条目，在更新 Agent 后按原 PLAN 修正模式；正在运行的旧命令不能通过修改队列改变阶段。

对于 `train` 作业训练已完成、却被旧插件误调用测试并触发 `Validation-only tuning cannot access test patients` 的情况，失败行提供“核验并恢复训练完成”。更新对应 Worker Agent 后点击该按钮，插件只读核验同一 workflow、attempt、command、Worker、目录的 checkpoint 索引、最终配置及其快照，以及 adapter 输出的有限 `val/p100_low` 指标。adapter 必须声明 `selection_only=true`、`test_accessed=false`，指标必须来自 `p100_validation_checkpoint`。这份证据依赖项目 adapter 在导出时已核验 checkpoint 选优信息及配置一致性，插件不会加载任意 pickle 权重。

核验通过后，确认具体目标才记录训练完成。原始失败、退出码与执行模式保存在 `originalExecution`；文件 SHA256 保存在 `trainingRecovery`。该操作不启动训练或测试，不写 checkpoint、配置或指标文件，不将验证指标改成测试指标。文件缺失、身份或配置不符、指标来源不明时拒绝恢复，保留失败记录。其他错误需要独立核验，不能只凭 checkpoint 存在认定训练成功。

## 结果进度位置与召回重试汇总（0.5.270）

刷新本地结果、同步服务器结果和下载指标的进度显示在“结果文件”区域；实验准备和运行进度各自显示对应操作，完成、失败或取消只清除同一请求的进度。

召回失败 job 使用 `attempt-<时间>-<随机标识>` 目录。汇总接受这一独占重试目录，同时继续核对 Plan 路径、revision、runId、case、seed、attempt、Worker、commandId、历史路径冲突和 SHA256。训练模式按 wrapper 清单读取 `metrics_summary.csv`，不会强制要求测试端点文件；明确配置的四态与结果文件要求继续生效。真正缺文件或哈希不符时保留旧完整结果。

## 参数不适用的 job 可选标记不可用（0.5.269）

运行进度的单个 job 提供“标记不可用”。仅适用于未派发的本机 job，或原 Worker 已确认结束且身份一致的失败、中止 job。填写原因并确认后，插件持久化这个运行、attempt、Worker、commandId 和输出目录绑定的本地排除决定。其他 job 继续调度；刷新、重新连接和重载不会将同一失败回执恢复为待重跑。

不可用 job 单独计数，不计入成功，不再自动重试。其余 job 结束后，Plan 显示“已结束（含不可用 job）”；缺失种子不能发布完整正式汇总，已有完整结果保留。原错误、日志和结果文件保持原样，不停止远端进程，不清理输出目录。

“撤销不可用”恢复原状态：未派发 job 重新进入本机队列，失败 job 保留失败，需手动召回重跑。活动任务、待核实任务或身份冲突不能通过标记不可用绕过停止核验；新出现的活动回执会显示待核实，不会隐藏实际运行。

## 长时间打开后面板黑屏（0.5.264）

若 `panel.diagnostics` 显示 `heartbeatTimeout`，随后出现 `panelReadyWatchdogTimeout` 且新文档没有 `scriptStarted`，说明 HTML 重载后仍未收到脚本握手。后台 API 可用不代表 Webview 已恢复；这份证据也不能单独证明 GPU 驱动崩溃或内存耗尽。

状态去重不再计入上次发送的 telemetry、ACK 序号和本次构建耗时；这些测量仍保留在诊断中。GPU、任务状态和真实错误变化继续刷新。自动恢复最多执行一次，并使用低效果模式；隐藏视图及旧文档的启动超时不能触发恢复。

启动脚本持续不响应时，恢复提示由 VS Code 通知展示，避免依赖已经失效的网页按钮。从通知点击“重新加载面板”，或从命令面板执行“SimpleExperiment: 恢复 Panel”，会关闭并重新打开 SimpleExperiment 视图，让 VS Code 释放旧 iframe 后重新握手。VS Code 的 Reload Webviews 仅重发内容消息，不能作为释放失效 iframe 的证据。该恢复不会重载其他 Webview 或 Extension Host，不提交任务、不修改远端结果。重复点击合并为一次恢复，迟到回调不能改写替换后的视图。`rendererNeedsReset` 和 `rendererResetInFlight` 可用于核对这条恢复路径。

验证包括生产发送链路的八小时虚拟时钟复现、丢失心跳后握手失败、显式恢复、重复点击和旧文档隔离。虚拟时钟验证不能替代更新后真实过夜运行观察。
