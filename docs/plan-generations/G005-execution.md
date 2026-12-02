# G005 执行登记

上限12000字，达到10800字前语义归并。总控独占 G005-plan 和 README，执行者独占本登记；不单独 metadata 提交。Temp 指 `C:/Users/ZLK/AppData/Local/Temp`。本次归并前 B1–32 已决事实、各真实首错和完整登记保不可变 SE `69b168386766e34ca2030166a4b9408258fcd1e1` 的本路径及原聊天、原 Temp；B1–24 另可从 SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 本路径读取。原文件、rollout 和现场未移动或删除。

## 当前状态

用户已批准 B33–37 九项连续实施；B33至B37检查、普通Git、528试行发行和真实源验证均已终审闭合，当前SE HEAD与origin/master均为 `fcb35736eb265b17b8fb48072bf011b4dd1d715e`；初查基线为 SE `69b168386766e34ca2030166a4b9408258fcd1e1`，SFTP为 `d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a`。用户新增要求取消自动检查更新、保留手动检查；B38当前只读盘点待总控实施门。九项初查为静态推断；B33至B37已完成各自假端检查，未验证真实 Host/UI/MCP/SSH/Worker。只读误查不存在的 `src/mcp/Operations.ts` 得 Git exit 128，已从真实 `ProjectOperations.ts` 补读；safe-delete 旧别名路径读取失败后从技能目录补读；一次只读命令误填工作目录而进程未启动；总控一次只读输出巨大workflow JSON和一次中间源码行被截断，按实际index与必要区间补读，均无写入。

B28–32 开发、规定检查、两仓普通 Git 和 527/127 累计试行发行及真实源验证已终审。SE [0.5.527](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.527) 包 3192742 字节，SHA256 `add2d5663394eef9bd67d191a0f7a8487f74146182c5253128342bfad1e4018f`；SFTP [0.2.127](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.127) 包 351430 字节，SHA256 `161aec80525b785e9492c7b907842050f5e8ea30c20993b326628ea2c9c5833f`。包、原始检查、Git、试行 Release、下载和客户端原证均保 `Temp/g005-b32-index-42tued0n`。Latest 与权威 tag 仍为 SE483/SFTP118；已装523/123各一次且未Reload，524/124至527/127均未安装，Host运行版本未重发现。真实 UI/Host/API/MCP 联合验收、延期竞态与真实端未验，G005整代未结案。

B33–36各批已完成规定build/Panel VM、定向假端检查及普通Git。完整批次、首错、原argv与证据保SE `fcb35736eb265b17b8fb48072bf011b4dd1d715e` 本路径及原Temp：B33 `g005-b33-index-4hi7khn3` 首次junction Path null/exit1，同候选限定fix1通过；B34 `g005-b34-index-wyq7wakh` 无行为首败；B35 `g005-b35-index-P2hUxW` 首次输入比较包装因字符串input配encoding:buffer在cat-file前ERR_UNKNOWN_ENCODING/exit1，同根Buffer fix1通过；B36 `g005-b36-index-pi4Hdv` 首次HEAD读取超默认缓冲exit1，限定修正后通过。各原错不抹去，真实Host/MCP/SSH/UI未验。
B37总控只读误取safe-delete旧路径失败后从codex-skills正确入口补读；只读lock时PowerShell ConvertFrom-Json不支持空键而非终止报错，后以-AsHashtable核实；精确rg zlinkw无匹配exit1、Windows通配rg IO123，后从真实引用处补读。误按delivery-identity-command前缀读stdout/stderr不存在而非终止报错，后从实际delivery-identity.out/.err补读。执行者两次rg命令路径通配在Windows不可用并产生exit1，部分输出截断、按实际文件补读；尝试读取旧交付日志误填两个文件名exit1，原文件未改。执行者一次登记patch上下文误填、匹配失败未写，随后按原文修正；原输出保本线程。

B37只读交付预检原argv/cwd/out/err/exit保 `Temp/g005-b36-index-pi4Hdv/b37-preflight-*`：SE包/锁/runtime均527，528本地/远端tag空、目标Release真实HTTP404/gh exit1；当前原仓和B36旧候选四输出槽空，未来B37候选槽需届时另核。SFTP HEAD与原origin一致/index空，127试行Release/tag及两uploaded资产名、大小、SHA与下载地址如原证，Latest483/118及对应权威tag不变。旧候选package planner dry-run为8 compile+2 post+3 assemble、jobs0/prereq[]/hooks zero；未改版本/打包/发行。API显示资产uploaded并有下载URL，本轮未重下载；原127下载字节已由B32终审。

B37唯一候选 `Temp/g005-b37-index-iGL6iO`：两仓按index checkout，SFTP输入基于d95c3ee且index空；SE planner compile8/jobs0/prereq[]/hooks zero、build八门exit0/no timeout/tree confirmed/jobs[]/passed，Panel模块及render三VM通过，2个不同假端/内存fixture例通过，fail/cancel/skip/timeout均0，未真实删除。原argv/cwd/out/err/exit及run.json保同根 `se/simple_cluster/reports/test-workflow/2026-12-02T02-34-40-623Z-41840-build/`；候选528四输出槽不存在，package planner dry-run为8+2+3/jobs0/prereq[]/hooks zero，检查已终审。总控初次只读取不存在的顶层postCompileGates/assembleGates得0，随后从真实entries.package.phases补核2+3。写前再次核master/tag/Release空槽，开始528版本与package门，未预填包或Git成功。真实Host/MCP/SSH/UI未验。

SE 0.5.528在同候选一次package exit0/no timeout，planner 8+2+3/jobs0/prereq[]/hooks zero，实际run `se/simple_cluster/reports/test-workflow/2026-12-02T02-41-13-112Z-11152-package/run.json` 13门全0/tree confirmed/overall passed；package政策371项、定向秘密0命中、真实JSONC与305模块2入口运行闭包通过。原VSIX 3193353字节、SHA256 `2b8d32241a658ab2d4656073c3485a051e223fa1e4bd24f870d95fb4ad94e230`，精确basename checksum同目录；CRC/无重名/内嵌版本及universal、运行组件和362项候选字节核符，原 `delivery-*` 同根。SE普通commit/push/fetch均0、精确8M，`git37-*` 保同根；SFTP复用既有127，无重包。试行发行及真实源验证已终审，未安装/Reload/真实端。

528发行写前 `gh api` 因当前包装隔离APPDATA未找到GitHub CLI认证而exit4（提示gh auth login或GH_TOKEN），原 `delivery-release-10-release-slot.{json,out,err}` 保同候选；不是HTTP404，未调用create。此前同门branch/upstream/origin/HEAD/tracking/远端master/index/tag核符，失败后停止并报总控。

总控裁定同源限定fix1，gh继承原用户认证环境；写前Release真实404/gh1、Latest及权威tag483/118未变，固定包核符。一次create exit0，试行 [0.5.528](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.528) 绑定 `fcb35736eb265b17b8fb48072bf011b4dd1d715e`；API/tag、两资产身份与下载逐字节、CRC/无重名/内嵌身份及发行后Latest/tag均核符，原 `delivery-release-fix1-*` 同候选。实际win32-x64客户端输入523/123通过且不降级；第二组528/127首次收到GitHub HTTP403限流至2026-12-02 02:58:45 UTC，原client整体exit1保留。经总控裁定等待服务端时间后仅续验第二组一次，02:59:09 UTC实得up_to_date、Latest483/118、两项updateAvailable=false，exit0；原 `delivery-release-client-trial-fix1.{json,out,err}` 保同候选，未重发Release/重跑第一组。发行结果已终审。

## B38 自动更新触发只读盘点

SE发布HEAD的 Bootstrap 激活时调用 check(false)，且每30分钟定时再次检查；两仓Release都由该客户端检查。命令、状态栏、Panel按钮和显式API为用户入口；主动安装无已知方案时会触发一次检查。SFTP发布HEAD未发现自身Release自动检查实现；焦点刷新及8秒Agent版本检查属于不同功能。盘点时未运行行为测试或改产品/index；一次SE广搜输出截断、Windows通配rg退出1，已按相关源码与测试补读，原输出保本线程。总控01a234b6正式交权实施B38：现已移除启动/定时触发及对应计时器，限流提示改为到期手动检查，保真实退避与安装确认/取消/恢复；已补手动行为文档和假端夹具，并通过静态审。

B38静态审后唯一候选 `Temp/g005-b38-index-WSk4Mv`：planner compile8/jobs0/prereq[]/hooks zero；build八门exit0/no timeout/tree confirmed/jobs[]/passed，Panel模块和render三VM通过；A/B/C分别7/4/2个不同假端例通过，均exit0且fail/cancel/skip/timeout为0。原argv/cwd/out/err/exit、脚本、build run.json、1944非dist及4selected candidate/index原bytes比较均保同根；三代次docs未入候选。只读预检时SE版本/lock/runtime均528，529本地与远端tag空、Release真实404/gh1、原树及候选固定输出槽空；两仓Latest和权威tag483/118不变，528原包身份核符。

B38检查已终审。版本前再次核源及空槽；SE529一次package十三门全0，包3193256字节，SHA256 `0807f2f850ddaac51fb0915103ef193a2278b061086e41f0645f34113a6c09ed`，身份/CRC/运行闭包与定向秘密核通过。1944输入及7项selected原bytes同，原 `delivery-*` 保同候选；包已总控终审，现待Git，尚未发行/安装或真实端。

## B33 有界排查结论

入口母集以 HEAD `src/mcp/ToolCatalog.ts` 的显式及 map 生成工具、`ProjectGateway.catalog` 依真实 Host/SFTP 方法过滤、`legacy.ts:createLocalApiMethods`、SFTP `extension.js` API 和 `PanelHtml.legacy.ts` 消息入口为准；退役 result/科研分析、Hub/Draft 与业务 CLI 不恢复。本轮按功能读到以下边界，而非全仓每个消费者穷尽：

- 任务/PLAN/分支：核 `tasks.list` 的协议2及unknown投影、`experiment_status`与子任务聚合、分支 PLAN/文件/产物 API 和 Panel `readBranchArtifact`/`browseJobArtifacts` 接线；候选为 full 状态两次观察和分支读取 BOM。分支分页版本及身份复核已有实现，不重报 B28–32；未执行提交/归档或实际分支操作。
- 配置/Worker/Agent/TensorBoard：核 catalog/Gateway 授权及 Host 映射、Worker patch/保存、同步范围读取预览保存、TensorBoard 当前与分支目标和确认链；不将历史unknown变成资源预约。未逐行审全部 Agent 生命周期，也未连接现场。
- 文件/日志/传输：逐段核本地及 Worker 产物列表与读取、manifest/索引、Worker `live.output`、日志查询、项目文件分页、SFTP scope 与相关传输入口；候选为日志空白、尾行、本地历史目录、深层遍历、陈旧 manifest、损坏 JSON、BOM。现有精确ID/Worker来源/空树证据保留，非重报原问题。工作树相关 query/测试同 HEAD；`legacy.ts` 为 mixed，其三个 BOM 解码点仍有同样写法，不整 stage。
- 操作/取消/schema：核 ToolResults、Gateway、Server、ProjectOperations 和文件审核取消返回，候选为 `file_cleanup_review` 的原生取消不符 schema；不实际调用审核或删除。未逐一执行全部取消/竞态路径。

共九项保留为总控交叉核实过的静态候选：1 Worker日志原空白，2 尾部换行行数，3 审核取消schema，4 BOM，5 本机history定位，6 深层文件截断，7 旧manifest缺文件/类型，8 full状态两轮混合，9 已有JSON读取错误被当缺省。完整触发、精确HEAD行、测试缺口与最小修法见交总控阶段包；尚未行为复现。1还包括 Host `legacy.ts:4976` 对全空白日志的筛除；不全局更改身份字段 trim。旧 `Runtime.ts:115` 的 capture 字段曾 trim，但 `applyRuntimeObservations` 在当前 `loadExperiments` 无调用，不能凭该旧路径复活来源或扩大本项。2保中间和真实末尾空行、处理CRLF；3保取消事实及双页；4复用 `ignoreBOM:true` 并保非法UTF8/4MiB边界；5不盲跑含退役results的旧整例；6保链接/循环和I/O边界；7以当前文件类型及状态为准，不改manifest；8仅 `experiment_status full` 涉两轮；9限定必要读取调用，`retainedWorkerRuns` 与 `rememberWorkerRuns` 在当前源码未发现调用，不对旧缓存统一改错。

不计问题：资源可用仅观察非准入且不累计旧unknown；manifest跨outputDir但仍项目内未证明违反现有契约；SFTP noSizeLimit 未发现受支持的持久生产入口。上述九项初查为静态分析；B33及B34各自规定检查已过，不据此声称其余问题已复现或修复，真实端仍未验。覆盖及原证以本登记、交总控阶段包和已保存原始文件为准。

## 历史批次和首错

B28候选 `Temp/g005-b28-index-9lq272ca`，检查及两仓 Git 闭合；B29候选 `Temp/g005-b29-index-4fd0bnv3`，精确产物ID、已派任务与空树检查及 Git 闭合。B30候选 `Temp/g005-b30-index-2x_60eoq`：首轮 B 组一例因夹具缺真实 Host 的 mcp.operation 注册失败、exit 1；限定 fix1 通过，最终5个不同例有通过覆盖，并非首轮全绿。B31候选 `Temp/g005-b31-index-wwxunb44` 配置与必要检查通过。B32 build 八门、Panel 模块及 render 三脚本 VM、4个不同例、两包与发行验证通过。各原始 argv/cwd/out/err/exit 和真实提交范围保各候选，完整细节及只读/文档首错保上述 SE69b16838 登记；不重测重包。

B25 `Temp/g005-b25-index-6g47vvf5` 最终21例通过；B26 `Temp/g005-b26-index-1mmp5emw` 的 manifest 例首轮因夹具缺 Buffer 失败、限定 fix1 后最终6例通过；B27 `Temp/g005-b27-index-6vjggf05` 两试行包已发行，SFTP 首次只读 Release 查询 TLS timeout、SE 首次 unexpected EOF，按当时裁定各续核一次，原错与真实404/exit1均保原证。B24 `Temp/g005-b24-index-h7ad51qn` junction 首次 Path is null/exit1、同根 fix1 通过；B23 `Temp/g005-b23-index-8hldkevb` 的 B 组夹具两次失败及 C 组首败均保原证，限定返修后通过。B21 `Temp/g005-b21-index-hi6ti2c5` tar 首败及 Node exit0/spec COUNT_UNCONFIRMED exit1 分开保真；B22 `Temp/g005-b22-index-gtfhrizc` test08 旧 fixture 首败及用户裁定与实际 fix1 原 argv 保原证。其余首错、完整范围与实际 Git 结果见上述不可变登记及各 Temp，未以归并替代原证。

## 保护与未验

两仓原 mixed、六 dirty SE dist、全部 Temp/候选/junction/包/SHA/日志/rollout及事故树 `Temp/g005-batch1-index-tkjqy9nc` 原位保留。BUILD_LOCK_UNSETTLED、WSL子树及事故进程状态未知，不解锁、不重试或清理；20ms queueclear、busy transfers、concurrentdoubleclick 禁复验，workerPreparation 唯一8例已用，不等价绕测。523 JSONC 缺失 `./impl/format` 的真实 MODULE_NOT_FOUND 保留。未授权真实 Worker/SSH/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant；保护 GPU7、MultiModal、原隧道及用户未保存窗口。原删除双页与直接父目录约束不变。旧执行自然到期停写并释放租约，唯一执行01a2330a经总控01a231cb交权接管；旧rollout保原位。
