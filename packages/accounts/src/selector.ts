import { outPort } from "@pinux/harness";

/** An account that can be chosen right now. */
export interface SelectorCandidate {
  /** The account id. */
  key: string;
  /** Position in the registry (`order`): only breaks ties. */
  index: number;
  /** When the pool last chose it, in ms; null if never. */
  lastUsedAt: number | null;
  /** Above 75 % of a window: goes to the end of the queue, is never skipped. */
  warning: boolean;
}

/** How to choose among accounts that are already usable. Pure and without I/O: swap it to change the strategy. */
export interface AccountSelector {
  pick(candidates: readonly SelectorCandidate[]): SelectorCandidate | null;
}

/** Out Port: replace the default distribution strategy by adding a Plug that provides it. */
export const AccountSelectorPort = outPort<AccountSelector>("accounts.AccountSelector");

/**
 * Least recently used first (round-robin): accounts that are not in warning first; among them the oldest `lastUsedAt` (never
 * used = oldest); ties by registry position. With a fixed set it equals a circular cursor, and it survives accounts being
 * added, removed, exhausted or reactivated without losing anyone's turn.
 */
export class LruRoundRobinSelector implements AccountSelector {
  pick(candidates: readonly SelectorCandidate[]): SelectorCandidate | null {
    const sorted = [...candidates].sort(
      (a, b) =>
        Number(a.warning) - Number(b.warning) ||
        (a.lastUsedAt ?? -Infinity) - (b.lastUsedAt ?? -Infinity) ||
        a.index - b.index,
    );
    return sorted[0] ?? null;
  }
}
