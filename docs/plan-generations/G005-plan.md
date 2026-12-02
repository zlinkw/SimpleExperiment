# G005 B59–62 面板查看与 MCP 查询

用户已一次性批准下列 16 项，以 SimpleExperiment 0.5.535（4943df79）和 SimpleSFTP 0.2.129（f164ae9e）为基线。面板供本人查看，MCP 供 AI 主动查询。复用同一项目下的精确任务身份、实测 GPU 样本和日志位置。

| 批次 | 完整功能范围 | 当前状态 |
| --- | --- | --- |
| B59 显卡 | 1 从已核实的本项目显卡进程打开任务及日志并提供精确引用；2 按同一 Worker 的卡数及每卡可用显存查询容量；3 返回选定时段真实样本极值和各自时间；4 多卡在同一时间轴对照，保留独立采样和缺口 | 已推送 SE 7aaaf32a。原候选 Temp/g005-b59-index-p9kugjk2，构建八项、面板模块及实际渲染三段脚本、六文件共 19 例通过。极值仅统计各时间桶保留的实测样本，旧 Worker 缺字段时显示未知 |
| B60 状态 | 5 按 PLAN、case、seed 找任务并区分重复尝试；6 运行与排队筛选，工作流总进度保留；7 按 Worker、明确原因分组并展开等待项；8 分开展示执行和产物核验结果、各自的来源与证据时间 | SE 0ac7d29d 已推送并核对上游，11 项。原证 Temp/g005-b60-index-2khd01wo。修后构建八项、面板脚本与 13 个不同用例通过。首次 SDK 用例暴露断线后沿用旧产物响应，修复后通过。面板夹具改用第二次刷新后验证退出码 0 与缺失产物分别显示 |
| B61 日志 | 9 标出本次续读新增输出、正确处理半行；10 按原文件向前翻一页；11 对选定任务跨日志字面检索并返回各自范围和位置；12 手动刷新任务状态后保留同一任务的日志、命中及阅读位置 | 已推送 SE 513490a9。Temp/g005-b61-index-yikbaiip。构建、面板脚本及累计 15 例通过。120 行一次读入，三页连续无跳行。页首提示断言误读 innerHTML，exit 1；改读 textContent 后通过 |
| B62 面板与 AI | 13 experiment_monitor 按需一次返回指定任务状态、已核实 GPU 和最近 N 行；14 面板显式提供当前卡、任务或所选日志位置给 MCP；15 对照两次同范围主动查询，仅按有据状态变化分类；16 失败任务按实测退出码和结构化诊断码分组，返回成员与代表日志位置 | Temp/g005-b62-index-umq0o985。构建八项、面板脚本、19 例通过。SDK 夹具漏配 Worker 首败，补配后通过。SE 536 包通过 13 项检查，3240425 字节，SHA256 94ee2e6a951b3bc14f16ad0f8a19266dea1ad15c2acd370cebea049326c2a393。待源码提交与试行发行，SFTP 复用 129 |

每个功能批覆盖正常面板交互、适用的 MCP 调用和既有消费者，在隔离候选上验证。沿用现任执行与总控的写入、终审和普通 Git 分工。最后累计打包及试行发行，稳定版本和现场部署边界按下文执行。

## B56–58 显卡、运行状态与日志（已试行交付）

以 SE a75c7fa3、SFTP f164ae9e 为基线，面板与 MCP 共用主动查询。完整历史见 SE 513490a9 同路径。

| 批次 | 面板与 MCP 的功能范围 | 状态 |
| --- | --- | --- |
| B56 显卡 | 1 指定 Worker 即时刷新及采样时间；2 按最低空余显存筛选排序；3 关联到可核实的本项目任务；4 按 Worker、卡和时段读取历史并给实际样本覆盖；5 列出本轮未返回设备的 Worker 及原因 | SE 73b6c604 已推送。构建八项、面板模块及渲染三段脚本、六个测试文件共 21 例通过，现场未验。 |
| B57 状态 | 6 单 Worker 定向查询；7 工作流进度计数及未完成任务；8 精确任务的已知等待原因；9 按完成时段查看结束与失败；10 简明运行清单及按需详情 | SE f5424a77 已推送。构建八项、面板模块及渲染三段脚本、四个测试文件共 11 例通过。工作流按子项统计，取消和失败分列。完成时段依赖可核实的窗口退出时间，旧 Worker 缺字段时显示未知。现场未验。 |
| B58 日志 | 11 按任务继续上次读取；12 来源、范围及尾部标识；13 最近 N 处命中与匹配总数；14 围绕原命中位置扩读；15 对所选失败任务逐项查看退出信息与短日志 | 构建八项、面板模块及渲染三段脚本、六个测试文件共 11 例通过。覆盖从实验 ID 续读、按原字节范围定位、多个失败任务分别保留退出码和读取错误。旧 Worker 缺少文件身份时可读尾部。累计 0.5.535 包通过 13 项打包检查及身份核验，3221919 字节，SHA256 6dc8decc44c1fc18cf0373083800641985912454610cd5345c1583ef4b138fd8。SE 4943df79 已推送并绑定试行 v0.5.535，两项资产实际下载与原件逐字节一致。两组网页客户端均只看到稳定 483/118。尚未安装、重载或部署到 Worker。 |

## B52–55 日常操作功能扩展（已试行交付）

用户对 533/128 试行之后新提的十五项功能明确“全做”。基线 SE a8f718f6、SFTP 0d737b7c。按已批准的四批实施，继续沿用既有项目、权限、候选、测试、提交及试行交付边界。安装、Reload 和真实服务联合验收后置。

| 批次 | 用户可见结果与验收 | 状态 |
| --- | --- | --- |
| B52 文件传输 | 1 资源管理器多选上传，确认显示项目相对路径和远端落点；2 一次性选择远端文件或目录下载，日常范围保留；3 预览实际命中清单、文件数及总字节；4 连续编辑路径、类型、大小后一次保存或取消 | 四项已实现并终审通过。六个测试文件共 30 例通过，25 个运行文件通过校验。SFTP 已提交并推送 4d68b9fc，fetch 后 HEAD 与 origin/master 一致 |
| B53 PLAN 编辑 | 5 面板参数组合表和总数；6 从重复键跳到精确行列；7 两 PLAN 结构化组合差异和数量；8 选行复制带列名 TSV 或 JSON | 四项已通过终审。切换项目或 PLAN 后拒绝旧结果，重复键定位区分同名 .yaml 和 .yml，组合身份仅比较时计算。构建八项、面板模块及三个渲染脚本、七例定向回归通过。SE d68d6eb4 已推送，fetch 后 HEAD 与 origin/master 一致 |
| B54 任务与产物 | 9 Worker 和父工作流筛选后应用数量限制；10 单任务日志字面查找、上下文和实际检索范围；11 按相对目录及类型筛选产物并保留 ID；12 勾选已有产物、核对 Worker/源路径/本地落点后下载 | 实现已修订。构建及面板脚本通过，前两文件 19 例通过。第三文件单例因夹具未创建临时项目根目录报 ENOENT（退出 1，未超时）；该夹具改建独立临时目录后，单例通过。第四文件八例六过两败，两项旧断言修订后单独复验通过，覆盖未核实与已核实空目录、历史 unknown 与协议 2 当前任务筛选。共 28 个不同用例通过；最终 1949 个非 dist 输入核符。SE 已推送 bf45888d，fetch 后 HEAD 与 origin/master 一致 |
| B55 独立入口 | 13 查看当前窗口传输及手动刷新；14 选择器内编辑服务器并返回列表；15 离线包内容预览、换包及显式选定切换。末批累计两仓试行交付 | 三项通过终审。SE 离线包 6 例、构建八项及渲染三段脚本通过；SFTP 传输及配置 13 例、25 个运行文件校验通过。534/129 两包各一次打包、身份与运行文件校验通过。SE 3203716 字节，SHA256 aeb06b0daeacb8166b5014a85941df3a1e35562299edee7091c0350343470695；SFTP 358304 字节，SHA256 cf6c7457805d113c4e8ceea3725d70f106caa278727a1d15896c072185b2ea5f。SE a75c7fa3 与 SFTP f164ae9e 均已推送并核对提交范围。SFTP 129 一次创建成功，首次读取遇 TLS 超时、tag 查询 EOF。后续只读核实试行 Release 466582779、tag、两资产身份均符。SFTP 只读恢复后下载核验通过；SE 534 一次创建成功，Release 466586136。两个试行版各两项资产，实际下载逐字节一致，包内身份及 CRC 通过。网页客户端按 523/123 与 534/129 两组检查，均仅看到稳定 483/118、无降级。B52–55 十五项完成试行交付；新版安装、Reload 与真实端验收仍后置 |

## 已完成的上一轮十五项

用户对 B46 最终清单明确“全做”。基线 SimpleExperiment 6d92b0df、SimpleSFTP d95c3ee5，532/127 试行已终审。B46 只读盘点从 16 项初选中剔除 B39 已讨论的旧更新方案遗留项，最终 15 项均已批准。以下编号对应面向用户的交付表。

| 批次 | 用户可见结果 | 当前状态 |
| --- | --- | --- |
| B47 | 1 交接绑定原项目和目标，2 同名本地目录重绑需要明确选择，11 多根快捷操作选对项目，13 关闭成功提示保留当前窗口 | B47 规定检查终审通过。六个文件共 29 例、25 个运行文件闭包通过；四项候选与 index 的 Git 内容一致。首次 27 处差异比较基准选错，改用 HEAD 复核全部匹配。SFTP 普通提交 1d25d9c 已推送，HEAD 与 origin/master 一致，主 index 为空，SE 代次文档随下个 SE 功能批纳入 |
| B48 | 3 选择服务器保留并发编辑，6 导入多别名及 Include，7 重导保停用状态，14 刷新后可继续选择并显示活动项 | 别名贯通项目创建及 API 连接。两文件共 10 例、25 个运行文件闭包通过；三个候选文件及两处差异核符。SFTP fbb69c89 已推送并复核范围 |
| B49 | 4 移除最后范围时说明整项目规则，9 文件与目录名全链保真，10 先设过滤再选路径仍保留设置 | 23 个不同用例有通过覆盖，25 个运行文件检查通过，六文件候选及 15 处差异已核。虚拟目录负例三次失败（退出 flush、CRLF、根误判）原证保留；最终按精确文件名验证两种拒绝，零归档字节。SFTP 10d72e35 已推送并核实范围 |
| B50 | 8 两插件支持容器根 /，5 离线导入报出损坏或无可用输入并保留实时模式 | 终审通过。SE 构建 8 门、Panel 模块与 3 个渲染脚本、映射 7 例和离线 5 例；SFTP 映射/集成 10 例、运行文件 25 个。候选 Temp/g005-b50-index-kf6b73bf，SE 1946 非 dist 文件字节一致；SFTP 两候选文件 CRLF 归一等价。两仓普通 Git 已闭合，SE 822c0d6b、SFTP 190ca36a |
| B51 | 12 PLAN 预览标出重复键位置，15 更新通知打开真实详情，累计两插件试行交付 | 单次解析、重复键行列与调度器末值语义通过；查看与继续确认分开。SE 构建 8 门、Panel 模块及渲染 3 脚本、15 个用例终审通过。累计 533/128 两包终审通过，源码已推送（SE a8f718f6、SFTP 0d737b7c），[SE 533](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.533) 与 [SFTP 128](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.128) 试行发行已终审。两仓各一次创建，实际标签均绑定相应提交，下载 VSIX 与 checksum 逐字节相同，包内身份与 CRC 通过。真实网页客户端用 523/123 和 533/128 两组版本均只见 Latest 483/118，无降级；新包未安装、未 Reload 或部署到 Worker |

B51 两个包各打一次。SE 3197002 字节，SHA256 695e556eedef7941dda631b240dc7e9bf312e9064fedac76d7dcf59e7ccaca80；SFTP 354810 字节，SHA256 bdb347f62a1c381ba1ab843f1fee9a268e3a137424d2247fed134fc23e0b2f5d。SE 13 门、SFTP 25 个运行文件，双包身份、ZIP 和精确文件名 checksum 已核。版本准备首轮因 SFTP 换行比较退出 1，限定归一复核后才改版；原证 Temp/g005-b51-index-te49o8us。终审误读 identity.json 后补读真实 delivery-identity.json。安装及真实端仍后置。

完整功能批集中审源码、消费者、夹具和精确参数，再以唯一 index 候选做相应插件的规定检查，普通 scoped Git 闭合，末批累计版本、包身份与试行 Release 核验。现任执行独占产品、execution、index 与 scoped Git，总控独占 plan/README 及终审。保护两仓既有 mixed、六份 dist、事故锁与用户窗口。安装、Reload、正式 Host/UI/MCP 和真实服务器联合验收仍后置。前批历史按下文与原提交/候选保留。

## B45 已闭合

两个 SFTP 查询的项目身份核验随 SE 6d92b0df、532 试行交付；六入口矩阵通过。准备脚本语法错误及原 create 422、限定修订后的实际下载和网页客户端验证保留于 SE a8f718f6 同路径及 Temp/g005-b45-index-1796211512291，未安装或连接真实 Worker。

## B44 已完成：Release 网页检查与本地中午更新

SE 6518eb16、531/127 试行发行与真实网页客户端已终审，Latest 483/118 不变。每运行 Host 每日中午一次，错过不补，手动检查及包校验保留。平台文件名识别首败、限定修复、28 个有效用例与包验证保留于 SE 6d92b0df 同路径及原 Temp/g005-b44-index-1796209898079。安装和真实现场仍后置。

## B39–43已完成：十项与530试行交付

用户“全做”的十项已完成规定检查、普通scoped Git及累计530试行交付；不是当前待办。完整初查依据/方案/逐名argv、准备误查及各阶段原文保不可变SE6518eb161342d90778490690dcb636b45143fd70与2d7c97da2b7e5df3cac211f0e6ff4fcd17a46615同路径/execution、各原Temp，不移删。四批和B43均planner8/jobs0/prereq[]/hooks0、build8/Panel模块及实际render3VM/精选输入原bytes终审通过。

| 批次/提交/候选Temp后缀 | 已交付行为与实际检查 |
| --- | --- |
| B39 94c63ddc/7M；g005-b39-index-8f58cac2 | 本机journal重载结算、无plan限流安装停止、初始状态栏；保未完成原批门禁。15例通过，build08-32-46-133Z-34448。只读误查旧panel脚本exit1保留。此时无自动联网，后由B44新授权替代。 |
| B40 8bacf0b4/6M+1A；g005-b40-index-qgixjy4h.z41 | 四SFTP读取前后核owner/root/client/Worker且不加sync权限；history根/child/两JSON物理边界、合法内部链接保留。A1及B三旧例通过；新例OS文件symlink EPERM/exit1/no timeout，限定精确realpath假对象fix1单例通过，原已过项不重跑。目录Junction真实、OS文件symlink未验。build08-46-26-891Z-16524。 |
| B41 4fde6d1b/5M；g005-b41-index-brb33eux.35q | history子目录stat仅ENOENT缺省、其他错显path/cause；局部来源标记保带worker_id本机日志，真实Worker/runtime/native_state优先，远端空错不读本机同名。六例首轮通过，build08-58-24-416Z-42736。 |
| B42 92cee358/5M；g005-b42-index-2yjzlnwa.wye | 失败窗口/排序优先有效完成时间，缺无效回退updated；native父workflow取失败子项时间，inspect用同轮context且不混入其他行。静态补inspect遗漏并撤未调用recovery改动，非行为首败；两例首轮通过，build09-12-32-646Z-3564。 |
| B43 2d7c97da/12M；g005-b43-index-lheddiua.b0s | limit/lines非负安全整数、保0/未传；本机readTail真实尾行且保终止符/空白/CRLF。A5/B1六例首轮过，build09-20-37-724Z-47076。仅四版本值529→530，一次package09-26-35-416Z-15596十三门全0/no timeout/treeconfirmed/jobs[]、371政策项/305模块2入口闭包/362运行文件bytes/CRC身份/三类定向秘密通过。误取旧脚本和候选非Git diff129原错保，真实仓diffcheck0。 |

各run日期2026-12-02。B43闭合HEAD=origin/master2d7c97da/index空；SFTPd95c3ee复用127。[530试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.530)一次create0绑定2d7，prerelease=true/latest=false/draftfalse；VSIX3194224字节/SHA3bf2d8fced6499ad910b62ce0887eb95e5e8dc344038f4af0814468499a63b16，精确basename两空格UTF8 checksum97字节/SHA4c69d01eb6bd8bb89f2031f4f56e7a96cf6d36f8eb031598d4262e5558300c99。真实tag/恰两uploaded资产、read-Rt5zmc下载逐bytes/ZIP CRC身份通过，Latest及权威tag483/118不变。

B43实际客户端523/123首403 retryAt09:55:12Z；期限后fix1 checkedAt09:58:12.287Z再403 retryAt10:41:11Z，两次exit1/no timeout原证保留。新期限后限定fix2于10:41:38.367Z及530/127组10:41:39.155Z均exit0/up_to_date/两updateAvailablefalse/不降级，原delivery-release-*在B43候选，不称首轮全绿、不重跑。

现行完整功能批流程：连续实现必要消费者→root审实际index/hunk及精确拟测名/argv/依赖/副作用→唯一index候选四环境隔离/清Git变量/复用依赖→planner/build/Panel与规定串行行为→终审→版本/package（运行交付需要时）→冻结三docs随普通scopedGit→试行Release实际源验证。总控独占plan/README/终审，执行独占产品/test/execution/index/Git。真实失败原证保，定向裁定，不超时重试、不逐helper测试/备份Git或metadata提交。SFTP未改复用127；不得提升Latest483/118。现场安装/Reload/UI/MCP及延期竞态后置。

既有排除项不重复算新缺陷：SFTP自有SQLite缓存写入已披露ownCacheWritesOnly，MCP注解是否须补说明尚无契约定论，未证写科研目录或事故；历史unknown当预约、未证项目内跨outputDir违规、无producer旧cache、退役Hub/Draft/result/科研链、纯理论特殊文件。已查公开查询/PLAN/配置Worker/文件日志传输更新，未穷尽每个Panel/Agent现场。只读宽输出截断后补必要段、误查src/mcp/query/ProjectQueries.ts exit128后改实际src/mcp/ProjectQueries.ts，原错保。不作科研结论。

本文cap18000字、90%=16200前整体语义归并；execution cap12000/10800执行独占。本次归并已决B39–43重复方案，原文保上述不可变提交/原Temp；更早18e615e7/98850893/69b16838/312f3cfd同路径按需取。原始证据不改，不新档案或metadata Git。角色空闲遵全局事件规则，不索ACK/轮询/新监控。
## B33–37既有九项交付

九项按五功能批终审、普通Git及528试行交付已闭合，不重开。完整触发/行号/方案、逐例名/argv、包及发行证据和真实首错保不可变SE `4fde6d1b93aac6549554d97aa0a2d4ac5387a3ab` 本路径/execution、SE18e615e7/98850893/69b16838及各原Temp，不以归并替代原证。

B33日志空白/真实换行/单轮full任务rows，保远端空错不回落本机：SE36aaba676f3b17d2014b91405d3ab843dcf2f0e1，6M/5例，Temp/g005-b33-index-4hi7khn3。B34本机history outputDir/深层产物与合法链接/循环边界：SE00c87e18156d97de7f25accc9eaa1778a5ea2116，6M/4例，g005-b34-index-wyq7wakh。B35真实manifest文件/type/stat、可选JSON仅ENOENT缺省且格式错显，保合法files及旧未调用cache契约：SEefa6502103dfe99ca6a2760cf8e08eede960da28，7M/6例，g005-b35-index-P2hUxW。B36三个Host BOM解码保原bytes/hash、非法UTF8 UI拒/API base64及4MiB/stream：SE988508939f8a13b3482627b5348381cd7e61215d，5M/6例，g005-b36-index-pi4Hdv。B37原生取消cancelled/token/digest schema且保成功/error/零delete：SEfcb35736eb265b17b8fb48072bf011b4dd1d715e，8M/2例，g005-b37-index-iGL6iO。

各批build8/Panel模块及render3VM、精选输入原bytes均终审。B33 junction首Path null/exit1→字面路径fix1；B35字符串input配buffer编码首ERR_UNKNOWN_ENCODING/exit1→Buffer fix1；B36 HEAD读取超默认buffer首错→定向buffer修正；原错原位，行为最终通过，B34无本批首错。不复活旧Runtime观察/无producer缓存、不把unknown预约或未证跨outputDir违规计缺陷。

[528试行](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.528)绑定fcb35736，VSIX3193353字节/SHA256 `2b8d32241a658ab2d4656073c3485a051e223fa1e4bd24f870d95fb4ad94e230`，checksum97字节；一次package13门、371项政策/JSONC305模块2入口/362运行文件/CRC身份/三类定向秘密核符，真实tag/两资产/下载逐bytes通过，SFTP复用127。首隔离APPDATA缺gh认证exit4未create，fix1继承原认证成功；客户端523/123过，528/127首403限流exit1，服务端retryAt02:58:45Z后仅第二组于02:59:09.941Z一次通过/no downgrade。原delivery-release-fix1-*和delivery-release-client-trial-fix1保B37原根；Latest483/118未变，无安装/现场。

## 当前源码、职责与接续

### B38 已交付

B38 移除激活和半小时更新检查，保留手动检查及安装事务。SE 529 绑定 18e615e7。13 例、构建、面板和打包通过。Git 准备时文档换行差异导致首次比对失败，规范 LF 后通过。首次创建试行版返回 HTTP 500，查明槽位和标签为空后一次补发成功，实际下载与客户端通过。后续 B44 引入网页更新源和每日中午按需检查。包身份、原始错误、精确命令与验证记录保存在不可变提交 4943df79 的本文件和 Temp/g005-b38-index-WSk4Mv。

两仓为普通Windows原树，非Pi/managed/自制container，不套worktree/PR。

| 仓库 | 根及既有origin | 已push/fetch闭合master |
| --- | --- | --- |
| SimpleExperiment | D:/GitRepo/MCP/zlk-cluster-orchestrator；https://github.com/zlinkw/SimpleExperiment.git | `6d92b0df546834e4fbb51bfc9271e3d2eb5485de` |
| SimpleSFTP | D:/GitRepo/MCP/simple-sftp；https://github.com/zlinkw/SimpleSFTP.git | `d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a` |

两仓实际HEAD=origin/master、index空已核；大量原mixed工作树保留，不能当已发候选。B32提交精确SE14M/SFTP2M，B33/B34各SE6M、B35为SE7M、B36为SE5M、B37为SE8M，无D/dist/包/报告/其它mixed。Git后纯发行状态登记仅工作树保留、不另stage/metadata Git；既有发布源码/固定candidate/原VSIX不被新状态文字替换。

唯一总控《总控·SimpleExperiment G005 精简改造与交付》`01a234b6-8ce7-7b00-8234-a15e8ea16ce8/local`，接任时Sol/high，独占plan/README/协调终审。旧root01a231cb真实8压缩/post5峰300685自然接替，新root resolved/turn双match、continue、0压缩及完整背景实核后旧root明确release，无项目动作在途；priority只记录。唯一执行《执行·SimpleExperiment G005 精简改造与交付》`01a23699-45c3-7c92-9463-05bd9665ae20/local`，Terra/high，root实核resolved/actual双match、0压缩/continue、完整背景回执及标题后正式交权。前任01a2330a在B45首次create422停写无在途、7压缩/post5峰300011自然触发，释放租约且turn已idle。交班并发导致root另建01a2369a只读待命，发现后立即停止其准备且从未授写租约，现任只有01a23699。旧与重复rollout引用/物理安全未证原位不归档搬删。原两仓产品/API/MCP/UI/test/execution/index/scopedGit单写租约继续，后置现场不提前。

旧执行01a23120真实10压缩/post5峰300042自然触发，SFTP Git完成、SE commit前停止所有写并释放，无在途；新执行真实resolved/turn Terra/high双match/continue、0压缩、完整背景回执与标题实核后，总控正式交权，未重放SFTP。原root此前6压缩/post5峰299645时双match/continue；后续接替以本节最新交权为准。旧root01a22fdc与旧执行rollout有引用/物理安全未证均原位，不归档/移动/删除；退休角色不唤醒、不新增角色。通用接续仅按caveman真实阈值。

原每小时automation已在开发交付完成后的心跳按当时调度器要求删除；本次不恢复或另建自动检查。完整派单后仅等必要事件时总控可角色空闲，不索ACK/循环wait/poll/新监控。

## B28–32有效历史与527/127交付

B28整批上传校重/server.id、B29精确产物与未派任务/空树、B30远端日志/启用Worker/PLAN回包、B31profile配置、B32分支产物下载均已终审及普通Git闭合。完整方案、7/7/5/4/4例各自原argv、源码SHA、包身份与真实发行证据保不可变SE `92cee358f68fa189035ba45aa9b4343fad8b906e` 本路径/execution、SE69b16838/fcb35736及原Temp，不重跑或删搬。B30首轮1过1败exit1/no timeout，fake漏mcp.operation且总控漏识；同败例限定fix1通过，原错保g005-b30-index-2x_60eoq，不称首轮全绿。

B32两包各一次package，SE13门/305模块2入口、SFTP25语法/AST/闭包与真实tag/两资产/下载逐bytes/客户端均已通过，原根Temp/g005-b32-index-42tued0n。SE527→69b168386766e34ca2030166a4b9408258fcd1e1，3192742字节/SHA add2d5663394eef9bd67d191a0f7a8487f74146182c5253128342bfad1e4018f；[SFTP127](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.127)→d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a，351430字节/SHA161aec80525b785e9492c7b907842050f5e8ea30c20993b326628ea2c9c5833f。SE1944输入bytes同，SFTP188中版本两项bytes同/其余CRLF等价，不冒称全工作树同；trial/latestfalse，Latest483/118不变，未安装/现场。

## 保留的联合验收与版本事实

实际磁盘已装SE523/SFTP123各一次，未Reload；Host当前运行版本未重新发现，不能推断即523/123。523缺jsonc ./impl/format的单次真实MODULE_NOT_FOUND反证保；17A自包含ESM修复及真实parse/format/modify已纳524以后包，未替换已装目录，不称523可用。524/124至532/127均未安装。此前各包/试行发行原证按SE69b16838同路径及Temp原指针取，不重包/重装/追历史证明链。稳定simpleex-mcp仅核文件与resolveMcp导出，未握手。

B28–32之后保留的联合验收仍为本人安排安装、用户Developer: Reload Window后真实Panel按钮/布局、Host/API/MCP及延期竞态；上方B39–43十项源码及试行交付已完成，现场结果仍未验。本轮不代安装/Reload/关窗或启动另一副本。每目标版本最多安装一次、同版跳过、不force/不降级。将来UI仅专用安全根 `C:/Users/ZLK/AppData/Local/Temp/simpleex-normal-ui-g003-20261116-a7c39e2f`，届时重发现实例/PID/port，遵silent-ui-screenshot/computer-use。真实Worker/远端部署未授权，不以包和假端补为通过。原业务CLI/shim/Draft/Hub/科研自动Git/result_*保持退役，Q11宽泛guard结论撤回，S2后置，不恢复科研结果引擎。

## 继续有效的保护和检查边界

六原dirty dist绝不stage/overwrite/restore/delete：dist/cli/ExecutionContext.js、dist/cli/commands/result.js、dist/cli/errors.js、dist/features/Results/ResultParser.js、dist/features/factories/ResultsFactory.js、dist/mcp/Server.js。两仓所有mixed、Temp/candidate/junction/脚本/样本/日志/VSIX/SHA/reports/rollout/事故锁原位，不清理/移动。普通scoped Git仅已批准功能批，真实failure/remoteadvance/hook失败停报；不amend/reset/rebase/merge/stash/clean/force/改remote/绕hook，不新metadata周期。

B1事故树Temp/g005-batch1-index-tkjqy9nc误启>=304jobs、303完成203过100败/overall1，完整childtree与WSL未知、BUILD_LOCK_UNSETTLED不解锁/重启/重试/追全仓。completedJobLatestSync20ms queueclear、completedPlanWorkerMirror busytransfers、planJobDeleteRequeue concurrentdoubleclick禁复验，workerPreparationPipeline唯一8项例外已用尽，不用等价新例绕过；B3 fake50001非性能不重跑，B9十个误备份保原Temp不再复制。

有新授权检查才按精确名/argv/依赖/副作用审→唯一index候选四环境隔离/清GIT定位变量/依赖复用。单Node/单文件内外20秒、同一时刻仅一Node/Python行为进程，超时停止不重试，不泛跑全测/WSL/新增性能。Python仅提取必要函数/import，自有.py保留，spawn<=10秒/windowsHide/status0，不长python-c/完整AgentScheduler import-exec/wait_for_plan_queue循环；Windows存活判断用可注入替身。SE必要build及Panel模块/实际render3VM门保留，复用未变有效证据。

未授权真实Worker/SSH/health/query/prep/sync/dispatch/stop/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant/共享科研环境写。保护GPU7、/root/autodl-tmp/zlk/MultiModal、原Agent/tmux/隧道、未保存final.md/Generic Untitled-1/Response to Reviewers.tex和默认API稿窗。

任何未来删除设计/执行仍须本人两页完整路径确认、真实节点/路径/固定类型/内容、安全根及直接父目录规范解析，cd核物理父目录后仅./直接子项；变化重审，链接/越界/机器状态拒绝。历史PLAN/owner/资源登记仅提示，不阻断已确认精确路径；旧真实执行器未知只查原请求、不重复发送、不PID扫描。专用.simple-sftp-staging/d-identity/{0,1}为可受控isolate后核状态并独立双页审的传输暂存，但不绕真实protectedPaths、锁/journal/代/路径/槽/非覆盖/直接父目录；兄弟锁/identity父/全staging/AgentWorker机器状态不成目标。当前没有任何真实删除授权。

产品继续保精确项目/分支/Worker/command/范围与真实cancel/error/unknown/partial，不以bool/token/回放替代原生人审；Q17退役deferred只保历史不删/调度，started仅本机发起、returned保真回执、unknown不重发；Q26 HEAD完整binding.failures只证源码绑定不证科研/完成/Git写。已证完成、范围勾选排除、已闭合MCP范围与退出租约不重复修，不新身份/指纹/冻结/缓存/回退/轮询框架。
