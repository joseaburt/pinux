#!/usr/bin/env node
// A fake `codex exec --json`. See fake-cli.mjs for the script format.
import { appendFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { runFake } from "./fake-cli.mjs";

const THREAD = "01a00000-0000-4000-8000-00000000fa4e";
const sessionFromArgs = (args) => {
  const resumeAt = args.indexOf("resume");
  return resumeAt >= 0 ? args.find((a, i) => i > resumeAt && /^[0-9a-f-]{36}$/.test(a)) : THREAD;
};
// `sessions/YYYY/MM/DD/rollout-<stamp>-<id>.jsonl` inside CODEX_HOME, as the real CLI does.
const findRollout = (home, id) => {
  const walk = (dir) =>
    existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory()
            ? walk(join(dir, e.name))
            : e.name.endsWith(`${id}.jsonl`)
              ? [join(dir, e.name)]
              : [],
        )
      : [];
  return walk(join(home, "sessions"))[0];
};
const persist = ({ args, session, prompt }) => {
  const home = process.env.CODEX_HOME;
  if (!home || !session || !existsSync(home)) return null;
  let file = findRollout(home, session);
  if (args.includes("resume") && !file) {
    return [
      { emit: { type: "error", message: `No saved session found with ID ${session}` } },
      {
        emit: {
          type: "turn.failed",
          error: { message: `No saved session found with ID ${session}` },
        },
      },
      { exit: 1 },
    ];
  }
  if (!file) {
    const now = new Date();
    const dir = join(
      home,
      "sessions",
      String(now.getUTCFullYear()),
      String(now.getUTCMonth() + 1).padStart(2, "0"),
      String(now.getUTCDate()).padStart(2, "0"),
    );
    mkdirSync(dir, { recursive: true });
    file = join(
      dir,
      `rollout-${now.toISOString().slice(0, 19).replace(/:/g, "-")}-${session}.jsonl`,
    );
    appendFileSync(
      file,
      `${JSON.stringify({ type: "session_meta", payload: { id: session, session_id: session, cwd: process.cwd() } })}\n`,
    );
  }
  appendFileSync(file, `${JSON.stringify({ type: "event_msg", text: prompt })}\n`);
  return null;
};
await runFake({
  kind: "codex",
  sessionFromArgs,
  persist,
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
