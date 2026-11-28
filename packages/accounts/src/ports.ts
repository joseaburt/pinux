import { inPort, outPort } from "@pinux/harness";
import type {
  Account,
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

export const AccountsPort = inPort<Accounts>("accounts.Accounts");
export const AccountProviderPort = outPort<AccountProvider>("accounts.AccountProvider");
