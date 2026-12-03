import { isDeepStrictEqual } from "node:util";

export type TuningScalar = string | number | boolean | { yamlType: "integer" | "float"; value: string };
export interface TuningTarget {
  nodeId: string; planFile: string; commit: string; planRevision: string;
  rows: { index: number; identity: string; parameters: Record<string, unknown> }[];
}

function scalar(value: unknown): value is TuningScalar {
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const typed = value as Record<string, unknown>;
  return Object.keys(typed).length === 2 && (typed.yamlType === "integer" || typed.yamlType === "float") && typeof typed.value === "string" && !!typed.value;
}

/** Match explicit values against the PLAN parser's typed rows; no coercion or invented rows. */
export function researchTuningDraft(targets: TuningTarget[], input: {
  seed: number; fixed: Record<string, unknown>; vary: Record<string, unknown[]>; budget: number; perNodeBudget?: Record<string, number>;
}) {
  if (!Number.isSafeInteger(input.seed) || !Number.isSafeInteger(input.budget) || input.budget < 0 || !input.fixed || !input.vary ||
      Array.isArray(input.fixed) || Array.isArray(input.vary) || typeof input.fixed !== "object" || typeof input.vary !== "object")
    throw new Error("请明确选择单 seed、条件和预算。");
  const fixed = input.fixed, vary = input.vary, keys = [...Object.keys(fixed), ...Object.keys(vary)];
  if (new Set(keys).size !== keys.length || keys.some(key => !key) || Object.values(fixed).some(value => !scalar(value)) ||
      Object.values(vary).some(values => !Array.isArray(values) || !values.length || values.some(value => !scalar(value)) || values.some((value, index) => values.slice(0, index).some(other => isDeepStrictEqual(value, other)))))
    throw new Error("固定条件与可变维度必须是不同的有效标量；候选值不能重复。");
  if ("seed" in vary || "seed" in fixed && !isDeepStrictEqual(fixed.seed, input.seed)) throw new Error("本轮只能使用所选单 seed。");
  if (input.perNodeBudget !== undefined && (!input.perNodeBudget || typeof input.perNodeBudget !== "object" || Array.isArray(input.perNodeBudget))) throw new Error("节点预算无效。");
  const nodeCaps = input.perNodeBudget || {};
  if (Object.entries(nodeCaps).some(([id, cap]) => !targets.some(target => target.nodeId === id) || !Number.isSafeInteger(cap) || cap < 0)) throw new Error("节点预算无效。");
  if (new Set(targets.map(target => target.nodeId)).size !== targets.length) throw new Error("目标节点重复。");
  const combinations = Object.entries(vary).reduce<Record<string, unknown>[]>((rows, [key, values]) => rows.flatMap(row => values.map(value => ({ ...row, [key]: value }))), [{ ...fixed }]);
  return combinations.flatMap(condition => targets.map(target => {
    const matches = target.rows.filter(row => {
      if ("seed" in row.parameters && !isDeepStrictEqual(row.parameters.seed, input.seed)) return false;
      return Object.entries(condition).every(([key, value]) => key === "seed" && !Object.hasOwn(row.parameters, key) || Object.hasOwn(row.parameters, key) && isDeepStrictEqual(row.parameters[key], value));
    });
    if (!matches.length) return { nodeId: target.nodeId, planFile: target.planFile, commit: target.commit, planRevision: target.planRevision, condition, status: "missing" as const, rows: [] };
    if (matches.length > 1) return { nodeId: target.nodeId, planFile: target.planFile, commit: target.commit, planRevision: target.planRevision, condition, status: "ambiguous" as const, rows: matches };
    return { nodeId: target.nodeId, planFile: target.planFile, commit: target.commit, planRevision: target.planRevision, condition, status: "ready" as const, rows: matches };
  }));
}

/** Deterministic recommendations preserve all matches; reusable evidence costs no new-run budget. */
export function researchTuningPlan(rows: any[], budget: number, caps: Record<string, number> = {}) {
  const selected: any[] = [], reusable: any[] = [], alternatives: any[] = [], counts = new Map<string, number>(), seen = new Set<string>();
  for (const row of rows) {
    if (row.status !== "ready" || row.rows.length !== 1) continue;
    const value = { nodeId: row.nodeId, planFile: row.planFile, index: row.rows[0].index, commit: row.commit,
      planRevision: row.planRevision, identity: row.rows[0].identity, parameters: row.rows[0].parameters,
      ...(row.suggestionId ? { suggestionId: row.suggestionId } : {}), ...(row.resources || {}), ...(row.needsResources ? { needsResources: true } : {}) };
    const key = JSON.stringify([row.nodeId, row.planFile, row.rows[0].index]);
    if (seen.has(key)) { alternatives.push({ ...value, reason: "duplicate" }); continue; }
    seen.add(key);
    if (row.reusable?.length) { reusable.push({ ...value, runs: row.reusable }); continue; }
    const reason = row.blocked ? "running_or_unknown" : selected.length >= budget ? "round_budget" : (counts.get(row.nodeId) || 0) >= (caps[row.nodeId] ?? budget) ? "node_budget" : "";
    if (reason) { alternatives.push({ ...value, reason }); continue; }
    selected.push(value); counts.set(row.nodeId, (counts.get(row.nodeId) || 0) + 1);
  }
  return { selected, reusable, alternatives, budget, perNodeBudget: caps };
}

/** Show all actual unspecified PLAN dimensions rather than implying cross-node equivalence. */
export function researchTuningDifferences(rows: any[], specified: string[]) {
  const groups = new Map<string, any[]>();
  for (const row of rows) if (row.status === "ready" && row.rows.length === 1) {
    const key = JSON.stringify(row.condition), group = groups.get(key) || [];
    group.push(row); groups.set(key, group);
  }
  return [...groups.values()].flatMap(group => {
    if (group.length < 2) return [];
    const keys = [...new Set(group.flatMap(row => Object.keys(row.rows[0].parameters)))].filter(key => !specified.includes(key)).sort();
    const dimensions = keys.flatMap(key => {
      const values = group.map(row => ({ nodeId: row.nodeId, present: Object.hasOwn(row.rows[0].parameters, key),
        ...(Object.hasOwn(row.rows[0].parameters, key) ? { value: row.rows[0].parameters[key] } : {}) }));
      return values.some(value => value.present !== values[0].present || !isDeepStrictEqual(value.value, values[0].value)) ? [{ key, values }] : [];
    });
    return dimensions.length ? [{ condition: group[0].condition, dimensions }] : [];
  });
}
