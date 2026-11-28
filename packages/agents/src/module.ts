import { AccountPoolPort, AccountsPort } from "@pinux/accounts";
import { any, bind, defineModule, many, type Module } from "@pinux/harness";
import { AgentsError } from "./errors.js";
import {
  AgentRuntimePort,
  AgentsPort,
  SessionMoverPort,
  type AgentRuntime,
  type SessionMover,
} from "./ports.js";
import { AgentsService } from "./service.js";
import { createStateSessionStore } from "./session-store.js";

/** Options of the Agents module. */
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
    requires: [many(AgentRuntimePort), any(SessionMoverPort)],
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
      const movers = new Map<string, SessionMover>(
        ctx.plugs(SessionMoverPort).map(({ value }) => [value.id, value]),
      );
      const service = new AgentsService({
        accounts: ctx.get(AccountsPort),
        pool: ctx.get(AccountPoolPort),
        runtimes,
        events: ctx.events,
        movers,
        state: ctx.state,
        ...(options.rememberSessions === false
          ? {}
          : { store: createStateSessionStore(ctx.state) }),
        ...(options.now ? { now: options.now } : {}),
      });
      return { provides: [bind(AgentsPort, service)] };
    },
  });
}
