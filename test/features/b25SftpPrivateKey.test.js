const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
require('../_helpers/registerTsRequire');
const {buildSftpServerOptions,resolveSshTransportIdentity}=require('../../src/tunnel/SshTransportIdentity.ts');

test('configured Worker key reaches the existing SFTP target and retry projection',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const start=source.indexOf('    workerActualWorkRootTarget(worker, config = this.setupConfig) {'),end=source.indexOf('    localCodeManifestCacheFile(',start);
 assert.ok(start>=0&&end>start);
 const compiled=ts.transpileModule('class Fixture {\n'+source.slice(start,end)+'\n}',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const box={firstNonEmpty:(...values)=>values.find(Boolean)||'',normalizeRemoteWorkRoot:value=>value};
 const Fixture=vm.runInNewContext(compiled+'\nFixture',box);const host=new Fixture();host.sshTransportIdentity=()=>({transportHost:'worker',sshConfigHost:'',sshConfigAlias:'',networkHost:'worker'});
 const worker={id:'w1',workerHost:'worker',workerUser:'alice',workerSshPort:22,agentProjectDir:'/p',authMethod:'key',privateKeyPath:'C:/keys/worker'};
 const target=host.workerActualWorkRootTarget(worker,{}),identity=resolveSshTransportIdentity(target),server=buildSftpServerOptions(target,identity);
 assert.equal(server.privateKeyPath,worker.privateKeyPath);
 assert.equal(host.workerActualWorkRootTarget({...worker,authMethod:'password'},{}).privateKeyPath,undefined);
 const waitSource=fs.readFileSync(path.join(__dirname,'../../src/core/SimpleSftpProgressWait.ts'),'utf8');
 const begin=waitSource.indexOf('function identityOf('),finish=waitSource.indexOf('type SftpRecoveryContext',begin);
 assert.ok(begin>=0&&finish>begin);
 const projected=ts.transpileModule(waitSource.slice(begin,finish),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const {identityOf,sftpRequestKey}=vm.runInNewContext(projected+'\n({identityOf,sftpRequestKey})',{process,createHash:require('node:crypto').createHash});
 assert.equal(identityOf(server).privateKeyPath,worker.privateKeyPath);
 const method='sync.serverToServerFpsync',params={source:server,destination:{id:'w2',host:'other'}};
 const retry={source:identityOf(params.source),destination:identityOf(params.destination)};
 assert.equal(sftpRequestKey(method,params),sftpRequestKey(method,retry));
 assert.notEqual(sftpRequestKey(method,params),sftpRequestKey(method,{...params,source:{...server,privateKeyPath:'C:/keys/other'}}));
 const noKey={id:'w1',host:'worker'};
 assert.deepEqual(JSON.parse(JSON.stringify(identityOf(noKey))),noKey);
 assert.equal(sftpRequestKey(method,{source:noKey}),sftpRequestKey(method,{source:identityOf(noKey)}));
});

test('mapped result consumers distinguish remote case and retain local collision checks',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../src/extension/legacy.ts'),'utf8');
 const take=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)};
 const code=take('function uniqueMappedTransfers(', 'async function assertRealChildFile(')+take('function collapseMappedDownloadBatches(', 'function resultScopeHintsForPlan(');
 const box={process:{platform:'win32'}};vm.createContext(box);vm.runInContext(code,box);
 const entries=[{remotePath:'results/A.csv',localRelative:'out/one.csv',planFile:'p',bytes:1},{remotePath:'results/a.csv',localRelative:'out/two.csv',planFile:'p',bytes:2}];
 const transfers=box.uniqueMappedTransfers(entries);assert.equal(transfers.length,2);assert.equal(transfers[0].bytes,1);assert.equal(transfers[1].bytes,2);
 const merged=box.collapseMappedDownloadBatches([{sourceId:'w',transfers:new Map(transfers.map(item=>[item.remotePath,item])),entries}]);
 assert.equal(merged[0].transfers.size,2);assert.equal(merged[0].entries.length,2);
 assert.throws(()=>box.collapseMappedDownloadBatches([{sourceId:'w',transfers:new Map(),entries:[entries[0],{...entries[1],localRelative:'OUT/ONE.csv'}]}]),/同一本地路径/);
});

test('MCP server profile result schema includes the configured local key path',()=>{
 const {toolOutputSchema}=require('../../src/mcp/ToolResults.ts');
 const {AjvJsonSchemaValidator}=require('@modelcontextprotocol/sdk/validation/ajv');
 const schema=toolOutputSchema('sftp_servers');
 const result={ok:true,servers:[{id:'w',host:'worker',privateKeyPath:'C:/keys/worker'}]};
 assert.equal(new AjvJsonSchemaValidator().getValidator(schema)(result).valid,true);
 assert.equal(schema.anyOf[0].properties.servers.items.properties.privateKeyPath.type,'string');
});
