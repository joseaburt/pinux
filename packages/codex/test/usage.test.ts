import { copyFile, mkdir, mkdtemp, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { usageReaderContract } from "@pinux/testkit";
import { afterAll, describe, expect, it } from "vitest";
import { createCodexUsageReader } from "../src/index.js";

const SAMPLE = join(import.meta.dirname, "samples", "codex-0.169.0-alpha.11.1.rollout.jsonl");
const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

async function fakeRoot() {
  const root = await mkdtemp(join(tmpdir(), "pinux-codex-usage-"));
  roots.push(root);
  /** A CODEX_HOME with the given rollout files, keyed by `YYYY/MM/DD/name`; "sample" copies the real sample. */
  const home = async (name: string, files: Record<string, string> = {}) => {
    const dir = join(root, name);
    await mkdir(join(dir, "sessions"), { recursive: true });
    for (const [rel, content] of Object.entries(files)) {
      const path = join(dir, "sessions", rel);
      await mkdir(join(path, ".."), { recursive: true });
      if (content === "sample") await copyFile(SAMPLE, path);
      else await writeFile(path, content);
    }
    return dir;
  };
  return { root, home, reader: createCodexUsageReader() };
}

const NAME = "rollout-2026-11-28T09-00-00-11111111-1111-4111-8111-111111111111.jsonl";

usageReaderContract("codex", async () => {
  const f = await fakeRoot();
  return {
    reader: f.reader,
    withUsageDir: await f.home(".codex-work", {
      [`2026/11/28/${NAME}`]: "sample",
      [`2026/11/27/${NAME.replace("11-28", "11-27")}`]: "{}\n",
    }),
    expected: {
      fetchedAt: "2026-11-28T09:14:35.351Z",
      fiveHour: { percent: 5, resetsAt: "2026-11-28T14:10:05.000Z" },
      sevenDay: { percent: 7, resetsAt: "2026-12-03T11:01:43.000Z" },
    },
    emptyDir: await f.home(".codex-empty"),
    unknownFormatDir: await f.home(".codex-odd", {
      [`2026/11/28/${NAME}`]: `${JSON.stringify({ timestamp: "2026-11-28T09:00:00Z", payload: { rate_limits: { primary: { used_percent: 1, window_minutes: 60, resets_at: 1 } } } })}\n`,
    }),
    missingDir: join(f.root, "missing"),
    activity: { dir: join(f.root, ".codex-work"), sessions: 2 },
    sentinel: "SENTINEL-codex-never-leaks",
  };
});

describe("codex usage reader", () => {
  it("falls back to an older rollout when the newest has no rate limits", async () => {
    const f = await fakeRoot();
    const dir = await f.home(".codex-x", {
      [`2026/11/28/${NAME}`]: "sample",
      "2026/11/29/rollout-2026-11-29T08-00-00-22222222-2222-4222-8222-222222222222.jsonl":
        '{"type":"session_meta"}\n',
    });
    expect(await f.reader.read(dir)).toMatchObject({ status: "ok", fiveHour: { percent: 5 } });
  });

  it("picks windows by their length, whatever their name", async () => {
    const f = await fakeRoot();
    const line = JSON.stringify({
      timestamp: "2026-11-28T10:00:00.000Z",
      payload: {
        rate_limits: {
          primary: { used_percent: 40, window_minutes: 10080, resets_at: 1796295703 },
          secondary: { used_percent: 9, window_minutes: 300 },
        },
      },
    });
    const dir = await f.home(".codex-y", { [`2026/11/28/${NAME}`]: `${line}\n` });
    expect(await f.reader.read(dir)).toEqual({
      status: "ok",
      fetchedAt: "2026-11-28T10:00:00.000Z",
      fiveHour: { percent: 9, resetsAt: null },
      sevenDay: { percent: 40, resetsAt: "2026-12-03T11:01:43.000Z" },
    });
  });

  it("skips a broken line and keeps looking backwards", async () => {
    const f = await fakeRoot();
    const sample = (await import("node:fs/promises")).readFile(SAMPLE, "utf8");
    const dir = await f.home(".codex-z", {
      [`2026/11/28/${NAME}`]: `${await sample}{"rate_limits": broken\n`,
    });
    expect(await f.reader.read(dir)).toMatchObject({ status: "ok", fiveHour: { percent: 5 } });
  });

  it("ignores files that are not rollouts and orders sessions by date", async () => {
    const f = await fakeRoot();
    const dir = await f.home(".codex-w", {
      "2026/11/28/notes.txt": "x",
      [`2026/11/28/${NAME}`]: "{}\n",
    });
    expect((await f.reader.activity(dir)).sessions).toBe(1);
  });

  it("reports the latest activity from file modification times", async () => {
    const f = await fakeRoot();
    const dir = await f.home(".codex-v", { [`2026/11/28/${NAME}`]: "{}\n" });
    const when = new Date("2026-03-03T00:00:00Z");
    await utimes(join(dir, "sessions/2026/11/28", NAME), when, when);
    expect((await f.reader.activity(dir)).lastActivityAt).toBe("2026-03-03T00:00:00.000Z");
  });

  it("survives a rollout that cannot be read or stat-ed (a dangling link)", async () => {
    const f = await fakeRoot();
    const dir = await f.home(".codex-u", { [`2026/11/28/${NAME}`]: "sample" });
    const day = join(dir, "sessions/2026/11/29");
    await mkdir(day, { recursive: true });
    await symlink("/nonexistent/target", join(day, NAME.replace("11-28", "11-29")));
    expect(await f.reader.read(dir)).toMatchObject({ status: "ok", fiveHour: { percent: 5 } });
    expect((await f.reader.activity(dir)).sessions).toBe(2);
  });

  it("ignores a rate_limits event without a timestamp", async () => {
    const f = await fakeRoot();
    const line = JSON.stringify({
      payload: { rate_limits: { primary: { used_percent: 1, window_minutes: 300 } } },
    });
    const dir = await f.home(".codex-t", { [`2026/11/28/${NAME}`]: `${line}\n` });
    expect((await f.reader.read(dir)).status).toBe("unavailable");
  });
});
