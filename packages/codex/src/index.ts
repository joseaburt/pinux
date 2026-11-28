import { AccountProviderPort } from "@pinux/accounts";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { CODEX, createCodexAccountProvider, type CodexOptions } from "./provider.js";

export { CODEX, createCodexAccountProvider, type CodexOptions };

/** The Codex Plug: lets the Accounts module manage `codex` subscriptions. */
export function codex(options: CodexOptions = {}): Plug {
  return definePlug({
    name: CODEX,
    provides: [bind(AccountProviderPort, createCodexAccountProvider(options))],
  });
}
