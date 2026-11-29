# G005 SimpleExperiment 精简改造计划

> **总体执行要求（用户2026-11-27明确要求，接替会话必读）**
>
> **严格按下列五个功能批次依次实施。跨批次发现只补充到所属批次计划，不插入当前批次，不提前实现、测试或提交。当前批完整实现→集中必要验证→总控审核→提交推送完成后，才进入下一批。**
>
> **会话接替必须继承当前活动批次及上述边界；不得因换班、局部发现或“顺手修复”重新多批并行铺开。**

来源：2026-11-24《需求分析·SimpleExperiment 方向重定》（01a20b8c-e8c7-76d3-bf67-1da7b57ff7c0）的用户决定及本代后续裁决。第1批已验证、审核、提交推送并fetch核一致；唯一活动转第2批，第3–5批候选原位保留、暂停扩展。整代尚未交付。

## 1. 负责人、现场与记录

- 唯一总控兼最终验收《总控·SimpleExperiment G005 精简改造与交付》01a21b35-fa79-71d1-9a9a-6369d373d55c/local，Sol/high，仅写本文/代次README及协调审核，不跑产品测试；唯一执行同题《执行》01a21d00-e15a-7202-8de5-c143f53e7bf3/local，Terra/high，持execution、产品/API/MCP/UI/test与串行Git。均亲核resolved/实际turn match/continue并交权；前任链见execution，不新增角色。
- 普通Windows原树master→origin/master。2026-11-29第1批FF push/fetch已核两仓HEAD=origin/master：SE5567146c376c43322c253d19e5dfa88d508e0f06、SFTP5b3be4eab54d096a05299e15e3e0036dc4243cae。后批dirty、六原tracked dirty dist和全部temp/日志/原证/包/摘要保留，不覆盖/stage/restore/清理；旧事故子树未知、锁保留。
- 本文cap18000，90%全文归并；命令/首败/误跑/超时/有效结果/未测和历史指针见G005-execution。三份代次文档随功能批提交。P0已放行；G005替代G004未来范围，G004未完/原证保留，不追补旧覆盖/闭包。
- 原automation同id/prompt/ACTIVE/hourly指向现总控，按唯一执行指针恢复意外idle，不打断active。协调遵全局AGENTS：局部记execution，阶段包/阻塞/决定才消息，不索ACK。总控无独立待办可空闲，执行继续；旧turn结束且引用/字节安全才归档。
## 2. 产品目标与基本契约

插件让用户从项目窗口准备服务器、提交真实命令、GPU排队、查看进度/原始日志/产物；AI负责科研代码、命令、方案和结果分析。主线窗口管理登记主线及全部分支，即使分支窗口关闭也能查询、提交、停止和清理。默认仅明确选中的分支、PLAN和任务运行，“全部运行”须显式选择。

以当前完整默认面板（PanelHtml委托legacy）及Host/runtime为功能全集，不能只看MCP或模块化Section；不附带迁移UI架构。主线Host显式绑定分支根、远端根、PLAN/config/env/client/probes/codestate/queue和同步范围，不临时切全局workspace/client再恢复，不用继承可变Host模拟隔离。复用BranchProjectService登记/worktree创建，解除BranchPlanDispatch目标窗口在线依赖。分支代码/输出目录独立，共享数据和环境须明确配置。

PLAN保stable id、name/简短purpose、实际command/params、独立output_dir；workingDirectory可继承项目根，matrix及独立outputs声明可选，Worker/env/GPU/资源要求继承项目设置或显式覆盖。提交冻结实际输入，执行端不再解释科研PLAN生成另一套命令。取消wrapper/adapter/科研YAML、train/test/train_test、CSV/checkpoint、科研日志格式和Python参数推断门槛，不改消费项目科研配置。

插件记录实际项目/分支、PLAN版本、命令、既有代码来源身份、Worker/GPU、commandId、真实窗口、时间、退出码和产物路径，复用现有保存位置，不造任务数据库/证明系统。新正式任务统一protocol2：本机管理启动/停止意图，独立tmux Scheduler管理接收队列，任务窗口执行，声明artifact manifest核产物；UI/API/CLI主动查询同一事实。未派任务本机暂停，已接收任务不因Agent/VSCode退出而重放或丢失；Scheduler仅从现存窗口属性重建，不读旧队列JSON重派，不新建attempt、正式目录锁或额外运行状态文件。

旧任务/旧版本不自动兼容、补字段、迁移、继承完成、重建或重派；旧记录/文件/产物原样保留，重排/恢复入口明确unsupported。原精确停止入口保留，缺projectId时可传当前规范项目身份，由远端核原commandId和实际窗口，不能回写/复活旧任务。显卡预约只取当前执行证据，不累历史unknown。

## 3. 保留与退役功能

| 功能 | 最终行为及边界 |
| --- | --- |
| 项目/PLAN | 保根/PLAN目录/远端根/env/sync设置，列表/筛选/打开/保存/模板、矩阵预览、显式批交、归档/恢复/复制/再次运行；恢复不自动启动，不强改科研结构。 |
| 准备/连接 | 保自动代码同步、静态实际入口探针、全部启用Worker就绪、正式输出目录、身份/路径/资源/冲突校验；合并重复不缩范围，含同步不称只读。保Worker/Xshell/动态隧道端点/冲突/连接及Agent生命周期/版本，不从Hub历史补目标。 |
| 环境 | 传用户env启动实际命令并回传错误；不import torch/安装/修环境/改shell，不比较Agent与科研解释器。科研显式诊断仅用户主动。 |
| 同步/文件 | 保SimpleSFTP上传/下载/Worker间传输、范围/进度/取消/失败恢复，上传不强制Git提交；默认whole work_dirs（兼容work_dir），每job最新产物∩用户选择至全部启用Worker，取消不补回，tmp/result合法，rawmetrics不自动落本机。 |
| GPU/队列 | 保监控/历史/温度/真实进程/高亮、指定/自动GPU、配额/每卡并发/卡数/显存比例/预算、批准备/Worker分配/Scheduler重建；高亮非归属，科研日志不判资源/成功。 |
| 控制/状态 | 保提交重试/取消、排队召回/转移、明确失败重试/再次运行、精确停止和真实窗口/退出/完成；未知先核不盲发，无自动科研重跑。原始增量/历史/完整日志、列表/capture、文件表/同步状态/打开下载/AI报告保留，报告不审核科研结论。 |
| 输出/清理 | 保独立目录/冲突/显式覆盖审核/旧产物隔离恢复/PLAN关联清理；清卡不抹归属，不增自动清理或删差结果，详第6节。 |
| 退休科研/Git | 统一命令，调试用标签/独立PLAN；退wrapper/adapter/指标与日志语义/alias列映射/数据集识别/总表拆表聚合发布/导出排名比较/科研可用性，交AI及项目脚本。自动commit/push/PR合并/祖先更新/GitHub覆盖/备份交AI已有工具；保分支Git、源码identity、精确ref收尾，不造引擎。 |
| TB/布局/维护 | TB原生+自定义曲线解耦，见第7节；保服务器/env/sync/资源/TB设置及布局顺序/宽高/行列/固定按钮位置/保存重置，失效按钮提示，不全局重置/删配置。保低流量/暂停恢复/观测（远端继续）、诊断错误/日志包/面板恢复/更新/必要缓存/离线只读快照，退离线科研引擎。Hub/Draft调试审核晋升继续退役。 |
## 4. 完成、停止与辅助服务

执行结束、产物状态和科研成功分开。仅当前protocol2声明命令的精确项目/Worker/commandId/任务索引/输出身份，取得本轮真实tmux退出0和独立声明产物确认后才能固定完整完成。前台进程树用remain-on-exit、pane_dead/exitCode，禁结束后exec bash、后台脱离、PID/pidfd/退出文件兜底。只保日志原文及采集/执行器明确结构错误，不按科研关键词判断。

完整完成事实简存既有本机队列，重载仍有效；TTL、断线、慢日志、排队或本轮查询失败只记本轮未知，不撤销完成/减少PLAN完成数或刷新原证据时间。仅更新的真实产物缺失/损坏、身份冲突或非零退出解除并提示，不自动重跑/重派/清理。事实不跨命令/run/Worker/输出复用，也不是运行/停止/覆盖/删除许可。旧历史完成不能伪成本代确认。

停止只绑定原commandId、服务器/项目/工作流及实际精确window/socket，先在原Scheduler记录取消围栏再关原任务窗口，主动查窗口消失和队列撤出；不加科研revision/hash/CSV/env/attempt/版本一致门槛，不按前缀/整个会话/server/PID杀进程。连接失败、归属冲突或围栏未确认保原停止意图，不换窗口盲发。已知原socket不可达为unknown，当前server空列表不证明原任务停；召回socket与原operationId持久，重派新命令不继承旧socket。

Agent辅助服务的任务/队列/unknown登记永不阻准备/迁移/升级/停止/重启，也不清空、改写或重派任务。服务归属核实际服务器、项目、runtime、状态根和指定tmux窗口，任务数/遥测变动不使确认失效；保独占服务锁、来源hash/版本，不逐项审历史日志/科研产物。HTTP不健康不阻关闭已核精确服务窗口，禁PID/端口扫描、pidfd门禁或整个会话/server关闭。Xshell受管登录段静默，结构化回执经API，原用户登录输出保留。

## 5. 同步、项目绑定与共享资源

### 5.1 当前项目命令及传输（第1批）

协议2作业产物走CompletedJobSyncHost→LatestJobArtifacts→mergeLatestWorkerVersions，不拼新tmux与旧科研summary；legacy historic/无来源基准不能自动恢复为本代内容。selected∩latest、当前输出声明、内容基准、SSH来源/目标和实际未知writer防重贯穿消费者；来源漂移/未核阻相关作业，目的端局部失败为partial且其他目的端继续，不能涂绿。失败/未知范围不靠旧completed路径清单授权覆盖。

允许原tar/Worker链最小远端operation身份、精确范围和执行期FD占用，最终任务启动共用现有账号gpu-admission.lock短准入；登记只在已核受管状态根，不在实验/输出目录造状态文件、daemon或任务库。活writer不凭本机quiet/退出、TTL或旧回执结算，独立路径继续。普通SFTP不强求Scheduler在线/安装tmux；已知受管查询失败按关联范围unknown，缺客户端明示未检查；不承诺绕协议旧端的未来保护，也不忽略已知现存writer。

第1批仅当前原生tmux server及任务已知精确socket的读取/query/stop/取消围栏和必要传输准入；不借此纳入第2批共享socket登记/全server遍历。新任务/控制窗原生@se_root仅关联实际根，不代替command/退出/产物证明；旧无根且无法归属的活窗口保持相关unknown，不补写旧窗口。没有原socket时不能在默认server新建围栏假结算。

普通代码上传保既有37418917/codeUploadParallelBranches规格：严格>3h按长期授权精确接管；年轻、invalid/future/missing时间须本轮SFTP原生精确确认实际op/instance/start/scope，客户端bool不算。此例外仅准本轮覆盖，不证明旧writer退出、内容正确或codeproof就绪；新上传成功正常返回，原未知待精确settled退出证明和来源/残留代码核查，不扩其他操作/项目/清理/任务启动。

### 5.2 分支、跨窗口/电脑/别名与共享GPU（第2批）

root隔离state/probe/client/queue。分支用自身SSH binding，不覆写sharedservers.json/借别项目认证；保OpenSSH alias/config/agent key。原argv本机ssh -G冻结有效host/user/port及认证来源摘要；显式非22优先，旧默认22保alias配置，发送pin实际端口。展示alias/effective/root，变化重审；-G不证历史endpoint/退出，Windows alias非物理身份。父子控制器/preflight/inventory/tar/ledger/retry/确认共用绑定。先核host/port/原alias关联再核别项目目录；无关坏配置不挡，相关未知保守，目录重叠拒绝。

跨alias同账号以首字节前远端短准入及执行期FD占用为准，不凭Worker标签/hosttuple判独立。旧未知只关联本项目/本轮节点，保samealias/requestkey门禁；无关联serverToServer不加全局门禁，不因同path全SFTP unknown，旧记录不rewrite/settle。

广域准入fresh全查实际/显式socket，短锁核占用/预约。gpu-admission.lock原inode存endpoint，不rename/建每任务file、中央queue、daemon或长GPU锁；初始化/接收短锁内可记真实canonical root、Worker、socket、controller window/epoch，用时重核，登记不证活跃/完成。旧仅socket记录保留，不猜填/TTL释放/清除，广域未知不冒安全。精确查询/停止只核原socket/原Scheduler及已核关联controller，先全部确认围栏再关原窗；无归属旧地址不扩停止范围，相关不可达保intent，窄结果不冒全域完整。普通SFTP仅有保存路径且无tmux/Scheduler不拒绝；明确required或实际登记socket查询失败仍unknown。任务/window含socket，共享采样非预约；代码/输出/Agent/Scheduler隔离，GPU按实际设备共享quota/显存/每卡并发，不造公平框架或承诺阻同账号外部命令。

分支内存文本保既有4 MiB限额；超限/二进制复用同root/Worker/SSH的实际下载入口，不截断/落回主项目。用户确认的单文件非memory映射下载按本轮inventory精确bytes/SHA流式校验，不受普通128MiB批限/1GiB文件限误挡；普通多文件及memory边界保留，不加通用选项。确认完整源/目标与原覆盖语义，失败不报成功；rawmetrics不自动落盘。

## 6. 后台删除、分支与Git收尾（第3批）

### 6.1 流程、范围与许可

预览解析登记/配置的本机及各服务器真实目录，主动查存在性/类型/影响，原生两页完整展示node/user/port/safety/control root/type/path、dirty/活动任务/保护/未知，真实按钮批准后后台执行、逐项主动核实、全目录absent才收尾登记。SE只保预览选择，SFTP两页不叠四页；API只能请求页面，bool/phase/replay非真人确认，cancel/close/context变无批准。人审/RPC不占长锁。

confirmed_paths按本人精确路径，任务/PLAN/revision/共享引用/代码配置来源/旧操作/资源登记只提示，不隐含停止。普通移走/恢复仍原规则。整体登记分支另准dirty完整展示后删除及副本根例外：verified父/容器safety root的strict child，可删自己的.git/worktree指针，不删祖先/commonDir/sharedobjects、其他分支/共享数据env/机器状态，不扩普通dirty清理。外部产物不自动加入；worktree按实际Git关系收尾，不能只删目录。local/GitHub ref分别可选默认不勾；外部AI核合并成功再提示同入口，失败/未知不伪合并，不造GitHub轮询。当前只准实现，无真实删除/ref授权。

### 6.2 安全、分组与主动观察

全程保canonical safety root、直接parent、固定file/directory、链接/reparse/mount/escape防护，首删前整批预检，每项即刻重核身份/type/parent，成功cd且physical cwd一致后仅./直接子项；PARENT_CD_FAILED/root/type/link/escape停该owned batch。远端host/绝对safety root来自当前配置，preview只读batch-inspect/stdin bootstrap -B，不猜路径、安装runtime或写父容器。

普通多frozen token同次审核也复用原生两页/backendGroups；单token ordinary不加页，强真人项不降。二页后首mutation前全复核同backend所有成员，任一真实变→该backend零mutation全停、新preview新双页，不执行器内剔一行继续；独立backend继续，本批完成不使其余未变项失效。mutation后留executed/unsent/unknown，不盲新token；发前持久submission fence，unknown response/backend pending不撤回重发，明确notSent才撤。cancel入准入后RPC前重核，撤失败unknown；未审核unverified见absent不入targets、reappear不自动发送，send核disposition/approval。

不同ssh-G tuple非物理独立证明；跨route复用batch-inspect本轮bootId/UID及冻结route/rootIdentity，首发重核。同bootId跨UID保守依赖组，不冒同账号/目录、不据此去重借权限；不同有效bootId可独立，缺证仅相关跨route unknown，不加单route/普通传输通用门禁。分支只查overlap必要peer；离线/未核alias提示，证同真实目录才完整列影响aliases/执行一次，不冒未选alias已删；其他真服务器同path独立。

FS本轮主动absent+实际window退出才移出审核/重连；nonzero仍显示“路径不存在；执行器非零退出N”，exit0后query失败unknown可重查。本机quiet/旧回执不证明absent，窗口未确认退出不释放/重发。operation只留request/operation identity、失败状态/原exitCode/真实已有log locator，裁targets/inventory/fingerprint/snapshot/recovery/audit，不存整error path/stack/output。OutputChannel/console只当前会话，不能虚称重载可读/新日志DB，无detail不把absent放回。

全部删除/自动清理/分支worktree/隔离空目录/日志cache/覆盖清理后台及时回请求非完成；仅真实重叠读写互斥，metadata短锁外做UI/RPC/长执行/日志，unknown防重、独立目标/功能继续。保5200分块/等待/并发，无新性能项。普通sync.serverToServer(deleteOnly)旧直删及codeSyncContextFence的stale/cancel/scope-change/pending四清理场景留本批，原断言保留，不夹第1批copy capability/上下文测试。

### 6.3 控制根、权威登记与元数据

程序/control/snapshot/lock必须在整批删除目标外，safety root另绑；只取明确既有Agent/runtime/worker-state/account受管位置，人审后执行阶段prepare，不猜example/清字段fallback根内/自动迁移停止Agent。存在/unknown只读核，冲突仅暂停该target并给配置/迁移后重查；BRANCH_ROOT_EXECUTION_NOT_READY/BRANCH_CLEANUP_CONTROL_ROOT_REQUIRED须控制、真实window生命周期、观察/部分结果全通才解除。

branchRelated/consumerRoot/peerlist非权威：SFTP只读actual API discovery branch-projects.json(schema1 ancestors.gitRoot/branches.workspaceRoot)，canonical/ancestor overlap；合法absent普通SFTP，损坏/unsupported仅相关删除原生人审，不全局挡upload/query。SE同宿主已active exports只读registered id/root、enabled Worker SSH route/remoteroot/protectedroot，ProjectConnectionProfiles.peek(false)不migrate/save，copy非live ref、不返password/token/key/rawprofile、不任意root请求，activate各有效return保API。SFTP不awaitactivate循环，不可读报error非[]，仅相关有界peer查。

复用ResourceOperationLeaseManager按canonical实际ledger file+consumerRoot/token独立namespace；短锁内disk reread→validate/merge owned fields→atomic write，覆盖全部direct write，内部held exact lock不nested。intent落盘释放→外部call→短锁merge，不只锁save旧row；同key快busy/recheck，无30swait/全局busy/retry。活/unknown owner不TTL抢，证退出后重核owner/window/record；Windows只异步pwsh/.NET GetProcessById/HasExited读positive PID、结构alive/gone/unknown、<=10s/windowsHide，无5.1/信号/scan/WaitForExit/Kill，超时/权限/坏输出unknown、PID重用alive；仅本机metadata，不解远端unknown。用现有独立lease目录/空owner槽，不造全局bakery/过渡层/自动cleanup。

Plan产物cleanup review/refresh和transfer同改；旧completed paths不解覆盖门禁，本轮exact absent+executor exit仅当轮使用，reappear重审。保真实entry run/source/destination、未完成范围/有效传输事实，部分同步新代不能当旧残留；unknown request/intent防重保留，完成才裁paths/index，哈希同名不补造run来源。

GitHub官方updateRefs用verified repoNodeID、精确refs/heads、beforeOid冻结CAS、afterOid40零、force:false；核HTTP200 GraphQL errors，unknown先exact query不盲发，absent非本请求删除证明，不deleteRef/push--delete/force fallback。本地update-ref --no-deref -d fullref oldOid保branch-d merged/upstream/current/otherworktree/rebase/bisect语义，不造更强全局checkout锁/轮询；localonly不需GitHub/auth/online、不隐选远端。
## 7. TensorBoard、面板与MCP（第4、5批）

TB最新决定覆盖旧全删：保原生启停/状态/代理/原生页及自定义曲线/显示设置；用户给logdir/run/tag后显式分组聚合，缺分组分别显示，不猜PLAN/case/seed/tb_logs、不自动安装。现scalar_catalog依赖Scheduler PLAN、scalarViewerQuery/ScalarAggregation依赖seed须解耦；parser错误可见且保原生路径，不承诺全编码或造指标框架。TB无环境/日志不阻准备/提交/完成/传输。

默认面板围绕项目/分支、PLAN、队列/运行、GPU、日志/普通产物；失效科研设置退，诊断/Agent维护/更新/清理入高级入口，布局/按钮保存契约不变。第1批只动命令/进度/完成/同步必要UI，其余精简后移。

MCP当前131入口非固定保留数，最终Host/面板/配置/文档同实现，不只隐藏Catalog：

- 保project_{status,state,authorization,registry,instances,connect,prepare,bootstrap,bootstrap_operation}/action_catalog（instances不扩多窗口调度）；plan_{list,filter,preflight,validate,run,stop,matrix}，build科研生成交AI。
- 保task_{list,stop,dispatch,preflight,preflight_status,preflight_cancel}、operation_{list,get}、gpu_{status,history}/resource_available/server_{test,list}、log_read/tmux_{list,capture}、tensorboard_{status,start,stop,viewer}、agent_{inspect,ensure,stop,restart,migrate}。
- experiment族保通用list/summary/active/tree/overview/health/status/inspect/monitor/config/log；task_analyze/experiment_diagnose语义交AI。result_{collect,list,show,export,compare,parse}/metric_{list,show,leaderboard}/experiment_results退科研引擎，普通文件替代。
- 保artifact_{list,inspect}、configuration_{list,get,set,reset}/state_{keys,value,set,reset}/worker_configure（项目/全局分开、不伪运行事实）；flow_{get,update}打勾退，panel_diagnostics保。
- cleanup_{list,status,preview,continue,recheck,cancel,resume,restore_preview,execute}、file_cleanup_{preview,inspect,observe_batch,review,status,check,verify,execute,settle}共用真人确认/主动观察。
- 保sftp状态/连接/服务器/目标/传输、configuration增查改复位/server激活保存删除导入/target_update/confirmation_reset、transfer reconcile/cancel、tree/tree_state/inventory/file_stats/remote_directories，以及plan_logs/download_scope/handoff/from_remote/download_mapped/upload_files/upload_workspace/download_paths/worker_sync/worker_directory/worker_batch；mapped去指标专属，精确路径/一致性保，rawmetrics不隐式落本机。

补分支登记创建打开/范围、主线离线分支PLAN预览提交状态停止、归档恢复复制/召回转移重试、普通文件报告/范围及分支已审删除/部分继续。分支MCP用主窗grant+本次exact native approval+ALS scoped Workers/current，不改persistent grant/新token DB；stop不加sync/Agent grant。辅助程序复用受管进程，不造绕PLAN/GPU万能exec。通知只接宿主实际API，含精确任务/产物，不新AI轮询/冒任务成功，不支持明示。
## 8. 五个功能批与复用位置

P0–P9仅功能定位，每批约20%由负责人估计，不按文件/测试凑数或建进度证明。3问题/8文件仅内部编辑单元。完整批连续实现消费者→集中必要验证/审核→scoped普通commit/push/fetch；失败/必需未测不称完成或成功提交。后批只记计划，保mixed dirty，不恢复/移走用户内容。

| 批次 | 功能与复用位置 | 完成终点/状态 |
| --- | --- | --- |
| 1 通用命令与同步 | P1/P2，PlanRunHost/PlanBuilder/PlanCodeScope/DistributedPlanQueue/PlanSubmissionBatch、TmuxTaskLifecycle、完成事实与最新产物消费者、同步直接安全依赖 | 已完成并同步两仓，见第1节；命令/全Worker准备/精确停止召回/selected∩latest及未知防重通过。未发行/安装/验真实Worker。 |
| 2 主线分支与资源 | P3/P4，BranchProjectService/BranchPlanDispatch/Host/API/ProjectConnectionProfiles、GpuCollector/GpuMemoryBudget/UnifiedDispatchAdmission；跨窗口/电脑/别名/socket准入 | 精确候选8门/Panel/所选回归及最终审核通过，首败/修后见execution；待两仓普通提交推送/fetch，闭合前不转第3批；真实远端未验。 |
| 3 后台删除完整链 | P5/5.3，PlanCleanupHost/分支服务/McpHost/SFTP；含普通deleteOnly旧直删、分支移除、worktree/ref/合并清理及第6节 | 双确认/路径安全贯通，后台独立、部分续办、未知不重发；当前分支硬拒保留。 |
| 4 精简与面板 | P6/P7，结果/日志/Git备份/TB链、PanelHtml默认legacy/Host/布局 | 科研/Git自动化无执行旁路，TB独立可用、布局不受损，保留功能完成；候选暂停扩展。 |
| 5 MCP与交付 | P8/P9，ToolCatalog/ToolResults/Server/Gateway、实际宿主通知和发行链 | 面板/AI同实现，跨批必要回归、真实源码/包/试行发行/安装/UI交付完成。 |

第2批从第1节已同步提交继续，复用mixed候选并补全第5.2节全部调用方；第3批分支删除/引用及第4–5批退役/通知/发行仅登记，硬拒不得提前解除。第1批只在真实共享接口变更影响时回归，不反复重验。候选验证按本批精确暂存输入复用有效依赖，不逐helper制作HEAD副本或查远端；旧事故树/锁保留，2026-11-29额外替代树及准备8项例外已使用，其余禁复验/性能/真实操作边界不变。

## 9. 验证、保护与最终完成

按HERO/build-test-delivery/P0核本批diff及必要消费者，复用有效证据；仅新改/真失败/具体未解问题重验。保日志/真实退出码/首败/未知，不追历史闭包、全仓审计、新代理或改生产求绿。

build仅8compile/generate/syntax、0自动测试，原覆盖保check:full。漏manifest误启至少304job含禁例/性能/私有WSL tmux，整体1；原错/副作用/锁见execution及Temp/g005-batch1-index-tkjqy9nc/se-build-after-typefix.log，不作通过/许可。旧runner并发2/外限50s/超时续调度禁用，不追全仓失败；两事故超时及20ms例禁复验。build-output/缓存/manifest/Panel同树，不覆六dist。

第1批审核及Git完成；Temp/g005-batch1-replacement-dfdwaw80/env/TEMP/build-log-3/run.json实核8门0/0job，Panel同字节复用双层VM。必要回归/首败/实际读取TS或本轮产物见execution；旧自动同步封闭、协议2独立、选中/排除及handoff通过。无真实Worker/包/发行/安装/UI交付。

测试依项目P0：完整预读/核副作用，集中单文件单Node/Python内外20s，不直接全仓；Python仅抽函数/imports，禁完整Agent/Scheduler或long -c，spawn<=10s/windowsHide/status0。隔离四环境变量，UTF8/pwsh，temp不删；性能/阈值/覆盖须具体许可。

**workerPreparationPipeline原20s超时及误跑保留；等待环夹具已修。用户2026-11-29准所选8项一次复验，单文件/单Node/原内外20s隔离假端、排除后批cleanup，实际8/8已核，不重复。** codeSyncContextFence九stage仅拆精确选择，本批五stage及原takeover6/6，四清理例原断言留第3批；第1批提交推送完成后才进第2批。

cleanupTransferEntry/codeUploadParallelBranches具体授权修后20s隔离6/6、47/47，原超时/4/6/5/6/45/47保留，非整批。planArchiveUiReadiness/projectOutputGateDiagnosticsCache/resultCsvDirectoryConfig/projectOnboardingSuggestionsCache只准迁退休CSV/adapter及对应cache性能断言，保PLAN identity/path/status/selection/emptycopy/currentcache，不整删/新benchmark/改阈值。其余许可/首败/误性能/default宿主及日志见execution，换班不重测。

无真实Worker/SSH/health/prep/sync/query/dispatch/stop/Agent/tmux/GPU/训练/传输/cancel/delete/deploy/grant/共享科研环境写入授权，仅源码/已准假端，远端Agent不更新。保护GPU7、/root/autodl-tmp/zlk/MultiModal、原Agent/tmux/隧道/未保存稿件，默认API可能稿件窗勿碰；UI仅专用安全宿主且重新发现PID/端口，不因换班Reload/关用户窗。实际删除/ref仍精确对象人审。

最终必要回归/build→空位patch同步package/lock/runtime→package（无live install）→VSIX版本/平台/闭包/秘密排除/SHA→scoped普通FFpush/fetch核upstream→绑定提交的immutable试行Release(prerelease=true/latest=false，VSIX+精确名.sha256)→远端包/实际更新客户端→install:latest每目标版一次、同版skip/no force/不降级→核disk/simpleex/MCP后停Panel等用户Developer: Reload Window→专用真实UI。远端部署未授权、明示未验；Git/auth/hook/remote advance失败停，不换remote/强推/暗合并。

权威Latest：SE0.5.483=0fd89fa8be6778daad8398d911cd028d713241e4、SFTP0.2.118=23cbf92918c7b63cf4674a4159c3f06120037e5d，包身份release-policy.json。新版本默认试行，泛泛授权/测试通过不准提升Latest或降级。旧trial SE520/SFTP120各装一次，新patch查空位、旧tag/资产不覆盖。源码/build/包/Release/install/Host/远端部署分状态；纯文档不发空版本。

最终按五批保留功能/MCP可用、退休无旁路及授权验证交付验收；第1批完成，第2批进行，第3–5批待实施验收。计划、局测、编译、派发或交班不算产品完成。
