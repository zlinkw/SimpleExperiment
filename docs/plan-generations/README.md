# 需求计划代次

独立需求顺序登记，修订/返修/功能批不新增代次；下一代序号6，单调不复用，事实以当前plan/execution为准。

| 顺序 | 代次 | 需求 | 状态 | 计划 | 执行登记 |
| --- | --- | --- | --- | --- | --- |
| 3 | G003 | 全按钮逻辑、PLAN运行与结果汇总正确性 | B01–B03通过，0.5.513试行源码/发行/安装完成，待本人Reload，实机外部效果未测 | [计划](G003-plan.md) | [执行登记](G003-execution.md) |
| 4 | G004 | 重要功能、按钮及MCP连续查修 | 0.5.520试行源码/发行/安装及当阶段有限本地验收完成，其后dirty未交付；G005替代未来范围，旧覆盖链不追补，原证保留，整代未结案 | [计划](G004-plan.md) | [执行登记](G004-execution.md) |
| 5 | G005 | 通用命令、主线分支管理及功能精简 | B1–27/17A及526/126试行闭合，SFTP046adcd/SEfaece262、Latest483/118不变。B28扩大只读已核10项（9缺陷/1能力缺口）；用户2026-12-02“开始”批准B28–32连续实施，B28限定7例及两仓scoped Git已终审闭合，B29 build八门/Panel VM/限定7例、比较及两仓Git已终审闭合，B30 build/Panel/5不同例最终覆盖及SE Git已终审闭合，原首败/fix1保，B31 build/Panel/4例及输入比较终审通过，现放两仓scoped Git、未闭合，不逐批问；归档mixed修订复用；526/126未装，现装523/123未Reload与JSONC反证保，正式验收后续联合 | [计划](G005-plan.md) | [执行登记](G005-execution.md) |

G001/G002已验收，无活动待决/交班，退出日常三代窗口，原文件/证据未删搬。新增独立代次由总控确认，不能安全腾位时暂停登记。轮换不授权删除；长期踩坑见[大踩坑](../major-pitfalls.md)。

总控《总控·SimpleExperiment G005 精简改造与交付》`01a231cb-3b80-79d2-bc13-340f01ab2566/local`，Sol/high，独占plan/README/协调终审；唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23120-a8a4-73a0-b59f-38c51621088f/local`，Terra/high，原两仓产品/API/MCP/UI/test/execution与串行scopedGit租约继续。双方resolved/turn已核match/continue，priority只记不改。旧root01a22fdc实核9压缩/post5峰301542自然触发，新root0压缩资格/完整背景通过，旧root无在途并明确release。旧turn结束/rollout引用与物理安全实际核后才可归档，有引用原位保留；前执行01a22f9d/01a22caa/01a22b44及旧总控退役不唤醒。caveman唯一接续，同id hourly按现任和plan，不循环询问/索ACK/误唤合法待审角色。

当前已闭合SE `faece2625a3ee07124c3502d12681d19d2f2dbaa`、SFTP `046adcdffb38fba79c1392b259a49be936a6d403`，两仓HEAD=origin/master/空index。B30原证在Temp/g005-b30-index-2x_60eoq（git30-00-stage至17-index、10比较元数据），原B首败/限定fix1保；B29原证在Temp/g005-b29-index-4fd0bnv3（git29两仓01–17，10比较元数据）、限定7例/build/VM已审；B28原证在Temp/g005-b28-index-9lq272ca，git28-{sftp,se}-01至17（10-compare.json）、test-a/b/c、input-compare保原位；B27原证在g005-b27-index-6vjggf05。完整B26范围/原门在SEd7398f46同路径及Temp/g005-b26-index-1mmp5emw，较早细节/首错在SE312f3cfd同路径，当前归并保剩余范围与边界。批准功能/各门/历史首错/包SHA及原证唯一保plan/execution和不可变提交，不复制证明链/单独metadata Git。原mixed/六dirty dist/全部Temp/包/日志/junction/事故锁/用户窗口保护；既有禁例不复跑、准备8例例外已用。

本轮顺序为MCP业务能力→完整profile/精确ID/目标/上传身份→scope/key/大小写→上传/浏览/刷新/长API→同Provider启动收缩及累计交付。完整功能→集中检查→终审→普通scopedGit闭合后下一批，不逐批重问。MCP/面板同能力、确认与真实结果是完成条件；Q11撤回、S2后置，不加兜底/新身份/指纹/全配置冻结。

524/124、525/125、526/126各一次package/试行发行已审未装，已装仍523/123各一次未Reload；17A JSONC修复已纳新包，不能称当前523可用。526/126 Release、完整SHA与原证路径见plan。稳定simpleex-mcp仅核文件/导出未握手，旧业务CLI/shim/Draft/Hub不恢复。Latest保持483/118不提升/降级。安装/Reload/正式UI/MCP及延期现场竞态后续联合；真实Worker/SSH/Agent/tmux/GPU/科研/传输/删除/ref/deploy/grant未授权、远端未更新，GPU7/MultiModal/原Agent/tmux/隧道/未保存稿窗保护。B28–32全部实施已获明确授权，顺序为上传映射身份→产物列表精确读→状态日志回执→MCP完整profile→分支流式导出与累计试行交付。完整静态交包→集中必要检查→终审→普通scoped Git闭合后自动下一批；原执行租约继续，不索ACK/另起metadata Git。安装/Reload/正式验收与真实端仍未放行。
