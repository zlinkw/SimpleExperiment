const path = require('node:path');
const fs = require('node:fs');
const bundledYaml = path.join(__dirname, '../dist/vendor/yaml/index.js');
const { parse } = require(fs.existsSync(bundledYaml) ? bundledYaml : 'yaml');

// This checks the local declaration only. The execution host still resolves
// every matrix value and validates the physical paths before submission.
function inspectCommandPlan(text, root) {
  let plan;
  try { plan = parse(text, { version: '1.1', uniqueKeys: false, mapAsMap: true, intAsBigInt: true }); }
  catch (error) { return [{ id: 'command_plan_invalid', message: 'PLAN YAML 无法解析：' + error.message,
    line: Number(error.linePos?.[0]?.line) || 1 }]; }
  if (!(plan instanceof Map)) return [{ id: 'command_plan_invalid', message: 'PLAN 必须是映射。' }];
  const errors = [];
  const lineOf = name => {
    const lines = String(text).split(/\r?\n/);
    let index = lines.findIndex(line => line.startsWith(name + ':'));
    if (index < 0) index = lines.findIndex(line => line.trimStart().startsWith(name + ':'));
    return index < 0 ? 1 : index + 1;
  };
  const fail = (message, field = '') => errors.push({ id: 'command_plan_invalid', message, line: lineOf(field) });
  for (const name of ['plan_id', 'name', 'command', 'output_dir'])
    if (typeof plan.get(name) !== 'string' || !plan.get(name).trim()) fail('缺少有效字段：' + name, name);
  if (typeof plan.get('plan_id') === 'string' && !/^[A-Za-z0-9._-]+$/.test(plan.get('plan_id').trim())) fail('plan_id 包含不支持的字符。', 'plan_id');
  const matrix = plan.has('matrix') ? plan.get('matrix') : new Map();
  if (!(matrix instanceof Map) || [...matrix].some(([key, values]) => typeof key !== 'string' || !key || !Array.isArray(values) || !values.length
    || values.some(value => !['string', 'number', 'boolean', 'bigint'].includes(typeof value)))) fail('matrix 必须是非空值列表的映射。', 'matrix');
  const outputs = plan.has('outputs') ? plan.get('outputs') : [];
  if (!Array.isArray(outputs) || outputs.some(value => typeof value !== 'string' || !value.trim())) fail('outputs 必须是路径字符串列表。', 'outputs');
  for (const name of ['worker', 'environment']) if (plan.has(name) && (typeof plan.get(name) !== 'string' || !plan.get(name).trim())) fail(name + ' 必须是非空字符串。', name);
  const gpu = plan.get('gpu');
  if (plan.has('gpu') && (!(typeof gpu === 'string' || typeof gpu === 'bigint' || (typeof gpu === 'number' && Number.isSafeInteger(gpu))) || !String(gpu).trim())) fail('gpu 必须是非空字符串或整数。', 'gpu');
  const paths = [['output_dir', plan.get('output_dir'), false], ['working_dir', plan.get('working_dir') || '.', true],
    ...(Array.isArray(outputs) ? outputs.map(value => ['outputs', value, false]) : [])];
  for (const [label, raw, allowRoot] of paths) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const value = raw.trim().replace(/\\/g, '/');
    if (value.startsWith('/') || /^[A-Za-z]:/.test(value) || value.split('/').includes('..') || (!allowRoot && !value.split('/').some(part => part && part !== '.'))) {
      errors.push({ id: 'command_path_invalid', message: label + ' 必须是项目内相对路径：' + raw, line: lineOf(label) });
      continue;
    }
    // Paths containing matrix variables are checked after expansion by the
    // execution host; a local literal can also be checked against symlinks.
    if (value.includes('{matrix.')) continue;
    const candidate = path.resolve(root, value);
    let existing = candidate;
    while (!fs.existsSync(existing) && path.dirname(existing) !== existing) existing = path.dirname(existing);
    try {
      const physicalRoot = fs.realpathSync(root), physical = path.resolve(fs.realpathSync(existing), path.relative(existing, candidate));
      const relative = path.relative(physicalRoot, physical);
      if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
        errors.push({ id: 'command_path_invalid', message: label + ' 经链接越出项目：' + raw, line: lineOf(label) });
      if (label === 'working_dir' && (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()))
        errors.push({ id: 'command_path_invalid', message: 'working_dir 在本机不存在或不是目录：' + raw, line: lineOf(label) });
    } catch (error) { fail(label + ' 无法检查：' + error.message, label); }
  }
  return errors;
}
module.exports = { inspectCommandPlan };
