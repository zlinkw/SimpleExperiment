# 需求计划代次

B74 按用户要求以单会话集中检查、验证并提交全部无误的工作区残留；复用通过结果、保留失败日志，原六项保护 dist 已获检查提交授权。NWPU3 单 seed 42 的 MCP 全流程现场验证随后执行，服务器显存阈值允许临时设为 10000MiB。

B73 增加面板注册当前项目 MCP，覆盖 Codex、Claude Code、Google Antigravity，保留已有服务与项目授权。SE c49ebd92 已推送；[0.5.539 试行版](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.539) 的下载包与校验文件已核验。

B68–72 从 SE 0.5.537（60adce3b）继续完善 AI 管理验证轮次。日常只用用户选定的一个 seed，覆盖 15 项已批准功能，包括批量准备分支、并行派发、按预算调参、同条件比较和整轮收束。最终框架冻结后，正式多 seed 验证另由用户明确同意。

B68 整轮声明与分支准备、B69 整轮排程与 GPU 组准入、B70 单 seed 调参、B71 跨节点结果对比分别已推送 SE 923830b1、95a630b2、04d2a226、77844871。B72 最终框架冻结已推送 7d9a0790，累计试行版本为 [0.5.538](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.538)。下载包与校验文件、实际网页更新客户端已核实。

B63–67 已随 SE 0.5.537 试行发行，配套沿用 SFTP 0.2.129。各批源提交、回归结果和现场验证范围见 G005 计划与执行登记。

独立需求顺序登记；修订、返修及功能批不另开代次。下一代序号8，单调不复用，当前事实以各代plan/execution为准。

| 顺序 | 代次 | 需求 | 状态 | 计划 | 执行登记 |
| --- | --- | --- | --- | --- | --- |
| 3 | G003 | 全按钮逻辑、PLAN运行与结果汇总正确性 | B01–B03及513试行当阶段通过，待本人Reload，实机外部效果未测 | [计划](G003-plan.md) | [执行登记](G003-execution.md) |
| 4 | G004 | 重要功能、按钮及MCP连续查修 | 520当阶段试行及有限本地验收完成；其后dirty由G005替代未来范围，旧覆盖不追补，原证保留，整代未结案 | [计划](G004-plan.md) | [执行登记](G004-execution.md) |
| 5 | G005 | 通用命令、主线分支管理及功能精简 | B47–51 的 15 项已通过规定回归、普通 Git 及 533/128 累计试行发行终审；更新改用Release网页，保手动与包校验，每运行Host本地12点检查。Latest483/118不变，新包未装；安装/Reload后正式UI/MCP联合验收延期，整代未结案 | [计划](G005-plan.md) | [执行登记](G005-execution.md) |
| 6 | G006 | SimpleExperiment 功能与界面精简，MCP 同步 | 候选终审通过，试行交付待核实。F25 与 U38 保留 | [计划](G006-plan.md) | [执行登记](G006-execution.md) |
| 7 | G007 | Worker 任务调度、产物同步及界面修复，UI/MCP 同步 | 试行候选 0.5.560 和 0.2.133。跨 Worker 转移核实至本机待派，未验证零配额目标端运行 | 本机保留 G007-plan.md | 本机保留 G007-execution.md |

B59–62 共 16 项已随 [SE 0.5.536 试行版](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.536) 交付，绑定 cd64ab9f。安装包及校验文件实际下载与原件逐字节一致，两组更新客户端只看到稳定版 SE 0.5.483 和 SFTP 0.2.118。SFTP 复用 0.2.129。新包未安装，真实 Worker 未部署。功能范围见 [当前计划](G005-plan.md)。

B56–58 已交付。显卡与运行状态分别推送 SE 73b6c604 和 f5424a77，日志五项通过构建、面板脚本和 11 例隔离检查。累计 [SE 0.5.535 试行版](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.535) 绑定 4943df79，实际下载校验和两组更新客户端检查通过。SFTP 沿用 0.2.129，新版安装与真实 Worker 验证后置。

B52–55 为 533/128 之后另行批准的 15 项日常工作流扩展。B52 四项文件传输功能已通过 30 例隔离测试及运行文件校验，已推送 SFTP 4d68b9fc。B53 四项 PLAN 面板功能通过构建、面板脚本及七例回归，已推送 SE d68d6eb4。B54 四项任务与产物功能已通过构建、面板脚本及 28 个不同用例，已推送 SE bf45888d。B55 传输列表、服务器编辑及离线预览的 19 例隔离回归通过；累计 534/129 两包已核对版本及 SHA256，SE a75c7fa3 与 SFTP f164ae9e 均已推送；[SE 0.5.534](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.534) 和 [SFTP 0.2.129](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.129) 试行版均已实际下载校验。两组更新客户端仍读到稳定版 483/118。新版尚未安装，未进行真实端验收。

B46 的 15 项已全部批准。B47–49 共 11 项已验证、推送至 SimpleSFTP（1d25d9c、fbb69c89、10d72e35）。B50 两插件容器根映射及 SE 离线导入已通过两仓 22 个用例和规定构建检查，已随 SE 822c0d6b、SFTP 190ca36a 推送。B51 余下两项通过 15 个用例，15 项均已验证。累计 533/128 两包身份与 SHA256 已终审，两仓源码已推送（SE a8f718f6、SFTP 0d737b7c），[SE 533](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.533) 与 [SFTP 128](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.128) 试行发行已终审。两仓各一次创建，实际标签均绑定相应提交，下载 VSIX 与 checksum 逐字节相同，包内身份与 CRC 通过。真实网页客户端用 523/123 和 533/128 两组版本均只见 Latest 483/118，无降级；新包未安装、未 Reload 或部署到 Worker。

B45已完成：用户已批准补齐planLogs/remoteDirs两个SFTP查询返回后的身份核验，实现及规定检查已终审，六入口矩阵/构建/Panel VM通过；准备脚本解析首错与独立fix1保留。532版本及一次package十三门/包身份/闭包/定向秘密/输入bytes已终审，包3195597字节/SHA256 f25f1ba12bedeaab27d62e9ea10f6b7550d2a819f722a9262abccd364dba4060；普通Git已终审：6d92b0df546834e4fbb51bfc9271e3d2eb5485de=origin/master/index空、精确8M；[532试行发行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.532)最终通过：首create422/exit1原证保留，真实空槽复核后一次限定fix1成功；API/tag/两资产/下载rawbytes/CRC身份、实际网页523/123与532/127两组均通过。Latest483/118与权威tag不变，SFTP127复用，未安装/Reload/真实端。其他功能本轮无新充分依据，未声称穷尽；原保护与后置现场边界不变。

B44已完成：用户批准Release网页直链检查、保手动与包校验，并新增每个运行Host本地每日12:00检查（错过不补、无自动安装/Reload）。规定检查有效28例/修后build/Panel VM、真实网页六请求及531只读槽预检已终审，0.5.531版本/package已终审，固定包3195584字节/SHA256 342b24cc3d0993469672e233ed476312749a08d2255a3d89759bc71e0e44c3ea；普通Git已终审，B44闭合时HEAD=origin/master 6518eb161342d90778490690dcb636b45143fd70/index空、精确12M+1A，[531试行发行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.531)终审通过，一次create、真实tag/两资产/下载逐bytes/CRC/身份均符；发行后523/123与531/127两组网页客户端各一次通过，无REST/不降级，Latest483/118及权威tag不变。SFTP127复用，未安装/Reload/真实端。平台选择首败及限定fix1保Temp/g005-b44-index-1796209898079。B44发现的SFTP两只读入口遗漏已获B45实施授权；其余继续盘点。

当前B39–43十项全部实现、规定检查及累计530试行交付已终审。B43闭合时SE HEAD=origin/master `2d7c97da2b7e5df3cac211f0e6ff4fcd17a46615`/index空，B43精确12M；SFTP仍d95c3ee/空index，复用127。[530试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.530)绑定该提交，包3194224字节/SHA256 `3bf2d8fced6499ad910b62ce0887eb95e5e8dc344038f4af0814468499a63b16`。真实tag/两资产/下载逐bytes/CRC与身份通过；客户端首轮及fix1两次403原证保留，期限后fix2于10:41:38.367Z及530/127组10:41:39.155Z均通过、只见Latest483/118、不降级。B40首次文件symlink EPERM后限定fake修订通过，真实目录Junction已测、OS文件symlink未测。原证Temp/g005-b43-index-lheddiua.b0s及各批候选；终态仅工作树更新，不另metadata提交。安装/Reload/真实端仍后置，整代未结案。
G001/G002已验收，退出日常三代窗口，原文件/证据未删搬。新增独立代次由总控确认；轮换不授权删除。长期踩坑见[大踩坑](../major-pitfalls.md)。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a234b6-8ce7-7b00-8234-a15e8ea16ce8/local` 独占 plan、代次索引与终审。B69 推送后前任执行 01a23a77 达到自然接替条件（6 次压缩、post5 峰 300007），已停写，无在途动作。现任唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23b74-b61e-77d1-a6a3-feabfaf4a347/local`，已核实实际与配置均为 Terra/high、0 次压缩，已交付完整背景回执。从 B70 的原候选承接产品、测试、execution、index 和经授权的 scoped Git。旧聊天与证据保留原位；前次交接见 SE 95a630b2 同路径。

B38已推发行基线：SE `18e615e7c6e1c1d12cdc435969322fdcf14150c9`（B38精确10M）、SFTP `d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a`，当前源码与同步终态见上文。SE[528试行发行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.528)及真实tag/资产/下载字节/客户端已终审；包3193353字节、SHA256 `2b8d32241a658ab2d4656073c3485a051e223fa1e4bd24f870d95fb4ad94e230`，原证Temp/g005-b37-index-iGL6iO。gh认证缺失exit4及客户端403首错、限定fix1保plan/execution及原证，不称首轮全绿。历史原方案/逐例保SE98850893/69b16838同路径及各Temp。

用户2026-12-02新增B38：删除激活/30分钟自动检查、保手动入口与安装/journal/runtime提示。Temp/g005-b38-index-WSk4Mv的build8/Panel模块render3VM/13例首轮通过；529一次package13门及包身份/闭包/定向秘密/输入比较终审通过。包3193256字节、SHA256 `0807f2f850ddaac51fb0915103ef193a2278b061086e41f0645f34113a6c09ed`。10M普通commit/push/fetch终审闭合，HEAD=origin/master/index空；git38换行比较首错及限定fix1保原证，[529试行发行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.529)及真实源验证终审通过：首create500/exit1后只读确认空槽、限定fix1成功；原错保留，两资产真实下载逐bytes/CRC身份及实际win32客户端两组均通过；SFTP复用127，Latest483/118不变。全部mixed/六dirtydist/Temp/包/日志/锁/窗口保护；安装/Reload/现场后置，automation不恢复，不索ACK/循环wait/新监控。

本机实际已装523/123各一次未Reload，523 JSONC缺模块真实反证保；17A修复在524以后包，不称当前523可用。524/124至532/127均未安装。稳定simpleex-mcp仅核文件/导出未握手；旧业务CLI/shim/Draft/Hub/result科研自动链不恢复，Q11撤回/S2后置。Latest483/118无具体提升许可。后续本人联合安排安装、Developer: Reload Window及专用安全实例真实Panel/Host/API/MCP与延期竞态验收；未部署远端、未授权Worker/SSH/Agent/tmux/GPU/科研/传输/删除/ref/deploy/grant，GPU7/MultiModal/原Agent隧道/未保存稿窗继续保护。
