const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {renderPanelHtml}=require('../../src/ui/PanelHtml.ts'), registration=require('../../dist/features/McpRegistration.js');
const source=fs.readFileSync(path.join(__dirname,'../features/panelRenderHealth.test.js'),'utf8'),tree=ts.createSourceFile('fixture.js',source,ts.ScriptTarget.Latest,true),fake=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='fakeBrowser');
const fakeBrowser=vm.runInNewContext('('+fake.getText(tree)+')',{assert});
test('rendered panel click reaches Host picker and registers Antigravity in isolated project',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'b73-panel-')),root=path.join(base,'项目 space'),home=path.join(base,'home');fs.mkdirSync(root);fs.mkdirSync(home);
 const html=renderPanelHtml();assert.match(html,/data-command="registerProjectMcp"/);
 const b=fakeBrowser(),script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('window.addEventListener("message"'));vm.runInNewContext(script,b.context);
 const button=b.element('fixture-button');button.dataset.command='registerProjectMcp';button.textContent='注册项目 MCP';button.closest=()=>null;button.prepend=()=>{};
 const event={target:{closest:selector=>selector==='button[data-command]'?button:null},preventDefault(){},stopPropagation(){}};
 for(const handler of b.documentListeners.get('click')||[])handler(event);
 const message=b.sent.find(row=>row.command==='registerProjectMcp');assert.ok(message);
 const hostSource=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8'),ast=ts.createSourceFile('legacy.ts',hostSource,ts.ScriptTarget.Latest,true);let clause;
 (function visit(n){if(ts.isCaseClause(n)&&n.expression.getText(ast)==='"registerProjectMcp"')clause=n.getText(ast);ts.forEachChild(n,visit)})(ast);assert.ok(clause);
 const hostModule=fs.readFileSync(path.join(__dirname,'../../src/extension/McpHost.ts'),'utf8'),hostAst=ts.createSourceFile('host.ts',hostModule,ts.ScriptTarget.Latest,true),method=hostAst.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='registerMcpFromPanel');assert.ok(method);
 const notices=[],tools={launcher:path.join(base,'simpleex-mcp-launcher.cjs'),alias:'',node:process.execPath,codex:undefined,claude:undefined};
 let waitedForDismissal=false;
 const sandbox={UiCommandCancelled:class extends Error{},vscode:{window:{showQuickPick:async items=>items.find(item=>item.value==='antigravity'),
   showInformationMessage:text=>{notices.push(text);return {then(resolve){waitedForDismissal=true;resolve();}}}}},
   registerProjectMcp:(client,workspace,options)=>registration.registerProjectMcp(client,workspace,{...options,home,tools})};
 const scriptHost=ts.transpileModule(method.getText(hostAst).replace(/^export /,'')+'\nasync function route(command){switch(command){'+clause+'}};this.route=route;', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(scriptHost,sandbox);
 const host={captureProjectContext:()=>({root}),projectContextIsCurrent:()=>true};await sandbox.route.call(host,message.command);
 assert.ok(fs.existsSync(path.join(root,'.agents','mcp_config.json')));assert.match(notices[0],/Antigravity/);
 assert.equal(waitedForDismissal,false);
 sandbox.vscode.window.showQuickPick=async()=>undefined;
 await assert.rejects(sandbox.route.call(host,message.command),sandbox.UiCommandCancelled);
 assert.equal(notices.length,1);
});

test('registration is accepted from panel but omitted from the public API command set',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const take=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
 const internal=take('const API_INTERNAL_COMMANDS =','const SAFE_TRANSFER_RETRY_COMMANDS'),safe=take('const SAFE_WEBVIEW_COMMANDS =','const API_INTERNAL_COMMANDS');
 const code=safe+internal+';this.safe=SAFE_WEBVIEW_COMMANDS;this.internal=API_INTERNAL_COMMANDS;';const box={};vm.runInNewContext(code,box);
 assert.equal(box.safe.has('registerProjectMcp'),true);assert.equal(box.internal.has('registerProjectMcp'),true);
});
