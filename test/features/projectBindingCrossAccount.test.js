"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { projectRemoteBindingConflict } = require("../../src/project/ProjectRemoteBindings.ts");

test("the same server and absolute directory conflict across SSH accounts", () => {
  const other = [{ root: "D:/other/project", workers: [{ id: "other", workerHost: "host.example", workerUser: "alice",
    agentProjectDir: "/srv/projects", projectWorkDir: "/srv/projects/shared" }] }];
  const target = { id: "worker", host: "host.example", port: 22, user: "bob", remotePath: "/srv/projects/shared/out" };
  assert.match(projectRemoteBindingConflict("D:/current", [target], other), /shared/);
  assert.equal(projectRemoteBindingConflict("D:/current", [{ ...target, remotePath: "/srv/projects/independent" }], other), undefined);
  assert.equal(projectRemoteBindingConflict("D:/current", [{ ...target, host: "other.example" }], other), undefined);
  assert.match(projectRemoteBindingConflict("D:/current", [{ ...target, remotePath: "/" }], other), /shared/);
  const rootParent = [{ root: "D:/other/project", workers: [{ id: "other", workerHost: "host.example",
    agentProjectDir: "/", projectWorkDir: "/project" }] }];
  assert.match(projectRemoteBindingConflict("D:/current", [{ ...target, remotePath: "/project/out" }], rootParent), /\/project/);
  assert.equal(projectRemoteBindingConflict("D:/current", [{ ...target, remotePath: "/independent" }], rootParent), undefined);
});

test("a normalized default port does not hide a conflict through the same SSH alias", () => {
  const other = [{ root: "D:/other/project", workers: [{ id: "other", workerHost: "shared-alias",
    agentProjectDir: "/srv/projects", projectWorkDir: "/srv/projects/shared" }] }];
  const target = { id: "worker", host: "shared-alias", networkHost: "host.example", port: 2222,
    remotePath: "/srv/projects/shared/output", sshBinding: { alias: "shared-alias", requestedPort: 22 } };
  assert.match(projectRemoteBindingConflict("D:/current", [target], other), /shared/);
  assert.equal(projectRemoteBindingConflict("D:/current", [{ ...target, remotePath: "/srv/projects/independent" }], other), undefined);
});
