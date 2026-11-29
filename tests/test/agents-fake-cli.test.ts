import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AccountPoolPort, AccountsPort, accountsModule } from "@pinux/accounts";
import { agentsModule, AgentsPort, type AgentEvent } from "@pinux/agents";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { claudeCode } from "@pinux/claude-code";
import { codex } from "@pinux/codex";
import { Harness, type HarnessEvent } from "@pinux/harness";
import { FakeCli, passThroughConfinementPlug, type FakeTurn } from "@pinux/testkit";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** Real Claude Code and Codex Plugs, real Accounts/Agents modules, real processes: only the CLIs are fakes, so no model is called. */
const SENTINEL = "SENTINEL-agents-never-leak";
let root: string;
let userHome: string;
let pinuxHome: string;
let claudeCli: FakeCli;
let codexCli: FakeCli;
let harness: Harness;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pinux-agents-it-"));
  userHome = join(root, "user");
  pinuxHome = join(root, "pinux");
  await mkdir(userHome);
  claudeCli = await FakeCli.create("claude");
  codexCli = await FakeCli.create("codex");
});
afterEach(async () => {
  await harness.stop();
  await rm(root, { recursive: true, force: true });
});

async function start() {
  const claudeDir = join(userHome, ".claude-work");
  await mkdir(join(claudeDir, "projects"), { recursive: true });
  await writeFile(
    join(claudeDir, ".claude.json"),
    JSON.stringify({
      oauthAccount: { emailAddress: "ana@example.com", accessToken: SENTINEL },
      apiKey: SENTINEL,
    }),
  );
  const codexDir = join(userHome, ".codex-work");
  await mkdir(join(codexDir, "sessions"), { recursive: true });
  await writeFile(join(codexDir, "auth.json"), JSON.stringify({ token: SENTINEL }));
  const claudePlay = join(userHome, ".claude-play");
  await mkdir(join(claudePlay, "projects"), { recursive: true });
  await writeFile(
    join(claudePlay, ".claude.json"),
    JSON.stringify({ oauthAccount: { emailAddress: "bo@example.com" } }),
  );
  const codexPlay = join(userHome, ".codex-play");
  await mkdir(join(codexPlay, "sessions"), { recursive: true });
  await writeFile(join(codexPlay, "auth.json"), JSON.stringify({ token: SENTINEL }));
  const env = {
    PATH: process.env["PATH"],
    ANTHROPIC_API_KEY: SENTINEL,
    OPENAI_API_KEY: SENTINEL,
    ...claudeCli.env,
    ...codexCli.env,
  };
  // Both fakes read FAKE_SCRIPT/FAKE_LOG: keep each CLI's own by giving each Plug its own environment through the module.
  harness = await Harness.create({
    home: pinuxHome,
    modules: [accountsModule({ env }), universeModule(), agentsModule()],
    plugs: [
      claudeCode({ home: userHome, bin: claudeCli.bin }),
      codex({ home: userHome, bin: codexCli.bin }),
      // These tests are about turns and relays, not about the boundary (see agents-confined.test.ts).
      await nodeUniverse({ home: userHome }),
      passThroughConfinementPlug(),
    ],
  });
  const accounts = harness.get(AccountsPort);
  await accounts.add({ provider: "claude-code", label: "work", configDir: claudeDir });
  await accounts.add({ provider: "codex", label: "work", configDir: codexDir });
  await accounts.add({ provider: "claude-code", label: "play", configDir: claudePlay });
  await accounts.add({ provider: "codex", label: "play", configDir: codexPlay });
  return {
    accounts,
    agents: harness.get(AgentsPort),
    pool: harness.get(AccountPoolPort),
    cwd: userHome,
    claudeDir,
    claudePlay,
    codexDir,
    codexPlay,
  };
}

const cumulativeResult = (input: number, output: number) => ({
  emit: {
    type: "result",
    subtype: "success",
    is_error: false,
    result: "ok",
    modelUsage: {
      "claude-fake": {
        inputTokens: input,
        outputTokens: output,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    },
  },
});
const claudeTurn = (input: number, output: number): FakeTurn => ({
  steps: [
    { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
    { emit: { type: "assistant", message: { id: "m", content: [{ type: "text", text: "ok" }] } } },
    cumulativeResult(input, output),
  ],
});
const codexTurn = (input: number, output: number): FakeTurn => ({
  steps: [
    { emit: { type: "thread.started", thread_id: "$SESSION" } },
    { emit: { type: "item.completed", item: { id: "i", type: "agent_message", text: "ok" } } },
    {
      emit: {
        type: "turn.completed",
        usage: { input_tokens: input, cached_input_tokens: 0, output_tokens: output },
      },
    },
  ],
});

describe("Agents with Claude Code and Codex (fake CLIs)", () => {
  it("keeps one Claude session across turns: the second one resumes it and tokens are the differences", async () => {
    const { agents, accounts, cwd } = await start();
    await claudeCli.script([claudeTurn(100, 10), claudeTurn(250, 30), claudeTurn(260, 31)]);
    const session = await agents.open({ provider: "claude-code", cwd, model: "haiku" });
    const results = [];
    for (const text of ["one", "two", "three"]) results.push(await session.send(text).result);
    expect(
      results.map((r) => [r.ok, r.usage["claude-fake"]?.input, r.usage["claude-fake"]?.output]),
    ).toEqual([
      [true, 100, 10],
      [true, 150, 20],
      [true, 10, 1],
    ]);
    expect((await accounts.tokenUsage("claude-code-work"))["claude-fake"]).toMatchObject({
      input: 260,
      output: 31,
    });
    const calls = await claudeCli.invocations();
    expect(calls.map((c) => c.args.includes("--resume"))).toEqual([false, true, true]);
    expect(new Set(calls.map((c) => c.session)).size).toBe(1);
    expect(calls[0]?.env.CLAUDE_CONFIG_DIR).toBe(join(userHome, ".claude-work"));
    expect(calls.every((c) => !c.env.hasAnthropicKey && !c.env.hasOpenaiKey)).toBe(true);
  });

  it("keeps one Codex session across turns and adds the tokens of each turn", async () => {
    const { agents, accounts, cwd } = await start();
    await codexCli.script([codexTurn(100, 5), codexTurn(100, 5), codexTurn(100, 5)]);
    const session = await agents.open({ provider: "codex", cwd, model: "gpt-fake" });
    for (const text of ["one", "two", "three"])
      expect((await session.send(text).result).ok).toBe(true);
    expect((await accounts.tokenUsage("codex-work"))["gpt-fake"]).toEqual({
      input: 300,
      output: 15,
      cacheRead: 0,
      cacheWrite: 0,
    });
    const calls = await codexCli.invocations();
    expect(calls.map((c) => c.args.includes("resume"))).toEqual([false, true, true]);
    expect(session.ref.sessionId).toBe("01a00000-0000-4000-8000-00000000fa4e");
    expect(calls[0]?.env.CODEX_HOME).toBe(join(userHome, ".codex-work"));
  });

  it("never lets a credential reach an event, a result or a file the harness writes", async () => {
    const { agents, cwd } = await start();
    const busEvents: HarnessEvent[] = [];
    harness.events.onAny("*", (e) => busEvents.push(e));
    await claudeCli.script([
      claudeTurn(5, 5),
      {
        steps: [
          {
            emit: {
              type: "result",
              subtype: "success",
              is_error: true,
              result: `boom ANTHROPIC_API_KEY=${SENTINEL}`,
            },
          },
          { exit: 1 },
        ],
      },
    ]);
    const session = await agents.open({ provider: "claude-code", cwd });
    const seen: AgentEvent[] = [];
    const results = [];
    for (const text of ["fine", "this one fails"]) {
      const turn = session.send(text);
      for await (const e of turn) seen.push(e);
      results.push(await turn.result);
    }
    const sessionsListed = await agents.list();
    for (const [name, part] of Object.entries({ seen, results, busEvents, sessionsListed })) {
      expect(JSON.stringify(part), name).not.toContain(SENTINEL);
    }
    for (const file of await readdir(pinuxHome, { recursive: true, withFileTypes: true })) {
      if (file.isFile())
        expect(await readFile(join(file.parentPath, file.name), "utf8"), file.name).not.toContain(
          SENTINEL,
        );
    }
  });

  it("kills the CLI when the turn is aborted, and the session still works afterwards", async () => {
    const { agents, cwd } = await start();
    await codexCli.script([
      {
        steps: [
          { emit: { type: "thread.started", thread_id: "$SESSION" } },
          { waitForSignal: true },
        ],
      },
      codexTurn(1, 1),
    ]);
    const session = await agents.open({ provider: "codex", cwd });
    const controller = new AbortController();
    const turn = session.send("long", { signal: controller.signal });
    for await (const e of turn)
      if (e.type === "turn.started") setTimeout(() => controller.abort(), 300);
    expect((await turn.result).failure?.kind).toBe("aborted");
    expect((await session.send("again").result).ok).toBe(true);
  }, 30_000);

  describe("relay: the session continues on another account", () => {
    const LIMIT = "You've hit your limit · resets 11pm (Europe/Madrid)";
    const claudeLimit = (text?: string): FakeTurn => ({
      steps: [
        { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
        ...(text
          ? [
              {
                emit: {
                  type: "stream_event",
                  event: { type: "content_block_start", index: 0, content_block: { type: "text" } },
                },
              },
              {
                emit: {
                  type: "stream_event",
                  event: {
                    type: "content_block_delta",
                    index: 0,
                    delta: { type: "text_delta", text },
                  },
                },
              },
              {
                emit: {
                  type: "assistant",
                  message: { id: "m", content: [{ type: "text", text }] },
                },
              },
            ]
          : []),
        { emit: { type: "result", subtype: "success", is_error: true, result: LIMIT } },
        { exit: 1 },
      ],
    });
    const codexLimit = (text?: string): FakeTurn => ({
      steps: [
        { emit: { type: "thread.started", thread_id: "$SESSION" } },
        ...(text
          ? [{ emit: { type: "item.completed", item: { id: "i", type: "agent_message", text } } }]
          : []),
        { emit: { type: "error", message: LIMIT } },
        { emit: { type: "turn.failed", error: { message: LIMIT } } },
        { exit: 1 },
      ],
    });

    it("Claude Code: a limit before any output moves the session and repeats the same text", async () => {
      const { agents, pool, claudeDir, claudePlay, cwd } = await start();
      await claudeCli.script([claudeTurn(10, 1), claudeLimit(), claudeTurn(30, 3)]);
      const session = await agents.open({ provider: "claude-code", cwd });
      await session.send("one").result;
      const turn = session.send("two");
      const seen: AgentEvent[] = [];
      for await (const e of turn) seen.push(e);
      const result = await turn.result;
      expect(result).toMatchObject({ ok: true, accountId: "claude-code-play" });
      expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({
        from: "claude-code-work",
        to: "claude-code-play",
        continuity: "session-moved",
      });
      const calls = await claudeCli.invocations();
      expect(calls.map((c) => c.env.CLAUDE_CONFIG_DIR)).toEqual([claudeDir, claudeDir, claudePlay]);
      expect(calls[2]?.args.includes("--resume")).toBe(true);
      expect(calls.map((c) => c.prompt)).toEqual(["one", "two", "two"]);
      expect(new Set(calls.map((c) => c.session)).size).toBe(1);
      expect((await pool.status()).find((s) => s.id === "claude-code-work")?.state).toBe("cooling");
    });

    it("Claude Code: a limit halfway resumes with a continuation that carries what was said", async () => {
      const { agents, cwd } = await start();
      await claudeCli.script([claudeLimit("First half of the answer."), claudeTurn(5, 5)]);
      const session = await agents.open({ provider: "claude-code", cwd });
      const result = await session.send("write the report").result;
      expect(result).toMatchObject({ ok: true, text: "First half of the answer.\nok" });
      const calls = await claudeCli.invocations();
      expect(calls[1]?.prompt).toContain("First half of the answer.");
      expect(calls[1]?.prompt).toMatch(/Continue exactly where it stopped/);
    });

    it("Codex: a limit halfway moves the rollout and resumes the same thread", async () => {
      const { agents, codexDir, codexPlay, cwd } = await start();
      await codexCli.script([codexLimit("Half of it."), codexTurn(10, 2)]);
      const session = await agents.open({ provider: "codex", cwd });
      const seen: AgentEvent[] = [];
      const turn = session.send("go");
      for await (const e of turn) seen.push(e);
      expect((await turn.result).ok).toBe(true);
      expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({
        from: "codex-work",
        to: "codex-play",
        continuity: "session-moved",
      });
      const calls = await codexCli.invocations();
      expect(calls.map((c) => c.env.CODEX_HOME)).toEqual([codexDir, codexPlay]);
      expect(calls[1]?.args.includes("resume")).toBe(true);
      expect(calls[1]?.prompt).toContain("Half of it.");
      expect(session.ref.sessionId).toBe("01a00000-0000-4000-8000-00000000fa4e");
    });

    it("a paused account is replaced before the turn, and the next turn still remembers the session", async () => {
      const { agents, pool, claudePlay, cwd } = await start();
      const session = await agents.open({ provider: "claude-code", cwd });
      await session.send("one").result;
      await pool.pause("claude-code-work");
      const seen: AgentEvent[] = [];
      const turn = session.send("two");
      for await (const e of turn) seen.push(e);
      expect((await turn.result).ok).toBe(true);
      expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({ reason: "paused" });
      const calls = await claudeCli.invocations();
      expect(calls).toHaveLength(2); // the paused account never ran the second turn
      expect(calls[1]?.env.CLAUDE_CONFIG_DIR).toBe(claudePlay);
      expect(calls[1]?.args.includes("--resume")).toBe(true);
    });

    it("every account at its limit: the error says when the first one is back and the text is not lost", async () => {
      const { agents, cwd } = await start();
      await claudeCli.script([claudeLimit(), claudeLimit()]);
      const session = await agents.open({ provider: "claude-code", cwd });
      const result = await session.send("do not lose me").result;
      expect(result.failure).toMatchObject({
        kind: "no-account-available",
        pendingPrompt: "do not lose me",
      });
      expect(Date.parse(result.failure?.earliestResetAt ?? "")).toBeGreaterThan(Date.now());
      expect((await claudeCli.invocations()).length).toBe(2);
    });

    it("a pinned account is never replaced", async () => {
      const { agents, cwd } = await start();
      await claudeCli.script([claudeLimit()]);
      const session = await agents.open({
        provider: "claude-code",
        cwd,
        accountId: "claude-code-work",
      });
      const result = await session.send("mine").result;
      expect(result.failure).toMatchObject({ kind: "no-account-available", pendingPrompt: "mine" });
      expect((await claudeCli.invocations()).length).toBe(1);
    });
  });
});
