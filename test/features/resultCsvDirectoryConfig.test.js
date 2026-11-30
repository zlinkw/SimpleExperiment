const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { readSource } = require("../_helpers/sourceReader");

const extension = readSource("src/extension.ts");

test("local path validation rejects roots, absolute paths, and traversal", () => {
  const start = extension.indexOf("function normalizeResultCsvDir(");
  const end = extension.indexOf("function resultCsvDirSafe()", start);
  assert.ok(start > 0 && end > start);
  const normalize = Function("path", `${extension.slice(start, end)}; return normalizeResultCsvDir;`)(path);
  assert.equal(normalize("custom\\csv\\"), "custom/csv");
  assert.throws(() => normalize(""), /不能为空/);
  assert.throws(() => normalize("."), /工作区根目录/);
  assert.throws(() => normalize("../outside"), /不能离开工作区/);
  assert.throws(() => normalize("C:/outside"), /相对路径/);
  assert.throws(() => normalize("/outside"), /相对路径/);
});
