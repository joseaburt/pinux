import { PinuxError } from "@pinux/harness";

/** Stable codes of the errors the Agents module throws. */
export type AgentsErrorCode =
  | "NO_ACCOUNT_AVAILABLE"
  | "UNKNOWN_PROVIDER"
  | "SESSION_NOT_FOUND"
  | "INVALID_SESSION_REF"
  | "DUPLICATE_RUNTIME";

/** Errors of the Agents module. `code` is stable and part of the public API. */
export class AgentsError extends PinuxError<AgentsErrorCode> {}

/** True when `value` is an `AgentsError`, optionally with that `code`. */
export function isAgentsError(value: unknown, code?: AgentsErrorCode): value is AgentsError {
  return value instanceof AgentsError && (code === undefined || value.code === code);
}
