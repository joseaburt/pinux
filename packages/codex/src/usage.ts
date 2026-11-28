import { open, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { AccountActivity, UsageReader, UsageReading } from "@pinux/accounts";
import { CODEX } from "./provider.js";

type Window = { percent: number; resetsAt: string | null };

const ROLLOUT = /^rollout-.*\.jsonl$/;
/** How many bytes from the end of a rollout are searched, and how many recent rollouts are tried. */
const TAIL_BYTES = 2_000_000;
const MAX_ROLLOUTS = 5;
const FIVE_HOURS = 300;
const SEVEN_DAYS = 10_080;

/** `sessions/YYYY/MM/DD/rollout-*.jsonl`, newest first (the names sort by date). Archived files are ignored. */
async function rollouts(configDir: string): Promise<string[]> {
  const root = join(configDir, "sessions");
  const found: string[] = [];
  const subdirs = async (dir: string): Promise<string[]> =>
    (await readdir(dir, { withFileTypes: true }).catch(() => []))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .reverse();
  for (const year of await subdirs(root)) {
    for (const month of await subdirs(join(root, year))) {
      for (const day of await subdirs(join(root, year, month))) {
        const dir = join(root, year, month, day);
        const names = (await readdir(dir).catch(() => [] as string[]))
          .filter((n) => ROLLOUT.test(n))
          .sort()
          .reverse();
        found.push(...names.map((n) => join(dir, n)));
      }
    }
  }
  return found;
}

async function tailOf(path: string): Promise<string> {
  const handle = await open(path, "r");
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, size - length);
    return buffer.toString("utf8");
  } finally {
    await handle.close();
  }
}

function windowOf(value: unknown): { minutes: number; window: Window } | null {
  const w = value as {
    used_percent?: unknown;
    window_minutes?: unknown;
    resets_at?: unknown;
  } | null;
  if (typeof w?.used_percent !== "number" || typeof w.window_minutes !== "number") return null;
  const resetsAt =
    typeof w.resets_at === "number" ? new Date(w.resets_at * 1000).toISOString() : null;
  return {
    minutes: w.window_minutes,
    window: { percent: Math.max(0, Math.min(100, w.used_percent)), resetsAt },
  };
}

/** The last `rate_limits` event in a rollout's tail, as a reading. The window is chosen by its length, not by its name. */
function lastRateLimits(text: string): UsageReading | undefined {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? "";
    if (!line.includes('"rate_limits"')) continue;
    try {
      const event = JSON.parse(line) as {
        timestamp?: unknown;
        payload?: { rate_limits?: Record<string, unknown> | null };
      };
      const limits = event.payload?.rate_limits;
      if (!limits || typeof event.timestamp !== "string") continue;
      const windows = [windowOf(limits["primary"]), windowOf(limits["secondary"])].filter(
        (w) => w !== null,
      );
      const fiveHour = windows.find((w) => w.minutes === FIVE_HOURS)?.window ?? null;
      const sevenDay = windows.find((w) => w.minutes === SEVEN_DAYS)?.window ?? null;
      if (!fiveHour && !sevenDay) continue;
      return {
        status: "ok",
        fetchedAt: new Date(event.timestamp).toISOString(),
        fiveHour,
        sevenDay,
      };
    } catch {
      continue; // a line cut at the start of the tail, or one we do not know
    }
  }
  return undefined;
}

/**
 * Codex logs `rate_limits` in the `token_count` events of every rollout. The latest one is the last reading, so usage
 * is as fresh as the account's last turn. `credits` is ignored. Nothing is estimated.
 */
export function createCodexUsageReader(): UsageReader {
  return {
    id: CODEX,
    async read(configDir): Promise<UsageReading> {
      const files = await rollouts(configDir);
      if (files.length === 0) {
        return {
          status: "unavailable",
          reason: "No Codex sessions found yet: use this account once.",
        };
      }
      for (const file of files.slice(0, MAX_ROLLOUTS)) {
        const reading = lastRateLimits(await tailOf(file).catch(() => ""));
        if (reading) return reading;
      }
      return {
        status: "unavailable",
        reason: `The ${String(Math.min(files.length, MAX_ROLLOUTS))} latest Codex sessions have no rate_limits event in a format this release knows.`,
      };
    },
    async activity(configDir): Promise<AccountActivity> {
      const files = await rollouts(configDir);
      let last: number | null = null;
      for (const file of files) {
        const info = await stat(file).catch(() => undefined);
        if (info && (last === null || info.mtimeMs > last)) last = info.mtimeMs;
      }
      return {
        sessions: files.length,
        lastActivityAt: last === null ? null : new Date(last).toISOString(),
      };
    },
  };
}
