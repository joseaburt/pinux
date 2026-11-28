import { bind, defineModule, one, type Module } from "@pinux/harness";
import { PathResolverPort, UniverseSourcePort, UniversesPort } from "./ports.js";
import { UniverseService } from "./service.js";

/** The Universe module. It needs a `PathResolver` and a `UniverseSource` Plug (`nodeUniverse()` brings both). */
export function universeModule(): Module {
  return defineModule({
    name: "universe",
    requires: [one(PathResolverPort), one(UniverseSourcePort)],
    provides: [UniversesPort],
    setup(ctx) {
      const service = new UniverseService({
        resolver: ctx.plug(PathResolverPort),
        source: ctx.plug(UniverseSourcePort),
        events: ctx.events,
      });
      return { provides: [bind(UniversesPort, service)] };
    },
  });
}
