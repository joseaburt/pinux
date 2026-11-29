import { outPort } from "@pinux/harness";
import type { Universe, UniverseViolation } from "./types.js";

/** A process to start, without a shell: the command and its arguments are never joined into one string. */
export interface SpawnSpec {
  command: string;
  args: readonly string[];
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
}

/** What a provider's CLI needs to start inside a boundary, on top of what the universe allows. */
export interface ConfinementNeeds {
  /** Paths it must write (its account folder, its private temp folder). */
  readonly write: readonly string[];
  /** Paths it must read besides the universe. */
  readonly read: readonly string[];
}

/** Whether this system can enforce a boundary, and what is missing when it cannot. */
export type ConfinementStatus =
  { available: true } | { available: false; missing: readonly { what: string; install: string }[] };

/** A process wrapped in the boundary. Call `finish` when it ends. */
export interface ConfinedSpawn {
  readonly spec: SpawnSpec;
  /** Frees what the wrapping needed and returns what the boundary stopped while the process ran. */
  finish(): Promise<readonly UniverseViolation[]>;
}

/**
 * The second layer: the operating system enforces the universe on a process and everything it starts.
 * A Plug that implements it must pass the `Confinement` contract suite of `@pinux/testkit`.
 */
export interface Confinement {
  readonly id: string;
  /** Says whether this system can enforce a boundary. Never throws. */
  available(): Promise<ConfinementStatus>;
  /**
   * Wraps `spec` so that it cannot read, write or call more than `universe` allows.
   * Throws `CONFINEMENT_UNAVAILABLE` when it cannot enforce the boundary: it never returns a process that is not wrapped.
   */
  wrap(
    spec: SpawnSpec,
    universe: Universe,
    options?: { needs?: ConfinementNeeds },
  ): Promise<ConfinedSpawn>;
  /** Frees what the Plug keeps running (proxies, log monitors). The harness calls it when it stops. */
  dispose?(): Promise<void>;
}

/** Out Port: one Plug enforces the boundary on a process (Sandbox Runtime in 0.2). */
export const ConfinementPort = outPort<Confinement>("universe.Confinement");
