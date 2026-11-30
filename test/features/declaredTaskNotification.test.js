"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
require("../_helpers/registerTsRequire");
const { completionIdentity, hasTrustedTerminalProof, hasVerifiedCompletion, trustedTerminalProofFor } = require("../../src/features/VerifiedCompletion.ts");

test("completion notification binds exact task proof and keeps artifact readiness separate", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/extension/legacy.ts"), "utf8");
  const tree = ts.createSourceFile("legacy.ts", source, ts.ScriptTarget.Latest, true);
  const cls = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "RealtimeTunnelPanelProvider");
  const method = cls.members.find(node => node.name?.getText(tree) === "declaredTaskCompletionMessages");
  assert.ok(method);
  const code = ts.transpileModule("class Host {" + method.getText(tree) + "}; Host", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Host = vm.runInNewContext(code, { hasTrustedTerminalProof, hasVerifiedCompletion });
  const host = new Host(), plan = { id: "run", projectId: "project", planFile: "p.yaml", jobs: [] };
  const before = { index: 0, commandId: "cmd", workerId: "worker", outputDir: "work/p", command: "run", outputs: [], lifecycleProtocol: 2, status: "running" };
  const after = { ...before, status: "completed", trustedTerminalProof: trustedTerminalProofFor(plan, before, "completed", Date.now(), true) };
  const previous = { plans: [{ ...plan, jobs: [before] }] }, next = { plans: [{ ...plan, jobs: [after] }] };
  const notices = host.declaredTaskCompletionMessages("/project/branch", previous, next);
  assert.equal(notices.length, 1); assert.match(notices[0], /\/project\/branch.*p\.yaml.*cmd.*worker.*work\/p/); assert.match(notices[0], /产物尚未确认/);
  assert.equal(host.declaredTaskCompletionMessages("/project/branch", next, next).length, 0);
  const verified = { ...after, verifiedCompletion: { schemaVersion: 1, identity: completionIdentity(plan, after),
    verifiedAt: new Date().toISOString(), exitCode: 0 } };
  const completed = { plans: [{ ...plan, jobs: [verified] }] };
  const artifactNotice = host.declaredTaskCompletionMessages("/project/branch", next, completed);
  assert.equal(artifactNotice.length, 1); assert.match(artifactNotice[0], /声明产物已确认/);
  assert.equal(host.declaredTaskCompletionMessages("/project/branch", completed, completed).length, 0);
  const falseProof = { ...after, trustedTerminalProof: { ...after.trustedTerminalProof, identity: completionIdentity(plan, { ...after, commandId: "other" }) } };
  assert.equal(host.declaredTaskCompletionMessages("/project/branch", previous, { plans: [{ ...plan, jobs: [falseProof] }] }).length, 0);
});
