import { AccountPoolPort, AccountsPort } from "@pinux/accounts";
import { bind, defineModule, many, type Module } from "@pinux/harness";
import { AgentsError } from "./errors.js";
import { AgentRuntimePort, AgentsPort, type AgentRuntime } from "./ports.js";
import { AgentsService } from "./service.js";
import { createStateSessionStore } from "./session-store.js";

export interface AgentsModuleOptions {
  /** Remember sessions in the StateStore so they can be listed and resumed. Default: true. */
  rememberSessions?: boolean;
  now?: () => Date;
}

/** The Agents module. Needs the Accounts module and at least one `AgentRuntime` plug (`@pinux/claude-code`, `@pinux/codex`). */
export function agentsModule(options: AgentsModuleOptions = {}): Module {
  return defineModule({
    name: "agents",
    dependsOn: ["accounts"],
    requires: [many(AgentRuntimePort)],
    provides: [AgentsPort],
    setup(ctx) {
      const runtimes = new Map<string, AgentRuntime>();
      for (const { value } of ctx.plugs(AgentRuntimePort)) {
        if (runtimes.has(value.id)) {
          throw new AgentsError(
            "DUPLICATE_RUNTIME",
            `Two plugs run agents for "${value.id}". Add only one.`,
          );
        }
        runtimes.set(value.id, value);
      }
      const service = new AgentsService({
        accounts: ctx.get(AccountsPort),
        pool: ctx.get(AccountPoolPort),
        runtimes,
        events: ctx.events,
        ...(options.rememberSessions === false
          ? {}
          : { store: createStateSessionStore(ctx.state) }),
        ...(options.now ? { now: options.now } : {}),
      });
      return { provides: [bind(AgentsPort, service)] };
    },
  });
}
