const test = require("node:test");
const assert = require("node:assert/strict");
const { RealtimeTunnelClient } = require("../../dist/tunnel/RealtimeTunnelClient");
const { RequestBudget, defaultRequestBudgetConfig } = require("../../dist/tunnel/RequestBudget");
const fields = require("../../dist/tunnel/GpuProcessFields");

test("GPU field selection is consistent on current HTTP clients and new event streams", () => {
  const client = new RealtimeTunnelClient({localHost:"127.0.0.1", localPort:32105},
    new RequestBudget(defaultRequestBudgetConfig));
  const check = expected => {
    assert.equal(client.http.headers(false)["X-Simple-Gpu-Fields"], expected);
    assert.equal(client.http.headers(true)["X-Simple-Gpu-Fields"], expected);
    assert.equal(client.headers()["X-Simple-Gpu-Fields"], expected);
  };
  check("pid,name,memoryMb");
  fields.configureGpuProcessFields(["command", "user", "user", "cwd"]);
  check("user,command");
  assert.equal(fields.configureGpuProcessFields(["user", "command"]), false);
  fields.configureGpuProcessFields([]);
  check("none");
  fields.configureGpuProcessFields(["pid","name","memoryMb"]);
});

test("a settings change never resumes a paused, offline or polling endpoint", async () => {
  const client = new RealtimeTunnelClient({localHost:"127.0.0.1", localPort:32105},
    new RequestBudget(defaultRequestBudgetConfig));
  let connections = 0;
  client.connect = async () => { connections++; };
  for (const status of ["paused","disconnected","polling"]) {
    client.status = status;
    await client.refreshGpuSubscription();
    assert.equal(client.status, status);
  }
  assert.equal(connections, 0);
  client.status = "sse";
  await client.refreshGpuSubscription();
  assert.equal(connections, 1);
});
