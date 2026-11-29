import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Harness } from "@pinux/harness";
import { isUniverseError, type Confinement, type UniverseViolation } from "@pinux/universe";
import {
  createFailureClassifier,
  readOnlyUniverse,
  scrubEnv,
  type AgentEvent,
  type RuntimeEvent,
} from "../src/index.js";
import { failing, ok, ScriptedMover, world } from "./helpers/world.js";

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
const violation = (target: string, extra: Partial<UniverseViolation> = {}): UniverseViolation => ({
  kind: "file",
  access: "read",
  target,
  rule: "outside the universe",
  via: "os",
  ...extra,
});
const violating = (v: UniverseViolation): RuntimeEvent[] => [
  { type: "session", sessionId: "S1" },
  { type: "violation", violation: v },
  { type: "text.completed", text: "done anyway" },
  { type: "done", ok: true, text: "done anyway", exitCode: 0, signal: null, stderr: "" },
];

describe("the default universe", () => {
  it("is the working folder, with the provider's domains, and the turn runs through the confinement", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("hi").result;
    const input = w.runtime.calls[0];
    expect(input?.boundary?.universe).toMatchObject({ level: "read-write", zones: [] });
    expect(input?.boundary?.universe.root).toBe(
      await (await import("node:fs/promises")).realpath(w.cwd),
    );
    expect(input?.boundary?.universe.allowedDomains).toEqual([
      { pattern: "fake.test", origin: "provider" },
    ]);
    expect(input?.boundary?.confinement).toBe(w.confinement);
  });

  it("asks the runtime what its CLI needs, with the account's folder", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("hi").result;
    expect(w.runtime.boundaryCalls[0]?.configDir).toBe(join(w.userHome, "a"));
  });

  it("protects the harness data and the folders of the other accounts", async () => {
    const w = await make({ accounts: ["a", "b"] });
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd, accountId: "fake-a" });
    await session.send("hi").result;
    const protectedPaths =
      w.runtime.calls[0]?.boundary?.universe.protectedPaths.map((p) => p.path) ?? [];
    const real = async (p: string) => (await import("node:fs/promises")).realpath(p);
    expect(protectedPaths).toContain(await real(join(w.userHome, "b")));
    expect(protectedPaths).not.toContain(await real(join(w.userHome, "a")));
    expect(protectedPaths).toContain(await real(w.home));
  });

  it("applies the options of the caller", async () => {
    const w = await make();
    await mkdir(join(w.cwd, "docs"));
    const session = await w.agents.open({
      provider: "fake",
      cwd: w.cwd,
      universe: {
        zones: [{ path: "docs", level: "read" }],
        allowDomains: ["registry.npmjs.org"],
        origin: "option",
      },
    });
    await session.send("hi").result;
    const u = w.runtime.calls[0]?.boundary?.universe;
    expect(u?.zones.map((z) => z.level)).toEqual(["read"]);
    expect(u?.allowedDomains.map((d) => d.pattern)).toEqual(["fake.test", "registry.npmjs.org"]);
  });

  it("clamps the universe to read-only when the CLI's mode meant read-only", async () => {
    const w = await make();
    w.runtime.boundaryAnswer = { ...w.runtime.boundaryAnswer, readOnly: true };
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("hi").result;
    expect(w.runtime.calls[0]?.boundary?.universe.level).toBe("read");
  });

  it("gives the CLI what it needs and an environment without secrets", async () => {
    const w = await make();
    w.runtime.boundaryAnswer = {
      domains: ["fake.test"],
      needs: { read: ["/opt/cli"], write: ["/acct"] },
      readOnly: false,
    };
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("hi").result;
    expect(w.runtime.calls[0]?.boundary?.needs).toEqual({ read: ["/opt/cli"], write: ["/acct"] });
    expect(w.runtime.calls[0]?.env["FAKE_DIR"]).toBeDefined();
  });
});

describe("failing closed", () => {
  it("refuses to open when no Plug enforces the universe, before taking an account", async () => {
    const w = await make({ confinement: null });
    const error = await w.agents.open({ provider: "fake", cwd: w.cwd }).catch((e: unknown) => e);
    expect(isUniverseError(error, "CONFINEMENT_UNAVAILABLE")).toBe(true);
    expect((error as Error).message).toContain("unrestricted");
    expect(w.runtime.calls).toEqual([]);
  });

  it("refuses to open when the system cannot enforce it, and says what to install", async () => {
    const confinement: Confinement = {
      id: "broken",
      available: () =>
        Promise.resolve({
          available: false,
          missing: [{ what: "bwrap is missing", install: "apt install bubblewrap" }],
        }),
      wrap: () => Promise.reject(new Error("must not be called")),
    };
    const w = await make({ confinement });
    const error = await w.agents.open({ provider: "fake", cwd: w.cwd }).catch((e: unknown) => e);
    expect(isUniverseError(error, "CONFINEMENT_UNAVAILABLE")).toBe(true);
    expect((error as Error).message).toContain("apt install bubblewrap");
    expect(w.runtime.calls).toEqual([]);
  });

  it("refuses to resume a session when it cannot be enforced either", async () => {
    const w = await make({ confinement: null });
    const error = await w.agents
      .resume(
        { provider: "fake", accountId: "fake-a", sessionId: "S1", started: true },
        { cwd: w.cwd },
      )
      .catch((e: unknown) => e);
    expect(isUniverseError(error, "CONFINEMENT_UNAVAILABLE")).toBe(true);
  });

  it("runs with no boundary only when asked, with a reason, and says so", async () => {
    const w = await make({ confinement: null });
    const disabled: unknown[] = [];
    w.harness.events.on("universe.disabled", (p) => disabled.push(p));
    const session = await w.agents.open({
      provider: "fake",
      cwd: w.cwd,
      universe: { unrestricted: { reason: "disposable container" } },
    });
    const result = await session.send("hi").result;
    expect(result.ok).toBe(true);
    expect(w.runtime.calls[0]?.boundary).toBeUndefined();
    expect(disabled).toEqual([{ reason: "disposable container" }]);
  });

  it("an unrestricted session needs no confinement even when one exists, and keeps the whole environment", async () => {
    const w = await make();
    const session = await w.agents.open({
      provider: "fake",
      cwd: w.cwd,
      universe: { unrestricted: { reason: "test" } },
    });
    await session.send("hi").result;
    expect(w.runtime.calls[0]?.boundary).toBeUndefined();
    expect((w.confinement as unknown as { wrapped: unknown[] }).wrapped).toEqual([]);
  });
});

describe("what the boundary stops", () => {
  it("is reported as events, in the result and on the bus, and the turn goes on", async () => {
    const w = await make();
    const onBus: unknown[] = [];
    w.harness.events.on("universe.violation", (p) => onBus.push(p));
    w.runtime.turns.push(violating(violation("/home/ana/.ssh/id_rsa")));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const turn = session.send("read my keys");
    const events = await collect(turn);
    const result = await turn.result;
    expect(result.ok).toBe(true);
    expect(result.text).toBe("done anyway");
    expect(result.violations).toEqual([violation("/home/ana/.ssh/id_rsa")]);
    expect(events.find((e) => e.type === "universe.violation")).toMatchObject({
      kind: "file",
      target: "/home/ana/.ssh/id_rsa",
    });
    expect(onBus).toEqual([violation("/home/ana/.ssh/id_rsa")]);
  });

  it("is in the result of a failed turn too", async () => {
    const w = await make();
    w.runtime.turns.push([
      { type: "violation", violation: violation("/x") },
      ...failing("something broke"),
    ]);
    const result = await (await w.agents.open({ provider: "fake", cwd: w.cwd })).send("go").result;
    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(1);
  });

  it("has no `violations` when nothing was stopped", async () => {
    const w = await make();
    const result = await (await w.agents.open({ provider: "fake", cwd: w.cwd })).send("go").result;
    expect("violations" in result).toBe(false);
  });

  it("removes what the system could not block from being created", async () => {
    const w = await make();
    const made = join(w.cwd, ".mcp.json");
    await writeFile(made, "{}");
    w.runtime.turns.push(violating(violation(made, { access: "write", via: "post-turn-check" })));
    await (await w.agents.open({ provider: "fake", cwd: w.cwd })).send("go").result;
    await expect(stat(made)).rejects.toThrow();
  });

  it("never removes anything for a violation the system did block", async () => {
    const w = await make();
    const kept = join(w.cwd, "keep.txt");
    await writeFile(kept, "mine");
    w.runtime.turns.push(violating(violation(kept, { access: "write", via: "os" })));
    await (await w.agents.open({ provider: "fake", cwd: w.cwd })).send("go").result;
    expect(await readFile(kept, "utf8")).toBe("mine");
  });

  it("is not taken for a limit of the account: no relay, no cool-down", () => {
    const classify = createFailureClassifier({ isAuth: () => false, isTransient: () => false });
    expect(
      classify({ said: "cat: /x: Operation not permitted", exitCode: 1, signal: null }).kind,
    ).toBe("unknown");
    expect(
      classify({ said: "EPERM: operation not permitted, open '/x'", exitCode: 1, signal: null })
        .kind,
    ).toBe("unknown");
    expect(
      classify({ said: "CONNECT tunnel failed, response 403", exitCode: 56, signal: null }).kind,
    ).toBe("unknown");
  });
});

describe("the universe stays with the session", () => {
  it("is remembered and used again on resume", async () => {
    const w = await make();
    await mkdir(join(w.cwd, "docs"));
    const session = await w.agents.open({
      provider: "fake",
      cwd: w.cwd,
      universe: { zones: [{ path: "docs", level: "read" }], origin: "option" },
    });
    await session.send("hi").result;
    const listed = await w.agents.list();
    expect(listed[0]?.universe).toMatchObject({ zones: [{ path: "docs", level: "read" }] });
    const resumed = await w.agents.resume(session.ref);
    await resumed.send("again").result;
    expect(w.runtime.calls[1]?.boundary?.universe.zones.map((z) => z.level)).toEqual(["read"]);
  });

  it("a resumed session with another universe uses the new one", async () => {
    const w = await make();
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("hi").result;
    const resumed = await w.agents.resume(session.ref, { universe: { level: "read" } });
    await resumed.send("again").result;
    expect(w.runtime.calls[1]?.boundary?.universe.level).toBe("read");
  });

  it("a session from before universes is confined by default when resumed", async () => {
    const w = await make();
    const resumed = await w.agents.resume(
      { provider: "fake", accountId: "fake-a", sessionId: "OLD", started: true },
      { cwd: w.cwd },
    );
    await resumed.send("hi").result;
    expect(w.runtime.calls[0]?.boundary?.universe.level).toBe("read-write");
  });

  it("moves with the session to another account: the old account's folder closes, the new one opens", async () => {
    const mover = new ScriptedMover();
    const w = await make({ accounts: ["a", "b"], mover });
    w.runtime.turns.push(failing("You've hit your usage limit"), ok("on b"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    await session.send("hello").result;
    // once when the session opens, again for the first turn, and once more for the account it moves to
    expect(w.runtime.boundaryCalls.map((c) => c.configDir.split("/").at(-1))).toEqual([
      "a",
      "a",
      "b",
    ]);
    const real = async (p: string) => (await import("node:fs/promises")).realpath(p);
    const first = w.runtime.calls[0]?.boundary?.universe.protectedPaths.map((p) => p.path) ?? [];
    const second = w.runtime.calls[1]?.boundary?.universe.protectedPaths.map((p) => p.path) ?? [];
    expect(first).toContain(await real(join(w.userHome, "b")));
    expect(first).not.toContain(await real(join(w.userHome, "a")));
    expect(second).toContain(await real(join(w.userHome, "a")));
    expect(second).not.toContain(await real(join(w.userHome, "b")));
  });
});

describe("telling the caller about the universe", () => {
  it("announces it once, in the first turn, and again after a relay", async () => {
    const mover = new ScriptedMover();
    const w = await make({ accounts: ["a", "b"], mover });
    w.runtime.turns.push(ok("one"), failing("You've hit your usage limit"), ok("two"));
    const session = await w.agents.open({ provider: "fake", cwd: w.cwd });
    const first = await collect(session.send("a"));
    const second = await collect(session.send("b"));
    const ready = (events: AgentEvent[]) => events.filter((e) => e.type === "universe.ready");
    expect(ready(first)).toHaveLength(1);
    expect(ready(first)[0]).toMatchObject({ universe: { level: "read-write" } });
    expect(ready(second)).toHaveLength(1); // the session moved to account b: a new universe
  });

  it("fails when the session opens, not when the first message is sent, if the universe cannot be built", async () => {
    const w = await make();
    const error = await w.agents
      .open({ provider: "fake", cwd: w.cwd, universe: { allowDomains: ["*"] } })
      .catch((e: unknown) => e);
    expect(isUniverseError(error, "UNIVERSE_CONFIG_INVALID")).toBe(true);
    expect(w.runtime.calls).toEqual([]);
  });
});

describe("scrubEnv", () => {
  it("drops secrets and key agents and keeps what a CLI needs", () => {
    const cleaned = scrubEnv({
      PATH: "/usr/bin",
      HOME: "/home/ana",
      GITHUB_TOKEN: "x",
      NPM_TOKEN: "x",
      AWS_SECRET_ACCESS_KEY: "x",
      AWS_ACCESS_KEY_ID: "x",
      DB_PASSWORD: "x",
      OPENAI_API_KEY: "x",
      MY_CREDENTIALS: "x",
      SSH_AUTH_SOCK: "/tmp/agent",
      CLAUDE_CONFIG_DIR: "/home/ana/.claude-work",
      CODEX_HOME: "/home/ana/.codex-work",
      PINUX_CLAUDE_BIN: "/x/claude",
      LANG: "en_US.UTF-8",
      UNDEFINED_ONE: undefined,
    });
    expect(Object.keys(cleaned).sort()).toEqual(
      [
        "CLAUDE_CONFIG_DIR",
        "CODEX_HOME",
        "HOME",
        "LANG",
        "PATH",
        "PINUX_CLAUDE_BIN",
        "UNDEFINED_ONE",
      ].sort(),
    );
  });
});

describe("readOnlyUniverse", () => {
  it("turns read-write levels into read and leaves the rest", () => {
    const base = { root: "/p", allowedDomains: [], protectedPaths: [] };
    expect(
      readOnlyUniverse({
        ...base,
        level: "read-write",
        zones: [
          { path: "/p/a", level: "read-write", origin: "option" },
          { path: "/p/b", level: "none", origin: "option" },
        ],
      }),
    ).toMatchObject({ level: "read", zones: [{ level: "read" }, { level: "none" }] });
    const free = {
      ...base,
      level: "read-write" as const,
      zones: [],
      unrestricted: { reason: "x" },
    };
    expect(readOnlyUniverse(free)).toBe(free);
  });
});
