import { businessError, emit } from "./Support";
import { logRecordsForExperiment, logRecordsWithScope, type LogSourceCursor } from "./Experiments";
import { searchLogWindow } from "../../features/LogInspection";

export async function queryLogWindow(id: string, lines = 50): Promise<number> {
  if (!Number.isSafeInteger(lines) || lines < 0) throw businessError("lines must be a non-negative integer");
  const result = await logRecordsWithScope(id, true);
  if (!result) throw businessError(`experiment not found: ${id}`);
  const first = Math.max(0, result.records.length - lines);
  emit({ id, scope: result.scope, detail: result.detail, isWorkerTail: result.scope === "worker_tail", availableLines: result.records.length,
    workerId: result.workerId, runKey: result.runKey, source: result.source, offset: result.offset, fileSize: result.fileSize, canContinue: result.scope === "worker_tail" && Boolean(result.source),
    firstLine: first < result.records.length ? first + 1 : 0, lastLine: first < result.records.length ? result.records.length : 0, lines: result.records.slice(first) });
  return 0;
}

export async function queryLogs(id: string, lines?: number): Promise<number> {
  if (lines !== undefined && (!Number.isSafeInteger(lines) || lines < 0)) throw businessError("lines must be a non-negative integer");
  const records = await logRecordsForExperiment(id);
  if (!records) throw businessError(`experiment not found: ${id}`);
  emit(records.slice(Math.max(0, records.length - (lines === undefined ? Number.MAX_SAFE_INTEGER : lines))));
  return 0;
}

export async function searchLogs(id: string, query: string, contextLines = 2, recentMatches?: number): Promise<number> {
  if (typeof query !== "string" || !query.length) throw businessError("query must be non-empty literal text");
  if (!Number.isSafeInteger(contextLines) || contextLines < 0) throw businessError("contextLines must be a non-negative integer");
  if (recentMatches !== undefined && (!Number.isSafeInteger(recentMatches) || recentMatches < 0)) throw businessError("recentMatches must be a non-negative integer");
  const result = await logRecordsWithScope(id, true);
  if (!result) throw businessError(`experiment not found: ${id}`);
  const selection = searchLogWindow(result.records.map(row => row.message), query, recentMatches === undefined ? result.records.length : recentMatches, contextLines, recentMatches === undefined);
  const lines = selection.ranges.flatMap(range => range.lines.map(row => ({ line: row.line, match: row.match, ...result.records[row.line - 1] })));
  emit({ id, query, scope: result.scope, detail: result.detail, source: result.source, workerId: result.workerId, runKey: result.runKey,
    searchedLines: result.records.length, matchCount: selection.matchCount, matches: selection.matches, lines });
  return 0;
}

export async function queryLogContext(id: string, source: LogSourceCursor, line: number, column: number, query: string, contextLines = 2): Promise<number> {
  if (!source || !["worker_tail", "local_file"].includes(source.scope) || typeof source.fileIdentity !== "string" || !source.fileIdentity
    || !Number.isSafeInteger(source.startByte) || source.startByte < 0 || !Number.isSafeInteger(source.endByte) || source.endByte < source.startByte
    || !Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(column) || column < 1 || typeof query !== "string" || !query
    || !Number.isSafeInteger(contextLines) || contextLines < 0) throw businessError("LOG_RANGE_INVALID：原位置或范围无效。");
  const result = await logRecordsWithScope(id, true, source);
  if (!result || result.records[line - 1]?.message.slice(column - 1, column - 1 + query.length) !== query) throw businessError("LOG_RANGE_UNAVAILABLE：原命中位置不再匹配。");
  const start = Math.max(0, line - 1 - contextLines), end = Math.min(result.records.length, line + contextLines);
  emit({ id, scope: result.scope, detail: result.detail, source, line, column, firstLine: start + 1, lastLine: end,
    lines: result.records.slice(start, end).map((row, index) => ({ line: start + index + 1, ...row })) });
  return 0;
}
