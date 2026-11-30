import type { ConfirmedScopeBatch, ConfirmedScopeOutcome } from "./SyncScopeDelete";

export type ReviewedScopeBatch = { endpoint: string; backend: string; batch: ConfirmedScopeBatch;
  state: "unsent" | "unknown" | "completed" | "failed"; error?: string };

/** One explicit continuation observes sent requests before admitting any remaining group. */
export async function continueReviewedScopeBatches(rows: ReviewedScopeBatch[], ports: {
  observe: (row: ReviewedScopeBatch) => Promise<ConfirmedScopeOutcome[]>;
  execute: (row: ReviewedScopeBatch) => Promise<ConfirmedScopeOutcome[]>;
  validate: (row: ReviewedScopeBatch) => void;
  assertCurrent: () => void;
}): Promise<void> {
  const settle = (row: ReviewedScopeBatch, outcomes: ConfirmedScopeOutcome[]) => {
    if (outcomes.length !== row.batch.rows.length) { row.state = "unknown"; row.error = "目标结果不完整，请查询原请求。"; return; }
    const failures = outcomes.filter(item => item.state !== "completed");
    row.state = !failures.length ? "completed" : failures.some(item => item.state === "unknown") ? "unknown" : "failed";
    row.error = failures.map(item => item.error || "目标未完成").join("；") || undefined;
  };
  for (const row of rows.filter(item => item.state === "unknown")) {
    ports.assertCurrent();
    try { settle(row, await ports.observe(row)); }
    catch (error) { ports.assertCurrent(); row.error = String(error instanceof Error ? error.message : error); }
  }
  ports.assertCurrent();
  const blocked = new Set(rows.filter(item => item.state === "unknown" || item.state === "failed").map(item => item.backend));
  const backends = [...new Set(rows.filter(item => item.state === "unsent" && !blocked.has(item.backend)).map(item => item.backend))];
  const groups = await Promise.allSettled(backends.map(async backend => {
    for (const row of rows.filter(item => item.state === "unsent" && item.backend === backend)) {
      ports.assertCurrent();
      try { ports.validate(row); }
      catch (error) { ports.assertCurrent(); row.state = "failed"; row.error = String(error instanceof Error ? error.message : error); break; }
      // The request becomes unknown before crossing the asynchronous send boundary.
      row.state = "unknown";
      try { settle(row, await ports.execute(row)); }
      catch (error: any) {
        ports.assertCurrent();
        if (error?.sftpNotStarted === true || error?.apiData?.notStarted === true) row.state = "failed";
        row.error = String(error instanceof Error ? error.message : error);
      }
      if ((row.state as ReviewedScopeBatch["state"]) !== "completed") break;
    }
  }));
  const rejected = groups.find((item): item is PromiseRejectedResult => item.status === "rejected");
  if (rejected) throw rejected.reason;
  ports.assertCurrent();
}
