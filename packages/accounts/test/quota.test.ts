import { describe, expect, it } from "vitest";
import { detectQuota, parseResetTime } from "../src/index.js";
import { LIMIT_SAMPLES } from "./samples/limit-messages.js";

describe("detectQuota against real messages", () => {
  // "now" is 2026-11-05 10:00 in this machine's zone, so every clock time without a date falls today or tomorrow.
  const now = new Date(2026, 10, 5, 10, 0, 0);

  it.each(LIMIT_SAMPLES.map((s) => [`${s.cli}: ${s.text.slice(0, 60)}`, s] as const))(
    "%s",
    (_name, sample) => {
      const signal = detectQuota(sample.text, now);
      expect(signal?.kind ?? null).toBe(sample.kind);
      if (!signal || sample.kind === null) return;
      if (sample.resets === null) {
        expect(signal.resetsAt).toBeNull();
        return;
      }
      const at = new Date(signal.resetsAt ?? "");
      expect([at.getHours(), at.getMinutes()]).toEqual([sample.resets.hour, sample.resets.minute]);
      if (sample.resets.day)
        expect([at.getMonth() + 1, at.getDate(), at.getFullYear()]).toEqual([
          sample.resets.month,
          sample.resets.day,
          sample.resets.year,
        ]);
      expect(at.getTime()).toBeGreaterThan(now.getTime());
    },
  );

  it("keeps at most 300 characters of the message", () => {
    expect(detectQuota(`You've hit your limit ${"x".repeat(500)}`, now)?.message).toHaveLength(300);
  });
});

describe("parseResetTime", () => {
  const now = new Date("2026-11-03T20:00:00");

  it("understands clock times, relative times and dates", () => {
    expect(parseResetTime("resets 3am", now)?.getHours()).toBe(3);
    expect(parseResetTime("resets 3am", now)?.getDate()).toBe(4);
    expect(parseResetTime("resets at 11:30 PM", now)?.getHours()).toBe(23);
    expect(parseResetTime("try again in 2h 10m", now)?.getTime()).toBe(
      now.getTime() + 130 * 60_000,
    );
    expect(parseResetTime("resets in 45 min", now)?.getTime()).toBe(now.getTime() + 45 * 60_000);
    const dated = parseResetTime("resets Nov 8 at 7am (Europe/Madrid)", now);
    expect([dated?.getMonth(), dated?.getDate(), dated?.getHours()]).toEqual([10, 8, 7]);
    const pm = parseResetTime("resets Nov 6 at 4:59pm (Europe/Madrid)", now);
    expect([pm?.getDate(), pm?.getHours(), pm?.getMinutes()]).toEqual([6, 16, 59]);
  });

  it("returns null for the past, for more than 8 days ahead, and for nonsense", () => {
    expect(parseResetTime("resets Nov 2 at 9am", now)).toBeNull();
    expect(parseResetTime("resets Dec 1 at 9am", now)).toBeNull();
    expect(parseResetTime("nothing to see", now)).toBeNull();
    expect(parseResetTime("resets 99", now)).toBeNull();
    expect(parseResetTime("resets 5:75pm", now)).toBeNull();
    expect(parseResetTime("in 0h", now)).toBeNull();
  });

  it("reads 12am and 12pm correctly", () => {
    expect(parseResetTime("resets 12am", now)?.getHours()).toBe(0);
    expect(parseResetTime("resets 12pm", now)?.getHours()).toBe(12);
  });

  it("rolls a date without a year over to next year only within 8 days", () => {
    expect(parseResetTime("try again at Nov 3rd 9:00 PM", now)?.getFullYear()).toBe(2026);
  });
});
