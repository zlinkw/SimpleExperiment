import { logWindow } from "../features/LogInspection";

/** Reuse only the editor's last successful, still-current tail. Never open or advance a log here. */
export function observedPlans(host: any, state: any, redact: (s: string) => string) {
    const plans = state.distributedPlans;
    const windows = host.experimentLogWindows, requests = host.experimentLogRequests;
    const root = state.workspace?.root, generation = state.planMatrixProjectGeneration;
    if (!windows?.size || !requests?.size || !root || !Number.isSafeInteger(generation)
        || !host.projectContextIsCurrent({ root, generation })) return plans;

    return plans.map((plan: any) => {
        if (!plan.projectId || !plan.id) return plan;
        let changed = false;
        const jobs = plan.jobs.map((job: any) => {
            const { workerId, commandId, index } = job;
            if (job.lifecycleProtocol !== 2 || job.status !== "running" || !workerId || !commandId
                || !Number.isSafeInteger(index) || index < 0 || job.statusQueryError || job.observationErrors?.length) return job;
            const key = JSON.stringify([root, generation, workerId, plan.id, commandId, index]);
            const cached = windows.get(key);
            if (!cached?.request || requests.get(key) !== cached.request || cached.projectId !== plan.projectId
                || cached.workflowId !== plan.id || cached.workerId !== workerId || cached.commandId !== commandId || cached.index !== index
                || !Number.isSafeInteger(cached.readAt) || cached.readAt <= 0 || cached.readAt < Date.parse(job.startedAt)
                || typeof cached.text !== "string") return job;
            const { displayStart, displayEnd } = cached;
            const page = logWindow(cached.text);
            if (!Number.isSafeInteger(displayStart) || displayStart < 0 || displayStart >= displayEnd
                || displayEnd !== page.availableLines) return job;
            const logTail = redact(page.lines.slice(displayStart, displayEnd).join("\n"));
            if (!logTail.trim()) return job;
            changed = true;
            return { ...job, logTail, logReadAt: cached.readAt };
        });
        return changed ? { ...plan, jobs } : plan;
    });
}
