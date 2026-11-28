import { describe, expect, it } from "vitest";
import { isHarnessError, type HarnessError } from "../src/errors.js";
import type { HarnessEvent } from "../src/events.js";
import { Harness } from "../src/harness.js";
import { defineModule } from "../src/module.js";
import { definePlug } from "../src/plug.js";
import { any, bind, inPort, many, one, optional, outPort } from "../src/ports.js";
import { StateStorePort } from "../src/state.js";
import {
  GreeterPort,
  ShouterPort,
  TonePort,
  VoicePort,
  greeterModule,
  memoryStore,
  shouterModule,
  voicePlug,
} from "./helpers/fixtures.js";

const home = "/tmp/pinux-never-written";
const create = (options: Parameters<typeof Harness.create>[0]): Promise<Harness> =>
  Harness.create({ home, ...options });

async function failure(promise: Promise<unknown>): Promise<HarnessError> {
  try {
    await promise;
  } catch (error) {
    if (isHarnessError(error)) return error;
    throw error;
  }
  throw new Error("expected the promise to reject");
}

describe("Harness: wiring", () => {
  it("resolves an in Port through the Plug the module needs", async () => {
    const harness = await create({ modules: [greeterModule([])], plugs: [voicePlug("en", "EN")] });
    expect(harness.get(GreeterPort).greet("Ada")).toBe("EN:hi Ada");
    await harness.stop();
  });

  it("lets a module use the in Ports of the modules it depends on", async () => {
    const log: string[] = [];
    const harness = await create({
      modules: [shouterModule(log), greeterModule(log)],
      plugs: [voicePlug("en")],
    });
    expect(harness.get(ShouterPort).shout("ada")).toBe("EN:HI ADA");
    await harness.stop();
  });

  it("exposes the harness home", async () => {
    const harness = await create({ modules: [], plugs: [] });
    expect(harness.home).toBe(home);
  });

  it("uses a Plug as the state store when one provides the StateStore Port", async () => {
    const store = memoryStore();
    let seen: unknown;
    const module = defineModule({
      name: "needs-state",
      provides: [],
      setup: (ctx) => {
        seen = ctx.state;
        return { provides: [] };
      },
    });
    await create({
      modules: [module],
      plugs: [definePlug({ name: "memory", provides: [bind(StateStorePort, store)] })],
    });
    expect(seen).toBe(store);
  });
});

describe("Harness: validation before anything runs", () => {
  it("names the missing Plug and says how to add it", async () => {
    const log: string[] = [];
    const error = await failure(create({ modules: [greeterModule(log)], plugs: [] }));
    expect(error.code).toBe("MISSING_PLUG");
    expect(error.message).toBe(
      'Module "greeter" needs a plug for port "demo.Voice". Add one to Harness.create({ plugs: [...] }).',
    );
    expect(log).toEqual([]);
  });

  it("reports every missing Plug at once", async () => {
    const second = defineModule({
      name: "second",
      requires: [one(TonePort)],
      provides: [],
      setup: () => ({ provides: [] }),
    });
    const error = await failure(create({ modules: [greeterModule([]), second], plugs: [] }));
    expect(error.code).toBe("MISSING_PLUG");
    expect(error.message.split("\n")).toHaveLength(2);
  });

  it("rejects two Plugs for a port that takes exactly one", async () => {
    const error = await failure(
      create({ modules: [greeterModule([])], plugs: [voicePlug("en"), voicePlug("es")] }),
    );
    expect(error.code).toBe("AMBIGUOUS_PLUG");
    expect(error.message).toContain('"en", "es"');
  });

  it("accepts several Plugs for a `many` port and lists them by Plug name", async () => {
    let names: string[] = [];
    const module = defineModule({
      name: "multi",
      requires: [many(VoicePort)],
      provides: [],
      setup: (ctx) => {
        names = ctx.plugs(VoicePort).map((p) => p.plug);
        return { provides: [] };
      },
    });
    await create({ modules: [module], plugs: [voicePlug("en"), voicePlug("es")] });
    expect(names).toEqual(["en", "es"]);
  });

  it("accepts zero, one or several Plugs for an `any` port, and rejects several for an `optional` one", async () => {
    const counts: number[] = [];
    const reader = (requirement: ReturnType<typeof any>, name: string) =>
      defineModule({
        name,
        requires: [requirement],
        provides: [],
        setup: (ctx) => {
          counts.push(ctx.plugs(VoicePort).length);
          return { provides: [] };
        },
      });
    await create({ modules: [reader(any(VoicePort), "a")], plugs: [] });
    await create({
      modules: [reader(any(VoicePort), "b")],
      plugs: [voicePlug("en"), voicePlug("es")],
    });
    expect(counts).toEqual([0, 2]);
    const error = await failure(
      create({
        modules: [reader(optional(VoicePort), "c")],
        plugs: [voicePlug("en"), voicePlug("es")],
      }),
    );
    expect(error.code).toBe("AMBIGUOUS_PLUG");
  });

  it("detects a dependency cycle and prints it", async () => {
    const a = defineModule({
      name: "a",
      dependsOn: ["b"],
      provides: [],
      setup: () => ({ provides: [] }),
    });
    const b = defineModule({
      name: "b",
      dependsOn: ["a"],
      provides: [],
      setup: () => ({ provides: [] }),
    });
    const error = await failure(create({ modules: [a, b] }));
    expect(error.code).toBe("MODULE_CYCLE");
    expect(error.message).toContain("a → b → a");
  });

  it("rejects a dependency on a module that was not added", async () => {
    const error = await failure(create({ modules: [shouterModule([])], plugs: [] }));
    expect(error.code).toBe("MISSING_MODULE");
    expect(error.message).toContain('"greeter"');
  });

  it("rejects duplicate modules, duplicate Plugs and a port offered twice", async () => {
    const g = greeterModule([]);
    expect((await failure(create({ modules: [g, g], plugs: [voicePlug("en")] }))).code).toBe(
      "DUPLICATE_MODULE",
    );
    expect(
      (await failure(create({ modules: [g], plugs: [voicePlug("en"), voicePlug("en")] }))).code,
    ).toBe("DUPLICATE_PLUG");
    const twin = defineModule({ ...g, name: "twin" });
    expect((await failure(create({ modules: [g, twin], plugs: [voicePlug("en")] }))).code).toBe(
      "DUPLICATE_PORT",
    );
  });

  it("rejects a module that does not return exactly the ports it declares", async () => {
    const bad = defineModule({
      name: "bad",
      provides: [GreeterPort],
      setup: () => ({ provides: [bind(ShouterPort, { shout: (t: string) => t })] }),
    });
    const error = await failure(create({ modules: [bad] }));
    expect(error.code).toBe("INVALID_MODULE");
    expect(error.message).toContain("Missing: demo.Greeter");
    expect(error.message).toContain("Undeclared: demo.Shouter");
  });
});

describe("Harness: module isolation", () => {
  it("forbids using a port of a module that is not in dependsOn", async () => {
    const log: string[] = [];
    const rude = defineModule({
      name: "rude",
      provides: [],
      setup: (ctx) => ({ provides: [bind(GreeterPort, ctx.get(GreeterPort))].slice(0, 0) }),
    });
    const error = await failure(
      create({ modules: [greeterModule(log), rude], plugs: [voicePlug("en")] }),
    );
    expect(error.code).toBe("UNKNOWN_PORT");
    expect(error.message).toContain("dependsOn");
  });

  it("forbids using an out port that was not declared in requires", async () => {
    const sneaky = defineModule({
      name: "sneaky",
      provides: [],
      setup: (ctx) => ({ provides: (ctx.plug(VoicePort), []) }),
    });
    const error = await failure(create({ modules: [sneaky], plugs: [voicePlug("en")] }));
    expect(error.code).toBe("UNKNOWN_PORT");
    expect(error.message).toContain('"requires"');
  });

  it("returns undefined for an optional Plug that is absent", async () => {
    let tone: unknown = "unset";
    const module = defineModule({
      name: "opt",
      requires: [{ port: TonePort, cardinality: "optional" }],
      provides: [],
      setup: (ctx) => {
        tone = ctx.optionalPlug(TonePort);
        return { provides: [] };
      },
    });
    await create({ modules: [module] });
    expect(tone).toBeUndefined();
  });

  it("fails clearly when a `one` plug is read while none is bound", async () => {
    const odd = defineModule({
      name: "odd",
      requires: [{ port: TonePort, cardinality: "optional" }],
      provides: [],
      setup: (ctx) => ({ provides: (ctx.plug(TonePort), []) }),
    });
    expect((await failure(create({ modules: [odd] }))).code).toBe("MISSING_PLUG");
  });

  it("get() of a port nobody offers explains what to add", async () => {
    const harness = await create({ modules: [] });
    const error = (() => {
      try {
        harness.get(inPort("nobody.Offers"));
      } catch (e) {
        return e as HarnessError;
      }
      throw new Error("expected throw");
    })();
    expect(error.code).toBe("UNKNOWN_PORT");
  });
});

describe("Harness: lifecycle", () => {
  it("sets up and starts in dependency order and stops in reverse", async () => {
    const log: string[] = [];
    const harness = await create({
      modules: [shouterModule(log), greeterModule(log)],
      plugs: [voicePlug("en")],
    });
    await harness.stop();
    expect(log).toEqual([
      "setup:greeter",
      "setup:shouter",
      "start:greeter",
      "start:shouter",
      "stop:shouter",
      "stop:greeter",
    ]);
  });

  it("supports modules without start or stop", async () => {
    const quiet = defineModule({ name: "quiet", provides: [], setup: () => ({ provides: [] }) });
    const harness = await create({ modules: [quiet] });
    await expect(harness.stop()).resolves.toBeUndefined();
  });

  it("emits lifecycle events", async () => {
    const seen: string[] = [];
    const quiet = defineModule({ name: "quiet", provides: [], setup: () => ({ provides: [] }) });
    const stream = (e: HarnessEvent): void =>
      void seen.push(`${e.name}${"module" in e.payload ? `:${e.payload.module}` : ""}`);
    const harness = await Harness.create({ home, modules: [quiet], plugs: [] });
    harness.events.onAny("harness.*", stream);
    await harness.stop();
    expect(seen).toEqual(["harness.module.stopped:quiet", "harness.stopped"]);
  });

  it("stop is idempotent and blocks further use", async () => {
    const harness = await create({ modules: [greeterModule([])], plugs: [voicePlug("en")] });
    await harness.stop();
    await harness.stop();
    expect(() => harness.get(GreeterPort)).toThrow(/stopped/);
  });

  it("stops what already started when a later module fails to start", async () => {
    const log: string[] = [];
    const boom = defineModule({
      name: "boom",
      dependsOn: ["greeter"],
      provides: [],
      setup: () => ({ provides: [], start: () => Promise.reject(new Error("no port")) }),
    });
    const error = await failure(
      create({ modules: [greeterModule(log), boom], plugs: [voicePlug("en")] }),
    );
    expect(error.code).toBe("MODULE_START_FAILED");
    expect(error.message).toContain("no port");
    expect(log.at(-1)).toBe("stop:greeter");
  });

  it("propagates a failing setup", async () => {
    const bad = defineModule({
      name: "bad",
      provides: [],
      setup: () => Promise.reject(new Error("setup broke")),
    });
    await expect(create({ modules: [bad] })).rejects.toThrow("setup broke");
  });

  it("keeps stopping when one module fails to stop and reports all failures", async () => {
    const log: string[] = [];
    const flaky = defineModule({
      name: "flaky",
      dependsOn: ["greeter"],
      provides: [],
      setup: () => ({ provides: [], stop: () => Promise.reject(new Error("stuck")) }),
    });
    const harness = await create({
      modules: [greeterModule(log), flaky],
      plugs: [voicePlug("en")],
    });
    const error = await failure(harness.stop());
    expect(error.code).toBe("MODULE_STOP_FAILED");
    expect(error.message).toContain('"flaky": stuck');
    expect(log).toContain("stop:greeter");
  });

  it("can use a not-yet-defined port name only through the declared token", () => {
    expect(outPort("x.Y")).toEqual({ name: "x.Y", direction: "out" });
    expect(inPort("x.Y")).toEqual({ name: "x.Y", direction: "in" });
  });
});
