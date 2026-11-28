import { AccountProviderPort } from "@pinux/accounts";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { CLAUDE_CODE, createClaudeAccountProvider, type ClaudeCodeOptions } from "./provider.js";

export { CLAUDE_CODE, createClaudeAccountProvider, type ClaudeCodeOptions };

/** The Claude Code Plug: lets the Accounts module manage `claude` subscriptions. */
export function claudeCode(options: ClaudeCodeOptions = {}): Plug {
  return definePlug({
    name: CLAUDE_CODE,
    provides: [bind(AccountProviderPort, createClaudeAccountProvider(options))],
  });
}
