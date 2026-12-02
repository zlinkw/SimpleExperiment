# 需求计划代次

独立需求顺序登记；修订、返修及功能批不另开代次。下一代序号6，单调不复用，当前事实以各代plan/execution为准。

| 顺序 | 代次 | 需求 | 状态 | 计划 | 执行登记 |
| --- | --- | --- | --- | --- | --- |
| 3 | G003 | 全按钮逻辑、PLAN运行与结果汇总正确性 | B01–B03及513试行当阶段通过，待本人Reload，实机外部效果未测 | [计划](G003-plan.md) | [执行登记](G003-execution.md) |
| 4 | G004 | 重要功能、按钮及MCP连续查修 | 520当阶段试行及有限本地验收完成；其后dirty由G005替代未来范围，旧覆盖不追补，原证保留，整代未结案 | [计划](G004-plan.md) | [执行登记](G004-execution.md) |
| 5 | G005 | 通用命令、主线分支管理及功能精简 | B28–32十项/规定检查/两仓Git及527/127累计试行发行终审闭合，SE69b16838/SFTPd95c3ee、index空。真实资产/下载字节/客户端已核，Latest483/118不变。新包未装，现装523/123未Reload及JSONC反证保；安装/Reload后正式UI/MCP联合验收延期，整代未结案 | [计划](G005-plan.md) | [执行登记](G005-execution.md) |

G001/G002已验收，退出日常三代窗口，原文件/证据未删搬。新增独立代次由总控确认；轮换不授权删除。长期踩坑见[大踩坑](../major-pitfalls.md)。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a231cb-3b80-79d2-bc13-340f01ab2566/local`，Sol/high，独占plan/README/协调终审；唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a2330a-035f-7d81-99e4-39ccfb78a24f/local`，Terra/high，承接两仓产品/API/MCP/UI/test/execution/index/scopedGit租约。旧执行01a23120真实10压缩/post5峰300042停写释放后，新执行0压缩双match/continue、完整回执和标题实核通过才正式交权。旧root/执行rollout有引用或物理安全未证，保原位不归档搬删，不唤退休者；通用接续仅按caveman。

当前源码：SE `00c87e18156d97de7f25accc9eaa1778a5ea2116`（B34精确6M，B33为36aaba67）、SFTP `d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a`，两仓HEAD=origin/master；SE现为B35精选4M index，SFTP空index。原[SE0.5.527试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.527)仍绑定69b16838，[SFTP0.2.127试行](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.127)不变，尚未为B33–35打包；精确资产/原证见plan及Temp/g005-b32-index-42tued0n。完整原方案/逐例/首错历史保SE69b16838同路径/execution及原Temp，原失败不抹，不称现场验收。

用户2026-12-02对九项/五批明确“全做”：每批完整功能→集中必要检查→总控审→普通scoped commit/push/fetch闭合后自动下一批。B33/B34各规定检查及SE6M Git已终审闭合，原证各Temp保留；B35构建8门/Panel模块/render3VM/6不同例及1944输入、7selected原bytes比较终审通过，恰7M待普通Git，原证Temp/g005-b35-index-P2hUxW。比对包装encoding:buffer首错exit1/原driver保留，同候选独立fix1比较0；无行为首败，已过检查未重跑。B36–37待前批闭合。B37再核版本/包槽累计试行交付，SFTP未改无新协议复用127。原mixed/六dirtydist/Temp/包/日志/锁/窗口保护，三docs随功能批不独立metadata Git。安装/Reload/现场后置，Latest483/118不动，automation不恢复，不索ACK/循环wait/新监控。

本机实际已装523/123各一次未Reload，523 JSONC缺模块真实反证保；17A修复在524以后包，不称当前523可用。524/124至527/127均未安装。稳定simpleex-mcp仅核文件/导出未握手；旧业务CLI/shim/Draft/Hub/result科研自动链不恢复，Q11撤回/S2后置。Latest483/118无具体提升许可。后续本人联合安排安装、Developer: Reload Window及专用安全实例真实Panel/Host/API/MCP与延期竞态验收；未部署远端、未授权Worker/SSH/Agent/tmux/GPU/科研/传输/删除/ref/deploy/grant，GPU7/MultiModal/原Agent隧道/未保存稿窗继续保护。
