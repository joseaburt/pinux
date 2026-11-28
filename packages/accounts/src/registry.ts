import { access, chmod, mkdir } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { defineState, type EventBus, type StateStore } from "@pinux/harness";
import { z } from "zod";
import { AccountsError } from "./errors.js";
import { canonicalPath, isDirectory, normalizePath, slugify } from "./kit.js";
import { forgetPoolEntry } from "./pool-state.js";
import type { AccountProvider, Accounts, UsageReader } from "./ports.js";
import { TokenLedger } from "./token-ledger.js";
import {
  AccountSchema,
  type Account,
  type AccountActivity,
  type AccountHealth,
  type AccountUsage,
  type TokenCounts,
  type TokenUsage,
  type UsageWindow,
  type AccountProblem,
  type DiscoveredAccount,
  type LoginCommand,
  type ProcessEnv,
} from "./types.js";

const RegistryState = defineState(1, z.object({ accounts: z.array(AccountSchema) }));
const REGISTRY_KEY = "accounts/registry";

/** What the account registry needs. The Accounts module builds it for you. */
export interface AccountRegistryOptions {
  state: StateStore;
  events: EventBus;
  providers: readonly AccountProvider[];
  /** One usage reader per provider. A provider without one reports its usage as unavailable. */
  readers?: readonly UsageReader[];
  /** The harness home: new account folders are created under `<home>/accounts/<id>`. */
  home: string;
  env?: Record<string, string | undefined>;
  now?: () => Date;
}

/** The Accounts module's implementation of the `Accounts` in Port. */
export class AccountRegistry implements Accounts {
  readonly #options: AccountRegistryOptions;
  readonly #providers: ReadonlyMap<string, AccountProvider>;
  readonly #readers: ReadonlyMap<string, UsageReader>;
  readonly #tokens: TokenLedger;

  constructor(options: AccountRegistryOptions) {
    this.#options = options;
    const providers = new Map<string, AccountProvider>();
    for (const provider of options.providers) {
      if (providers.has(provider.id)) {
        throw new AccountsError(
          "DUPLICATE_PROVIDER",
          `Two plugs provide accounts for "${provider.id}". Add only one.`,
        );
      }
      providers.set(provider.id, provider);
    }
    this.#providers = providers;
    this.#readers = new Map((options.readers ?? []).map((r) => [r.id, r]));
    this.#tokens = new TokenLedger(options.state, options.events);
  }

  async add(input: {
    provider: string;
    label: string;
    configDir?: string;
  }): Promise<{ account: Account; login?: LoginCommand }> {
    const provider = this.#provider(input.provider);
    const label = input.label.trim();
    const slug = slugify(label);
    if (label === "" || label.length > 60 || slug === "") {
      throw new AccountsError(
        "INVALID_LABEL",
        `Invalid label "${input.label}". Use 1 to 60 characters with at least one letter or digit.`,
      );
    }
    const id = `${provider.id}-${slug}`;
    const created = input.configDir === undefined;
    const configDir = created
      ? join(this.#options.home, "accounts", id)
      : await this.#existingConfigDir(provider, input.configDir ?? "");

    // Fail before creating anything on disk; the update below checks again, atomically.
    await assertFree(await this.list(), id, configDir);
    if (created) await ensurePrivateDir(configDir, this.#options.home);
    // A new account starts clean, even if an earlier one with this id left state behind (before remove cleaned it).
    await this.#forgetState(id);

    const account: Account = {
      id,
      provider: provider.id,
      label,
      configDir,
      order: 0,
      enabled: true,
      createdAt: (this.#options.now?.() ?? new Date()).toISOString(),
    };
    const saved = await this.#update(async (accounts) => {
      await assertFree(accounts, id, configDir);
      return [...accounts, account];
    });
    const added = saved.find((a) => a.id === id) ?? account;
    this.#options.events.emit("accounts.added", { account: id, provider: provider.id });
    return (await provider.isLoggedIn(configDir))
      ? { account: added }
      : { account: added, login: provider.loginCommand(configDir, this.#env()) };
  }

  async remove(id: string): Promise<void> {
    await this.get(id);
    await this.#update((accounts) => accounts.filter((a) => a.id !== id));
    await this.#forgetState(id);
    this.#options.events.emit("accounts.removed", { account: id });
  }

  async list(): Promise<Account[]> {
    const state = await this.#options.state.read(REGISTRY_KEY, RegistryState);
    return [...(state?.accounts ?? [])].sort((a, b) => a.order - b.order);
  }

  async get(id: string): Promise<Account> {
    const found = (await this.list()).find((a) => a.id === id);
    if (!found) throw notFound(id);
    return found;
  }

  enable(id: string): Promise<Account> {
    return this.#setEnabled(id, true);
  }

  disable(id: string): Promise<Account> {
    return this.#setEnabled(id, false);
  }

  async reorder(id: string, position: number): Promise<Account[]> {
    const accounts = await this.#update((current) => {
      const from = current.findIndex((a) => a.id === id);
      if (from === -1) throw notFound(id);
      if (!Number.isInteger(position) || position < 1 || position > current.length) {
        throw new AccountsError(
          "INVALID_POSITION",
          `Position ${String(position)} is out of range: use a whole number from 1 to ${String(current.length)}.`,
        );
      }
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(position - 1, 0, moved as Account);
      return next;
    });
    this.#options.events.emit("accounts.reordered", { order: accounts.map((a) => a.id) });
    return accounts;
  }

  async health(id: string): Promise<AccountHealth> {
    const account = await this.get(id);
    const provider = this.#provider(account.provider);
    const problems: AccountProblem[] = [];
    if (!(await isDirectory(account.configDir))) {
      return { loggedIn: false, problems: ["no-directory"] };
    }
    const identity = await provider.identity(account.configDir);
    const loggedIn = await provider.isLoggedIn(account.configDir);
    if (!loggedIn) problems.push("no-login");
    const writable = await access(account.configDir, constants.W_OK).then(
      () => true,
      () => false,
    );
    if (!writable) problems.push("not-writable");
    if (identity?.email !== undefined && (await this.#sharesIdentity(account, identity.email))) {
      problems.push("duplicate-identity");
    }
    return { loggedIn, ...(identity ? { identity } : {}), problems };
  }

  async loginCommand(id: string): Promise<LoginCommand> {
    const account = await this.get(id);
    return this.#provider(account.provider).loginCommand(account.configDir, this.#env());
  }

  async processEnv(id: string, baseEnv?: Record<string, string | undefined>): Promise<ProcessEnv> {
    const account = await this.get(id);
    return this.#provider(account.provider).processEnv(account.configDir, baseEnv ?? this.#env());
  }

  async discover(): Promise<DiscoveredAccount[]> {
    const registered = new Set((await this.list()).map((a) => a.configDir));
    const found: DiscoveredAccount[] = [];
    for (const provider of this.#providers.values()) {
      for (const candidate of await provider.discover()) {
        if (registered.has(candidate.configDir)) continue;
        found.push({ provider: provider.id, ...candidate });
      }
    }
    return found;
  }

  async usage(id: string): Promise<AccountUsage> {
    const account = await this.get(id);
    const reader = this.#readers.get(account.provider);
    if (!reader) {
      return {
        status: "unavailable",
        reason: `No usage reader for provider "${account.provider}".`,
        source: account.provider,
      };
    }
    const reading = await reader.read(account.configDir);
    if (reading.status === "unavailable") {
      return { status: "unavailable", reason: reading.reason, source: account.provider };
    }
    const now = (this.#options.now?.() ?? new Date()).getTime();
    const mark = (
      window: { percent: number; resetsAt: string | null } | null,
    ): UsageWindow | null =>
      window && {
        ...window,
        expired: window.resetsAt !== null && Date.parse(window.resetsAt) <= now,
      };
    return {
      status: "ok",
      fetchedAt: reading.fetchedAt,
      fiveHour: mark(reading.fiveHour),
      sevenDay: mark(reading.sevenDay),
      source: account.provider,
    };
  }

  async activity(id: string): Promise<AccountActivity> {
    const account = await this.get(id);
    return (
      (await this.#readers.get(account.provider)?.activity(account.configDir)) ?? {
        sessions: 0,
        lastActivityAt: null,
      }
    );
  }

  async tokenUsage(id: string): Promise<TokenUsage> {
    await this.get(id);
    return this.#tokens.read(id);
  }

  async setTokenUsage(id: string, usage: TokenUsage): Promise<TokenUsage> {
    await this.get(id);
    return this.#tokens.set(id, usage);
  }

  async recordTokenUsage(
    id: string,
    model: string,
    delta: Partial<TokenCounts>,
  ): Promise<TokenCounts> {
    await this.get(id);
    return this.#tokens.record(id, model, delta);
  }

  /** Drops what the pool and the token ledger keep under this id: cool-downs, pauses, turn in the queue, tokens. */
  async #forgetState(id: string): Promise<void> {
    await forgetPoolEntry(this.#options.state, id);
    await this.#tokens.forget(id);
  }

  #env(): Record<string, string | undefined> {
    return this.#options.env ?? process.env;
  }

  #provider(id: string): AccountProvider {
    const provider = this.#providers.get(id);
    if (!provider) {
      const known = [...this.#providers.keys()].join(", ") || "none";
      throw new AccountsError(
        "UNKNOWN_PROVIDER",
        `No plug provides accounts for "${id}". Known providers: ${known}. Add the plug to Harness.create({ plugs: [...] }).`,
      );
    }
    return provider;
  }

  async #existingConfigDir(provider: AccountProvider, given: string): Promise<string> {
    const normalized = normalizePath(given);
    if (!(await isDirectory(normalized))) {
      throw new AccountsError(
        "INVALID_CONFIG_DIR",
        `The folder ${normalized} does not exist. Check the path, or omit it to create a new account folder.`,
      );
    }
    if (!(await provider.isConfigDir(normalized))) {
      throw new AccountsError(
        "INVALID_CONFIG_DIR",
        `The folder ${normalized} does not look like a ${provider.id} config folder. Use a folder where the CLI already signed in, or omit it to create a new one.`,
      );
    }
    return normalized;
  }

  async #setEnabled(id: string, enabled: boolean): Promise<Account> {
    const result = { changed: false };
    const accounts = await this.#update(
      (current) =>
        current.map((a) => {
          if (a.id !== id) return a;
          result.changed = a.enabled !== enabled;
          return { ...a, enabled };
        }),
      id,
    );
    if (result.changed)
      this.#options.events.emit(enabled ? "accounts.enabled" : "accounts.disabled", {
        account: id,
      });
    return accounts.find((a) => a.id === id) as Account;
  }

  async #sharesIdentity(account: Account, email: string): Promise<boolean> {
    for (const other of await this.list()) {
      if (other.id === account.id || other.provider !== account.provider) continue;
      if ((await this.#provider(other.provider).identity(other.configDir))?.email === email)
        return true;
    }
    return false;
  }

  /** Runs `change` on the stored accounts under the store's lock and renumbers `order`. */
  async #update(
    change: (accounts: Account[]) => Account[] | Promise<Account[]>,
    mustExist?: string,
  ): Promise<Account[]> {
    const next = await this.#options.state.update(REGISTRY_KEY, RegistryState, async (current) => {
      const accounts = current?.accounts ?? [];
      if (mustExist !== undefined && !accounts.some((a) => a.id === mustExist))
        throw notFound(mustExist);
      const changed = await change([...accounts].sort((a, b) => a.order - b.order));
      return { accounts: changed.map((a, i) => ({ ...a, order: i + 1 })) };
    });
    return next.accounts;
  }
}

function notFound(id: string): AccountsError {
  return new AccountsError(
    "ACCOUNT_NOT_FOUND",
    `No account "${id}". Run "list" to see the registered accounts.`,
  );
}

async function assertFree(
  accounts: readonly Account[],
  id: string,
  configDir: string,
): Promise<void> {
  if (accounts.some((a) => a.id === id)) {
    throw new AccountsError(
      "ACCOUNT_DUPLICATE",
      `An account "${id}" already exists. Pick another label.`,
    );
  }
  // Compare real locations, so a symbolic link to a registered folder is still a duplicate.
  const target = await canonicalPath(configDir);
  for (const account of accounts) {
    if ((await canonicalPath(account.configDir)) === target) {
      throw new AccountsError(
        "ACCOUNT_DIR_DUPLICATE",
        `The folder ${configDir} is already registered as "${account.id}".`,
      );
    }
  }
}

async function ensurePrivateDir(dir: string, home: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  for (const folder of new Set([home, join(home, "accounts"), dir])) await chmod(folder, 0o700);
}
