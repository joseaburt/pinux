import { readFile, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AccountActivity, UsageReader, UsageReading } from "@pinux/accounts";
import { identityFileFor } from "./files.js";
import { CLAUDE_CODE } from "./provider.js";

type Window = { percent: number; resetsAt: string | null };

const clamp = (n: number): number => Math.max(0, Math.min(100, n));

function windowOf(value: unknown): Window | null {
  const w = value as { utilization?: unknown; resets_at?: unknown } | null;
  if (typeof w?.utilization !== "number") return null;
  return {
    percent: clamp(w.utilization),
    resetsAt: typeof w.resets_at === "string" ? w.resets_at : null,
  };
}

/** Options of the Claude Code usage reader. */
export interface ClaudeUsageOptions {
  home?: string;
}

/**
 * The usage Claude Code already keeps for the account (`cachedUsageUtilization` in its `.claude.json`): the 5-hour and the
 * 7-day windows. No token is read and no API is called: it only refreshes while that account works. A reading that belongs
 * to ANOTHER account (someone signed in again in that folder) is discarded.
 */
export function createClaudeUsageReader(options: ClaudeUsageOptions = {}): UsageReader {
  const home = options.home ?? homedir();
  return {
    id: CLAUDE_CODE,
    async read(configDir): Promise<UsageReading> {
      let json: {
        cachedUsageUtilization?: {
          fetchedAtMs?: unknown;
          accountUuid?: unknown;
          utilization?: Record<string, unknown>;
        };
        oauthAccount?: { accountUuid?: unknown };
      };
      try {
        json = JSON.parse(await readFile(identityFileFor(configDir, home), "utf8")) as typeof json;
      } catch {
        return {
          status: "unavailable",
          reason: "Claude Code has not written a readable .claude.json for this folder.",
        };
      }
      const cache = json.cachedUsageUtilization;
      if (typeof cache?.fetchedAtMs !== "number" || !cache.utilization) {
        return {
          status: "unavailable",
          reason: "Claude Code has not recorded usage yet: use this account once.",
        };
      }
      if (
        typeof cache.accountUuid === "string" &&
        typeof json.oauthAccount?.accountUuid === "string" &&
        cache.accountUuid !== json.oauthAccount.accountUuid
      ) {
        return {
          status: "unavailable",
          reason:
            "The recorded usage belongs to another account (the login in this folder changed).",
        };
      }
      const fiveHour = windowOf(cache.utilization["five_hour"]);
      const sevenDay = windowOf(cache.utilization["seven_day"]);
      if (!fiveHour && !sevenDay) {
        return {
          status: "unavailable",
          reason:
            "The recorded usage has no 5-hour or 7-day window in a format this release knows.",
        };
      }
      return {
        status: "ok",
        fetchedAt: new Date(cache.fetchedAtMs).toISOString(),
        fiveHour,
        sevenDay,
      };
    },
    /** Sessions in `projects/*\/*.jsonl` and the latest touch. Only `readdir` and `stat`: no session is opened. */
    async activity(configDir): Promise<AccountActivity> {
      const root = join(configDir, "projects");
      const dirs = await readdir(root, { withFileTypes: true }).catch(() => []);
      let sessions = 0;
      let last: number | null = null;
      for (const dir of dirs.filter((d) => d.isDirectory())) {
        for (const name of await readdir(join(root, dir.name)).catch(() => [] as string[])) {
          if (!name.endsWith(".jsonl")) continue;
          const info = await stat(join(root, dir.name, name)).catch(() => undefined);
          if (!info) continue;
          sessions += 1;
          if (last === null || info.mtimeMs > last) last = info.mtimeMs;
        }
      }
      return { sessions, lastActivityAt: last === null ? null : new Date(last).toISOString() };
    },
  };
}
