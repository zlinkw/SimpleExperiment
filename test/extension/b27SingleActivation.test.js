const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const source=file=>fs.readFileSync(path.join(__dirname,'../../src',file),'utf8');
function load(file,resolve,globals={}) {
 const exports={};const code=ts.transpileModule(source(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{exports,require:resolve,console:{log(){},error(){}},process:{env:{}},setTimeout:()=>({}),clearTimeout(){},...globals},{filename:file});return exports;
}
function harness(failure) {
 const calls=[],errors=[],commands=new Map(),subscriptions=[];let constructed=0,disposed=0,legacyActivated=0;
 const dispose=()=>({dispose(){}});
 class Provider {
  constructor(context){constructed++;assert.equal(context.subscriptions,subscriptions);if(failure==='constructor')throw Error('original constructor failure');}
  resolveWebviewView(){} startLocalApiServer(){calls.push('api')} reconcileStalePlanRunOperations(){calls.push('reconcile')}
  runActivationOnboarding(){calls.push('onboarding')} dispose(){disposed++}
 }
 const vscode={window:{createStatusBarItem:()=>({show(){}}),showErrorMessage:message=>{errors.push(message)},showInformationMessage:async()=>undefined,
   registerWebviewViewProvider(){calls.push('panel');if(failure==='panel')throw Error('original panel registration failure');return dispose()},onDidChangeWindowState(){calls.push('focus-listener');if(failure==='listener')throw Error('original listener registration failure');return dispose()}},
  workspace:{onDidChangeConfiguration(){calls.push('config-listener');return dispose()},onDidChangeWorkspaceFolders(){calls.push('workspace-listener');return dispose()}},
  commands:{registerCommand(id,fn){commands.set(id,fn);return dispose()}},extensions:{getExtension:()=>undefined},StatusBarAlignment:{Right:1}};
 const defaults={DefaultTunnelFactory:class{},DefaultRealtimeClientFactory:class{},DefaultFeatureFactory:class{},DefaultCommandFactory:class{},DefaultPanelSectionFactory:class{}};
 const factory=load('factories/ServiceFactory.ts',name=>{if(name==='../extension'){if(failure==='module')throw Error('original provider module failure');return {RealtimeTunnelPanelProvider:Provider}}return defaults});
 const activation=load('extension/Activation.ts',name=>{
  if(name==='vscode')return vscode;if(name==='../factories/ServiceFactory')return factory;
  if(name==='./ExtensionContext')return {toFactoryContext:()=>({})};
  if(name==='./ProviderCommands')return {registerProviderCommands(){calls.push('commands');if(failure==='commands')throw Error('original command registration failure')}};
  if(name==='../config/RenamedExtensionStateMigration')return {migrateRenamedExtensionState:async()=>{}};
  throw Error('unexpected activation require '+name);
 });
 const legacy={RealtimeTunnelPanelProvider:Provider,activate:async()=>{legacyActivated++},getLegacyProvider:()=>undefined};
 const facade=load('extension.ts',name=>name==='./extension/Activation'?activation:name==='./extension/legacy'?legacy:(()=>{throw Error(name)})());
 const updates={EXPERIMENT_EXTENSION_ID:'experiment',SFTP_EXTENSION_ID:'sftp',EXPERIMENT_UPDATE_REPO:'se',SFTP_UPDATE_REPO:'sf',
  planPairedUpdates:()=>({status:'up_to_date',message:'ok'}),componentUpdateForInstalledVersion:x=>x,normalizeReleaseVersion:x=>x,compareSemanticVersions:()=>1};
 const bootstrap=load('updates/Bootstrap.ts',name=>{
  if(name==='../features/ExtensionUpdates')return updates;
  if(name==='./ReleaseClient')return {ReleaseClient:class{},RateLimitedError:class extends Error{},assertUpdateUrl(){}};
  if(name==='./VerifiedPackage')return {PackageStore:class{}};
  if(name==='./UpdateGate')return {UpdateGate:class{end(){}}};
  if(name==='./UpdateTransaction')return {UpdateTransaction:class{},TRANSACTION_KEY:'transaction'};
  if(name==='../core/HostOperationLease')return {defaultHostOperationLeasePath:()=>''};
  if(name==='node:path'||name==='node:fs')return require(name);
  throw Error('unexpected bootstrap require '+name);
 },{fetch:()=>{},structuredClone,setInterval:()=>({unref(){}}),clearInterval(){}});
 const context={subscriptions,globalStorageUri:{fsPath:'fixture'},globalState:{get:()=>undefined,update:async()=>{}}};
 return {calls,errors,commands,context,facade,activation,bootstrap,vscode,stats:()=>({constructed,disposed,legacyActivated})};
}

test('one provider is registered and retains startup listeners and disposal',async()=>{
 const h=harness();await h.bootstrap.activateWithBusiness(h.context,h.vscode,()=>h.facade,{check:async()=>({status:'up_to_date',message:'ok'})});
 await Promise.resolve();await Promise.resolve();
 assert.equal(h.stats().constructed,1);assert.equal(h.stats().legacyActivated,0);
 assert.deepEqual(h.calls.slice(0,2),['panel','commands']);for(const name of ['api','reconcile','onboarding'])assert.ok(h.calls.includes(name));
 for(const name of ['focus-listener','config-listener','workspace-listener'])assert.equal(h.calls.filter(x=>x===name).length,1);
 assert.equal(h.context.subscriptions.length,9);
 assert.ok(h.commands.has('simpleExperiment.checkPluginUpdates'));assert.ok(h.commands.has('simpleExperiment.installPluginUpdates'));
 assert.equal(h.errors.length,0);await h.activation.deactivate();assert.equal(h.stats().disposed,1);
});

test('provider and registration failures reach Bootstrap without rebuilding business and retain update commands',async()=>{
 for(const [stage,message] of [['module','original provider module failure'],['constructor','original constructor failure'],['panel','original panel registration failure'],['commands','original command registration failure'],['listener','original listener registration failure']]){
  const h=harness(stage);await h.bootstrap.activateWithBusiness(h.context,h.vscode,()=>h.facade,{check:async()=>({status:'up_to_date',message:'ok'})});
  assert.equal(h.stats().constructed,stage==='module'?0:1);assert.equal(h.stats().legacyActivated,0);assert.equal(h.errors.length,1);assert.ok(h.errors[0].includes(message));
  assert.ok(h.commands.has('simpleExperiment.checkPluginUpdates'));assert.ok(h.commands.has('simpleExperiment.installPluginUpdates'));
  assert.equal(h.calls.filter(x=>x==='commands').length,['commands','listener'].includes(stage)?1:0);
  assert.equal(h.calls.filter(x=>['api','reconcile','onboarding'].includes(x)).length,0);
  await h.activation.deactivate();assert.equal(h.stats().disposed,['module','constructor'].includes(stage)?0:1);
 }
});
