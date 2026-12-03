export interface ResearchFileVersion { size: number; sha256: string }
export type ResearchInventory = Record<string, ResearchFileVersion>;

/** A manual weight copy must not overlap a live or unidentifiable task window. */
export function assertResearchWeightTaskSnapshot(snapshot: any, relative: string): void {
  const path = require("node:path").posix;
  const absolute = (value: unknown): value is string => typeof value === "string" && value.startsWith("/")
    && value !== "/" && !/[\\\x00-\x1f]/.test(value) && path.normalize(value) === value;
  if (snapshot?.error || snapshot?.queryComplete !== true || snapshot?.executionOnly !== true
      || snapshot?.capabilities?.taskLifecycle !== 2 || !absolute(snapshot.socketPath) || !absolute(snapshot.inventoryRoot)
      || !Array.isArray(snapshot.tasks) || !Array.isArray(snapshot.legacyUnscoped) || !Array.isArray(snapshot.foreignActivePaths))
    throw new Error("任务窗口状态或项目根未核实，未同步权重。");
  const overlaps = (a: string, b: string) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
  const target = path.resolve(snapshot.inventoryRoot, relative);
  if (snapshot.legacyUnscoped.some((row: any) => !row || row.rootRelation !== "different" || !absolute(row.projectRoot) || overlaps(target, row.projectRoot))
      || snapshot.foreignActivePaths.some((file: unknown) => !absolute(file) || overlaps(target, file)))
    throw new Error("其他任务的产物范围未知或与所选权重重叠，未同步。");
  for (const task of snapshot.tasks) {
    const pane = task?.observation?.tmux;
    if (!pane || typeof pane.dead !== "boolean") throw new Error("任务窗口退出状态未知，未同步权重。");
    if (pane.dead) continue;
    const paths = [task.outputDir, ...(Array.isArray(task.outputs) ? task.outputs : []), task.collectionResultCsv].filter(Boolean);
    if (!paths.length || paths.some((file: unknown) => typeof file !== "string" || !file || file.startsWith("/")
      || /[\\\x00-\x1f]/.test(file) || file.split("/").some(part => !part || part === "." || part === "..")))
      throw new Error("运行任务的产物范围未知，未同步权重。");
    if (paths.some((file: string) => overlaps(target, path.resolve(snapshot.inventoryRoot, file))))
      throw new Error("运行任务使用所选权重路径，未同步。");
  }
}

/** Compare observed content only; a failed or incomplete inventory is never treated as an empty one. */
export function compareResearchInventory(expected: ResearchInventory, actual: ResearchInventory, unverified: Record<string, string> = {}, selected: string[] = []) {
  const paths = [...new Set([...selected, ...Object.keys(expected), ...Object.keys(actual), ...Object.keys(unverified)])].sort();
  return paths.map(path => {
    const left = expected[path], right = actual[path];
    if (unverified[path]) return { path, state: "unknown" as const, error: unverified[path], expected: left, actual: right };
    if (right && (!Number.isSafeInteger(right.size) || right.size < 0 || !/^[a-f0-9]{64}$/i.test(right.sha256 || "")))
      return { path, state: "unknown" as const, error: "文件内容身份未核实", expected: left, actual: right };
    if (!left && !right) return { path, state: "absent" as const };
    if (!left) return { path, state: "remote-only" as const, actual: right };
    if (!right) return { path, state: "missing" as const, expected: left };
    return { path, state: left.size === right.size && left.sha256.toLowerCase() === right.sha256.toLowerCase() ? "same" as const : "different" as const,
      expected: left, actual: right };
  });
}
