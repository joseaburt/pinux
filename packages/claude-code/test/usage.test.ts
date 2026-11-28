import { copyFile, mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { usageReaderContract } from "@pinux/testkit";
import { afterAll, describe, expect, it } from "vitest";
import { createClaudeUsageReader } from "../src/index.js";

const SENTINEL = "SENTINEL-claude-never-leaks";
const SAMPLE = join(import.meta.dirname, "samples", "claude-2.1.329.claude.json");
const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

async function fakeHome() {
  const home = await mkdtemp(join(tmpdir(), "pinux-claude-usage-"));
  roots.push(home);
  const dir = async (name: string, files: Record<string, string> = {}) => {
    const path = join(home, name);
    await mkdir(path, { recursive: true });
    for (const [file, content] of Object.entries(files)) {
      if (content === "sample") await copyFile(SAMPLE, join(path, file));
      else await writeFile(join(path, file), content);
    }
    return path;
  };
  return { home, dir, reader: createClaudeUsageReader({ home }) };
}

usageReaderContract("claude-code", async () => {
  const f = await fakeHome();
  const withUsageDir = await f.dir(".claude-work", { ".claude.json": "sample" });
  const session = join(withUsageDir, "projects", "-work-app");
  await mkdir(session, { recursive: true });
  await writeFile(join(session, "a.jsonl"), "{}\n");
  await writeFile(join(session, "b.jsonl"), "{}\n");
  await writeFile(join(session, "notes.txt"), "not a session");
  return {
    reader: f.reader,
    withUsageDir,
    expected: {
      fetchedAt: new Date(1795876539835).toISOString(),
      fiveHour: { percent: 29, resetsAt: "2026-11-28T19:29:59.761854+00:00" },
      sevenDay: { percent: 11, resetsAt: "2026-12-04T10:59:59.761875+00:00" },
    },
    emptyDir: await f.dir(".claude-empty"),
    unknownFormatDir: await f.dir(".claude-odd", {
      ".claude.json": JSON.stringify({
        cachedUsageUtilization: { fetchedAtMs: 1, utilization: { daily: { utilization: 1 } } },
      }),
    }),
    missingDir: join(f.home, "missing"),
    activity: { dir: withUsageDir, sessions: 2 },
    sentinel: SENTINEL,
  };
});

describe("claude usage reader", () => {
  const with_ = async (content: unknown) => {
    const f = await fakeHome();
    const dir = await f.dir(".claude-x", {
      ".claude.json": typeof content === "string" ? content : JSON.stringify(content),
    });
    return f.reader.read(dir);
  };
  const cache = (extra: Record<string, unknown> = {}) => ({
    oauthAccount: { accountUuid: "A" },
    cachedUsageUtilization: {
      fetchedAtMs: 1795876539835,
      accountUuid: "A",
      utilization: { five_hour: { utilization: 120, resets_at: "x" } },
      ...extra,
    },
  });

  it("discards a reading that belongs to another account", async () => {
    const reading = await with_({
      oauthAccount: { accountUuid: "B" },
      cachedUsageUtilization: cache().cachedUsageUtilization,
    });
    expect(reading.status).toBe("unavailable");
    expect(JSON.stringify(reading)).toContain("another account");
  });

  it("clamps the percent and keeps a single available window", async () => {
    expect(await with_(cache())).toEqual({
      status: "ok",
      fetchedAt: new Date(1795876539835).toISOString(),
      fiveHour: { percent: 100, resetsAt: "x" },
      sevenDay: null,
    });
  });

  it("keeps a window whose reset time is missing", async () => {
    const reading = await with_(cache({ utilization: { seven_day: { utilization: 5 } } }));
    expect(reading).toMatchObject({
      status: "ok",
      fiveHour: null,
      sevenDay: { percent: 5, resetsAt: null },
    });
  });

  it.each([
    ["not JSON", "{nope"],
    ["no usage cache", "{}"],
    [
      "a cache without a timestamp",
      JSON.stringify({ cachedUsageUtilization: { utilization: {} } }),
    ],
  ])("reports %s as unavailable", async (_name, content) => {
    expect((await with_(content)).status).toBe("unavailable");
  });

  it("reads the default folder's usage from ~/.claude.json", async () => {
    const f = await fakeHome();
    await f.dir(".claude");
    await copyFile(SAMPLE, join(f.home, ".claude.json"));
    expect((await f.reader.read(join(f.home, ".claude"))).status).toBe("ok");
  });

  it("uses the files' modification time for the latest activity", async () => {
    const f = await fakeHome();
    const dir = await f.dir(".claude-a");
    const project = join(dir, "projects", "p");
    await mkdir(project, { recursive: true });
    await writeFile(join(project, "old.jsonl"), "{}");
    await writeFile(join(project, "new.jsonl"), "{}");
    await utimes(
      join(project, "old.jsonl"),
      new Date("2026-01-01T00:00:00Z"),
      new Date("2026-01-01T00:00:00Z"),
    );
    await utimes(
      join(project, "new.jsonl"),
      new Date("2026-02-02T00:00:00Z"),
      new Date("2026-02-02T00:00:00Z"),
    );
    expect(await f.reader.activity(dir)).toEqual({
      sessions: 2,
      lastActivityAt: "2026-02-02T00:00:00.000Z",
    });
  });

  it("works with the default home when none is given", () => {
    expect(createClaudeUsageReader().id).toBe("claude-code");
  });
});
