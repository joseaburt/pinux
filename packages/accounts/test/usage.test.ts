import { execFile } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Harness } from "@pinux/harness";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isAccountsError, type Accounts, type AccountsErrorCode } from "../src/index.js";
import { makeAccountDir, startHarness, tempDir } from "./helpers/fake-provider.js";

const run = promisify(execFile);
const NOW = new Date("2026-11-28T12:00:00.000Z");
let home: string;
let userHome: string;
let harness: Harness;
let accounts: Accounts;
let dir: string;

beforeEach(async () => {
  home = await tempDir();
  userHome = await tempDir("pinux-user-");
  ({ harness, accounts } = await startHarness(home, undefined, { now: () => NOW }));
  dir = await makeAccountDir(userHome, "work", "ana@example.com");
  await accounts.add({ provider: "fake", label: "work", configDir: dir });
});
afterEach(async () => {
  await harness.stop();
  await rm(home, { recursive: true, force: true });
  await rm(userHome, { recursive: true, force: true });
});

const errorCode = async (promise: Promise<unknown>): Promise<AccountsErrorCode | "no error"> => {
  try {
    await promise;
    return "no error";
  } catch (error) {
    if (isAccountsError(error)) return error.code;
    throw error;
  }
};

describe("usage", () => {
  it("marks a window as expired once its reset time has passed, without changing the percent", async () => {
    await writeFile(
      join(dir, "usage.json"),
      JSON.stringify({
        fetchedAt: "2026-11-28T08:00:00.000Z",
        fiveHour: { percent: 80, resetsAt: "2026-11-28T11:00:00.000Z" },
        sevenDay: { percent: 20, resetsAt: "2026-12-01T00:00:00.000Z" },
      }),
    );
    expect(await accounts.usage("fake-work")).toEqual({
      status: "ok",
      fetchedAt: "2026-11-28T08:00:00.000Z",
      fiveHour: { percent: 80, resetsAt: "2026-11-28T11:00:00.000Z", expired: true },
      sevenDay: { percent: 20, resetsAt: "2026-12-01T00:00:00.000Z", expired: false },
      source: "fake",
    });
  });

  it("keeps a missing window and a window without reset time", async () => {
    await writeFile(
      join(dir, "usage.json"),
      JSON.stringify({
        fetchedAt: "2026-11-28T08:00:00.000Z",
        fiveHour: null,
        sevenDay: { percent: 1, resetsAt: null },
      }),
    );
    expect(await accounts.usage("fake-work")).toMatchObject({
      fiveHour: null,
      sevenDay: { percent: 1, resetsAt: null, expired: false },
    });
  });

  it("says why when there is no reading, and never guesses", async () => {
    expect(await accounts.usage("fake-work")).toEqual({
      status: "unavailable",
      reason: "No usage.json in this folder.",
      source: "fake",
    });
  });

  it("reports a provider without a usage reader as unavailable", async () => {
    const { AccountRegistry } = await import("../src/index.js");
    const { fakeProvider } = await import("./helpers/fake-provider.js");
    const registry = new AccountRegistry({
      state: {
        read: () =>
          Promise.resolve({
            accounts: [
              {
                id: "fake-work",
                provider: "fake",
                label: "work",
                configDir: dir,
                order: 1,
                enabled: true,
                createdAt: "x",
              },
            ],
          }),
      } as never,
      events: undefined as never,
      home,
      providers: [fakeProvider()],
    });
    const usage = await registry.usage("fake-work");
    expect(usage.status).toBe("unavailable");
    expect(JSON.stringify(usage)).toContain("No usage reader");
    expect(await registry.activity("fake-work")).toEqual({ sessions: 0, lastActivityAt: null });
  });

  it("answers for an unknown account with a typed error", async () => {
    expect(await errorCode(accounts.usage("fake-zzz"))).toBe("ACCOUNT_NOT_FOUND");
    expect(await errorCode(accounts.activity("fake-zzz"))).toBe("ACCOUNT_NOT_FOUND");
  });

  it("reports activity", async () => {
    await writeFile(join(dir, "a.session"), "");
    expect(await accounts.activity("fake-work")).toEqual({
      sessions: 1,
      lastActivityAt: "2026-01-01T00:00:00.000Z",
    });
  });
});

describe("token usage", () => {
  it("starts empty", async () => {
    expect(await accounts.tokenUsage("fake-work")).toEqual({});
  });

  it("sets the dictionary, then adds to it", async () => {
    await accounts.setTokenUsage("fake-work", {
      m1: { input: 10, output: 5, cacheRead: 100, cacheWrite: 0 },
    });
    expect(await accounts.recordTokenUsage("fake-work", "m1", { input: 2, output: 1 })).toEqual({
      input: 12,
      output: 6,
      cacheRead: 100,
      cacheWrite: 0,
    });
    expect(await accounts.recordTokenUsage("fake-work", "m2", { cacheWrite: 7 })).toEqual({
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 7,
    });
    expect(Object.keys(await accounts.tokenUsage("fake-work")).sort()).toEqual(["m1", "m2"]);
  });

  it("setting overwrites everything, so it can reset to zero", async () => {
    await accounts.recordTokenUsage("fake-work", "m1", { input: 5 });
    expect(await accounts.setTokenUsage("fake-work", {})).toEqual({});
    expect(await accounts.tokenUsage("fake-work")).toEqual({});
  });

  it("keeps accounts apart", async () => {
    await accounts.add({ provider: "fake", label: "other" });
    await accounts.recordTokenUsage("fake-work", "m1", { input: 5 });
    expect(await accounts.tokenUsage("fake-other")).toEqual({});
  });

  it("returns copies, so changing the result does not change the stored value", async () => {
    await accounts.recordTokenUsage("fake-work", "m1", { input: 5 });
    (await accounts.tokenUsage("fake-work"))["m1"] = {
      input: 999,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    };
    expect((await accounts.tokenUsage("fake-work"))["m1"]?.input).toBe(5);
  });

  it.each([
    ["a negative number", { m: { input: -1, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    ["a fraction", { m: { input: 1.5, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    ["a missing field", { m: { input: 1 } }],
    ["an empty model name", { "": { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  ])("rejects %s when setting", async (_name, usage) => {
    expect(await errorCode(accounts.setTokenUsage("fake-work", usage as never))).toBe(
      "INVALID_TOKEN_USAGE",
    );
  });

  it("rejects an invalid delta or an empty model when recording", async () => {
    expect(await errorCode(accounts.recordTokenUsage("fake-work", "m", { input: -1 }))).toBe(
      "INVALID_TOKEN_USAGE",
    );
    expect(await errorCode(accounts.recordTokenUsage("fake-work", "m", { output: 0.5 }))).toBe(
      "INVALID_TOKEN_USAGE",
    );
    expect(await errorCode(accounts.recordTokenUsage("fake-work", "", { input: 1 }))).toBe(
      "INVALID_TOKEN_USAGE",
    );
    expect(await accounts.tokenUsage("fake-work")).toEqual({});
  });

  it("answers for an unknown account with a typed error", async () => {
    expect(await errorCode(accounts.tokenUsage("fake-zzz"))).toBe("ACCOUNT_NOT_FOUND");
    expect(await errorCode(accounts.setTokenUsage("fake-zzz", {}))).toBe("ACCOUNT_NOT_FOUND");
    expect(await errorCode(accounts.recordTokenUsage("fake-zzz", "m", { input: 1 }))).toBe(
      "ACCOUNT_NOT_FOUND",
    );
  });

  it("emits an event for each recording", async () => {
    const seen: string[] = [];
    harness.events.on("accounts.tokens.recorded", (p) => seen.push(`${p.account}:${p.model}`));
    await accounts.recordTokenUsage("fake-work", "m1", { input: 1 });
    expect(seen).toEqual(["fake-work:m1"]);
  });

  it("does not lose tokens when two processes record at the same time", async () => {
    const script = join(import.meta.dirname, "helpers", "record-tokens.mjs");
    await Promise.all([
      run("node", [script, home, userHome, "15"]),
      run("node", [script, home, userHome, "15"]),
    ]);
    expect(await accounts.tokenUsage("fake-work")).toEqual({
      shared: { input: 30, output: 60, cacheRead: 0, cacheWrite: 0 },
    });
  }, 30_000);
});
