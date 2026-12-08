import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export const CHAT_CONFIRMATION_KEY = "simpleExperiment.mcp.chatConfirmation.v1";
type Request = { kind: string; title: string; detail?: string; choices?: any[]; [key: string]: unknown };
type Reply = { requestId: string; decision: "confirm" | "cancel"; selection?: string[]; value?: string; paths?: string[]; userConfirmation?: string; exactTargets?: unknown[] };
type Scope = { broker: ChatConfirmations; root: string; operationId: string; tool: string; signal?: AbortSignal; epoch: number };
const invocation = new AsyncLocalStorage<Scope>();

/** A reply resumes one suspended prompt. It never replays an operation or grants unrelated actions. */
export class ChatConfirmations {
  private epoch = 0;
  private readonly pending = new Map<string, { view: Record<string, any>; resolve(value: Reply): void; reject(error: Error): void }>();
  constructor(private readonly ports: {
    root(): string; get(): boolean; set(enabled: boolean): PromiseLike<void>; changed(): void;
  }) {}
  enabled(): boolean { return this.ports.get() === true; }
  assertCurrent(scope: Scope, root: string): void {
    scope.signal?.throwIfAborted();
    if (root !== this.ports.root() || scope.epoch !== this.epoch || !this.enabled()) throw Error("MCP_CHAT_CONFIRMATION_DISABLED");
  }
  status(operationId?: string): Record<string, any> {
    return { workspace: this.ports.root(), enabled: this.enabled(), pending: [...this.pending.values()]
      .filter(row => row.view.workspace === this.ports.root() && (!operationId || row.view.operationId === operationId)).map(row => structuredClone(row.view)) };
  }
  async setEnabled(enabled: boolean): Promise<void> {
    if (!enabled) this.cancelPending("MCP_CHAT_CONFIRMATION_DISABLED");
    await this.ports.set(enabled);
    this.ports.changed();
  }
  cancelPending(reason: string): void {
    this.epoch++;
    for (const row of [...this.pending.values()]) row.reject(Error(reason));
  }
  run<T>(operationId: string, tool: string, signal: AbortSignal | undefined, work: () => Promise<T>, force = false): Promise<T> {
    return this.enabled() || force ? invocation.run({ broker: this, root: this.ports.root(), operationId, tool, signal, epoch: this.epoch }, work) : work();
  }
  async enable(): Promise<Record<string, any>> {
    if (this.enabled()) return this.status();
    const epoch = this.epoch, root = this.ports.root();
    const reply = await requestChatConfirmation({ kind: "enable", title: "启用当前项目的聊天代理确认",
      detail: "允许 AI 在聊天中完整展示待确认操作，收到本人明确回复后，通过 MCP 接续该次确认。覆盖首次项目授权；永久删除仍逐次确认两次完整路径。可随时关闭，原生入口保留。" });
    if (reply?.decision !== "confirm") return { ...this.status(), cancelled: true };
    if (epoch !== this.epoch || root !== this.ports.root()) throw Error("MCP_CONFIRMATION_CANCELLED");
    await this.setEnabled(true);
    return this.status();
  }
  respond(reply: Reply): Record<string, any> {
    const row = this.pending.get(reply.requestId);
    if (!row || row.view.workspace !== this.ports.root()) throw Error("MCP_CONFIRMATION_NOT_PENDING");
    if (reply.decision === "confirm" && !reply.userConfirmation?.trim()) throw Error("MCP_EXPLICIT_USER_REPLY_REQUIRED");
    if (reply.decision !== "confirm" && reply.decision !== "cancel") throw Error("MCP_CONFIRMATION_DECISION_INVALID");
    if (reply.decision === "confirm" && row.view.exactTargets && !isDeepStrictEqual(reply.exactTargets, row.view.exactTargets)) throw Error("MCP_CONFIRMATION_TARGETS_MISMATCH");
    row.resolve(reply);
    return { ok: true, requestId: reply.requestId, decision: reply.decision, operationId: row.view.operationId };
  }
  request(scope: Scope, prompt: Request): Promise<Reply> {
    const root = scope.root;
    if (root !== this.ports.root()) throw Error("MCP_WORKSPACE_CHANGED");
    if (scope.epoch !== this.epoch) throw Error("MCP_CHAT_CONFIRMATION_DISABLED");
    scope.signal?.throwIfAborted();
    const requestId = "confirmation-" + randomUUID();
    return new Promise((resolve, reject) => {
      const finish = (reply?: Reply, error?: Error) => {
        if (!this.pending.delete(requestId)) return;
        scope.signal?.removeEventListener("abort", abort);
        this.ports.changed();
        if (error) reject(error);
        else if (root !== this.ports.root()) reject(Error("MCP_WORKSPACE_CHANGED"));
        else resolve(reply!);
      };
      const abort = () => finish(undefined, Error("MCP_CONFIRMATION_CANCELLED"));
      this.pending.set(requestId, { view: { ...structuredClone(prompt), requestId, workspace: root,
        operationId: scope.operationId, tool: scope.tool, createdAt: new Date().toISOString(),
        instruction: "完整展示本请求后等待用户明确回复；禁止自行确认、预确认下一步或复用以前的同意。" },
        resolve: reply => finish(reply), reject: error => finish(undefined, error) });
      scope.signal?.addEventListener("abort", abort, { once: true });
      this.ports.changed();
    });
  }
}
export function chatConfirmationActive(): boolean { return !!invocation.getStore(); }
export function assertChatConfirmationCurrent(): void {
  const scope = invocation.getStore();
  if (scope) scope.broker.assertCurrent(scope, scope.root);
}
/** One in-process handoff to the installed companion; HTTP flags alone cannot create approvals. */
const handoffs = new Map<string, { method: string; params: any; scope: Scope; root: string; claimed: boolean; active: boolean }>();
export function registerChatHandoff(method: string, params: any): { id: string; dispose(): void } | undefined {
  const scope = invocation.getStore();
  if (!scope) return undefined;
  const root = scope.broker.status().workspace;
  scope.broker.assertCurrent(scope, root);
  const id = randomUUID();
  const value = { method, params: JSON.parse(JSON.stringify(params)), scope, root, claimed: false, active: true };
  handoffs.set(id, value);
  return { id, dispose: () => { value.active = false; handoffs.delete(id); } };
}
export function takeChatHandoff(id: string, method: string, params: any) {
  const value = handoffs.get(id);
  if (!value || value.claimed || value.method !== method || !isDeepStrictEqual(params, value.params)) throw Error("MCP_CONFIRMATION_HANDOFF_INVALID");
  value.scope.broker.assertCurrent(value.scope, value.root);
  value.claimed = true;
  const assertCurrent = () => value.scope.broker.assertCurrent(value.scope, value.root);
  const assertOpen = () => { if (!value.active) throw Error("MCP_CONFIRMATION_HANDOFF_CLOSED"); assertCurrent(); };
  return { assertCurrent,
    request: (prompt: Request) => { assertOpen(); return value.scope.broker.request(value.scope, prompt); },
    run: <T>(work: () => Promise<T>) => { assertOpen(); return invocation.run(value.scope, work); } };
}
export function requestChatConfirmation(prompt: Request): Promise<Reply> | undefined {
  const scope = invocation.getStore();
  return scope?.broker.request(scope, prompt);
}
