import { isAccountsError } from "@pinux/accounts";
import { isAgentsError } from "@pinux/agents";
import { isHarnessError } from "@pinux/harness";
import { isUniverseError } from "@pinux/universe";
import { localizeTimes } from "./format.js";

/**
 * Exit codes: 0 ok, 1 error, 2 wrong usage, 75 no account available (the same as `ak-claude`: "try again later"),
 * 78 the universe cannot be used (a bad `.pinux/universe.json`, or a system that cannot enforce it: "fix the configuration").
 */
export const EXIT = { ok: 0, error: 1, usage: 2, noAccount: 75, config: 78 } as const;

/** A failure the person caused (wrong arguments, a refusal): printed as `Error: …` with exit code 1 or 2. */
export class CliError extends Error {
  readonly exitCode: number;
  constructor(message: string, exitCode: number = EXIT.error) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
  }
}

/** The message and exit code for anything that can go wrong. Errors of pinux packages already say what to do. */
export function describeError(
  error: unknown,
  now: Date = new Date(),
): { message: string; exitCode: number } {
  if (error instanceof CliError) return { message: error.message, exitCode: error.exitCode };
  if (isAgentsError(error, "NO_ACCOUNT_AVAILABLE"))
    return { message: localizeTimes(error.message, now), exitCode: EXIT.noAccount };
  if (isUniverseError(error)) return { message: error.message, exitCode: EXIT.config };
  if (isAgentsError(error) || isAccountsError(error) || isHarnessError(error)) {
    return { message: error.message, exitCode: EXIT.error };
  }
  return { message: error instanceof Error ? error.message : String(error), exitCode: EXIT.error };
}
