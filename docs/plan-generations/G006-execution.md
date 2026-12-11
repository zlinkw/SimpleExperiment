# G006 执行登记

基线 SE `9043e234199a3cbdbb3893e1f3a765661687722f`；候选 `C:/Users/ZLK/AppData/Local/Temp/g006-2gvxwpcj/candidate`。SFTP 基线 `bae57013d7a7436e4106304a4210aa140eaf60ac`，三份旧未跟踪校验文件保留。总控持计划、索引和最终审查；本阶段产品、测试及隔离 UI 租约随交包归还。最终审查及必要失败裁定之前不提交或发行。

B01：从 MCP 发现和 schema 撤下 `report_template`、`task_failure_groups`，对旧调用返回退役错误；API `tasks.failureGroups` 明确拒绝；撤下面板失败分组及不可达的专用拆表写入实现。通用结果比较和其他科研汇总入口此前已退役，保留研究节点比较、矩阵、分支任务记录、原日志、产物和文件读取。没有创建新的退役 MCP 工具。F25/U38 保留原授权菜单、聊天确认和状态查询。

B02：撤首页重复统计及独立全部 PLAN 按钮，保留选中批跑；GPU 合并放设置，容量和历史比较放详情；结果页改次级入口；现有矩阵详情、设置和 PLAN 审核入口保留。旧布局状态兼容走现有归一化，任务产物入口保留。

检查原文及退出码均在候选父目录同名 `.json/.out/.err`。`build-final2` exit 0；`panel-vm` exit 0，编译文件和实际模板剥离后脚本检查通过。`test-1`、`reg-0` 至 `reg-8`、`log-feature`、`log-ui`、`layout-restore` exit 0，分别覆盖任务观察、科研比较及 SDK、轮次、聊天确认、矩阵、GPU、布局、API 和日志；单文件串行，无超时。`test-2` 曾因夹具监听器空值失败，调整夹具后 `reg-0` 通过，原输出保留。

两项完整套件仍失败，不能计为通过：`test-0` 为 `mcpResearchRetirement.test.js` 10/11，原日志换行断言失败；`baseline-retirement` 在原基线同名同症失败。`test-3` 为 `selectedPlanBatch.test.js` 14/15，第四 PLAN 旧输入夹具断言失败；`baseline-selected` 在原基线同名同症失败。已修改的本批退役与按钮断言通过；这些既有失败是否构成交付阻断由总控按规则裁定。

隔离 UI 与 MCP 原始记录 `ui-run8`、`ui-run10`：真实私有桌面 VS Code Extension Development Host 加载候选 0.5.544 与已安装 SFTP 0.2.132，未切换用户输入桌面。真实 MCP 稳定启动器握手；目录不含三个已退役工具，旧调用均返回退役错误；项目文件、PLAN 矩阵及聊天确认状态真实读取成功。面板 GPU 设置/详情交互和授权菜单中原生聊天确认选项可达；实际点击次级结果入口可打开详情。截图路径在各目录 `ui-check.json`，截图受窄侧栏和通知遮挡，不能作为上述所有控件视觉质量已全面验收的证据。夹具项目无 Worker 和项目授权，真实日志、实际派发及本人聊天确认未测；未伪造批准。

首次 `ui-run` 宿主访问既有用户 `.vscode-shared/sharedStorage/state.vscdb`，不能排除已写入；发现后停止该宿主并通知总控。后续宿主隔离 USERPROFILE 与共享状态，现场和全部输出保留。`ui-run2` 至 `ui-run6` 有观察器/夹具准备失败，`ui-run9` 观察器等待 GPU 绑定失败；成功的 `ui-run8` 已验证该交互，`ui-run10` 单独验证结果导航。失败不隐藏。

未运行真实科研任务、连接 Worker、修改项目授权、安装、重载、更新远端或删除文件。主树仅总控的计划及索引变更；源码未提交、未推送、未打发行包、未安装或发布。

## 终审返修

GPU 历史总览及比较均收进详情，打开详情时重绘已有曲线；直接锚点仍由既有导航打开祖先详情。备用模块布局同步。删除不可达的拆表面板专用状态、监听及生成界面，保留旧命令明确拒绝和只读/任务产物消费者；删除只被旧算法测试调用的失败分组实现及面板成功响应，继续观察与搜索路径保留。

原始失败仍以上文和 `test-0`、`baseline-retirement`、`test-3`、`baseline-selected` 为准。本轮 `repair-retirement` 11/11：行记录以 CRLF 分隔，不把 CR 当行内容，保留空行与空格；现有 `log-feature` 和 `test-1` 覆盖原始 CRLF 日志读取。`repair-selected-final` 15/15：夹具补协议 2 声明命令、tmux socket、确认和保留已取消历史的现行契约，断言六个原 commandId、对应命令/输出路径和其他 PLAN 不变。两项均 exit 0。

补 GPU 历史回归 `repair-gpu-chart` 首次 13/14，`baseline-gpu-chart` 同名同症：旧断言将未绘制的补齐点算入真实采样点和时间范围。按现有显示文案及绘图规则修正断言后 `repair-gpu-chart-final` 14/14、exit 0；初始失败保留。`repair-observation`、`repair-observation-ui-final`、`repair-gpu`、`repair-gpu-refresh`、`repair-build-final2`、`repair-panel-vm-final2` 均 exit 0；具体命令及 stdout/stderr 保留在同名前缀文件。未新增性能测试或改变超时。

`ui-run13` 在独立 USERPROFILE 和私有桌面中调整测试侧栏宽度、关闭提示并滚动，三张实际截图及 DOM 结果见 `ui-run13/visual-check.json`；已人工查看：所选 PLAN 按钮、GPU 详情的历史总览和比较提示、展开的结果产物内容均可读。`ui-run11`、`ui-run12` 观察器等待 GPU 控件初始化失败，`ui-run13` 先进入 GPU 页面后通过；记录全部保留。截图后仅移除了失败分组不可达响应和补充备用模块布局；截图针对的默认面板布局未变。真实 Worker、真实项目授权和本人确认依旧未测。原私有桌面首次误访共享状态库风险依上文保留，未作不实推断。

候选 diff 首次空白检查发现 `TaskObservation.ts` 末尾多余空行，已修正并复核通过。

返修后交总控复审，归还产品、测试、隔离 UI 和冻结租约；尚未提交、打包、发布或安装。
