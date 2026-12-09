import type { ResearchNode } from "./ResearchRounds";
const { parseDocument }: typeof import("yaml") = require("../vendor/yaml");
import { PLAN_YAML_OPTIONS } from "../core/PlanYaml";
import { isDeepStrictEqual } from "node:util";

export interface ResearchScheduleItem {
  id: string;
  nodeId: string;
  planFile: string;
  index: number;
  priority: number;
  minMemoryMb: number;
  cardCount: number;
  state: "pending" | "paused" | "excluded" | "submitting" | "queued" | "unknown";
  requestId?: string;
  rerunOf?: string;
  rowSnapshot?: { identity: string; parameters: Record<string, unknown>; commit?: string; planRevision?: string };
}

export interface ResearchSchedule {
  seed?: number;
  budget: number;
  items: ResearchScheduleItem[];
}

export interface ResearchCard {
  /** Identity obtained from the current target and GPU observation. */
  machine: string;
  workerId: string;
  gpuId: string;
  gpuUuid?: string;
  freeMb: number;
}

/** A plan is a proposal: the dispatch path must recheck each card and admission. */
export function allocateResearchCards<T extends { id: string; priority: number; minMemoryMb: number; cardCount: number; cards: ResearchCard[] }>(items: T[]) {
  const selected: ResearchCard[] = [];
  const conflicts = (card: ResearchCard) => selected.some(other => card.gpuUuid && other.gpuUuid
    ? card.gpuUuid === other.gpuUuid : card.machine === other.machine && card.gpuId === other.gpuId);
  return [...items].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)).map(item => {
    if (!Number.isSafeInteger(item.cardCount) || item.cardCount < 1 || !Number.isFinite(item.minMemoryMb) || item.minMemoryMb < 0)
      throw new Error("GPU 数量或显存要求无效。");
    const eligible = item.cards.filter(card => card.machine && card.workerId && card.gpuId &&
      Number.isFinite(card.freeMb) && card.freeMb >= item.minMemoryMb && !conflicts(card));
    const groups = new Map<string, ResearchCard[]>();
    for (const card of eligible) {
      const key = JSON.stringify([card.machine, card.workerId]), group = groups.get(key) || [];
      if (!group.some(other => card.gpuUuid && other.gpuUuid ? card.gpuUuid === other.gpuUuid : card.gpuId === other.gpuId)) group.push(card);
      groups.set(key, group);
    }
    const chosen = [...groups.values()].find(group => group.length >= item.cardCount)?.slice(0, item.cardCount) || [];
    if (!chosen.length) {
      return { id: item.id, cards: [] as ResearchCard[], reason: "可核实的空闲 GPU 或显存不足" };
    }
    selected.push(...chosen);
    return { id: item.id, cards: chosen };
  });
}

/** The selected row, including seed 0, must be an integer from the saved PLAN. */
export function researchScheduledRow(node: ResearchNode, item: ResearchScheduleItem, seed: number | undefined, command?: string) {
  const row = node.selections.find(value => value.planFile === item.planFile && value.index === item.index);
  if (!node.codeBinding) return { row, missing: "代码尚未绑定" };
  if (!row) return { missing: "参数行尚未选择" };
  if (item.rowSnapshot && (row.identity !== item.rowSnapshot.identity || !isDeepStrictEqual(row.parameters, item.rowSnapshot.parameters) || item.rowSnapshot.commit && item.rowSnapshot.commit !== node.codeBinding.commit)) return { row, missing: "待派项绑定的参数或代码已变化，请重新选择" };
  if (seed === undefined) return { row, missing: "尚未选择本轮 seed" };
  if (!Number.isSafeInteger(seed)) return { row, missing: "所选 seed 无效" };
  if (row.parameters.seed !== undefined && row.parameters.seed !== seed) return { row, missing: "参数行的 seed 与本轮所选 seed 不一致" };
  if (row.parameters.seed === undefined && command !== undefined) {
    const matches = [...command.matchAll(/(?:^|\s)--seed(?:=|\s+)([+-]?\d+)(?=\s|$)/g)];
    if (matches.length !== 1 || Number(matches[0][1]) !== seed) return { row, missing: "命令未明确声明同一固定 seed，请明确选择可核实的条件" };
  }
  return { row };
}

/** Local declaration for human review. The actual Worker expansion is compared before enqueue. */
export function previewResearchCommand(text: string, parameters: Record<string, unknown>) {
  const document = parseDocument(text, { ...PLAN_YAML_OPTIONS, intAsBigInt: true });
  if (document.errors.length) throw document.errors[0];
  const plan: any = document.toJS({ maxAliasCount: -1 });
  if (!plan || typeof plan.command !== "string" || typeof plan.output_dir !== "string" ||
      plan.working_dir !== undefined && typeof plan.working_dir !== "string" ||
      plan.outputs !== undefined && (!Array.isArray(plan.outputs) || plan.outputs.some((value: unknown) => typeof value !== "string")))
    throw new Error("PLAN 未完整声明命令和输出。");
  const pythonText = (value: any): string => {
    if (typeof value === "boolean") return value ? "True" : "False";
    if (typeof value === "number" && !Number.isInteger(value)) return pythonText({ yamlType: "float", value: String(value) });
    if (value && typeof value === "object" && ["integer", "float"].includes(value.yamlType)) {
      if (value.yamlType === "float") {
        const number = Number(value.value);
        if (value.value === "-0.0") return "-0.0";
        if (Number.isNaN(number)) return "nan";
        if (!Number.isFinite(number)) return number < 0 ? "-inf" : "inf";
        if (number !== 0 && (Math.abs(number) < 1e-4 || Math.abs(number) >= 1e16)) {
          const [mantissa, exponent] = number.toExponential().split("e"), power = Number(exponent);
          return `${mantissa}e${power < 0 ? "-" : "+"}${String(Math.abs(power)).padStart(2, "0")}`;
        }
        const rendered = String(number);
        return Number.isInteger(number) ? rendered + ".0" : rendered;
      }
      return String(value.value);
    }
    return String(value);
  };
  const render = (value: string) => Object.entries(parameters).reduce((result, [key, value]) => result.split(`{matrix.${key}}`).join(pythonText(value)), value);
  const worker = typeof plan.worker === "string" ? render(plan.worker).trim() : undefined;
  const environment = typeof plan.environment === "string" ? render(plan.environment).trim() : undefined;
  const gpu = plan.gpu === undefined ? undefined : render(String(plan.gpu)).trim();
  return { command: render(plan.command), working_dir: render(plan.working_dir || "."), output_dir: render(plan.output_dir), outputs: (plan.outputs || []).map(render),
    ...(worker ? { worker } : {}), ...(environment ? { environment } : {}), ...(gpu && gpu.toLowerCase() !== "auto" ? { gpu } : {}) };
}

export interface ResearchSchedulePreview {
  roundId: string;
  seed: number;
  item: ResearchScheduleItem;
  node: string;
  branchRoot: string;
  branch: string;
  commit: string;
  planRevision: string;
  parameters: Record<string, unknown>;
  declaration: ReturnType<typeof previewResearchCommand>;
  cards: ResearchCard[];
  connectionSnapshot: string;
  sshBindings: unknown;
  assertSchedule?: () => void;
}

export interface ResearchSchedulePorts {
  inspect(item: ResearchScheduleItem): Promise<{ preview?: ResearchSchedulePreview; error?: string }>;
  confirm(previews: ResearchSchedulePreview[]): Promise<boolean>;
  transition(item: ResearchScheduleItem, from: ResearchScheduleItem["state"], to: ResearchScheduleItem["state"], requestId: string): Promise<void>;
  submit(preview: ResearchSchedulePreview, requestId: string): Promise<{ status: string; operationId?: string; workflowId?: string }>;
  reconcile(item: ResearchScheduleItem): Promise<{ status: string; operationId?: string; workflowId?: string }>;
}

/** Each send has a durable identity before entering the existing submission path. */
export async function submitResearchSchedule(roundId: string, schedule: ResearchSchedule, ports: ResearchSchedulePorts) {
  const results: any[] = [], candidates: ResearchSchedulePreview[] = [];
  const ordered = [...schedule.items].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const remaining = Math.max(0, schedule.budget - ordered.filter(item => ["submitting", "queued", "unknown"].includes(item.state)).length);
  for (const item of ordered) {
    if (["submitting", "queued", "unknown"].includes(item.state)) {
      try { results.push({ itemId: item.id, ...(await ports.reconcile(item)), reused: true }); }
      catch (error) { results.push({ itemId: item.id, status: "unknown", error: error instanceof Error ? error.message : String(error) }); }
      continue;
    }
    if (item.state !== "pending") { results.push({ itemId: item.id, status: item.state }); continue; }
    const inspected = await ports.inspect(item);
    if (!inspected.preview) { results.push({ itemId: item.id, status: "blocked", error: inspected.error }); continue; }
    candidates.push(inspected.preview);
  }
  const allocations = allocateResearchCards(candidates.map(value => ({ id: value.item.id, priority: value.item.priority,
    minMemoryMb: value.item.minMemoryMb, cardCount: value.item.cardCount, cards: value.cards })));
  const ready: ResearchSchedulePreview[] = [];
  for (const candidate of candidates) {
    const allocation = allocations.find(value => value.id === candidate.item.id)!;
    if (!allocation.cards.length) results.push({ itemId: candidate.item.id, status: "blocked", error: allocation.reason });
    else if (ready.length >= remaining) results.push({ itemId: candidate.item.id, status: "budget" });
    else ready.push({ ...candidate, cards: allocation.cards });
  }
  if (!ready.length || !await ports.confirm(ready)) return { cancelled: ready.length > 0, previews: ready, results };
  for (const preview of ready) {
    const item = preview.item, requestId = JSON.stringify(["schedule", roundId, item.id]);
    let started = false;
    try {
      await ports.transition(item, "pending", "submitting", requestId);
      started = true;
      const receipt = await ports.submit(preview, requestId);
      const status = receipt.status === "queued" ? "queued" : receipt.status === "unknown" ? "unknown" : "paused";
      await ports.transition(item, "submitting", status, requestId);
      results.push({ itemId: item.id, ...receipt });
    } catch (error) {
      if (!started) {
        results.push({ itemId: item.id, status: "unknown", error: error instanceof Error ? error.message : String(error) });
        continue;
      }
      let receipt: { status: string; operationId?: string; workflowId?: string };
      try { receipt = await ports.reconcile({ ...item, state: "submitting", requestId }); }
      catch { receipt = { status: "unknown" }; }
      const status = receipt.status === "queued" ? "queued" : receipt.status === "absent" ? "paused" : "unknown";
      try { await ports.transition(item, "submitting", status, requestId); }
      catch { receipt.status = "unknown"; }
      results.push({ itemId: item.id, ...receipt, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { cancelled: false, results };
}
