import { PinuxError } from "@pinux/harness";

export type AgentsErrorCode =
  | "NO_ACCOUNT_AVAILABLE"
  | "UNKNOWN_PROVIDER"
  | "SESSION_NOT_FOUND"
  | "INVALID_SESSION_REF"
  | "DUPLICATE_RUNTIME";

/** Errors of the Agents module. `code` is stable and part of the public API. */
export class AgentsError extends PinuxError<AgentsErrorCode> {}

export function isAgentsError(value: unknown, code?: AgentsErrorCode): value is AgentsError {
  return value instanceof AgentsError && (code === undefined || value.code === code);
}
