import { maskSecrets } from "./secrets.js";

/** Stable, machine-readable error codes. They are part of the public API. */
export type HarnessErrorCode =
  | "DUPLICATE_MODULE"
  | "DUPLICATE_PLUG"
  | "DUPLICATE_PORT"
  | "MISSING_MODULE"
  | "MODULE_CYCLE"
  | "MISSING_PLUG"
  | "AMBIGUOUS_PLUG"
  | "INVALID_MODULE"
  | "UNKNOWN_PORT"
  | "MODULE_START_FAILED"
  | "MODULE_STOP_FAILED"
  | "HARNESS_STOPPED"
  | "INVALID_STATE"
  | "STATE_LOCKED"
  | "INVALID_KEY";

/**
 * Base class of every pinux error: a stable `code`, optional `details`, a message that says what to do
 * and never contains credentials. Each package defines its own code union (see `HarnessError`).
 */
export class PinuxError<Code extends string = string> extends Error {
  readonly code: Code;
  readonly details: Readonly<Record<string, unknown>> | undefined;

  constructor(
    code: Code,
    message: string,
    options: { cause?: unknown; details?: Record<string, unknown> } = {},
  ) {
    super(maskSecrets(message), options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
    this.details = options.details;
  }
}

/** Errors thrown by the harness core. */
export class HarnessError extends PinuxError<HarnessErrorCode> {}

/** True when `value` is a `HarnessError`, optionally with that `code`. */
export function isHarnessError(value: unknown, code?: HarnessErrorCode): value is HarnessError {
  return value instanceof HarnessError && (code === undefined || value.code === code);
}
