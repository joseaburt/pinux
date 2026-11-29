import { rm } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import type { Harness } from "@pinux/harness";
import { AgentsPort, isAgentsError, type AgentEvent } from "../src/index.js";
import { failing, ok, ScriptedRuntime, world } from "./helpers/world.js";

const open: { harness: Harness; home: string }[] = [];
afterEach(async () => {
  for (const w of open.splice(0)) {
    await w.harness.stop().catch(() => undefined);
    await rm(w.home, { recursive: true, force: true });
  }
});
const make = async (...args: Parameters<typeof world>) => {
  const w = await world(...args);
  open.push(w);
  return w;
};
const collect = async (iterable: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> => {
  const events: AgentEvent[] = [];
  for await (const e of iterable) events.push(e);
  return events;
};
const kinds = (events: AgentEvent[]): string[] => events.map((e) => e.type);

describe("open", () => {
  it("takes the account from the pool, round-robin, and keeps it for the session", async () => {
    const w = await make({ accounts: ["a", "b"] });
    const first = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const second = await w.agents.open({ provider: "fake", cwd: w.cwd });
    expect([first.ref.accountId, second.ref.accountId]).toEqual(["fake-a", "fake-b"]);
    await first.send("one").result;
    await first.send("two").result;
    expect(w.runtime.calls.map((c) => c.env["FAKE_DIR"]?.split("/").at(-1))).toEqual(["a", "a"]);
  });

  it("pins the account when asked, and never replaces it", async () => {
    const w = await make({ accounts: ["a", "b"] });
    const pinned = await w.agents.open({ provider: "fake", cwd: w.cwd, accountId: "fake-b" });
    expect(pinned.ref.accountId).toBe("fake-b");
    await w.pool.pause("fake-b");
    const error = await w.agents
      .open({ provider: "fake", cwd: w.cwd, accountId: "fake-b" })
      .catch((e: unknown) => e);
    expect(isAgentsError(error, "NO_ACCOUNT_AVAILABLE")).toBe(true);
  });

  it("explains when no account is available and when the first one comes back", async () => {
    const w = await make();
    await w.pool.reportLimit("fake-a", {
      kind: "limit",
      resetsAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    const error = await w.agents.open({ provider: "fake", cwd: w.cwd }).catch((e: unknown) => e);
    expect(isAgentsError(error, "NO_ACCOUNT_AVAILABLE")).toBe(true);
    expect((error as Error).message).toContain("comes back at");
    expect(
      (error as { details?: { firstAvailableAt?: string } }).details?.firstAvailableAt,
    ).toBeTruthy();
  });

  it("explains when no account is registered at all", async () => {
    const w = await make({ accounts: [] });
    await expect(w.agents.open({ provider: "fake", cwd: w.cwd })).rejects.toThrow(/Register one/);
  });

  it("rejects a provider without a plug and lists the known ones", async () => {
    const w = await make();
    await expect(w.agents.open({ provider: "nope", cwd: w.cwd })).rejects.toThrow(
      /Known providers: fake/,
    );
  });

  it("announces the session on the harness bus", async () => {
    const w = await make();
    const seen: string[] = [];
    w.harness.events.onAny("agents.*", (e) => seen.push(e.name));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("hi").result;
    expect(seen).toEqual(["agents.session.opened", "agents.turn.started", "agents.turn.completed"]);
  });
});

describe("turns", () => {
  it("streams typed events and ends with the result", async () => {
    const w = await make();
    w.runtime.turns.push(
      ok("hello", [
        { type: "tool.started", id: "t1", name: "Bash", input: { command: "ls" } },
        { type: "tool.completed", id: "t1", name: "Bash", output: "a", isError: false },
        {
          type: "usage",
          cumulative: false,
          perModel: { m: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 } },
        },
      ]),
    );
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, model: "m" });
    const turn = session.send("say hello");
    const events = await collect(turn);
    expect(kinds(events)).toEqual([
      "turn.started",
      "universe.ready",
      "text.delta",
      "text.completed",
      "tool.started",
      "tool.completed",
      "usage",
      "turn.completed",
    ]);
    expect(await turn.result).toMatchObject({
      ok: true,
      text: "hello",
      accountId: "fake-a",
      usage: { m: { input: 10, output: 5 } },
    });
  });

  it("can be iterated twice and awaited without iterating", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const turn = session.send("x");
    expect((await turn.result).text).toBe("default answer");
    expect(kinds(await collect(turn))).toEqual(kinds(await collect(turn)));
  });

  it("runs messages sent together one after the other", async () => {
    const w = await make();
    const order: string[] = [];
    w.runtime.turns.push(async function* () {
      order.push("first start");
      await new Promise((r) => setTimeout(r, 30));
      order.push("first end");
      yield* ok("1");
    });
    w.runtime.turns.push(async function* () {
      order.push("second start");
      await Promise.resolve();
      yield* ok("2");
    });
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const [a, b] = [session.send("a"), session.send("b")];
    await Promise.all([a.result, b.result]);
    expect(order).toEqual(["first start", "first end", "second start"]);
  });

  it("starts the session on the first turn and resumes it on the next ones", async () => {
    const runtime = new ScriptedRuntime("fake", { sessionId: "S-FIXED" });
    const w = await make({ runtime });
    const session = await w.agents.open({
      provider: "fake",
      cwd: w.cwd,
      model: "m",
      effort: "low",
      permissionMode: "acceptEdits",
      systemPrompt: "sys",
    });
    expect(session.ref).toEqual({
      provider: "fake",
      accountId: "fake-a",
      sessionId: "S-FIXED",
      started: false,
    });
    await session.send("one").result;
    await session.send("two").result;
    expect(runtime.calls.map((c) => [c.sessionId, c.started])).toEqual([
      ["S-FIXED", false],
      ["S1", true],
    ]);
    expect(runtime.calls[0]).toMatchObject({
      model: "m",
      effort: "low",
      permissionMode: "acceptEdits",
      systemPrompt: "sys",
      prompt: "one",
    });
    expect(session.ref).toMatchObject({ sessionId: "S1", started: true });
  });

  it("passes the abort signal to the runtime and reports an aborted turn", async () => {
    const w = await make();
    const controller = new AbortController();
    w.runtime.turns.push(async function* (input) {
      yield { type: "session", sessionId: "S1" };
      await new Promise<void>((resolve) =>
        input.signal?.addEventListener("abort", () => resolve()),
      );
      yield { type: "done", ok: false, exitCode: null, signal: "SIGTERM", stderr: "" };
    });
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const turn = session.send("long", { signal: controller.signal });
    setTimeout(() => controller.abort(), 20);
    const result = await turn.result;
    expect(result).toMatchObject({ ok: false, failure: { kind: "aborted" } });
    expect((await w.pool.status())[0]?.state).toBe("ready");
  });

  it("turns an exception in the runtime into a failed turn, not a crash", async () => {
    const w = await make();
    w.runtime.turns.push(async function* () {
      await Promise.resolve();
      yield* [];
      throw new Error("runtime exploded");
    });
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    expect(await session.send("x").result).toMatchObject({
      ok: false,
      failure: { kind: "unknown", message: "runtime exploded" },
    });
  });
});

describe("failures", () => {
  it("sets the account aside after a recognized usage limit and keeps the reset time", async () => {
    const w = await make();
    w.runtime.turns.push(failing("You've hit your limit · resets 3pm (Europe/Madrid)"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const turn = session.send("x");
    const events = await collect(turn);
    const result = await turn.result;
    // With no other account there is nowhere to go: the failure says when the first one is back and gives the text back.
    expect(result.failure).toMatchObject({ kind: "no-account-available", pendingPrompt: "x" });
    expect(new Date(result.failure?.earliestResetAt ?? "").getHours()).toBe(15);
    expect(events.at(-1)).toMatchObject({ type: "turn.failed", kind: "no-account-available" });
    expect((await w.pool.status())[0]?.state).toBe("cooling");
  });

  it("sets an account with a billing problem aside for hours", async () => {
    const w = await make();
    w.runtime.turns.push(failing("Your payment is past due"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    expect((await session.send("x").result).failure?.kind).toBe("no-account-available");
    const [row] = await w.pool.status();
    expect(row?.state).toBe("cooling");
    expect(Date.parse(row?.until ?? "") - Date.now()).toBeGreaterThan(5 * 3_600_000);
  });

  it("classifies a signed-out account and informs the pool, without trying to move", async () => {
    const w = await make({ accounts: ["a", "b"] });
    w.runtime.turns.push(failing("Not logged in · Please run /login"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    expect((await session.send("x").result).failure?.kind).toBe("auth");
    expect((await w.pool.status()).map((s) => s.state)).toEqual(["logged-out", "ready"]);
  });

  it("does not touch the pool for a transient or an unknown failure", async () => {
    const w = await make();
    w.runtime.turns.push(failing("API Error: overloaded"), failing("something strange"), [
      { type: "done", ok: false, exitCode: 1, signal: null, stderr: "boom" },
    ]);
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const kinds_ = [
      (await session.send("1").result).failure?.kind,
      (await session.send("2").result).failure?.kind,
      (await session.send("3").result).failure?.kind,
    ];
    expect(kinds_).toEqual(["transient", "unknown", "unknown"]);
    expect((await w.pool.status())[0]?.state).toBe("ready");
  });

  it("does not hand back the CLI's own error text as the agent's answer", async () => {
    const w = await make();
    w.runtime.turns.push([
      { type: "session", sessionId: "S1" },
      { type: "failure", message: "boom" },
      {
        type: "done",
        ok: false,
        text: "boom TOKEN=abcdefghijk",
        exitCode: 1,
        signal: null,
        stderr: "",
      },
    ]);
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    expect((await session.send("x").result).text).toBe("");
  });

  it("still resumes after a failed first turn once the CLI confirmed the session", async () => {
    const w = await make();
    w.runtime.turns.push(failing("something strange"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("1").result;
    expect(session.ref.started).toBe(true);
  });
});

describe("tokens", () => {
  const usage = (input: number, output: number, cumulative: boolean) =>
    ({
      type: "usage",
      cumulative,
      perModel: { m: { input, output, cacheRead: 0, cacheWrite: 0 } },
    }) as const;

  it("subtracts the running total of a session: three turns give three correct differences", async () => {
    const w = await make();
    w.runtime.turns.push(
      ok("1", [usage(100, 10, true)]),
      ok("2", [usage(250, 30, true)]),
      ok("3", [usage(260, 31, true)]),
    );
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const results = [
      await session.send("1").result,
      await session.send("2").result,
      await session.send("3").result,
    ];
    expect(results.map((r) => r.usage["m"])).toEqual([
      { input: 100, output: 10, cacheRead: 0, cacheWrite: 0 },
      { input: 150, output: 20, cacheRead: 0, cacheWrite: 0 },
      { input: 10, output: 1, cacheRead: 0, cacheWrite: 0 },
    ]);
    expect((await w.accounts.tokenUsage("fake-a"))["m"]).toEqual({
      input: 260,
      output: 31,
      cacheRead: 0,
      cacheWrite: 0,
    });
  });

  it("takes the total as the turn's tokens when the running total goes backwards", async () => {
    const w = await make();
    w.runtime.turns.push(ok("1", [usage(100, 10, true)]), ok("2", [usage(30, 3, true)]));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("1").result;
    expect((await session.send("2").result).usage["m"]).toMatchObject({ input: 30, output: 3 });
  });

  it("adds per-turn numbers as they come", async () => {
    const w = await make();
    w.runtime.turns.push(
      ok("1", [usage(100, 10, false)]),
      ok("2", [usage(100, 10, false)]),
      ok("3", [usage(100, 10, false)]),
    );
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    for (const t of ["1", "2", "3"]) await session.send(t).result;
    expect((await w.accounts.tokenUsage("fake-a"))["m"]).toEqual({
      input: 300,
      output: 30,
      cacheRead: 0,
      cacheWrite: 0,
    });
  });

  it("emits no usage event when nothing was spent", async () => {
    const w = await make();
    w.runtime.turns.push(ok("1", [usage(0, 0, false)]));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    expect(kinds(await collect(session.send("x")))).not.toContain("usage");
  });
});

describe("remembering sessions", () => {
  it("lists remembered sessions with a masked title, newest first", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, model: "m" });
    await session.send("Fix the login. ANTHROPIC_API_KEY=sk-ant-abcdefghijklmnopqrstuvwxyz").result;
    const [record] = await w.agents.list();
    expect(record).toMatchObject({
      provider: "fake",
      accountId: "fake-a",
      sessionId: "S1",
      cwd: w.cwd,
      model: "m",
    });
    expect(record?.title).toContain("Fix the login");
    expect(record?.title).not.toContain("sk-ant");
  });

  it("resumes a session after a restart, keeping its running total", async () => {
    const w = await make();
    const u = (n: number) =>
      ({
        type: "usage",
        cumulative: true,
        perModel: { m: { input: n, output: 0, cacheRead: 0, cacheWrite: 0 } },
      }) as const;
    w.runtime.turns.push(ok("1", [u(100)]));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, model: "m" });
    await session.send("1").result;
    const { ref } = session;
    await w.harness.stop();

    const again = await make({ home: w.home, accounts: [], runtime: w.runtime });
    // the accounts of the first world live in the same state, so the account exists again
    again.runtime.turns.push(ok("2", [u(130)]));
    const resumed = await again.agents.resume(ref);
    expect((await resumed.send("2").result).usage["m"]?.input).toBe(30);
    expect(again.runtime.calls.at(-1)).toMatchObject({
      sessionId: "S1",
      started: true,
      cwd: w.cwd,
      model: "m",
    });
  });

  it("needs a folder to resume a session it does not remember", async () => {
    const w = await make();
    const ref = { provider: "fake", accountId: "fake-a", sessionId: "unknown", started: true };
    await expect(w.agents.resume(ref)).rejects.toThrow(/Pass \{ cwd \}/);
    expect(await w.agents.resume(ref, { cwd: "/tmp" })).toBeDefined();
  });

  it("rejects a malformed ref and an unknown account", async () => {
    const w = await make();
    const error = await w.agents.resume({ provider: "fake" } as never).catch((e: unknown) => e);
    expect(isAgentsError(error, "INVALID_SESSION_REF")).toBe(true);
    await expect(
      w.agents.resume(
        { provider: "fake", accountId: "fake-zzz", sessionId: null, started: false },
        { cwd: "/" },
      ),
    ).rejects.toThrow(/No account/);
  });

  it("remembers nothing when asked not to", async () => {
    const w = await make({ remember: false });
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("x").result;
    expect(await w.agents.list()).toEqual([]);
  });

  it("exposes the module through its port", async () => {
    const w = await make();
    expect(w.harness.get(AgentsPort)).toBe(w.agents);
  });
});
