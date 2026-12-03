import { isDeepStrictEqual } from "node:util";
import { readCsv } from "../results/ProjectResultTables";

export type MetricSelector = { format: "json"; path: string[] } | { format: "csv"; column: string; row: number };

/** Select exactly the requested numeric value; no metric names or aggregation are inferred. */
export function readComparisonMetric(text: string, selector: MetricSelector): number {
  let value: unknown;
  if (selector.format === "json") {
    if (!Array.isArray(selector.path) || !selector.path.length || selector.path.some(key => typeof key !== "string" || !key)) throw new Error("请选择 JSON 指标的准确路径。");
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
    for (const key of selector.path) {
      if (!value || typeof value !== "object" || !Object.hasOwn(value, key)) throw new Error("结果文件缺少所选指标路径。");
      value = (value as Record<string, unknown>)[key];
    }
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("所选 JSON 指标不是有限数值。");
    return value;
  }
  if (selector.format !== "csv" || !selector.column || !Number.isSafeInteger(selector.row) || selector.row < 0) throw new Error("请选择 CSV 指标列和零起始数据行。");
  const table = readCsv(text.replace(/^\uFEFF/, ""));
  const columns = table.header.map((name, index) => name === selector.column ? index : -1).filter(index => index >= 0);
  if (columns.length !== 1 || selector.row >= table.rows.length) throw new Error("结果文件的指标列缺失、重复或行不存在。");
  const cell = table.rows[selector.row][columns[0]];
  if (typeof cell !== "string" || !cell.trim() || !Number.isFinite(Number(cell))) throw new Error("所选 CSV 指标不是有限数值。");
  return Number(cell);
}

/** Comparison requires the complete selected PLAN parameters, not only named filters. */
export function compareResearchPairs(rows: any[], pairs: { left: string; right: string }[]) {
  const byNode = new Map(rows.map(row => [row.nodeId, row]));
  return pairs.map(pair => {
    const left = byNode.get(pair.left), right = byNode.get(pair.right);
    if (!left || !right || left.status !== "observed" || right.status !== "observed") {
      const pending = [left, right].filter(row => !row || row.status !== "observed");
      const order = ["incomparable", "unavailable", "needs_condition", "needs_verification", "needs_plan", "reusable", "budget", "missing"];
      const status = order.find(value => pending.some(row => (row?.status || "missing") === value)) || "missing";
      return { ...pair, status, reasons: pending.map(row => ({ nodeId: row?.nodeId, status: row?.status || "missing", reason: row?.reason })) };
    }
    if (left.seed !== right.seed || !isDeepStrictEqual(left.parameters, right.parameters)) return { ...pair, status: "incomparable", reasons: [{ nodeId: left.nodeId, reason: "完整参数或 seed 不一致" }], leftParameters: left.parameters, rightParameters: right.parameters, leftSeed: left.seed, rightSeed: right.seed };
    return { ...pair, status: "comparable", leftValue: left.metric.value, rightValue: right.metric.value, difference: right.metric.value - left.metric.value };
  });
}
