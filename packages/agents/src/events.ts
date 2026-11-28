declare module "@pinux/harness" {
  interface EventMap {
    "agents.session.opened": { provider: string; account: string; session: string | null };
    "agents.turn.started": { provider: string; account: string; session: string | null };
    "agents.turn.completed": {
      provider: string;
      account: string;
      session: string | null;
      durationMs: number;
    };
    "agents.account.relayed": { provider: string; from: string; to: string; reason: string };
    "agents.turn.failed": {
      provider: string;
      account: string;
      session: string | null;
      kind: string;
    };
  }
}

export {};
