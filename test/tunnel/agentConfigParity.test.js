const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const {normalizeXshellSetupConfig}=require('../../src/tunnel/XshellTunnelSetup.legacy.ts');
const {buildXshellForwardCommand}=require('../../src/tunnel/XshellTunnelCommandBuilder.legacy.ts');
const {normalizePort}=require('../../src/tunnel/TunnelGateway.ts');
const {isValidTunnelPort}=require('../../src/tunnel/TunnelPortConflict.ts');
const {resolveSshTransportIdentity}=require('../../src/tunnel/SshTransportIdentity.ts');

test('worker endpoint normalization keeps legal ports, project roots and SSH default identity',()=>{
 const config=normalizeXshellSetupConfig({remoteAgentPort:443,workerTunnels:[{id:'w',enabled:true,workerHost:'host.example',workerUser:'',workerSshPort:2222,
   localForwardPort:80,remoteAgentHost:'192.0.2.5',remoteTelemetryPort:443,agentProjectDir:'/srv/p',projectWorkDir:'/srv/p/code',agentInstallDir:'/srv/agent',agentStateDir:'/srv/state'}]});
 const w=config.workerTunnels[0];assert.equal(w.localForwardPort,80);assert.equal(w.remoteTelemetryPort,443);assert.equal(w.workerSshPort,2222);
 assert.equal(w.projectWorkDir,'/srv/p/code');assert.equal(w.agentInstallDir,'/srv/agent');assert.equal(w.agentStateDir,'/srv/state');
 assert.equal(normalizePort(443,18765),443);assert.equal(isValidTunnelPort(80),true);
 const cmd=buildXshellForwardCommand({...config,hubHost:'host.example',hubUser:'',hubSshPort:2222,localForwardPort:80,remoteAgentPort:443});
 assert.match(cmd,/host\.example/);assert.doesNotMatch(cmd,/@host\.example/);
 assert.equal(resolveSshTransportIdentity({sshConfigAlias:'configured-alias'}).transportHost,'configured-alias');
});
