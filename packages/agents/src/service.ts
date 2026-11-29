import {
  type AccountPool,
  type Accounts,
  type TokenCounts,
  type TokenUsage,
} from "@pinux/accounts";
import {
  defineState,
  isHarnessError,
  maskSecrets,
  type EventBus,
  type StateStore,
} from "@pinux/harness";
import {
  UniverseError,
  type Confinement,
  type Universe,
  type UniverseViolation,
  type Universes,
} from "@pinux/universe";
import { rm } from "node:fs/promises";
import { z } from "zod";
import { readOnlyUniverse, scrubEnv } from "./boundary.js";
import { continuationMessage, hasProgress, type TurnProgress } from "./continuation.js";
import { AgentsError } from "./errors.js";
import type {
  Agents,
  AgentRuntime,
  RuntimeEvent,
  Session,
  SessionMover,
  SessionStore,
  Turn,
  TurnBoundary,
} from "./ports.js";
import { TurnStream } from "./turn.js";
import type {
  AgentEvent,
  OpenOptions,
  SessionRecord,
  SessionRef,
  TurnFailure,
  TurnResult,
  UniverseOptions,
} from "./types.js";

/** What the Agents service needs. The Agents module builds it for you. */
export interface AgentsServiceOptions {
  accounts: Accounts;
  pool: AccountPool;
  runtimes: ReadonlyMap<string, AgentRuntime>;
  events: EventBus;
  /** Where sessions are remembered. Omit to remember nothing. */
  store?: SessionStore;
  /** Carries a session between accounts, per provider. Without one for a provider, its sessions cannot be relayed. */
  movers?: ReadonlyMap<string, SessionMover>;
  /** Holds the one-live-instance lock of each session. */
  state?: StateStore;
  /** The universe of each session. */
  universes: Universes;
  /** Enforces the universe on the CLI. Without one, a session can only run with no boundary, on purpose. */
  confinement?: Confinement;
  /** The harness data folder: the agent never sees it. */
  home: string;
  now?: () => Date;
}

type Settings = Pick<OpenOptions, "model" | "effort" | "permissionMode" | "systemPrompt"> & {
  cwd: string;
  /** What the agent may see and touch. Default: the working folder. */
  universe: UniverseOptions;
};

type RelayReason = "limit" | "billing" | "paused" | "cooldown" | "signed-out" | "disabled";
/** Why the current account cannot take the turn, and what its CLI said (masked), when known. */
interface Blocked {
  reason: RelayReason;
  said?: string;
}

const REASONS: Record<RelayReason, string> = {
  limit: "at its usage limit",
  billing: "unusable (billing)",
  paused: "paused",
  cooldown: "cooling down after a limit",
  "signed-out": "signed out",
  disabled: "disabled",
};

/** Joins two pieces of text with a line break, skipping empty ones. */
const join = (a: string, b: string): string => (a === "" ? b : b === "" ? a : `${a}\n${b}`);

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
    await this.#requireBoundary(options.universe);
    const lease = await this.#o.pool.acquire({
      provider: options.provider,
      ...(options.accountId === undefined ? {} : { pin: options.accountId }),
    });
    if (!lease) throw await this.#noAccount(options.provider, options.accountId);
    const session = new SessionImpl(this.#o, runtime, {
      accountId: lease.accountId,
      pinned: options.accountId !== undefined,
      sessionId: runtime.newSessionId() ?? null,
      started: false,
      settings: settingsOf(options),
      cumulative: {},
      createdAt: this.#now().toISOString(),
      title: "",
    });
    await session.prepare();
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
    const universe = options.universe ?? record?.universe ?? {};
    await this.#requireBoundary(universe);
    const resumed = new SessionImpl(this.#o, runtime, {
      accountId: ref.accountId,
      pinned: false,
      sessionId: ref.sessionId,
      started: ref.started,
      settings: {
        cwd,
        universe,
        ...pick("model", options.model ?? record?.model),
        ...pick("effort", options.effort ?? record?.effort),
        ...pick("permissionMode", options.permissionMode ?? record?.permissionMode),
        ...pick("systemPrompt", options.systemPrompt),
      },
      cumulative: remembered?.cumulative ?? {},
      createdAt: record?.createdAt ?? this.#now().toISOString(),
      title: record?.title ?? "",
    });
    await resumed.prepare();
    return resumed;
  }

  async list(): Promise<SessionRecord[]> {
    return (await this.#o.store?.list()) ?? [];
  }

  /** Fails before anything runs when there would be no boundary and the caller did not ask for none. */
  async #requireBoundary(universe: UniverseOptions | undefined): Promise<void> {
    if (universe?.unrestricted) return;
    const { confinement } = this.#o;
    if (!confinement) {
      throw new UniverseError(
        "CONFINEMENT_UNAVAILABLE",
        "No Plug enforces the universe. Add one (`universeSrt()` from @pinux/universe-srt) to Harness.create({ plugs }), or open the session with `universe: { unrestricted: { reason } }` to run with no boundary on purpose.",
        {
          details: {
            missing: [{ what: "a Confinement Plug", install: "npm install @pinux/universe-srt" }],
          },
        },
      );
    }
    const status = await confinement.available();
    if (!status.available) {
      const list = status.missing.map((m) => `${m.what}: ${m.install}`).join("; ");
      throw new UniverseError("CONFINEMENT_UNAVAILABLE", `Cannot enforce the universe: ${list}`, {
        details: { missing: status.missing },
      });
    }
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
    const what =
      pinned === undefined
        ? `No ${provider} account is available right now.`
        : `The account "${pinned}" is not available right now.`;
    return new AgentsError(
      "NO_ACCOUNT_AVAILABLE",
      `${what}${first ? ` The first one comes back at ${first}.` : " Register one, enable it or sign it in."}`,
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
    universe: options.universe ?? {},
    ...pick("model", options.model),
    ...pick("effort", options.effort),
    ...pick("permissionMode", options.permissionMode),
    ...pick("systemPrompt", options.systemPrompt),
  };
}

interface SessionState {
  accountId: string;
  /** The caller chose the account: it is never replaced. */
  pinned: boolean;
  sessionId: string | null;
  started: boolean;
  settings: Settings;
  cumulative: Record<string, TokenCounts>;
  createdAt: string;
  title: string;
  /** The universe resolved for `universeFor`. It is built again when the session moves to another account. */
  universe?: Universe;
  universeFor?: string;
  /** The universe the caller was last told about, so `universe.ready` is sent once per universe. */
  announced?: Universe;
}

/** What one run of the CLI left behind. */
interface Attempt {
  ok: boolean;
  /** The answer, when it worked; what the agent said before the cut, when it did not. */
  text: string;
  usages: Extract<RuntimeEvent, { type: "usage" }>[];
  done: Extract<RuntimeEvent, { type: "done" }> | undefined;
  failures: string[];
  sawSession: boolean;
  progress: TurnProgress;
  violations: UniverseViolation[];
}

const LockState = defineState(1, z.object({ at: z.string() }));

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

  /** Resolves the universe now, so a bad file or a system that cannot confine fails before the first message. */
  async prepare(): Promise<void> {
    const { env } = await this.#o.accounts.processEnv(this.#s.accountId);
    await this.#boundary(env);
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
      const run = this.#tail.then(() => this.#locked(() => this.#turn(text, options.signal, emit)));
      this.#tail = run.catch(() => undefined);
      return run;
    });
  }

  /** One live instance per session across processes: the lock is held for the whole turn, relay included. */
  async #locked(run: () => Promise<TurnResult>): Promise<TurnResult> {
    const { state } = this.#o;
    const id = this.#s.sessionId;
    if (!state || id === null) return run();
    let result: TurnResult | undefined;
    try {
      await state.update(
        `agents/locks/${this.#runtime.id}-${id.toLowerCase()}`,
        LockState,
        async () => {
          result = await run();
          return { at: new Date().toISOString() };
        },
      );
    } catch (error) {
      if (result === undefined && isHarnessError(error, "STATE_LOCKED")) {
        return this.#failedResult(
          {
            kind: "unknown",
            message: "Another process is running a turn on this session. Try again in a moment.",
          },
          "",
          0,
        );
      }
      throw error;
    }
    return result as unknown as TurnResult;
  }

  #failedResult(failure: TurnFailure, text: string, durationMs: number): TurnResult {
    return { ok: false, text, usage: {}, durationMs, failure, accountId: this.#s.accountId };
  }

  async #turn(
    text: string,
    signal: AbortSignal | undefined,
    emit: (e: AgentEvent) => void,
  ): Promise<TurnResult> {
    const o = this.#o;
    const startedAt = Date.now();
    const at = (): string => (o.now?.() ?? new Date()).toISOString();
    const provider = this.#runtime.id;
    const bus = (): { provider: string; account: string; session: string | null } => ({
      provider,
      account: this.#s.accountId,
      session: this.#s.sessionId,
    });
    if (this.#s.title === "")
      this.#s.title = maskSecrets(text.trim().split("\n")[0] ?? "").slice(0, 60);

    emit({
      type: "turn.started",
      at: at(),
      accountId: this.#s.accountId,
      sessionId: this.#s.sessionId,
    });
    o.events.emit("agents.turn.started", bus());

    const tried = new Set<string>([this.#s.accountId]);
    let prompt = text;
    let carried = ""; // what the person already received on accounts that were cut off
    let relayReason: Blocked | undefined;

    for (;;) {
      // An account that is paused, cooling or signed out before the turn starts is replaced before it fails.
      relayReason ??= await this.#blockedReason();
      if (relayReason !== undefined) {
        const relay = await this.#relay(
          relayReason.reason,
          relayReason.said,
          tried,
          text,
          { text: "", tools: [] },
          emit,
          at,
        );
        if ("failure" in relay)
          return this.#end(relay.failure, carried, startedAt, emit, at, undefined);
        prompt = relay.prompt;
        relayReason = undefined;
      }

      const attempt = await this.#attempt(prompt, signal, emit, at);
      const finalText = join(carried, attempt.text);
      if (attempt.ok && signal?.aborted !== true) {
        const usage = await this.#recordTokens(attempt.usages, emit, at);
        this.#s.started = true;
        await this.#remember(at());
        await o.pool.reportSuccess(this.#s.accountId).catch(() => undefined);
        const durationMs = Date.now() - startedAt;
        emit({ type: "turn.completed", at: at(), text: finalText, durationMs });
        o.events.emit("agents.turn.completed", { ...bus(), durationMs });
        return {
          ok: true,
          text: finalText,
          usage,
          durationMs,
          accountId: this.#s.accountId,
          ...(attempt.violations.length > 0 ? { violations: attempt.violations } : {}),
        };
      }

      if (attempt.sawSession) this.#s.started = true;
      const failure = await this.#fail(attempt, signal);
      // A limit that cuts the turn: continue on another account. Anything else is a plain failure.
      if (failure.kind !== "quota-limit" && failure.kind !== "quota-account") {
        return this.#end(failure, join(carried, attempt.text), startedAt, emit, at, attempt);
      }
      carried = join(carried, attempt.progress.text);
      const relay = await this.#relay(
        failure.kind === "quota-limit" ? "limit" : "billing",
        failure.message,
        tried,
        text,
        attempt.progress,
        emit,
        at,
      );
      if ("failure" in relay)
        return this.#end(relay.failure, carried, startedAt, emit, at, attempt);
      prompt = relay.prompt;
    }
  }

  async #end(
    failure: TurnFailure,
    text: string,
    startedAt: number,
    emit: (e: AgentEvent) => void,
    at: () => string,
    attempt: Attempt | undefined,
  ): Promise<TurnResult> {
    if (attempt?.sawSession) await this.#remember(at());
    emit({ type: "turn.failed", at: at(), ...failure });
    this.#o.events.emit("agents.turn.failed", {
      provider: this.#runtime.id,
      account: this.#s.accountId,
      session: this.#s.sessionId,
      kind: failure.kind,
    });
    const result = this.#failedResult(failure, text, Date.now() - startedAt);
    return attempt && attempt.violations.length > 0
      ? { ...result, violations: attempt.violations }
      : result;
  }

  /** Runs the CLI once on the current account and forwards what it says. */
  async #attempt(
    prompt: string,
    signal: AbortSignal | undefined,
    emit: (e: AgentEvent) => void,
    at: () => string,
  ): Promise<Attempt> {
    const failures: string[] = [];
    const usages: Attempt["usages"] = [];
    const progress: TurnProgress = { text: "", tools: [] };
    let lastCompleted = "";
    let streaming = "";
    let done: Attempt["done"];
    let sawSession = false;
    const violations: UniverseViolation[] = [];
    try {
      const { env: accountEnv } = await this.#o.accounts.processEnv(this.#s.accountId);
      const { boundary, env } = await this.#boundary(accountEnv);
      if (this.#s.universe && this.#s.announced !== this.#s.universe) {
        this.#s.announced = this.#s.universe;
        emit({ type: "universe.ready", at: at(), universe: this.#s.universe });
      }
      const input = {
        env,
        ...(boundary ? { boundary } : {}),
        cwd: this.#s.settings.cwd,
        prompt,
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
            streaming += event.text;
            emit({ type: "text.delta", at: at(), text: event.text });
            break;
          case "text.completed":
            lastCompleted = event.text;
            progress.text = join(progress.text, event.text);
            streaming = "";
            emit({ type: "text.completed", at: at(), text: event.text });
            break;
          case "tool.started":
            progress.tools.push({ name: event.name, input: event.input, done: false });
            emit({
              type: "tool.started",
              at: at(),
              id: event.id,
              name: event.name,
              input: event.input,
            });
            break;
          case "tool.completed": {
            const tool = progress.tools.findLast(
              (t) => !t.done && (event.name === null || t.name === event.name),
            );
            if (tool) tool.done = true;
            emit({
              type: "tool.completed",
              at: at(),
              id: event.id,
              name: event.name,
              output: event.output,
              isError: event.isError,
            });
            break;
          }
          case "usage":
            usages.push(event);
            break;
          case "violation":
            await this.#violation(event.violation, violations, emit, at);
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
    // Text that was streaming when the process was cut still reached the person.
    if (streaming !== "") progress.text = join(progress.text, streaming);
    const ok = done?.ok === true;
    // On a failure `done.text` is the CLI's own error message (it may hold anything): only what the agent said counts.
    const text = ok ? (done?.text ?? lastCompleted) : lastCompleted;
    return { ok, text, usages, done, failures, sawSession, progress, violations };
  }

  /**
   * The boundary of this attempt: the universe of this account, what its CLI needs, and a child environment without secrets.
   * With `unrestricted` there is none, and the CLI runs as in 0.1 with what its own permission mode allows.
   */
  async #boundary(
    accountEnv: Record<string, string | undefined>,
  ): Promise<{ boundary?: TurnBoundary; env: Record<string, string | undefined> }> {
    const { universes, confinement, accounts } = this.#o;
    const { settings } = this.#s;
    if (settings.universe.unrestricted) {
      if (this.#s.universeFor !== this.#s.accountId || this.#s.universe === undefined) {
        this.#s.universe = await universes.resolve({ ...settings.universe, cwd: settings.cwd });
        this.#s.universeFor = this.#s.accountId;
      }
      return { env: accountEnv };
    }
    if (!confinement) {
      throw new UniverseError("CONFINEMENT_UNAVAILABLE", "No Plug enforces the universe.");
    }
    const account = await accounts.get(this.#s.accountId);
    const needs = await this.#runtime.boundary({
      configDir: account.configDir,
      env: accountEnv,
      ...pick("permissionMode", settings.permissionMode),
    });
    if (this.#s.universe === undefined || this.#s.universeFor !== this.#s.accountId) {
      // The folders of the other accounts are closed: the session needs its own account, not theirs.
      const others = (await accounts.list())
        .filter((a) => a.id !== this.#s.accountId)
        .map((a) => a.configDir);
      this.#s.universe = await universes.resolve({
        ...settings.universe,
        cwd: settings.cwd,
        providerDomains: needs.domains,
        protect: [this.#o.home, ...others],
      });
      this.#s.universeFor = this.#s.accountId;
    }
    const universe = needs.readOnly ? readOnlyUniverse(this.#s.universe) : this.#s.universe;
    return {
      boundary: { confinement, universe, needs: needs.needs },
      env: scrubEnv(accountEnv),
    };
  }

  /** Records what the boundary stopped. What the system could not block (a file created where it cannot deny) is removed. */
  async #violation(
    violation: UniverseViolation,
    into: UniverseViolation[],
    emit: (e: AgentEvent) => void,
    at: () => string,
  ): Promise<void> {
    if (violation.via === "post-turn-check" && violation.kind === "file") {
      await rm(violation.target, { recursive: true, force: true }).catch(() => undefined);
    }
    into.push(violation);
    this.#o.universes.report(violation);
    emit({ type: "universe.violation", at: at(), ...violation });
  }

  /** Why the current account cannot take a turn right now, if it cannot. */
  async #blockedReason(): Promise<Blocked | undefined> {
    const row = (await this.#o.pool.status()).find((s) => s.id === this.#s.accountId);
    switch (row?.state) {
      case "paused":
        return { reason: "paused" };
      case "cooling": {
        // The pool keeps what the CLI said (already masked): flatten and shorten it before it reaches the caller.
        const said = row.cooldown?.message;
        return {
          reason: row.cooldown?.kind === "account" ? "billing" : "cooldown",
          ...(said ? { said: maskSecrets(said.replace(/\s+/g, " ").trim()).slice(0, 200) } : {}),
        };
      }
      case "logged-out":
        return { reason: "signed-out" };
      case "disabled":
        return { reason: "disabled" };
      default:
        return undefined;
    }
  }

  /**
   * Moves the session to another account of the same provider and tells how to resume. Never repeats a tool that may have
   * run. Without another account (or with a pinned one) it says when the first account comes back and gives the text back.
   */
  async #relay(
    reason: RelayReason,
    said: string | undefined,
    tried: Set<string>,
    original: string,
    progress: TurnProgress,
    emit: (e: AgentEvent) => void,
    at: () => string,
  ): Promise<{ prompt: string } | { failure: TurnFailure }> {
    const o = this.#o;
    const provider = this.#runtime.id;
    const from = this.#s.accountId;
    const noAccount = async (why: string): Promise<{ failure: TurnFailure }> => {
      const earliest = await o.pool.firstAvailableAt(provider);
      return {
        failure: {
          kind: "no-account-available",
          message: `${why}${said ? ` The CLI said: "${said}".` : ""}${earliest ? ` The first account comes back at ${earliest}.` : ""} Your message was not lost: it is in pendingPrompt.`,
          ...(earliest ? { earliestResetAt: earliest } : {}),
          pendingPrompt: original,
        },
      };
    };
    if (this.#s.pinned) {
      return noAccount(
        `The account "${from}" is ${REASONS[reason]} and this session is pinned to it, so it cannot move to another account.`,
      );
    }
    const lease = await o.pool.acquire({ provider, exclude: [...tried] });
    if (!lease)
      return noAccount(
        `The account "${from}" is ${REASONS[reason]} and no other ${provider} account is available.`,
      );
    tried.add(lease.accountId);
    const to = lease.accountId;

    let continuity: "session-moved" | "forked" | "fresh-start" = "fresh-start";
    const mover = o.movers?.get(provider);
    const sessionId = this.#s.sessionId;
    if (this.#s.started && sessionId !== null) {
      const fromDir = (await o.accounts.get(from)).configDir;
      const toDir = (await o.accounts.get(to)).configDir;
      if (mover && (await mover.has(sessionId, fromDir))) {
        try {
          const moved = await mover.move({ sessionId, from: fromDir, to: toDir });
          this.#s.sessionId = moved.sessionId;
          continuity = moved.status === "forked" ? "forked" : "session-moved";
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return {
            failure: {
              kind: "unknown",
              message: `Could not move the session to "${to}": ${message}`,
              pendingPrompt: original,
            },
          };
        }
      } else {
        // The CLI never wrote the session (or there is no mover): there is nothing to carry, the conversation starts there.
        this.#s.started = false;
      }
    }
    this.#s.accountId = to;
    emit({ type: "account.relayed", at: at(), from, to, reason, continuity });
    o.events.emit("agents.account.relayed", { provider, from, to, reason });
    const prompt =
      continuity !== "fresh-start" && hasProgress(progress)
        ? continuationMessage({ from, to, forked: continuity === "forked", progress })
        : original;
    return { prompt };
  }

  async #fail(attempt: Attempt, signal: AbortSignal | undefined): Promise<TurnFailure> {
    if (signal?.aborted === true)
      return { kind: "aborted", message: "The turn was aborted by the caller." };
    const said = [...attempt.failures, attempt.done?.stderr ?? ""]
      .filter((t) => t !== "")
      .join("\n");
    const classified = this.#runtime.classify({
      said,
      exitCode: attempt.done?.exitCode ?? null,
      signal: attempt.done?.signal ?? null,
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
        universe: settings.universe,
        createdAt: this.#s.createdAt,
        updatedAt: now,
      },
      this.#s.cumulative,
    );
  }
}
