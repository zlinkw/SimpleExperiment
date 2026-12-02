# 插件更新源交付

本规范将已验证插件包进入用户实际“检查更新”发行源列为交付门禁。AGENTS.md 中的常规发布授权适用于今后的运行版本交付；不授权修改科研结果、训练、清理或自动部署 Worker。

## 权威版与试行版（2026-10-30 用户裁决）

当前权威基线为 SimpleExperiment **0.5.483** 与 SimpleSFTP **0.2.118**，精确提交、资产及 SHA256 记录在 [release-policy.json](release-policy.json)。2026-11-03 用户明确授权 0.5.483 作为 0.5.482 的正式修正版发布并更新 Latest；保留 0.5.482 原 tag 和包，SimpleSFTP 不变。未来新版本仍先试行，测试通过不代表用户已认可实际使用。等用户明确反馈某个具体版本实际好用并认可继续使用后，按长期指示修改权威记录，无需重复申请同一提升。

默认不另建本机复核或交付报告，不追加重复流程记录；必要原始测试日志、Git 提交和 Release 说明照常保留。旧报告只在用户确认精确路径后删除。界面展示实际运行版本与正式/预览通道，正式更新版本来自 GitHub Latest 查询，不展示包内写死的旧权威版本；已发布包不覆盖。

试行版仍完整验证并推送源码，使用 GitHub **Prerelease** 发布、`--latest=false`，标题和说明标明“试行”。普通更新入口 `/releases/latest` 必须保持权威版；逐 tag 验证试行资产、提交和指纹，并通过真实更新客户端确认试行没有进入普通更新通道。已授权的当前试行可显式安装一次，不自动部署 Worker、不回退运行状态。权威旧包及历史 Release 保留；用户请求回退时再核实精确版本和安装授权。

下文要求稳定发布和 Latest 可更新交付的步骤，仅用于用户明确授权提升权威版；普通优化交付按本节试行规则执行，其余验证门禁全部保留。不要为满足旧文本而擅自发布稳定版。

## 交付顺序

1. 核对当前仓库 Git 状态、origin、目标平台、更新客户端的真实发行源及配套依赖。保留用户改动。仅修改约束或文档时，执行适用验证、提交和推送，无需新运行版本。
   `npm run build` 执行计划压缩、编译、运行时生成和语法检查；按改动先执行并记录必要验证，完整测试可显式运行 `npm run check:full`。`npm run package` 构建、组装并检查包，不自动运行测试、安装或发行。
2. 实现及回归通过后递增 patch，同步 package、lock 和 runtime。"同步"指同一提交内三处逐字一致：`package.json#version`、`package-lock.json` 根 `version` 与 `packages[""].version`、`src/runtime/RuntimeManifest.ts` 的 `CURRENT_RUNTIME_VERSION`；发布前执行 `node scripts/write-agent-runtime.js` 后仍必须 `git diff --stat src/runtime/RuntimeManifest.ts` 为空（首编自动改写意味着提交态落后一版，Windows 输入面 gate 会判 `overall=invalidated`；0.5.414 即因此被判红且 tag 缺失）。显式运行 `npm run package`，验证实际 VSIX 的 publisher/name、版本、平台、engine、运行依赖闭包和秘密排除。保存这个确定包的字节大小与 SHA256，不在后续安装或上传时换包。
3. 检查差异，仅提交本批次文件。普通 push 到既有 `origin/master`，fetch 确认 HEAD 相等。不得改写远端历史。运行版本 Release 的 tag 必须绑定已验证源码提交；若有包内文档提交，也记录实际构建来源。
4. 向实际 GitHub 更新源显式上传稳定 Release 的 VSIX 与同名 `.vsix.sha256`。校验清单使用 UTF-8，格式为 `<64位SHA256>  <精确VSIX文件名>`。配套 SimpleSFTP 所需版本若尚未可取得，也必须经过自身约束和验证后发布到其自身更新源；可以复用已核验一致的现有资产。
5. 重新查询真实 Latest Release 并核对资产，再用实际更新解析逻辑验证较旧版本可识别该目标平台的更新。必要时将这两个精确包读取到本机隔离验证目录核验 SHA、ZIP 和内嵌 manifest；保留验证文件，不以顺手清理删除历史内容。仅检查 main/master、tag 或 release 创建回执不算验收。
6. 全部修改、打包及发行验证完成后，显式执行一次 `npm run install:latest`。同版本跳过，不 force、不降级。核对已安装版本与 MCP 稳定入口，随后等待用户 Developer: Reload Window。远端 Agent/Scheduler 更新及科研运行仍需遵循原授权边界，不因 GitHub 包发布而自动执行。

## 发行源与平台

Windows 的实际来源由 `src/updates/ReleaseClient.ts` 和 `src/features/ExtensionUpdates.ts` 确定：分别读取 SimpleExperiment、SimpleSFTP 仓库的公开稳定 Latest Release，选择身份、版本、平台匹配的 VSIX。源码分支推送不能让该入口自动发现更新。

插件启动后不自动检查更新，也不定时检查。用户可通过状态栏、命令面板或设置页的“检查更新”主动查询；主动安装时若尚无更新方案，仍会先查询并要求确认。遇到 GitHub 限流时，请在提示时间后手动再次检查。

后续维护和发行仅针对 Windows；Mac 仓库与历史包可作为问题排查参考，不继续更新或交付。禁止将 Mac 的版本号、仓库、扩展身份或包当成 Windows 包发布。若更新客户端以后改变协议，发布和验收规则必须随实际客户端一起更新。

## 多窗口连接作用域

SimpleExperiment 的服务器、SSH/Xshell、隧道、Conda 环境及 GPU 配额按项目保存；旧共享配置仅可作为尚未建立项目配置时的初始默认值，不以当前项目的修改覆盖其他项目。资源前缀继续使用全局用户设置 `simpleExperiment.tunnel.remoteTmuxSessionPrefix`。

PLAN、任务队列、运行记录、结果目录、同步范围和 AI 项目授权继续按项目保存。远端代码和 Agent 目录按当前项目重新计算，已运行服务、任务及文件不随配置改动而自动迁移、重启或清理。每次操作仍核对工作区、Worker、精确窗口和实际服务归属；端口被其他项目占用时必须检查并修改配置，不能把其他项目的 Agent 当作当前项目服务。

SimpleSFTP 为每个窗口发布独立实例记录，并通过当前 Extension Host 的扩展导出提供发现信息。SimpleExperiment 优先读取同窗口导出；旧版全局发现文件只允许 PID 一致的兼容读取。RPC 同时绑定窗口实例和项目根目录，排队后再次检查；不会因为另一个窗口改写 api.json 而转发到该窗口。MCP 稳定入口要求明确的绝对工作区路径，可选指定窗口实例；resolver 核对工作区、Extension Host 实例及运行版本，并选择匹配版本的已安装 MCP 服务。工作区或实例不匹配、身份有歧义时拒绝连接。两个已打开窗口均须重载后生效。

结果更新只对声明查询、实时文件观察和内存结果读取的短暂网络错误最多尝试三次，间隔 0.5 秒、1.5 秒；取消、项目变化、权限、身份和指纹错误不按网络错误重试。合并读取持续断线后不拆成逐 job 请求，本轮不复用旧行冒充新结果；整批结果未知时保留已有导出表格。已完成任务、产物检查和破坏性操作确认规则保留。

## 幂等及失败边界

- 发布前核对同版本 tag 的实际提交、现有资产以及当前 Latest 版本。仅同身份、同提交、同包指纹可跳过重复步骤；同名不同字节或错误绑定阻断，不覆盖资产、重打 tag 或删除历史 Release。
- 远端已有更高稳定版本时不能将较旧包标为 Latest。draft、prerelease、只有源码压缩包、缺少配套包/VSIX/可信 SHA、错误平台或 Latest 不可见均为发行未完成。
- 完整发布包必须排除 token、凭据、用户设置、discovery 文件、科研数据、日志和结果。失败时只报告具体环节和错误，不暴露认证头或秘密。
- 成功报告分别给出源码提交、Release 链接、精确资产/指纹、本机安装及重载状态、远端部署状态。发布失败时明确“源码已推送，远端发行未完成”；不得将本机安装或 mock 更新检查当成远端发行通过。
