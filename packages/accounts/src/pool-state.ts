import { defineState, type StateStore } from "@pinux/harness";
import { z } from "zod";

/** What the pool remembers about one account: when it was last chosen and what keeps it out of the distribution. */
export const PoolEntry = z.object({
  lastUsedAt: z.string().optional(),
  cooldown: z
    .object({
      until: z.string(),
      kind: z.enum(["limit", "account"]),
      at: z.string(),
      message: z.string().optional(),
    })
    .optional(),
  authUntil: z.string().optional(),
  pause: z.object({ until: z.string().nullable(), at: z.string() }).optional(),
});
/** What the pool remembers about one account. */
export type PoolEntry = z.infer<typeof PoolEntry>;

/** The pool's state, keyed by account id. */
export const PoolState = defineState(1, z.object({ accounts: z.record(z.string(), PoolEntry) }));
/** Where the pool's state lives in the StateStore. */
export const POOL_KEY = "accounts/pool";

/**
 * Drops everything the pool remembers about an account id. The registry calls it when an account is removed or added,
 * so a new account with a reused id never inherits a cool-down, a pause or a turn in the queue.
 */
export async function forgetPoolEntry(state: StateStore, id: string): Promise<void> {
  if ((await state.read(POOL_KEY, PoolState))?.accounts[id] === undefined) return;
  await state.update(POOL_KEY, PoolState, (current) => ({
    accounts: Object.fromEntries(
      Object.entries(current?.accounts ?? {}).filter(([key]) => key !== id),
    ),
  }));
}
