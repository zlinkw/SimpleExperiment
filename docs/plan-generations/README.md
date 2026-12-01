# 需求计划代次

按独立需求固定顺序登记，修订、返修和功能批不新增代次。下一代序号6，单调递增不复用；当前事实以各代计划及执行登记为准。

| 顺序 | 代次 | 需求 | 状态 | 计划 | 执行登记 |
| --- | --- | --- | --- | --- | --- |
| 3 | G003 | 全按钮逻辑、PLAN运行与结果汇总正确性 | B01–B03通过，0.5.513试行源码/发行/安装完成；待本人重载，实机外部效果未测 | [计划](G003-plan.md) | [执行登记](G003-execution.md) |
| 4 | G004 | 重要功能、按钮及MCP连续查修 | 0.5.520试行源码/发行/安装及上阶段有限本地验收完成，其后dirty未新交付；整代未结案。用户以G005替代未来范围，旧覆盖证明链停止，不追补为新开发前置；原源码与证据保留 | [计划](G004-plan.md) | [执行登记](G004-execution.md) |
| 5 | G005 | 通用命令、主线分支管理及功能精简 | 1–20及17A检查/Git已闭合；524/124两包各一次打包已审、准入Git，试行发行待下一门。523/123试行发行/各一次安装已完，但523缺jsonc反证仍保，17A尚无替代包/安装/实机验收；整代未验收 | [计划](G005-plan.md) | [执行登记](G005-execution.md) |

G001、G002已验收、无活动待决或未交接事项，退出日常三代窗口；原文件/证据未删或搬移。最多保留最近三代必要身份，新增独立需求由总控确认；无法安全腾位则暂停登记。轮换不授权删除，规则见multi-session-implementation及项目约定。长期踩坑见[大踩坑](../major-pitfalls.md)。

总控《总控·SimpleExperiment G005 精简改造与交付》`01a22fdc-ad81-7760-9248-6e1d39898c16/local`，Sol/high，独占plan/README、协调与终审；执行《执行·SimpleExperiment G005 精简改造与交付》`01a22f9d-5809-72e1-95fd-862bd0ae43b0/local`，Terra/high，独占产品/API/MCP/UI/tests、execution及两仓串行scoped Git。resolved/实际turn均已核match/continue，priority仅记录不改档。旧总控01a22bd5、旧执行01a22caa/01a22b44及更早角色停写释放，不唤醒或新建替代链；有物理引用的旧rollout原位保留。接续入口caveman，hourly同id automation按当前plan判断真正意外idle，合法待审核不重派。

现SE `296674cac9852c9768aa1e1039ca67f7419c82c6`、SFTP `9488481427d5c7cf1f9d773848fa565c252e1198`，各自已普通commit/push/fetch且HEAD=origin/master。历史SHA/首错/候选原证/包身份保plan/execution及不可变提交，不重建证明链/metadata Git；原五批详案从B5取回。MCP与面板同能力/行为/确认仍是完成条件。

用户2026-11-30批准6–10，2026-12-01三次“开始”依次批准11–15、Q1–Q7按16–20及Q8插17A。16–19/17A已闭合，18原类型/fixture首错保留；19 `Temp/g005-b19-index-ymnrclw2`精确13项和语法通过无行为首错，两仓各3项Git闭合。SE预检遇root归并致比较断言exit1未提交，按最新字节复检成功，原证保留。20已修Agent动作投影，7不同例/build8/VM通过，原VM/TS夹具失败及定向fix1保留；Git已闭合。root两次写前长度失败均未写、暂缓到达时Git已完成，原docs更正随累计交付纳入，无改历史/metadata周期。17A原错纯模块exit1仍保，包前新门待末批package。

已装SE523/SFTP123各一次、未代Reload，原目录/包/资产保留；523面板问题不能凭旧静态闭包通过声称可用。旧业务simpleex CLI/Draft保持退役，稳定入口simpleex-mcp，不补旧shim/重装旧版。末批累计新补丁、包和试行Release逐门审核，权威Latest483/118不提升/降级；安装、Reload及正式UI/MCP和前期延期项留后续联合验收。真实Worker/SSH/Agent/科研/传输/删除/ref/部署仍未授权。保护GPU7、MultiModal、原mixed/六dirty dist/全部Temp与事故锁、未保存窗口；准备8项例外已用，禁例不复跑。文档随功能批，不单独提交或审计。
