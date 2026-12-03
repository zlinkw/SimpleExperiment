import * as path from "node:path";
import type { ResearchRound } from "./ResearchRounds";

/** References are limited to the recorded round; other projects and undeclared uses remain unknown. */
export function researchWeightReferences(round: ResearchRound, nodeId: string, file: string) {
  const node = round.nodes.find(row => row.id === nodeId);
  if (!node || !node.weights?.some(weight => weight.path === file)) throw new Error("该节点没有此权重引用。");
  const usesSource = (id: string, visited = new Set<string>()): boolean => {
    if (visited.has(id)) return false;
    visited.add(id);
    const current = round.nodes.find(row => row.id === id);
    return !!current && (current.sources.includes(nodeId) || current.sources.some(source => usesSource(source, visited)));
  };
  const rootFor = (row: typeof node) => row.codeBinding?.branchRoot || row.baselineVersion?.root;
  const canonical = (value: string) => process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  const nodeRoot = rootFor(node);
  const references = round.nodes.filter(row => row.id !== nodeId && row.weights?.some(weight => weight.path === file))
    .map(row => ({ id: row.id, name: row.name, kind: row.kind, relation: "declared-path",
      sameRoot: !!nodeRoot && !!rootFor(row) && canonical(nodeRoot) === canonical(rootFor(row)!) }));
  const combinations = round.nodes.filter(row => row.kind === "combination" && row.id !== nodeId && usesSource(row.id))
    .map(row => ({ id: row.id, name: row.name, relation: "source" }));
  return { path: file, references, combinations, sharedInRound: references.length > 0 || combinations.length > 0,
    knownSharedLocal: references.some(row => row.sameRoot),
    limitation: "仅依据本轮登记的同路径和组合来源；组合来源不证明实际引用权重，跨项目、未登记引用及不同位置是否同一文件未核实。各位置字节分别列示，不累加别名。" };
}
