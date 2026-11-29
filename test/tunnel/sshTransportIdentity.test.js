require('../_helpers/registerTsRequire');
const assert = require("node:assert/strict");
const test = require("node:test");

const { parseLocalSshConfig } = require("../../src/tunnel/LocalSshConfig.ts");
const {
  buildSftpServerOptions,
  resolveSshTransportIdentity,
} = require("../../src/tunnel/SshTransportIdentity.ts");

const servers = parseLocalSshConfig(`
Host NWPU5
  HostName 10.68.10.238
  User simple
  IdentityFile C:/Users/ZLK/.ssh/simple

Host campus
  HostName 10.12.34.56
`, "C:/Users/ZLK/.ssh/config");

test("Plugin address wins over a stale configured alias", () => {
  const identity = resolveSshTransportIdentity({
    id: "nwpu5",
    label: "NWPU5",
    sshConfigAlias: "NWPU5",
    host: "10.68.10.238",
    transferHost: "10.68.10.238",
    resolvedHost: "10.68.10.238",
  }, { sshServers: servers });
  assert.equal(identity.transportHost, "10.68.10.238");
  assert.equal(identity.sshConfigHost, "");
  assert.equal(identity.sshConfigAlias, "");
  assert.equal(identity.networkHost, "10.68.10.238");
});

test("Saved manual address ignores OpenSSH and Xshell aliases", () => {
  const serversWithBoth = parseLocalSshConfig(`
Host saved-alias
  HostName 10.0.0.1

Host session-alias
  HostName 10.0.0.2
`);
  const identity = resolveSshTransportIdentity({
    sshConfigHost: "saved-alias",
    sessionName: "session-alias",
    host: "10.0.0.1",
  }, { sshServers: serversWithBoth, session: { name: "session-alias" } });
  assert.equal(identity.transportHost, "10.0.0.1");
  assert.equal(identity.source, "network_host");
});

test("Xshell session name does not override a manual address", () => {
  const identity = resolveSshTransportIdentity({
    id: "nwpu5",
    label: "NWPU5",
    host: "10.68.10.238",
  }, { sshServers: servers, session: { name: "NWPU5", host: "10.68.10.238" } });
  assert.equal(identity.transportHost, "10.68.10.238");
  assert.equal(identity.source, "network_host");
});

test("Manual address is not replaced with an OpenSSH Host alias", () => {
  const identity = resolveSshTransportIdentity({
    id: "remote",
    label: "remote",
    host: "10.68.10.238",
  }, { sshServers: servers });
  assert.equal(identity.transportHost, "10.68.10.238");
  assert.equal(identity.networkHost, "10.68.10.238");
});

test("SimpleSFTP options pass the manual address through every host field", () => {
  const target = {
    id: "nwpu5",
    label: "NWPU5",
    host: "10.68.10.238",
    user: "simple",
    port: 22,
    remotePath: "/data/custom-root",
  };
  const identity = resolveSshTransportIdentity(target, { sshServers: servers });
  const options = buildSftpServerOptions(target, identity);
  assert.equal(options.host, "10.68.10.238");
  assert.equal(options.sftpHost, "10.68.10.238");
  assert.equal(options.sshHost, "10.68.10.238");
  assert.equal(options.transferHost, "10.68.10.238");
  assert.equal(options.resolvedHost, "10.68.10.238");
  assert.equal(options.sshConfigHost, "");
  assert.equal(options.sshConfigAlias, "");
  assert.equal(options.networkHost, "10.68.10.238");
});

test("A target without an SSH alias falls back to its IP", () => {
  const identity = resolveSshTransportIdentity({
    id: "plain",
    label: "plain",
    host: "192.168.1.8",
  }, { sshServers: [] });
  assert.equal(identity.transportHost, "192.168.1.8");
  assert.equal(identity.sshConfigAlias, "");
  assert.equal(identity.networkHost, "192.168.1.8");
});

test("manual Worker address wins over stale OpenSSH and Xshell names", () => {
  const staleServers = parseLocalSshConfig("Host NWPU2\n  HostName 10.216.245.2\n");
  const identity = resolveSshTransportIdentity({
    id: "nwpu2",
    label: "NWPU2",
    host: "-",
    transferHost: "-",
    workerHost: "10.69.24.150",
    sshConfigAlias: "qgking.2",
  }, { sshServers: staleServers, session: { name: "qgking.2", host: "10.216.245.2" } });
  assert.equal(identity.transportHost, "10.69.24.150");
  assert.equal(identity.sshConfigAlias, "");
});

test("manual server address has priority over a legacy SFTP address", () => {
  const identity = resolveSshTransportIdentity({
    transferHost: "10.70.50.180",
    workerHost: "10.69.24.150",
    sshConfigAlias: "NWPU2",
  }, { sshServers: servers });
  assert.equal(identity.transportHost, "10.69.24.150");
  assert.equal(identity.sshConfigAlias, "");
});

test("legacy SFTP address remains a fallback when no server address is configured", () => {
  const identity = resolveSshTransportIdentity({ transferHost: "10.70.50.180" });
  assert.equal(identity.transportHost, "10.70.50.180");
});

test("branch SSH resolution preserves the original port and user precedence", async () => {
  require('../_helpers/registerTsRequire');
  const { resolveOpenSshBinding, assertOpenSshBinding } = require('../../src/tunnel/SshTransportIdentity.ts');
  const child = require("node:child_process"), original = child.execFile, calls = [];
  let hostname = "worker.example", defaultPort = "2222", identityFile = "/keys/research";
  child.execFile = (_command, args, _options, callback) => {
    calls.push(args);
    queueMicrotask(() => callback(null, `hostname ${hostname}\nuser researcher\nport ${args.includes("-p") ? args[args.indexOf("-p") + 1] : defaultPort}\nidentityfile ${identityFile}\n`, ""));
    return { on() {} };
  };
  try {
    const alias = await resolveOpenSshBinding({ host: "worker", user: "", port: 22 });
    assert.deepEqual(calls[0], ["-G", "--", "worker"]);
    assert.equal(alias.port, 2222); assert.equal(alias.user, "researcher");
    const hash = value => require("node:crypto").createHash("sha256").update(value).digest("hex");
    const expectedAuth = [["identityfile", hash("/keys/research")]];
    for (const [key, name] of [["envsshauthsock", "SSH_AUTH_SOCK"], ["envsshaskpass", "SSH_ASKPASS"], ["envsshskprovider", "SSH_SK_PROVIDER"]])
      if (process.env[name]) expectedAuth.push([key, hash(process.env[name])]);
    assert.deepEqual(alias.authentication, expectedAuth);
    await assertOpenSshBinding(alias);
    hostname = "changed.example";
    await assert.rejects(assertOpenSshBinding(alias), /SSH_BINDING_CHANGED/);
    hostname = "worker.example"; identityFile = "/keys/other";
    await assert.rejects(assertOpenSshBinding(alias), /SSH_BINDING_CHANGED/);
    identityFile = "/keys/research"; defaultPort = "22";
    assert.equal((await resolveOpenSshBinding({ host: "worker", port: 22 })).port, 22);
    const originalCall = calls.length;
    const explicit = await resolveOpenSshBinding({ host: "worker", user: "researcher", port: 2200 });
    assert.deepEqual(calls[originalCall], ["-G", "-p", "2200", "--", "researcher@worker"]);
    assert.equal(calls.length, originalCall + 1);
    assert.equal(explicit.port, 2200);
    assert.ok(calls.every(args => !args.includes("-o")));
  } finally { child.execFile = original; }
});
