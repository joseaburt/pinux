import type { Io } from "./io.js";

/** ANSI styles, only when they will be seen: a terminal, and no NO_COLOR. */
export function styler(io: Pick<Io, "isTTY" | "env">) {
  const on = io.isTTY && (io.env["NO_COLOR"] === undefined || io.env["NO_COLOR"] === "");
  const wrap =
    (code: string) =>
    (text: string): string =>
      on ? `\u001B[${code}m${text}\u001B[0m` : text;
  return {
    dim: wrap("2"),
    green: wrap("32"),
    yellow: wrap("33"),
    red: wrap("31"),
    bold: wrap("1"),
  };
}
/** The color helpers `styler` returns. */
export type Style = ReturnType<typeof styler>;

const ELLIPSIS = "…";

/** Fits `text` in `width` characters. */
export function fit(text: string, width: number): string {
  if (text.length <= width) return text;
  return width <= 1 ? text.slice(0, width) : `${text.slice(0, width - 1)}${ELLIPSIS}`;
}

/** Plain text without ANSI codes, to measure what the eye sees. */
// eslint-disable-next-line no-control-regex -- ESC is exactly what an ANSI style starts with
export const visible = (text: string): string => text.replace(/\u001B\[[0-9;]*m/g, "");

/**
 * A table that fits the terminal: columns take what they need; if the total is too wide the widest one is shortened.
 * `cells` may carry ANSI styles: widths are measured without them. Only `shrinkable` columns (default: all) are shortened, so ids
 * the person must copy are never cut.
 */
export function table(
  headers: string[],
  rows: string[][],
  columns: number,
  shrinkable?: number[],
): string {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => visible(r[i] ?? "").length)),
  );
  const gap = 2;
  const total = (): number => widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1);
  while (total() > columns) {
    const candidates = widths
      .map((w, i) => ({ w, i }))
      .filter(({ i }) => shrinkable === undefined || shrinkable.includes(i));
    const widest = candidates.sort((a, b) => b.w - a.w)[0]?.i ?? -1;
    if (widest === -1 || (widths[widest] ?? 0) <= 6) break;
    widths[widest] = (widths[widest] ?? 0) - 1;
  }
  const line = (cells: string[]): string =>
    cells
      .map((cell, i) => {
        const width = widths[i] ?? 0;
        const shown = visible(cell).length > width ? fit(visible(cell), width) : cell;
        return shown + " ".repeat(Math.max(0, width - visible(shown).length));
      })
      .join(" ".repeat(gap))
      .trimEnd();
  return [line(headers), ...rows.map(line)].join("\n");
}

/** `1h46`, `46m`, `5d`: how long until `iso`, or "-" when it is already past. */
export function until(iso: string | null | undefined, now: Date): string {
  if (!iso) return "-";
  const ms = Date.parse(iso) - now.getTime();
  if (!(ms > 0)) return "-";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${String(Math.max(minutes, 1))}m`;
  if (minutes < 24 * 60)
    return `${String(Math.floor(minutes / 60))}h${String(minutes % 60).padStart(2, "0")}`;
  return `${String(Math.round(minutes / (24 * 60)))}d`;
}

/** `now`, `51m ago`, `13h ago`, `3d ago`. */
export function ago(iso: string | null | undefined, now: Date): string {
  if (!iso) return "-";
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${String(minutes)}m ago`;
  if (minutes < 24 * 60) return `${String(Math.floor(minutes / 60))}h ago`;
  return `${String(Math.floor(minutes / (24 * 60)))}d ago`;
}

/** Local clock time (`18:00`) of an ISO time; with the date when it is not today. */
export function clock(iso: string, now: Date): string {
  const at = new Date(iso);
  const hhmm = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  return at.toDateString() === now.toDateString()
    ? hhmm
    : `${at.toISOString().slice(5, 10)} ${hhmm}`;
}

/** `ana@example.com` becomes `a**@example.com`. */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return domain === ""
    ? "***"
    : `${name.slice(0, 1)}${"*".repeat(Math.max(2, name.length - 1))}@${domain}`;
}

/** `12`, `1.5k`, `25k`, `2.5M`. */
export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${String(Math.round(n / 1000))}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** Replaces every ISO time in a message (`2026-11-28T22:59:00.000Z`) with the local clock time (`23:59`), as the rest of the CLI shows times. */
export function localizeTimes(text: string, now: Date): string {
  return text.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g, (iso) => clock(iso, now));
}
