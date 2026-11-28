import { PinuxError } from "@pinux/harness";

/** Stable codes of the errors the Universe module throws. */
export type UniverseErrorCode =
  "UNIVERSE_CONFIG_INVALID" | "UNIVERSE_ESCAPE" | "CONFINEMENT_UNAVAILABLE";

/**
 * Errors of the Universe module. `code` is stable and part of the public API:
 *
 * - `UNIVERSE_CONFIG_INVALID`: a universe, a project file or an option that cannot be used. `details` says which (`file`, `field`).
 * - `UNIVERSE_ESCAPE`: `Universes.assert` found a path outside what the universe allows. `details` has `path`, `access` and `rule`.
 * - `CONFINEMENT_UNAVAILABLE`: this system cannot enforce the boundary. `details.missing` says what to install.
 */
export class UniverseError extends PinuxError<UniverseErrorCode> {}

/** True when `value` is a `UniverseError`, optionally with that `code`. */
export function isUniverseError(value: unknown, code?: UniverseErrorCode): value is UniverseError {
  return value instanceof UniverseError && (code === undefined || value.code === code);
}
