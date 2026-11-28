declare module "@pinux/harness" {
  interface EventMap {
    "accounts.added": { account: string; provider: string };
    "accounts.removed": { account: string };
    "accounts.enabled": { account: string };
    "accounts.disabled": { account: string };
    "accounts.reordered": { order: string[] };
  }
}

export {};
