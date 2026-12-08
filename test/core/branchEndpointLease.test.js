"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
require("../_helpers/registerTsRequire");
const { normalizeResourceTarget, resourceTargetsConflict } = require("../../src/core/ResourceOperationLease.ts");

test("live transfers with an unresolved alias guard only overlapping branch paths", () => {
  const make = (server, target, endpointResolved = false) => normalizeResourceTarget({
    server, project: "/projects", target, endpointResolved,
  });
  const current = make("worker.example:2222", "/projects/branch/output", true);
  const unknown = make("old-alias:22", "/projects/branch");
  assert.equal(resourceTargetsConflict([current], [unknown], true), true);
  assert.equal(resourceTargetsConflict([unknown], [current], true), false);
  assert.equal(resourceTargetsConflict([current], [make("old-alias:22", "/projects/other")], true), false);
  assert.equal(resourceTargetsConflict([current], [make("different.example:2222", "/projects/branch", true)], true), false);
});
