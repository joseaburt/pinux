import {
  type AccountPool,
  type Accounts,
  type TokenCounts,
  type TokenUsage,
} from "@pinux/accounts";
import { maskSecrets, type EventBus } from "@pinux/harness";
import { AgentsError } from "./errors.js";
import type { Agents, AgentRuntime, RuntimeEvent, Session, SessionStore, Turn } from "./ports.js";
import { TurnStream } from "./turn.js";
import type {
  AgentEvent,
  OpenOptions,
  SessionRecord,
  SessionRef,
  TurnFailure,
  TurnResult,
} from "./types.js";

export interface AgentsServiceOptions {
  accounts: Accounts;
  pool: AccountPool;
  runtimes: ReadonlyMap<string, AgentRuntime>;
  events: EventBus;
  /** Where sessions are remembered. Omit to remember nothing. */
  store?: SessionStore;
  now?: () => Date;
}

type Settings = Pick<OpenOptions, "model" | "effort" | "permissionMode" | "systemPrompt"> & {
  cwd: string;
};

const ZERO: TokenCounts = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const COMPONENTS = ["input", "output", "cacheRead", "cacheWrite"] as const;

/** This turn's tokens given the session's running total: the difference, or the total itself if it went backwards (a reset). */
function turnDelta(total: TokenCounts, before: TokenCounts): TokenCounts {
  const reset = COMPONENTS.some((c) => total[c] < before[c]);
  const base = reset ? ZERO : before;
  return {
    input: total.input - base.input,
    output: total.output - base.output,
    cacheRead: total.cacheRead - base.cacheRead,
    cacheWrite: total.cacheWrite - base.cacheWrite,
  };
}

const isZero = (c: TokenCounts): boolean => COMPONENTS.every((k) => c[k] === 0);
const add = (a: TokenCounts, b: TokenCounts): TokenCounts => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});

/** The Agents module: opens sessions on the account the pool picks, runs turns through the provider's runtime, and keeps score. */
export class AgentsService implements Agents {
  readonly #o: AgentsServiceOptions;

  constructor(options: AgentsServiceOptions) {
    this.#o = options;
  }

  async open(options: OpenOptions): Promise<Session> {
    const runtime = this.runtime(options.provider);
    const lease = await this.#o.pool.acquire({
      provider: options.provider,
      ...(options.accountId === undefined ? {} : { pin: options.accountId }),
    });
    if (!lease) throw await this.#noAccount(options.provider, options.accountId);
    const session = new SessionImpl(this.#o, runtime, {
      accountId: lease.accountId,
      sessionId: runtime.newSessionId() ?? null,
      started: false,
      settings: settingsOf(options),
      cumulative: {},
      createdAt: this.#now().toISOString(),
      title: "",
    });
    this.#o.events.emit("agents.session.opened", {
      provider: options.provider,
      account: lease.accountId,
      session: session.ref.sessionId,
    });
    return session;
  }

  async resume(ref: SessionRef, options: Partial<Settings> = {}): Promise<Session> {
    if (
      typeof ref.provider !== "string" ||
      typeof ref.accountId !== "string" ||
      typeof ref.started !== "boolean"
    ) {
      throw new AgentsError(
        "INVALID_SESSION_REF",
        "A session ref needs provider, accountId, sessionId and started.",
      );
    }
    const runtime = this.runtime(ref.provider);
    await this.#o.accounts.get(ref.accountId);
    const remembered = ref.sessionId
      ? await this.#o.store?.get(ref.provider, ref.sessionId)
      : undefined;
    const cwd = options.cwd ?? remembered?.record.cwd;
    if (cwd === undefined) {
      throw new AgentsError(
        "SESSION_NOT_FOUND",
        `The folder of session ${String(ref.sessionId)} is not remembered. Pass { cwd } to resume it.`,
      );
    }
    const record = remembered?.record;
    return new SessionImpl(this.#o, runtime, {
      accountId: ref.accountId,
      sessionId: ref.sessionId,
      started: ref.started,
      settings: {
        cwd,
        ...pick("model", options.model ?? record?.model),
        ...pick("effort", options.effort ?? record?.effort),
        ...pick("permissionMode", options.permissionMode ?? record?.permissionMode),
        ...pick("systemPrompt", options.systemPrompt),
      },
      cumulative: remembered?.cumulative ?? {},
      createdAt: record?.createdAt ?? this.#now().toISOString(),
      title: record?.title ?? "",
    });
  }

  async list(): Promise<SessionRecord[]> {
    return (await this.#o.store?.list()) ?? [];
  }

  runtime(provider: string): AgentRuntime {
    const runtime = this.#o.runtimes.get(provider);
    if (!runtime) {
      const known = [...this.#o.runtimes.keys()].join(", ") || "none";
      throw new AgentsError(
        "UNKNOWN_PROVIDER",
        `No plug runs agents for "${provider}". Known providers: ${known}. Add the plug to Harness.create({ plugs: [...] }).`,
      );
    }
    return runtime;
  }

  #now(): Date {
    return this.#o.now?.() ?? new Date();
  }

  async #noAccount(provider: string, pinned: string | undefined): Promise<AgentsError> {
    const first = await this.#o.pool.firstAvailableAt(provider);
    const wanted = pinned === undefined ? `any ${provider} account` : `the account "${pinned}"`;
    return new AgentsError(
      "NO_ACCOUNT_AVAILABLE",
      `${wanted} is not available right now.${first ? ` The first one comes back at ${first}.` : " Register one, enable it or sign it in."}`,
      { details: { provider, ...(first ? { firstAvailableAt: first } : {}) } },
    );
  }
}

function pick<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [P in K]?: V });
}

function settingsOf(options: OpenOptions): Settings {
  return {
    cwd: options.cwd,
    ...pick("model", options.model),
    ...pick("effort", options.effort),
    ...pick("permissionMode", options.permissionMode),
    ...pick("systemPrompt", options.systemPrompt),
  };
}

interface SessionState {
  accountId: string;
  sessionId: string | null;
  started: boolean;
  settings: Settings;
  cumulative: Record<string, TokenCounts>;
  createdAt: string;
  title: string;
}

class SessionImpl implements Session {
  readonly #o: AgentsServiceOptions;
  readonly #runtime: AgentRuntime;
  readonly #s: SessionState;
  #tail: Promise<unknown> = Promise.resolve();

  constructor(options: AgentsServiceOptions, runtime: AgentRuntime, state: SessionState) {
    this.#o = options;
    this.#runtime = runtime;
    this.#s = state;
  }

  get ref(): SessionRef {
    return {
      provider: this.#runtime.id,
      accountId: this.#s.accountId,
      sessionId: this.#s.sessionId,
      started: this.#s.started,
    };
  }

  send(text: string, options: { signal?: AbortSignal } = {}): Turn {
    return new TurnStream((emit) => {
      const run = this.#tail.then(() => this.#turn(text, options.signal, emit));
      this.#tail = run.catch(() => undefined);
      return run;
    });
  }

  async #turn(
    text: string,
    signal: AbortSignal | undefined,
    emit: (e: AgentEvent) => void,
  ): Promise<TurnResult> {
    const o = this.#o;
    const startedAt = Date.now();
    const at = (): string => (o.now?.() ?? new Date()).toISOString();
    const accountId = this.#s.accountId;
    const provider = this.#runtime.id;
    const bus = (): { provider: string; account: string; session: string | null } => ({
      provider,
      account: accountId,
      session: this.#s.sessionId,
    });
    const send = (event: AgentEvent): void => {
      emit(event);
    };
    if (this.#s.title === "")
      this.#s.title = maskSecrets(text.trim().split("\n")[0] ?? "").slice(0, 60);

    send({ type: "turn.started", at: at(), accountId, sessionId: this.#s.sessionId });
    o.events.emit("agents.turn.started", bus());

    let lastCompleted = "";
    const failures: string[] = [];
    const usages: Extract<RuntimeEvent, { type: "usage" }>[] = [];
    let done: Extract<RuntimeEvent, { type: "done" }> | undefined;
    let sawSession = false;
    try {
      const { env } = await o.accounts.processEnv(accountId);
      const input = {
        env,
        cwd: this.#s.settings.cwd,
        prompt: text,
        sessionId: this.#s.sessionId,
        started: this.#s.started,
        ...pick("model", this.#s.settings.model),
        ...pick("effort", this.#s.settings.effort),
        ...pick("permissionMode", this.#s.settings.permissionMode),
        ...pick("systemPrompt", this.#s.settings.systemPrompt),
        ...pick("signal", signal),
      };
      for await (const event of this.#runtime.runTurn(input)) {
        switch (event.type) {
          case "session":
            sawSession = true;
            this.#s.sessionId = event.sessionId;
            break;
          case "text.delta":
            send({ type: "text.delta", at: at(), text: event.text });
            break;
          case "text.completed":
            lastCompleted = event.text;
            send({ type: "text.completed", at: at(), text: event.text });
            break;
          case "tool.started":
            send({
              type: "tool.started",
              at: at(),
              id: event.id,
              name: event.name,
              input: event.input,
            });
            break;
          case "tool.completed":
            send({
              type: "tool.completed",
              at: at(),
              id: event.id,
              name: event.name,
              output: event.output,
              isError: event.isError,
            });
            break;
          case "usage":
            usages.push(event);
            break;
          case "failure":
            failures.push(event.message);
            break;
          case "done":
            done = event;
            break;
        }
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
    // On a failure `done.text` is the CLI's own error message (it may hold anything): only what the agent said counts.
    const finalText = done?.ok === true ? (done.text ?? lastCompleted) : lastCompleted;
    if (sawSession) this.#s.started = true;

    const durationMs = Date.now() - startedAt;
    if (done?.ok === true && signal?.aborted !== true) {
      const delta = await this.#recordTokens(usages, emit, at);
      this.#s.started = true;
      await this.#remember(at());
      await o.pool.reportSuccess(accountId).catch(() => undefined);
      send({ type: "turn.completed", at: at(), text: finalText, durationMs });
      o.events.emit("agents.turn.completed", { ...bus(), durationMs });
      return { ok: true, text: finalText, usage: delta, durationMs, accountId };
    }

    const failure = await this.#fail(done, failures, signal);
    if (sawSession) await this.#remember(at());
    send({ type: "turn.failed", at: at(), ...failure });
    o.events.emit("agents.turn.failed", { ...bus(), kind: failure.kind });
    return { ok: false, text: finalText, usage: {}, durationMs, failure, accountId };
  }

  async #fail(
    done: Extract<RuntimeEvent, { type: "done" }> | undefined,
    failures: string[],
    signal: AbortSignal | undefined,
  ): Promise<TurnFailure> {
    if (signal?.aborted === true)
      return { kind: "aborted", message: "The turn was aborted by the caller." };
    const said = [...failures, done?.stderr ?? ""].filter((t) => t !== "").join("\n");
    const classified = this.#runtime.classify({
      said,
      exitCode: done?.exitCode ?? null,
      signal: done?.signal ?? null,
    });
    const failure: TurnFailure = {
      kind: classified.kind,
      message: classified.message,
      ...(classified.resetsAt ? { resetsAt: classified.resetsAt } : {}),
    };
    const reportKind =
      failure.kind === "quota-limit"
        ? "limit"
        : failure.kind === "quota-account"
          ? "account"
          : failure.kind === "auth"
            ? "auth"
            : undefined;
    if (reportKind) {
      await this.#o.pool
        .reportLimit(this.#s.accountId, {
          kind: reportKind,
          message: said,
          ...(failure.resetsAt ? { resetsAt: failure.resetsAt } : {}),
        })
        .catch(() => undefined);
    }
    return failure;
  }

  /** Turns what the runtime reported into this turn's tokens per model, records them on the account and announces them. */
  async #recordTokens(
    usages: Extract<RuntimeEvent, { type: "usage" }>[],
    emit: (e: AgentEvent) => void,
    at: () => string,
  ): Promise<TokenUsage> {
    const perTurn: Record<string, TokenCounts> = {};
    for (const usage of usages) {
      for (const [model, counts] of Object.entries(usage.perModel)) {
        const delta = usage.cumulative
          ? turnDelta(counts, this.#s.cumulative[model] ?? ZERO)
          : counts;
        if (usage.cumulative) this.#s.cumulative[model] = counts;
        perTurn[model] = add(perTurn[model] ?? ZERO, delta);
      }
    }
    for (const [model, tokens] of Object.entries(perTurn)) {
      if (isZero(tokens)) continue;
      await this.#o.accounts.recordTokenUsage(this.#s.accountId, model, tokens);
      emit({ type: "usage", at: at(), model, tokens });
    }
    return perTurn;
  }

  async #remember(now: string): Promise<void> {
    const { sessionId } = this.#s;
    if (!this.#o.store || sessionId === null) return;
    const { settings } = this.#s;
    await this.#o.store.save(
      {
        provider: this.#runtime.id,
        accountId: this.#s.accountId,
        sessionId,
        cwd: settings.cwd,
        title: this.#s.title,
        ...pick("model", settings.model),
        ...pick("effort", settings.effort),
        ...pick("permissionMode", settings.permissionMode),
        createdAt: this.#s.createdAt,
        updatedAt: now,
      },
      this.#s.cumulative,
    );
  }
}
