import * as fs from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { atomicWriteText } from "../state/StateStore";
import { readPlanMatrix } from "../mcp/query/Plans";
import { isDeepStrictEqual } from "node:util";
import type { ResearchCodeBinding } from "./ResearchCodeBinding";
import type { ResearchIntegrationPlan } from "./ResearchGitIntegration";
import type { ResearchSchedule } from "./ResearchScheduling";

export interface ResearchIntegrationRecord {
  id: string;
  plan: ResearchIntegrationPlan;
  sourceNodeIds: string[];
  targetNodeId: string;
  nextSource: number;
  head: string;
  phase: "creating" | "ready" | "merging" | "review" | "committing" | "applying" | "applied";
  evidence: string[];
  reviewedTree?: string;
}

export interface ResearchNode {
  id: string;
  kind: "baseline" | "innovation" | "combination";
  name: string;
  innovation: string;
  resultNote: string;
  evidenceLinks: string[];
  sources: string[];
  baselineId: string;
  baselineVersion?: { root: string; commit: string; branch: string; dirty: boolean };
  selections: { planFile: string; index: number; parameters: Record<string, unknown>; identity: string }[];
  runs?: ResearchRun[];
  codeBinding?: ResearchCodeBinding;
  integrations?: ResearchIntegrationRecord[];
  weights?: { path: string; runId?: string }[];
  hidden?: boolean;
  declarationKey?: string;
  supersedesId?: string;
  derivedFrom?: { nodeId: string; root: string; commit: string };
  fixes?: ResearchFixRecord[];
}

export interface ResearchFixRecord {
  id: string; plan: ResearchIntegrationPlan; sourceNodeId: string; next: number; head: string;
  phase: "creating" | "ready" | "picking" | "review" | "committing" | "applying" | "applied";
  reviewedTree?: string;
}
export interface ResearchRun { id: string; branchRoot: string; planFile: string; commit: string; planRevision: string; indices: number[]; selectedParameters?: { index: number; parameters: Record<string, unknown> }[]; operationId: string; workflowId: string; status: "preparing" | "queued" | "cancelled" | "failed" | "unknown"; error?: string }
export interface ResearchRound { id: string; name: string; nodes: ResearchNode[]; schedule?: ResearchSchedule; tuningRequests?: { requestId: string; spec: unknown }[]; declaration?: { requestId: string; spec: unknown }; derivations?: { requestId: string; spec: unknown; nodeId: string; combinations: { oldId: string; newId: string }[]; unselected: string[] }[]; finalFreeze?: { id: string; nodeId: string; snapshot: any; createdAt: string } }
export interface ResearchRoundsState { schemaVersion: 1; project: string; revision: number; rounds: ResearchRound[] }

function validWeightPath(value: unknown): value is string {
  return typeof value === "string" && !!value && !path.posix.isAbsolute(value) && !path.win32.isAbsolute(value) && !value.includes("\\") &&
    !value.split("/").some(part => !part || part === "." || part === "..") && !/[\x00-\x1f]/.test(value);
}

function readStateBytes(file: string): string | undefined {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("验证轮次状态不是普通文件。");
    return fs.readFileSync(file, "utf8");
  }
  catch (error: any) {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  }
}

function parseState(original: string | undefined, project: string): ResearchRoundsState {
  if (original === undefined) return { schemaVersion: 1, project, revision: 0, rounds: [] };
  const data: unknown = JSON.parse(original);
  const state = data as ResearchRoundsState;
  if (!state || state.schemaVersion !== 1 || state.project !== project || !Number.isSafeInteger(state.revision) || state.revision < 0 || !Array.isArray(state.rounds))
    throw new Error("验证轮次状态无效或不属于当前项目，未覆盖原数据。");
  for (const round of state.rounds) {
    if (!round || typeof round.id !== "string" || typeof round.name !== "string" || !Array.isArray(round.nodes) || round.declaration !== undefined && (!round.declaration || typeof round.declaration.requestId !== "string" || !round.declaration.requestId || !round.declaration.spec || typeof round.declaration.spec !== "object")) throw new Error("验证轮次数据损坏，未覆盖原数据。");
    if (round.finalFreeze !== undefined && (!round.finalFreeze || typeof round.finalFreeze.id !== "string" || !round.finalFreeze.id || typeof round.finalFreeze.nodeId !== "string" || !round.nodes.some(node => node.id === round.finalFreeze!.nodeId) || !round.finalFreeze.snapshot || typeof round.finalFreeze.snapshot !== "object" || typeof round.finalFreeze.createdAt !== "string")) throw new Error("最终冻结记录损坏，未覆盖原数据。");
    if (round.tuningRequests !== undefined && (!Array.isArray(round.tuningRequests) || new Set(round.tuningRequests.map(item => item.requestId)).size !== round.tuningRequests.length || round.tuningRequests.some(item => !item || typeof item.requestId !== "string" || !item.requestId || !item.spec || typeof item.spec !== "object"))) throw new Error("调参请求记录损坏，未覆盖原数据。");
    for (const node of round.nodes) if (!node || typeof node.id !== "string" || !["baseline", "innovation", "combination"].includes(node.kind) ||
      typeof node.name !== "string" || typeof node.innovation !== "string" || typeof node.resultNote !== "string" ||
      typeof node.baselineId !== "string" || (node.kind === "baseline" && (!node.baselineVersion || typeof node.baselineVersion.root !== "string" || typeof node.baselineVersion.commit !== "string" || typeof node.baselineVersion.branch !== "string" || typeof node.baselineVersion.dirty !== "boolean")) ||
      !Array.isArray(node.evidenceLinks) || node.evidenceLinks.some(item => typeof item !== "string") || !Array.isArray(node.sources) ||
      node.sources.some(item => typeof item !== "string") || !Array.isArray(node.selections) || node.selections.some(row => !row ||
        typeof row.planFile !== "string" || !Number.isSafeInteger(row.index) || row.index < 0 || !row.parameters ||
        typeof row.parameters !== "object" || Array.isArray(row.parameters) || typeof row.identity !== "string") ||
      node.codeBinding !== undefined && (!node.codeBinding || typeof node.codeBinding.branchRoot !== "string" || typeof node.codeBinding.commit !== "string" ||
        typeof node.codeBinding.baselineCommit !== "string" || !Array.isArray(node.codeBinding.sources) || node.codeBinding.sources.some(source => !source || typeof source.nodeId !== "string" || typeof source.commit !== "string")) ||
      node.hidden !== undefined && typeof node.hidden !== "boolean" || node.supersedesId !== undefined && (typeof node.supersedesId !== "string" || !node.supersedesId) || node.declarationKey !== undefined && (typeof node.declarationKey !== "string" || !node.declarationKey) ||
      node.derivedFrom !== undefined && (!node.derivedFrom || typeof node.derivedFrom.nodeId !== "string" || typeof node.derivedFrom.root !== "string" || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(node.derivedFrom.commit)) ||
      node.weights !== undefined && (!Array.isArray(node.weights) || node.weights.some(weight => !weight || !validWeightPath(weight.path) || weight.runId !== undefined && typeof weight.runId !== "string")) ||
      node.fixes !== undefined && (!Array.isArray(node.fixes) || node.fixes.some(item => !item || typeof item.id !== "string" || !item.id || !item.plan || !item.plan.target || !path.isAbsolute(item.plan.target.root) || typeof item.plan.target.branch !== "string" || !item.plan.target.branch || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(item.plan.target.commit) || !path.isAbsolute(item.plan.integrationRoot) || !Array.isArray(item.plan.sources) || !item.plan.sources.length || item.plan.sources.some(source => !source || !path.isAbsolute(source.root) || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(source.commit)) || typeof item.sourceNodeId !== "string" || !Number.isSafeInteger(item.next) || item.next < 0 || item.next > item.plan.sources.length || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(item.head) || !["creating", "ready", "picking", "review", "committing", "applying", "applied"].includes(item.phase) || item.reviewedTree !== undefined && !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(item.reviewedTree))) ||
      node.integrations !== undefined && (!Array.isArray(node.integrations) || node.integrations.some(item => !item || typeof item.id !== "string" || !item.plan ||
        !item.plan.target || typeof item.plan.target.root !== "string" || typeof item.plan.target.commit !== "string" || typeof item.plan.target.branch !== "string" ||
        !path.isAbsolute(item.plan.target.root) || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(item.plan.target.commit) || !item.plan.target.branch ||
        typeof item.plan.integrationRoot !== "string" || !path.isAbsolute(item.plan.integrationRoot) || !Array.isArray(item.plan.sources) || !item.plan.sources.length || item.plan.sources.some(source => !source || typeof source.root !== "string" || !path.isAbsolute(source.root) || typeof source.commit !== "string" || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(source.commit)) ||
        !Array.isArray(item.sourceNodeIds) || item.sourceNodeIds.length !== item.plan.sources.length || item.sourceNodeIds.some(id => typeof id !== "string" || !id) || typeof item.targetNodeId !== "string" || !item.targetNodeId ||
        !Number.isSafeInteger(item.nextSource) || item.nextSource < 0 || item.nextSource > item.plan.sources.length || typeof item.head !== "string" || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(item.head) ||
        !["creating", "ready", "merging", "review", "committing", "applying", "applied"].includes(item.phase) || !Array.isArray(item.evidence) || item.evidence.some(value => typeof value !== "string") ||
        item.reviewedTree !== undefined && !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(item.reviewedTree))) ||
      node.runs !== undefined && (!Array.isArray(node.runs) || node.runs.some(run => !run || typeof run.id !== "string" || typeof run.branchRoot !== "string" ||
        typeof run.planFile !== "string" || typeof run.commit !== "string" || typeof run.planRevision !== "string" || typeof run.operationId !== "string" ||
        typeof run.workflowId !== "string" || !Array.isArray(run.indices) || run.indices.some(index => !Number.isSafeInteger(index) || index < 0) ||
        run.selectedParameters !== undefined && (!Array.isArray(run.selectedParameters) || run.selectedParameters.some(row => !row || !Number.isSafeInteger(row.index) || !row.parameters || typeof row.parameters !== "object" || Array.isArray(row.parameters))) ||
        !["preparing", "queued", "cancelled", "failed", "unknown"].includes(run.status)))) throw new Error("验证节点数据损坏，未覆盖原数据。");
    if (round.derivations !== undefined && (!Array.isArray(round.derivations) || new Set(round.derivations.map(row => row.requestId)).size !== round.derivations.length || round.derivations.some(row => !row || typeof row.requestId !== "string" || !row.requestId || !row.spec || typeof row.spec !== "object" || !round.nodes.some(node => node.id === row.nodeId) || !Array.isArray(row.combinations) || row.combinations.some(pair => !pair || !round.nodes.some(node => node.id === pair.oldId) || !round.nodes.some(node => node.id === pair.newId)) || !Array.isArray(row.unselected) || row.unselected.some(id => !round.nodes.some(node => node.id === id))))) throw new Error("版本派生记录损坏，未覆盖原数据。");
    if (round.schedule !== undefined) {
      const schedule = round.schedule;
      if (!schedule || schedule.seed !== undefined && !Number.isSafeInteger(schedule.seed) || !Number.isSafeInteger(schedule.budget) || schedule.budget < 0 || !Array.isArray(schedule.items) || new Set(schedule.items.map(item => item.id)).size !== schedule.items.length || schedule.items.some(item => !item || typeof item.id !== "string" || !item.id || !round.nodes.some(node => node.id === item.nodeId) || typeof item.planFile !== "string" || !item.planFile || !Number.isSafeInteger(item.index) || item.index < 0 || !Number.isFinite(item.priority) || !Number.isFinite(item.minMemoryMb) || item.minMemoryMb < 0 || !Number.isSafeInteger(item.cardCount) || item.cardCount < 1 || !["pending", "paused", "excluded", "submitting", "queued", "unknown"].includes(item.state) || item.requestId !== undefined && (typeof item.requestId !== "string" || !item.requestId) || item.rerunOf !== undefined && (typeof item.rerunOf !== "string" || !item.rerunOf || !round.nodes.find(node => node.id === item.nodeId)?.runs?.some(run => run.id === item.rerunOf)) || item.rowSnapshot !== undefined && (!item.rowSnapshot || typeof item.rowSnapshot.identity !== "string" || !item.rowSnapshot.parameters || typeof item.rowSnapshot.parameters !== "object" || Array.isArray(item.rowSnapshot.parameters) || item.rowSnapshot.commit !== undefined && typeof item.rowSnapshot.commit !== "string" || item.rowSnapshot.planRevision !== undefined && typeof item.rowSnapshot.planRevision !== "string")))
        throw new Error("轮次调度数据损坏，未覆盖原数据。");
    }
    if (new Set(round.nodes.map(node => node.id)).size !== round.nodes.length || round.nodes.some(node =>
      !round.nodes.some(base => base.id === node.baselineId && base.kind === "baseline") ||
      node.sources.some(id => !round.nodes.some(source => source.id === id && source.baselineId === node.baselineId)) ||
      node.derivedFrom && !round.nodes.some(source => source.id === node.derivedFrom!.nodeId && source.baselineId === node.baselineId) || node.supersedesId && !round.nodes.some(source => source.id === node.supersedesId && source.baselineId === node.baselineId) ||
      node.fixes?.some(item => !round.nodes.some(source => source.id === item.sourceNodeId && source.baselineId === node.baselineId)) || node.fixes && new Set(node.fixes.map(item => item.id)).size !== node.fixes.length ||
      node.integrations?.some(item => !round.nodes.some(target => target.id === item.targetNodeId && target.baselineId === node.baselineId) ||
        item.sourceNodeIds.some(id => !round.nodes.some(source => source.id === id && source.baselineId === node.baselineId))) ||
      node.integrations && new Set(node.integrations.map(item => item.id)).size !== node.integrations.length))
      throw new Error("验证节点关联损坏，未覆盖原数据。");
  }
  if (new Set(state.rounds.map(round => round.id)).size !== state.rounds.length || new Set(state.rounds.filter(round => round.declaration).map(round => round.declaration!.requestId)).size !== state.rounds.filter(round => round.declaration).length) throw new Error("验证轮次标识重复，未覆盖原数据。");
  return state;
}

export function readResearchRounds(file: string, project: string): ResearchRoundsState {
  return parseState(readStateBytes(file), project);
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field}不能为空。`);
  return value;
}

/** Called under the host project-state lease, so every edit starts with fresh disk data. */
export async function changeResearchRounds(file: string, project: string, request: any, assertCurrent: () => void, selectionRoot = project): Promise<ResearchRoundsState> {
  assertCurrent();
  const original = readStateBytes(file);
  const state = parseState(original, project);
  if (request.action === "declareRound") {
    const requestId = requiredText(request.requestId, "请求标识");
    const spec = { name: request.name, baseline: request.baseline, nodes: request.nodes };
    const prior = state.rounds.find(row => row.declaration?.requestId === requestId);
    if (prior) {
      if (!isDeepStrictEqual(prior.declaration!.spec, spec)) throw new Error("请求标识已用于不同轮次声明。");
      return state;
    }
  }
  if (request.action === "deriveNode" && request.requestId !== undefined) {
    const requestId = requiredText(request.requestId, "请求标识"), round = state.rounds.find(row => row.id === request.roundId);
    const prior = round?.derivations?.find(row => row.requestId === requestId);
    if (prior) {
      const spec = { nodeId: request.nodeId, name: request.name, combinationIds: request.combinationIds || [] };
      if (!isDeepStrictEqual(prior.spec, spec)) throw new Error("请求标识已用于不同版本派生。");
      return state;
    }
  }
  if (request.action === "applyTuning") {
    const requestId = requiredText(request.requestId, "调参请求标识");
    const prior = state.rounds.find(row => row.id === request.roundId)?.tuningRequests?.find(row => row.requestId === requestId);
    if (prior) {
      if (!isDeepStrictEqual(prior.spec, request.spec)) throw new Error("调参请求标识已用于不同选择。");
      return state;
    }
  }
  if (!Number.isSafeInteger(request.revision) || request.revision !== state.revision)
    throw new Error("验证轮次已在其他位置更改，请刷新后再编辑。");
  if (request.action === "declareRound") {
    const name = requiredText(request.name, "轮次名称"), requestId = requiredText(request.requestId, "请求标识");
    const baseName = requiredText(request.baseline?.name, "基线名称");
    const baselineVersion = request.baselineVersion;
    if (!baselineVersion || typeof baselineVersion.root !== "string" || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(baselineVersion.commit) || typeof baselineVersion.branch !== "string" || typeof baselineVersion.dirty !== "boolean") throw new Error("当前项目的基线版本无法核实。");
    if (!Array.isArray(request.nodes) || !request.nodes.length) throw new Error("请声明创新节点及明确选择的组合。");
    const keys = new Set<string>();
    for (const row of request.nodes) {
      const key = requiredText(row?.key, "节点标识");
      if (keys.has(key)) throw new Error("声明中的节点标识重复。");
      keys.add(key); requiredText(row.name, "节点名称");
      if (!["innovation", "combination"].includes(row.kind) || row.innovation !== undefined && typeof row.innovation !== "string" || !Array.isArray(row.sources) || new Set(row.sources).size !== row.sources.length ||
          row.sources.some((source: unknown) => typeof source !== "string") || (row.kind === "innovation" ? row.sources.length !== 0 : row.sources.length < 2)) throw new Error("节点类型或组合来源无效。");
    }
    const byKey = new Map<string, any>(request.nodes.map((row: any) => [row.key, row]));
    const visited = new Set<string>(), active = new Set<string>();
    const visit = (key: string) => {
      if (active.has(key)) throw new Error("组合来源不能循环引用。");
      if (visited.has(key)) return;
      const row = byKey.get(key); if (!row) throw new Error(`组合来源 ${key} 未声明。`);
      active.add(key); for (const source of row.sources) visit(source); active.delete(key); visited.add(key);
    };
    for (const key of keys) visit(key);
    const baselineId = randomUUID(), ids = new Map<string, string>([...keys].map(key => [key, randomUUID()]));
    const nodes: ResearchNode[] = [{ id: baselineId, kind: "baseline", name: baseName, innovation: "", resultNote: "", evidenceLinks: [], sources: [], baselineId, baselineVersion, selections: [] }];
    for (const row of request.nodes) nodes.push({ id: ids.get(row.key)!, kind: row.kind, name: row.name, declarationKey: row.key, innovation: row.innovation || "", resultNote: "", evidenceLinks: [], sources: row.sources.map((key: string) => ids.get(key)!), baselineId, selections: [] });
    state.rounds.push({ id: randomUUID(), name, nodes, declaration: { requestId, spec: { name: request.name, baseline: request.baseline, nodes: request.nodes } } });
  } else if (request.action === "createRound") {
    state.rounds.push({ id: randomUUID(), name: requiredText(request.name, "轮次名称"), nodes: [] });
  } else {
    const round = state.rounds.find(row => row.id === request.roundId);
    if (!round) throw new Error("找不到指定轮次。");
    if (request.action === "freezeFinal") {
      if (!request.freeze || typeof request.freeze.id !== "string" || !request.freeze.id || !round.nodes.some(node => node.id === request.freeze.nodeId) || !request.freeze.snapshot || typeof request.freeze.snapshot !== "object" || typeof request.freeze.createdAt !== "string") throw new Error("最终冻结记录无效。");
      round.finalFreeze = request.freeze;
    }
    else if (request.action === "renameRound") round.name = requiredText(request.name, "轮次名称");
    else if (request.action === "applyTuning") {
      const schedule = round.schedule;
      if (!Number.isSafeInteger(request.seed) || !Number.isSafeInteger(request.budget) || request.budget < 0 || !Array.isArray(request.items) || !request.items.length || !request.spec || typeof request.spec !== "object") throw new Error("调参选择或预算无效。");
      if (schedule && schedule.seed !== undefined && schedule.seed !== request.seed) throw new Error("轮次已选择其他 seed，不能改变历史条件。");
      const items = [...(schedule?.items || [])];
      const selections = new Map<string, ResearchNode["selections"]>();
      for (const entry of request.items) {
        const node = round.nodes.find(value => value.id === entry.nodeId), binding = node?.codeBinding;
        if (!node || !binding || binding.commit !== entry.commit || path.resolve(binding.branchRoot) !== path.resolve(entry.branchRoot)) throw new Error("节点绑定已变化，请重新预览。");
        if (typeof entry.planFile !== "string" || path.isAbsolute(entry.planFile)) throw new Error("PLAN 路径无效。");
        const full = fs.realpathSync(path.resolve(binding.branchRoot, entry.planFile)), relative = path.relative(binding.branchRoot, full);
        if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !fs.statSync(full).isFile()) throw new Error("PLAN 文件不在绑定分支内。");
        const matrix = readPlanMatrix(full, true), index = entry.index;
        if (!Number.isSafeInteger(index) || index < 0 || index >= matrix.preview.count || matrix.identities![index] !== entry.identity || !isDeepStrictEqual(matrix.typedCombinations![index], entry.parameters)) throw new Error("PLAN 参数已变化，请重新预览。");
        const planFile = relative.replace(/\\/g, "/"), id = requiredText(entry.id, "调参项标识");
        if (!Number.isFinite(entry.priority) || !Number.isFinite(entry.minMemoryMb) || entry.minMemoryMb < 0 || !Number.isSafeInteger(entry.cardCount) || entry.cardCount < 1 || items.some(item => item.id === id)) throw new Error("调参项资源或标识无效。");
        const rows = selections.get(node.id) || [...node.selections];
        const selected = rows.find(row => row.planFile === planFile && row.index === index);
        const sameRows = items.filter(item => item.nodeId === node.id && item.planFile === planFile && item.index === index && item.state !== "excluded");
        for (const item of sameRows) {
          const run = item.requestId ? node.runs?.find(value => value.id === item.requestId) : undefined;
          const old: any = item.rowSnapshot || (run?.selectedParameters?.find(value => value.index === index) ? { ...run.selectedParameters.find(value => value.index === index)!, commit: run.commit, planRevision: run.planRevision, identity: selected?.identity } : selected);
          const differs = old && (old.identity && old.identity !== entry.identity || !isDeepStrictEqual(old.parameters, entry.parameters) || old.commit && old.commit !== entry.commit || old.planRevision && old.planRevision !== entry.planRevision);
          if (["pending", "paused"].includes(item.state) && differs) {
            item.state = "excluded";
            if (selected && !item.rowSnapshot) item.rowSnapshot = { identity: selected.identity, parameters: selected.parameters };
          } else if (["pending", "paused", "submitting", "unknown"].includes(item.state) || !differs && !entry.rerunOf) throw new Error("该参数行已有待派、未知或相同运行项；请先处理或明确重跑。");
        }
        if (entry.rerunOf && !node.runs?.some(run => run.id === entry.rerunOf && run.commit === binding.commit && run.planFile === planFile && run.planRevision === entry.planRevision && run.selectedParameters?.some(row => row.index === index && isDeepStrictEqual(row.parameters, entry.parameters)))) throw new Error("重跑来源与当前版本或条件不一致。");
        if (selected) rows.splice(rows.indexOf(selected), 1);
        rows.push({ planFile, index, parameters: entry.parameters, identity: entry.identity });
        selections.set(node.id, rows);
        items.push({ id, nodeId: node.id, planFile, index, priority: entry.priority, minMemoryMb: entry.minMemoryMb, cardCount: entry.cardCount, state: "pending", rowSnapshot: { identity: entry.identity, parameters: entry.parameters, commit: entry.commit, planRevision: entry.planRevision }, ...(entry.rerunOf ? { rerunOf: entry.rerunOf } : {}) });
      }
      for (const [nodeId, rows] of selections) round.nodes.find(node => node.id === nodeId)!.selections = rows;
      round.schedule = { seed: request.seed, budget: request.budget, items };
      (round.tuningRequests ||= []).push({ requestId: requiredText(request.requestId, "调参请求标识"), spec: request.spec });
    }
    else if (request.action === "scheduleTransition") {
      const item = round.schedule?.items.find(value => value.id === request.itemId);
      if (!item || item.state !== request.expectedState || !["submitting", "queued", "unknown", "paused"].includes(request.state)) throw new Error("调度项状态已变化，请重新读取。");
      if (request.state === "submitting") {
        if (item.state !== "pending") throw new Error("只有未派发项可以提交。");
        item.requestId = requiredText(request.requestId, "运行请求标识");
      } else if (item.state !== "submitting" || request.requestId !== item.requestId) throw new Error("提交身份已变化，未更新调度项。");
      item.state = request.state;
    }
    else if (request.action === "schedule") {
      if (request.seed !== undefined && !Number.isSafeInteger(request.seed) || !Number.isSafeInteger(request.budget) || request.budget < 0 || !Array.isArray(request.items)) throw new Error("请选择有效的 seed、预算和任务列表。");
      const old = round.schedule;
      if (old?.items.some(item => ["submitting", "queued", "unknown"].includes(item.state)) && old.seed !== request.seed)
        throw new Error("已有提交或结果未明的任务，不能改变本轮固定 seed。");
      const items = request.items.map((item: any) => {
        const id = requiredText(item?.id, "调度项标识"), nodeId = requiredText(item.nodeId, "节点标识"), planFile = requiredText(item.planFile, "PLAN 路径");
        if (!round.nodes.some(node => node.id === nodeId && node.selections.some(row => row.planFile === planFile && row.index === item.index)) || !Number.isFinite(item.priority) || !Number.isFinite(item.minMemoryMb) || item.minMemoryMb < 0 || !Number.isSafeInteger(item.cardCount) || item.cardCount < 1 || !["pending", "paused", "excluded"].includes(item.state)) throw new Error("调度项必须对应已选择的 PLAN 行和有效资源要求。");
        if (item.rerunOf !== undefined && (typeof item.rerunOf !== "string" || !round.nodes.find(node => node.id === nodeId)?.runs?.some(run => run.id === item.rerunOf))) throw new Error("重跑来源不存在。");
        const previous = old?.items.find(value => value.id === id);
        if (previous?.rowSnapshot && (previous.nodeId !== nodeId || previous.planFile !== planFile || previous.index !== item.index)) throw new Error("原调度项的参数身份不可更改。");
        return { id, nodeId, planFile, index: item.index, priority: item.priority, minMemoryMb: item.minMemoryMb, cardCount: item.cardCount, state: item.state, ...((item.rerunOf || previous?.rerunOf) ? { rerunOf: item.rerunOf || previous!.rerunOf } : {}), ...(previous?.rowSnapshot ? { rowSnapshot: previous.rowSnapshot } : {}) };
      });
      if (new Set(items.map((item: any) => item.id)).size !== items.length || items.some((item: any, index: number) => item.state !== "excluded" && !item.rerunOf && items.slice(0, index).some((prior: any) => prior.state !== "excluded" && prior.nodeId === item.nodeId && prior.planFile === item.planFile && prior.index === item.index))) throw new Error("调度项或参数行重复。");
      for (const item of old?.items || []) if (["submitting", "queued", "unknown"].includes(item.state)) {
        if (items.some((next: any) => next.id === item.id || !next.rerunOf && next.nodeId === item.nodeId && next.planFile === item.planFile && next.index === item.index)) throw new Error("已提交或状态未明的任务不可修改。");
        items.push(item);
      }
      round.schedule = { ...(request.seed !== undefined ? { seed: request.seed } : {}), budget: request.budget, items };
    }
    else if (request.action === "deriveNode") {
      const parent = round.nodes.find(node => node.id === request.nodeId);
      if (!parent || parent.kind === "baseline" || !parent.codeBinding) throw new Error("请先绑定要派生的节点代码。");
      const name = requiredText(request.name, "节点名称"), selected = request.combinationIds || [];
      if (!Array.isArray(selected) || selected.some((id: unknown) => typeof id !== "string") || new Set(selected).size !== selected.length) throw new Error("请选择不重复的组合。");
      if (selected.length && !request.requestId) throw new Error("组合派生需要稳定的请求标识。");
      const affected = round.nodes.filter(node => node.kind === "combination" && node.baselineId === parent.baselineId && node.sources.includes(parent.id));
      const chosen = selected.map((id: string): ResearchNode => {
        const node = affected.find(value => value.id === id);
        if (!node) throw new Error("所选组合未直接引用该来源节点。");
        return node;
      });
      const id = randomUUID();
      round.nodes.push({ id, kind: parent.kind, name, innovation: parent.innovation, resultNote: "", evidenceLinks: [], sources: [...parent.sources], baselineId: parent.baselineId,
        derivedFrom: { nodeId: parent.id, root: parent.codeBinding.branchRoot, commit: parent.codeBinding.commit }, selections: [] });
      const combinations = chosen.map((old: ResearchNode) => {
        const newId = randomUUID(), sources = old.sources.map(source => source === parent.id ? id : source);
        round.nodes.push({ id: newId, kind: "combination", name: `${old.name} · ${name}`, innovation: old.innovation, resultNote: "", evidenceLinks: [], sources, baselineId: old.baselineId, supersedesId: old.id, selections: [] });
        return { oldId: old.id, newId };
      });
      if (request.requestId) {
        round.derivations ||= [];
        round.derivations.push({ requestId: requiredText(request.requestId, "请求标识"), spec: { nodeId: request.nodeId, name: request.name, combinationIds: selected }, nodeId: id,
          combinations, unselected: affected.filter(node => !selected.includes(node.id)).map(node => node.id) });
      }
    } else if (request.action === "createNode") {
      if (!["baseline", "innovation", "combination"].includes(request.kind)) throw new Error("节点类型无效。");
      const sources = request.sources === undefined ? [] : request.sources;
      if (!Array.isArray(sources) || sources.some((id: unknown) => typeof id !== "string") || new Set(sources).size !== sources.length ||
          sources.some((id: string) => !round.nodes.some(node => node.id === id))) throw new Error("组合来源必须是本轮中明确选择的不同节点。");
      if (request.kind === "combination" ? sources.length < 2 || sources.some((id: string) => round.nodes.find(node => node.id === id)?.kind === "baseline") : sources.length !== 0)
        throw new Error("组合须选择至少两个创新点或组合；其他节点不能指定组合来源。");
      const id = randomUUID();
      let baselineId: string = id;
      if (request.kind !== "baseline") {
        baselineId = requiredText(request.baselineId, "基线");
        if (!round.nodes.some(node => node.id === baselineId && node.kind === "baseline")) throw new Error("请选择本轮中的基线。");
        if (sources.some((source: string) => round.nodes.find(node => node.id === source)?.baselineId !== baselineId)) throw new Error("组合来源必须属于所选基线。");
      } else if (!request.baselineVersion || typeof request.baselineVersion.root !== "string" || !/^[a-f0-9]{40,64}$/.test(request.baselineVersion.commit) || typeof request.baselineVersion.branch !== "string" || typeof request.baselineVersion.dirty !== "boolean") {
        throw new Error("当前项目的基线版本无法核实。");
      }
      round.nodes.push({ id, kind: request.kind, name: requiredText(request.name, "节点名称"), innovation: "", resultNote: "", evidenceLinks: [], sources, baselineId,
        ...(request.kind === "baseline" ? { baselineVersion: request.baselineVersion } : {}), selections: [] });
    } else {
      const node = round.nodes.find(row => row.id === request.nodeId);
      if (!node) throw new Error("找不到指定节点。");
      if (request.action === "setVisibility") {
        if (typeof request.hidden !== "boolean") throw new Error("请选择节点是否移出视图。");
        node.hidden = request.hidden;
      } else if (request.action === "fixOperation") {
        const operation = request.operation as ResearchFixRecord;
        if (!operation || !operation.id || !operation.plan || !Array.isArray(operation.plan.sources)) throw new Error("修复操作记录不完整。");
        node.fixes ||= [];
        const index = node.fixes.findIndex(row => row.id === operation.id);
        if (index < 0) node.fixes.push(operation); else node.fixes[index] = operation;
      } else if (request.action === "integration") {
        const operation = request.operation as ResearchIntegrationRecord;
        if (!operation || typeof operation.id !== "string" || !operation.id || !operation.plan || !Array.isArray(operation.sourceNodeIds)) throw new Error("代码整合记录不完整。");
        node.integrations ||= [];
        const index = node.integrations.findIndex(row => row.id === operation.id);
        if (index < 0) node.integrations.push(operation); else node.integrations[index] = operation;
      } else if (request.action === "bindCode") {
        if (!request.binding || !request.binding.branchRoot || !request.binding.commit || !request.binding.baselineCommit || !Array.isArray(request.binding.sources)) throw new Error("代码绑定不完整。");
        node.codeBinding = request.binding;
      } else if (request.action === "beginRun") {
        const run = request.run as ResearchRun;
        if (!run || typeof run.id !== "string" || !run.id || !run.branchRoot || !run.planFile || !run.commit || !run.planRevision ||
            !run.operationId || !run.workflowId || !Array.isArray(run.indices) || !run.indices.length || run.status !== "preparing")
          throw new Error("运行身份不完整。");
        node.runs ||= [];
        if (node.runs.some(item => item.id === run.id)) throw new Error("该运行请求已存在；请查看原请求，不能重复提交。");
        node.runs.push(run);
      } else if (request.action === "finishRun") {
        const run = node.runs?.find(item => item.id === request.runId);
        if (!run || run.status !== "preparing" || !["queued", "cancelled", "failed", "unknown"].includes(request.status)) throw new Error("运行请求状态已变化。");
        run.status = request.status;
        if (request.error) run.error = String(request.error);
      } else if (request.action === "editNode") {
        if (request.name !== undefined) node.name = requiredText(request.name, "节点名称");
        for (const field of ["innovation", "resultNote"] as const) if (request[field] !== undefined) {
          if (typeof request[field] !== "string") throw new Error(`${field}必须是文本。`);
          node[field] = request[field];
        }
        if (request.evidenceLinks !== undefined) {
          if (!Array.isArray(request.evidenceLinks) || request.evidenceLinks.some((value: unknown) => typeof value !== "string")) throw new Error("依据链接必须是文本列表。");
          node.evidenceLinks = request.evidenceLinks;
        }
        if (request.weights !== undefined) {
          if (!Array.isArray(request.weights) || request.weights.some((weight: any) => !weight || !validWeightPath(weight.path) ||
              weight.runId !== undefined && (typeof weight.runId !== "string" || !node.runs?.some(run => run.id === weight.runId))) ||
              new Set(request.weights.map((weight: any) => JSON.stringify([weight.path, weight.runId || ""]))).size !== request.weights.length)
            throw new Error("权重须是明确的项目相对文件路径，运行引用须属于该节点，且不能重复。");
          node.weights = request.weights.map((weight: any) => ({ path: weight.path, ...(weight.runId ? { runId: weight.runId } : {}) }));
        }
      } else if (request.action === "selectRows") {
        const planFile = requiredText(request.planFile, "PLAN 路径");
        if (path.isAbsolute(planFile)) throw new Error("PLAN 路径必须相对项目。");
        const full = fs.realpathSync(path.resolve(selectionRoot, planFile));
        const relative = path.relative(selectionRoot, full);
        if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !fs.statSync(full).isFile())
          throw new Error("PLAN 文件不在当前项目内。");
        const matrix = readPlanMatrix(full, true);
        if (!Array.isArray(request.indices) || request.indices.some((index: unknown) => !Number.isSafeInteger(index) || (index as number) < 0 || (index as number) >= matrix.preview.count) || new Set(request.indices).size !== request.indices.length)
          throw new Error("请选择实际 PLAN 矩阵中的不重复行号。");
        if (request.expectedIdentities !== undefined && (!Array.isArray(request.expectedIdentities) || request.expectedIdentities.length !== request.indices.length ||
            request.indices.some((index: number, position: number) => request.expectedIdentities[position] !== matrix.identities![index])))
          throw new Error("PLAN 参数已变化，请重新预览后选择。");
        if (request.expectedParameters !== undefined && (!Array.isArray(request.expectedParameters) || request.expectedParameters.length !== request.indices.length ||
            request.indices.some((index: number, position: number) => !isDeepStrictEqual(request.expectedParameters[position], matrix.preview.combinations[index]))))
          throw new Error("PLAN 参数已变化，请重新预览后选择。");
        const savedPath = relative.replace(/\\/g, "/");
        node.selections = [...node.selections.filter(row => row.planFile !== savedPath), ...request.indices.map((index: number) =>
          ({ planFile: savedPath, index, parameters: matrix.typedCombinations![index], identity: matrix.identities![index] }))];
      } else throw new Error("未知的验证轮次操作。");
    }
  }
  state.revision += 1;
  assertCurrent();
  await atomicWriteText(file, `${JSON.stringify(state, null, 2)}\n`, { beforeRename: async () => {
    assertCurrent();
    const current = readStateBytes(file);
    if (current !== original) throw new Error("验证轮次已在其他位置更改，请刷新后再编辑。");
  } });
  return state;
}
