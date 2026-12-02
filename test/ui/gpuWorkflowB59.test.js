const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
require('../_helpers/registerTsRequire');
const { renderPanelHtml } = require('../../src/ui/PanelHtml.ts');
function extract(file, name, globals) { const text=fs.readFileSync(path.join(__dirname,file),'utf8'), tree=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS); const node=tree.statements.find(x=>ts.isFunctionDeclaration(x)&&x.name?.text===name); assert.ok(node); return vm.runInNewContext('('+node.getText(tree)+')',globals); }
const fakeBrowser=extract('../features/panelRenderHealth.test.js','fakeBrowser',{assert});
const browser=extract('gpuMissingServerRows.test.js','browser',{fakeBrowser,vm,renderPanelHtml});
test('GPU view exposes only project-bound processes and compares selected real series',()=>{
  const b=browser(), state={setup:{workerTunnels:[{id:'w',enabled:true}]},gpu:{w:{source:'Worker telemetry',updatedAt:'sample',gpus:[{index:0,memoryTotalMb:32768,memoryUsedMb:10,processes:[{submittedByThisClient:true,submittedJobCommandId:'cmd'},{submittedJobCommandId:'external'}]},{index:1,memoryTotalMb:32768,memoryUsedMb:10},{index:2,memoryTotalMb:32768,memoryUsedMb:10}]}}};
  const taskButton=b.element('fakeTaskButton');taskButton.dataset.gpuTaskWorker='w';taskButton.dataset.gpuTaskCommand='cmd';
  const picks=[0,1,2].map(index=>{const input=b.element('pick'+index);input.dataset.gpuCompare='w::'+index;return input;});
  b.element('gpuDenseBody').querySelectorAll = selector => selector==='[data-gpu-task-command]' ? [taskButton] : selector==='[data-gpu-compare]' ? picks : [];
  b.render(state);b.context.gpuDenseState.expandedKey='w::0';b.render(state);
  const html=b.element('gpuDenseBody').innerHTML;assert.match(html,/data-gpu-task-command="cmd"/);assert.doesNotMatch(html,/data-gpu-task-command="external"/);assert.match(html,/data-gpu-compare="w::0"/);
  [...taskButton.listeners.get('click')].at(-1)();assert.equal(b.sent.at(-1).command,'inspectTaskStatus');assert.equal(b.sent.at(-1).workerId,'w');assert.equal(b.sent.at(-1).commandId,'cmd');
  b.element('gpuHistoryCompare').replaceChildren = (...nodes) => { b.element('gpuHistoryCompare').innerHTML = nodes.map(node => node.sourceHtml || '').join(''); };
  vm.runInContext("gpuHistoryMeta.bucketSeconds=10; gpuHistorySeriesCache.set('w::0',{serverId:'w',gpuId:'0',points:[{bucketEpoch:100,displayEpoch:100,sampledAt:'sample-a',imputed:false,memoryUsedMb:20,memoryTotalMb:100,gpuUtilPercent:40}]}); gpuHistorySeriesCache.set('w::1',{serverId:'w',gpuId:'1',points:[{bucketEpoch:110,timestamp:'bucket-b',imputed:false,memoryUsedMb:30,memoryTotalMb:100,gpuUtilPercent:60}]}); gpuHistorySeriesCache.set('w::2',{serverId:'w',gpuId:'2',points:[{bucketEpoch:200,timestamp:'bucket-c',imputed:false}]})",b.context);
  for(const input of picks){ input.checked=true;[...input.listeners.get('change')].at(-1)(); }
  assert.match(b.element('gpuHistoryCompare').innerHTML,/同一时间轴/); assert.equal(b.context.gpuHistoryCanvasSeries({dataset:{chartKind:'compare'}}).length,3);
  const tooltip=b.element('tooltip'),canvas={dataset:{chartKind:'compare'},parentElement:{querySelector:()=>tooltip},getBoundingClientRect:()=>({width:300,left:0})};
  b.context.updateGpuHistoryTooltip(canvas,{clientX:36});assert.match(tooltip.innerHTML,/采样 sample-a/);assert.match(tooltip.innerHTML,/时间桶 bucket-b/);assert.match(tooltip.innerHTML,/附近无采样/);
  picks[1].checked=false;[...picks[1].listeners.get('change')].at(-1)();assert.equal(b.context.gpuHistoryCanvasSeries({dataset:{chartKind:'compare'}}).length,2);
});

test('GPU history extrema report producer range and do not claim bucket timestamps as exact sampling',()=>{
  const b=browser(), series=[{serverId:'w',gpuId:'0',customWindow:true,points:[{bucketEpoch:100,imputed:false},{bucketEpoch:200,imputed:false}],extrema:{actualSamples:20,minFreeMb:{value:24576,sampledAt:null,bucketTimestamp:'bucket'},maxUtilPercent:{value:97,sampledAt:'sample',bucketTimestamp:'bucket'}}}];
  const summary=b.context.gpuHistoryTextSummary(series,'gpu');assert.match(summary,/历史实测样本 20/);assert.match(summary,/24576 MiB · 采样桶 bucket/);assert.match(summary,/97% · sample/);
  delete series[0].extrema;assert.match(b.context.gpuHistoryTextSummary(series,'gpu'),/未提供完整区间极值/);
});

test('capacity results follow GPU workspace scope, independent of task filters',()=>{
  const b=browser(), a={workspace:{root:'a'},setup:{workerTunnels:[{id:'w',enabled:true}]},gpu:{w:[]}};
  b.context.rememberGpuHistoryContext(a);b.render(a);b.element('gpuCapacityCount').value='2';b.element('gpuCapacityGiB').value='24';
  const click=()=>[...b.element('gpuCapacityQuery').listeners.get('click')][0]();const group=[{workerId:'w',matches:true,cards:[{gpu:'0',memoryTotalMb:32768,memoryUsedMb:8192,memoryFreeMb:24576,sampledAt:'now'}],observations:[],minFreeMb:24576}];
  click();const first=b.sent.at(-1);assert.equal(first.command,'inspectGpuCapacity');assert.equal(first.minFreeGiB,24);
  b.context.clearTaskInspection();b.context.acceptGpuCapacity({requestId:first.requestId,result:group});assert.match(b.element('gpuCapacityResult').innerHTML,/24576 MiB/);
  click();const pending=b.sent.at(-1);b.context.rememberGpuHistoryContext({...a,workspace:{root:'b'}});assert.match(b.element('gpuCapacityResult').textContent,/范围已变化/);
  b.context.acceptGpuCapacity({requestId:pending.requestId,result:group});assert.match(b.element('gpuCapacityResult').textContent,/范围已变化/);
});
