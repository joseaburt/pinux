import type { z } from "zod";
import { HarnessError } from "./errors.js";
import { outPort } from "./ports.js";

/** Describes one piece of persisted state: its schema version and its shape. */
export interface StateDefinition<T> {
  readonly version: number;
  readonly schema: z.ZodType<T>;
}

/** Describes a piece of stored state: its version and its shape. */
export function defineState<T>(version: number, schema: z.ZodType<T>): StateDefinition<T> {
  if (!Number.isInteger(version) || version < 1) {
    throw new RangeError(`State version must be a positive integer, got ${String(version)}.`);
  }
  return { version, schema };
}

/**
 * Where modules keep their state (accounts, usage, cooldowns…).
 * Keys are lowercase names, optionally namespaced with `/` (`accounts/registry`).
 * A stored value that does not match its definition throws `INVALID_STATE` and is never repaired.
 */
export interface StateStore {
  /** Returns the stored value, or `undefined` when nothing was stored yet. */
  read<T>(key: string, definition: StateDefinition<T>): Promise<T | undefined>;
  write<T>(key: string, definition: StateDefinition<T>, value: T): Promise<void>;
  /** Reads, transforms and writes as one step that no other writer (in this or another process) can interleave. */
  update<T>(
    key: string,
    definition: StateDefinition<T>,
    transform: (current: T | undefined) => T | Promise<T>,
  ): Promise<T>;
}

/** The Port every harness needs. The default Plug keeps files under the harness home. */
export const StateStorePort = outPort<StateStore>("harness.StateStore");

const KEY_SEGMENT = /^[a-z0-9][a-z0-9._-]*$/;

/** Validates a state key and returns its segments. Rejects anything that could escape the state folder. */
export function parseStateKey(key: string): string[] {
  const segments = key.split("/");
  if (segments.length > 3 || !segments.every((s) => KEY_SEGMENT.test(s) && !s.includes(".."))) {
    return invalidKey(key);
  }
  return segments;
}

function invalidKey(key: string): never {
  throw new HarnessError(
    "INVALID_KEY",
    `Invalid state key "${key}". Use lowercase letters, digits, "." "_" "-", and at most three segments joined by "/".`,
  );
}
