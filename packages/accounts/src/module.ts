import { bind, defineModule, many, optional, type Module } from "@pinux/harness";
import { AccountPoolService } from "./pool.js";
import { AccountRegistry } from "./registry.js";
import { AccountPoolPort, AccountProviderPort, AccountsPort, UsageReaderPort } from "./ports.js";
import { AccountSelectorPort } from "./selector.js";

/** Options of the Accounts module. */
export interface AccountsModuleOptions {
  /** Environment used to build login commands and child-process environments. Default: `process.env`. */
  env?: Record<string, string | undefined>;
  now?: () => Date;
}

/** The Accounts module. It needs at least one `AccountProvider` and one `UsageReader` plug (`@pinux/claude-code`, `@pinux/codex`). */
export function accountsModule(options: AccountsModuleOptions = {}): Module {
  return defineModule({
    name: "accounts",
    requires: [many(AccountProviderPort), many(UsageReaderPort), optional(AccountSelectorPort)],
    provides: [AccountsPort, AccountPoolPort],
    setup(ctx) {
      const providers = ctx.plugs(AccountProviderPort).map((p) => p.value);
      const registry = new AccountRegistry({
        state: ctx.state,
        events: ctx.events,
        home: ctx.home,
        providers,
        readers: ctx.plugs(UsageReaderPort).map((p) => p.value),
        ...(options.env ? { env: options.env } : {}),
        ...(options.now ? { now: options.now } : {}),
      });
      const selector = ctx.optionalPlug(AccountSelectorPort);
      const pool = new AccountPoolService({
        accounts: registry,
        providers: new Map(providers.map((p) => [p.id, p])),
        state: ctx.state,
        events: ctx.events,
        ...(selector ? { selector } : {}),
        ...(options.env ? { env: options.env } : {}),
        ...(options.now ? { now: options.now } : {}),
      });
      return {
        provides: [bind(AccountsPort, registry), bind(AccountPoolPort, pool)],
        start: () => {
          pool.start();
        },
        stop: () => {
          pool.dispose();
        },
      };
    },
  });
}
