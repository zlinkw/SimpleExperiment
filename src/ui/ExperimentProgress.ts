/** Serialized into the editor webview. Only consumes the selected job and its current, visible log. */
export function createExperimentProgress() {
  type Point = { epoch: number; at: number; measured: boolean; values: Map<string, number> };
  const text = (value: unknown) => String(value ?? "").trim();
  const esc = (s: unknown) => text(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const at = (value: unknown) => {
    const epoch = typeof value === "number" ? value : Date.parse(text(value));
    return Number.isFinite(new Date(epoch).valueOf()) && epoch > 0 ? epoch : 0;
  };
  const number = (value: unknown) => {
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
    return typeof value === "string" && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(value.trim()) ? Number(value) : NaN;
  };
  const pad = (n: number) => String(n).padStart(2, "0");
  const duration = (ms: number) => {
    if (!Number.isFinite(ms) || ms < 0) return "未确认";
    const seconds = Math.floor(ms / 1000);
    return (seconds >= 3600 ? Math.floor(seconds / 3600) + " 小时 " : "")
      + (seconds >= 60 ? Math.floor(seconds / 60) % 60 + " 分 " : "") + seconds % 60 + " 秒";
  };
  function local(time: number, now: number) {
    if (!at(time)) return "未确认";
    const d = new Date(time), today = new Date(now);
    const day = d.toDateString() === today.toDateString() ? "今天" :
      (d.getFullYear() === today.getFullYear() ? "" : d.getFullYear() + " 年 ") + (d.getMonth() + 1) + " 月 " + d.getDate() + " 日";
    return day + " " + [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(":");
  }
  function timeZone(time: number) {
    const minutes = -new Date(time).getTimezoneOffset();
    return "UTC" + (minutes < 0 ? "-" : "+") + pad(Math.floor(Math.abs(minutes) / 60)) + ":" + pad(Math.abs(minutes) % 60);
  }
  const css = `
[data-progress-view]{font-variant-numeric:tabular-nums;overflow-wrap:anywhere;container-type:inline-size;color:var(--ink);font-size:12px;line-height:1.5}
[data-progress-view] .xp-band{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 16px;margin:5px 0}
[data-progress-view] .xp-label{color:var(--muted);font-weight:400}
[data-progress-view] .xp-progress{display:flex;gap:10px;align-items:center;margin:14px 0 10px}
[data-progress-view] .xp-percent{font-size:26px;font-weight:500;line-height:1.3;white-space:nowrap}
[data-progress-view] .xp-progress progress{flex:1;min-width:35px;width:0;height:4px;appearance:none;overflow:hidden;border:none;border-radius:2px;background:var(--line)}
[data-progress-view] progress::-webkit-progress-bar{background:var(--line)}
[data-progress-view] progress::-webkit-progress-value{background:var(--blue);border-radius:2px}
[data-progress-view] .xp-phase{display:flex;flex-wrap:wrap;gap:0 10px;max-width:52%}
[data-progress-view] .xp-time{display:grid;grid-template-columns:1fr 1fr 1.15fr 1.6fr;gap:8px 12px;font-size:13px}
[data-progress-view] .xp-time .xp-label{display:block;font-size:12px;margin-bottom:2px}
[data-progress-view] .xp-time>span:nth-child(n+3){color:var(--blue);font-weight:500}
[data-progress-view] .xp-time[data-idle]>span{color:var(--muted);font-weight:400}
[data-progress-view] [data-progress-chart]{margin:14px 0 11px;padding-top:9px;border-top:1px solid var(--line);color:var(--muted)}
[data-progress-view] .xp-tools{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px}
[data-progress-view] .xp-tools select{background:var(--surface);color:var(--muted);border:none;width:auto;max-width:100%;min-width:0;font:inherit;padding:1px 0;cursor:pointer}
[data-progress-view] .xp-tools select:hover{color:var(--ink)}
[data-progress-view] .xp-tools [data-progress-metric]{color:var(--ink);max-width:45%}
[data-progress-view] .xp-tools .xp-latest{margin-left:auto;color:var(--blue);font-weight:600}
[data-progress-view] .xp-tools .xp-best{color:var(--green)}
[data-progress-view] [data-progress-chart] svg{display:block;width:100%;height:114px;color:var(--blue);margin-top:5px;overflow:visible}
[data-progress-view] .xp-notes{display:flex;align-items:baseline;gap:2px 16px;flex-wrap:wrap;margin:6px 0}
[data-progress-view] .xp-notes details{margin:0;padding:0;border:0;min-width:0}
[data-progress-view] .xp-notes details[open]{flex-basis:100%}
[data-progress-view] .xp-notes summary{padding:1px 0;cursor:pointer;font-size:12px;font-weight:400;color:var(--muted)}
[data-progress-view] .xp-notes summary:hover,[data-progress-view] .xp-notes details[open] summary{color:var(--blue)}
[data-progress-view] .xp-secondary{color:var(--muted);font-size:12px}
@container (max-width:480px){
  [data-progress-view] .xp-time{grid-template-columns:1fr 1.3fr}
  [data-progress-view] .xp-tools [data-progress-metric]{max-width:55%}
}
@container (max-width:275px){
  [data-progress-view] .xp-progress{flex-wrap:wrap;gap:5px 9px}
  [data-progress-view] .xp-phase{flex-basis:100%;max-width:100%}
}`;
  const label = (name: string, value: unknown) => '<span><span class="xp-label">' + name + ' </span>' + esc(value) + '</span>';
  const band = (...parts: string[]) => '<div class="xp-band">' + parts.join("") + '</div>';
  const chosen = { metric: "", directions: new Map<string, string>(), open: new Set<string>() };
  let identity = "", observed = 0, firstSeen = 0, lastState = "", phase = "", total = 0;
  let samples: Point[] = [];
  let sequence = 0;
  const resetSamples = () => { samples = []; total = 0; phase = ""; };
  function clear() {
    identity = ""; observed = 0; firstSeen = 0; lastState = "";
    resetSamples();
    chosen.metric = ""; chosen.directions.clear(); chosen.open.clear();
  }

  // Only explicit epoch records participate. A standalone count, log keyword or process uptime is not a percentage.
  function read(raw: string): any {
    const line = raw.trim();
    if (line.startsWith("{")) {
      try { return JSON.parse(line); } catch { return undefined; }
    }
    const m = line.match(/\bepoch\s*[:=]?\s*\[?(\d+)\s*\/\s*(\d+)\]?/i);
    if (!m) return undefined;
    const step = line.match(/\b(?:step|batch|iter)\s*[:=]?\s*\[?(\d+)\s*\/\s*(\d+)\]?/i);
    if (step && Number(step[1]) !== Number(step[2])) return undefined;
    const fields: any = { epoch: m[1], totalEpochs: m[2], timestamp: line.match(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?/)?.[0] };
    for (const pair of line.matchAll(/\b(train[_/]loss|loss|val[_/][\w.]+|accuracy|acc|dice|iou|auc|f1|mae|rmse)(?:\s*[:=]\s*|\s+)([-+.\deE]+)(%?)(?=$|[\s,;])/gi)) {
      fields[pair[1] + pair[3]] = pair[2];
    }
    return fields;
  }
  function readProgress(row: any, now: number, observationTime: number) {
    const incoming: Point[] = [];
    let stage = "", count = 0, restarted = false;
    function accept(item: any, fallback: number) {
      if (!item || typeof item !== "object") return;
      if (item.completedEpochs == null && (item.epochComplete === false ||
        (item.step != null && item.stepsPerEpoch != null && number(item.step) !== number(item.stepsPerEpoch)))) return;
      for (const key of ["projectId", "workerId", "commandId", "runKey"]) {
        if (item[key] && item[key] !== row[key]) return;
      }
      const rawTime = item.timestamp ?? item.observedAt ?? item.updatedAt;
      const measured = typeof rawTime === "number" || /(?:Z|[+-]\d\d:\d\d)$/i.test(text(rawTime));
      const timestamp = measured ? at(rawTime) : fallback;
      if (timestamp && (timestamp < at(row.startedAt) || timestamp > now)) return;
      const epoch = number(item.completedEpochs ?? item.epoch);
      const target = number(item.totalEpochs ?? item.total_epochs ?? item.epochs ?? row.totalEpochs);
      if (!Number.isSafeInteger(epoch) || epoch < 0 || (target > 0 && epoch > target)) return;
      const next = text(item.stage ?? item.phase ?? row.phase);
      if ((stage && next && stage !== next) || (count && target > 0 && target !== count) ||
          (incoming.length && epoch < incoming[incoming.length - 1].epoch)) {
        incoming.length = 0; stage = ""; count = 0; restarted = true;
      }
      stage = next || stage;
      if (target > 0 && Number.isSafeInteger(target)) count = target;
      const previous = incoming[incoming.length - 1];
      if (!previous || previous.epoch !== epoch) incoming.push({ epoch, at: timestamp, measured, values: new Map() });
      const point = incoming[incoming.length - 1];
      if (!point.at && timestamp) { point.at = timestamp; point.measured = measured; }
      const record = (k: string, v: unknown) => {
        const n = number(v);
        if (Number.isFinite(n)) point.values.set(k, n);
      };
      for (const [name, value] of Object.entries(item)) {
        if (/^(?:train[_/]loss|loss|val[_/][\w.]+|accuracy|acc|dice|iou|auc|f1|mae|rmse)%?$/i.test(name)) record(name, value);
      }
      if (item.metrics && typeof item.metrics === "object" && !Array.isArray(item.metrics)) {
        for (const [name, value] of Object.entries(item.metrics)) record(name, value);
      }
    }
    if (typeof row.logTail === "string") {
      for (const line of row.logTail.split(/\r?\n/)) accept(read(line), at(row.logReadAt));
    }
    const p = row.progress;
    if (p && typeof p === "object") accept(p, observationTime);
    else if (row.epoch != null) accept(row, observationTime);
    else if (typeof p === "string") accept(read(p), observationTime);
    return { incoming, stage, count, restarted };
  }
  const queryUnavailable = (row: any) => Boolean(row.statusQueryError || row.verificationQueryError
    || row.workerTelemetryWarning || row.observationErrors?.length || row.disconnected);
  const fraction = (epoch: number, count: number) => Math.floor(epoch * 100 / count);
  function percent(row: any): number | undefined {
    if (row?.status === "completed" && row.verifiedCompletionValid === true && !row.unavailable && !row.outputRetiredAt) return 100;
    if (row?.status !== "running" || !row.projectId || !row.workerId || !(row.commandId || row.runKey)
        || queryUnavailable(row)) return undefined;
    const time = at(row.lastObservedAt ?? row.observedAt);
    const { incoming, count } = readProgress(row, Math.max(time, at(row.logReadAt)) || Infinity, time);
    const last = incoming[incoming.length - 1];
    return last && count && last.epoch <= count ? fraction(last.epoch, count) : undefined;
  }
  function observe(row: any, live: boolean, now: number) {
    const { incoming, stage, count, restarted } = readProgress(row, now, observed);
    const latest = incoming[incoming.length - 1], last = samples[samples.length - 1];
    if (!latest || !live) return;
    if (last?.at && latest.at && latest.at < last.at) return;
    if ((stage && phase && stage !== phase) || (count && total && total !== count) ||
        (last && latest.epoch < last.epoch) || (restarted && last && latest.measured && latest.at > last.at &&
            !incoming.some(p => p.epoch === last.epoch && (p.at === last.at || !last.measured)))) {
      resetSamples();
    }
    phase = stage || phase; total = count || total;
    for (const point of incoming) {
      const prev = samples[samples.length - 1];
      if (!prev || point.epoch > prev.epoch) samples.push(point);
      else if (point.epoch === prev.epoch) {
        if (!prev.at) { prev.at = point.at; prev.measured = point.measured; }
        for (const [key, v] of point.values) prev.values.set(key, v);
      }
    }
  }

  function planSummary(state: any, row: any) {
    const plans = Array.isArray(state.distributedPlans) ? state.distributedPlans : [];
    const plan = plans.find((p: any) => p && p.id && p.id === row.planId && p.projectId === row.projectId);
    if (!Array.isArray(plan?.jobs)) return "";
    const counts = [0, 0, 0, 0, 0];
    for (const j of plan.jobs) {
      if (j?.status === "completed" && j.verifiedCompletionValid === true && !j.unavailable && !j.outputRetiredAt) counts[0]++;
      else if (j?.status === "running") counts[1]++;
      else if (j?.status === "queued") counts[2]++;
      else if (j?.status === "pending" && !j.unavailable && !j.blockReason && !j.outputIsolationBlocked) counts[3]++;
      else counts[4]++;
    }
    const size = Math.max(plan.jobs.length, number(plan.fullPlanJobCount) || number(plan.planJobCount) || 0);
    counts[4] += size - plan.jobs.length;
    return band(label("PLAN 完成", counts[0] + " / " + size), label("运行", counts[1]), label("排队", counts[2]),
      label("未派发", counts[3]), label("需处理或核对", counts[4]));
  }

  function metrics() {
    const names = new Set<string>();
    for (const point of samples) for (const key of point.values.keys()) names.add(key);
    if (!names.size) return "尚无带轮次的指标采样";
    if (!names.has(chosen.metric)) chosen.metric = Array.from(names).find(n => /^(?:train[_/])?loss$/i.test(n)) || Array.from(names)[0];
    const key = chosen.metric, direction = chosen.directions.get(key) || "";
    const options = Array.from(names).map(name => '<option value="' + esc(name) + '"' + (name === key ? ' selected' : '')
      + '>' + (/^loss$/i.test(name) ? "训练损失" : esc(name)) + '</option>').join("");
    const chart = samples.filter(p => p.values.has(key)).map(p => ({ x: p.epoch, y: p.values.get(key)! }));
    const latest = chart[chart.length - 1];
    const best = chart.reduce((a, b) => (direction === "min" ? a.y <= b.y : a.y >= b.y) ? a : b);
    const { low, high } = chart.reduce((a,p) => ({ low: Math.min(a.low, p.y), high: Math.max(a.high, p.y) }), {low: Infinity, high: -Infinity});
    const dots = chart.map((p, i) => {
      const x = chart.length === 1 ? 160 : 6 + 308 * (p.x - chart[0].x) / (latest.x - chart[0].x);
      const y = high === low ? 42 : 78 - (p.y - low) / (high - low) * 72;
      return { x, y, line: i && p.x === chart[i - 1].x + 1 ? "L" : "M", title: "第 " + p.x + " 轮 · " + p.y };
    });
    const sampleValue = (name: string, p: { x: number; y: number }) => {
      const shown = String(p.y).length > 8 && !Number.isInteger(p.y) ? Number(p.y.toPrecision(5)) : p.y;
      return '<span title="' + p.y + '">' + label(name, shown + " · 第 " + p.x + " 轮") + '</span>';
    };
    const line = dots.map(d => d.line + d.x + ' ' + d.y).join(' ');
    const fills: string[] = [];
    let start = 0;
    for (let i = 0; i < dots.length; ++i) {
      if (dots[i].line === "M") start = i;
      if (start < i && dots[i + 1]?.line !== "L") {
        fills.push(dots.slice(start, i + 1).map(d => d.line + d.x + ' ' + d.y).join(' ') + 'V83H' + dots[start].x + 'Z');
      }
    }
    return '<div class="xp-tools"><select data-progress-metric aria-label="指标" title="指标">' + options + '</select>'
      + '<select data-progress-direction aria-label="优化方向" title="优化方向"><option value="">优化方向</option><option value="min"' + (direction === "min" ? " selected" : "")
      + '>越低越好</option><option value="max"' + (direction === "max" ? " selected" : "") + '>越高越好</option></select>'
      + (direction ? '<span class="xp-best">' + sampleValue("采样最佳", best) + '</span>' : "")
      + '<span class="xp-latest">' + sampleValue("最近", latest) + '</span></div>'
      + '<svg role="img" aria-label="' + esc(key) + ' · ' + dots.length + ' 个采样" viewBox="0 0 320 84" preserveAspectRatio="none">'
      + '<path d="M0 13H320 M0 42H320 M0 71H320" stroke="var(--line)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>'
      + (fills.length ? '<path d="' + fills.join(" ") + '" fill="currentColor" opacity=".08"/>' : '')
      + '<path d="' + line + '" stroke="currentColor" stroke-width="1.7" fill="none" vector-effect="non-scaling-stroke"/>'
      + dots.map((d,i) => '<circle cx="' + d.x + '" cy="' + d.y + '" r=".5" stroke="currentColor" stroke-width="' +
        (i === dots.length - 1 || d.line === "M" && dots[i + 1]?.line !== "L" ? 4 : 1) +
        '" vector-effect="non-scaling-stroke" fill="currentColor"><title>' + d.title + '</title></circle>').join("") + '</svg>';
  }
  function details(name: string, content: string) {
    return '<details data-progress-detail="' + name + '"' + (chosen.open.has(name) ? ' open' : '') + '><summary>' + name + '</summary>' + content + '</details>';
  }
  function estimate(now: number, fresh: boolean, elapsed: string) {
    const last = samples[samples.length - 1];
    const speeds: number[] = [];
    // Only use the latest consecutive completed intervals. Gaps do not become synthetic measurements.
    for (let i = samples.length - 1; i > 0 && speeds.length < 5; i--) {
      const a = samples[i - 1], b = samples[i];
      if (!a.at || a.at >= b.at || b.epoch !== a.epoch + 1 || a.measured !== b.measured) break;
      speeds.push(b.at - a.at);
    }
    const start = samples[samples.length - 1 - speeds.length];
    const average = speeds.reduce((sum, n) => sum + n, 0) / speeds.length;
    const left = total - last?.epoch;
    const end = last?.at + left * average;
    const low = last?.at + left * Math.min(...speeds), high = last?.at + left * Math.max(...speeds);
    const available = fresh && speeds.length && left > 0 && now < last.at + Math.max(...speeds) * 2 && end > now && at(end);
    const slow = speeds.length > 0 && left > 0 && now >= last.at + Math.max(...speeds) * 2;
    const placeholder = !fresh || slow ? "暂停估算" : "估算中";
    const reason = !fresh ? "观测待更新" : !last ? "等待轮次" : !total ? "未上报总轮次" :
      left <= 0 ? "已到目标轮次，等待执行和产物核实" : !last.at ? "缺少轮次时间和读取时间" :
      !speeds.length ? "等待同一时间来源的连续轮次" : slow ? "未见新轮次，已超过近期最长单轮耗时的两倍" :
      !available ? "原预计时间已过，等待新轮次" : "";
    return {
      times: '<div class="xp-time"' + (fresh ? '' : ' data-idle') + '>' + elapsed
        + label("每轮平均", speeds.length ? duration(average) : "采样中")
        + label("预计剩余", available ? duration(end - now) : placeholder)
        + label("预计结束", available ? local(end, now) : placeholder) + '</div>'
        + (available && low < high && low > now ? band(label("结束区间", local(low, now) + " 至 " + local(high, now))) : ""),
      detail: details("估算依据", band(label("口径", "本机时间 " + timeZone(available ? end : now) + " · 当前阶段连续完整轮次"),
        last?.at ? label("时间来源", last.measured ? "带时区的轮次时间" : "本机首次观察到该轮次的时间") : "",
        reason ? label("说明", reason) : "",
        label("取样", speeds.length ? "第 " + start.epoch + " 至 " + last.epoch + " 轮 · " + speeds.length + " 个区间" : "等待连续轮次和时间戳"),
        label("进度更新", local(last?.at, now)), label("范围", "最近最多 5 轮的最短至最长耗时")))
    };
  }

  function render(state: any, row: any, now = Date.now()): string {
    sequence++;
    if (!row || !state) { clear(); return ""; }
    const project = text(row.projectId || state.workspace?.root || state.workspace?.hostPath);
    const id = row.workerId && project && (row.commandId || row.runKey) ?
      JSON.stringify([project, state.workspace?.root, state.planMatrixProjectGeneration, state.projectGeneration,
        row.planId, row.workflowId, row.outputDir, row.index,
        row.workerId, row.commandId, row.runKey, row.attempt, row.startedAt]) : "";
    if (!id || id !== identity) { clear(); identity = id; }
    const running = row.status === "running", waiting = row.status === "queued";
    const queryFailed = queryUnavailable(row);
    const timestamp = at(row.lastObservedAt ?? row.observedAt);
    if (!queryFailed && timestamp <= now) observed = Math.max(observed, timestamp);
    const stale = queryFailed || !observed || (now - observed > 30000 && (running || waiting || row.status === "unknown"));
    if (lastState !== row.status) {
      firstSeen = 0;
      if (running || waiting) resetSamples();
      lastState = row.status;
    }
    if (!firstSeen && !stale) firstSeen = observed;
    const clock = stale ? observed : now;
    const started = at(row.startedAt);
    const start = started <= clock ? started : 0, finished = at(row.finishedAt);
    const verified = row.verifiedCompletionValid ? at(row.verifiedCompletion?.verifiedAt) : 0;
    const synced = row.latestArtifactSync?.state === "synced" ? at(row.latestArtifactSync.checkedAt) : 0;
    const diff = (b: number, a: number) => b && a && b >= a ? duration(b - a) : "未确认";
    let body = "", notes = "", query = "";
    if (running || waiting || row.status === "unknown" || observed || queryFailed) {
      query = band(label("最近成功查询", local(observed, now)), queryFailed ? "<strong>查询失败 · 旧值</strong>" : stale ? "<strong>观测待更新</strong>" : "");
      if (stale) body += query;
    }
    if (waiting || row.status === "pending") {
      const queued = at(row.queuedAt), since = queued || at(row.dispatchAcknowledgedAt) || firstSeen;
      body += band(waiting ? label(queued ? "排队已等待" : "排队至少已等", diff(clock, since)) : "尚未派发",
        label("排队原因", row.blockReason || row.gpuMemoryWaitReason || "未确认"));
    } else {
      observe(row, !!id && !queryFailed, now);
      const last = samples[samples.length - 1];
      if (running) {
        const meter = last && total ? '<span class="xp-percent">' + fraction(last.epoch, total) + '%</span>'
          + '<progress aria-label="当前阶段进度" value="' + last.epoch + '" max="' + total + '"></progress>' : "";
        body += '<div class="xp-progress">' + meter + '<div class="xp-phase">' + label("阶段", phase || row.phase || "运行中")
          + label("轮次", last ? last.epoch + (total ? " / " + total : "") : "未上报") + '</div></div>';
        const eta = estimate(now, !stale, label(start ? "已运行" : "至少已运行", diff(clock, start || firstSeen)));
        body += eta.times;
        notes += eta.detail + details("进度观测", queryFailed ? "本轮查询失败，无法判断进度是否变化" :
          stale ? "观测待更新，暂停计时" : last?.at ? label("未见新轮次", duration(now - last.at)) : "暂无带时间的进度");
      }
      notes += details("运行时间与收尾", band(label("启动", local(start, now)), label("执行结束", local(finished, now)),
        label("产物核实", local(verified, now)), label("同步核实", local(synced, now)))
        + band(label("运行耗时", diff(finished, start)), label("结束至核实", diff(verified, finished)), label("核实至同步确认", diff(synced, verified))));
      body += '<div data-progress-chart role="group" aria-label="指标曲线">' + metrics() + '</div>';
    }
    return '<section data-progress-view="' + sequence + '">' + body
      + (notes ? '<div class="xp-notes">' + notes + '</div>' : '')
      + '<div class="xp-secondary">' + (stale ? '' : query) + planSummary(state, row) + '</div></section>';
  }
  function mount(root: ParentNode = document) {
    const mounted = sequence;
    const view = root.querySelector<HTMLElement>('[data-progress-view="' + mounted + '"]');
    if (!view) return;
    view.querySelectorAll<HTMLDetailsElement>("details[data-progress-detail]").forEach(detail => {
      detail.ontoggle = () => {
        if (mounted !== sequence) return;
        const key = detail.dataset.progressDetail!;
        if (detail.open) chosen.open.add(key); else chosen.open.delete(key);
      };
    });
    const chart = view.querySelector<HTMLElement>("[data-progress-chart]");
    if (chart) chart.onchange = event => {
      if (mounted !== sequence) return;
      const select = event.target as HTMLSelectElement;
      if (select.hasAttribute("data-progress-metric")) chosen.metric = select.value;
      else if (select.hasAttribute("data-progress-direction")) chosen.directions.set(chosen.metric, select.value);
      else return;
      chart.innerHTML = metrics();
      chart.querySelector<HTMLElement>(select.hasAttribute("data-progress-metric") ? "[data-progress-metric]" : "[data-progress-direction]")?.focus();
    };
  }
  return { render, mount, css, percent };
}
