import { AccountProviderPort, UsageReaderPort } from "@pinux/accounts";
import { AgentRuntimePort, SessionMoverPort } from "@pinux/agents";
import { bind, definePlug, type Plug } from "@pinux/harness";
import { createCodexSessionMover, forkCodexContent, type CodexMoverOptions } from "./mover.js";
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
  createCodexSessionMover,
  createCodexUsageReader,
  forkCodexContent,
  isCodexAuthMessage,
  type CodexMoverOptions,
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
      bind(SessionMoverPort, createCodexSessionMover()),
    ],
  });
}
