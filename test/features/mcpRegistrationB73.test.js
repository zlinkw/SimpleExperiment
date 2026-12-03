const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
require('../_helpers/registerTsRequire');
const {registerProjectMcp,sameMcpProject} = require('../../dist/features/McpRegistration.js');
function setup(){ const base=fs.mkdtempSync(path.join(os.tmpdir(),'b73 space-')),root=path.join(base,'项目 space'),home=path.join(base,'home');fs.mkdirSync(root);fs.mkdirSync(home);const launcher=path.join(base,'simpleex-mcp-launcher.cjs'),alias=path.join(base,'simpleex-mcp.cmd');fs.writeFileSync(alias,'SIMPLEEX_STABLE_ENTRY_V1');const tools={launcher,alias,node:process.execPath,codex:{program:'codex',prefix:[]},claude:{program:'claude',prefix:[]}};return {base,root,home,tools}; }
const put=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2));};
test('identity requires the actual launcher and project, preserves disabled aliases', async()=>{
 const {root,home,tools}=setup(), aliases=[{name:'other',enabled:false,transport:{type:'stdio',command:tools.node,args:[tools.launcher,'--workspace',root]}}];let writes=0;
 const run=async (_program,args)=>{if(args[1]==='list')return {code:0,stdout:JSON.stringify(aliases),stderr:''};writes++;return {code:0,stdout:'',stderr:''}};
 const value=await registerProjectMcp('codex',root,{home,tools,run});assert.equal(value.status,'exists');assert.equal(value.name,'other');assert.equal(value.enabled,false);assert.equal(writes,0);
 assert.equal(sameMcpProject({command:'node',args:[path.join(home,'unrelated.cjs'),'--workspace',root]},root,tools.launcher,tools.alias),false);
 assert.equal(sameMcpProject({command:'simpleex-mcp.cmd',args:['--workspace',root,'--instance=panel']},root,tools.launcher,tools.alias),true); const ps=path.join(path.dirname(tools.alias),'simpleex-mcp.ps1');fs.writeFileSync(ps,'SIMPLEEX_STABLE_ENTRY_V1');assert.equal(sameMcpProject({command:ps,args:['--workspace',root]},root,tools.launcher,tools.alias),true);
});
test('Codex allocates a different name without changing existing services and rechecks',async()=>{
 const {root,home,tools}=setup(), rows=[{name:'simple_experiment',enabled:true,transport:{type:'stdio',command:'other',args:['--workspace',root]}}];let writes=0;
 const run=async (_program,args)=>{if(args[1]==='list')return {code:0,stdout:JSON.stringify(rows),stderr:''};writes++;const i=args.indexOf('--');rows.push({name:args[2],enabled:true,transport:{type:'stdio',command:args[i+1],args:args.slice(i+2)}});return {code:0,stdout:'',stderr:''}};
 const first=await registerProjectMcp('codex',root,{home,tools,run}),second=await registerProjectMcp('codex',root,{home,tools,run});assert.match(first.name,/^simple_experiment_[0-9a-f]{16}$/);assert.equal(second.status,'exists');assert.equal(writes,1);assert.equal(rows[0].transport.command,'other');
});
test('Claude local entries take precedence; unrelated same name is never overwritten',async()=>{
 const {root,home,tools}=setup(),file=path.join(home,'.claude.json');put(file,{mcpServers:{simple_experiment:{command:'other',args:[]}},projects:{}});let writes=0;
 const run=async (_program,args,cwd)=>{writes++;const data=JSON.parse(fs.readFileSync(file));const i=args.indexOf('--'),name=args[i-1];data.projects[cwd]={mcpServers:{[name]:{command:args[i+1],args:args.slice(i+2)}}};put(file,data);return {code:0,stdout:'',stderr:''}};
 const first=await registerProjectMcp('claude',root,{home,tools,run}),second=await registerProjectMcp('claude',root,{home,tools,run});assert.equal(first.name,'simple_experiment_2');assert.equal(second.status,'exists');assert.equal(writes,1);assert.equal(JSON.parse(fs.readFileSync(file)).mcpServers.simple_experiment.command,'other');
});
test('Antigravity merges project settings, handles global alias and rejects corrupt config',async()=>{
 const {root,home,tools}=setup(),global=path.join(home,'.gemini','config','mcp_config.json'),local=path.join(root,'.agents','mcp_config.json');
 put(global,{mcpServers:{simple_experiment:{command:'unrelated',args:[]}}});put(local,{other:{keep:true},mcpServers:{existing:{command:'other',args:[]}}});
 const first=await registerProjectMcp('antigravity',root,{home,tools}),before=fs.readFileSync(local,'utf8'),second=await registerProjectMcp('antigravity',root,{home,tools});assert.equal(first.name,'simple_experiment_2');assert.equal(second.status,'exists');assert.equal(fs.readFileSync(local,'utf8'),before);assert.equal(JSON.parse(before).other.keep,true);
 const other=setup(),g=path.join(other.home,'.gemini','config','mcp_config.json');put(g,{mcpServers:{alias:{command:other.tools.node,args:[other.tools.launcher,'--workspace',other.root],disabled:true}}});const existing=await registerProjectMcp('antigravity',other.root,{home:other.home,tools:other.tools});assert.equal(existing.name,'alias');assert.equal(existing.enabled,false);assert.equal(existing.file,g);assert.equal(fs.existsSync(path.join(other.root,'.agents','mcp_config.json')),false);const shadow=path.join(other.root,'.agents','mcp_config.json');put(shadow,{mcpServers:{alias:{command:'other',args:[]}}});const prior=fs.readFileSync(shadow,'utf8');assert.equal((await registerProjectMcp('antigravity',other.root,{home:other.home,tools:other.tools})).status,'conflict');assert.equal(fs.readFileSync(shadow,'utf8'),prior);
 fs.writeFileSync(g,'{broken');await assert.rejects(registerProjectMcp('antigravity',other.root,{home:other.home,tools:other.tools}),/JSON/);assert.equal(fs.readFileSync(shadow,'utf8'),prior);
});

test('Codex simultaneous distinct projects choose distinct deterministic names',async()=>{
 const x=setup(),root2=path.join(x.base,'second project');fs.mkdirSync(root2);const rows=[],run=async (_program,args)=>{if(args[1]==='list')return {code:0,stdout:JSON.stringify(rows),stderr:''};const i=args.indexOf('--');rows.push({name:args[2],enabled:true,transport:{type:'stdio',command:args[i+1],args:args.slice(i+2)}});return {code:0,stdout:'',stderr:''}};
 const [one,two]=await Promise.all([registerProjectMcp('codex',x.root,{home:x.home,tools:x.tools,run}),registerProjectMcp('codex',root2,{home:x.home,tools:x.tools,run})]);assert.notEqual(one.name,two.name);assert.equal(rows.length,2);
});
