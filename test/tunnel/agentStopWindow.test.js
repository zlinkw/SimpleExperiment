const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
require('../_helpers/registerTsRequire');
test('Agent host binding and exact-window stop use the configured project identity',()=>{
 const {AGENT_LIFECYCLE_PYTHON}=require('../../src/runtime/AgentLifecycle.ts');
 const vendor=path.join(process.env.SIMPLE_SFTP_REPO||path.resolve(__dirname,'../../../simple-sftp'),'agent-lifecycle.py');
 const text=fs.readFileSync(vendor,'utf8').replace(/\r\n/g,'\n');
 assert.equal(AGENT_LIFECYCLE_PYTHON,text.slice(0,text.indexOf('\nif __name__ == "__main__":')).trimEnd()+'\n');
 const result=spawnSync('python',['-B','-X','utf8',path.join(__dirname,'agentStopWindow.fixture.py'),vendor],{encoding:'utf8',windowsHide:true,timeout:10000});
 assert.equal(result.status,0,result.stderr||result.stdout||String(result.error));
 assert.equal(result.stdout.trim(),'ok');
});
