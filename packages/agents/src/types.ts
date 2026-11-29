import type { TokenCounts, TokenUsage } from "@pinux/accounts";
import type { ResolveInput, Universe, UniverseViolation } from "@pinux/universe";

/** What the CLI is allowed to do. Passed to the CLI as it is: the harness adds no limit of its own in 0.1. */
export type PermissionMode = "plan" | "acceptEdits" | "bypassPermissions";

/**
 * The universe of a session, as `Universes.resolve` takes it without what Agents knows: the working folder is `cwd`, the provider's
 * domains come from its Plug and the other accounts' folders are protected. Without it the universe is the working folder.
 */
export type UniverseOptions = Omit<ResolveInput, "cwd" | "providerDomains" | "protect">;

/** What `agents.open` takes. */
export interface OpenOptions {
  provider: string;
  /** Model name as the CLI takes it (`haiku`, `gpt-5`…). Default: the CLI's own. */
  model?: string;
  /** Reasoning effort as the CLI takes it. */
  effort?: string;
  cwd: string;
  permissionMode?: PermissionMode;
  /** Added to the CLI's system prompt on the first turn (Claude Code only). */
  systemPrompt?: string;
  /** Use this account. Without it the pool picks one. A pinned account is never replaced by another. */
  accountId?: string;
  /**
   * What the agent may see, touch and call. Default: the working folder, read and write, and only the provider's own domains.
   * It is remembered with the session and kept when the session moves to another account.
   * `{ unrestricted: { reason } }` runs with no boundary, on purpose.
   */
  universe?: UniverseOptions;
}

/** Enough to find a session again. Serializable. */
export interface SessionRef {
  provider: string;
  accountId: string;
  /** The CLI's session id. `null` until the first turn of a Codex session (Codex assigns it). */
  sessionId: string | null;
  /** True once a turn ran: the next one resumes instead of starting. */
  started: boolean;
}

/** The kind of a failed turn. */
export type FailureKind =
  | "quota-limit"
  | "quota-account"
  | "auth"
  | "transient"
  | "aborted"
  /** No account of the provider can take the turn now: `earliestResetAt` says when the first one is back and `pendingPrompt` gives your text back. */
  | "no-account-available"
  | "unknown";

/** Why a turn failed. */
export interface TurnFailure {
  kind: FailureKind;
  message: string;
  /** ISO time the account's limit resets, when the message said it. */
  resetsAt?: string;
  /** For `no-account-available`: when the first account is usable again. */
  earliestResetAt?: string;
  /** For `no-account-available` and a failed move: the text that was not delivered, so it is not lost. */
  pendingPrompt?: string;
}

/** What happens during a turn, in order. Narrow it with `event.type`. */
export type AgentEvent =
  | { type: "turn.started"; at: string; accountId: string; sessionId: string | null }
  /** A fragment of the answer as it is written. Use `text.completed` or `result.text` for the whole text. */
  | { type: "text.delta"; at: string; text: string }
  | { type: "text.completed"; at: string; text: string }
  | { type: "tool.started"; at: string; id: string; name: string; input: unknown }
  | {
      type: "tool.completed";
      at: string;
      id: string;
      name: string | null;
      output: string;
      isError: boolean;
    }
  /** Tokens this turn spent with one model (never the session total). */
  | { type: "usage"; at: string; model: string; tokens: TokenCounts }
  /** The session continued on another account of the same provider. That turn may be slower and cost more (it rereads the session). */
  | {
      type: "account.relayed";
      at: string;
      from: string;
      to: string;
      reason: "limit" | "billing" | "paused" | "cooldown" | "signed-out" | "disabled";
      continuity: "session-moved" | "forked" | "fresh-start";
    }
  /** The universe this session runs in. First thing of the first turn, and again when the session moves to another account. */
  | { type: "universe.ready"; at: string; universe: Universe }
  /** The boundary stopped something the agent tried. The turn goes on: the tool just failed. */
  | ({ type: "universe.violation"; at: string } & UniverseViolation)
  | { type: "turn.completed"; at: string; text: string; durationMs: number }
  | ({ type: "turn.failed"; at: string } & TurnFailure);

/** The event of one `type`. */
export type AgentEventOf<T extends AgentEvent["type"]> = Extract<AgentEvent, { type: T }>;

/** How a turn ended. Never thrown: a failed turn is `ok: false` with a `failure`. */
export interface TurnResult {
  ok: boolean;
  /** The answer of the agent. Empty when the turn failed before any text. */
  text: string;
  /** Tokens this turn spent, per model. */
  usage: TokenUsage;
  durationMs: number;
  failure?: TurnFailure;
  /** What the boundary stopped during the turn. Absent when nothing was stopped or there was no boundary. */
  violations?: UniverseViolation[];
  /** The account that ran the turn. */
  accountId: string;
}

/** What gets remembered about a session so it can be listed and resumed. */
export interface SessionRecord {
  provider: string;
  accountId: string;
  sessionId: string;
  cwd: string;
  title: string;
  model?: string | undefined;
  effort?: string | undefined;
  permissionMode?: PermissionMode | undefined;
  /** The universe options of the session, so `resume` keeps them. */
  universe?: UniverseOptions | undefined;
  createdAt: string;
  updatedAt: string;
}
