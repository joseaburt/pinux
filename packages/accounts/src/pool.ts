import { maskSecrets, type EventBus, type StateStore } from "@pinux/harness";
import { AccountsError } from "./errors.js";
import { POOL_KEY, PoolState, type PoolEntry } from "./pool-state.js";
import { parseResetTime } from "./quota.js";
import { LruRoundRobinSelector, type AccountSelector } from "./selector.js";
import type { AccountPool, AccountProvider, Accounts } from "./ports.js";
import type {
  Account,
  AcquireQuery,
  Lease,
  LimitReport,
  PoolAccountStatus,
  ProviderId,
  ResumeResult,
} from "./types.js";

/** A limit with no readable reset time keeps the account out this long. */
export const LIMIT_COOLDOWN_MS = 30 * 60 * 1000;
/** An unusable subscription (unpaid, no credit) does not fix itself soon: it is set aside much longer than a usage limit. */
export const ACCOUNT_COOLDOWN_MS = 6 * 60 * 60 * 1000;
/** A signed-out account is set aside this long; if the person signs in again the distribution recovers it by itself. */
export const AUTH_COOLDOWN_MS = 30 * 60 * 1000;
/** From this share of a window on, an account goes to the end of the queue (it is never skipped for it). */
export const WARNING_PERCENT = 75;

type Entry = PoolEntry;
const KEY = POOL_KEY;

/** What the account pool needs. The Accounts module builds it for you. */
export interface AccountPoolOptions {
  accounts: Accounts;
  providers: ReadonlyMap<ProviderId, AccountProvider>;
  state: StateStore;
  events: EventBus;
  selector?: AccountSelector;
  env?: Record<string, string | undefined>;
  now?: () => Date;
}

type View = Omit<PoolAccountStatus, "id" | "provider" | "lastUsedAt">;

/**
 * Chooses which account to work with. `lastUsedAt` is written AT THE MOMENT OF CHOOSING, inside the state store's lock, so
 * two simultaneous calls (in this process or another) get different accounts. An account is never skipped for its
 * percentage: only after a real limit.
 */
export class AccountPoolService implements AccountPool {
  readonly #o: AccountPoolOptions;
  readonly #selector: AccountSelector;
  #timer: NodeJS.Timeout | undefined;
  #disposed = false;

  constructor(options: AccountPoolOptions) {
    this.#o = options;
    this.#selector = options.selector ?? new LruRoundRobinSelector();
  }

  #now(): Date {
    return this.#o.now?.() ?? new Date();
  }

  async acquire(query: AcquireQuery): Promise<Lease | null> {
    const now = this.#now();
    let chosen: Account | undefined;
    await this.#o.state.update(KEY, PoolState, async (current) => {
      chosen = undefined;
      const memory = current?.accounts ?? {};
      const candidates = [];
      const byId = new Map<string, Account>();
      const accounts = (await this.#o.accounts.list()).filter((a) => a.provider === query.provider);
      for (const [index, account] of accounts.entries()) {
        if (query.pin !== undefined && account.id !== query.pin) continue;
        if (query.exclude?.includes(account.id)) continue;
        const view = await this.#view(account, memory[account.id], now);
        if (view.state !== "ready" && view.state !== "warning") continue;
        byId.set(account.id, account);
        const last = memory[account.id]?.lastUsedAt;
        candidates.push({
          key: account.id,
          index,
          lastUsedAt: last ? Date.parse(last) : null,
          warning: view.state === "warning",
        });
      }
      const pick = this.#selector.pick(candidates);
      chosen = pick ? byId.get(pick.key) : undefined;
      if (!chosen) return { accounts: memory };
      // Strictly after every other mark: with two choices in the same millisecond the tie would fall to registry order
      // and the same account would come out twice in a row.
      const latest = Object.values(memory).reduce(
        (max, e) => Math.max(max, e.lastUsedAt ? Date.parse(e.lastUsedAt) : 0),
        0,
      );
      const at = new Date(Math.max(now.getTime(), latest + 1)).toISOString();
      return { accounts: { ...memory, [chosen.id]: { ...memory[chosen.id], lastUsedAt: at } } };
    });
    if (!chosen) return null;
    const { env } = await this.#o.accounts.processEnv(chosen.id, this.#o.env ?? process.env);
    return { accountId: chosen.id, provider: chosen.provider, env };
  }

  async reportLimit(accountId: string, report: LimitReport): Promise<void> {
    await this.#requireAccount(accountId);
    const now = this.#now();
    let until: Date;
    let at: "cooldown" | "auth";
    if (report.kind === "auth") {
      until = new Date(now.getTime() + AUTH_COOLDOWN_MS);
      at = "auth";
    } else {
      const given = report.resetsAt ? new Date(report.resetsAt) : null;
      const read =
        given && given.getTime() > now.getTime()
          ? given
          : parseResetTime(report.message ?? "", now);
      const fallback = report.kind === "account" ? ACCOUNT_COOLDOWN_MS : LIMIT_COOLDOWN_MS;
      until = read && read.getTime() > now.getTime() ? read : new Date(now.getTime() + fallback);
      at = "cooldown";
    }
    await this.#o.state.update(KEY, PoolState, (current) => {
      const accounts = { ...current?.accounts };
      const entry: Entry = { ...accounts[accountId] };
      if (at === "auth") entry.authUntil = until.toISOString();
      else {
        entry.cooldown = {
          until: until.toISOString(),
          kind: report.kind === "account" ? "account" : "limit",
          at: now.toISOString(),
          // Masked before cutting: a token split by the cut would no longer look like one.
          ...(report.message ? { message: maskSecrets(report.message).slice(0, 300) } : {}),
        };
      }
      accounts[accountId] = entry;
      return { accounts };
    });
    this.#o.events.emit("accounts.cooldown.started", {
      account: accountId,
      kind: report.kind,
      until: until.toISOString(),
    });
    this.#rearm();
  }

  async reportSuccess(accountId: string): Promise<void> {
    await this.#requireAccount(accountId);
    const had = await this.#mutate(accountId, (entry) => {
      const rest: Entry = { ...entry };
      delete rest.cooldown;
      delete rest.authUntil;
      return rest;
    });
    if (had.cooldown ?? had.authUntil)
      this.#o.events.emit("accounts.cooldown.ended", { account: accountId });
  }

  async pause(accountId: string, until?: Date): Promise<void> {
    await this.#requireAccount(accountId);
    const now = this.#now();
    if (until && !(until.getTime() > now.getTime())) {
      throw new AccountsError(
        "INVALID_UNTIL",
        `"until" must be a time in the future (got ${until.toISOString()}). Omit it to pause until resume().`,
      );
    }
    await this.#mutate(accountId, (entry) => ({
      ...entry,
      pause: { until: until ? until.toISOString() : null, at: now.toISOString() },
    }));
    this.#o.events.emit("accounts.paused", {
      account: accountId,
      until: until ? until.toISOString() : null,
    });
    this.#rearm();
  }

  async resume(accountId: string): Promise<ResumeResult> {
    await this.#requireAccount(accountId);
    const had = await this.#mutate(accountId, (entry) => {
      const rest: Entry = { ...entry };
      delete rest.pause;
      delete rest.cooldown;
      delete rest.authUntil;
      return rest;
    });
    // Only holds still in force are reported: one that already ended was not keeping the account out.
    const t = this.#now().getTime();
    const live = (iso: string | null | undefined): boolean =>
      typeof iso === "string" && Date.parse(iso) > t;
    const lifted: ResumeResult = {};
    if (had.pause && (had.pause.until === null || live(had.pause.until))) {
      lifted.pause = { until: had.pause.until };
    }
    if (had.cooldown && live(had.cooldown.until)) {
      const { kind, until, message } = had.cooldown;
      lifted.cooldown = {
        kind,
        until,
        ...(message !== undefined ? { message: maskSecrets(message) } : {}),
      };
    }
    if (had.authUntil && live(had.authUntil)) lifted.auth = { until: had.authUntil };
    if (lifted.pause) this.#o.events.emit("accounts.resumed", { account: accountId });
    if (lifted.cooldown ?? lifted.auth)
      this.#o.events.emit("accounts.cooldown.ended", { account: accountId });
    this.#rearm();
    return lifted;
  }

  async status(): Promise<PoolAccountStatus[]> {
    const now = this.#now();
    const memory = (await this.#o.state.read(KEY, PoolState))?.accounts ?? {};
    const out: PoolAccountStatus[] = [];
    for (const account of await this.#o.accounts.list()) {
      const entry = memory[account.id];
      const view = await this.#view(account, entry, now);
      out.push({
        id: account.id,
        provider: account.provider,
        ...view,
        lastUsedAt: entry?.lastUsedAt ?? null,
      });
    }
    return out;
  }

  async firstAvailableAt(provider: ProviderId): Promise<string | null> {
    const rows = (await this.status()).filter((s) => s.provider === provider);
    if (rows.some((r) => r.state === "ready" || r.state === "warning")) return null;
    const ends = rows
      .filter((r) => r.state === "cooling" || r.state === "paused" || r.state === "logged-out")
      .flatMap((r) => (r.until ? [Date.parse(r.until)] : []));
    return ends.length > 0 ? new Date(Math.min(...ends)).toISOString() : null;
  }

  /** Clears cool-downs, auth holds and timed pauses that have ended, announcing each. Also runs by itself at the next end. */
  async sweep(): Promise<void> {
    const now = this.#now().getTime();
    const stored = (await this.#o.state.read(KEY, PoolState))?.accounts ?? {};
    const isPast = (iso: string | undefined | null): boolean =>
      iso !== undefined && iso !== null && Date.parse(iso) <= now;
    if (
      !Object.values(stored).some(
        (e) => isPast(e.cooldown?.until) || isPast(e.authUntil) || isPast(e.pause?.until),
      )
    ) {
      this.#rearm();
      return;
    }
    const ended: string[] = [];
    const resumed: string[] = [];
    await this.#o.state.update(KEY, PoolState, (current) => {
      ended.length = 0;
      resumed.length = 0;
      const accounts: Record<string, Entry> = {};
      for (const [id, entry] of Object.entries(current?.accounts ?? {})) {
        const { cooldown, authUntil, pause, ...rest } = entry;
        const next: Entry = { ...rest };
        if (cooldown && !isPast(cooldown.until)) next.cooldown = cooldown;
        if (authUntil && !isPast(authUntil)) next.authUntil = authUntil;
        if (pause && !isPast(pause.until)) next.pause = pause;
        if ((cooldown && isPast(cooldown.until)) || (authUntil && isPast(authUntil)))
          ended.push(id);
        if (pause && isPast(pause.until)) resumed.push(id);
        accounts[id] = next;
      }
      return { accounts };
    });
    for (const account of ended) this.#o.events.emit("accounts.cooldown.ended", { account });
    for (const account of resumed) this.#o.events.emit("accounts.resumed", { account });
    this.#rearm();
  }

  /** Arms the timer for the next end of a cool-down or pause. Call once at start; later changes re-arm it. */
  start(): void {
    this.#disposed = false;
    this.#rearm();
  }

  dispose(): void {
    this.#disposed = true;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #rearm(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#disposed) return;
    void this.#o.state
      .read(KEY, PoolState)
      .then((state) => {
        if (this.#disposed) return;
        const now = this.#now().getTime();
        const ends = Object.values(state?.accounts ?? {})
          .flatMap((e) => [e.cooldown?.until, e.authUntil, e.pause?.until ?? undefined])
          .flatMap((iso) => (iso ? [Date.parse(iso)] : []))
          .filter((t) => t > now);
        if (ends.length === 0) return;
        // setTimeout cannot wait more than ~24 days; resets are at most 8 days away.
        const wait = Math.min(Math.min(...ends) - now + 250, 2 ** 31 - 1);
        this.#timer = setTimeout(() => {
          this.sweep().catch((error: unknown) => {
            process.emitWarning(
              `Account pool sweep failed: ${error instanceof Error ? error.message : String(error)}`,
            );
          });
        }, wait);
        this.#timer.unref();
      })
      .catch((error: unknown) => {
        process.emitWarning(
          `Account pool could not read its state: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  }

  async #mutate(id: string, change: (entry: Entry) => Entry): Promise<Entry> {
    let before: Entry = {};
    await this.#o.state.update(KEY, PoolState, (current) => {
      before = current?.accounts[id] ?? {};
      return { accounts: { ...current?.accounts, [id]: change(before) } };
    });
    return before;
  }

  async #requireAccount(id: string): Promise<Account> {
    return this.#o.accounts.get(id);
  }

  /** The state of one account, by priority: disabled, signed out, paused, cooling, warning, ready. */
  async #view(account: Account, entry: Entry | undefined, now: Date): Promise<View> {
    const t = now.getTime();
    const live = (iso: string | undefined | null): iso is string =>
      typeof iso === "string" && Date.parse(iso) > t;
    if (!account.enabled) return { state: "disabled" };
    const provider = this.#o.providers.get(account.provider);
    if (provider && !(await provider.isLoggedIn(account.configDir))) return { state: "logged-out" };
    if (live(entry?.authUntil)) return { state: "logged-out", until: entry.authUntil };
    if (entry?.pause && (entry.pause.until === null || live(entry.pause.until))) {
      return { state: "paused", ...(entry.pause.until ? { until: entry.pause.until } : {}) };
    }
    if (entry?.cooldown && live(entry.cooldown.until)) {
      const { kind, until, message } = entry.cooldown;
      // Masked again on the way out: a file written before messages were masked may still hold a secret.
      return {
        state: "cooling",
        until,
        cooldown: { kind, ...(message !== undefined ? { message: maskSecrets(message) } : {}) },
      };
    }
    const usage = await this.#o.accounts.usage(account.id);
    if (usage.status === "ok") {
      for (const window of ["fiveHour", "sevenDay"] as const) {
        const w = usage[window];
        if (w && !w.expired && w.percent >= WARNING_PERCENT) {
          return {
            state: "warning",
            window,
            percent: w.percent,
            ...(w.resetsAt ? { until: w.resetsAt } : {}),
          };
        }
      }
    }
    return { state: "ready" };
  }
}
