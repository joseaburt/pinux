declare module "@pinux/harness" {
  interface EventMap {
    "accounts.added": { account: string; provider: string };
    "accounts.removed": { account: string };
    "accounts.enabled": { account: string };
    "accounts.disabled": { account: string };
    "accounts.reordered": { order: string[] };
    "accounts.cooldown.started": {
      account: string;
      kind: "limit" | "account" | "auth";
      until: string;
    };
    "accounts.cooldown.ended": { account: string };
    "accounts.paused": { account: string; until: string | null };
    "accounts.resumed": { account: string };
    "accounts.tokens.recorded": { account: string; model: string };
  }
}

export {};
