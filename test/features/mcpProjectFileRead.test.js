const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
require("../_helpers/registerTsRequire");
const { ProjectGateway } = require("../../src/mcp/ProjectGateway.ts");

test("project file reading pages exact bytes and rejects paths outside its workspace", async () => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "g005-mcp-file-")), root = path.join(parent, "project");
  await fs.mkdir(root);
  const expected = Buffer.alloc(256 * 1024 + 3, 0xe7);
  await fs.writeFile(path.join(root, "artifact.bin"), expected);
  await fs.writeFile(path.join(parent, "outside"), "outside", "utf8");
  const gateway = new ProjectGateway({ root: () => root, workers: () => [], store: { get: () => undefined }, methods: () => ({}) });
  assert.ok((await gateway.catalog()).some(tool => tool.name === "project_file_read"));
  const first = await gateway.call("project_file_read", { path: "artifact.bin" });
  assert.equal(first.nextOffset, 256 * 1024);
  await assert.rejects(gateway.call("project_file_read", { path: "artifact.bin", offset: first.nextOffset }), /VERSION_REQUIRED/);
  const second = await gateway.call("project_file_read", { path: "artifact.bin", offset: first.nextOffset, version: first.version });
  assert.equal(second.nextOffset, null);
  assert.deepEqual(Buffer.concat([Buffer.from(first.content, "base64"), Buffer.from(second.content, "base64")]), expected);
  await fs.appendFile(path.join(root, "artifact.bin"), Buffer.from([1]));
  await assert.rejects(gateway.call("project_file_read", { path: "artifact.bin", offset: first.nextOffset, version: first.version }), /MCP_PROJECT_FILE_CHANGED/);
  await assert.rejects(gateway.call("project_file_read", { path: "../outside" }), /MCP_PROJECT_FILE_REQUIRED/);
  await assert.rejects(gateway.call("project_file_read", { path: "." }), /MCP_PROJECT_FILE_REQUIRED/);
  await assert.rejects(gateway.call("project_file_read", { path: "artifact.bin", offset: expected.length + 2 }), /OFFSET_INVALID/);
  let reads = 0;
  const switched = new ProjectGateway({ root: () => ++reads < 3 ? root : parent, workers: () => [], store: { get: () => undefined }, methods: () => ({}) });
  await assert.rejects(switched.call("project_file_read", { path: "artifact.bin" }), /MCP_WORKSPACE_CHANGED/);
});
