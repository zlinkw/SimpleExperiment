const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
require("../_helpers/registerTsRequire");

function loadSourceRenderer() {
  const sourcePath = path.resolve(__dirname, "../../src/ui/PanelHtml.legacy.ts");
  const source = fs.readFileSync(sourcePath, "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new Module(sourcePath, module);
  loaded.filename = sourcePath;
  loaded.paths = Module._nodeModulePaths(path.dirname(sourcePath));
  loaded._compile(code, sourcePath);
  return loaded.exports.renderPanelHtml;
}

const renderPanelHtml = loadSourceRenderer();

test("low traffic tmux buttons request one manual list/capture round with the selected identity", async () => {
  const html=renderPanelHtml(),script=extractScripts(html).join("\n"),ast=ts.createSourceFile('tmux-buttons.js',script,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
  const names=new Set(['refreshTmuxList','refreshTmuxCapture','displayAutoAllowed']),functions=[];let click;
  function visit(node){
    if(ts.isFunctionDeclaration(node)&&names.has(node.name?.text))functions.push(node.getText(ast));
    if(ts.isCallExpression(node)&&node.expression.getText(ast)==='document.addEventListener'&&node.arguments[0]?.text==='click'&&node.arguments[1]?.getText(ast).includes('data-distributed-retry'))click=node.arguments[1].getText(ast);
    ts.forEachChild(node,visit);
  }
  visit(ast);assert.equal(functions.length,names.size);assert.ok(click);
  for(const kind of ['list','capture'])assert.match(html,new RegExp('data-tmux-refresh="'+kind+'"'));
  const posted=[],elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,{textContent:'',dataset:{}});return elements.get(id);};
  const sandbox={document:{hidden:false},el,clearTimeout(){},setTimeout:()=>1,vscode:{postMessage:m=>posted.push(m)},
    // Keep the manual list/capture request boundary isolated from the clipboard component.
    renderTmuxAttachControl(){},
    tmuxListBusy:false,tmuxListRequestId:0,tmuxListPendingWorkers:new Set(),tmuxListOrigin:'auto',tmuxListTimeout:0,
    tmuxSelectedWorkerId:'worker-a',tmuxCaptureOrigin:'auto',tmuxCaptureBusy:new Set(),tmuxLastCaptureTarget:'',
    tmuxResolveCaptureTarget:()=> 'session:1.0',lowTrafficModeFromState:()=>({displayAutoRefresh:false}),lastState:{}};
  vm.createContext(sandbox);vm.runInContext(functions.join('\n')+'\nthis.list=refreshTmuxList;this.capture=refreshTmuxCapture;this.click='+click+';',sandbox);
  await sandbox.list();await sandbox.capture();assert.equal(posted.length,0);
  for(const kind of ['list','capture'])sandbox.click({preventDefault(){},stopPropagation(){},target:{closest:s=>s==='button[data-tmux-refresh]'?{dataset:{tmuxRefresh:kind}}:null}});
  assert.deepEqual(posted.map(m=>m.command),['fetchTmuxList','fetchTmuxCapture']);
  assert.ok(posted.every(m=>m.origin==='user'&&m.workerId==='worker-a'));assert.equal(posted[0].requestId,1);assert.equal(posted[1].window,'session:1.0');
});

test("manual Xshell button survives the rendered command guard and forwards its click", () => {
  const html=renderPanelHtml(),script=extractScripts(html).join("\n");
  const parsed=ts.createSourceFile("xshell-click.js",script,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
  let commands,capabilities,guard,click;
  function visit(node){
    if(ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>d.name.getText(parsed)==='webviewHandledCommands'))commands=node.getText(parsed);
    if(ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>d.name.getText(parsed)==='uiCapabilityMap'))capabilities=node.getText(parsed);
    if(ts.isFunctionDeclaration(node)&&node.name?.text==='disableUnsupportedCommandButtons')guard=node.getText(parsed);
    if(ts.isCallExpression(node)&&node.expression.getText(parsed)==='document.addEventListener'&&node.arguments[0]?.text==='click'&&node.arguments[1]?.getText(parsed).includes('data-distributed-retry'))click=node.arguments[1].getText(parsed);
    ts.forEachChild(node,visit);
  }
  visit(parsed);assert.ok(commands&&guard&&click);
  assert.match(html,/data-command="openXshell"[^>]*>一键打开 Xshell/);
  const button={dataset:{command:'openXshell'},disabled:false,textContent:'一键打开 Xshell',closest:()=>null,getAttribute:()=>null,setAttribute(){}};
  const sent=[],sandbox={document:{querySelectorAll:()=>[button]},setNativeTitle(){},hidePinContextMenu(){},payloadFromButton:()=>({}),
    pendingKeyForButton:()=> 'openXshell',pendingButtonKeys:new Set(),retryableTransferCommand:()=>false,commandNeedsLoading:()=>false,vscode:{postMessage:value=>sent.push(value)}};
  vm.createContext(sandbox);vm.runInContext(capabilities+'\n'+commands+'\n'+guard+'\nthis.guard=disableUnsupportedCommandButtons;this.click='+click+';',sandbox);
  sandbox.guard();assert.equal(button.disabled,false,'configured Xshell button must not be disabled as an unsupported client command');
  button.dataset.command='toggleLowTrafficMode';sandbox.guard();
  assert.equal(button.disabled,false,'the implemented low traffic toggle must survive the same rendered command guard');
  button.dataset.command='openXshell';
  sandbox.click({preventDefault(){},stopPropagation(){},target:{closest:selector=>selector==='button[data-command]'?button:null}});
  assert.equal(sent.length,1);assert.equal(sent[0].command,'openXshell');
});

function extractScripts(html) {
  const scripts = [];
  const expression = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = expression.exec(html))) scripts.push(match[1]);
  assert.ok(scripts.length, "script tag missing");
  return scripts;
}

test('a failed section offers a retry bound to that section and current state', () => {
  const script = extractScripts(renderPanelHtml()).join('\n');
  const ast = ts.createSourceFile('section-failure.js', script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  let failure;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'renderSectionFailure') failure = node.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(failure);
  let click;
  const host = {
    innerHTML: '<div id="results"></div>',
    insertAdjacentHTML(position, html) { assert.equal(position, 'afterbegin'); this.warning = html; },
    querySelector: () => ({ addEventListener: (_event, fn) => { click = fn; } }),
  };
  const calls = [], state = { id: 'current' };
  const sandbox = { document: { querySelector: selector => selector === '[data-section="results"]' ? host : null },
    esc: String, escAttr: String, lastState: state, renderSectionIfVisible: (...args) => calls.push(args) };
  vm.createContext(sandbox);
  vm.runInContext(failure + '\nthis.showFailure = renderSectionFailure;', sandbox);
  sandbox.showFailure('results', new Error('render failed'));
  assert.equal(host.innerHTML, '<div id="results"></div>');
  assert.match(host.warning, /data-section-retry="results"/);
  assert.match(host.warning, /data-command="reloadPanel"/);
  click();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], state);
  assert.equal(calls[0][1], 'results');
  assert.equal(calls[0][2].force, true);
});

test('Worker card payloads keep each endpoint and its own configuration scope', () => {
  const script = extractScripts(renderPanelHtml()).join('\n');
  const ast = ts.createSourceFile('worker-card-payload.js', script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  let payloadFunction;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'payloadFromButton') payloadFunction = node.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(payloadFunction);
  const sandbox = { RESTORABLE_PLAN_FILE_PAYLOAD_COMMANDS: new Set(), ARTIFACT_SCOPE_COMMANDS: new Set(),
    document: { querySelectorAll: selector => [{ dataset: { key: 'displayName' }, value: selector }] },
    configInputValue: input => input.value };
  vm.createContext(sandbox);
  vm.runInContext(payloadFunction, sandbox);
  for (const endpointId of ['NWPU3', 'NWPU2', 'NWPU5', 'jqg_h20_zlk', 'rjj8']) {
    const scope = `worker:${endpointId}`;
    const payload = sandbox.payloadFromButton({ dataset: { command: 'saveWorkerConfig', endpointId, configScope: scope } });
    assert.equal(payload.endpointId, endpointId);
    assert.equal(payload.configScope, scope);
    assert.equal(payload.patch.displayName, `[data-config-input="${scope}"]`);
  }
});

test("panel webview script parses and keeps config commands", () => {
  const html = renderPanelHtml();
  const scripts = extractScripts(html);
  for (let index = 0; index < scripts.length; index += 1) {
    assert.doesNotThrow(() => new vm.Script(scripts[index], { filename: `panel-webview-${index + 1}.js` }));
  }
  const script = scripts.join("\n");
  for (const command of [
    "configureSessions",
    "saveAgentDefaults",
    "saveWorkerConfig",
    "addWorkerConfig",
    "deleteWorkerConfig",
    "saveSchedulerConfig",
    "writeAgentCommands",
    "startAllConnections",
    "testAll",
  ]) {
    assert.match(html, new RegExp(command));
  }
  assert.match(script, /代码版本不匹配/);
  assert.match(script, /status-warning/);
  assert.equal((script.match(/const blockedOnly/g) || []).length, 1);
  assert.match(script, /isParseableResultCandidate/);
  assert.match(script, /jobs\.csv/);
  assert.match(script, /documentGeneration: panelDocumentGeneration/);
  assert.match(script, /renderHealth/);
  assert.match(script, /state-render-frame-stalled/);
  assert.match(script, /required-render-root-missing/);
});

test("connection and Xshell controls are mounted in their own sections", () => {
  const html = renderPanelHtml();
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const section = name => markup.match(new RegExp('<section[^>]*data-section="' + name + '"[^>]*>([\\s\\S]*?)</section>'))?.[1] || "";
  assert.doesNotMatch(html, /manualTracesSnapshot|刷新实验记录/);
  assert.match(section("sync"), /data-command="startAllConnections"[^>]*>启动全部隧道/);
  assert.doesNotMatch(section("sync"), /data-command="(?:startAll|writeAgentCommands)"/);
  assert.match(section("settings"), /data-anchor="settings-advanced-commands"[\s\S]*?data-command="writeAgentCommands"/);
  assert.equal((markup.match(/data-command="writeAgentCommands"/g) || []).length, 1);
});

test("training recovery clicks track each job and send a correlated status request", () => {
  const script = extractScripts(renderPanelHtml()).join("\n");
  const parsed = ts.createSourceFile("panel-click.js", script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  const names = new Set(["payloadFromButton", "commandNeedsLoading", "createClientActionId",
    "pendingKeyForButton", "pendingKeyForAction", "pendingKeyFromButtonDataset"]);
  const helpers = [];
  let click;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && names.has(node.name?.text)) helpers.push(node.getText(parsed));
    if (ts.isCallExpression(node) && node.expression.getText(parsed) === "document.addEventListener"
      && node.arguments[0]?.text === "click" && node.arguments[1]?.getText(parsed).includes("data-distributed-retry"))
      click = node.arguments[1].getText(parsed);
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  assert.equal(helpers.length, names.size);
  assert.ok(click, "actual recovery click handler missing");
  const sent = [], loading = [];
  const sandbox = {
    vscode: { postMessage: payload => sent.push(payload) },
    COMMANDS_WITHOUT_LOADING: new Set(), RESTORABLE_PLAN_FILE_PAYLOAD_COMMANDS: new Set(), ARTIFACT_SCOPE_COMMANDS: new Set(),
    pendingButtonKeys: new Set(), pendingActions: {}, pendingActionsById: {}, pendingActionTimeouts: {},
    retryableTransferCommand: () => false, planPhaseCommand: () => false, renderCommandPhaseLine() {}, hidePinContextMenu() {},
    setButtonLoading: (button, key) => loading.push({ button, key }), setTimeout: () => 1,
  };
  vm.createContext(sandbox);
  vm.runInContext(helpers.join("\n") + "\nthis.click = " + click + ";", sandbox);
  const button = index => ({ dataset: { distributedRetry: "original-run", jobIndex: String(index), planFile: "plans/train.yaml" },
    textContent: "核验并恢复训练完成", disabled: false, closest: () => null, getAttribute: () => null });
  function press(target) {
    sandbox.click({ preventDefault() {}, stopPropagation() {}, target: { closest(selector) {
      if (selector === "button[data-distributed-retry]" && target.dataset.distributedRetry) return target;
      if (selector === "button[data-command]" && target.dataset.command) return target;
      return null;
    } } });
  }
  const first = button(0);
  press(first);
  press(first);
  press(button(1));
  assert.equal(sent.length, 2, "deduplicate the same job, retain independent job requests");
  assert.equal(loading.length, 2);
  for (let index = 0; index < sent.length; index++) {
    const payload = sent[index];
    assert.equal(payload.command, "retryDistributedJob");
    assert.equal(payload.planId, "original-run");
    assert.equal(payload.planFile, "plans/train.yaml");
    assert.equal(payload.jobIndex, index);
    assert.ok(payload.clientActionId);
    assert.equal(sandbox.pendingActionsById[payload.clientActionId].jobIndex, index);
    assert.equal(sandbox.pendingKeyFromButtonDataset(loading[index].button), loading[index].key);
  }
  assert.match(loading[0].key, /jobIndex=0/);
  assert.notEqual(loading[0].key, loading[1].key);
  let timers = 0;
  sandbox.setTimeout = () => { timers += 1; return 1; };
  const template = { dataset: {command: 'generateOutputAdapter'}, textContent: '生成接入模板', disabled: false,
    closest: () => null, getAttribute: () => null };
  press(template);
  assert.equal(sent.at(-1).command, 'generateOutputAdapter');
  assert.equal(timers, 0, 'waiting for the real template write confirmation must not be declared stalled');
  assert.equal(sandbox.pendingActionsById[sent.at(-1).clientActionId].status, 'running');
  sandbox.document = {querySelectorAll: () => [{value:'plans/software.yaml',closest: () => ({
    querySelector: selector => selector === '[data-plan-map-dataset]' ? {value:'software_acceptance_only'} : null,
  })}]};
  const mapping = {dataset:{command:'applyPlanDatasetMapping'},textContent:'应用映射',disabled:false,closest:()=>null,getAttribute:()=>null};
  press(mapping);
  assert.equal(sent.at(-1).command,'applyPlanDatasetMapping');
  assert.deepEqual({...sent.at(-1).mappings},{'plans/software.yaml':'software_acceptance_only'},'custom dataset input must reach the shared host handler');
});

test("manual single and batch buttons send the selected job identities without a busy-card filter", () => {
  const script = extractScripts(renderPanelHtml()).join("\n");
  const parsed = ts.createSourceFile("manual-click.js", script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  let click, change;
  const methods = ['currentManualJobSelection','payloadFromButton','pendingKeyForAction','pendingKeyForButton',
    'createClientActionId','commandNeedsLoading','handleUiCommandStatus','isTerminalUiStatus'];
  const helpers = [];
  function visit(node) {
    if(ts.isFunctionDeclaration(node)&&methods.includes(node.name?.text))helpers.push(node.getText(parsed));
    if (ts.isCallExpression(node) && node.expression.getText(parsed) === "document.addEventListener") {
      const body=node.arguments[1]?.getText(parsed)||"";
      if (node.arguments[0]?.text === "click" && body.includes('command === "dispatchJobs"')) click=body;
      if (node.arguments[0]?.text === "change" && body.includes('input[data-manual-job]')) change=body;
    }
    ts.forEachChild(node,visit);
  }
  visit(parsed);assert.ok(click);assert.ok(change);
  const sent=[],notices=[],sandbox={manualJobSelections:new Map(),hidePinContextMenu(){},vscode:{postMessage:p=>sent.push(p)},
    asArray:v=>Array.isArray(v)?v:[],lastState:{distributedPlans:[{id:'run',jobs:[{index:2,commandId:'old-command',status:'running'}]}]},showToast:m=>notices.push(m)};
  Object.assign(sandbox,{COMMANDS_WITHOUT_LOADING:new Set(),RESTORABLE_PLAN_FILE_PAYLOAD_COMMANDS:new Set(),ARTIFACT_SCOPE_COMMANDS:new Set(),
    pendingButtonKeys:new Set(),pendingActions:{},pendingActionsById:{},pendingActionTimeouts:{},TERMINAL_UI_STATUSES:new Set(['submitted']),
    setButtonLoading(){},renderCommandPhaseLine(){},planPhaseCommand:()=>false,retryableTransferCommand:()=>false,setTimeout:()=>1,
    clearPendingActionTimeout(){},clearButtonsForPending(){},isConfigSaveCommand:()=>false,refreshTerminalUi(){}});
  vm.createContext(sandbox);vm.runInContext(helpers.join('\n')+';this.click='+click+';this.change='+change,sandbox);
  const single={dataset:{planId:'run',jobIndex:'2',commandId:'old-command'}};
  const event=target=>{target.dataset.command='dispatchJobs';target.textContent='手动派发';
    return {preventDefault(){},stopPropagation(){},target:{closest:selector=>selector==='button[data-command]'?target:null}};};
  sandbox.click(event(single));
  sandbox.click(event(single));
  assert.equal(sent.length,1);
  assert.ok(sent[0].clientActionId);
  assert.equal(sent[0].command,'dispatchJobs');
  assert.equal(sent[0].planId,'run');
  assert.equal(JSON.stringify(sent[0].indices),'[2]');
  assert.equal(sent[0].expectedCommands[2],'old-command');
  sandbox.handleUiCommandStatus({clientActionId:sent[0].clientActionId,command:'dispatchJobs',status:'submitted',message:'本机等待配额准入 1 个'});
  assert.equal(notices.shift(),'本机等待配额准入 1 个');
  assert.equal(sandbox.pendingButtonKeys.size,0);
  sandbox.lastState.distributedPlans[0].jobs=[{index:2,commandId:'c2',status:'unknown'},{index:5,commandId:'c5',status:'running'}];
  for(const i of [2,5])sandbox.change({target:{closest:()=>({checked:true,dataset:{planId:'run',manualJob:String(i),commandId:'c'+i}})}});
  sandbox.click(event({dataset:{planId:'run'}}));
  assert.equal(JSON.stringify(sent[1].indices),'[2,5]');assert.equal(sent[1].expectedCommands[5],'c5');
  assert.ok(sent[1].clientActionId);
  assert.notEqual(sent[1].clientActionId,sent[0].clientActionId);
  sandbox.lastState.distributedPlans[0].jobs[0].commandId='new-command';
  sandbox.click(event({dataset:{planId:'run'}}));assert.equal(sent.length,2);assert.match(notices[0],/无需重新运行 PLAN/);
  assert.equal(sandbox.manualJobSelections.get('run').has(2),false);
});
test("Agent defaults stay in the normal editable server configuration flow",()=>{
 const script=extractScripts(renderPanelHtml()).join('\n'),tree=ts.createSourceFile('defaults.js',script,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 let scope;
 function visit(n){if(ts.isFunctionDeclaration(n)&&n.name?.text==='isServerConfigScope')scope=n.getText(tree);ts.forEachChild(n,visit);}visit(tree);
 const isServerScope=vm.runInNewContext(scope+';isServerConfigScope;');
 assert.equal(isServerScope('defaults'),true);assert.equal(isServerScope('worker:a'),true);assert.equal(isServerScope('hub'),false);
 assert.match(script,/data-command="saveAgentDefaults" data-config-scope="defaults"/);
 assert.match(script,/configInput\("defaults", "remoteTmuxSessionPrefix"/);
});
test('an unassigned job renders an empty command identity all the way into the actual click payload',()=>{
 const script=extractScripts(renderPanelHtml()).join('\n');
 const line=script.split('\n').find(s=>s.includes('const manualControls=status'));
 const esc=value=>String(value===undefined||value===null||value===''?'-':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const html=vm.runInNewContext(line+';manualControls',{status:'pending',job:{index:5},manualPlan:'p',manualSelection:new Map(),escAttr:esc});
 const commands=[...html.matchAll(/data-command-id="([^"]*)"/g)].map(m=>m[1]);
 assert.deepEqual(commands,['','']);
});

test('低流量开关渲染在顶栏并接回收执与状态回显',()=>{
 const html=renderPanelHtml();
 const script=extractScripts(renderPanelHtml()).join('\n');
 const actions=html.indexOf('class="topbar-actions"');
 const legend=html.indexOf('class="statusLegend"');
 const toggle=html.indexOf('data-command="toggleLowTrafficMode"');
 const bootstrap=html.indexOf('data-command="bootstrapProject"');
 assert.ok(actions>=0&&legend>=0&&toggle>=0&&bootstrap>=0,'topbar actions, status legend, toggle and bootstrap must all render');
 assert.ok(legend<actions&&actions<toggle&&toggle<bootstrap,'the toggle must live inside the topbar actions, before the first existing action button');
 assert.equal([...html.matchAll(/data-command="toggleLowTrafficMode"/g)].length,1,'exactly one low traffic toggle');
 assert.match(html,/id="lowTrafficModeButton"/,'the toggle needs a stable id for the state writer');
 assert.match(html,/data-command="toggleLowTrafficMode"[^>]*aria-pressed="false"/,'the toggle starts with an explicit pressed state');
 assert.match(html,/data-command="toggleLowTrafficMode"[^>]*disabled/,'the toggle stays disabled until the host reports the real value');
 assert.match(html,/低流量：读取中/,'the button must not claim a value before the first authoritative state');
 assert.match(html,/低流量模式（全局偏好/,'the button must explain that the preference is global');
 assert.match(html,/\.lowTrafficToggle\[aria-pressed="true"\]/,'the pressed state needs its own visible style');
 assert.match(script,/command === "toggleLowTrafficMode"/,'clicking must submit the dedicated command');
 assert.match(script,/payload\.requestId\s*=\s*"ltm-/,'each submission carries its own request id');
 assert.match(script,/payload\.documentGeneration\s*=\s*panelDocumentGeneration/,'the submission must be bound to the current panel document');
 assert.match(script,/"lowTrafficModeUpdated"/,'the panel must consume the dedicated receipt');
 assert.match(script,/function applyLowTrafficModeState\(state\)/,'state must drive the button, not the click handler');
 assert.match(script,/const mode\s*=\s*lowTrafficModeFromState\(state\)/,'the button reads the host echo instead of a local copy');
 assert.match(script,/未收到回执/,'a lost receipt must be reported instead of silently guessing');
 assert.match(script,/设置失败/,'a refused change must surface the host reason');
});

test('低流量下展示区自动请求为0且手动刷新有独立入口与采样时间提示',()=>{
 const html=renderPanelHtml();
 const script=extractScripts(renderPanelHtml()).join('\n');
 assert.match(html,/id="tmuxAutoNotice"/,'the tmux list area needs a persistent auto refresh notice');
 assert.match(html,/id="tmuxCaptureNotice"/,'the capture area needs its own notice');
 assert.match(script,/function displayAutoAllowed\(origin\)/,'one gate decides whether an automatic display read may run');
 assert.match(script,/if \(origin === "user"\) return true;/,'only an explicit click may bypass the gate');
 assert.match(script,/if \(!displayAutoAllowed\(origin\)\) return;/,'both tmux readers go through the gate');
 assert.match(script,/refreshTmuxList\("user"\)/,'the 列出 sessions button is a real manual entry');
 assert.match(script,/refreshTmuxCapture\("user"\)/,'the 刷新 capture button is a real manual entry');
 assert.match(script,/btn\.addEventListener\("click", function\(\)\{ refreshTmuxCapture\("user"\); \}\)/,'the button handler passes the user origin, not the click event');
 assert.match(script,/listBtn\.addEventListener\("click", function\(\)\{ refreshTmuxList\("user"\); \}\)/,'the list button handler passes the user origin, not the click event');
 assert.match(script,/if \(!\(Number\(tmuxPollIntervalMs\) > 0\)\) return;/,'a zero display cadence must not start a timer at all');
 assert.match(script,/低流量：自动刷新已关闭；尚未手动刷新/,'an area without any successful manual read says 尚未手动刷新');
 assert.match(script,/本模式尚未手动刷新/,'cached normal-mode data is shown with its sample time, never as fresh');
 assert.match(script,/上次手动刷新 /,'a successful manual read shows its timestamp');
 assert.match(script,/recordDisplaySample\("tmuxList", item\.fetchedAt, tmuxListOrigin === "user"\)/,'only a user round rewrites the manual timestamp');
 assert.match(script,/recordDisplaySample\("tmuxCapture:/,'capture keeps its own per-window sample record');
 // Selection, worker switch, visibility recovery and the initial timers are automatic: none of them
 // may pass the user origin, otherwise low traffic mode would fetch display data without a click.
 const automatic = script.split('\n').filter(line => /refreshTmuxList\(\);|refreshTmuxCapture\(\);/.test(line));
 assert.ok(automatic.length >= 4, 'the automatic call sites (poll, selection, visibility, retry) must still exist');
 for (const line of automatic) assert.doesNotMatch(line, /"user"/, 'automatic display call site must not be marked user: ' + line.trim());
});

function cardMenuFixture() {
 const script=extractScripts(renderPanelHtml()).join('\n'),tree=ts.createSourceFile('card-menu.js',script,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 const names=new Set(['showStatusCardContextMenu','hidePinContextMenu','handleStatusCardMenuKeydown']),functions=[];
 function visit(n){if(ts.isFunctionDeclaration(n)&&names.has(n.name?.text))functions.push(n.getText(tree));ts.forEachChild(n,visit)}visit(tree);
 assert.equal(functions.length,names.size);
 const s={document:{activeElement:null},statusCardMenuOrigin:null,window:{innerWidth:300,innerHeight:200},closedInspector:0,
   statusCardKey:()=> 'card-a',statusCardLabel:()=> '本项目精确任务',collapsedStatusCards:{},setNativeTitle(){},escAttr:String,esc:String,
   statusCardSelector:()=>'.status-card',closeInspectorAddMenu(){s.closedInspector++}};
 const origin={isConnected:true,attrs:{},setAttribute(k,v){this.attrs[k]=v},focus(){s.document.activeElement=this},getBoundingClientRect:()=>({left:280,top:180}),closest:selector=>selector==='.status-card'?origin:null};
 const items=[0,1].map(index=>({index,focus(){s.document.activeElement=this}}));
 const menu={hidden:true,dataset:{},style:{},innerHTML:'',classList:{add(){},remove(){}},querySelector:()=>items[0],querySelectorAll:()=>items,contains:target=>items.includes(target),getBoundingClientRect:()=>({width:240,height:90})};
 s.el=id=>id==='pinContextMenu'?menu:null;
 vm.createContext(s);vm.runInContext(functions.join('\n'),s);
 return {s,origin,items,menu,key(key,target=s.document.activeElement,shiftKey=false){let prevented=false;s.handleStatusCardMenuKeydown({key,target,shiftKey,preventDefault(){prevented=true}});return prevented}};
}

test('status cards support keyboard menu navigation, viewport placement and focus return',()=>{
 const f=cardMenuFixture();f.origin.focus();
 assert.equal(f.key('F10',f.origin,true),true);
 assert.equal(f.menu.hidden,false);assert.equal(f.s.document.activeElement,f.items[0]);
 assert.equal(f.menu.style.left,'52px');assert.equal(f.menu.style.top,'102px');
 assert.equal(f.origin.attrs['aria-expanded'],'true');
 f.key('ArrowDown');assert.equal(f.s.document.activeElement,f.items[1]);
 f.key('ArrowDown');assert.equal(f.s.document.activeElement,f.items[0]);
 f.key('ArrowUp');assert.equal(f.s.document.activeElement,f.items[1]);
 f.key('Home');assert.equal(f.s.document.activeElement,f.items[0]);
 f.key('End');assert.equal(f.s.document.activeElement,f.items[1]);
 assert.equal(f.key('Escape'),true);assert.equal(f.menu.hidden,true);assert.equal(f.s.document.activeElement,f.origin);
 assert.equal(f.origin.attrs['aria-expanded'],'false');
 f.key('ContextMenu',f.origin);
 assert.equal(f.key('Tab'),false);assert.equal(f.menu.hidden,true);assert.equal(f.s.document.activeElement,f.origin);
});

test('card menus preserve text editing context menus and do not steal outside focus',()=>{
 const f=cardMenuFixture(),input={closest:selector=>selector==='.status-card'?f.origin:input};
 assert.equal(f.key('F10',input,true),false);assert.equal(f.menu.hidden,true);
 f.key('ContextMenu',f.origin);
 const outside={};f.s.document.activeElement=outside;f.s.hidePinContextMenu();
 assert.equal(f.menu.hidden,true);assert.equal(f.s.document.activeElement,outside);
 f.key('ContextMenu',f.origin);f.origin.isConnected=false;
 f.s.hidePinContextMenu(true);assert.equal(f.s.document.activeElement,f.items[0]);
});
