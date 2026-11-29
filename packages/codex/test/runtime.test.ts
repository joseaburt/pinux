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

describe("codex inside a universe", () => {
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
  const base = { env: {}, cwd: "/w", prompt: "p", sessionId: null, started: false };

  it("turns its own sandbox off, because two sandboxes cannot nest", () => {
    expect(buildCodexArgs({ ...base, boundary })).toEqual(
      expect.arrayContaining(["-s", "danger-full-access"]),
    );
    expect(
      buildCodexArgs({ ...base, boundary, started: true, sessionId: "T1" }).join(" "),
    ).toContain('sandbox_mode="danger-full-access"');
  });

  it("keeps what its mode meant: read-only without a mode or in plan, not in acceptEdits", async () => {
    const runtime = createCodexRuntime({ home: "/home/ana", bin: "/nonexistent/codex" });
    const input = { configDir: "/home/ana/.codex-work", env: {} };
    expect((await runtime.boundary(input)).readOnly).toBe(true);
    expect((await runtime.boundary({ ...input, permissionMode: "plan" })).readOnly).toBe(true);
    expect((await runtime.boundary({ ...input, permissionMode: "acceptEdits" })).readOnly).toBe(
      false,
    );
  });

  it("needs its home folder and the ChatGPT and sign-in domains", async () => {
    const runtime = createCodexRuntime({ home: "/home/ana", bin: "/nonexistent/codex" });
    const needs = await runtime.boundary({ configDir: "/home/ana/.codex-work", env: {} });
    expect(needs.domains).toEqual(["chatgpt.com", "auth.openai.com"]);
    expect(needs.needs.write).toEqual(["/home/ana/.codex-work"]);
  });

  it("starts through a few lines of shell that fix the proxy and the certificates, then becomes codex", async () => {
    const cli = await FakeCli.create("codex");
    await cli.script([scripts.text("inside")]);
    const seen: {
      command: string;
      args: readonly string[];
      env: Record<string, string | undefined>;
    }[] = [];
    const confinement = {
      id: "r",
      available: () => Promise.resolve({ available: true as const }),
      wrap: (spec: {
        command: string;
        args: readonly string[];
        cwd: string;
        env: Record<string, string | undefined>;
      }) => {
        seen.push(spec);
        // As Sandbox Runtime does: the proxy is set up for the process, here as `localhost`.
        return Promise.resolve({
          spec: { ...spec, env: { ...spec.env, HTTPS_PROXY: "http://localhost:9999" } },
          finish: () => Promise.resolve([]),
        });
      },
    };
    const runtime = createCodexRuntime({ bin: cli.bin });
    const events: { type: string }[] = [];
    for await (const e of runtime.runTurn({
      ...base,
      env: { ...cli.env, PATH: process.env["PATH"], CODEX_HOME: "/h" },
      cwd: await mkdtemp(join(tmpdir(), "pinux-codex-cwd-")),
      boundary: { ...boundary, confinement },
    }))
      events.push(e);
    expect(seen[0]?.command).toBe("/bin/sh");
    expect(seen[0]?.args.slice(2, 4)).toEqual(["pinux-codex", cli.bin]);
    expect(events.at(-1)).toMatchObject({ type: "done", ok: true });
    const logged = (await cli.invocations()).at(-1);
    expect(logged?.env.httpsProxy).toBe("http://127.0.0.1:9999");
    expect(
      logged?.env.codexCaCertificate === null ||
        logged?.env.codexCaCertificate.endsWith(".pem") ||
        logged?.env.codexCaCertificate.endsWith(".crt"),
    ).toBe(true);
  });
});
