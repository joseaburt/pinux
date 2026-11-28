import { defineState, type EventBus, type StateStore } from "@pinux/harness";
import { z } from "zod";
import { AccountsError } from "./errors.js";
import { TokenCountsSchema, type TokenCounts, type TokenUsage } from "./types.js";

const TokenState = defineState(
  1,
  z.object({ accounts: z.record(z.string(), z.record(z.string(), TokenCountsSchema)) }),
);
const KEY = "accounts/token-usage";
const ZERO: TokenCounts = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** Tokens spent per account and model, kept in the StateStore. Reading and writing never touch a credential. */
export class TokenLedger {
  readonly #state: StateStore;
  readonly #events: EventBus;

  constructor(state: StateStore, events: EventBus) {
    this.#state = state;
    this.#events = events;
  }

  async read(account: string): Promise<TokenUsage> {
    const stored = await this.#state.read(KEY, TokenState);
    return structuredClone(stored?.accounts[account] ?? {});
  }

  async set(account: string, usage: TokenUsage): Promise<TokenUsage> {
    const parsed = z.record(z.string().min(1), TokenCountsSchema).safeParse(usage);
    if (!parsed.success) {
      throw new AccountsError(
        "INVALID_TOKEN_USAGE",
        `Token usage must map a model name to non-negative whole numbers (input, output, cacheRead, cacheWrite): ${parsed.error.message}`,
      );
    }
    await this.#state.update(KEY, TokenState, (current) => ({
      accounts: { ...current?.accounts, [account]: parsed.data },
    }));
    return parsed.data;
  }

  /** Drops the tokens kept for an account id, so a new account with that id starts at zero. */
  async forget(account: string): Promise<void> {
    if ((await this.#state.read(KEY, TokenState))?.accounts[account] === undefined) return;
    await this.#state.update(KEY, TokenState, (current) => ({
      accounts: Object.fromEntries(
        Object.entries(current?.accounts ?? {}).filter(([key]) => key !== account),
      ),
    }));
  }

  async record(account: string, model: string, delta: Partial<TokenCounts>): Promise<TokenCounts> {
    const add = TokenCountsSchema.partial().safeParse(delta);
    if (model === "" || !add.success) {
      throw new AccountsError(
        "INVALID_TOKEN_USAGE",
        `A token delta needs a model name and non-negative whole numbers: ${add.success ? "empty model" : add.error.message}`,
      );
    }
    let total = ZERO;
    await this.#state.update(KEY, TokenState, (current) => {
      const models = current?.accounts[account] ?? {};
      const before = models[model] ?? ZERO;
      total = {
        input: before.input + (add.data.input ?? 0),
        output: before.output + (add.data.output ?? 0),
        cacheRead: before.cacheRead + (add.data.cacheRead ?? 0),
        cacheWrite: before.cacheWrite + (add.data.cacheWrite ?? 0),
      };
      return { accounts: { ...current?.accounts, [account]: { ...models, [model]: total } } };
    });
    this.#events.emit("accounts.tokens.recorded", { account, model });
    return total;
  }
}
