# G005 执行登记

上限12000字，达到10800字前全文语义归并；总控独占 [G005-plan](G005-plan.md) 和索引，执行者维护本登记。Temp指 `C:/Users/ZLK/AppData/Local/Temp`，本登记随功能批提交，不独立metadata提交。B1–24完整状态、首错、日志及旧提交可从不可变SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 的原登记恢复，原Temp/聊天/rollout均未移动删除。

## 当前状态

用户已批准B28–32连续实施，B28–31 Git闭合，B32功能检查及527/127各一次打包已终审通过。SFTP已普通commit/push/fetch闭合于d95c3ee51a9eb1aecc93ee8330e8d3004b728c8a，SE仍为66f8c559504b42de055989f2ae36787f4f87d2d9、14项待提交；发行后门未放行。旧执行01a23120自然到期、停写无在途并释放租约，唯一执行01a2330a经资格核实和总控01a231cb正式交权接管；旧rollout保原位。现装523/123未Reload，526/126及527/127未装，Latest483/118不变。原mixed及现场保护保持。

总控更新计划时格式化边界不匹配、写前断言拒绝均未写；README文档自校误断言exit1后按真实措辞复核0，非产品失败。B28本批冲突校验复用上传scope目标映射并在远端写前拒绝，直接入口保server.id；唯一候选 `Temp/g005-b28-index-9lq272ca` 内三组分别5/5、1/1、1/1通过，均exit0、无失败/取消/跳过/超时；原argv/cwd/out/err/exit保同根。总控初读误用checkout-se文件名产生只读ENOENT，后按实际se-checkout/sftp-checkout补读，非产品失败。SE生产未变，复用B27 build及Panel VM证据；两端为独立fake，真实跨插件、SSH及现场未验。

B28两仓Git：SFTP `a063adf2b25405384d0e505a870a8eaac0f9a944` 三项、SE `003ed78eeff2187d1c87fcaee3994cfea71cd112` 四项，普通commit/push/fetch均0，HEAD=origin/master/空index，原git28日志保候选同根。B29精确ID与旧basename同字节无法推断调用意图，总控裁定默认exact、显式match=name保名称查询；不引入ID缓存。一次apply_patch格式错误被拒未写，后按原意修正；唯一候选 `Temp/g005-b29-index-4fd0bnv3`：planner compile8/jobs0/prereq[]/hooks zero，build八门exit0/no timeout/treeconfirmed/jobs[]/passed，Panel模块及render三脚本VM通过；A3/B2/C1/D1共7不同例通过，均exit0/fail-cancel-skip0/no timeout；argv/cwd/out/err及run.json保同根。B29两仓普通commit/push/fetch均0，具体SHA见当前基线，git29原证保同根。总控B30状态替换短锚重复导致写前断言1未写，换完整锚成功。真实Host/MCP/SSH及跨插件未验。只读误找B27根目录compileGates.json导致路径不存在，后从本候选workflow配置补核，未写。总控plan初稿16246触阈值写前拒绝未写，归并后16160成功；执行登记替换脚本因锚点不符断言1未写，后按实际文字修正。

B31 SFTP `02d86ba11d0294eab2b028a054c1ef47c2ff81e1`、SE `66f8c559504b42de055989f2ae36787f4f87d2d9` 普通commit/push/fetch均0，精确2M/6M+1A、HEAD=origin/master，原git31证据保 `Temp/g005-b31-index-wwxunb44`。B32 root拟稿16449写前拒绝、patch行不匹配未写；误查测试IO2后按真实文件补读。执行只读输出脚本超文件末尾IndexError1、rg通配exit123后按真实路径补读；一次组合apply_patch无效hunk被拒未写，后分别应用。B32静态审发现测试声明变化触发过早，按裁定改在审核后触发，补审核期间权限/项目/SSH与目标变化及精确身份拒绝，非行为首败；总控rg通配IO123后直接读真实ProgressWait补核。总控聚合大JSON输出被工具截断，解析报Unexpected token W未写，随后分开有界补读。root包门拟稿hunk未匹配拒绝未写，后按完整顺序修正；粗读entries截断后补精确区间。B32只读预检两次gh真实404/exit1但stdout含JSON，外层误断言stdout空而exit1；保原命令三件并解析status=404后仅续未执行Latest/tag检查，未重查。打包脚本rg扫描过宽输出截断、误查src/updates/ExtensionUpdates.ts路径IO2，后分别读脚本及真实src/features路径补核。B32修后静态终审通过，唯一候选集中检查获准；root引号锚只读脚本exit1空输出后补读，分多UpdateFile的patch被拒未写后合并成功。唯一候选 `Temp/g005-b32-index-42tued0n` planner compile8/jobs0/prereq[]/hooks zero，build八门exit0/no timeout/treeconfirmed/jobs[]/passed，Panel模块及render三脚本VM通过；单文件4/4不同例exit0/fail-cancel-skip0/no timeout，无行为首败。原argv/cwd/out/err/exit及run.json保同根；真实下载/宿主未验。

总控误将delivery-identity-command.json当三件读取产生ENOENT1，后按实际delivery-identity.out/.err补读；总控拟稿16312写前拒绝未写，归并后成功。B32候选 `Temp/g005-b32-index-42tued0n` 内SE 0.5.527 package13门exit0/no timeout/treeconfirmed/jobs[]/passed、305模块2入口及JSONC门通过；SFTP 0.2.127 package exit0、运行语法/AST/闭包25文件。ZIP CRC/无重复/身份/候选文件与定向秘密模式核验通过，非未知秘密全证明。固定SE包3192742字节 SHA256 `add2d5663394eef9bd67d191a0f7a8487f74146182c5253128342bfad1e4018f`；SFTP包351430字节 SHA256 `161aec80525b785e9492c7b907842050f5e8ea30c20993b326628ea2c9c5833f`；basename checksum及原argv/cwd/out/err/exit保同根。Git/发行/install/Reload和真实端未执行。

B30 SE `faece2625a3ee07124c3502d12681d19d2f2dbaa` 精确10M普通commit/push/fetch均0、HEAD=origin/master/空index，原git30证据保 `Temp/g005-b30-index-2x_60eoq`；SFTP仍 `046adcdffb38fba79c1392b259a49be936a6d403`。总控B31拟稿16272触阈值写前拒绝未写，归并后成功；执行登记替换锚点断言1未写，按实际文字修正。B31配置管理静态终审通过，唯一候选集中检查获准；误在SFTP仓rg SE ToolResults路径IO2，后按真实仓补读。唯一候选 `Temp/g005-b31-index-wwxunb44` planner compile8/jobs0/prereq[]/hooks zero，build八门exit0/no timeout/treeconfirmed/jobs[]/passed，Panel模块及render三脚本VM通过；SFTP 3/3、跨两候选真实Gateway与SFTP内存fake 1/1，均exit0/fail-cancel-skip0/no timeout，无行为首败。原argv/cwd/out/err/exit及run.json保同根；真实宿主、SSH和MCP握手未验。

B30源码：Worker full日志采用Worker精确runKey/原runtime观察来源，不回读本机；server_list以现有server.testAll已启用Worker行建表，GPU仅附着不判在线，配置查询失败保错误；三归档复用mixed中已有return await精选hunk。静态审发现server-list测试行缺真实host及归档fake错误要求不存在的message权限回调，改用真实serverTestRow及现有mcpInvocation权限上下文；尚无行为首败。总控误查src/api/ApiWorkflow.ts报路径错误，后定位src/features/ApiWorkflow.legacy.ts补读。总控plan拟稿16359触阈值写前拒绝未写，精简后成功。唯一候选 `Temp/g005-b30-index-2x_60eoq` build八门及Panel模块/render三脚本VM通过，A组3/3通过；B首轮1过1败、exit1/no timeout，operation_get因测试夹具缺真实Host已有mcp.operation注册而不可用，总控静态审同样漏识。保test-b原证，按裁定仅该case补现有注册，定向fix1 1/1通过、exit0/no timeout；最终5个不同例均有通过覆盖，并非首轮全绿；真实Host/MCP/SSH与归档现场未验。总控plan拟稿16461写前拒绝未写、归并后成功；误查HEAD中不存在的src/mcp/McpHost.ts得到git128/Python1，随后从legacy补读。只读时误指定不存在RuntimeObservation.ts及PowerShell通配路径导致rg exit2/123，后按真实目录补读，未写。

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

B28只读排查完整入口、撤回的分页/无参上传误判、各真实只读失败和原十项证据保不可变 SE `f84d3f6a30cc3b10ca5b1b1948e156d35fe12df2` 同路径及原聊天；此处不重写原证。

## 已完成批次与首错

B24 `Temp/g005-b24-index-h7ad51qn`：配置完整表/ID优先/目标预览执行一致和上传现有Worker ID，syntax3过、SFTP4/4、SE1/1、无行为首败。静态审先修测试中top/nested远端路径冲突并保拒绝及零写；首个index微调脚本误读相对行号，断言exit1未写。SE checkout0后junction命令$args未传入，Path is null/exit1，原 `junction-se.{json,out,err}` 保留；总控裁定同根fix1 exit0且目标正确。SE1940常规输入候选/index字节同，SFTP187仅CRLF/LF等价。SFTP `63bf56399763d101226a784ce4c77965ba72bf02` 精确3项，SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 精确4项；各普通commit/push/fetch0、HEAD=origin/master，原 `git24-{sftp,se}-01-branch` 至 `16-index` 的argv/out/err/exit与候选保留。

B23 Q15/Q17/Q26及真实Host/Gateway假端、SDK schema：`Temp/g005-b23-index-8hldkevb` build8/Panel模块与render三脚本VM、10不同例最终通过。B组首2过1败缺mcpInvocation→fix1缺captureProjectContext仍败→按候选实际依赖与异步结果fix2过，旧root误读mixed夹具事实保留；C首1过1败因fake任务缺合法入队声明→仅败fix1过。原各轮exit1及完整原证同根。SE `6565b9902e910706a169920cf564bac74080bba9` 精确14项Git闭合；实际日志01-branch至16-commit-scope无git23前缀，首次未引号upstream PowerShell ParserError1未启动、总控误前缀ENOENT1后补读保留。Q17仅处理真实pending/blocked及现有活动，退役deferred保留不调度/不删除；原派单宽泛措辞经总控按HEAD校正，非运行失败。

B21 `Temp/g005-b21-index-hi6ti2c5`：scope下载同源、取消等待后零spawn，保unknown/活动资源租约。saved6过，tar首3过1败exit1因双LF锚→仅败fix1过；Node实际0但spec汇总代码COUNT_UNCONFIRMED exit1，分开保真。SFTP扩展/测试候选CRLF与index LF经总控核等价后两仓Git闭合。B22 `Temp/g005-b22-index-gtfhrizc`：原生窗口/窗格ID贯通、build8/Panel VM、22不同例最终通过；test08首败因旧fixture期望query隐式日志，用户批准保原观察另测协议2，fix1误替换选参flag但实际单文件仅该1例通过，原真实argv和用户裁定保留。更早B16–20/17A各首错、返修及全部原证见上方不可变登记与plan历史索引。

## 发行及保护

525/125各一次package/Git/试行Release、真实下载与客户端检查已审；原包和原证在 `Temp/g005-b22-index-gtfhrizc`，两次发行预检404真实exit1、选中文件和plan的换行过严比较先停后按Windows等价续核原证均保留。524/124类似原证 `Temp/g005-b20-index-huxyoyhx`。现装SE523/SFTP123各一次且未Reload；523缺jsonc `./impl/format` 的真实MODULE_NOT_FOUND保留，524/124及525/125未安装，权威Latest仍483/118；真实UI/MCP/Worker及正式验收延期，不能凭fake声称现场通过。

两仓原mixed、六dirty dist、全部Temp/候选/junction/包/SHA/日志/rollout及事故树 `Temp/g005-batch1-index-tkjqy9nc` 和BUILD_LOCK_UNSETTLED原位保留；WSL子树及事故进程状态未知，不清理/重启。20ms queueclear、busy transfers、concurrentdoubleclick禁复验；workerPreparation唯一8例已用，不等价绕测。未授权真实Worker/SSH/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant，不触GPU7/MultiModal/用户窗口。原删除双页和直接父目录保护不变。
