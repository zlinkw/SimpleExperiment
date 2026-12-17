"use strict";
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const test=require("node:test"), ts=require("typescript");
const workbench=path.join(__dirname,"..","src","ui","ExperimentWorkbench.ts");
const source=fs.readFileSync(workbench,"utf8");
const tree=ts.createSourceFile(workbench,source,ts.ScriptTarget.Latest,true);
const declarations=tree.statements.filter(s=>ts.isFunctionDeclaration(s)&&s.name?.text==="mountWorkbench");
assert.equal(declarations.length,1);
const js=ts.transpileModule(declarations[0].getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const root="synthetic-project", projectId="p1", workflowId="plan-1", planFile="synthetic.yaml";
const job={index:0,lifecycleProtocol:2,globalJobId:"plan-1:0",commandId:"old-a",workerId:"old-worker",status:"queued",case:"Task A"};
const other={index:1,lifecycleProtocol:2,globalJobId:"plan-1:1",commandId:"other-b",workerId:"other-worker",status:"running",case:"Task B"};
const local={...job,status:"pending",commandId:undefined,workerId:undefined,localQueueOnly:true,automaticWorkerId:"new-worker"};
const successor={...job,status:"queued",commandId:"new-a",workerId:"new-worker"};
const waiting="原任务已召回，新的执行身份正在所选服务器等待可用显卡；尚未确认远端派发。";
function harness(){
  const el=new Map(), outbound=[], events={};
  function element(id){
    if(!el.has(id)){
      const classes=new Set();
      el.set(id,{hidden:false,disabled:false,checked:false,value:"",textContent:"",innerHTML:"",dataset:{},
        classList:{contains:k=>classes.has(k),toggle:(k,value)=>value?classes.add(k):classes.delete(k)},
        contains:()=>false,setAttribute(k,v){this[k]=v;},querySelector:()=>null});
    }
    return el.get(id);
  }
  const actions=["check","transfer","retry","stop"].map(k=>{
    const e=element("action-"+k);e.dataset.action=k;return e;
  });
  const window={addEventListener:(k,fn)=>{events[k]=fn;},setInterval:()=>0};
  const document={getElementById:element,querySelectorAll:q=>q==="[data-action]"?actions:[]};
  const api={postMessage:m=>outbound.push(JSON.parse(JSON.stringify(m)))}, no=()=>{};
  const context=vm.createContext({document,window,api,
    progress:{render:()=>"",css:"",mount:no,percent:no},resources:{bind:no,paint:no,summary:()=>"",update:no,css:""},
    codex:()=>({render:no}),plans:{bind:no,render:()=>""},glyph:()=>""});
  vm.runInContext(js+"\nmountWorkbench(api,progress,resources,codex,plans,glyph);",context,{timeout:1500});
  const emit=data=>events.message({data});
  const state=(jobs,generation=1,params={})=>emit({type:"workbenchState",state:{workspace:{root,name:root},projectGeneration:generation,
    distributedPlans:[{id:workflowId,planFile,projectId,jobs},...(params.otherPlans||[])]}});
  const choose=i=>element("queue").onclick({target:{closest:()=>({dataset:{pos:String(i)}})}});
  const action=key=>element("actions").onclick({target:{closest:()=>element("action-"+key)}});
  const result=(requestId,status,message=waiting,error=false,generation=1,
    transferTarget=status==="submitted"?{workerId:"new-worker",commandId:"new-a"}:null)=>
    emit({type:"experimentActionResult",requestId,status,message,error,projectGeneration:generation,root,transferTarget});
  const start=()=>{state([job,other]);choose(0);action("transfer");const last=outbound.at(-1);
    assert.equal(last.action,"transfer");
    assert.deepEqual(last.target,{workerId:"old-worker",workflowId,index:0,commandId:"old-a",projectId,planFile});
    return last.requestId;};
  const selected=(at)=>assert.match(element("queue").innerHTML,new RegExp('data-pos="'+at+'" aria-pressed="true"'));
  const none=()=>assert.doesNotMatch(element("queue").innerHTML,/aria-pressed="true"/);
  return {element,state,choose,action,result,start,selected,none,outbound};
}
test("manual dispatch is not described as a transfer or retained after execution starts",()=>{
  const h=harness();
  h.state([{...job,manualDispatch:{stage:"sent"}},other]);h.choose(0);
  assert.equal(h.element("transferInfo").textContent,"派发阶段 · sent");
  h.state([{...job,status:"running",manualDispatch:{stage:"sent"}},other]);h.choose(0);
  assert.equal(h.element("transferInfo").textContent,"");
});
test("keeps the logical row, pin and waiting receipt across exact local recall then new execution",()=>{
  const h=harness(), id=h.start();
  h.element("pin").onclick();
  h.state([local,other]);h.selected(0);
  assert.equal(h.element("command").textContent,"未分配");
  assert.equal(h.element("pin")["aria-pressed"],"true");
  assert.equal(h.element("action-transfer").disabled,true);
  h.action("transfer");
  h.result("stale", "submitted","STALE");
  assert.notEqual(h.element("notice").textContent,"STALE");
  h.result(id,"submitted");
  assert.equal(h.element("notice").textContent,waiting);
  assert.equal(h.element("notice").classList.contains("danger"),false);
  h.state([successor,other]);h.selected(0);
  assert.equal(h.element("command").textContent,"new-a");
  assert.equal(h.element("notice").textContent,waiting);
  assert.equal(h.outbound.filter(m=>m.command==="experimentAction").length,1);
});
test("recognizes a confirmed unique successor even when reply precedes state or state precedes reply",()=>{
  for(const resultFirst of [false,true]){
    const h=harness(), id=h.start();
    if(resultFirst)h.result(id,"submitted","仅已受理，不是完成");
    h.state([successor,other]);
    if(!resultFirst){h.none();h.result(id,"submitted","仅已受理，不是完成");}
    h.selected(0);
    assert.equal(h.element("command").textContent,"new-a");
    assert.equal(h.element("notice").textContent,"仅已受理，不是完成");
  }
});
test("explicitly selecting another row or changing project drops transfer feedback and cannot be overridden",()=>{
  const active=harness(), id=active.start();
  active.state([local,other]);
  active.choose(1);
  active.result(id,"submitted");active.state([successor,other]);
  active.selected(1);
  assert.equal(active.element("notice").textContent,"");
  const next=harness(), old=next.start();
  next.state([local,other],2);next.result(old,"submitted");
  next.selected(1);assert.equal(next.element("notice").textContent,"");
});
test("unknown action leaves unproven execution unselected, does not replay or overwrite another job",()=>{
  const h=harness(), id=h.start();
  h.state([successor,other]);
  h.result(id,"unknown","核实原请求，勿重发",true);
  h.none();
  assert.equal(h.element("notice").textContent,"原任务 old-a · 核实原请求，勿重发");
  assert.equal(h.outbound.filter(m=>m.command==="experimentAction").length,1);
  h.choose(1);h.selected(1);
  assert.equal(h.element("notice").textContent,"");
});
test("does not follow duplicate scoped records, jobs with another global ID, or later unrelated execution",()=>{
  const dup=harness(), id=dup.start();
  dup.state([local,other,{...local}]);dup.result(id,"submitted");
  dup.none();
  const swapped=harness(), swappedId=swapped.start();
  swapped.state([{...local,globalJobId:"different-declaration"},other]);swapped.result(swappedId,"submitted");
  swapped.none();
  const stable=harness(), stableId=stable.start();
  stable.result(stableId,"submitted");
  stable.state([successor,other]);stable.selected(0);
  stable.state([{...successor,commandId:"unsolicited-retry"},other]);
  stable.none();
  assert.equal(stable.outbound.filter(m=>m.command==="experimentAction").length,1);
});

test("old projection without stable job ID keeps only an independent receipt and cannot bind a replacement",()=>{
  const h=harness();
  h.state([{...job,globalJobId:undefined},other]);h.choose(0);h.action("transfer");
  const id=h.outbound.at(-1).requestId;
  h.state([{...successor,globalJobId:undefined},other]);h.result(id,"submitted");
  h.none();
  assert.equal(h.element("notice").textContent,"原任务 old-a · "+waiting);
  assert.equal(h.outbound.filter(m=>m.command==="experimentAction").length,1);
});

test("a submitted receipt never follows a newer command or a different Worker in the same logical job",()=>{
  for(const row of [{...successor,commandId:"newer-retry"},{...successor,workerId:"other-worker"}]){
    const h=harness(), id=h.start();
    h.state([row,other]);h.result(id,"submitted");
    h.none();
    assert.equal(h.element("notice").textContent,"原任务 old-a · "+waiting);
    assert.equal(h.outbound.filter(m=>m.command==="experimentAction").length,1);
  }
  const h=harness(), id=h.start();
  h.state([successor,other]);
  h.result(id,"submitted",waiting,false,1,null);
  h.none();
  assert.equal(h.element("notice").textContent,"原任务 old-a · "+waiting);
});
function productionBridge(){
  const bridgePath=path.join(__dirname,"..","src","extension","ExperimentActions.ts");
  const compiled=ts.transpileModule(fs.readFileSync(bridgePath,"utf8"),{fileName:bridgePath,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={},module={exports};
  vm.runInNewContext(compiled,{exports,module,require:id=>{
     if(id==="node:crypto")return {randomUUID:()=>"own-bridge-request"};
     if(id==="../features/DistributedPlanQueue")return {canonicalProjectId:()=>projectId};
     throw Error("Unexpected bridge dependency "+id);
  }},{timeout:1500});
  return module.exports;
}
test("actual Action bridge forwards only the final matching transfer identity; unknown and wrong routes cannot attach it",async()=>{
  for(const [action, status, expected] of [["transfer","submitted",true],["transfer","unknown",false],["retry","submitted",false]]){
    const bridge=productionBridge(), target={workerId:"new-worker",commandId:"new-a"};
    const own={root,generation:1}, original={...job,status:action==="retry"?"failed":"queued"};
    const host={
      client:{},captureProjectContext:()=>own,projectContextIsCurrent:x=>x===own,
      loadDistributedQueue:async()=>({plans:[{id:workflowId,projectId,planFile,jobs:[original]}]}),
      handleMessage:async message=>{
        const x={transferTarget:target};
        assert.equal(bridge.receiveExperimentStatus(host,"different-request","submitted",message.command,"incorrect",x),false);
        assert.equal(bridge.receiveExperimentStatus(host,message.clientActionId,"submitted","other-command","incorrect",x),false);
        assert.equal(bridge.receiveExperimentStatus(host,message.clientActionId,"running",message.command,"not final",x),true);
        assert.equal(bridge.receiveExperimentStatus(host,message.clientActionId,status,message.command,"final",x),true);
        assert.equal(bridge.receiveExperimentStatus(host,message.clientActionId,"submitted",message.command,"duplicate",
          {transferTarget:{workerId:"other-worker",commandId:"bad"}}),true);
      }
    };
    let answer;
    await bridge.experimentAction(host,{root,projectGeneration:1,requestId:"own-ui",action,
      target:{workerId:job.workerId,commandId:job.commandId,workflowId,projectId,planFile,index:0}}, {}, a=>{answer=JSON.parse(JSON.stringify(a));});
    assert.equal(answer.status,status);
    assert.equal(answer.message,"final");
    assert.deepEqual(answer.transferTarget,expected?target:undefined);
  }
});
