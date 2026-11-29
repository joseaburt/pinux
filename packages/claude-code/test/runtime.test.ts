import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentRuntimeContract, FakeCli, type FakeTurn } from "@pinux/testkit";
import { describe, expect, it } from "vitest";
import { buildClaudeArgs, ClaudeStreamNormalizer, createClaudeRuntime } from "../src/index.js";

const init = {
  emit: { type: "system", subtype: "init", session_id: "$SESSION", model: "claude-fake" },
};
const delta = (t: string) => ({
  emit: {
    type: "stream_event",
    event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } },
  },
});
const start = {
  emit: {
    type: "stream_event",
    event: { type: "content_block_start", index: 0, content_block: { type: "text" } },
  },
};
const assistant = (content: unknown[]) => ({
  emit: { type: "assistant", message: { id: "m1", content } },
});
const result = (text: string, isError = false) => ({
  emit: {
    type: "result",
    subtype: "success",
    is_error: isError,
    result: text,
    modelUsage: {
      "claude-fake": {
        inputTokens: 10,
        outputTokens: 5,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    },
  },
});

const scripts = {
  text: (t: string): FakeTurn => ({
    steps: [init, start, delta(t), assistant([{ type: "text", text: t }]), result(t)],
  }),
  tool: (): FakeTurn => ({
    steps: [
      init,
      assistant([{ type: "tool_use", id: "tu_1", name: "Bash", input: { command: "ls" } }]),
      {
        emit: {
          type: "user",
          message: {
            content: [
              { type: "tool_result", tool_use_id: "tu_1", content: "a.txt", is_error: false },
            ],
          },
        },
      },
      assistant([{ type: "text", text: "done" }]),
      result("done"),
    ],
  }),
  limit: (m: string): FakeTurn => ({ steps: [init, result(m, true), { exit: 1 }] }),
  limitMidway: (m: string): FakeTurn => ({
    steps: [
      init,
      start,
      delta("partial"),
      assistant([{ type: "text", text: "partial" }]),
      result(m, true),
      { exit: 1 },
    ],
  }),
  authError: (): FakeTurn => ({
    steps: [result("Not logged in · Please run /login", true), { exit: 1 }],
  }),
  crash: (): FakeTurn => ({ steps: [init, start, delta("par"), { die: "SIGKILL" }] }),
  hang: (): FakeTurn => ({ steps: [init, { waitForSignal: true }] }),
};

agentRuntimeContract("claude-code", async () => {
  const cli = await FakeCli.create("claude");
  return {
    runtime: createClaudeRuntime({ bin: cli.bin }),
    cli,
    cwd: await mkdtemp(join(tmpdir(), "pinux-claude-cwd-")),
    scripts,
    resumes: (args, id) => args.includes("--resume") && args.includes(id),
    limitSample: {
      message: "You've hit your limit · resets 3:30pm (Europe/Madrid)",
      resetsAtHour: 15,
      resetsAtMinute: 30,
    },
    configEnvVar: "CLAUDE_CONFIG_DIR",
  };
});

describe("claude command line", () => {
  const base = { env: {}, cwd: "/w", prompt: "SECRET PROMPT", sessionId: "S1", started: false };

  it("starts a session with --session-id and resumes it with --resume", () => {
    expect(buildClaudeArgs(base)).toEqual(expect.arrayContaining(["--session-id", "S1"]));
    expect(buildClaudeArgs({ ...base, started: true })).toEqual(
      expect.arrayContaining(["--resume", "S1"]),
    );
    expect(buildClaudeArgs({ ...base, started: true })).not.toContain("--session-id");
  });

  it("never puts the prompt in the arguments and never lets the CLI wait for a permission answer", () => {
    const args = buildClaudeArgs({
      ...base,
      model: "haiku",
      effort: "low",
      permissionMode: "plan",
      systemPrompt: "be brief",
    });
    expect(args.join(" ")).not.toContain("SECRET PROMPT");
    expect(args).toEqual(
      expect.arrayContaining([
        "--permission-prompts",
        "none",
        "--model",
        "haiku",
        "--effort",
        "low",
        "--permission-mode",
        "plan",
        "--append-system-prompt",
        "be brief",
      ]),
    );
  });

  it("sets the system prompt only on the first turn", () => {
    expect(buildClaudeArgs({ ...base, started: true, systemPrompt: "be brief" })).not.toContain(
      "--append-system-prompt",
    );
  });

  it("omits the session flag when there is no session id", () => {
    expect(buildClaudeArgs({ ...base, sessionId: null })).not.toContain("--session-id");
  });
});

describe("claude stream normalizer", () => {
  it("ignores broken lines, unknown types and subagent steps", () => {
    const n = new ClaudeStreamNormalizer();
    expect(n.push("{not json")).toEqual([]);
    expect(n.push("[]")).toEqual([]);
    expect(n.push(JSON.stringify({ type: "rate_limit_event" }))).toEqual([]);
    expect(
      n.push(
        JSON.stringify({
          type: "assistant",
          parent_tool_use_id: "x",
          message: { content: [{ type: "text", text: "inner" }] },
        }),
      ),
    ).toEqual([]);
  });

  it("only streams text blocks, not thinking", () => {
    const n = new ClaudeStreamNormalizer();
    n.push(JSON.stringify({ type: "stream_event", event: { type: "message_start" } }));
    n.push(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_start", index: 0, content_block: { type: "thinking" } },
      }),
    );
    n.push(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_start", index: 1, content_block: { type: "text" } },
      }),
    );
    const think = n.push(
      JSON.stringify({
        type: "stream_event",
        event: {
          type: "content_block_delta",
          index: 0,
          delta: { type: "thinking_delta", text: "x" },
        },
      }),
    );
    const text = n.push(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "hi" } },
      }),
    );
    expect([think, text]).toEqual([[], [{ type: "text.delta", text: "hi" }]]);
  });

  it("reports usage as the session total and a failed result with its reason", () => {
    const n = new ClaudeStreamNormalizer();
    const events = n.push(
      JSON.stringify({
        type: "result",
        subtype: "error_during_execution",
        is_error: true,
        errors: ["boom", 3],
        modelUsage: {
          m: {
            inputTokens: 1,
            outputTokens: 2,
            cacheReadInputTokens: 3,
            cacheCreationInputTokens: 4,
          },
          bad: 7,
        },
      }),
    );
    expect(events).toEqual([
      {
        type: "usage",
        cumulative: true,
        perModel: { m: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } },
      },
      { type: "failure", message: "boom" },
    ]);
    expect(n.result).toEqual({ ok: false, text: "" });
  });

  it("falls back to the terminal reason, the subtype or a generic text", () => {
    const reason = (line: object): string => {
      const out = new ClaudeStreamNormalizer().push(
        JSON.stringify({ type: "result", is_error: true, ...line }),
      );
      return (out.find((e) => e.type === "failure") as { message: string }).message;
    };
    expect(reason({ terminal_reason: "aborted_streaming" })).toBe("aborted_streaming");
    expect(reason({ subtype: "error_max_turns" })).toBe("error_max_turns");
    expect(reason({})).toBe("unknown error");
  });

  it("truncates a huge tool output", () => {
    const n = new ClaudeStreamNormalizer();
    n.push(
      JSON.stringify({
        type: "assistant",
        message: { content: [{ type: "tool_use", id: "t", name: "Read", input: {} }] },
      }),
    );
    const [done] = n.push(
      JSON.stringify({
        type: "user",
        message: {
          content: [
            {
              type: "tool_result",
              tool_use_id: "t",
              content: [{ type: "text", text: "x".repeat(50_000) }],
            },
          ],
        },
      }),
    );
    expect(done?.type === "tool.completed" ? done.output.length : 0).toBe(20_000);
  });
});

describe("claude runtime without the CLI", () => {
  it("says so instead of throwing when `claude` cannot be found", async () => {
    const runtime = createClaudeRuntime({ bin: "/definitely/not/claude" });
    const events = [];
    for await (const e of runtime.runTurn({
      env: {},
      cwd: "/",
      prompt: "x",
      sessionId: "s",
      started: false,
    }))
      events.push(e);
    expect(events.map((e) => e.type)).toEqual(["failure", "done"]);
  });

  it("classifies messages seen in real use", () => {
    const runtime = createClaudeRuntime();
    const kind = (said: string): string =>
      runtime.classify({ said, exitCode: 1, signal: null }).kind;
    expect(kind("You've hit your 5-hour limit · resets 5:10am (Europe/Madrid)")).toBe(
      "quota-limit",
    );
    expect(kind("Your payment is past due")).toBe("quota-account");
    expect(kind("API Error: 529 overloaded_error")).toBe("transient");
    expect(kind("Invalid API key")).toBe("auth");
    expect(kind("")).toBe("unknown");
  });
});

describe("claude inside a universe", () => {
  const boundary = {
    confinement: {
      id: "x",
      available: () => Promise.resolve({ available: true as const }),
      wrap: () => Promise.reject(new Error("not used")),
    },
    universe: {
      root: "/w",
      level: "read-write" as const,
      zones: [],
      allowedDomains: [],
      protectedPaths: [],
    },
    needs: { read: [], write: [] },
  };
  const base = { env: {}, cwd: "/w", prompt: "p", sessionId: "S1", started: false };

  it("turns its own sandbox off, because two sandboxes cannot nest", () => {
    const args = buildClaudeArgs({ ...base, boundary });
    const at = args.indexOf("--settings");
    expect(JSON.parse(args[at + 1] ?? "{}")).toEqual({ sandbox: { enabled: false } });
    expect(buildClaudeArgs(base)).not.toContain("--settings");
  });

  it("needs its account folder, its identity file, a private temporary folder and the API and sign-in domains", async () => {
    const runtime = createClaudeRuntime({ home: "/home/ana", bin: "/nonexistent/claude" });
    const needs = await runtime.boundary({ configDir: "/home/ana/.claude-work", env: {} });
    expect(needs.domains).toEqual(["api.anthropic.com", "claude.ai", "platform.claude.com"]);
    expect(needs.needs.write).toEqual(
      expect.arrayContaining([
        "/home/ana/.claude-work",
        "/home/ana/.claude-work/.claude.json",
        "/home/ana/.claude-work/pinux-tmp",
      ]),
    );
    expect(needs.readOnly).toBe(false);
  });

  it("keeps the identity file of the default account next to the home folder", async () => {
    const runtime = createClaudeRuntime({ home: "/home/ana", bin: "/nonexistent/claude" });
    const needs = await runtime.boundary({ configDir: "/home/ana/.claude", env: {} });
    expect(needs.needs.write).toContain("/home/ana/.claude.json");
  });
});
