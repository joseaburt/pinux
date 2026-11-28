import type { EventBus } from "@pinux/harness";
import { checkAccess } from "./check.js";
import { UniverseError } from "./errors.js";
import type { PathResolver, UniverseSource, Universes } from "./ports.js";
import { resolveUniverse } from "./resolve.js";
import type { Access, ResolveInput, Universe, UniverseViolation } from "./types.js";

/** What the service needs. */
export interface UniversesOptions {
  readonly resolver: PathResolver;
  readonly source: UniverseSource;
  readonly events: EventBus;
}

/** The Universe module's service: resolves universes, checks paths and records violations. */
export class UniverseService implements Universes {
  private readonly options: UniversesOptions;

  constructor(options: UniversesOptions) {
    this.options = options;
  }

  async resolve(input: ResolveInput): Promise<Universe> {
    const universe = await resolveUniverse(this.options, input);
    if (universe.unrestricted) {
      this.options.events.emit("universe.disabled", { reason: universe.unrestricted.reason });
    } else {
      this.options.events.emit("universe.resolved", {
        root: universe.root,
        level: universe.level,
        zones: universe.zones.length,
        domains: universe.allowedDomains.length,
        projectFile: universe.projectFile ?? null,
      });
    }
    return universe;
  }

  check(universe: Universe, path: string, access: Access) {
    return checkAccess(this.options.resolver, universe, path, access);
  }

  async assert(universe: Universe, path: string, access: Access): Promise<void> {
    const decision = await this.check(universe, path, access);
    if (decision.allowed) return;
    throw new UniverseError(
      "UNIVERSE_ESCAPE",
      `${access} of ${decision.path} is not allowed: ${decision.reason}`,
      { details: { path: decision.path, access, rule: decision.rule } },
    );
  }

  report(violation: UniverseViolation): void {
    this.options.events.emit("universe.violation", violation);
  }
}
