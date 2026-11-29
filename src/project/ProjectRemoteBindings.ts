import * as path from "node:path";
import { canonicalComparablePath } from "./BranchProjectStore";

type Worker = { id?: string; enabled?: boolean; workerHost?: string; hubHost?: string; workerUser?: string; hubUser?: string;
  transferHost?: string; resolvedHost?: string; sftpHost?: string; sshHost?: string;
  workerSshPort?: number; hubSshPort?: number; agentProjectDir?: string; projectWorkDir?: string };
type Target = { id?: string; host?: string; networkHost?: string; transferHost?: string; resolvedHost?: string; sftpHost?: string; sshHost?: string;
  user?: string; port?: number; remotePath?: string; sshBinding?: { alias?: string; requestedPort?: number } };
const remotePath = (value: unknown) => {
  const normalized = String(value || "").trim().replace(/\/{2,}/g, "/");
  return normalized === "/" ? "/" : normalized.replace(/\/+$/, "");
};

/** Compare declared bindings only; a host alias never proves physical identity. */
export function projectRemoteBindingConflict(root: string, targets: Target[], others: Array<{ root: string; workers: Worker[] }>): string | undefined {
  for (const other of others) {
    if (canonicalComparablePath(other.root) === canonicalComparablePath(root)) continue;
    const projectName = path.basename(path.normalize(other.root));
    for (const worker of other.workers) {
      if (worker.enabled === false) continue;
      const hosts = [worker.workerHost, worker.hubHost, worker.transferHost, worker.resolvedHost, worker.sftpHost, worker.sshHost]
        .map(value => String(value || "").trim().toLowerCase()).filter(Boolean);
      const port = Number(worker.workerSshPort || worker.hubSshPort || 22);
      for (const target of targets) {
        const targetHosts = [target.host, target.networkHost, target.transferHost, target.resolvedHost, target.sftpHost, target.sshHost]
          .map(value => String(value || "").trim().toLowerCase()).filter(Boolean);
        const targetPath = remotePath(target.remotePath);
        const host = hosts.find(value => targetHosts.includes(value));
        if (!host) continue;
        // The old normalized 22 may have come from a default; the shared alias
        // can still resolve to the branch's non-22 effective port.
        const sameAliasWithDefault = target.sshBinding?.requestedPort === 22 && port === 22
          && hosts.includes(String(target.sshBinding.alias || "").trim().toLowerCase());
        if (port !== Number(target.port || 22) && !sameAliasWithDefault) continue;
        const parent = remotePath(worker.agentProjectDir);
        const directory = remotePath(worker.projectWorkDir || (parent && projectName ? `${parent}/${projectName}` : ""));
        if (!parent || !projectName || !parent.startsWith("/") || !(parent === "/" ? directory.startsWith("/") && directory !== "/" : directory.startsWith(parent + "/")) || /[\x00-\x1f*?\\]/.test(directory)
            || directory.split("/").some(part => part === "." || part === ".."))
          throw new Error(`项目 ${other.root} 的 Worker ${worker.id || "未知"} 项目代码目录无效，请在服务器设置中修正。`);
        if (targetPath && (targetPath === "/" || targetPath === directory || targetPath.startsWith(directory + "/") || directory.startsWith(targetPath + "/")))
          return `Worker ${target.id || host}（${host}:${port}）的项目代码目录 ${targetPath} 与项目 ${other.root} 的 ${directory} 重叠；请在服务器设置中配置各自独立的项目代码目录。`;
      }
    }
  }
  return undefined;
}
