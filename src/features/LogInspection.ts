/** One immutable returned log window; line numbers refer to this window, not the remote file. */
export function logWindow(text: string, recentLines?: number) {
  if (recentLines !== undefined && (!Number.isSafeInteger(recentLines) || recentLines < 0)) throw new Error("日志行数必须是非负整数。");
  const lines = text ? text.split(/\r?\n/) : [];
  if (text.endsWith("\n")) lines.pop();
  const start = recentLines === undefined ? 0 : Math.max(0, lines.length - recentLines);
  const selected = lines.slice(start);
  return { lines: selected, firstLine: selected.length ? start + 1 : 0, lastLine: selected.length ? lines.length : 0, availableLines: lines.length };
}

/** Find the latest matching lines and merge overlapping context within the same window. */
export function searchLogWindow(lines: string[], query: string, recentMatches: number, contextLines: number, lineMode = false) {
  if (!query) throw new Error("请输入查找文本。");
  if (!Number.isSafeInteger(recentMatches) || recentMatches < 0 || !Number.isSafeInteger(contextLines) || contextLines < 0) throw new Error("命中数和上下文行数必须是非负整数。");
  const matches: { index: number; column: number }[] = [];
  lines.forEach((line, index) => {
    let start = 0, column: number;
    while ((column = line.indexOf(query, start)) !== -1) {
      matches.push({ index, column });
      if (lineMode) break;
      start = column + query.length;
    }
  });
  const selected = recentMatches ? matches.slice(-recentMatches) : [];
  const ranges: { start: number; end: number }[] = [];
  for (const { index } of selected) {
    const start = Math.max(0, index - contextLines), end = Math.min(lines.length - 1, index + contextLines);
    const last = ranges[ranges.length - 1];
    if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
    else ranges.push({ start, end });
  }
  const selectedLines = new Set(selected.map(match => match.index));
  return { matchCount: matches.length, matches: selected.map(({ index, column }) => ({ line: index + 1, column: column + 1, text: lines[index] })),
    ranges: ranges.map(({ start, end }) => ({ firstLine: start + 1, lastLine: end + 1,
      lines: lines.slice(start, end + 1).map((text, offset) => ({ line: start + offset + 1, text, match: selectedLines.has(start + offset) })) })) };
}
