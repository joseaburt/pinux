import { PinuxError } from "@pinux/harness";

/** Stable codes of the errors the Accounts module throws. */
export type AccountsErrorCode =
  | "ACCOUNT_NOT_FOUND"
  | "ACCOUNT_DUPLICATE"
  | "ACCOUNT_DIR_DUPLICATE"
  | "INVALID_LABEL"
  | "INVALID_CONFIG_DIR"
  | "INVALID_POSITION"
  | "UNKNOWN_PROVIDER"
  | "DUPLICATE_PROVIDER"
  | "INVALID_TOKEN_USAGE"
  | "INVALID_UNTIL";

/** Errors of the Accounts module. `code` is stable and part of the public API. */
export class AccountsError extends PinuxError<AccountsErrorCode> {}

/** True when `value` is an `AccountsError`, optionally with that `code`. */
export function isAccountsError(value: unknown, code?: AccountsErrorCode): value is AccountsError {
  return value instanceof AccountsError && (code === undefined || value.code === code);
}
