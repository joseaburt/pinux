import { z } from "zod";
import { defineModule } from "../../src/module.js";
import { definePlug } from "../../src/plug.js";
import { bind, inPort, one, optional, outPort } from "../../src/ports.js";
import type { StateStore } from "../../src/state.js";

export interface Greeter {
  greet(name: string): string;
}
export interface Shouter {
  shout(text: string): string;
}
export interface Voice {
  say(text: string): string;
}

export const GreeterPort = inPort<Greeter>("demo.Greeter");
export const ShouterPort = inPort<Shouter>("demo.Shouter");
export const VoicePort = outPort<Voice>("demo.Voice");
export const TonePort = outPort<{ tone: string }>("demo.Tone");

export const voicePlug = (name: string, prefix = name): ReturnType<typeof definePlug> =>
  definePlug({ name, provides: [bind(VoicePort, { say: (t) => `${prefix}:${t}` })] });

export type Log = string[];

/** A module that greets through its only Voice plug and records its lifecycle in `log`. */
export function greeterModule(log: Log, extra: Partial<Parameters<typeof defineModule>[0]> = {}) {
  return defineModule({
    name: "greeter",
    requires: [one(VoicePort), optional(TonePort)],
    provides: [GreeterPort],
    setup(ctx) {
      log.push("setup:greeter");
      const voice = ctx.plug(VoicePort);
      return {
        provides: [bind(GreeterPort, { greet: (n: string) => voice.say(`hi ${n}`) })],
        start: () => void log.push("start:greeter"),
        stop: () => void log.push("stop:greeter"),
      };
    },
    ...extra,
  });
}

export function shouterModule(log: Log) {
  return defineModule({
    name: "shouter",
    dependsOn: ["greeter"],
    provides: [ShouterPort],
    setup(ctx) {
      log.push("setup:shouter");
      const greeter = ctx.get(GreeterPort);
      return {
        provides: [bind(ShouterPort, { shout: (t: string) => greeter.greet(t).toUpperCase() })],
        start: () => void log.push("start:shouter"),
        stop: () => void log.push("stop:shouter"),
      };
    },
  });
}

export function memoryStore(): StateStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    read: (key) => Promise.resolve(data.get(key) as never),
    write: (key, _d, value) => Promise.resolve(void data.set(key, value)),
    update: async (key, _d, fn) => {
      const next = await fn(data.get(key) as never);
      data.set(key, next);
      return next;
    },
  };
}

export const counterState = { version: 1, schema: z.object({ n: z.number() }) } as const;
