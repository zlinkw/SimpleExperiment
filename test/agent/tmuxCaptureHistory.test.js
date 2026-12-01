const assert = require("node:assert/strict");
const test = require("node:test");
const { readSource, readBuiltAgentRuntime } = require("../_helpers/sourceReader");

test("tmux capture returns unmodified scrollback instead of only the visible viewport", () => {
  const source = readSource("src/clusterAgentRuntime.ts");
  const route = source.slice(source.indexOf('if route == "/api/tmux/capture"'), source.indexOf('if route == "/api/tmux/list"'));
  assert.match(route, /requested_lines == "all"/);
  assert.match(route, /start_line = "-"/);
  assert.match(route, /"capture-pane", "-p", "-S", start_line/);
  assert.doesNotMatch(route, /"-J"/);
  assert.match(route, /"text": text/);
  assert.doesNotMatch(route, /_tmux_focus_diagnostic_text/);
});

test("extension forwards the Agent capture without filtering or truncating it", () => {
  const source = readSource("src/extension.ts");
  const block = source.slice(source.indexOf("async fetchTmuxCaptureFromUi("), source.indexOf("async fetchTmuxListFromUi("));
  assert.match(block, /const text = String\(result\?\.text \|\| result\?\.output \|\| ""\);/);
  assert.match(block, /lines=all/g);
  assert.doesNotMatch(block, /rawText\.slice|focus:/);
});

test("capture host forwards native IDs and explicit names with their Worker receipt", async () => {
  const vm = require("node:vm"), ts = require("typescript");
  const source = readSource("src/extension.ts");
  const ast = ts.createSourceFile("extension.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let method;
  const visit = node => { if (ts.isMethodDeclaration(node) && node.name?.getText(ast) === "fetchTmuxCaptureRound") method = node; else ts.forEachChild(node, visit); };
  visit(ast); assert.ok(method);
  const js = ts.transpileModule(`class Host { ${method.getText(ast)} }; module.exports = Host;`, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const box = { module: { exports: {} }, exports: {}, Date }; vm.runInNewContext(js, box);
  const host = new box.module.exports(), calls = [], posted = [];
  host.tmuxWorkerId = message => message.workerId;
  host.client = { clients: new Map([["worker-a", { requestJson: async url => { calls.push(url); return { ok: true, text: "output" }; } }]]) };
  host.view = { webview: { postMessage: payload => posted.push(payload) } };
  for (const target of ["@42", "%19", "named:3"]) {
    const result = await host.fetchTmuxCaptureRound({ workerId: "worker-a", window: target }, {});
    assert.equal(result.workerId, "worker-a"); assert.equal(result.window, target); assert.equal(result.text, "output");
    assert.ok(calls.at(-1).includes("window=" + encodeURIComponent(target)));
    assert.equal(posted.at(-1).window, target);
  }
});

test("tmux inventory binds panes and task metadata to native window IDs after slot reuse", () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const { spawnSync } = require("node:child_process");
  const source = readBuiltAgentRuntime();
  const start = source.indexOf("                        # list windows for this session");
  const end = source.indexOf("                        owned_scheduler =", start);
  assert.ok(start >= 0 && end > start);
  const fragment = source.slice(start, end).split(/\r?\n/).filter((line, i, lines) => i < lines.length - 1 || line).map(line => "    " + line.slice(24)).join("\n");
  const script = `import re\nimport subprocess\nfrom types import SimpleNamespace\n\ncalls = []\ndef fake_run(args, **kwargs):\n    calls.append(args)\n    if args[1] == 'list-windows':\n        return SimpleNamespace(returncode=0, stdout='2|task|1|1|@42\\n3|bad|0|1|invalid\\n', stderr='')\n    if args[1] == 'list-panes':\n        # The old session:2 slot now names a different window.\n        pane = '%19' if args[3] == '@42' else '%99'\n        return SimpleNamespace(returncode=0, stdout='1|1|python|80|24|' + pane + '|task\\n', stderr='')\n    raise AssertionError(args)\nsubprocess.run = fake_run\n\ndef inventory():\n    sess_name = 'session'\n    list_errors = []\n    tasks_by_pane = {'%19': {'commandId': 'command-original'}}\n${fragment}\n    return windows, list_errors\n\nwindows, errors = inventory()\nassert len(windows) == 1 and windows[0]['windowId'] == '@42'\nassert windows[0]['panes'][0]['id'] == '%19'\nassert windows[0]['task']['commandId'] == 'command-original'\nassert errors == ['session: invalid window identity']\nassert [call[3] for call in calls if call[1] == 'list-panes'] == ['@42']\n`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g005-b22-agent-"));
  const file = path.join(dir, "inventory.py");
  fs.writeFileSync(file, script, "utf8");
  const result = spawnSync("python", ["-B", "-X", "utf8", file], { encoding: "utf8", timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, `python status=${result.status} signal=${result.signal} error=${result.error} stdout=${result.stdout} stderr=${result.stderr}`);
});

test("tmux refresh keeps manual scroll position and follows output only at the bottom", () => {
  const source = readSource("src/ui/PanelHtml.ts");
  const block = source.slice(source.indexOf('if (item.type === "tmuxCapture")'), source.indexOf('if (item.type === "tensorboardSwitchStatus")'));
  assert.match(block, /const wasNearBottom =/);
  assert.match(block, /const previousTop = pre\.scrollTop;/);
  assert.match(block, /if \(wasNearBottom\) pre\.scrollTop = pre\.scrollHeight - pre\.clientHeight;/);
  assert.match(block, /else pre\.scrollTop = previousTop;/);
  assert.match(block, /if \(pre\.textContent !== decoded\)/);
});
