import { AccountProviderPort, UsageReaderPort } from "@pinux/accounts";
import { AgentRuntimePort } from "@pinux/agents";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { CLAUDE_CODE, createClaudeAccountProvider, type ClaudeCodeOptions } from "./provider.js";
import {
  ClaudeStreamNormalizer,
  buildClaudeArgs,
  createClaudeRuntime,
  type ClaudeRuntimeOptions,
} from "./runtime.js";
import { createClaudeUsageReader } from "./usage.js";

export {
  CLAUDE_CODE,
  ClaudeStreamNormalizer,
  buildClaudeArgs,
  createClaudeAccountProvider,
  createClaudeRuntime,
  createClaudeUsageReader,
  type ClaudeCodeOptions,
  type ClaudeRuntimeOptions,
};

/** The Claude Code Plug: lets the Accounts module manage `claude` subscriptions, read their usage and run agent turns. */
export function claudeCode(options: ClaudeCodeOptions & { bin?: string } = {}): Plug {
  return definePlug({
    name: CLAUDE_CODE,
    provides: [
      bind(AccountProviderPort, createClaudeAccountProvider(options)),
      bind(UsageReaderPort, createClaudeUsageReader(options)),
      bind(AgentRuntimePort, createClaudeRuntime(options)),
    ],
  });
}
