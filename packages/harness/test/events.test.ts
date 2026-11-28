import { describe, expect, it } from "vitest";
import { createEventBus, type HarnessEvent } from "../src/events.js";

declare module "../src/events.js" {
  interface EventMap {
    "demo.thing.happened": { id: number; note?: string };
    "demo.other": { ok: boolean };
    "other.thing": Record<string, never>;
  }
}

describe("event bus", () => {
  it("delivers typed payloads to the subscribers of one event", () => {
    const bus = createEventBus();
    const seen: number[] = [];
    bus.on("demo.thing.happened", (payload) => seen.push(payload.id));
    bus.emit("demo.thing.happened", { id: 1 });
    bus.emit("demo.other", { ok: true });
    expect(seen).toEqual([1]);
  });

  it("supports namespace and catch-all patterns", () => {
    const bus = createEventBus();
    const ns: string[] = [];
    const all: string[] = [];
    bus.onAny("demo.*", (e) => ns.push(e.name));
    bus.onAny("*", (e) => all.push(e.name));
    bus.emit("demo.thing.happened", { id: 1 });
    bus.emit("other.thing", {});
    expect(ns).toEqual(["demo.thing.happened"]);
    expect(all).toEqual(["demo.thing.happened", "other.thing"]);
  });

  it("unsubscribes with the returned function and with off", () => {
    const bus = createEventBus();
    let count = 0;
    const handler = (): void => {
      count++;
    };
    const unsubscribe = bus.on("demo.other", handler);
    bus.emit("demo.other", { ok: true });
    unsubscribe();
    bus.emit("demo.other", { ok: true });
    bus.on("demo.other", handler);
    bus.off("demo.other", handler);
    bus.off("demo.other", handler);
    bus.emit("demo.other", { ok: true });
    expect(count).toBe(1);
  });

  it("masks secrets in payloads and stamps the event time", () => {
    const bus = createEventBus();
    const seen: HarnessEvent[] = [];
    bus.onAny("*", (e) => seen.push(e));
    bus.emit("demo.thing.happened", {
      id: 1,
      note: "ANTHROPIC_API_KEY=sk-ant-abcdefghijklmnopqrstuvwxyz",
    });
    expect(JSON.stringify(seen[0]?.payload)).not.toContain("sk-ant");
    expect(Date.parse(seen[0]?.at ?? "")).not.toBeNaN();
  });

  it("never lets a handler break the emitter, even an async one", async () => {
    const errors: unknown[] = [];
    const bus = createEventBus({ onHandlerError: (e) => errors.push(e) });
    const after: number[] = [];
    bus.on("demo.other", () => {
      throw new Error("sync");
    });
    bus.onAny("demo.*", async () => {
      await Promise.resolve();
      throw new Error("async");
    });
    bus.on("demo.other", () => after.push(1));
    bus.emit("demo.other", { ok: true });
    await new Promise((r) => setTimeout(r, 5));
    expect(after).toEqual([1]);
    expect(errors.map((e) => (e as Error).message).sort()).toEqual(["async", "sync"]);
  });

  it("warns through Node when no error hook is given", () => {
    const bus = createEventBus();
    const warnings: string[] = [];
    const original = process.emitWarning.bind(process);
    process.emitWarning = ((w: string) => warnings.push(w));
    try {
      bus.on("demo.other", () => {
        throw new Error("plain string");
      });
      bus.emit("demo.other", { ok: true });
    } finally {
      process.emitWarning = original;
    }
    expect(warnings).toEqual(['Event handler for "demo.other" failed: plain string']);
  });

  it("streams events as an async iterator and stops on break", async () => {
    const bus = createEventBus();
    const stream = bus.stream("demo.*");
    bus.emit("demo.thing.happened", { id: 1 });
    queueMicrotask(() => bus.emit("demo.other", { ok: true }));
    const names: string[] = [];
    for await (const event of stream) {
      names.push(event.name);
      if (names.length === 2) break;
    }
    expect(names).toEqual(["demo.thing.happened", "demo.other"]);
    bus.emit("demo.other", { ok: false });
    expect(await stream.next()).toEqual({ value: undefined, done: true });
  });

  it("ends a stream when its signal aborts, also when already aborted", async () => {
    const bus = createEventBus();
    const controller = new AbortController();
    const stream = bus.stream("*", { signal: controller.signal });
    const pending = stream.next();
    controller.abort();
    expect(await pending).toEqual({ value: undefined, done: true });
    const aborted = bus.stream("*", { signal: AbortSignal.abort() });
    expect(await aborted.next()).toEqual({ value: undefined, done: true });
    expect(aborted[Symbol.asyncIterator]()).toBe(aborted);
  });
});
