const assert = require("node:assert/strict");
const path = require("node:path");

function verifyJsoncRuntime(entry) {
  const parser = require(path.resolve(entry));
  const source = '{\n  // comment\n  "value": 1,\n}';
  assert.deepEqual(parser.parse(source), { value: 1 });
  const formatted = parser.applyEdits(source, parser.format(source, undefined, { insertSpaces: true, tabSize: 2 }));
  assert.deepEqual(parser.parse(formatted), { value: 1 });
  const changed = parser.applyEdits(source, parser.modify(source, ["value"], 2, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
  assert.deepEqual(parser.parse(changed), { value: 2 });
}

module.exports = { verifyJsoncRuntime };
