import { rm } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import type { Harness } from "@pinux/harness";
import { continuationMessage, hasProgress, type AgentEvent } from "../src/index.js";
import { failing, ok, ScriptedMover, ScriptedRuntime, world } from "./helpers/world.js";

const open: { harness: Harness; home: string }[] = [];
afterEach(async () => {
  for (const w of open.splice(0)) {
    await w.harness.stop().catch(() => undefined);
    await rm(w.home, { recursive: true, force: true });
  }
});
const make = async (options: Parameters<typeof world>[0] = {}) => {
  const mover = options.mover ?? new ScriptedMover();
  const w = await world({ accounts: ["a", "b", "c"], ...options, mover });
  open.push(w);
  return { ...w, mover };
};
const events = async (turn: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> => {
  const all: AgentEvent[] = [];
  for await (const e of turn) all.push(e);
  return all;
};
const accountOf = (
  call: { env: Record<string, string | undefined> } | undefined,
): string | undefined => call?.env["FAKE_DIR"]?.split("/").at(-1);
const LIMIT = "You've hit your limit · resets 11pm (Europe/Madrid)";
const BILLING =
  "Claude Code can't use your Claude subscription, usually because a payment is past due";
const midway = (text: string, extra: object[] = []) =>
  [
    { type: "session", sessionId: "S1" },
    { type: "text.delta", text },
    { type: "text.completed", text },
    ...extra,
    { type: "failure", message: LIMIT },
    { type: "done", ok: false, exitCode: 1, signal: null, stderr: "" },
  ] as never;

describe("relay before any output", () => {
  it("continues on the next account with the same text, and says so", async () => {
    const w = await make();
    w.runtime.turns.push(ok("first"), failing(LIMIT), ok("second"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    const turn = session.send("two");
    const seen = await events(turn);
    const result = await turn.result;
    expect(result).toMatchObject({ ok: true, text: "second", accountId: "fake-b" });
    expect(w.runtime.calls.map((c) => [accountOf(c), c.prompt])).toEqual([
      ["a", "one"],
      ["a", "two"],
      ["b", "two"],
    ]);
    expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({
      from: "fake-a",
      to: "fake-b",
      reason: "limit",
      continuity: "session-moved",
    });
    expect(w.mover.moves).toHaveLength(1);
    expect(w.mover.moves[0]).toMatchObject({ sessionId: "S1" });
    expect(session.ref).toMatchObject({ accountId: "fake-b", sessionId: "S1", started: true });
    expect((await w.pool.status()).map((s) => s.state)).toEqual(["cooling", "ready", "ready"]);
  });

  it("announces the relay on the harness bus", async () => {
    const w = await make();
    const seen: string[] = [];
    w.harness.events.on("agents.account.relayed", (p) =>
      seen.push(`${p.from}>${p.to}:${p.reason}`),
    );
    w.runtime.turns.push(ok("first"), failing(LIMIT), ok("second"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    await session.send("two").result;
    expect(seen).toEqual(["fake-a>fake-b:limit"]);
  });

  it("starts the conversation fresh when the CLI never wrote the session", async () => {
    const w = await make();
    w.mover.holds = false;
    w.runtime.turns.push(ok("first"), failing(LIMIT), ok("second"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    const seen = await events(session.send("two"));
    expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({
      continuity: "fresh-start",
    });
    expect(w.mover.moves).toEqual([]);
    expect(w.runtime.calls.at(-1)).toMatchObject({ started: false, prompt: "two" });
  });
});

describe("relay halfway", () => {
  it("resumes with a continuation that carries what was already said and never repeats it", async () => {
    const w = await make();
    w.runtime.turns.push(midway("Step one is done."), ok("Step two is done."));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const result = await session.send("do the report").result;
    expect(result.ok).toBe(true);
    expect(result.text).toBe("Step one is done.\nStep two is done.");
    const prompt = w.runtime.calls[1]?.prompt ?? "";
    expect(prompt).toContain("fake-a to fake-b");
    expect(prompt).toContain("Step one is done.");
    expect(prompt).toMatch(/do not repeat/i);
    expect(prompt).toContain("Continue exactly where it stopped");
  });

  it("treats a tool started without a result as possibly executed, and a finished one as done", async () => {
    const w = await make();
    w.runtime.turns.push(
      midway("", [
        { type: "tool.started", id: "t1", name: "Write", input: { file_path: "/tmp/a.txt" } },
        { type: "tool.completed", id: "t1", name: "Write", output: "ok", isError: false },
        { type: "tool.started", id: "t2", name: "Bash", input: { command: "rm /tmp/old" } },
      ]),
      ok("done"),
    );
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("clean up").result;
    const prompt = w.runtime.calls[1]?.prompt ?? "";
    expect(prompt).toMatch(/already finished\. Do NOT run them again: Write .*a\.txt/);
    expect(prompt).toMatch(/MAY OR MAY NOT have taken effect.*Bash .*rm \/tmp\/old/);
    expect(prompt).toMatch(/check the current state/);
  });

  it("counts a fragment that was still streaming as delivered", async () => {
    const w = await make();
    w.runtime.turns.push(
      [
        { type: "session", sessionId: "S1" },
        { type: "text.delta", text: "I was writing a sen" },
        { type: "failure", message: LIMIT },
        { type: "done", ok: false, exitCode: 1, signal: null, stderr: "" },
      ],
      ok("tence."),
    );
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("write").result;
    expect(w.runtime.calls[1]?.prompt).toContain("I was writing a sen");
  });

  it("marks the new session as forked when both accounts had advanced it", async () => {
    const w = await make();
    w.mover.result = { status: "forked", sessionId: "S-FORK" };
    w.runtime.turns.push(midway("partial"), [
      { type: "session", sessionId: "S-FORK" },
      { type: "text.completed", text: "rest" },
      { type: "done", ok: true, text: "rest", exitCode: 0, signal: null, stderr: "" },
    ]);
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const seen = await events(session.send("go"));
    expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({ continuity: "forked" });
    expect(w.runtime.calls[1]).toMatchObject({ sessionId: "S-FORK", started: true });
    expect(w.runtime.calls[1]?.prompt).toContain("forked copy");
    expect(session.ref.sessionId).toBe("S-FORK");
  });

  it("gives the text back when the session cannot be moved", async () => {
    const w = await make();
    w.mover.result = new Error("disk full");
    w.runtime.turns.push(midway("partial"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const result = await session.send("go").result;
    expect(result.failure).toMatchObject({ kind: "unknown", pendingPrompt: "go" });
    expect(result.failure?.message).toContain("disk full");
  });
});

describe("relay before the turn", () => {
  it("moves away from a paused account without trying it", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    await w.pool.pause("fake-a");
    const seen = await events(session.send("two"));
    expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({
      from: "fake-a",
      reason: "paused",
    });
    expect(w.runtime.calls.map(accountOf)).toEqual(["a", "b"]);
    expect(w.runtime.calls[1]?.prompt).toBe("two");
  });

  it("moves away from an account that is cooling down", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    await w.pool.reportLimit("fake-a", { kind: "limit" });
    const seen = await events(session.send("two"));
    expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({ reason: "cooldown" });
  });

  it("says billing, not a limit, when the account was set aside for a billing problem", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    await w.pool.reportLimit("fake-a", { kind: "account", message: BILLING });
    const seen = await events(session.send("two"));
    expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({ reason: "billing" });
  });

  it("moves away from a disabled account", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    await w.accounts.disable("fake-a");
    expect(
      (await events(session.send("two"))).find((e) => e.type === "account.relayed"),
    ).toMatchObject({ reason: "disabled" });
  });
});

describe("when nothing can take the turn", () => {
  it("says when the first account comes back and gives the text back, trying each account once", async () => {
    const w = await make();
    w.runtime.turns.push(failing(LIMIT), failing(LIMIT), failing(LIMIT));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const turn = session.send("important text");
    const seen = await events(turn);
    const result = await turn.result;
    expect(w.runtime.calls.map(accountOf)).toEqual(["a", "b", "c"]);
    expect(result.failure).toMatchObject({
      kind: "no-account-available",
      pendingPrompt: "important text",
    });
    expect(result.failure?.earliestResetAt).toBeTruthy();
    expect(seen.filter((e) => e.type === "account.relayed")).toHaveLength(2);
  });

  it("does not relay a pinned session, and still returns the text and the time", async () => {
    const w = await make();
    w.runtime.turns.push(failing(LIMIT));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, accountId: "fake-a" });
    const seen = await events(session.send("mine"));
    expect(w.runtime.calls).toHaveLength(1);
    expect(seen.some((e) => e.type === "account.relayed")).toBe(false);
    expect(seen.at(-1)).toMatchObject({
      type: "turn.failed",
      kind: "no-account-available",
      pendingPrompt: "mine",
    });
    expect((seen.at(-1) as { message: string }).message).toContain("pinned");
  });

  it("does not relay a pinned session that was paused before the turn", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, accountId: "fake-a" });
    await w.pool.pause("fake-a");
    expect((await session.send("x").result).failure).toMatchObject({
      kind: "no-account-available",
      pendingPrompt: "x",
    });
    expect(w.runtime.calls).toHaveLength(0);
  });

  it("tells a pinned session its account is unusable for billing, with what the CLI said", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, accountId: "fake-a" });
    await w.pool.reportLimit("fake-a", {
      kind: "account",
      message: `${BILLING}\n token sk-ant-api03-${"x".repeat(40)}`,
    });
    const { failure } = await session.send("x").result;
    expect(failure?.kind).toBe("no-account-available");
    expect(failure?.message).toContain(`"fake-a" is unusable (billing)`);
    expect(failure?.message).toContain(`The CLI said: "${BILLING}`);
    expect(failure?.message).not.toContain("cooling down after a limit");
    expect(failure?.message).not.toContain("sk-ant-api03-xxxx");
    expect(w.runtime.calls).toHaveLength(0);
  });

  it("names the CLI's message when a billing problem cuts a pinned turn", async () => {
    const w = await make();
    w.runtime.turns.push(failing(BILLING));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, accountId: "fake-a" });
    const { failure } = await session.send("x").result;
    expect(failure?.message).toContain("unusable (billing)");
    expect(failure?.message).toContain("payment is past due");
  });

  it("does not relay for an abort, and does not set the account aside", async () => {
    const w = await make();
    const controller = new AbortController();
    w.runtime.turns.push(async function* () {
      yield { type: "session", sessionId: "S1" } as never;
      controller.abort();
      await Promise.resolve();
      yield { type: "failure", message: LIMIT } as never;
      yield { type: "done", ok: false, exitCode: 1, signal: null, stderr: "" } as never;
    });
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    expect((await session.send("x", { signal: controller.signal }).result).failure?.kind).toBe(
      "aborted",
    );
    expect(w.runtime.calls).toHaveLength(1);
  });
});

describe("tokens and memory after a relay", () => {
  it("records the tokens on the account that finished the turn", async () => {
    const w = await make();
    const usage = {
      type: "usage",
      cumulative: false,
      perModel: { m: { input: 7, output: 3, cacheRead: 0, cacheWrite: 0 } },
    } as const;
    w.runtime.turns.push(failing(LIMIT), ok("done", [usage]));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("x").result;
    expect(await w.accounts.tokenUsage("fake-a")).toEqual({});
    expect((await w.accounts.tokenUsage("fake-b"))["m"]).toMatchObject({ input: 7, output: 3 });
  });

  it("remembers the session on its new account", async () => {
    const w = await make();
    w.runtime.turns.push(ok("first"), failing(LIMIT), ok("second"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    await session.send("two").result;
    expect((await w.agents.list())[0]).toMatchObject({ accountId: "fake-b", sessionId: "S1" });
  });

  it("runs on a provider with no mover by starting fresh", async () => {
    const runtime = new ScriptedRuntime("fake");
    const w = await world({ accounts: ["a", "b"], runtime });
    open.push(w);
    runtime.turns.push(ok("first"), failing(LIMIT), ok("second"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("one").result;
    const seen = await events(session.send("two"));
    expect(seen.find((e) => e.type === "account.relayed")).toMatchObject({
      continuity: "fresh-start",
    });
  });
});

describe("continuation message", () => {
  it("has nothing to say about progress when nothing was delivered", () => {
    expect(hasProgress({ text: "  ", tools: [] })).toBe(false);
    expect(hasProgress({ text: "", tools: [{ name: "x", input: 1, done: false }] })).toBe(true);
  });

  it("shortens long tool inputs and accepts text inputs", () => {
    const message = continuationMessage({
      from: "a",
      to: "b",
      forked: false,
      progress: {
        text: "",
        tools: [
          { name: "Write", input: "x".repeat(500), done: true },
          { name: "Odd", input: undefined, done: false },
        ],
      },
    });
    expect(message).toContain("…");
    expect(message).toContain("same conversation");
  });
});
