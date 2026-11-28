#!/usr/bin/env node
// A fake `codex exec --json`. See fake-cli.mjs for the script format.
import { runFake } from "./fake-cli.mjs";

const THREAD = "01a00000-0000-4000-8000-00000000fa4e";
const sessionFromArgs = (args) => {
  const resumeAt = args.indexOf("resume");
  return resumeAt >= 0 ? args.find((a, i) => i > resumeAt && /^[0-9a-f-]{36}$/.test(a)) : THREAD;
};
await runFake({
  kind: "codex",
  sessionFromArgs,
  defaultSteps: [
    { emit: { type: "thread.started", thread_id: "$SESSION" } },
    { emit: { type: "turn.started" } },
    {
      emit: {
        type: "item.completed",
        item: { id: "item_0", type: "agent_message", text: "hello from the fake" },
      },
    },
    {
      emit: {
        type: "turn.completed",
        usage: {
          input_tokens: 100,
          cached_input_tokens: 40,
          cache_write_input_tokens: 0,
          output_tokens: 7,
          reasoning_output_tokens: 0,
        },
      },
    },
  ],
});
