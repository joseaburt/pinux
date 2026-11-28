import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentRuntimeContract, FakeCli, type FakeTurn } from "@pinux/testkit";
import { describe, expect, it } from "vitest";
import {
  buildCodexArgs,
  CodexStreamNormalizer,
  codexSandbox,
  createCodexRuntime,
  isCodexAuthMessage,
} from "../src/index.js";

const thread = { emit: { type: "thread.started", thread_id: "$SESSION" } };
const message = (text: string) => ({
  emit: { type: "item.completed", item: { id: "i", type: "agent_message", text } },
});
const completed = {
  emit: {
    type: "turn.completed",
    usage: {
      input_tokens: 100,
      cached_input_tokens: 40,
      cache_write_input_tokens: 0,
      output_tokens: 7,
    },
  },
};
const failed = (m: string) => [
  { emit: { type: "error", message: m } },
  { emit: { type: "turn.failed", error: { message: m } } },
  { exit: 1 },
];

const scripts = {
  text: (t: string): FakeTurn => ({ steps: [thread, message(t), completed] }),
  tool: (): FakeTurn => ({
    steps: [
      thread,
      {
        emit: {
          type: "item.started",
          item: { id: "c1", type: "command_execution", command: "ls" },
        },
      },
      {
        emit: {
          type: "item.completed",
          item: {
            id: "c1",
            type: "command_execution",
            command: "ls",
            aggregated_output: "a.txt",
            exit_code: 0,
          },
        },
      },
      message("done"),
      completed,
    ],
  }),
  limit: (m: string): FakeTurn => ({ steps: [thread, ...failed(m)] }),
  limitMidway: (m: string): FakeTurn => ({ steps: [thread, message("partial"), ...failed(m)] }),
  authError: (): FakeTurn => ({
    steps: [thread, ...failed("Not logged in. Please run `codex login`.")],
  }),
  crash: (): FakeTurn => ({ steps: [thread, message("par"), { die: "SIGKILL" }] }),
  hang: (): FakeTurn => ({ steps: [thread, { waitForSignal: true }] }),
};

agentRuntimeContract("codex", async () => {
  const cli = await FakeCli.create("codex");
  return {
    runtime: createCodexRuntime({ bin: cli.bin }),
    cli,
    cwd: await mkdtemp(join(tmpdir(), "pinux-codex-cwd-")),
    scripts,
    resumes: (args, id) => args.includes("resume") && args.includes(id),
    limitSample: {
      message:
        "You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at 1:27 PM.",
      resetsAtHour: 13,
      resetsAtMinute: 27,
    },
    configEnvVar: "CODEX_HOME",
  };
});

describe("codex command line", () => {
  const base = { env: {}, cwd: "/w", prompt: "SECRET PROMPT", sessionId: null, started: false };

  it("starts with exec, a read-only sandbox by default, and the prompt through stdin", () => {
    const args = buildCodexArgs(base);
    expect(args).toEqual(["exec", "--json", "--skip-git-repo-check", "-s", "read-only", "-"]);
    expect(args.join(" ")).not.toContain("SECRET PROMPT");
  });

  it("resumes with `exec resume <id>` and passes the sandbox as configuration", () => {
    expect(
      buildCodexArgs({
        ...base,
        sessionId: "T1",
        started: true,
        permissionMode: "acceptEdits",
        model: "gpt-x",
        effort: "low",
      }),
    ).toEqual([
      "exec",
      "resume",
      "--json",
      "--skip-git-repo-check",
      "-m",
      "gpt-x",
      "-c",
      'model_reasoning_effort="low"',
      "-c",
      'sandbox_mode="workspace-write"',
      "T1",
      "-",
    ]);
  });

  it("maps permission modes to the most restrictive equivalent sandbox", () => {
    expect(
      [undefined, "plan", "acceptEdits", "bypassPermissions"].map((m) => codexSandbox(m as never)),
    ).toEqual(["read-only", "read-only", "workspace-write", "danger-full-access"]);
  });
});

describe("codex stream normalizer", () => {
  it("reads the thread, messages, commands and the tokens of the turn", () => {
    const n = new CodexStreamNormalizer("gpt-x");
    expect(n.push(JSON.stringify({ type: "thread.started", thread_id: "T" }))).toEqual([
      { type: "session", sessionId: "T" },
    ]);
    expect(
      n.push(JSON.stringify({ type: "item.started", item: { id: "m", type: "agent_message" } })),
    ).toEqual([]);
    expect(
      n.push(
        JSON.stringify({
          type: "item.completed",
          item: {
            id: "c",
            type: "command_execution",
            exit_code: 2,
            aggregated_output: "x".repeat(30_000),
          },
        }),
      ),
    ).toMatchObject([{ type: "tool.completed", isError: true }]);
    expect(
      n.push(
        JSON.stringify({
          type: "turn.completed",
          usage: { input_tokens: 5, cached_input_tokens: 2, output_tokens: 1 },
        }),
      ),
    ).toEqual([
      {
        type: "usage",
        cumulative: false,
        perModel: { "gpt-x": { input: 5, output: 1, cacheRead: 2, cacheWrite: 0 } },
      },
    ]);
  });

  it("ignores broken lines and unknown events, and names the model `codex` when none was asked for", () => {
    const n = new CodexStreamNormalizer(undefined);
    expect(n.push("{nope")).toEqual([]);
    expect(n.push("[]")).toEqual([]);
    expect(n.push(JSON.stringify({ type: "something.new" }))).toEqual([]);
    expect(
      n.push(JSON.stringify({ type: "item.completed", item: { id: "x", type: "reasoning" } })),
    ).toEqual([]);
    expect(n.push(JSON.stringify({ type: "turn.completed" }))).toMatchObject([
      { perModel: { codex: { input: 0 } } },
    ]);
  });

  it("reports failures with their message", () => {
    const n = new CodexStreamNormalizer(undefined);
    expect(n.push(JSON.stringify({ type: "turn.failed" }))).toEqual([
      { type: "failure", message: "the turn failed" },
    ]);
    expect(n.push(JSON.stringify({ type: "error" }))).toEqual([
      { type: "failure", message: "codex reported an error" },
    ]);
    expect(n.result).toEqual({ ok: false });
  });
});

describe("codex failures", () => {
  it("does not take a model that the account does not support for a signed-out account", () => {
    const msg =
      "The 'gpt-5.2-codex' model is not supported when using Codex with a ChatGPT account.";
    expect(isCodexAuthMessage(msg)).toBe(false);
    expect(createCodexRuntime().classify({ said: msg, exitCode: 1, signal: null }).kind).toBe(
      "unknown",
    );
  });

  it("classifies messages seen in real use", () => {
    const runtime = createCodexRuntime();
    const kind = (said: string): string =>
      runtime.classify({ said, exitCode: 1, signal: null }).kind;
    expect(kind("You’ve hit your usage limit. Upgrade to Pro or try again at 1:27 PM.")).toBe(
      "quota-limit",
    );
    expect(kind("Not logged in")).toBe("auth");
    expect(kind("stream disconnected before completion")).toBe("transient");
  });

  it("says so instead of throwing when `codex` cannot be found", async () => {
    const runtime = createCodexRuntime({ bin: "/definitely/not/codex" });
    const events = [];
    for await (const e of runtime.runTurn({
      env: {},
      cwd: "/",
      prompt: "x",
      sessionId: null,
      started: false,
    }))
      events.push(e);
    expect(events.map((e) => e.type)).toEqual(["failure", "done"]);
  });
});
