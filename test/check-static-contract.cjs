// Shared in-process runner for the real CLI source. It captures only process
// arguments and output; filesystem and all imported modules stay real.
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const path = require('node:path');
const script = path.resolve(__dirname, '../scripts/check-static.js');

function run(project, args = []) {
  const stdout = [], stderr = [];
  const childProcess = { argv: [process.execPath, script, '--project', project, ...args], exitCode: undefined };
  const logger = { log: (...values) => stdout.push(values.join(' ')), error: (...values) => stderr.push(values.join(' ')) };
  const source = fs.readFileSync(script, 'utf8');
  const module = { exports: {} };
  new vm.Script(source, { filename: script }).runInNewContext({ require: createRequire(script), module,
    exports: module.exports, __filename: script, __dirname: path.dirname(script), process: childProcess, console: logger });
  return { stdout: stdout.join('\n'), stderr: stderr.join('\n'), status: childProcess.exitCode };
}
module.exports = { run, script };
