#!/usr/bin/env node
/**
 * check-static — 目标项目 PLAN 声明与路径的本机静态检查
 *
 * - 命令声明和本机路径只做静态检查；矩阵展开及远端路径由提交前检查。
 *   实际完成仍由运行退出码及 artifact manifest 确认。
 *
 * 用法：
 *   node scripts/check-static.js [--project <dir>] [--plan-dir <relative-dir>] [--fail-on-warning] [--json] [--write-md|--report-md]
 *   npm run check:static -- --project <dir>
 *
 * 约束：
 * - 不碰 src/ui/PanelHtml* 内层脚本（P0 外层模板剥离坑）。
 * - 不硬编码隧道端口/IP（P0），本脚本不做任何网络探测。
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
// 报告头来源单源：JSON/MD 头 checkerSource 均取此处（与 legacy.ts#CHECK_STATIC_CHECKER_SOURCE 双常量一致）。
const CHECKER_SOURCE = "scripts/check-static.js";
// 绝对坐标（排障用）：checkerSource 相对单源不变（双常量比对仍用相对值），绝对坐标仅供日志/排障新增字段 checkerSourceAbs，不参与双常量一致判定。
const CHECKER_SOURCE_ABS = path.resolve(__filename).replace(/\\/g, "/");
// 双常量同步抛错：启动即同步校验 legacy 侧 CHECK_STATIC_CHECKER_SOURCE，漂移直接抛错（禁止静默双轨；无源码仅 dist 运行时跳过）。
(function syncCheckerSourceOrThrow() {
  try {
    const legacySrc = fs.readFileSync(path.join(ROOT, "src", "extension", "legacy.ts"), "utf8");
    const m = /CHECK_STATIC_CHECKER_SOURCE\s*=\s*"([^"]+)"/.exec(legacySrc);
    if (m && m[1] !== CHECKER_SOURCE) {
      throw new Error(`[check-static] checkerSource 双常量漂移：scripts=${CHECKER_SOURCE} vs legacy=${m[1]}（请同步两处后重跑）`);
    }
  } catch (err) {
    if (/双常量漂移/.test(String(err && err.message))) throw err;
    // 无源码（仅 dist 运行）时跳过，不阻断
  }
})();
// findings.file 与 planFiles 均使用项目内相对路径。
function normRel(projectDir, abs) {
  const r = path.relative(projectDir, abs) || abs;
  return String(r).replace(/\\/g, "/").replace(/^\.\//, "");
}
function parseArgs(argv) {
  const out = { project: ROOT, failOnWarning: false, json: false, writeMd: false, quietWrapper: false, quietInfo: false };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--project" || a === "--plan-dir") {
      if (!argv[i + 1] || argv[i + 1].startsWith("--")) throw new Error(`${a} 需要路径参数。`);
      if (a === "--project") out.project = path.resolve(argv[i + 1]);
      else out.planDir = argv[i + 1];
      i += 1;
    }
    else if (a === "--fail-on-warning") out.failOnWarning = true;
    else if (a === "--json") out.json = true;
    else if (a === "--write-md" || a === "--report-md") out.writeMd = true;
    else if (a === "--quiet-wrapper") out.quietWrapper = true;
    else if (a === "--quiet-info") out.quietInfo = true;
  }
  return out;
}

const EXCLUDE_DIR_NAMES = new Set(["tmp", "clean_dir", "work_dirs", "simple_cluster", "runs", "debug_runs", "_archived"]);
const EXCLUDE_REL_PREFIXES = ["tmp/", "clean_dir/", "work_dirs/", "simple_cluster/", "runs/", "debug_runs/", "experiments/runs/"];

function collectFiles(dir, exts, out) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name === "node_modules" || ent.name === ".git" || ent.name === "dist") continue;
    if (ent.isDirectory() && EXCLUDE_DIR_NAMES.has(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) collectFiles(p, exts, out);
    else if (ent.isFile() && exts.some((e) => p.endsWith(e))) out.push(p);
  }
}

function findPlanFiles(projectDir, planDir) {
  if (planDir) {
    const directory = path.resolve(projectDir, planDir);
    const rel = path.relative(projectDir, directory);
    if (path.isAbsolute(planDir) || /^[A-Za-z]:/.test(planDir) || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('PLAN 目录越出项目。');
    try { if (!fs.statSync(directory).isDirectory()) throw new Error('PLAN 路径不是目录。'); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    const physical = path.relative(fs.realpathSync(projectDir), fs.realpathSync(directory));
    if (physical === '..' || physical.startsWith('..' + path.sep) || path.isAbsolute(physical)) throw new Error('PLAN 目录经链接越出项目。');
    const files = [];
    collectFiles(directory, [".yaml", ".yml"], files);
    return files.filter(file => !path.relative(directory, file).split(path.sep).includes('_archived'));
  }
  const all = [];
  collectFiles(projectDir, [".yaml", ".yml"], all);
  return all.filter((f) => {
    const rel = path.relative(projectDir, f).replace(/\\/g, "/");
    if (EXCLUDE_REL_PREFIXES.some((p) => rel === p.slice(0, -1) || rel.startsWith(p))) return false;
    if (rel.split("/").includes("_archived")) return false;
    if (/(^|\/)simple_project\.ya?ml$/.test(rel)) return false;
    return /(^|\/)(plan|plans)(\/|$)/.test(rel) || /(^|\/)plan[^/]*\.ya?ml$/.test(rel);
  });
}

function main() {
  const args = parseArgs(process.argv);
  const projectDir = args.project;
  if (!fs.statSync(projectDir).isDirectory()) throw new Error(`项目目录无效：${projectDir}`);
  const errors = [];
  const warnings = [];
  const infos = [];

  infos.push({ file: "(scope)", severity: "info", id: "static_scope",
    message: "仅检查本机声明及路径；矩阵展开、输出重叠和远端路径须在提交前另行检查。",
    suggestion: "提交前检查展开后的命令和实际目标。" });

  const planFiles = findPlanFiles(projectDir, args.planDir);
  if (!planFiles.length) {
    warnings.push({
      file: "(none)",
      severity: "warning",
      id: "no_plan_files",
      message: args.planDir ? `配置的 PLAN 目录中未发现文件：${args.planDir}` : "目标项目内未发现 PLAN 文件。",
      suggestion: "请检查 PLAN 目录配置；没有 PLAN 时此项为提醒，不阻断。",
    });
  }

  const { inspectCommandPlan } = require("./command-plan-static");
  for (const file of planFiles) {
    const rel = normRel(projectDir, file);
    const text = fs.readFileSync(file, "utf8");
    for (const finding of inspectCommandPlan(text, projectDir)) {
      errors.push({ ...finding, file: rel, severity: "critical", line: finding.line || 1,
        suggestion: "请修正 PLAN 声明；提交前仍会检查展开后的命令和路径。" });
    }
  }

  const failed = errors.length > 0 || (args.failOnWarning && warnings.length > 0);
  const overall = failed ? "failed" : "passed";
  // MD/JSON 头：generatedAt（ISO）+ toolVersion（package.json version 单源）+ checkerSource
  // （本脚本相对路径单源 CHECKER_SOURCE）+ reportWritten（落盘后置 true）。
  let toolVersion = "0.0.0";
  try {
    toolVersion = String(require(path.join(ROOT, "package.json")).version || "0.0.0");
  } catch { /* 极端情况退化为 0.0.0，不阻断 */ }
  const report = {
    overall,
    project: projectDir,
    generatedAt: new Date().toISOString(),
    toolVersion,
    checkerSource: CHECKER_SOURCE,
    checkerSourceAbs: CHECKER_SOURCE_ABS,
    reportWritten: false,
    planFiles: planFiles.map((f) => normRel(projectDir, f)),
    summary: { errors: errors.length, warnings: warnings.length, infos: infos.length, plans: planFiles.length },
    errors,
    warnings,
    infos,
  };

  // MD 落盘：failed 必写，passed 仅 --write-md/--report-md 可选写。
  // 路径固定 projectDir/simple_cluster/check_reports/check-static-latest.md；
  // 该路径命中 EXCLUDE_REL_PREFIXES（simple_cluster/）属预期，不做排除前缀校验；
  // 仅做 .. 逃逸拒绝 + mkdir recursive。显式调用即确认覆盖（latest 语义），不静默跳过。
  const CHECK_STATIC_REPORT_REL = "simple_cluster/check_reports/check-static-latest.md";
  const CHECK_STATIC_REPORT_DIR_REL = "simple_cluster/check_reports";
  const resolveCheckStaticReportPath = (root, rel) => {
    const resolved = path.resolve(root, rel);
    const relative = path.relative(root, resolved);
    if (!rel || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error(`报告路径逃逸工程根，已拒绝：${rel}`);
    }
    // realpath 防 symlink 逃逸：取最近已存在祖先的真实路径回拼后二次校验
    try {
      const realRoot = fs.realpathSync(root);
      let cur = resolved;
      while (!fs.existsSync(cur)) {
        const parent = path.dirname(cur);
        if (parent === cur) break;
        cur = parent;
      }
      const realCur = fs.realpathSync(cur);
      const realResolved = path.join(realCur, path.relative(cur, resolved));
      const realRelative = path.relative(realRoot, realResolved);
      if (!realRelative || realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
        throw new Error(`报告路径经 symlink 逃逸工程根，已拒绝：${rel}`);
      }
    } catch (err) { throw new Error(`报告路径无法核实：${err.message}`, { cause: err }); }
    return resolved;
  };
  // O4 渲染归一：管道转义 + CRLF/换行折叠 + 连续空白折叠（单元格内多空格/tab 不再撑开表格）。
  const escCell = (v) => String(v == null ? "" : v).replace(/\r/g, "").replace(/\|/g, "\\|").replace(/\n/g, " ").replace(/[ \t\u00a0]+/g, " ");
  // MD 明细用：finding 归一 id（path 类无 id 收敛为 path_invalid）+ 按 id 的源码定位 + 参考模板正例。
  // suggestion 禁空保留：缺失时回退统一文案（与 pushDedup 一致）。
  const MD_SUGGESTION_FALLBACK = "（暂无自动修复建议，需人工排查）";
  const refIdOf = (r) => r.id || (r.path ? "path_invalid" : "-");
  const resolveCheckStaticIdSrc = (id) => {
    const file = id === "command_plan_invalid" || id === "command_path_invalid"
      ? "scripts/command-plan-static.js" : "scripts/check-static.js";
    if (!["command_plan_invalid", "command_path_invalid", "static_scope", "no_plan_files"].includes(id))
      throw new Error(`未注册的 finding id: ${id}`);
    const source = fs.readFileSync(path.join(ROOT, file), "utf8").split(/\r?\n/);
    const index = source.findIndex(line => line.includes("'" + id + "'") || line.includes('"' + id + '"'));
    return `${file}:${index < 0 ? 1 : index + 1}`;
  };
  const refTemplateFor = (id) => {
    if (id === "static_scope") return ["# 提交前核对矩阵展开及实际目标"];
    if (["command_plan_invalid", "command_path_invalid", "no_plan_files"].includes(id))
      return ["# PLAN 示例", "plan_id: demo", "name: demo", "command: python app.py", "output_dir: outputs/demo", "outputs: []"];
    throw new Error(`参考模板未注册: ${id}`);
  };
  const renderCheckStaticMarkdown = (rep) => {
    const lines = [];
    // 1. YAML frontmatter（--- 块，可经 parseCheckStaticFrontmatter 回读；计数以 rep 对象为准不变）。
    lines.push("---");
    lines.push(`overall: ${rep.overall}`);
    lines.push(`errors: ${rep.summary.errors}`);
    lines.push(`warnings: ${rep.summary.warnings}`);
    lines.push(`infos: ${rep.summary.infos}`);
    lines.push(`plans: ${rep.summary.plans}`);
    lines.push(`generatedAt: "${String(rep.generatedAt || "")}"`);
    lines.push(`toolVersion: "${String(rep.toolVersion || "")}"`);
    lines.push(`checkerSource: "${String(rep.checkerSource || CHECKER_SOURCE)}"`);
    lines.push("---");
    lines.push("");
    lines.push("# check-static 报告");
    lines.push("");
    lines.push(`- overall: ${rep.overall}`);
    lines.push(`- project: ${escCell(rep.project)}`);
    lines.push(`- generatedAt: ${escCell(rep.generatedAt || "")}`);
    lines.push(`- toolVersion: ${escCell(rep.toolVersion || "")}`);
    lines.push(`- checkerSource: ${escCell(rep.checkerSource || CHECKER_SOURCE)}`);
    lines.push(`- checkerSourceAbs: ${escCell(rep.checkerSourceAbs || CHECKER_SOURCE_ABS)}`);
    lines.push(`- reportWritten: ${rep.reportWritten === true ? "true" : "false"}`);
    lines.push(`- reportRel: ${escCell(CHECK_STATIC_REPORT_REL)}`);
    lines.push(`- reportDir: ${escCell(CHECK_STATIC_REPORT_DIR_REL)}`);
    lines.push("");
    lines.push("## summary");
    lines.push(`- summary: errors=${rep.summary.errors} warnings=${rep.summary.warnings} infos=${rep.summary.infos} plans=${rep.summary.plans}`);
    lines.push("");
    lines.push("## planFiles");
    if (!rep.planFiles.length) lines.push("- (none)");
    else for (const f of rep.planFiles) lines.push(`- ${escCell(f)}`);
    const normFileOf = (f) => String(f == null ? "" : f).replace(/\\/g, "/"); // 复用 normRel 归一语义（\→/）
    const oneLineFull = (v) => String(v == null ? "" : v).replace(/\r/g, "").replace(/\n/g, " "); // 全量单行化，禁截断
    const byFileId = (a, b) => {
      const fa = normFileOf(a.file); const fb = normFileOf(b.file);
      if (fa < fb) return -1; if (fa > fb) return 1;
      const ia = refIdOf(a); const ib = refIdOf(b);
      if (ia < ib) return -1; if (ia > ib) return 1;
      return 0;
    };
    const section = (title, rows) => {
      lines.push("");
      lines.push(`## ${title} (${rows.length})`);
      if (!rows.length) { lines.push("- (none)"); return; }
      lines.push("| file | severity | id | message | suggestion |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const r of [...rows].sort(byFileId)) {
        lines.push(`| ${escCell(normFileOf(r.file))} | ${escCell(r.severity)} | ${escCell(refIdOf(r))} | ${escCell(r.message)} | ${escCell(r.suggestion || MD_SUGGESTION_FALLBACK)} |`);
      }
    };
    section("errors", rep.errors);
    section("warnings", rep.warnings);
    section("infos", rep.infos);
    // 明细：每个 finding 恰一个 ### 块（块数 == finding 总数），含文件:行号映射 + 参考模板源码块。
    // 去重标记：全局首现全量、之后 [DUP]；同 file+id 首个 [NEW]、之后 [DUP]（标题标记口径不变）。
    // O4 渲染归一折叠：参考模板按 id 全局折叠（首个同 id 块全量并记录块序号+MD行号、之后单行引用指向首块），与 file 无关；
    // refTemplateFor 照常调用（G9 不编造：未注册 id 照抛错，禁止静默回退）。
    // diff 围栏已删除（非 unified 不可 apply，只留模板 yaml 围栏）；无行号 loc 写 bare file（省略#L0，- 行号:行保持省略）。
    const FENCE = String.fromCharCode(96, 96, 96);
    // 2. 明细按 file 分组 + severity 排序：桶序 errors>warnings>infos 不变，桶内按 file、id 排序。
    const errSorted = [...rep.errors].sort(byFileId);
    const warnSorted = [...rep.warnings].sort(byFileId);
    const infoSorted = [...rep.infos].sort(byFileId);
    const all = [
      ...errSorted.map((r) => ({ sec: "errors", r })),
      ...warnSorted.map((r) => ({ sec: "warnings", r })),
      ...infoSorted.map((r) => ({ sec: "infos", r })),
    ];
    const seenGlobal = new Set();
    const seenFileId = new Map();
    const seenIdTpl = new Map(); // 模板按 id 全局折叠：首个同 id 块全量并记块序号+MD行号、之后单行引用指向首块
    lines.push("");
    lines.push(`## findings明细 (${all.length})`);
    all.forEach((item, idx) => {
      const r = item.r;
      const refId = refIdOf(r);
      const file = normFileOf(r.file || "(none)");
      const key = `${file}::${r.severity}::${refId}::${String(r.message || "").slice(0, 120)}`;
      const isDup = seenGlobal.has(key);
      if (!isDup) seenGlobal.add(key);
      const fk = `${file}::${refId}`;
      const n = (seenFileId.get(fk) || 0) + 1;
      seenFileId.set(fk, n);
      const mark = isDup || n > 1 ? "[DUP]" : "[NEW]";
      const src = resolveCheckStaticIdSrc(refId);
      const sug = r.suggestion || MD_SUGGESTION_FALLBACK;
      const msgFull = oneLineFull(r.message);
      const sugFull = oneLineFull(sug);
      const loc = r.line != null ? `${file}#L${String(r.line)}` : file; // 无行号时 bare file 省略#L0（- 行号:行保持省略），loc 统一正斜杠经 normFileOf 归一
      lines.push("");
      lines.push(`### [${item.sec}][\`${refId}\`] ${loc} ${mark}`);
      const headingMdLine = lines.length; // 该块标题的 MD 行号（1-based，供 DUP 折叠引用）
      lines.push(`- 文件: ${escCell(file)}`);
      if (r.line != null) lines.push(`- 行号: ${escCell(String(r.line))}（plan 行锚，位置 ${escCell(loc)}）`);
      lines.push(`- 参考: ${escCell(src)}`);
      lines.push(`- message: ${msgFull}`);
      lines.push(`- suggestion: ${sugFull}`);
      if (isDup) lines.push("- 去重: [DUP] 与首现块同 finding，详见首个同 id 全量块。");
      lines.push(`#### 参考模板 (\`${refId}\`)`);
      lines.push(`${FENCE}yaml`);
      // O4 折叠 + G9 不编造：先照常取模板（未注册照抛错），同 id 首个块全量、之后折叠为指向首块块号+MD行号的单行引用。
      const tplLines = refTemplateFor(refId);
      if (seenIdTpl.has(refId)) {
        const first = seenIdTpl.get(refId);
        lines.push(`# [DUP] 模板已折叠，完整正例见第${first.blockNo}块（MD行L${first.mdLine}）：${refId}`);
      } else {
        seenIdTpl.set(refId, { blockNo: idx + 1, mdLine: headingMdLine });
        for (const t of tplLines) lines.push(t);
      }
      lines.push(FENCE);
    });
    lines.push("");
    // 4. 文末 json summary 机器块（human 看表 AI 读块；计数以 rep 对象为准，byId 按 refId 计数）。
    lines.push("## summary-json（机器可读）");
    lines.push(`${FENCE}json`);
    {
      const byId = {};
      for (const item of all) {
        const id = refIdOf(item.r);
        byId[id] = (byId[id] || 0) + 1;
      }
      const summaryJson = { overall: rep.overall, errors: rep.summary.errors, warnings: rep.summary.warnings, infos: rep.summary.infos, plans: rep.summary.plans, byId };
      for (const l of JSON.stringify(summaryJson, null, 2).split("\n")) lines.push(l);
    }
    lines.push(FENCE);
    lines.push("");
    lines.push("## 检查范围");
    lines.push("仅检查本机 PLAN 声明和本机路径。矩阵展开、输出重叠及远端实际路径须在提交前另行检查；本结果不证明远端文件存在或命令可以运行。");
    lines.push("");
    // O4 渲染归一：CRLF 归一为 LF，连续空行折叠为单个空行。
    return lines.join("\n").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n");
  };
  let savedReportPath = "";
  if (failed || args.writeMd) {
    // MD 头 reportWritten 语义：落盘分支内先置 true 再渲染，MD 头与 JSON 终态一致；
    // 写失败时回退 false（此时多半无文件，JSON 仍如实为 false）。
    report.reportWritten = true;
    try {
      const reportPath = resolveCheckStaticReportPath(projectDir, CHECK_STATIC_REPORT_REL);
      fs.mkdirSync(path.dirname(reportPath), { recursive: true });
      fs.writeFileSync(reportPath, renderCheckStaticMarkdown(report), "utf8");
      savedReportPath = reportPath;
      report.reportWritten = true;
    } catch (err) {
      report.reportWritten = false;
      console.error(`[check-static] report write failed: ${err.message}`);
    }
  }

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const problemFiles = new Set([...errors.map((e) => e.file), ...warnings.map((w) => w.file)]);
    console.log(`[check-static] project=${projectDir}`);
    console.log(`[check-static] plans=${planFiles.length} errors=${errors.length} warnings=${warnings.length} infos=${infos.length}`);
    for (const f of planFiles) {
      const rel = normRel(projectDir, f);
      if (!problemFiles.has(rel)) continue;
      console.log(`  plan: ${rel}`);
    }
    for (const e of errors) {
      console.log(`  ERROR ${e.file} [${e.id || e.path}] ${e.message}`);
      if (e.suggestion) console.log(`    fix: ${e.suggestion}`);
    }
    for (const w of warnings) {
      console.log(`  WARN ${w.file} [${w.id || w.path}] ${w.message}`);
      if (w.suggestion) console.log(`    fix: ${w.suggestion}`);
    }
    for (const i of infos) {
      console.log(`  INFO ${i.file} [${i.id || i.path || "-"}] ${i.message}`);
      if (i.suggestion) console.log(`    fix: ${i.suggestion}`);
    }
    console.log(`[check-static] overall=${overall}`);
  }
  if (savedReportPath) {
    // --json 时 stdout 必须保持纯 JSON（单测 JSON.parse），落盘提示走 stderr。
    const msg = `[check-static] saved ${path.relative(projectDir, savedReportPath)}`;
    if (args.json) console.error(msg);
    else console.log(msg);
  }
  process.exitCode = failed ? 1 : 0;
}

main();
