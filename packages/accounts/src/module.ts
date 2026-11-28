import { bind, defineModule, many, type Module } from "@pinux/harness";
import { AccountRegistry } from "./registry.js";
import { AccountProviderPort, AccountsPort } from "./ports.js";

export interface AccountsModuleOptions {
  /** Environment used to build login commands and child-process environments. Default: `process.env`. */
  env?: Record<string, string | undefined>;
  now?: () => Date;
}

/** The Accounts module. It needs at least one `AccountProvider` plug (`@pinux/claude-code`, `@pinux/codex`). */
export function accountsModule(options: AccountsModuleOptions = {}): Module {
  return defineModule({
    name: "accounts",
    requires: [many(AccountProviderPort)],
    provides: [AccountsPort],
    setup(ctx) {
      const registry = new AccountRegistry({
        state: ctx.state,
        events: ctx.events,
        home: ctx.home,
        providers: ctx.plugs(AccountProviderPort).map((p) => p.value),
        ...(options.env ? { env: options.env } : {}),
        ...(options.now ? { now: options.now } : {}),
      });
      return { provides: [bind(AccountsPort, registry)] };
    },
  });
}
