import { AccountProviderPort, UsageReaderPort } from "@pinux/accounts";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { CODEX, createCodexAccountProvider, type CodexOptions } from "./provider.js";
import { createCodexUsageReader } from "./usage.js";

export { CODEX, createCodexAccountProvider, createCodexUsageReader, type CodexOptions };

/** The Codex Plug: lets the Accounts module manage `codex` subscriptions and read their usage. */
export function codex(options: CodexOptions = {}): Plug {
  return definePlug({
    name: CODEX,
    provides: [
      bind(AccountProviderPort, createCodexAccountProvider(options)),
      bind(UsageReaderPort, createCodexUsageReader()),
    ],
  });
}
