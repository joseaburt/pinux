import { maskDeep } from "./secrets.js";

/**
 * Registry of event names and payloads. Packages add their own events by augmenting it:
 *
 * ```ts
 * declare module "@pinux/harness" {
 *   interface EventMap { "accounts.cooldown.started": { account: string; until: string } }
 * }
 * ```
 */
export interface EventMap {
  "harness.started": { modules: string[] };
  "harness.stopped": Record<string, never>;
  "harness.module.started": { module: string };
  "harness.module.stopped": { module: string };
}

/** The name of an event. */
export type EventName = Extract<keyof EventMap, string>;

/** Any event of the harness, with its name, payload and time. */
export type HarnessEvent = {
  [K in EventName]: { readonly name: K; readonly payload: EventMap[K]; readonly at: string };
}[EventName];

/** Call it to stop listening. */
export type Unsubscribe = () => void;

/** Typed events. `harness.events` is one. */
export interface EventBus {
  /** Subscribes to one event. Handlers run synchronously, in subscription order. */
  on<K extends EventName>(
    name: K,
    handler: (payload: EventMap[K], event: HarnessEvent) => void,
  ): Unsubscribe;
  off<K extends EventName>(
    name: K,
    handler: (payload: EventMap[K], event: HarnessEvent) => void,
  ): void;
  /** Subscribes with a pattern: `*` (everything) or `namespace.*` (e.g. `accounts.*`). */
  onAny(pattern: string, handler: (event: HarnessEvent) => void): Unsubscribe;
  /** Async iterator over events matching a pattern. Ends when `signal` aborts or the loop breaks. */
  stream(pattern?: string, options?: { signal?: AbortSignal }): AsyncIterableIterator<HarnessEvent>;
  /** Emits an event. Strings in the payload are masked for secrets. */
  emit<K extends EventName>(name: K, payload: EventMap[K]): void;
}

type AnyHandler = (event: HarnessEvent) => unknown;

function compile(pattern: string): (name: string) => boolean {
  if (pattern === "*") return () => true;
  if (pattern.endsWith(".*")) {
    const prefix = pattern.slice(0, -1);
    return (name) => name.startsWith(prefix);
  }
  return (name) => name === pattern;
}

/** Options of the event bus. */
export interface EventBusOptions {
  /** Called when a handler throws or rejects. Default: a Node warning. A handler never breaks the emitter. */
  onHandlerError?: (error: unknown, event: HarnessEvent) => void;
}

/** Creates an event bus. The harness makes its own; use this one in tests or on its own. */
export function createEventBus(options: EventBusOptions = {}): EventBus {
  const subscribers = new Set<{ match: (name: string) => boolean; handler: AnyHandler }>();
  const byExact = new Map<string, Map<unknown, Unsubscribe>>();
  const reportError =
    options.onHandlerError ??
    ((error: unknown, event: HarnessEvent) => {
      const reason = error instanceof Error ? error.message : String(error);
      process.emitWarning(`Event handler for "${event.name}" failed: ${reason}`);
    });

  const subscribe = (pattern: string, handler: AnyHandler): Unsubscribe => {
    const entry = { match: compile(pattern), handler };
    subscribers.add(entry);
    return () => {
      subscribers.delete(entry);
    };
  };

  const safeCall = (handler: AnyHandler, event: HarnessEvent): void => {
    try {
      const result = handler(event);
      if (result instanceof Promise) {
        result.catch((error: unknown) => {
          reportError(error, event);
        });
      }
    } catch (error) {
      reportError(error, event);
    }
  };

  return {
    on(name, handler) {
      const wrapped: AnyHandler = (event) => {
        (handler as (p: unknown, e: HarnessEvent) => void)(event.payload, event);
      };
      const unsubscribe = subscribe(name, wrapped);
      const handlers = byExact.get(name) ?? new Map<unknown, Unsubscribe>();
      handlers.set(handler, unsubscribe);
      byExact.set(name, handlers);
      return () => {
        unsubscribe();
        handlers.delete(handler);
      };
    },
    off(name, handler) {
      byExact.get(name)?.get(handler)?.();
      byExact.get(name)?.delete(handler);
    },
    onAny: subscribe,
    emit(name, payload) {
      const event = {
        name,
        payload: maskDeep(payload),
        at: new Date().toISOString(),
      } as HarnessEvent;
      for (const entry of [...subscribers]) if (entry.match(name)) safeCall(entry.handler, event);
    },
    stream(pattern = "*", streamOptions = {}) {
      const queue: HarnessEvent[] = [];
      let wake: (() => void) | undefined;
      let done = false;
      const finish = (): void => {
        done = true;
        unsubscribe();
        wake?.();
      };
      const unsubscribe = subscribe(pattern, (event) => {
        queue.push(event);
        wake?.();
      });
      streamOptions.signal?.addEventListener("abort", finish, { once: true });
      if (streamOptions.signal?.aborted) finish();
      return {
        [Symbol.asyncIterator]() {
          return this;
        },
        async next(): Promise<IteratorResult<HarnessEvent>> {
          for (;;) {
            const event = queue.shift();
            if (event !== undefined) return { value: event, done: false };
            if (done) return { value: undefined, done: true };
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
            wake = undefined;
          }
        },
        return(): Promise<IteratorResult<HarnessEvent>> {
          finish();
          return Promise.resolve({ value: undefined, done: true });
        },
      };
    },
  };
}
