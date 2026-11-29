import { inPort, outPort } from "@pinux/harness";
import type { TokenCounts } from "@pinux/accounts";
import type { Confinement, ConfinementNeeds, Universe, UniverseViolation } from "@pinux/universe";
import type {
  AgentEvent,
  FailureKind,
  OpenOptions,
  PermissionMode,
  SessionRecord,
  SessionRef,
  TurnResult,
} from "./types.js";

/** One piece of work on a session: iterate it for events, await `result` for the outcome. Never throws. */
export interface Turn extends AsyncIterable<AgentEvent> {
  readonly result: Promise<TurnResult>;
}

/** A conversation with a CLI agent, turn by turn. */
export interface Session {
  readonly ref: SessionRef;
  /** Sends a message and returns at once. Messages sent while a turn runs wait their turn. `signal` aborts and kills the process tree. */
  send(text: string, options?: { signal?: AbortSignal }): Turn;
}

/** What the Agents module offers (in Port). */
export interface Agents {
  open(options: OpenOptions): Promise<Session>;
  /** Picks a session up again. Options default to what was remembered for it. */
  resume(
    ref: SessionRef,
    options?: Partial<Omit<OpenOptions, "provider" | "accountId">>,
  ): Promise<Session>;
  /** Remembered sessions, newest first. */
  list(): Promise<SessionRecord[]>;
}

/** What the runtime reports while a CLI turn runs, already normalized. */
export type RuntimeEvent =
  | { type: "session"; sessionId: string }
  | { type: "text.delta"; text: string }
  | { type: "text.completed"; text: string }
  | { type: "tool.started"; id: string; name: string; input: unknown }
  | { type: "tool.completed"; id: string; name: string | null; output: string; isError: boolean }
  /** `cumulative`: the numbers are the session's running total (Claude Code); otherwise they are this turn's (Codex). */
  | { type: "usage"; perModel: Record<string, TokenCounts>; cumulative: boolean }
  /** The boundary stopped something the process tried. */
  | { type: "violation"; violation: UniverseViolation }
  /** The CLI said something went wrong (its own words, used to classify the failure). */
  | { type: "failure"; message: string }
  /** The process ended. `ok` is the CLI's own verdict; `text` is the final answer when it gave one. */
  | {
      type: "done";
      ok: boolean;
      text?: string;
      exitCode: number | null;
      signal: string | null;
      stderr: string;
    };

/** Everything a runtime needs to run one turn. */
export interface TurnInput {
  env: Record<string, string | undefined>;
  cwd: string;
  prompt: string;
  /** The CLI's session id, if known. */
  sessionId: string | null;
  /** True when a turn already ran: resume the session instead of starting it. */
  started: boolean;
  model?: string;
  effort?: string;
  permissionMode?: PermissionMode;
  systemPrompt?: string;
  signal?: AbortSignal;
  /** Run the CLI inside this boundary. Without it the CLI runs as in 0.1: with what its own permission mode allows. */
  boundary?: TurnBoundary;
}

/** The boundary a turn runs in. The runtime starts its CLI through `confinement.wrap` and reports what `finish` returns. */
export interface TurnBoundary {
  confinement: Confinement;
  universe: Universe;
  /** What this CLI needs to start besides the universe. */
  needs: ConfinementNeeds;
}

/** What a provider's CLI needs from a boundary. */
export interface BoundaryNeeds {
  /** Domains it calls to work (its provider's API and sign-in). Always allowed for a session of this provider. */
  domains: readonly string[];
  needs: ConfinementNeeds;
  /** True when the CLI would have been read-only with this permission mode: the boundary then must not allow writing either. */
  readOnly: boolean;
}

/** What the CLI said when a turn failed. */
export interface FailureEvidence {
  /** Everything the CLI said: its error messages and the end of its stderr. */
  said: string;
  exitCode: number | null;
  signal: string | null;
}

/** The kind of failure the CLI's words describe. */
export interface ClassifiedFailure {
  kind: Exclude<FailureKind, "aborted" | "no-account-available">;
  message: string;
  resetsAt?: string;
}

/** What a provider Plug implements to run one turn with its CLI (out Port). One per provider. */
export interface AgentRuntime {
  readonly id: string;
  /** A session id to use from the first turn, if the CLI lets the caller choose it (Claude Code). Codex returns undefined. */
  newSessionId(): string | undefined;
  /** What the CLI needs to start inside a boundary: domains, folders to read and write, and whether the mode means read-only. */
  boundary(input: {
    configDir: string;
    env: Record<string, string | undefined>;
    permissionMode?: PermissionMode;
  }): Promise<BoundaryNeeds>;
  /** Runs one turn: launches the CLI without a shell and yields normalized events, ending with `done`. */
  runTurn(input: TurnInput): AsyncIterable<RuntimeEvent>;
  /** Says what kind of failure the CLI's words are. Only RECOGNIZED quota messages count as quota. */
  classify(evidence: FailureEvidence): ClassifiedFailure;
}

/** What `move` did with the session. */
export type MoveStatus = "copied" | "advanced" | "already-there" | "destination-ahead" | "forked";

/** The outcome of moving a session between accounts. */
export interface MoveResult {
  status: MoveStatus;
  /** The session id to resume with. Differs from the original only when both copies had advanced (`forked`). */
  sessionId: string;
}

/** What a provider Plug implements to carry a session from one account folder to another (out Port). One per provider. */
export interface SessionMover {
  readonly id: string;
  /** True when the account folder holds this session. */
  has(sessionId: string, configDir: string): Promise<boolean>;
  /**
   * Makes the session available in `to`, verified, never overwriting history: copy, advance, nothing to do, or fork with a
   * new id when both copies advanced. Folders are account config folders.
   */
  move(input: { sessionId: string; from: string; to: string }): Promise<MoveResult>;
}

/** Where the module remembers sessions. The default keeps them in the StateStore. */
export interface SessionStore {
  save(record: SessionRecord, cumulative: Record<string, TokenCounts>): Promise<void>;
  get(
    provider: string,
    sessionId: string,
  ): Promise<{ record: SessionRecord; cumulative: Record<string, TokenCounts> } | undefined>;
  list(): Promise<SessionRecord[]>;
}

/** In Port: what the Agents module offers. */
export const AgentsPort = inPort<Agents>("agents.Agents");
/** Out Port: one Plug per provider runs a turn with its CLI. */
export const AgentRuntimePort = outPort<AgentRuntime>("agents.AgentRuntime");
/** Out Port: one Plug per provider carries a session between account folders (needed for the relay). */
export const SessionMoverPort = outPort<SessionMover>("agents.SessionMover");
export type { SessionRef, TurnResult };
