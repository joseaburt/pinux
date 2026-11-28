import { z } from "zod";

/** Id of a provider Plug (`claude-code`, `codex`…). */
export type ProviderId = string;

/** Schema of a stored account. */
export const AccountSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,80}$/),
  provider: z.string().min(1),
  label: z.string().min(1).max(60),
  configDir: z.string().min(1),
  order: z.number().int().min(1),
  enabled: z.boolean(),
  createdAt: z.string(),
});

/** An account: one subscription, kept in its own CLI config folder. */
export type Account = z.infer<typeof AccountSchema>;

/** What the CLI shows about who is signed in. Never tokens. */
export interface AccountIdentity {
  email?: string;
  organization?: string;
  plan?: string;
  /** Free text when there is no email to show (e.g. "Codex session detected"). */
  note?: string;
}

/** A problem found by `health`. */
export type AccountProblem = "no-directory" | "no-login" | "not-writable" | "duplicate-identity";

/** Whether an account is signed in, who it is, and what is wrong with it. */
export interface AccountHealth {
  loggedIn: boolean;
  identity?: AccountIdentity;
  problems: AccountProblem[];
}

/** A command to run interactively so the person signs in. Run it without a shell. */
export interface LoginCommand {
  command: string;
  args: string[];
  env: Record<string, string | undefined>;
}

/** A config folder found on disk that is not registered yet. */
export interface DiscoveredAccount {
  provider: ProviderId;
  configDir: string;
  loggedIn: boolean;
  identity?: AccountIdentity;
}

/** The environment for a child process of an account. */
export interface ProcessEnv {
  env: Record<string, string | undefined>;
  /** Names (never values) of the variables removed because they would bill an API key. */
  removed: string[];
}

/** One quota window (5 hours or 7 days) as the CLI recorded it. Never estimated. */
export interface UsageWindow {
  /** 0 to 100. */
  percent: number;
  /** ISO time when the window resets, if known. */
  resetsAt: string | null;
  /** True when `resetsAt` is already in the past: the percent is old and the real one is unknown. */
  expired: boolean;
}

/** The quota windows of an account as its CLI recorded them, or why there is no reading. */
export type AccountUsage =
  | {
      status: "ok";
      /** When the CLI recorded this reading. It only refreshes when the account works. */
      fetchedAt: string;
      fiveHour: UsageWindow | null;
      sevenDay: UsageWindow | null;
      source: ProviderId;
    }
  | {
      status: "unavailable";
      /** Why there is no reading (no file, other account's data, unknown format…). */
      reason: string;
      source: ProviderId;
    };

/** What a reader returns: windows as recorded, or why there is nothing. */
export type UsageReading =
  | {
      status: "ok";
      fetchedAt: string;
      fiveHour: Omit<UsageWindow, "expired"> | null;
      sevenDay: Omit<UsageWindow, "expired"> | null;
    }
  | { status: "unavailable"; reason: string };

/** Sessions stored in an account's folder and the last time one was touched. */
export interface AccountActivity {
  /** Number of sessions stored in the account's folder. */
  sessions: number;
  /** ISO time of the most recent one, or null when there is none. */
  lastActivityAt: string | null;
}

/** Tokens spent with one model. */
export const TokenCountsSchema = z.object({
  input: z.number().int().min(0),
  output: z.number().int().min(0),
  cacheRead: z.number().int().min(0),
  cacheWrite: z.number().int().min(0),
});
/** Tokens spent with one model. */
export type TokenCounts = z.infer<typeof TokenCountsSchema>;

/** Tokens per model name. */
export type TokenUsage = Record<string, TokenCounts>;

/** What the pool says about one account. */
export type PoolAccountState =
  "ready" | "warning" | "cooling" | "paused" | "disabled" | "logged-out";

/** What the pool says about one account. */
export interface PoolAccountStatus {
  id: string;
  provider: ProviderId;
  state: PoolAccountState;
  /** When `cooling`, `paused` (with an end) or `logged-out` (after an auth failure) ends. */
  until?: string;
  /** When `warning`: the window that passed 75 % and how far it is. */
  window?: "fiveHour" | "sevenDay";
  percent?: number;
  /** When `cooling`: why the account was set aside and what the CLI said. */
  cooldown?: { kind: CooldownKind; message?: string };
  lastUsedAt: string | null;
}

/** Why an account is cooling down. `limit`: it reached a usage limit. `account`: its subscription is unusable (billing). */
export type CooldownKind = "limit" | "account";

/**
 * What `resume` lifted. Each key is there only when that hold was still active; an empty object means nothing held the
 * account.
 */
export interface ResumeResult {
  /** A pause set by hand (`until: null` when it had no end). */
  pause?: { until: string | null };
  /** A cool-down after a limit or a billing problem. */
  cooldown?: { kind: CooldownKind; until: string; message?: string };
  /** A hold after the CLI said the account was signed out. */
  auth?: { until: string };
}

/** What `acquire` asks for. */
export interface AcquireQuery {
  provider: ProviderId;
  /** Only this account, whether the distribution wants it or not. It is never replaced by another. */
  pin?: string;
  /** Accounts that must not be chosen (e.g. the one that just hit its limit). */
  exclude?: readonly string[];
}

/** The account chosen and the environment for its child process (API-billing variables removed). */
export interface Lease {
  accountId: string;
  provider: ProviderId;
  env: Record<string, string | undefined>;
}

/** What a caller reports when an account hit a limit, a billing problem or lost its session. */
export interface LimitReport {
  /** `limit`: usage limit. `account`: unpaid or no credit. `auth`: signed out. */
  kind: "limit" | "account" | "auth";
  /** The CLI's text. Used to read when the limit resets. Secrets are masked before it is stored. */
  message?: string;
  /** ISO time the limit resets, when already known. */
  resetsAt?: string;
}
