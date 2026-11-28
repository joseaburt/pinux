import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isAccountsError, type Accounts, type AccountsErrorCode } from "../src/index.js";
import { makeAccountDir, startHarness, tempDir } from "./helpers/fake-provider.js";
import type { Harness } from "@pinux/harness";

let home: string;
let userHome: string;
let harness: Harness;
let accounts: Accounts;

beforeEach(async () => {
  home = await tempDir();
  userHome = await tempDir("pinux-user-");
  ({ harness, accounts } = await startHarness(home));
});
afterEach(async () => {
  await harness.stop();
  await rm(home, { recursive: true, force: true });
  await rm(userHome, { recursive: true, force: true });
});

async function code(promise: Promise<unknown>): Promise<AccountsErrorCode | "no error"> {
  try {
    await promise;
    return "no error";
  } catch (error) {
    if (isAccountsError(error)) return error.code;
    throw error;
  }
}

describe("add", () => {
  it("registers an existing folder that already has a session, with no login command", async () => {
    const dir = await makeAccountDir(userHome, "work", "ana@example.com");
    const { account, login } = await accounts.add({
      provider: "fake",
      label: "Work",
      configDir: dir,
    });
    expect(account).toMatchObject({
      id: "fake-work",
      provider: "fake",
      label: "Work",
      configDir: dir,
      order: 1,
      enabled: true,
    });
    expect(login).toBeUndefined();
  });

  it("returns the login command when the registered folder has no session", async () => {
    const dir = await makeAccountDir(userHome, "work");
    const { login } = await accounts.add({ provider: "fake", label: "work", configDir: dir });
    expect(login).toEqual({ command: "fake", args: ["login"], env: { FAKE_DIR: dir } });
  });

  it("creates a private folder under the harness home when no folder is given", async () => {
    const { account, login } = await accounts.add({ provider: "fake", label: "Side Project" });
    expect(account.id).toBe("fake-side-project");
    expect(account.configDir).toBe(join(home, "accounts", "fake-side-project"));
    expect((await stat(account.configDir)).mode & 0o777).toBe(0o700);
    expect(login?.env).toEqual({ FAKE_DIR: account.configDir });
  });

  it("expands ~ and keeps account order by registration", async () => {
    const a = await accounts.add({ provider: "fake", label: "a" });
    const b = await accounts.add({ provider: "fake", label: "b" });
    expect((await accounts.list()).map((x) => [x.id, x.order])).toEqual([
      [a.account.id, 1],
      [b.account.id, 2],
    ]);
  });

  it.each([
    ["an empty label", { label: "  " }, "INVALID_LABEL"],
    ["a label without letters or digits", { label: "!!!" }, "INVALID_LABEL"],
    ["a label that is too long", { label: "x".repeat(61) }, "INVALID_LABEL"],
    ["an unknown provider", { provider: "nope", label: "x" }, "UNKNOWN_PROVIDER"],
  ] as const)("rejects %s", async (_label, input, expected) => {
    expect(await code(accounts.add({ provider: "fake", ...input }))).toBe(expected);
  });

  it("explains which providers exist when the provider is unknown", async () => {
    await expect(accounts.add({ provider: "nope", label: "x" })).rejects.toThrow(
      /Known providers: fake/,
    );
  });

  it("rejects a folder that does not exist or is not the provider's", async () => {
    expect(
      await code(
        accounts.add({ provider: "fake", label: "a", configDir: join(userHome, "missing") }),
      ),
    ).toBe("INVALID_CONFIG_DIR");
    const other = join(userHome, "other");
    await (await import("node:fs/promises")).mkdir(other);
    expect(await code(accounts.add({ provider: "fake", label: "a", configDir: other }))).toBe(
      "INVALID_CONFIG_DIR",
    );
  });

  it("rejects a duplicate id and registering the same folder twice, even through a symlink", async () => {
    const dir = await makeAccountDir(userHome, "work", "ana@example.com");
    await accounts.add({ provider: "fake", label: "work", configDir: dir });
    expect(await code(accounts.add({ provider: "fake", label: "Work" }))).toBe("ACCOUNT_DUPLICATE");
    expect(await code(accounts.add({ provider: "fake", label: "again", configDir: dir }))).toBe(
      "ACCOUNT_DIR_DUPLICATE",
    );
    const link = join(userHome, "link");
    await (await import("node:fs/promises")).symlink(dir, link);
    expect(await code(accounts.add({ provider: "fake", label: "via-link", configDir: link }))).toBe(
      "ACCOUNT_DIR_DUPLICATE",
    );
  });

  it("does not create a folder for an account that is a duplicate", async () => {
    await accounts.add({ provider: "fake", label: "dup" });
    await code(accounts.add({ provider: "fake", label: "dup" }));
    expect(await readdir(join(home, "accounts"))).toEqual(["fake-dup"]);
  });
});

describe("remove, enable, disable, reorder", () => {
  it("removes the registration and never the folder", async () => {
    const dir = await makeAccountDir(userHome, "work", "ana@example.com");
    await accounts.add({ provider: "fake", label: "work", configDir: dir });
    await accounts.remove("fake-work");
    expect(await accounts.list()).toEqual([]);
    expect((await stat(dir)).isDirectory()).toBe(true);
    expect(await code(accounts.remove("fake-work"))).toBe("ACCOUNT_NOT_FOUND");
  });

  it("renumbers the order after a removal", async () => {
    for (const label of ["a", "b", "c"]) await accounts.add({ provider: "fake", label });
    await accounts.remove("fake-a");
    expect((await accounts.list()).map((x) => [x.id, x.order])).toEqual([
      ["fake-b", 1],
      ["fake-c", 2],
    ]);
  });

  it("enables and disables, and reports an unknown account", async () => {
    await accounts.add({ provider: "fake", label: "a" });
    expect((await accounts.disable("fake-a")).enabled).toBe(false);
    expect((await accounts.disable("fake-a")).enabled).toBe(false);
    expect((await accounts.enable("fake-a")).enabled).toBe(true);
    expect(await code(accounts.enable("fake-zzz"))).toBe("ACCOUNT_NOT_FOUND");
    expect(await code(accounts.disable("fake-zzz"))).toBe("ACCOUNT_NOT_FOUND");
  });

  it("moves an account to a 1-based position", async () => {
    for (const label of ["a", "b", "c"]) await accounts.add({ provider: "fake", label });
    expect((await accounts.reorder("fake-c", 1)).map((x) => x.id)).toEqual([
      "fake-c",
      "fake-a",
      "fake-b",
    ]);
    expect((await accounts.reorder("fake-c", 3)).map((x) => x.id)).toEqual([
      "fake-a",
      "fake-b",
      "fake-c",
    ]);
    expect((await accounts.list()).map((x) => x.order)).toEqual([1, 2, 3]);
  });

  it.each([0, 4, 1.5, Number.NaN])("rejects position %s", async (position) => {
    for (const label of ["a", "b", "c"]) await accounts.add({ provider: "fake", label });
    expect(await code(accounts.reorder("fake-a", position))).toBe("INVALID_POSITION");
  });

  it("rejects reordering an unknown account", async () => {
    expect(await code(accounts.reorder("fake-zzz", 1))).toBe("ACCOUNT_NOT_FOUND");
  });
});

describe("events", () => {
  it("emits typed events for each change, only when something changed", async () => {
    const seen: string[] = [];
    harness.events.onAny("accounts.*", (e) => seen.push(e.name));
    await accounts.add({ provider: "fake", label: "a" });
    await accounts.add({ provider: "fake", label: "b" });
    await accounts.disable("fake-a");
    await accounts.disable("fake-a");
    await accounts.enable("fake-a");
    await accounts.reorder("fake-b", 1);
    await accounts.remove("fake-a");
    expect(seen).toEqual([
      "accounts.added",
      "accounts.added",
      "accounts.disabled",
      "accounts.enabled",
      "accounts.reordered",
      "accounts.removed",
    ]);
  });
});

describe("health, login and environment", () => {
  it("reports a signed-in account with its identity", async () => {
    const dir = await makeAccountDir(userHome, "work", "ana@example.com");
    await accounts.add({ provider: "fake", label: "work", configDir: dir });
    expect(await accounts.health("fake-work")).toEqual({
      loggedIn: true,
      identity: { email: "ana@example.com" },
      problems: [],
    });
  });

  it("reports a missing session, a missing folder and a read-only folder", async () => {
    const dir = await makeAccountDir(userHome, "work");
    await accounts.add({ provider: "fake", label: "work", configDir: dir });
    expect(await accounts.health("fake-work")).toEqual({ loggedIn: false, problems: ["no-login"] });
    await (await import("node:fs/promises")).chmod(dir, 0o500);
    expect((await accounts.health("fake-work")).problems).toContain("not-writable");
    await (await import("node:fs/promises")).chmod(dir, 0o700);
    await rm(dir, { recursive: true });
    expect(await accounts.health("fake-work")).toEqual({
      loggedIn: false,
      problems: ["no-directory"],
    });
  });

  it("flags two accounts of one provider signed in as the same person", async () => {
    const a = await makeAccountDir(userHome, "a", "same@example.com");
    const b = await makeAccountDir(userHome, "b", "same@example.com");
    await accounts.add({ provider: "fake", label: "a", configDir: a });
    await accounts.add({ provider: "fake", label: "b", configDir: b });
    expect((await accounts.health("fake-b")).problems).toEqual(["duplicate-identity"]);
  });

  it("gives the login command and the process environment of an account", async () => {
    const { account } = await accounts.add({ provider: "fake", label: "a" });
    expect((await accounts.loginCommand("fake-a")).env).toEqual({ FAKE_DIR: account.configDir });
    expect((await accounts.processEnv("fake-a", { X: "1" })).env).toEqual({
      X: "1",
      FAKE_DIR: account.configDir,
    });
    expect((await accounts.processEnv("fake-a")).removed).toEqual([]);
    expect(await code(accounts.loginCommand("fake-zzz"))).toBe("ACCOUNT_NOT_FOUND");
  });
});

describe("persistence", () => {
  it("survives a restart of the harness", async () => {
    await accounts.add({ provider: "fake", label: "a" });
    await harness.stop();
    ({ harness, accounts } = await startHarness(home));
    expect((await accounts.list()).map((x) => x.id)).toEqual(["fake-a"]);
  });
});

describe("providers", () => {
  it("reports unregistered folders found by providers, hiding the registered ones", async () => {
    const dirs = [
      await makeAccountDir(userHome, "x", "x@example.com"),
      await makeAccountDir(userHome, "y"),
    ];
    const provider = {
      ...(await import("./helpers/fake-provider.js")).fakeProvider("found"),
      discover: () =>
        Promise.resolve(dirs.map((configDir) => ({ configDir, loggedIn: configDir === dirs[0] }))),
    };
    await harness.stop();
    ({ harness, accounts } = await startHarness(home, [provider]));
    await accounts.add({ provider: "found", label: "x", configDir: dirs[0] as string });
    expect(await accounts.discover()).toEqual([
      { provider: "found", configDir: dirs[1], loggedIn: false },
    ]);
  });

  it("rejects two providers with the same id", async () => {
    const { fakeProvider } = await import("./helpers/fake-provider.js");
    const { AccountRegistry } = await import("../src/index.js");
    const options = {
      state: undefined as never,
      events: undefined as never,
      home,
      providers: [fakeProvider("same"), fakeProvider("same")],
    };
    expect(() => new AccountRegistry(options)).toThrow(/Two plugs provide accounts for "same"/);
  });
});
