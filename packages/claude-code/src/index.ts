import { AccountProviderPort, UsageReaderPort } from "@pinux/accounts";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { CLAUDE_CODE, createClaudeAccountProvider, type ClaudeCodeOptions } from "./provider.js";
import { createClaudeUsageReader } from "./usage.js";

export {
  CLAUDE_CODE,
  createClaudeAccountProvider,
  createClaudeUsageReader,
  type ClaudeCodeOptions,
};

/** The Claude Code Plug: lets the Accounts module manage `claude` subscriptions and read their usage. */
export function claudeCode(options: ClaudeCodeOptions = {}): Plug {
  return definePlug({
    name: CLAUDE_CODE,
    provides: [
      bind(AccountProviderPort, createClaudeAccountProvider(options)),
      bind(UsageReaderPort, createClaudeUsageReader(options)),
    ],
  });
}
