import type { UsageReader } from "@pinux/accounts";
import { describe, expect, it } from "vitest";

export interface UsageReaderFixture {
  reader: UsageReader;
  /** A folder whose CLI recorded usage. */
  withUsageDir: string;
  expected: {
    fiveHour: { percent: number; resetsAt: string };
    sevenDay: { percent: number; resetsAt: string };
    fetchedAt: string;
  };
  /** An existing folder with nothing recorded. */
  emptyDir: string;
  /** A folder with usage data in a format the reader does not know. */
  unknownFormatDir: string;
  /** A path that does not exist. */
  missingDir: string;
  /** A folder with this many sessions; the most recent was touched at `lastActivityAt`. */
  activity: { dir: string; sessions: number };
  /** A fake credential planted in the folders. It must never come out. */
  sentinel: string;
}

/** The tests every `UsageReader` Plug must pass: record what the CLI wrote, say why when there is nothing, never estimate. */
export function usageReaderContract(name: string, setup: () => Promise<UsageReaderFixture>): void {
  describe(`UsageReader contract: ${name}`, () => {
    it("reads the recorded windows exactly as written", async () => {
      const f = await setup();
      expect(await f.reader.read(f.withUsageDir)).toEqual({ status: "ok", ...f.expected });
    });

    it.each(["emptyDir", "unknownFormatDir", "missingDir"] as const)(
      "says why there is no reading for %s instead of throwing or guessing",
      async (key) => {
        const f = await setup();
        const reading = await f.reader.read(f[key]);
        expect(reading.status).toBe("unavailable");
        if (reading.status === "unavailable") expect(reading.reason.length).toBeGreaterThan(10);
      },
    );

    it("counts sessions and reports the latest activity as an ISO time", async () => {
      const f = await setup();
      const activity = await f.reader.activity(f.activity.dir);
      expect(activity.sessions).toBe(f.activity.sessions);
      expect(Date.parse(activity.lastActivityAt ?? "")).not.toBeNaN();
    });

    it("reports no activity for an empty or missing folder", async () => {
      const f = await setup();
      expect(await f.reader.activity(f.missingDir)).toEqual({ sessions: 0, lastActivityAt: null });
      expect(await f.reader.activity(f.emptyDir)).toEqual({ sessions: 0, lastActivityAt: null });
    });

    it("never returns a credential", async () => {
      const f = await setup();
      const out = JSON.stringify([
        await f.reader.read(f.withUsageDir),
        await f.reader.read(f.unknownFormatDir),
        await f.reader.activity(f.activity.dir),
      ]);
      expect(out).not.toContain(f.sentinel);
    });
  });
}
