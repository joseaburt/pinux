import { bind, defineModule, one, optional, type Module } from "@pinux/harness";
import { ConfinementPort } from "./confinement.js";
import { PathResolverPort, UniverseSourcePort, UniversesPort } from "./ports.js";
import { UniverseService } from "./service.js";

/** The Universe module. It needs a `PathResolver` and a `UniverseSource` Plug (`nodeUniverse()` brings both). A `Confinement` Plug is stopped with it. */
export function universeModule(): Module {
  return defineModule({
    name: "universe",
    requires: [one(PathResolverPort), one(UniverseSourcePort), optional(ConfinementPort)],
    provides: [UniversesPort],
    setup(ctx) {
      const service = new UniverseService({
        resolver: ctx.plug(PathResolverPort),
        source: ctx.plug(UniverseSourcePort),
        events: ctx.events,
      });
      const confinement = ctx.optionalPlug(ConfinementPort);
      return {
        provides: [bind(UniversesPort, service)],
        // A Plug that started something (a proxy, a log monitor) would keep the process alive after the harness stopped.
        stop: async () => {
          await confinement?.dispose?.();
        },
      };
    },
  });
}
