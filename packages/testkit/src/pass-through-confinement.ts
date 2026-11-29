import { bind, definePlug, type Plug } from "@pinux/harness";
import { ConfinementPort, type Confinement } from "@pinux/universe";

/**
 * A Confinement that confines nothing and says so. For tests of code that is not about the boundary (turn logic, relay,
 * the CLI with a fake program): they need a Plug for the Port, not a sandbox. Never use it where the boundary matters.
 */
export function passThroughConfinement(): Confinement {
  return {
    id: "pass-through",
    available: () => Promise.resolve({ available: true }),
    wrap: (spec) => Promise.resolve({ spec, finish: () => Promise.resolve([]) }),
  };
}

/** The same as a Plug, to add to `Harness.create({ plugs })`. */
export function passThroughConfinementPlug(): Plug {
  return definePlug({
    name: "pass-through-confinement",
    provides: [bind(ConfinementPort, passThroughConfinement())],
  });
}
