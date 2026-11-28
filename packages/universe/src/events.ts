import type { AccessLevel, UniverseViolation } from "./types.js";

declare module "@pinux/harness" {
  interface EventMap {
    /** A universe was resolved for a session. */
    "universe.resolved": {
      root: string;
      level: AccessLevel;
      zones: number;
      domains: number;
      projectFile: string | null;
    };
    /** The boundary stopped something an agent tried. */
    "universe.violation": UniverseViolation;
    /** A session was set up with no boundary, on purpose. */
    "universe.disabled": { reason: string };
  }
}

export {};
