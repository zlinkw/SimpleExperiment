const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
require('../_helpers/registerTsRequire');
const {discoverRegistrationTools,registerProjectMcp}=require('../../dist/features/McpRegistration.js');
test('installed CLI persists only isolated profiles and repeating registration makes no changes',{skip:process.env.B73_REAL_CLI_TESTS!=='1'},async()=>{
 const tools=discoverRegistrationTools(),base=fs.mkdtempSync(path.join(os.tmpdir(),'b73 cli space-')),home=path.join(base,'home'),root=path.join(base,'项目 space'),codexHome=path.join(base,'codex'),claudeHome=path.join(base,'claude');
 for(const dir of [home,root,codexHome,claudeHome])fs.mkdirSync(dir,{recursive:true});assert.ok(tools.codex&&tools.claude);
 const old={};for(const key of ['HOME','USERPROFILE','CODEX_HOME','CLAUDE_CONFIG_DIR','APPDATA','LOCALAPPDATA'])old[key]=process.env[key];
 Object.assign(process.env,{HOME:home,USERPROFILE:home,CODEX_HOME:codexHome,CLAUDE_CONFIG_DIR:claudeHome,APPDATA:home,LOCALAPPDATA:home});
 const invoke=(cli,args)=>{const p=spawnSync(cli.program,[...cli.prefix,...args],{cwd:root,encoding:'utf8',windowsHide:true,timeout:10000});assert.equal(p.status,0,JSON.stringify({args,status:p.status,stderr:p.stderr}));return p.stdout};
 try {
  fs.writeFileSync(path.join(codexHome,'config.toml'),'[mcp_servers.b73_isolated_canary]\ncommand = "node"\nargs = ["never-started"]\n');
  const codexList=JSON.parse(invoke(tools.codex,['mcp','list','--json']));assert.ok(codexList.some(row=>row.name==='b73_isolated_canary'));
  const claudeConfig=path.join(claudeHome,'.claude.json');fs.writeFileSync(claudeConfig,JSON.stringify({projects:{[root.replace(/\\/g,'/')]:{mcpServers:{},disabledMcpjsonServers:['b73_isolated_canary']}}}));
  fs.writeFileSync(path.join(root,'.mcp.json'),JSON.stringify({mcpServers:{b73_isolated_canary:{command:'never-started',args:[]}}}));
  const canary=invoke(tools.claude,['mcp','get','b73_isolated_canary']);assert.match(canary,/disabled/i,'Claude must read the isolated disabled project entry without connecting');
  const codex=await registerProjectMcp('codex',root,{home,tools});assert.equal(codex.status,'added');let before=fs.readFileSync(path.join(codexHome,'config.toml'));assert.equal((await registerProjectMcp('codex',root,{home,tools})).status,'exists');assert.deepEqual(fs.readFileSync(path.join(codexHome,'config.toml')),before);
  const claude=await registerProjectMcp('claude',root,{home,tools});assert.equal(claude.status,'added');before=fs.readFileSync(claudeConfig);assert.equal((await registerProjectMcp('claude',root,{home,tools})).status,'exists');assert.deepEqual(fs.readFileSync(claudeConfig),before);
 } finally {for(const [key,value] of Object.entries(old))if(value===undefined)delete process.env[key];else process.env[key]=value;}
});
