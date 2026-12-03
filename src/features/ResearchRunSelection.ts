import { isDeepStrictEqual } from "node:util";
import { readPlanMatrix } from "../mcp/query/Plans";
import type { ResearchNode } from "./ResearchRounds";

/** Compare selected saved rows with both the current PLAN and the scheduler's actual expansion. */
export function selectResearchJobs(node: ResearchNode, planFile: string, fullPath: string, validation: any) {
  const selected = node.selections.filter(row => row.planFile === planFile);
  if (!selected.length) throw new Error("请先在节点选择此 PLAN 的参数行。");
  if (!validation || !Array.isArray(validation.jobs) || !Array.isArray(validation.existing)) throw new Error("Worker 未返回完整 PLAN 校验结果。");
  const matrix = readPlanMatrix(fullPath, true);
  const indices = new Set<number>();
  const jobs = selected.map(row => {
    if (indices.has(row.index) || matrix.identities?.[row.index] !== row.identity)
      throw new Error("节点所选参数或 PLAN 已变化，请重新选择。");
    indices.add(row.index);
    const matches = validation.jobs.filter((job: any) => Number(job.index) === row.index);
    if (matches.length !== 1) throw new Error("Worker 返回的所选任务不存在或身份不唯一。");
    const expected = matrix.preview.combinations[row.index];
    const observed = matches[0].matrix;
    if (!observed || typeof observed !== "object" || Array.isArray(observed)) throw new Error("Worker 未返回该任务的参数值。");
    const normalize = (value: any): any => value && typeof value === "object" && value.yamlType === "integer" ? Number(value.value)
      : value && typeof value === "object" && value.yamlType === "float" ? Number(value.value) : value;
    if (!isDeepStrictEqual(Object.fromEntries(Object.entries(expected).map(([key, value]) => [key, normalize(value)])), observed))
      throw new Error("Worker 展开的参数与所选 PLAN 不一致，未入队。");
    return matches[0];
  });
  const existing = validation.existing.filter((row: any) => indices.has(Number(row.index)));
  return { ...validation, jobs, job_count: jobs.length, fullPlanJobCount: validation.jobs.length, existing, existingCount: existing.length };
}
