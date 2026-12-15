"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { createExperimentProgress } = require("../dist/ui/ExperimentProgress");
const now = new Date(2026, 11, 15, 23, 59, 30).valueOf();
const stamp = (seconds = 0) => new Date(now + seconds * 1000).toISOString();
const row = { projectId: "atlas", planId: "plan", index: 0, workerId: "a", commandId: "cmd",
  runKey: "key", status: "running", lastObservedAt: stamp(), startedAt: stamp(-200) };
const point = (epoch, seconds, loss, extra = {}) => JSON.stringify({
  stage: "训练", epoch, total_epochs: 10, timestamp: stamp(seconds), loss, ...extra
});
const logTail = [point(1, -30, 3), point(2, -20, 1), point(3, 0, 2)].join("\n");
const plain = html => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const fresh = () => vm.runInNewContext("(" + createExperimentProgress.toString() + ")()");

test("queue percentages reuse only the supplied execution's completed epochs and verified finish", () => {
  const app = fresh();
  app.render({}, { ...row, logTail }, now);
  assert.equal(app.percent({ ...row, logTail }), 30);
  assert.equal(app.percent({ ...row, progress: { completedEpochs: 0, totalEpochs: 4 } }), 0);
  assert.equal(app.percent({ ...row, progress: { completedEpochs: 2, totalEpochs: 3 } }), 66);
  assert.equal(app.percent({ ...row, progress: "epoch 3/6 step 1/3" }), undefined);
  assert.equal(app.percent({ ...row, epoch: 2 }), undefined);
  assert.equal(app.percent({ ...row, logTail: point(3, 0, 1, { workerId: "b" }) }), undefined);
  assert.equal(app.percent({ ...row, logTail, statusQueryError: "offline" }), undefined);
  assert.equal(app.percent({ ...row, logTail, status: "queued" }), undefined);
  assert.equal(app.percent({ ...row, status: "completed", verifiedCompletionValid: false }), undefined);
  assert.equal(app.percent({ ...row, status: "completed", verifiedCompletionValid: true }), 100);
  assert.equal(app.percent({ ...row, commandId: "new" }), undefined);
  assert.match(plain(app.render({}, row, now)), /轮次 3 \/ 10/);
});

test("metric labels shorten long decimals while titles and best selection retain the actual samples", () => {
  const app = fresh(), chart = { querySelector: () => null };
  const raw = [point(1, -10, 0.12345671), point(2, 0, 0.12345672)].join("\n");
  const html = app.render({}, { ...row, logTail: raw }, now);
  assert.match(html, /value="loss" selected>训练损失/);
  assert.match(html, /class="xp-latest"><span title="0.12345672"/);
  assert.match(plain(html), /最近 0.12346 · 第 2 轮/);
  app.mount({ querySelector: () => ({ querySelectorAll: () => [], querySelector: () => chart }) });
  chart.onchange({ target: { value: "min", hasAttribute: name => name === "data-progress-direction" } });
  assert.match(chart.innerHTML, /class="xp-best"><span title="0.12345671"/);
  assert.match(plain(chart.innerHTML), /采样最佳 0.12346 · 第 1 轮/);
  assert.match(chart.innerHTML, /<title>第 2 轮 · 0.12345672<\/title>/);
});

test("serialized editor estimates from consecutive completed intervals, in local time over midnight", () => {
  const app = fresh();
  const html = app.render({}, { ...row, logTail }, now);
  const display = plain(html);
  assert.match(html, /30%<\/span><progress aria-label="当前阶段进度" value="3" max="10"/);
  assert.ok(html.indexOf("data-progress-chart") > 0 && html.indexOf("data-progress-chart") < html.indexOf("<details"));
  assert.match(html, /preserveAspectRatio="none"/);
  assert.match(html, /fill="currentColor" opacity="\.08"/);
  assert.match(display, /阶段 训练 轮次 3 \/ 10 已运行 3 分 20 秒/);
  assert.match(display, /每轮平均 15 秒 预计剩余 1 分 45 秒 预计结束 12 月 16 日 00:01:15/);
  assert.match(display, /结束区间 12 月 16 日 00:00:40 至 12 月 16 日 00:01:50/);
  assert.match(display, /最近 2 · 第 3 轮/);
  assert.doesNotMatch(display, /采样最佳|预计开跑|PLAN 预计结束/);
});

test("ignores foreign observations, malformed text and missing samples without bridging gaps", () => {
  const mixed = ["{broken", point(1, -30, 3), point(2, -20, 1, { workerId: "b" }),
    point(2, -10, 1, { commandId: "other" }), point(3, 0, 2)].join("\n");
  const html = fresh().render({}, { ...row, logTail: mixed }, now);
  assert.match(html, /2 个采样/);
  assert.doesNotMatch(html, /<path d="[^"]*L/);
  assert.doesNotMatch(html, /opacity="\.08"/);
  assert.match(plain(html), /预计剩余 估算中/);
  const bare = fresh().render({}, { ...row, progress: "68" }, now);
  assert.doesNotMatch(bare, /<progress /);
});

test("estimate disclosure stays open for refreshes and old toggles cannot affect another run", () => {
  const app = fresh();
  const detail = { dataset: { progressDetail: "估算依据" }, open: true };
  app.render({}, { ...row, logTail }, now);
  app.mount({ querySelector: () => ({
    querySelectorAll: () => [detail], querySelector: () => null,
  }) });
  detail.ontoggle();
  const expanded = /data-progress-detail="估算依据" open/;
  assert.match(app.render({}, { ...row, logTail }, now), expanded);
  const moved = { ...row, workerId: "b", logTail };
  assert.doesNotMatch(app.render({}, moved, now), expanded);
  detail.ontoggle();
  assert.doesNotMatch(app.render({}, moved, now), expanded);
});

test("moving between contexts cannot reuse rates, samples or times of a previous run", () => {
  for (const change of [{ projectId: "x" }, { workerId: "other" }, { commandId: "new" }, { runKey: "new" },
    { index: 5 }, { planId: "new" }, { startedAt: stamp(-5) }]) {
    const app = fresh();
    app.render({}, { ...row, logTail }, now);
    const html = app.render({}, { ...row, ...change, logTail: point(4, 1, 3) }, now + 1000);
    assert.match(html, /1 个采样/);
    assert.match(plain(html), /每轮平均 采样中/);
  }
});

test("incomplete steps do not become full epochs in text or structured logs", () => {
  const lines = [stamp(-25) + " epoch 1/10 loss=0.512",
    stamp(-23) + " epoch 2/10 step 7/100 loss=0.418",
    stamp(-5) + " epoch 2/10 step 100/100 loss:0.375",
    point(3, 0, 0.1, { epochComplete: false })];
  const display = plain(fresh().render({}, { ...row, logTail: lines.join("\n") }, now));
  assert.match(display, /轮次 2 \/ 10/);
  assert.match(display, /每轮平均 20 秒/);
  assert.match(display, /最近 0.375 · 第 2 轮/);
});

test("stage changes, epoch resets and interrupted runs restart sampling", () => {
  for (const change of [{ logTail: point(4, 1, 3, { stage: "验证" }) }, { logTail: point(1, 1, 3) },
    { logTail: point(4, 1, 3, { total_epochs: 20 }) }]) {
    const app = fresh();
    app.render({}, { ...row, logTail }, now);
    assert.match(plain(app.render({}, { ...row, ...change }, now + 1000)), /预计剩余 估算中/);
  }
});

test("query errors retain the prior observation, stale observations freeze time, unchanged values preserve their timestamp", () => {
  const app = fresh();
  app.render({}, { ...row, logTail }, now);
  const offline = plain(app.render({}, { ...row, statusQueryError: "offline", lastObservedAt: stamp(8) }, now + 8000));
  assert.match(offline, /最近成功查询 今天 23:59:30 查询失败 · 旧值/);
  assert.match(offline, /已运行 3 分 20 秒/);
  assert.match(offline, /预计剩余 暂停估算/);
  assert.match(offline, /无法判断进度是否变化/);
  const old = plain(app.render({}, row, now + 40000));
  assert.match(old, /观测待更新/);
  const back = plain(app.render({}, { ...row, lastObservedAt: stamp(45), logTail: point(3, 45, 2) }, now + 45000));
  assert.match(back, /未见新轮次 45 秒/);
  assert.doesNotMatch(back, /查询失败/);
});

test("command queue timing is independent of PLAN submission and completed jobs", () => {
  const plan = { id: "plan", projectId: "atlas", enqueuedAt: stamp(-3600), fullPlanJobCount: 6,
    jobs: ["queued", "running", "completed", "pending", "failed"].map(status => ({status, verifiedCompletionValid: status === "completed"})) };
  const state = { distributedPlans: [plan] };
  const queued = { ...row, status: "queued", dispatchAcknowledgedAt: stamp(-90), blockReason: "<gpu>" };
  const html = fresh().render(state, queued, now);
  assert.match(plain(html), /PLAN 完成 1 \/ 6 运行 1 排队 1 未派发 1 需处理或核对 2/);
  assert.match(plain(html), /排队至少已等 1 分 30 秒/);
  assert.match(html, /&lt;gpu&gt;/);
  assert.doesNotMatch(html, /<gpu>|预计结束|已运行/);
  assert.match(plain(fresh().render(state, { ...queued, queuedAt: stamp(-105) }, now)), /排队已等待 1 分 45 秒/);
  assert.doesNotMatch(fresh().render(state, { ...queued, projectId: "other" }, now), /PLAN 完成/);
  plan.jobs[2].verifiedCompletionValid = false;
  assert.match(plain(fresh().render(state, queued, now)), /PLAN 完成 0 \/ 6/);
});

test("repeated reads of the same untimed log window preserve the earliest local observation", () => {
  const app = fresh();
  const read = (seconds, epoch) => plain(app.render({}, { ...row, startedAt: undefined,
    logReadAt: stamp(seconds), lastObservedAt: stamp(seconds),
    logTail: "epoch 9/10 loss=1\n2026-12-15 10:00:00 epoch 1/10 loss=2\nepoch " + epoch + "/10 loss=3"
  }, now + seconds * 1000));
  const first = read(0, 1);
  assert.match(first, /至少已运行 0 秒/);
  assert.match(first, /本机时间 UTC[+-]\d\d:\d\d/);
  assert.match(first, /本机首次观察到该轮次/);
  assert.match(first, /预计剩余 估算中/);
  assert.match(read(15, 1), /未见新轮次 15 秒/);
  const next = read(25, 2);
  assert.match(next, /至少已运行 25 秒 每轮平均 25 秒/);
  assert.match(next, /预计剩余 3 分 20 秒/);
  const slow = read(80, 2);
  assert.match(slow, /未见新轮次 55 秒/);
  assert.match(slow, /预计剩余 暂停估算/);
});

test("time sources do not mix and new project generations cannot inherit charts", () => {
  const app = fresh(), project = { projectGeneration: 1 };
  app.render(project, { ...row, logTail: point(1, -10, 3) }, now);
  const next = plain(app.render(project, { ...row, logTail: "epoch 2/10 loss=2", logReadAt: stamp() }, now));
  assert.match(next, /每轮平均 采样中/);
  assert.match(next, /等待同一时间来源/);
  const updated = app.render(project, { ...row, logTail: "epoch 3/10 loss=1", logReadAt: stamp(10) }, now + 10000);
  assert.match(plain(updated), /每轮平均 10 秒/);
  assert.match(updated, /3 个采样/);
  const switched = app.render({ projectGeneration: 2 }, row, now + 10000);
  assert.doesNotMatch(switched, /<svg|3 个采样/);
  assert.match(plain(switched), /等待轮次/);
});

test("finish, verification and sync use their own receipts, ignoring invalid completion proof", () => {
  const complete = { ...row, status: "completed", finishedAt: stamp(-80), verifiedCompletionValid: true,
    verifiedCompletion: { verifiedAt: stamp(-70) }, latestArtifactSync: { state: "synced", checkedAt: stamp(-10) } };
  assert.match(plain(fresh().render({}, complete, now)), /运行耗时 2 分 0 秒 结束至核实 10 秒 核实至同步确认 1 分 0 秒/);
  const invalid = plain(fresh().render({}, { ...complete, verifiedCompletionValid: false }, now));
  assert.match(invalid, /产物核实 未确认/);
  assert.doesNotMatch(invalid, /预计结束/);
});

test("metric direction is explicit, per indicator and isolated from late events on a replaced view", () => {
  const app = fresh(), chart = {querySelector: () => null};
  const root = {querySelector: () => ({querySelectorAll: () => [], querySelector: () => chart})};
  const select = (attribute, value) => chart.onchange({target: {value, hasAttribute: name => name === attribute}});
  const raw = [point(1, -10, 2, { metrics: { dice: 0.8, "<img>": 1 } }), point(2, 0, 1, { metrics: {dice: 0.9} })].join("\n");
  const html = app.render({}, { ...row, logTail: raw }, now);
  assert.match(html, /&lt;img&gt;/);
  assert.doesNotMatch(html, /<img>|采样最佳/);
  app.mount(root);
  select("data-progress-direction", "min");
  assert.match(plain(chart.innerHTML), /采样最佳 1 · 第 2 轮/);
  select("data-progress-metric", "dice");
  assert.doesNotMatch(chart.innerHTML, /采样最佳/);
  select("data-progress-direction", "max");
  assert.match(plain(chart.innerHTML), /采样最佳 0.9 · 第 2 轮/);
  app.render({}, { ...row, workerId: "b", logTail: raw }, now);
  select("data-progress-direction", "max");
  assert.doesNotMatch(app.render({}, { ...row, workerId: "b", logTail: raw }, now), /采样最佳/);
});
