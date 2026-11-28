import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile, mkdir, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { isHarnessError } from "../src/errors.js";
import { createFileStateStore } from "../src/node/file-state-store.js";
import { defineState, parseStateKey } from "../src/state.js";

const run = promisify(execFile);
const counter = defineState(1, z.object({ n: z.number() }));
let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "pinux-state-"));
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

const mode = async (path: string): Promise<number> => (await stat(path)).mode & 0o777;

describe("defineState and keys", () => {
  it("requires a positive integer version", () => {
    expect(() => defineState(0, z.string())).toThrow(RangeError);
    expect(() => defineState(1.5, z.string())).toThrow(RangeError);
  });

  it("accepts namespaced keys and rejects anything that could escape the folder", () => {
    expect(parseStateKey("accounts/registry")).toEqual(["accounts", "registry"]);
    for (const key of [
      "",
      "../x",
      "a/../b",
      "/abs",
      "UPPER",
      "a//b",
      "a/b/c/d",
      ".hidden",
      "a b",
    ]) {
      expect(() => parseStateKey(key), key).toThrow(/Invalid state key/);
    }
  });
});

describe("file state store", () => {
  it("returns undefined for a key never written", async () => {
    expect(await createFileStateStore({ home }).read("counter", counter)).toBeUndefined();
  });

  it("writes and reads back a versioned file", async () => {
    const store = createFileStateStore({ home });
    await store.write("counter", counter, { n: 3 });
    expect(await store.read("counter", counter)).toEqual({ n: 3 });
    const raw = JSON.parse(await readFile(join(home, "state", "counter.json"), "utf8")) as unknown;
    expect(raw).toEqual({ version: 1, data: { n: 3 } });
  });

  it("creates folders as 0700 and files as 0600, and leaves no temp or lock files", async () => {
    const store = createFileStateStore({ home });
    await store.write("accounts/registry", counter, { n: 1 });
    expect(await mode(home)).toBe(0o700);
    expect(await mode(join(home, "state"))).toBe(0o700);
    expect(await mode(join(home, "state", "accounts"))).toBe(0o700);
    expect(await mode(join(home, "state", "accounts", "registry.json"))).toBe(0o600);
    expect(await readdir(join(home, "state", "accounts"))).toEqual(["registry.json"]);
  });

  it("update sees the previous value and returns the new one", async () => {
    const store = createFileStateStore({ home });
    const first = await store.update("counter", counter, (c) => ({ n: (c?.n ?? 0) + 1 }));
    const second = await store.update("counter", counter, async (c) =>
      Promise.resolve({ n: (c?.n ?? 0) + 10 }),
    );
    expect([first.n, second.n]).toEqual([1, 11]);
  });

  it("serializes concurrent updates inside one process", async () => {
    const store = createFileStateStore({ home });
    await Promise.all(
      Array.from({ length: 30 }, () =>
        store.update("counter", counter, (c) => ({ n: (c?.n ?? 0) + 1 })),
      ),
    );
    expect((await store.read("counter", counter))?.n).toBe(30);
  });

  it("keeps working after a failed update", async () => {
    const store = createFileStateStore({ home });
    await expect(
      store.update("counter", counter, () => Promise.reject(new Error("nope"))),
    ).rejects.toThrow("nope");
    expect((await store.update("counter", counter, () => ({ n: 7 }))).n).toBe(7);
  });

  it("refuses to write a value that does not match its schema", async () => {
    const store = createFileStateStore({ home });
    const error = await store
      .write("counter", counter, { n: "x" } as unknown as { n: number })
      .catch((e: unknown) => e);
    expect(isHarnessError(error, "INVALID_STATE")).toBe(true);
    expect(await store.read("counter", counter)).toBeUndefined();
  });

  it.each([
    ["is not JSON", "{not json", "not valid JSON"],
    ["has no envelope", JSON.stringify({ n: 1 }), 'no "version" and "data"'],
    [
      "has another version",
      JSON.stringify({ version: 2, data: { n: 1 } }),
      "version 2 but this release reads version 1",
    ],
    [
      "has the wrong shape",
      JSON.stringify({ version: 1, data: { n: "x" } }),
      "does not match the schema",
    ],
  ])("reports a file that %s and leaves it untouched", async (_label, content, expected) => {
    const file = join(home, "state", "counter.json");
    await mkdir(join(home, "state"), { recursive: true });
    await writeFile(file, content);
    const store = createFileStateStore({ home });
    for (const attempt of [
      store.read("counter", counter),
      store.update("counter", counter, () => ({ n: 1 })),
    ]) {
      const error = await attempt.catch((e: unknown) => e);
      expect(isHarnessError(error, "INVALID_STATE")).toBe(true);
      expect((error as Error).message).toContain(file);
      expect((error as Error).message).toContain(expected);
    }
    expect(await readFile(file, "utf8")).toBe(content);
  });

  it("rethrows read errors that are not a missing file", async () => {
    await mkdir(join(home, "state", "counter.json"), { recursive: true });
    await expect(createFileStateStore({ home }).read("counter", counter)).rejects.toThrow(/EISDIR/);
  });

  it("does not lose updates from two processes writing at the same time", async () => {
    const script = join(import.meta.dirname, "helpers", "increment.mjs");
    await Promise.all([run("node", [script, home, "25"]), run("node", [script, home, "25"])]);
    expect((await createFileStateStore({ home }).read("counter", counter))?.n).toBe(50);
  }, 30_000);

  it("fails with STATE_LOCKED when another process holds the lock for too long", async () => {
    const { default: lockfile } = await import("proper-lockfile");
    const store = createFileStateStore({ home, lockTimeoutMs: 100 });
    await store.write("counter", counter, { n: 1 });
    const release = await lockfile.lock(join(home, "state", "counter.json"), { realpath: false });
    try {
      const error = await store
        .update("counter", counter, () => ({ n: 2 }))
        .catch((e: unknown) => e);
      expect(isHarnessError(error, "STATE_LOCKED")).toBe(true);
    } finally {
      await release();
    }
  });
});
