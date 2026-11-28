/**
 * Reading the CLIs' limit messages. Formats SEEN in real use (claude 2.1.318, codex 0.166.0):
 *   Claude Code: "You've hit your 5-hour limit · resets 5:10am (Europe/Madrid)", "… resets Nov 8 at 7am"
 *   Codex:       "… or try again at 1:27 PM." and "… try again at Nov 6th, 2026 12:08 PM."
 * Also "in 2h 10m" and "resets at 3:30 PM". The time zone in parentheses is ignored: the zone of this machine is assumed.
 */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAMES = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec";
const MAX_RESET_MS = 8 * 24 * 3_600_000;

interface ClockParts {
  month?: string | undefined;
  day?: string | undefined;
  year?: string | undefined;
  hour: string;
  minute?: string | undefined;
  meridiem?: string | undefined;
}

/** The date (in this machine's zone) of a reset time written as text; null when the time is not valid. */
function clockTime(now: Date, parts: ClockParts): Date | null {
  let hour = Number(parts.hour);
  const minute = Number(parts.minute ?? 0);
  const meridiem = parts.meridiem?.toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  const at = new Date(now);
  at.setHours(hour, minute, 0, 0);
  if (parts.month) {
    at.setMonth(MONTHS.indexOf(parts.month.slice(0, 3).toLowerCase()), Number(parts.day));
    if (parts.year) at.setFullYear(Number(parts.year));
    else if (at.getTime() <= now.getTime()) at.setFullYear(at.getFullYear() + 1);
  } else if (at.getTime() <= now.getTime()) {
    at.setDate(at.getDate() + 1);
  }
  return at;
}

/**
 * When a limit resets, from the CLI's text. Returns null when it does not understand it (the caller then uses a default
 * cool-down). Never returns a time in the past or more than 8 days away.
 */
export function parseResetTime(message: string, now: Date): Date | null {
  const relative = /\bin\s+(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\b/i.exec(
    message,
  );
  if (relative && (relative[1] ?? relative[2])) {
    const ms = (Number(relative[1] ?? 0) * 60 + Number(relative[2] ?? 0)) * 60_000;
    if (ms > 0) return new Date(now.getTime() + ms);
  }
  const again = new RegExp(
    `try again at\\s+(?:(${MONTH_NAMES})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(?:(\\d{4})\\s+)?)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?`,
    "i",
  ).exec(message);
  const clock = again
    ? null
    : new RegExp(
        `resets?\\s+(?:(${MONTH_NAMES})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+)?(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?`,
        "i",
      ).exec(message);
  const found = again
    ? clockTime(now, {
        month: again[1],
        day: again[2],
        year: again[3],
        hour: again[4] ?? "",
        minute: again[5],
        meridiem: again[6],
      })
    : clock
      ? clockTime(now, {
          month: clock[1],
          day: clock[2],
          hour: clock[3] ?? "",
          minute: clock[4],
          meridiem: clock[5],
        })
      : null;
  if (!found || found.getTime() <= now.getTime()) return null;
  return found.getTime() - now.getTime() <= MAX_RESET_MS ? found : null;
}

/** What a CLI's error text says about the account's quota. */
export interface QuotaSignal {
  /** `limit`: usage limit reached (resets by itself). `account`: unpaid or out of credit (does not fix itself soon). */
  kind: "limit" | "account";
  /** ISO time the limit resets, when the message says it. */
  resetsAt: string | null;
  message: string;
}

const LIMIT =
  /(?:hit|reached) your (?:(?:\d+-(?:hour|day)|session|weekly|monthly|daily|usage|opus|sonnet) )?limit|usage limit reached|\brate[ _]limit(?:ed|_error)?\b|you(?:'|’)ve (?:run|used) out of/i;
const ACCOUNT =
  /can(?:'|’)?t use your claude subscription|payment is past due|credit balance (?:is )?too low|subscription (?:has )?(?:expired|ended|lapsed)/i;

/** Recognises a quota problem in a CLI's error text. Text it does not recognise is not a quota signal: the turn simply failed. */
export function detectQuota(text: string, now: Date = new Date()): QuotaSignal | null {
  const message = text.trim();
  if (message === "") return null;
  if (LIMIT.test(message)) {
    const resets = parseResetTime(message, now);
    return {
      kind: "limit",
      resetsAt: resets ? resets.toISOString() : null,
      message: message.slice(0, 300),
    };
  }
  if (ACCOUNT.test(message))
    return { kind: "account", resetsAt: null, message: message.slice(0, 300) };
  return null;
}
