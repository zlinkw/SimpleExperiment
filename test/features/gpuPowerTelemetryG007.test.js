'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), { spawnSync } = require('node:child_process');
const vm = require('node:vm');
require('../_helpers/registerTsRequire');
test('GPU telemetry carries power and retains cards when power is unavailable', () => {
  const result = spawnSync('python', ['-B', '-X', 'utf8', path.join(__dirname, 'gpuPowerTelemetryG007.fixture.py')],
    { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  assert.ifError(result.error); assert.equal(result.status, 0, result.stdout + result.stderr);
});
test('the current GPU details render the reported wattage', () => {
  const {createExperimentResources}=require('../../src/ui/ExperimentResources.ts');
  const document={addEventListener(){}};
  const api=vm.runInNewContext('('+createExperimentResources.toString()+')',{document,window:{...document,localStorage:{getItem:()=>null}}})();
  api.bind({post(){},refresh(){},openTask(){}});
  api.update({workspace:{root:'test'},projectGeneration:1,setup:{workerTunnels:[{id:'w'}]},gpu:{w:{updatedAt:new Date().toISOString(),gpus:[{index:2,temperature:73,powerWatts:253.56,processes:[]}]}}},[]);
  assert.match(api.gpu(),/253\.56 W/);
});
test('both GPU presentation mappers retain numeric power, including zero', () => {
  for (const module of ['../../src/ui/WebviewRenderState.legacy.ts', '../../src/ui/renderState/RenderStateMapper.ts']) {
    const normalize = require(module).normalizeGpuRow;
    assert.equal(normalize({index: 2, powerWatts: 253.56}).powerWatts, 253.56);
    assert.equal(normalize({index: 2, power_draw: 0}).powerWatts, 0);
    assert.equal(normalize({index: 2}).powerWatts, undefined);
  }
});
