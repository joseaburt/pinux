import { inPort, outPort } from "@pinux/harness";
import type {
  Account,
  AccountActivity,
  AccountUsage,
  AcquireQuery,
  Lease,
  LimitReport,
  PoolAccountStatus,
  ResumeResult,
  TokenCounts,
  TokenUsage,
  UsageReading,
  AccountHealth,
  AccountIdentity,
  DiscoveredAccount,
  LoginCommand,
  ProcessEnv,
  ProviderId,
} from "./types.js";

/** What the Accounts module offers (in Port). */
export interface Accounts {
  /**
   * Registers an account. With `configDir`, an existing folder that already belongs to the provider.
   * Without it, a new folder is created under the harness home and the sign-in command is returned.
   */
  add(input: {
    provider: ProviderId;
    label: string;
    configDir?: string;
  }): Promise<{ account: Account; login?: LoginCommand }>;
  /** Unregisters an account. Its folder is never deleted. */
  remove(id: string): Promise<void>;
  /** Accounts in preference order. */
  list(): Promise<Account[]>;
  get(id: string): Promise<Account>;
  enable(id: string): Promise<Account>;
  disable(id: string): Promise<Account>;
  /** Moves an account to a 1-based position. */
  reorder(id: string, position: number): Promise<Account[]>;
  health(id: string): Promise<AccountHealth>;
  /** The command that signs the account in (run it interactively, without a shell). */
  loginCommand(id: string): Promise<LoginCommand>;
  /** The environment for a child process of this account, with API-billing variables removed. */
  processEnv(id: string, baseEnv?: Record<string, string | undefined>): Promise<ProcessEnv>;
  /** Folders of every provider that look like an account and are not registered yet. */
  discover(): Promise<DiscoveredAccount[]>;
  /** Quota windows (5 h and 7 days) as the CLI recorded them, or why there is no reading. Never estimated. */
  usage(id: string): Promise<AccountUsage>;
  /** Number of sessions in the account's folder and the last time one was touched. */
  activity(id: string): Promise<AccountActivity>;
  /** Tokens spent per model with this account, as the harness recorded them. */
  tokenUsage(id: string): Promise<TokenUsage>;
  /** Replaces the whole token dictionary (to reset it or import one). */
  setTokenUsage(id: string, usage: TokenUsage): Promise<TokenUsage>;
  /** Adds tokens to one model. Safe to call from several processes at once. */
  recordTokenUsage(id: string, model: string, delta: Partial<TokenCounts>): Promise<TokenCounts>;
}

/** What a provider Plug implements (out Port). One Plug per provider. */
export interface AccountProvider {
  readonly id: ProviderId;
  /** The CLI's own default config folder (`~/.claude`, `~/.codex`). */
  defaultConfigDir(): string;
  /** True when the folder looks like this provider's config folder. */
  isConfigDir(configDir: string): Promise<boolean>;
  /** Only the visible identity (email, organization, plan). Never tokens. */
  identity(configDir: string): Promise<AccountIdentity | undefined>;
  isLoggedIn(configDir: string): Promise<boolean>;
  /** The command that opens the CLI's own sign-in for this folder. */
  loginCommand(configDir: string, baseEnv?: Record<string, string | undefined>): LoginCommand;
  /** A clean environment for a child process of this account. */
  processEnv(configDir: string, baseEnv?: Record<string, string | undefined>): ProcessEnv;
  /** Candidate folders not necessarily registered; the registry filters the registered ones. */
  discover(): Promise<{ configDir: string; loggedIn: boolean; identity?: AccountIdentity }[]>;
}

/** What a provider Plug implements to read usage from what its CLI already stores (out Port). One per provider. */
export interface UsageReader {
  readonly id: ProviderId;
  read(configDir: string): Promise<UsageReading>;
  activity(configDir: string): Promise<AccountActivity>;
}

/** The brain that chooses which account to work with (in Port). */
export interface AccountPool {
  /** Picks the account for a new piece of work, or null when none is usable. Two simultaneous calls never get the same account while another is free. */
  acquire(query: AcquireQuery): Promise<Lease | null>;
  /** The account hit a limit, a billing problem or lost its session: set it aside until it resets. */
  reportLimit(accountId: string, report: LimitReport): Promise<void>;
  /** The account worked: clears its cool-down. */
  reportSuccess(accountId: string): Promise<void>;
  /** Sets an account aside by hand, until a time or until `resume`. */
  pause(accountId: string, until?: Date): Promise<void>;
  /**
   * Brings an account back now: lifts its pause, its cool-down (limit or billing) and its signed-out hold, and tells what
   * it lifted. An account that is still unusable fails again and is set aside again.
   */
  resume(accountId: string): Promise<ResumeResult>;
  status(): Promise<PoolAccountStatus[]>;
  /** The earliest time an account of this provider becomes usable again, or null if one already is (or none will). */
  firstAvailableAt(provider: ProviderId): Promise<string | null>;
}

/** In Port: what the Accounts module offers. */
export const AccountsPort = inPort<Accounts>("accounts.Accounts");
/** Out Port: one Plug per provider (Claude Code, Codex…) tells the module where its accounts live and who is signed in. */
export const AccountProviderPort = outPort<AccountProvider>("accounts.AccountProvider");
/** In Port: chooses which account to work with and keeps score of limits and pauses. */
export const AccountPoolPort = inPort<AccountPool>("accounts.AccountPool");
/** Out Port: one Plug per provider reads the usage its CLI already stores. */
export const UsageReaderPort = outPort<UsageReader>("accounts.UsageReader");
