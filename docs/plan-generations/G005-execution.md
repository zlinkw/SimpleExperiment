# G005 执行登记

上限12000字，达到10800字前全文语义归并；总控独占 [G005-plan](G005-plan.md) 和索引，执行者维护本登记。Temp指 `C:/Users/ZLK/AppData/Local/Temp`，本登记随功能批提交，不独立metadata提交。B1–24完整状态、首错、日志及旧提交可从不可变SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 的原登记恢复，原Temp/聊天/rollout均未移动删除。

## 当前状态

用户已批准B28–32连续实施，B28两仓Git闭合，当前B29限定检查终审通过，获准scoped Git；后续批未放行。SE 003ed78eeff2187d1c87fcaee3994cfea71cd112，SFTP a063adf2b25405384d0e505a870a8eaac0f9a944，唯一执行01a23120/总控01a231cb；现装523/123未Reload，526/126未装，Latest483/118不变。原mixed及现场保护保持。

总控更新计划时格式化边界不匹配、写前断言拒绝均未写；README文档自校误断言exit1后按真实措辞复核0，非产品失败。B28本批冲突校验复用上传scope目标映射并在远端写前拒绝，直接入口保server.id；唯一候选 `Temp/g005-b28-index-9lq272ca` 内三组分别5/5、1/1、1/1通过，均exit0、无失败/取消/跳过/超时；原argv/cwd/out/err/exit保同根。总控初读误用checkout-se文件名产生只读ENOENT，后按实际se-checkout/sftp-checkout补读，非产品失败。SE生产未变，复用B27 build及Panel VM证据；两端为独立fake，真实跨插件、SSH及现场未验。

B28两仓Git：SFTP `a063adf2b25405384d0e505a870a8eaac0f9a944` 三项、SE `003ed78eeff2187d1c87fcaee3994cfea71cd112` 四项，普通commit/push/fetch均0，HEAD=origin/master/空index，原git28日志保候选同根。B29精确ID与旧basename同字节无法推断调用意图，总控裁定默认exact、显式match=name保名称查询；不引入ID缓存。一次apply_patch格式错误被拒未写，后按原意修正；唯一候选 `Temp/g005-b29-index-4fd0bnv3`：planner compile8/jobs0/prereq[]/hooks zero，build八门exit0/no timeout/treeconfirmed/jobs[]/passed，Panel模块及render三脚本VM通过；A3/B2/C1/D1共7不同例通过，均exit0/fail-cancel-skip0/no timeout；argv/cwd/out/err及run.json保同根。真实Host/MCP/SSH及跨插件未验。只读误找B27根目录compileGates.json导致路径不存在，后从本候选workflow配置补核，未写。总控plan初稿16246触阈值写前拒绝未写，归并后16160成功；执行登记替换脚本因锚点不符断言1未写，后按实际文字修正。

B25实现前只读搜索数次在错误仓库使用路径，以及PowerShell通配符未展开，分别真实报路径不存在/exit2、3、123，未写；随后在正确仓库补读。scope缺失/合法空继续既有默认，现有损坏可见；私钥路径仅供本机SSH，需本机key的Worker间复制经本机relay；远端路径区分大小写、Windows本机目标冲突保护保留。静态结果和实际检查门以本批交包为准，不声称真实宿主或跨插件端到端通过。

B25静态终审发现创建工作区写入配置时遗漏已有私钥路径，已补原配置消费者并扩同名内存夹具覆盖实际保存、读取和SSH参数；恢复身份例补原参数与重试投影一致、不同key区分及无key原形状。此为检查前静态发现，并非行为测试首败；真实端未执行。普通下载读取scope前原有确认与marker观察仍可能发生，不声称零SSH。

B25唯一候选 `Temp/g005-b25-index-6g47vvf5`：planner jobs0/prereq[]/hooks zero，compile配置8门；build实际8门exit0、无超时且进程树confirmed、jobs空/overall passed；Panel模块及render三脚本VM通过。限定四组SFTP 8、9、1与SE 3，共21个不同用例通过，各exit0、fail/cancel/skip/timeout均0；原argv/cwd/out/err/exit及build run.json保存在该候选根。无行为首败；先SFTP `2537feb73b9f1462b4d0bea71499ce6cc5401dca` 后SE `590da6abc6e4e9c87eb133b233ffd0d3357bc81f` 普通commit/push/fetch均0、HEAD等于origin/master，实际git25原证同根。真实宿主、SSH及跨插件端到端未验。

B26源码核查时两次PowerShell直接传rg未展开的通配符，真实路径错误exit123，仅只读；改用rg -g补读。TS静态transpile脚本读取大legacy索引blob遇execFileSync默认缓冲上限ENOBUFS/exit1，补充明确16MiB缓冲后3文件语法反馈exit0。遍历错误、远端浏览错误、现有索引刷新及人工长操作调用链按本批实现，真实端待验。

B26候选 `Temp/g005-b26-index-1mmp5emw` planner/实际build八门及Panel模块/render三script VM通过，A组2/2通过；原manifest例B首0/1、exit1，因旧VM夹具缺Node Buffer（总控静态审同样漏识），原test-b输出保留。按裁定仅该例注入Buffer后fix1为1/1、exit0，再续C组3/3、exit0；最终6不同例均有通过覆盖，无timeout/cancel/skip，并非首轮全绿。完整argv/cwd/out/err/exit保同根，真实shell/find、SSH及现场未验。

B26 SFTP `e969f33d6f5ea591cc4400e422d3b47866294262`、SE `d7398f4671979102797c4697259e6dd905597b16` 精确4/7项串行普通commit/push/fetch均0，HEAD=origin/master；原git26日志与候选同根保留。

B27只读预检SE 0.5.526 Release请求真实404/exit1，SFTP 0.2.126首次Release请求TLS handshake timeout/exit1，当时是否占用未知；两目标tag本地及ls-remote空，网络结果仅作只读预检、不写版本。只读源码搜索两次PowerShell通配符/错误Bootstrap路径造成exit123/2，后从真实src/updates/Bootstrap.ts补读；另误读SE不存在的scripts/package-vsix.js报exit1，实际打包入口scripts/package-vsce.js已读。后续版本/package需按当前状态另行放门。

B27唯一候选 `Temp/g005-b27-index-6vjggf05` 内按裁定一次续核SFTP 0.2.126 Release，真实404/gh exit1（外层日志包装正常exit0），原TLS超时与新preflight原证均保留。planner compile8/jobs0/prereq[]/hooks zero，build八门exit0/no timeout/treeconfirmed/passed、jobs[]/overall passed；Panel模块/render三script VM及A/B各2项共4不同例通过、无fail/cancel/skip/timeout。总控误从候选根查VM脚本ENOENT1，后从se补读，非产品错误。测试为内存fake，真实ExtensionHost/UI/MCP/Worker未验。

B27版本门写前SE526首次Release查询unexpected EOF/gh exit1、空stdout，已停门保原证；总控裁定一次只读fix1真实404/gh exit1。SE与SFTP各master/upstream/origin/HEAD/tracking/远端基线及526/126本地远端tag核符，SFTP写前Release亦真实404/gh exit1，两包及对应writing/checksum槽不存在；日志 `Temp/g005-b27-index-6vjggf05/delivery-pre-*`。现按授权同步版本并候选各一次package，实际结果以本批原证为准；尚未Git/发行/install/Reload。

B27候选各一次package完成：SE526为3192026字节、SHA256 `01bb8e66c10bac6f1959ef9db9a481434baca253213cd9aba804d07b5a4e5c89`，SFTP126为350965字节、SHA256 `001d5eaca35509daa7c753ef669a292156b5a6bca6927d35b482f55f88057713`，原包与精确basename checksum保候选。SE package实际13门exit0/no timeout/treeconfirmed/jobs[]/passed、305本地模块及JSONC运行门通过，SFTP必要语法/AST/闭包25文件通过；ZIP CRC/身份/运行文件与候选对应及定向秘密模式核验0命中，不代表任意未知秘密全证明。版本/包终审通过，Git获准待执行；发行/install/Reload/真实端未执行。总控将 delivery-pre-se-slots.json 元数据误作三件命令读取，产生只读 ENOENT1，随后按 JSON 类型补读，无写。

B27 两仓普通Git闭合：SFTP `aef5106545457b85607acd298ff71a9f8d3c0d9c`、SE `978ca2059e2dbd356f1f82916a9f6720a91b543e`，commit/push/fetch均0、HEAD=origin/master。原候选 `Temp/g005-b27-index-6vjggf05` 下 `git27-*` 保真实证据。两试行Release分别为 [SFTP126](https://github.com/zlinkw/SimpleSFTP/releases/tag/v0.2.126) 和 [SE526](https://github.com/zlinkw/SimpleExperiment/releases/tag/v0.5.526)，各绑定上述提交、prerelease=true/draft=false，仅固定包及basename checksum；真实下载与原包逐字节一致、CRC和包身份通过。写前两目标Release为HTTP404/gh exit1；原 `delivery-release-*` 保全部命令与结果。真实Latest及权威tag仍483/118；实际win32-x64 ReleaseClient以已装523/123和试行526/126输入均up_to_date、不降级。尚未安装/Reload/真实Host UI/MCP/Worker验收，待总控终审。

B28 用户授权只读功能续查：真实会话 Terra/high、6次压缩、post5峰299967、continue；SE978ca205/SFTPaef5106与tracking一致、index空，原mixed保留。总控只读rg通配符exit123后补读、输出截断后补读，非产品失败。入口沿Panel任务文件/分支文件、tasks.list→MCP experiment和artifact、project/branch文件分页及SFTP Worker下载只读核源码与既有测试，未运行行为/真实宿主。静态发现待总控审：workflow产物列表混合未派任务时整个列表报错；返回的精确产物ID消失后inspect尾缀匹配可能误选另一文件；分支MCP读取超4MiB仅提示面板下载，缺同等分支大文件导出路径。具体行与支持契约以本轮阶段包为准；不等于现场复现或批准实施。

B28扩大只读排查用户要求至少9项再出方案；继续原唯一执行，2026-12-02资格Terra/high match、6压缩/post5峰299967、continue。已核候选未审：原拟R28-4分页缺口撤回：复核HEAD的ToolCatalog.ts:81已声明offset和version，先前静态判断错误；未运行行为测试。R28-5 SimpleSFTP servers.list公开enabled，servers.save本身允许enabled/SSH alias，但MCP ToolCatalog.ts:225–30仅声明id/label/host/port/username/remotePath/privateKeyPath，禁enabled/alias；禁用profile不能经MCP重新启用、单独SSH别名不能配置。R28-6 MCP plan_archive/archive_copy/restore走invoke→legacy.ts:9130–43 await后break丢弃原source/destination/action，ProjectOperations将undefined转null/succeeded，operation_get的ToolResults.ts:110/246–51要求对象而schema不符；原branch对应方法直接return。上述仅HEAD静态判断未运行，需总控交叉审，工作树关系待完整逐项确认；非行为失败。候选project.create虽无MCP对应，docs/mcp-integration.md:146明确当前连接不跨项目写入、需UI打开新工作区再授权，先不计为缺口。

B28补充：复核HEAD的分支文件分页schema已有offset/version，原误报已撤回；更正登记的首次脚本因PowerShell转义使精确断言exit1、未写，第二次成功。另待核残留：SFTP直接命令simpleSftp.uploadFiles接受options.server.id，extension.js:3401–10构建独立operation origin时只记录连接而丢ID；API包装约6570则保留targets.id。需核实直接命令可达及同连接Worker在SE列表/取消对账的影响，按B24同类遗漏整体归并，不拆数凑项；未行为测试。

B28待交叉核实：SE HEAD src/mcp/query/Experiments.ts:525,598,608,1693–1716 的experiment_status/inspect/monitor full查询，Worker任务原logPath远端返回空时继续尝试其他键，再读取同名本机路径并无来源标注，可能把本机不同内容显示为该Worker日志；experiment_log另走Worker路径。检查正常协议2空日志、同名本机文件、真实Host与输出模式，勿假定历史文件归属或要求恢复旧科研分析。该文件工作树与HEAD相同，既有full用例需核是否覆盖；静态未复现。只读搜索误用PowerShell通配符exit123，已按-g补读。

B28待交叉核实：SE HEAD Artifacts.ts:70–85 对声明目录的清单无文件时，再用sftp_tree_state检查根目录是否直接为空；SFTP HEAD extension.js:1860–1926tree_state仅检查根目录首个子项，根目录有空子目录而无文件时返回empty=false，已成功列出清单却报ARTIFACT_QUERY_UNVERIFIED，不能正常展示空结果。不能据空文件清单无条件吞掉排除/符号链接/读取失败，需保有界范围真实查询与错误；静态未跑。待查现有测试及两仓所涉代码工作树关系。

B28待交叉核实：SE HEAD src/mcp/query/Servers.ts:3–38 的server_list在配置Worker为空、GPU为空且server.testAll无rows时，因status是插件自身状态对象，合成id=local、online=online；catalog描述为配置服务器，当前拓扑仅Worker，该行并非服务器观测。gpu.list仅有离线缓存而server.testAll无行也可按卡数标online，需保未知和真实列表，不制造本机Worker。legacy.ts:4369–75/5704–35为实际来源；Servers.ts工作树同HEAD。已有mcpProject.test.js:527、mcpQueryContext.test.js:13需细读覆盖，静态未复现。搜索误把PowerShell通配符直接传rg exit123，已用目录与-g补读。

B28工作树对照：SE archive三case的mixed工作树已有return await，而HEAD仍await后break；因此该发行缺口在工作树已有修订，不能当成未修工作树重复施工。SFTP extension的uploadFiles、inventory/tree及servers方法工作树与HEAD逐段规范换行相同；SE apiLiveOutput同HEAD、Artifacts/Experiments/Servers和ToolCatalog无工作树差异。mcpProject.test.js既测1个配置Worker而未测0 Worker；mcpNativeLifecycle.test.js:163–164有根目录空与非空拒绝断言，不能改变或删覆盖；空子目录与真未知需另区分。

B28待交叉核实：SFTP HEAD package.json:85–87将simpleSftp.uploadFiles作为命令面板用户可见的上传指定文件命令，extension.js:204–207直接把无参调用交uploadFiles，3443–51在无files或manifest时直接报没有要上传的文件，既无文件选择也无接续入口；有参数的插件间调用和公开API继续保留。普通命令面板选择文件上传无法完成，需按现有目标和确认链补无参选择能力。extension相关函数工作树同HEAD；需核package当前字节及既有覆盖，静态未运行。首次登记脚本因shell引号错误SyntaxError未写。

B28校正：SFTP readme.md:88明确上传指定文件入口供API和编排器使用，先前仅凭命令面板无参不能认定交互缺口，撤回该项，保原无参事实。另有独立待交叉核实的数据完整性问题：公开upload.files支持字符串或含remoteName对象，extension.js:3457–65默认对字符串取basename且不拒绝同目标；两个不同目录同名文件或对象明确映射同一remoteName时，runLocalTarUploadCore将两个相同tar entry顺序传给extension.js:8290左右tar -x，同一路径后项覆盖前项，结果仍按两文件报告。目标路径冲突与已存在目标覆盖不同，需核tar-writer和现有租约是否另行拒绝后再定，不执行真实传输；若成立应在实际上传前反馈冲突、保明确合法映射。extension函数工作树同HEAD，静态未复现。一次rg通配符路径错误exit2，随后按-g补读。

## 已完成批次与首错

B24 `Temp/g005-b24-index-h7ad51qn`：配置完整表/ID优先/目标预览执行一致和上传现有Worker ID，syntax3过、SFTP4/4、SE1/1、无行为首败。静态审先修测试中top/nested远端路径冲突并保拒绝及零写；首个index微调脚本误读相对行号，断言exit1未写。SE checkout0后junction命令$args未传入，Path is null/exit1，原 `junction-se.{json,out,err}` 保留；总控裁定同根fix1 exit0且目标正确。SE1940常规输入候选/index字节同，SFTP187仅CRLF/LF等价。SFTP `63bf56399763d101226a784ce4c77965ba72bf02` 精确3项，SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 精确4项；各普通commit/push/fetch0、HEAD=origin/master，原 `git24-{sftp,se}-01-branch` 至 `16-index` 的argv/out/err/exit与候选保留。

B23 Q15/Q17/Q26及真实Host/Gateway假端、SDK schema：`Temp/g005-b23-index-8hldkevb` build8/Panel模块与render三脚本VM、10不同例最终通过。B组首2过1败缺mcpInvocation→fix1缺captureProjectContext仍败→按候选实际依赖与异步结果fix2过，旧root误读mixed夹具事实保留；C首1过1败因fake任务缺合法入队声明→仅败fix1过。原各轮exit1及完整原证同根。SE `6565b9902e910706a169920cf564bac74080bba9` 精确14项Git闭合；实际日志01-branch至16-commit-scope无git23前缀，首次未引号upstream PowerShell ParserError1未启动、总控误前缀ENOENT1后补读保留。Q17仅处理真实pending/blocked及现有活动，退役deferred保留不调度/不删除；原派单宽泛措辞经总控按HEAD校正，非运行失败。

B21 `Temp/g005-b21-index-hi6ti2c5`：scope下载同源、取消等待后零spawn，保unknown/活动资源租约。saved6过，tar首3过1败exit1因双LF锚→仅败fix1过；Node实际0但spec汇总代码COUNT_UNCONFIRMED exit1，分开保真。SFTP扩展/测试候选CRLF与index LF经总控核等价后两仓Git闭合。B22 `Temp/g005-b22-index-gtfhrizc`：原生窗口/窗格ID贯通、build8/Panel VM、22不同例最终通过；test08首败因旧fixture期望query隐式日志，用户批准保原观察另测协议2，fix1误替换选参flag但实际单文件仅该1例通过，原真实argv和用户裁定保留。更早B16–20/17A各首错、返修及全部原证见上方不可变登记与plan历史索引。

## 发行及保护

525/125各一次package/Git/试行Release、真实下载与客户端检查已审；原包和原证在 `Temp/g005-b22-index-gtfhrizc`，两次发行预检404真实exit1、选中文件和plan的换行过严比较先停后按Windows等价续核原证均保留。524/124类似原证 `Temp/g005-b20-index-huxyoyhx`。现装SE523/SFTP123各一次且未Reload；523缺jsonc `./impl/format` 的真实MODULE_NOT_FOUND保留，524/124及525/125未安装，权威Latest仍483/118；真实UI/MCP/Worker及正式验收延期，不能凭fake声称现场通过。

两仓原mixed、六dirty dist、全部Temp/候选/junction/包/SHA/日志/rollout及事故树 `Temp/g005-batch1-index-tkjqy9nc` 和BUILD_LOCK_UNSETTLED原位保留；WSL子树及事故进程状态未知，不清理/重启。20ms queueclear、busy transfers、concurrentdoubleclick禁复验；workerPreparation唯一8例已用，不等价绕测。未授权真实Worker/SSH/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant，不触GPU7/MultiModal/用户窗口。原删除双页和直接父目录保护不变。
