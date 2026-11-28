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

/** Base class of every error thrown by the harness. Messages say what to do next and never contain secrets. */
export class HarnessError extends Error {
  readonly code: HarnessErrorCode;
  readonly details: Readonly<Record<string, unknown>> | undefined;

  constructor(
    code: HarnessErrorCode,
    message: string,
    options: { cause?: unknown; details?: Record<string, unknown> } = {},
  ) {
    super(maskSecrets(message), options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "HarnessError";
    this.code = code;
    this.details = options.details;
  }
}

export function isHarnessError(value: unknown, code?: HarnessErrorCode): value is HarnessError {
  return value instanceof HarnessError && (code === undefined || value.code === code);
}
