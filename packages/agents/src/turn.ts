import type { Turn } from "./ports.js";
import type { AgentEvent, TurnResult } from "./types.js";

/**
 * A turn that starts running at once and keeps every event, so it can be iterated (even after it ended, even twice)
 * or just awaited through `result`. `result` never rejects: a failure is a result with `ok: false`.
 */
export class TurnStream implements Turn {
  readonly result: Promise<TurnResult>;
  readonly #events: AgentEvent[] = [];
  readonly #waiting = new Set<() => void>();
  #ended = false;

  constructor(run: (emit: (event: AgentEvent) => void) => Promise<TurnResult>) {
    this.result = run((event) => {
      this.#events.push(event);
      this.#wake();
    }).finally(() => {
      this.#ended = true;
      this.#wake();
    });
  }

  #wake(): void {
    for (const wake of this.#waiting) wake();
    this.#waiting.clear();
  }

  [Symbol.asyncIterator](): AsyncIterator<AgentEvent> {
    let index = 0;
    return {
      next: async (): Promise<IteratorResult<AgentEvent>> => {
        for (;;) {
          const event = this.#events[index];
          if (event !== undefined) {
            index += 1;
            return { value: event, done: false };
          }
          if (this.#ended) return { value: undefined, done: true };
          await new Promise<void>((resolve) => this.#waiting.add(resolve));
        }
      },
    };
  }
}
