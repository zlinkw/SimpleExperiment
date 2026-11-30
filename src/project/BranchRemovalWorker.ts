import { parentPort, workerData } from "node:worker_threads";
import { BranchProjectService } from "./BranchProjectService";
import { BranchProjectStore } from "./BranchProjectStore";

if (!parentPort) throw new Error("Branch removal preview requires a worker port.");

try {
  const service = new BranchProjectService(new BranchProjectStore(workerData.registryPath), () => workerData.currentRoot);
  parentPort.postMessage({ ok: true, value: workerData.missing ? service.previewMissingBranchWorktree(workerData.id) : service.previewBranchRemoval(workerData.id) });
} catch (error) {
  parentPort.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
}
