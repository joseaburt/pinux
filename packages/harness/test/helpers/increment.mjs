// Child process used by the concurrency test: increments a shared counter `times` times.
import { createFileStateStore, defineState } from "../../dist/index.js";
import { z } from "zod";

const [home, times] = process.argv.slice(2);
const store = createFileStateStore({ home });
const counter = defineState(1, z.object({ n: z.number() }));
for (let i = 0; i < Number(times); i++) {
  await store.update("counter", counter, (current) => ({ n: (current?.n ?? 0) + 1 }));
}
