import { AccountProviderPort, UsageReaderPort } from "@pinux/accounts";
import { AgentRuntimePort, SessionMoverPort } from "@pinux/agents";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { createClaudeSessionMover, forkClaudeContent, type ClaudeMoverOptions } from "./mover.js";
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
  createClaudeSessionMover,
  createClaudeUsageReader,
  forkClaudeContent,
  type ClaudeCodeOptions,
  type ClaudeMoverOptions,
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
      bind(SessionMoverPort, createClaudeSessionMover()),
    ],
  });
}
