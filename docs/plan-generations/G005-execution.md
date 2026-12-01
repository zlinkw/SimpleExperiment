# G005 执行登记

上限12000字，达到10800字前全文语义归并；总控独占 [G005-plan](G005-plan.md) 和索引，执行者维护本登记。Temp指 `C:/Users/ZLK/AppData/Local/Temp`，本登记随功能批提交，不独立metadata提交。B1–24完整状态、首错、日志及旧提交可从不可变SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 的原登记恢复，原Temp/聊天/rollout均未移动删除。

## 当前状态

用户批准Q13–Q26及S3分B23–27连续实施；B26两仓Git终审闭合，B27 S3限定检查及526/126累计包终审通过，普通scoped Git已放行待执行；发行尚未放行。唯一执行 `01a23120-a8a4-73a0-b59f-38c51621088f/local`，总控 `01a231cb-3b80-79d2-bc13-340f01ab2566/local`；两仓普通Windows原树、产品/测试/execution/串行scopedGit单写归属不变。SE基线 `d7398f4671979102797c4697259e6dd905597b16`，SFTP `e969f33d6f5ea591cc4400e422d3b47866294262`。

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

## 已完成批次与首错

B24 `Temp/g005-b24-index-h7ad51qn`：配置完整表/ID优先/目标预览执行一致和上传现有Worker ID，syntax3过、SFTP4/4、SE1/1、无行为首败。静态审先修测试中top/nested远端路径冲突并保拒绝及零写；首个index微调脚本误读相对行号，断言exit1未写。SE checkout0后junction命令$args未传入，Path is null/exit1，原 `junction-se.{json,out,err}` 保留；总控裁定同根fix1 exit0且目标正确。SE1940常规输入候选/index字节同，SFTP187仅CRLF/LF等价。SFTP `63bf56399763d101226a784ce4c77965ba72bf02` 精确3项，SE `312f3cfdea1d5f7da3ec3d6dc7e9dbb39ee4d692` 精确4项；各普通commit/push/fetch0、HEAD=origin/master，原 `git24-{sftp,se}-01-branch` 至 `16-index` 的argv/out/err/exit与候选保留。

B23 Q15/Q17/Q26及真实Host/Gateway假端、SDK schema：`Temp/g005-b23-index-8hldkevb` build8/Panel模块与render三脚本VM、10不同例最终通过。B组首2过1败缺mcpInvocation→fix1缺captureProjectContext仍败→按候选实际依赖与异步结果fix2过，旧root误读mixed夹具事实保留；C首1过1败因fake任务缺合法入队声明→仅败fix1过。原各轮exit1及完整原证同根。SE `6565b9902e910706a169920cf564bac74080bba9` 精确14项Git闭合；实际日志01-branch至16-commit-scope无git23前缀，首次未引号upstream PowerShell ParserError1未启动、总控误前缀ENOENT1后补读保留。Q17仅处理真实pending/blocked及现有活动，退役deferred保留不调度/不删除；原派单宽泛措辞经总控按HEAD校正，非运行失败。

B21 `Temp/g005-b21-index-hi6ti2c5`：scope下载同源、取消等待后零spawn，保unknown/活动资源租约。saved6过，tar首3过1败exit1因双LF锚→仅败fix1过；Node实际0但spec汇总代码COUNT_UNCONFIRMED exit1，分开保真。SFTP扩展/测试候选CRLF与index LF经总控核等价后两仓Git闭合。B22 `Temp/g005-b22-index-gtfhrizc`：原生窗口/窗格ID贯通、build8/Panel VM、22不同例最终通过；test08首败因旧fixture期望query隐式日志，用户批准保原观察另测协议2，fix1误替换选参flag但实际单文件仅该1例通过，原真实argv和用户裁定保留。更早B16–20/17A各首错、返修及全部原证见上方不可变登记与plan历史索引。

## 发行及保护

525/125各一次package/Git/试行Release、真实下载与客户端检查已审；原包和原证在 `Temp/g005-b22-index-gtfhrizc`，两次发行预检404真实exit1、选中文件和plan的换行过严比较先停后按Windows等价续核原证均保留。524/124类似原证 `Temp/g005-b20-index-huxyoyhx`。现装SE523/SFTP123各一次且未Reload；523缺jsonc `./impl/format` 的真实MODULE_NOT_FOUND保留，524/124及525/125未安装，权威Latest仍483/118；真实UI/MCP/Worker及正式验收延期，不能凭fake声称现场通过。

两仓原mixed、六dirty dist、全部Temp/候选/junction/包/SHA/日志/rollout及事故树 `Temp/g005-batch1-index-tkjqy9nc` 和BUILD_LOCK_UNSETTLED原位保留；WSL子树及事故进程状态未知，不清理/重启。20ms queueclear、busy transfers、concurrentdoubleclick禁复验；workerPreparation唯一8例已用，不等价绕测。未授权真实Worker/SSH/Agent/tmux/GPU/科研/传输/cancel/delete/ref/deploy/grant，不触GPU7/MultiModal/用户窗口。原删除双页和直接父目录保护不变。
