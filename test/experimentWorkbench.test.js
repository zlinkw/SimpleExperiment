"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { renderExperimentWorkbench } = require("../dist/ui/ExperimentWorkbench.js");

test("generated editor scripts parse after template expansion and match the webview nonce", () => {
    const html = renderExperimentWorkbench();
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    const policy = /script-src 'nonce-([^']+)'/.exec(html);
    assert.ok(policy, "missing webview script policy");
    assert.ok(scripts.length, "missing editor script");
    for (const [, attrs, source] of scripts) {
        assert.equal(/\bnonce="([^"]+)"/.exec(attrs)?.[1], policy[1]);
        assert.doesNotMatch(attrs, /\bsrc\s*=/i);
        new vm.Script(source, { filename: "ExperimentWorkbench.inline.js" });
    }
    assert.ok(scripts.some(([, , source]) => /\bworkbenchReady\b/.test(source)));
});

test("the workbench exposes unique controls across the task, resource and Codex views", () => {
    const html = renderExperimentWorkbench().replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
    const ids = new Set();
    for (const [, id] of html.matchAll(/\sid="([^"]+)"/g)) {
        assert.ok(!ids.has(id), "duplicate id " + id);
        ids.add(id);
    }
    for (const id of ["backList", "tabTask", "tabGpu", "tabTransfer", "tabMcp", "queue", "status", "worker",
        "taskName", "share", "logOpen", "logShare", "search", "logBody", "gpu", "sftp", "plans"]) {
        assert.ok(ids.has(id), "missing control " + id);
    }
    for (const action of ["check", "transfer", "retry", "stop"]) assert.ok(html.includes('data-action="' + action + '"'), action);
    assert.match(html, /\sdata-experiment-codex\b/);
});

test("the workbench and the existing panel both remain reachable from VS Code activation", () => {
    const manifest = require("../package.json");
    const source = fs.readFileSync(path.join(__dirname, "../src/extension/legacy.ts"), "utf8");
    const activate = /export function activate\([^)]*\)\s*\{([\s\S]*?)export function deactivate\(/.exec(source)?.[1];
    assert.ok(activate, "missing extension activation");
    for (const command of ["simpleExperiment.openPanel", "simpleExperiment.openWorkbench"]) {
        assert.ok(manifest.activationEvents.includes("onCommand:" + command), command);
        assert.equal(manifest.contributes.commands.filter(item => item.command === command).length, 1);
        assert.ok(activate.includes('registerCommand("' + command + '"'), command);
    }
    assert.ok(manifest.contributes.menus["view/title"].some(item =>
        item.command === "simpleExperiment.openWorkbench" && item.when === "view == simpleExperiment.panel"));
    assert.match(activate, /provider\.experimentEditor\s*=\s*new ExperimentEditor\(/);
    assert.match(activate, /context\.subscriptions\.push\(provider\.experimentEditor\)/);
    assert.match(activate, /registerCommand\("simpleExperiment\.openWorkbench",\s*\(\)\s*=>\s*provider\??\.experimentEditor\.open\(\)/);
});
