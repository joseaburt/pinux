import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { bind, definePlug, type Harness, type HarnessEvent } from "@pinux/harness";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AccountPoolPort,
  AccountSelectorPort,
  LruRoundRobinSelector,
  isAccountsError,
  type AccountPool,
  type Accounts,
} from "../src/index.js";
import { makeAccountDir, startHarness, tempDir } from "./helpers/fake-provider.js";

const run = promisify(execFile);
const clock = { at: new Date("2026-11-28T12:00:00.000Z") };
const advance = (minutes: number): void => {
  clock.at = new Date(clock.at.getTime() + minutes * 60_000);
};
let home: string;
let userHome: string;
let harness: Harness;
let accounts: Accounts;
let pool: AccountPool;
let events: HarnessEvent[];

async function addSignedIn(label: string): Promise<string> {
  const dir = await makeAccountDir(userHome, label, `${label}@example.com`);
  await accounts.add({ provider: "fake", label, configDir: dir });
  return dir;
}

beforeEach(async () => {
  clock.at = new Date("2026-11-28T12:00:00.000Z");
  home = await tempDir();
  userHome = await tempDir("pinux-user-");
  ({ harness, accounts } = await startHarness(home, undefined, { now: () => clock.at }));
  pool = harness.get(AccountPoolPort);
  events = [];
  harness.events.onAny("accounts.*", (e) => events.push(e));
});
afterEach(async () => {
  await harness.stop();
  await rm(home, { recursive: true, force: true });
  await rm(userHome, { recursive: true, force: true });
});

const acquireIds = async (
  n: number,
  query = { provider: "fake" },
): Promise<(string | undefined)[]> => {
  const ids: (string | undefined)[] = [];
  for (let i = 0; i < n; i++) ids.push((await pool.acquire(query))?.accountId);
  return ids;
};
const names = (): string[] => events.map((e) => e.name).filter((n) => n !== "accounts.added");

describe("distribution", () => {
  it("shares work round-robin: 9 acquisitions over 3 accounts give 3 each", async () => {
    for (const label of ["a", "b", "c"]) await addSignedIn(label);
    const ids = await acquireIds(9);
    expect(ids.slice(0, 3)).toEqual(["fake-a", "fake-b", "fake-c"]);
    for (const id of ["fake-a", "fake-b", "fake-c"])
      expect(ids.filter((x) => x === id)).toHaveLength(3);
  });

  it("returns null when there is no account of the provider", async () => {
    expect(await pool.acquire({ provider: "fake" })).toBeNull();
    await addSignedIn("a");
    expect(await pool.acquire({ provider: "other" })).toBeNull();
  });

  it("gives the environment of the account, without billing variables", async () => {
    const dir = await addSignedIn("a");
    const lease = await pool.acquire({ provider: "fake" });
    expect(lease).toEqual({
      accountId: "fake-a",
      provider: "fake",
      env: expect.objectContaining({ FAKE_DIR: dir }) as never,
    });
  });

  it("gives three simultaneous acquisitions three different accounts", async () => {
    for (const label of ["a", "b", "c"]) await addSignedIn(label);
    const leases = await Promise.all([1, 2, 3].map(() => pool.acquire({ provider: "fake" })));
    expect(new Set(leases.map((l) => l?.accountId)).size).toBe(3);
  });

  it("honours pin and exclude, and never replaces a pinned account", async () => {
    for (const label of ["a", "b", "c"]) await addSignedIn(label);
    expect(await acquireIds(3, { provider: "fake", pin: "fake-b" } as never)).toEqual([
      "fake-b",
      "fake-b",
      "fake-b",
    ]);
    expect(
      (await pool.acquire({ provider: "fake", exclude: ["fake-a", "fake-c"] }))?.accountId,
    ).toBe("fake-b");
    expect(await pool.acquire({ provider: "fake", pin: "fake-zzz" })).toBeNull();
    await pool.pause("fake-b");
    expect(await pool.acquire({ provider: "fake", pin: "fake-b" })).toBeNull();
  });

  it("skips disabled accounts and accounts that are signed out", async () => {
    await addSignedIn("a");
    await addSignedIn("b");
    await accounts.disable("fake-a");
    expect(await acquireIds(2)).toEqual(["fake-b", "fake-b"]);
    const dir = (await accounts.get("fake-b")).configDir;
    await rm(join(dir, "session"));
    expect(await pool.acquire({ provider: "fake" })).toBeNull();
    expect((await pool.status()).map((s) => s.state)).toEqual(["disabled", "logged-out"]);
  });

  it("accepts a different selector strategy through a plug", async () => {
    const newest = definePlug({
      name: "newest-first",
      provides: [bind(AccountSelectorPort, { pick: (c) => c.at(-1) ?? null })],
    });
    await harness.stop();
    ({ harness, accounts } = await startHarness(home, undefined, { plugs: [newest] }));
    pool = harness.get(AccountPoolPort);
    for (const label of ["a", "b"]) await addSignedIn(label);
    expect(await acquireIds(2)).toEqual(["fake-b", "fake-b"]);
  });

  it("has an LRU selector that returns nothing for no candidates", () => {
    expect(new LruRoundRobinSelector().pick([])).toBeNull();
  });
});

describe("warning", () => {
  it("puts an account above 75 % at the end of the queue, but never skips it", async () => {
    const a = await addSignedIn("a");
    await addSignedIn("b");
    await writeFile(
      join(a, "usage.json"),
      JSON.stringify({
        fetchedAt: "2026-11-28T11:00:00.000Z",
        fiveHour: { percent: 82, resetsAt: "2026-11-28T15:00:00.000Z" },
        sevenDay: null,
      }),
    );
    expect(await acquireIds(3)).toEqual(["fake-b", "fake-b", "fake-b"]);
    expect((await pool.status())[0]).toMatchObject({
      id: "fake-a",
      state: "warning",
      window: "fiveHour",
      percent: 82,
      until: "2026-11-28T15:00:00.000Z",
    });
    await accounts.disable("fake-b");
    expect((await pool.acquire({ provider: "fake" }))?.accountId).toBe("fake-a");
  });

  it("stops counting the warning once its window has reset", async () => {
    const a = await addSignedIn("a");
    await writeFile(
      join(a, "usage.json"),
      JSON.stringify({
        fetchedAt: "2026-11-28T11:00:00.000Z",
        fiveHour: { percent: 90, resetsAt: "2026-11-28T13:00:00.000Z" },
        sevenDay: { percent: 10, resetsAt: null },
      }),
    );
    expect((await pool.status())[0]?.state).toBe("warning");
    advance(120);
    expect((await pool.status())[0]?.state).toBe("ready");
  });
});

describe("cool-downs", () => {
  beforeEach(async () => {
    for (const label of ["a", "b"]) await addSignedIn(label);
  });

  it("keeps an account out until the reset time read from the message, then brings it back", async () => {
    await pool.reportLimit("fake-a", {
      kind: "limit",
      message: "You've hit your limit · resets 3pm",
    });
    const status = (await pool.status())[0];
    expect(status?.state).toBe("cooling");
    expect(new Date(status?.until ?? "").getHours()).toBe(15);
    expect(await acquireIds(3)).toEqual(["fake-b", "fake-b", "fake-b"]);
    advance(24 * 60);
    expect((await pool.status())[0]?.state).toBe("ready");
    expect((await pool.acquire({ provider: "fake" }))?.accountId).toBe("fake-a");
  });

  it("uses the reset time the caller already knows", async () => {
    await pool.reportLimit("fake-a", { kind: "limit", resetsAt: "2026-11-28T14:00:00.000Z" });
    expect((await pool.status())[0]?.until).toBe("2026-11-28T14:00:00.000Z");
  });

  it.each([
    ["a limit without a readable time", { kind: "limit" as const, message: "no time here" }, 30],
    [
      "a limit with a time in the past",
      { kind: "limit" as const, resetsAt: "2020-01-01T00:00:00.000Z" },
      30,
    ],
    ["a billing problem", { kind: "account" as const, message: "payment is past due" }, 6 * 60],
    ["a signed-out account", { kind: "auth" as const }, 30],
  ])("uses the default period for %s", async (_name, report, minutes) => {
    await pool.reportLimit("fake-a", report);
    const status = (await pool.status())[0];
    expect(status?.state).toBe(report.kind === "auth" ? "logged-out" : "cooling");
    expect(Date.parse(status?.until ?? "") - clock.at.getTime()).toBe(minutes * 60_000);
    expect((await pool.acquire({ provider: "fake" }))?.accountId).toBe("fake-b");
  });

  it("clears the cool-down when the account works again", async () => {
    await pool.reportLimit("fake-a", { kind: "limit" });
    await pool.reportSuccess("fake-a");
    expect((await pool.status())[0]?.state).toBe("ready");
    await pool.reportSuccess("fake-a");
    expect(names().filter((n) => n === "accounts.cooldown.ended")).toHaveLength(1);
  });

  it("emits events when a cool-down starts and when it ends on sweep", async () => {
    await pool.reportLimit("fake-a", { kind: "limit" });
    advance(31);
    await (pool as unknown as { sweep(): Promise<void> }).sweep();
    expect(events.map((e) => e.name)).toEqual(
      expect.arrayContaining(["accounts.cooldown.started", "accounts.cooldown.ended"]),
    );
    expect((await pool.status())[0]?.state).toBe("ready");
  });

  it("reports the first time an account of the provider is usable again", async () => {
    expect(await pool.firstAvailableAt("fake")).toBeNull();
    await pool.reportLimit("fake-a", { kind: "limit", resetsAt: "2026-11-28T15:00:00.000Z" });
    await pool.reportLimit("fake-b", { kind: "limit", resetsAt: "2026-11-28T14:00:00.000Z" });
    expect(await pool.firstAvailableAt("fake")).toBe("2026-11-28T14:00:00.000Z");
    await pool.pause("fake-a");
    await accounts.disable("fake-b");
    expect(await pool.firstAvailableAt("fake")).toBeNull();
  });

  it("rejects reports about an unknown account", async () => {
    await expect(pool.reportLimit("fake-zzz", { kind: "limit" })).rejects.toThrow(/No account/);
    await expect(pool.reportSuccess("fake-zzz")).rejects.toThrow(/No account/);
  });
});

describe("pause and resume", () => {
  beforeEach(async () => {
    for (const label of ["a", "b"]) await addSignedIn(label);
  });

  it("pauses until a time and expires by itself", async () => {
    await pool.pause("fake-a", new Date("2026-11-28T13:00:00.000Z"));
    expect(await acquireIds(2)).toEqual(["fake-b", "fake-b"]);
    expect((await pool.status())[0]).toMatchObject({
      state: "paused",
      until: "2026-11-28T13:00:00.000Z",
    });
    advance(61);
    expect((await pool.status())[0]?.state).toBe("ready");
    await (pool as unknown as { sweep(): Promise<void> }).sweep();
    expect(names()).toEqual(["accounts.paused", "accounts.resumed"]);
  });

  it("pauses with no end until resumed", async () => {
    await pool.pause("fake-a");
    advance(24 * 60 * 30);
    expect((await pool.status())[0]).toEqual({
      id: "fake-a",
      provider: "fake",
      state: "paused",
      lastUsedAt: null,
    });
    await pool.resume("fake-a");
    await pool.resume("fake-a");
    expect((await pool.status())[0]?.state).toBe("ready");
    expect(names()).toEqual(["accounts.paused", "accounts.resumed"]);
  });

  it("rejects an end time that is not in the future, and unknown accounts", async () => {
    const error = await pool
      .pause("fake-a", new Date("2026-11-28T11:00:00.000Z"))
      .catch((e: unknown) => e);
    expect(isAccountsError(error, "INVALID_UNTIL")).toBe(true);
    await expect(pool.pause("fake-zzz")).rejects.toThrow(/No account/);
    await expect(pool.resume("fake-zzz")).rejects.toThrow(/No account/);
  });
});

describe("resume lifts every hold", () => {
  const BILLING =
    "Claude Code can't use your Claude subscription, usually because a payment is past due";
  beforeEach(async () => {
    for (const label of ["a", "b"]) await addSignedIn(label);
  });

  it("says why an account is cooling: a usage limit or billing, with what the CLI said", async () => {
    await pool.reportLimit("fake-a", { kind: "account", message: BILLING });
    await pool.reportLimit("fake-b", { kind: "limit" });
    const [a, b] = await pool.status();
    expect(a).toMatchObject({ state: "cooling", cooldown: { kind: "account", message: BILLING } });
    expect(b).toMatchObject({ state: "cooling", cooldown: { kind: "limit" } });
    expect(b?.cooldown).not.toHaveProperty("message");
  });

  it("brings back an account set aside for billing, and tells what it lifted", async () => {
    await pool.reportLimit("fake-a", { kind: "account", message: BILLING });
    const until = (await pool.status())[0]?.until;
    expect(await pool.resume("fake-a")).toEqual({
      cooldown: { kind: "account", until, message: BILLING },
    });
    expect((await pool.status())[0]?.state).toBe("ready");
    expect((await pool.acquire({ provider: "fake", pin: "fake-a" }))?.accountId).toBe("fake-a");
    expect(names()).toEqual(["accounts.cooldown.started", "accounts.cooldown.ended"]);
  });

  it("brings back an account after a usage limit", async () => {
    await pool.reportLimit("fake-a", { kind: "limit", resetsAt: "2026-11-28T15:00:00.000Z" });
    expect(await pool.resume("fake-a")).toEqual({
      cooldown: { kind: "limit", until: "2026-11-28T15:00:00.000Z" },
    });
    expect((await pool.status())[0]?.state).toBe("ready");
  });

  it("lifts the signed-out hold of an account that is signed in", async () => {
    await pool.reportLimit("fake-a", { kind: "auth" });
    expect((await pool.status())[0]?.state).toBe("logged-out");
    expect(await pool.resume("fake-a")).toEqual({ auth: { until: "2026-11-28T12:30:00.000Z" } });
    expect((await pool.status())[0]?.state).toBe("ready");
  });

  it("lifts a pause and a cool-down at once, and reports only holds still in force", async () => {
    await pool.reportLimit("fake-a", { kind: "limit" });
    await pool.pause("fake-a", new Date("2026-11-28T20:00:00.000Z"));
    advance(31); // the 30-minute cool-down already ended; the pause did not
    expect(await pool.resume("fake-a")).toEqual({ pause: { until: "2026-11-28T20:00:00.000Z" } });
    expect((await pool.status())[0]?.state).toBe("ready");
  });

  it("says when nothing held the account, without events", async () => {
    expect(await pool.resume("fake-a")).toEqual({});
    expect(names()).toEqual([]);
  });
});

describe("secrets in what the CLI said", () => {
  const TOKEN = `sk-ant-api03-${"A".repeat(40)}`;
  const poolFile = (): string => join(home, "state", "accounts", "pool.json");
  beforeEach(async () => {
    await addSignedIn("a");
  });

  it("masks them before storing the message, and never hands them out", async () => {
    await pool.reportLimit("fake-a", { kind: "limit", message: `limit hit, token ${TOKEN}` });
    expect(await readFile(poolFile(), "utf8")).not.toContain(TOKEN);
    const status = (await pool.status())[0];
    expect(status?.cooldown?.message).toBe("limit hit, token [REDACTED]");
    expect(JSON.stringify(await pool.resume("fake-a"))).not.toContain(TOKEN);
  });

  it("masks a token that the 300-character cut would split", async () => {
    await pool.reportLimit("fake-a", { kind: "limit", message: `${"x".repeat(280)} ${TOKEN}` });
    const stored = await readFile(poolFile(), "utf8");
    expect(stored).not.toContain("sk-ant-api03-AAAA");
    expect(stored).toContain("[REDACTED]");
  });

  it("masks a message an earlier version stored raw", async () => {
    await pool.reportLimit("fake-a", { kind: "limit", message: "placeholder" });
    const stored = JSON.parse(await readFile(poolFile(), "utf8")) as {
      data: { accounts: Record<string, { cooldown: { message: string } }> };
    };
    const entry = stored.data.accounts["fake-a"];
    if (!entry) throw new Error("the cool-down was not stored");
    entry.cooldown.message = `limit hit, token ${TOKEN}`;
    await writeFile(poolFile(), JSON.stringify(stored));

    expect(JSON.stringify(await pool.status())).not.toContain(TOKEN);
    expect(JSON.stringify(await pool.resume("fake-a"))).not.toContain(TOKEN);
  });
});

describe("remove and add start clean", () => {
  it("does not hand a cool-down, a pause or tokens to a new account with the same id", async () => {
    await addSignedIn("dos");
    expect((await pool.acquire({ provider: "fake" }))?.accountId).toBe("fake-dos");
    await pool.reportLimit("fake-dos", { kind: "account", message: "payment is past due" });
    await accounts.recordTokenUsage("fake-dos", "m", { input: 1000, output: 50 });
    await accounts.remove("fake-dos");

    // The same label, on another folder: another account.
    const dir = await makeAccountDir(userHome, "other", "other@example.com");
    await accounts.add({ provider: "fake", label: "dos", configDir: dir });
    expect((await pool.status())[0]).toEqual({
      id: "fake-dos",
      provider: "fake",
      state: "ready",
      lastUsedAt: null,
    });
    expect(await accounts.tokenUsage("fake-dos")).toEqual({});
  });

  it("starts clean even when an earlier version left state behind on remove", async () => {
    await addSignedIn("dos");
    await pool.pause("fake-dos");
    await accounts.recordTokenUsage("fake-dos", "m", { input: 1 });
    // What `remove` used to do: drop only the registration.
    const file = join(home, "state", "accounts", "registry.json");
    const stored = JSON.parse(await readFile(file, "utf8")) as { data: { accounts: unknown[] } };
    stored.data.accounts = [];
    await writeFile(file, JSON.stringify(stored));

    await addSignedIn("dos");
    expect((await pool.status())[0]?.state).toBe("ready");
    expect(await accounts.tokenUsage("fake-dos")).toEqual({});
  });
});

describe("sweep and timers", () => {
  it("does nothing when nothing has ended", async () => {
    await addSignedIn("a");
    await pool.pause("fake-a");
    await (pool as unknown as { sweep(): Promise<void> }).sweep();
    expect(names()).toEqual(["accounts.paused"]);
  });

  it("restarts and survives: the state persists across harness restarts", async () => {
    await addSignedIn("a");
    await pool.reportLimit("fake-a", { kind: "limit", resetsAt: "2026-11-28T14:00:00.000Z" });
    await harness.stop();
    ({ harness, accounts } = await startHarness(home, undefined, { now: () => clock.at }));
    pool = harness.get(AccountPoolPort);
    expect((await pool.status())[0]?.state).toBe("cooling");
  });
});

describe("two processes", () => {
  it("never hand the same account to two processes at the same time, and keep the share even", async () => {
    for (const label of ["a", "b", "c"]) await addSignedIn(label);
    const script = join(import.meta.dirname, "helpers", "acquire.mjs");
    const [one, two] = await Promise.all([
      run("node", [script, home, "6"]),
      run("node", [script, home, "6"]),
    ]);
    const all = [...(JSON.parse(one.stdout) as string[]), ...(JSON.parse(two.stdout) as string[])];
    for (const id of ["fake-a", "fake-b", "fake-c"])
      expect(
        all.filter((x) => x === id),
        id,
      ).toHaveLength(4);
  }, 60_000);
});
