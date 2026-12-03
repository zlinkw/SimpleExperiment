const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
require("../_helpers/registerTsRequire");
const { readResearchRounds, changeResearchRounds } = require("../../src/features/ResearchRounds.ts");

test("one declaration resolves forward references and retries without duplicate nodes; derivation keeps history", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "b68-declaration-")), file = path.join(root, "rounds.json");
  const base = { root, branch: "main", commit: "a".repeat(40), dirty: false };
  const req = { action: "declareRound", revision: 0, requestId: "stable", name: "第一轮", baseline: { name: "基线" }, baselineVersion: base,
    nodes: [ { key: "AB", name: "A+B", kind: "combination", sources: ["A", "B"] }, { key: "A", name: "A", kind: "innovation", sources: [] }, { key: "B", name: "B", kind: "innovation", sources: [] } ] };
  let state = await changeResearchRounds(file, root, req, () => {});
  const round = state.rounds[0], [baseline, combination, a, b] = round.nodes;
  assert.deepEqual(combination.sources, [a.id, b.id]); assert.equal(combination.baselineId, baseline.id);
  const retry = await changeResearchRounds(file, root, { ...req, baselineVersion: undefined }, () => {});
  assert.deepEqual(retry, state);
  await assert.rejects(changeResearchRounds(file, root, { ...req, name: "不同请求" }, () => {}), /不同轮次/);
  const cycle = { ...req, requestId: "cycle", revision: state.revision, nodes: [{ key: "x", name: "x", kind: "combination", sources: ["x", "A"] }, req.nodes[1]] };
  await assert.rejects(changeResearchRounds(file, root, cycle, () => {}), /循环/);
  const binding = { branchRoot: root, commit: "b".repeat(40), baselineCommit: base.commit, sources: [] };
  state = await changeResearchRounds(file, root, { action: "bindCode", revision: state.revision, roundId: round.id, nodeId: a.id, binding }, () => {});
  state = await changeResearchRounds(file, root, { action: "deriveNode", revision: state.revision, roundId: round.id, nodeId: a.id, name: "A2" }, () => {});
  const a2 = state.rounds[0].nodes.at(-1);
  assert.deepEqual(a2.derivedFrom, { nodeId: a.id, root, commit: binding.commit });
  assert.deepEqual(readResearchRounds(file, root), state); assert.equal(state.rounds[0].nodes.find(n => n.id === a.id).codeBinding.commit, binding.commit);
});
