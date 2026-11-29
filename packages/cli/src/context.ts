import {
  accountsModule,
  AccountPoolPort,
  AccountsPort,
  type AccountPool,
  type Accounts,
} from "@pinux/accounts";
import { agentsModule, AgentsPort, type Agents } from "@pinux/agents";
import { claudeCode } from "@pinux/claude-code";
import { codex } from "@pinux/codex";
import { Harness } from "@pinux/harness";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { universeSrt } from "@pinux/universe-srt";
import type { Io } from "./io.js";

/** What every command works with. */
export interface Services {
  harness: Harness;
  accounts: Accounts;
  pool: AccountPool;
  agents: Agents;
}

/** Builds the harness with the two providers. The CLI has no logic of its own: it calls these ports. */
export async function openServices(
  home: string | undefined,
  io: Pick<Io, "env">,
): Promise<Services> {
  const harness = await Harness.create({
    ...(home ? { home } : {}),
    env: io.env,
    modules: [accountsModule({ env: io.env }), universeModule(), agentsModule()],
    plugs: [claudeCode(), codex(), await nodeUniverse(), universeSrt()],
  });
  return {
    harness,
    accounts: harness.get(AccountsPort),
    pool: harness.get(AccountPoolPort),
    agents: harness.get(AgentsPort),
  };
}
