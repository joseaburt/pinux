import { AccountProviderPort, UsageReaderPort } from "@pinux/accounts";
import { AgentRuntimePort } from "@pinux/agents";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { CODEX, createCodexAccountProvider, type CodexOptions } from "./provider.js";
import {
  CodexStreamNormalizer,
  buildCodexArgs,
  codexSandbox,
  createCodexRuntime,
  isCodexAuthMessage,
  type CodexRuntimeOptions,
} from "./runtime.js";
import { createCodexUsageReader } from "./usage.js";

export {
  CODEX,
  CodexStreamNormalizer,
  buildCodexArgs,
  codexSandbox,
  createCodexAccountProvider,
  createCodexRuntime,
  createCodexUsageReader,
  isCodexAuthMessage,
  type CodexOptions,
  type CodexRuntimeOptions,
};

/** The Codex Plug: lets the Accounts module manage `codex` subscriptions, read their usage and run agent turns. */
export function codex(options: CodexOptions & { bin?: string } = {}): Plug {
  return definePlug({
    name: CODEX,
    provides: [
      bind(AccountProviderPort, createCodexAccountProvider(options)),
      bind(UsageReaderPort, createCodexUsageReader()),
      bind(AgentRuntimePort, createCodexRuntime(options)),
    ],
  });
}
