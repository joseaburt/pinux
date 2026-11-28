#!/usr/bin/env node
// A fake `claude -p --output-format stream-json`. See fake-cli.mjs for the script format.
import { runFake } from "./fake-cli.mjs";

const sessionFromArgs = (args) => {
  const i = args.findIndex((a) => a === "--session-id" || a === "--resume");
  return i >= 0 ? args[i + 1] : undefined;
};
const block = (text) => [
  {
    emit: {
      type: "stream_event",
      api_message_id: "msg_$N",
      event: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    },
  },
  ...[...text]
    .reduce(
      (chunks, ch, i) =>
        i % 5 === 0 ? [...chunks, ch] : [...chunks.slice(0, -1), chunks.at(-1) + ch],
      [],
    )
    .map((t) => ({
      emit: {
        type: "stream_event",
        api_message_id: "msg_$N",
        event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } },
      },
    })),
];
const TEXT = "hello from the fake";
await runFake({
  kind: "claude",
  sessionFromArgs,
  defaultSteps: [
    {
      emit: {
        type: "system",
        subtype: "init",
        session_id: "$SESSION",
        model: "claude-fake",
        cwd: process.cwd(),
        permissionMode: "default",
        claude_code_version: "2.1.329",
      },
    },
    ...block(TEXT),
    {
      emit: {
        type: "assistant",
        message: {
          id: "msg_$N",
          model: "claude-fake",
          content: [{ type: "text", text: TEXT }],
          usage: { input_tokens: 10, output_tokens: 5 },
        },
      },
    },
    {
      emit: {
        type: "result",
        subtype: "success",
        is_error: false,
        result: TEXT,
        session_id: "$SESSION",
        num_turns: 1,
        // Running total of the whole session, like the real CLI: 10 in / 5 out more per turn.
        modelUsage: {
          "claude-fake": {
            inputTokens: "$N",
            outputTokens: "$N",
            cacheReadInputTokens: 0,
            cacheCreationInputTokens: 0,
          },
        },
      },
    },
  ],
});
