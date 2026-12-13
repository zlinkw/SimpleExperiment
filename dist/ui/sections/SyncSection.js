"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.syncSection = exports.SyncSection = void 0;
/**
 * SyncSection - 运行环境准备板块（目标序第1位）
 * 运行时顺序以 legacy RESOURCE 为准
 */
class SyncSection {
    id = "sync";
    title = "运行环境准备";
    order = 1;
    renderHtml(_state) {
        return `
    <section class="section-card" data-section="sync" data-anchor="sync" data-title="运行环境准备">
      <div class="section-head">
        <div class="section-title">
          <h2>运行环境准备</h2>
        </div>
      </div>
      <div id="syncChainOverview" data-anchor="settings-chain-overview"></div>
      <div id="syncServerOverview" data-anchor="sync-servers"></div>
      <div id="syncCheckStaticReports" data-anchor="sync-check-reports"></div>
      <div class="toolbar" data-anchor="sync-check-actions">
        <button type="button" data-command="runCheckStatic" title="运行静态检查，生成项目接入报告&#10;覆盖实验计划结构、输出接口与路径安全&#10;报告写入 simple_cluster/check_reports/&#10;查看报告：到「诊断与自检」卡片点「打开静态检查报告」">检查项目配置</button>
      </div>
      <div class="toolbar" data-anchor="sync-actions">
        <button type="button" data-command="prepareAgents" title="第 1 步 · 先部署&#10;上传最新版 Agent 到全部服务器并启动&#10;无需隧道在线">部署Agent</button>
        <span class="toolbarSep" aria-hidden="true">→</span>
        <button type="button" data-command="startAllConnections" class="secondary" title="第 1 步 · 连隧道&#10;为所有已启用的 Worker 建立后台 SSH 隧道">启动全部隧道</button>
        <span class="toolbarSep" aria-hidden="true">→</span>
        <button type="button" data-command="uploadProjectToWorkers" data-confirm="true" title="将所选项目文件上传到全部启用的 Worker">上传到 Worker</button>
        <span class="toolbarSep" aria-hidden="true">→</span>
        <button type="button" data-command="testAll" class="secondary" title="第 3 步 · 检测&#10;检测全部服务器隧道、Agent 与调度依赖&#10;失败项会列出原因">检测全部</button>
      </div>
    </section>`;
    }
    renderCss() { return ""; }
    renderScript() {
        return `
function renderSync(state){
  var el=document.querySelector('[data-section="sync"]');
  if(!el) return;
  var box=el.querySelector('#syncCheckStaticReports');
  if(!box) return;
  var reports=state && state.checkStaticReports ? state.checkStaticReports : [];
  var esc=function(s){ return String(s).replace(/[&<>"]/g, function(ch){ return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]; }); };
  var list=[];
  for(var i=0;i<reports.length;i+=1){
    var nm=String(reports[i] || "");
    if(!nm || nm.indexOf("..")>=0 || nm.indexOf("/")>=0) continue;
    list.push('<button type="button" class="mini secondary" data-command="openLastCheckStaticReport" data-report="' + esc(nm) + '" data-file="' + esc("simple_cluster/check_reports/" + nm) + '" title="' + esc("simple_cluster/check_reports/" + nm) + '">' + esc(nm) + '</button>');
  }
  var error=state && state.checkStaticReportsError;
  var notice=error ? '<div class="muted">报告列表读取失败，已有列表可能不是最新：'+esc(error)+'</div>' : '';
  box.innerHTML = list.length ? notice + '<div class="muted" title="检查更新最新报告，保留其他报告">静态检查报告（' + list.length + '）</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">' + list.join("") + '</div>' : notice || '<div class="muted">暂无报告</div>';
}
`;
    }
}
exports.SyncSection = SyncSection;
exports.syncSection = new SyncSection();
exports.default = SyncSection;
