import { businessError, emit } from "./Support";
import { logRecordsForExperiment, logRecordsWithScope } from "./Experiments";

export async function queryLogs(id: string, lines?: number): Promise<number> {
  if (lines !== undefined && (!Number.isSafeInteger(lines) || lines < 0)) throw businessError("lines must be a non-negative integer");
  const records = await logRecordsForExperiment(id);
  if (!records) throw businessError(`experiment not found: ${id}`);
  emit(records.slice(Math.max(0, records.length - (lines === undefined ? Number.MAX_SAFE_INTEGER : lines))));
  return 0;
}

export async function searchLogs(id: string, query: string, contextLines = 2): Promise<number> {
  if (typeof query !== "string" || !query.length) throw businessError("query must be non-empty literal text");
  if (!Number.isSafeInteger(contextLines) || contextLines < 0) throw businessError("contextLines must be a non-negative integer");
  const result = await logRecordsWithScope(id, true);
  if (!result) throw businessError(`experiment not found: ${id}`);
  const matching = result.records.flatMap((row, index) => row.message.includes(query) ? [index] : []);
  const ranges: { start: number; end: number }[] = [];
  for (const index of matching) {
    const start = Math.max(0, index - contextLines), end = Math.min(result.records.length - 1, index + contextLines);
    const last = ranges[ranges.length - 1];
    if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
    else ranges.push({ start, end });
  }
  const lines: { line: number; match: boolean; timestamp: string; level: string; message: string }[] = [];
  for (const range of ranges) for (let index = range.start; index <= range.end; index++)
    lines.push({ line: index + 1, match: result.records[index].message.includes(query), ...result.records[index] });
  emit({ id, query, scope: result.scope, detail: result.detail, searchedLines: result.records.length, matchCount: matching.length, lines });
  return 0;
}
