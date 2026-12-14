const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { readSource } = require("../_helpers/sourceReader");

const panel = readSource("src/ui/PanelHtml.ts");

test("retry lives on the visible startup card and is hidden again after delivery", () => {
  const card = panel.slice(panel.indexOf('id="panelBootstrapStatus"'), panel.indexOf('<div class="app-shell">'));
  assert.equal(panel.split('id="initialStateRetry"').length - 1, 1);
  assert.match(card, /class="panelBootstrapActions"[^>]*>\s*<button id="initialStateRetry"[^>]* hidden>重新读取<\/button>/);
  assert.match(panel, /el\("initialStateRetry"\)\.addEventListener\("click", requestInitialPanelState\)/);
  assert.match(panel, /function completeInitialPanelState\(\)[\s\S]*?el\("initialStateRetry"\)\.hidden = true/);
});

test("panel distinguishes initial loading from a loaded empty operation list", () => {
  assert.match(panel, /id="initialStateNotice"[\s\S]{0,240}正在读取本地面板状态/);
  assert.match(panel, /function requestInitialPanelState\(\)[\s\S]{0,700}command: "webviewReady"/);
  assert.match(panel, /尚未收到本地面板状态。[\s\S]{0,180}retry\.hidden = false/);
  assert.match(panel, /if \(latestStateMessage\) \{[\s\S]{0,1600}completeInitialPanelState\(\)/);
  assert.match(panel, /function completeInitialPanelState\(\)[\s\S]{0,320}notice\.hidden = true/);
  assert.match(panel, /'<div class="empty-state">尚无操作记录。<\/div>'/);
});
