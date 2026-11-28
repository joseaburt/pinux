import { z } from "zod";

/** Id of a provider Plug (`claude-code`, `codex`…). */
export type ProviderId = string;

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

export type AccountProblem = "no-directory" | "no-login" | "not-writable" | "duplicate-identity";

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
export type TokenCounts = z.infer<typeof TokenCountsSchema>;

/** Tokens per model name. */
export type TokenUsage = Record<string, TokenCounts>;
