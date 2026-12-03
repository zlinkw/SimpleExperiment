import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import type { ResearchRound } from "./ResearchRounds";
import { researchWeightReferences } from "./ResearchRetirement";

/** The closure reports the user selections and registered references; it performs no operation. */
export function researchClosurePreview(round: ResearchRound, choices: { nodeId: string; action: string }[]) {
  if (!Array.isArray(choices) || new Set(choices.map(item => item.nodeId)).size !== choices.length || choices.some(item => !round.nodes.some(node => node.id === item.nodeId) || !["promote", "retain", "cleanup"].includes(item.action))) throw new Error("请选择本轮中不重复的节点和收束方式。");
  return choices.map(choice => {
    const node = round.nodes.find(value => value.id === choice.nodeId)!;
    return { ...choice, name: node.name, kind: node.kind, binding: node.codeBinding, weights: (node.weights || []).map(weight => ({ ...weight, sharing: researchWeightReferences(round, node.id, weight.path) })),
      next: choice.action === "promote" ? [{ tool: "research_git_integration", known: { roundId: round.id, nodeId: node.id, action: "start" }, needs: ["targetNodeId", "targetRoot", "confirm"] }] : choice.action === "cleanup" ? [{ tool: "research_retire_references", known: { roundId: round.id, nodeId: node.id }, needs: ["local", "remote", "confirm"] }, ...(node.weights || []).map(weight => ({ tool: "research_retire_weights", known: { roundId: round.id, nodeId: node.id, path: weight.path, ...(weight.runId ? { runId: weight.runId } : {}) }, needs: ["locations", "confirm"] }))] : [], locations: { tool: "research_locations", known: { roundId: round.id, nodeId: node.id } } };
  });
}

/** Inspect exactly the explicitly named local file; no path is copied or altered. */
export async function freezeLocalFile(root: string, relative: string) {
  if (!relative || path.isAbsolute(relative) || path.win32.isAbsolute(relative) || relative.includes("\\") || relative.split("/").some(part => !part || part === "." || part === "..")) throw new Error("请选择项目内准确的相对文件路径。");
  const full = path.resolve(root, relative), canonicalRoot = fs.realpathSync(root), real = fs.realpathSync(full), inside = path.relative(canonicalRoot, real);
  if (!inside || inside === ".." || inside.startsWith(".." + path.sep) || path.isAbsolute(inside)) throw new Error("冻结文件不在所选分支内。");
  const before = fs.statSync(real); if (!before.isFile()) throw new Error("冻结来源不是普通文件。");
  const hash = crypto.createHash("sha256"); for await (const chunk of fs.createReadStream(real)) hash.update(chunk);
  const after = fs.statSync(real);
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || fs.realpathSync(full) !== real) throw new Error("文件读取期间变化，请重试预览。");
  return { path: relative, location: "local", bytes: after.size, sha256: hash.digest("hex") };
}

/** Parse the exact bytes whose identity is checked; subsequent path changes cannot alter this text. */
export function readFrozenPlan(root: string, relative: string) {
  if (!relative || path.isAbsolute(relative) || path.win32.isAbsolute(relative) || relative.includes("\\") || relative.split("/").some(part => !part || part === "." || part === "..")) throw new Error("请选择项目内准确的相对 PLAN 路径。");
  const canonicalRoot = fs.realpathSync(root), full = path.resolve(root, relative), real = fs.realpathSync(full), inside = path.relative(canonicalRoot, real);
  if (!inside || inside === ".." || inside.startsWith(".." + path.sep) || path.isAbsolute(inside)) throw new Error("PLAN 不在所选分支内。");
  const before = fs.statSync(real); if (!before.isFile()) throw new Error("PLAN 不是普通文件。");
  const bytes = fs.readFileSync(real), after = fs.statSync(real);
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || fs.realpathSync(full) !== real || bytes.length !== after.size) throw new Error("PLAN 读取期间变化，请重新预览。");
  return { identity: { path: relative, location: "local", bytes: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") }, text: bytes.toString("utf8") };
}
