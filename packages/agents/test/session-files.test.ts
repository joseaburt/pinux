import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  compareLines,
  completeLines,
  isSafeSessionId,
  publishFile,
  sha256,
  transferSession,
} from "../src/index.js";

const roots: string[] = [];
const temp = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "pinux-session-files-"));
  roots.push(dir);
  return dir;
};
afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

describe("completeLines", () => {
  it("drops what follows the last newline and empty lines", () => {
    expect(completeLines(Buffer.from("a\n\nb\nhalf"))).toEqual({ lines: ["a", "b"], end: 5 });
    expect(completeLines(Buffer.from("no newline at all"))).toEqual({ lines: [], end: 0 });
    expect(completeLines(Buffer.from(""))).toEqual({ lines: [], end: 0 });
  });
});

describe("compareLines", () => {
  it.each([
    [["a", "b"], ["a", "b"], "identical"],
    [["a", "b", "c"], ["a", "b"], "a-ahead"],
    [["a"], ["a", "b"], "b-ahead"],
    [["a", "x"], ["a", "y"], "diverged"],
    [["x"], ["y"], "unrelated"],
  ] as const)("%j vs %j is %s", (a, b, expected) => {
    expect(compareLines(a, b)).toBe(expected);
  });
});

describe("isSafeSessionId and sha256", () => {
  it("accepts ids and rejects anything that could be a path", () => {
    expect(isSafeSessionId("11111111-2222-4333-8444-555555555555")).toBe(true);
    for (const bad of ["", "../x", "a/b", "a b", "x".repeat(101)])
      expect(isSafeSessionId(bad)).toBe(false);
    expect(sha256("a")).toHaveLength(64);
  });
});

describe("publishFile", () => {
  it("writes a private file atomically and leaves no temporary file", async () => {
    const dir = await temp();
    const target = join(dir, "sub", "s.jsonl");
    await publishFile(join(dir, "sub"), target, Buffer.from("x\n"), undefined);
    expect(await readFile(target, "utf8")).toBe("x\n");
    expect((await stat(target)).mode & 0o777).toBe(0o600);
    expect(await readdir(join(dir, "sub"))).toEqual(["s.jsonl"]);
  });

  it("refuses to overwrite a target that appeared, or that changed while copying", async () => {
    const dir = await temp();
    const target = join(dir, "s.jsonl");
    await writeFile(target, "someone else\n");
    await expect(publishFile(dir, target, Buffer.from("x\n"), undefined)).rejects.toThrow(
      /changed while copying/,
    );
    const stamp = await stat(target);
    await writeFile(target, "someone else, longer\n");
    await expect(
      publishFile(dir, target, Buffer.from("x\n"), { size: stamp.size, mtimeMs: stamp.mtimeMs }),
    ).rejects.toThrow(/changed while copying/);
    expect(await readFile(target, "utf8")).toBe("someone else, longer\n");
    expect((await readdir(dir)).filter((n) => n.includes(".tmp-"))).toEqual([]);
  });
});

describe("transferSession", () => {
  const fork = (dir: string) => (newId: string, lines: readonly string[]) => ({
    path: join(dir, `${newId}.jsonl`),
    content: `${lines.join("\n")}\n`,
  });

  it("fails if the source is missing, and ignores a source's half-written last line", async () => {
    const dir = await temp();
    await expect(
      transferSession({
        sessionId: "s",
        sourcePath: join(dir, "nope"),
        targetPath: join(dir, "t"),
        fork: fork(dir),
      }),
    ).rejects.toThrow(/ENOENT/);
    await writeFile(join(dir, "src"), "a\nb\nhalf");
    const result = await transferSession({
      sessionId: "s",
      sourcePath: join(dir, "src"),
      targetPath: join(dir, "out", "t"),
      fork: fork(dir),
    });
    expect(result.status).toBe("copied");
    expect(await readFile(join(dir, "out", "t"), "utf8")).toBe("a\nb\n");
  });

  it("uses a random id for the fork when none is given, and rethrows a read error that is not 'missing'", async () => {
    const dir = await temp();
    await writeFile(join(dir, "src"), "a\nx\n");
    await writeFile(join(dir, "dst"), "a\ny\n");
    const result = await transferSession({
      sessionId: "s",
      sourcePath: join(dir, "src"),
      targetPath: join(dir, "dst"),
      fork: fork(dir),
    });
    expect(result.status).toBe("forked");
    expect(result.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    // a parent that is a file makes the destination unreadable with ENOTDIR, which is not "missing"
    await expect(
      transferSession({
        sessionId: "s",
        sourcePath: join(dir, "src"),
        targetPath: join(dir, "src", "x"),
        fork: fork(dir),
      }),
    ).rejects.toThrow(/ENOTDIR/);
  });
});
