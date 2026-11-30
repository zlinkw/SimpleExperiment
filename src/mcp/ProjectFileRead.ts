import * as fs from "node:fs/promises";
import * as path from "node:path";

/** Project files use the existing 256 KiB log-read page size; callers can continue by byte offset. */
export async function readProjectFile(root: string, relative: string, offset = 0, version?: string): Promise<unknown> {
  if (!relative || path.isAbsolute(relative) || !Number.isSafeInteger(offset) || offset < 0)
    throw Error("MCP_PROJECT_FILE_REQUIRED");
  const project = await fs.realpath(root);
  const file = await fs.realpath(path.resolve(project, relative));
  const inside = path.relative(project, file);
  if (!inside || inside === ".." || inside.startsWith(".." + path.sep) || path.isAbsolute(inside))
    throw Error("MCP_PROJECT_FILE_REQUIRED");
  const handle = await fs.open(file, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw Error("MCP_PROJECT_FILE_REQUIRED");
    if (offset > info.size) throw Error("MCP_PROJECT_FILE_OFFSET_INVALID");
    const identity = (stat: typeof info) => [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
    const currentVersion = identity(info);
    if (offset > 0 && !version) throw Error("MCP_PROJECT_FILE_VERSION_REQUIRED");
    if (version && version !== currentVersion) throw Error("MCP_PROJECT_FILE_CHANGED");
    const data = Buffer.alloc(Math.min(256 * 1024, info.size - offset));
    const { bytesRead } = await handle.read(data, 0, data.length, offset);
    const after = await handle.stat();
    if (identity(after) !== currentVersion || bytesRead !== data.length)
      throw Error("MCP_PROJECT_FILE_CHANGED");
    return { path: relative, encoding: "base64", content: data.subarray(0, bytesRead).toString("base64"),
      offset, nextOffset: offset + bytesRead < info.size ? offset + bytesRead : null, size: info.size, modifiedAt: info.mtime.toISOString(), version: currentVersion };
  } finally { await handle.close(); }
}
