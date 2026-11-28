/**
 * Real limit messages seen in use (2026-11-06; claude 2.1.318, codex 0.166.0). `expected` is what `detectQuota` must say.
 * The reset times are written as clock times in this machine's zone, so the tests build them relative to `now`.
 */
export interface LimitSample {
  cli: "claude-code" | "codex";
  text: string;
  kind: "limit" | "account" | null;
  /** The reset time the message states, as local parts (null when it states none). */
  resets: { month?: number; day?: number; year?: number; hour: number; minute: number } | null;
}

export const LIMIT_SAMPLES: LimitSample[] = [
  {
    cli: "claude-code",
    text: "You've hit your 5-hour limit · resets 5:10am (Europe/Madrid)",
    kind: "limit",
    resets: { hour: 5, minute: 10 },
  },
  {
    cli: "claude-code",
    text: "You've hit your session limit · resets 6:50pm (Europe/Madrid)",
    kind: "limit",
    resets: { hour: 18, minute: 50 },
  },
  {
    cli: "claude-code",
    text: "You've hit your limit · resets 3am (Europe/Madrid)",
    kind: "limit",
    resets: { hour: 3, minute: 0 },
  },
  {
    cli: "claude-code",
    text: "You've hit your usage limit for Claude Max (Personal).",
    kind: "limit",
    resets: null,
  },
  {
    cli: "codex",
    text: "You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at 1:27 PM.",
    kind: "limit",
    resets: { hour: 13, minute: 27 },
  },
  {
    cli: "codex",
    text: "You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at Nov 6th, 2026 12:08 PM.",
    kind: "limit",
    resets: { month: 11, day: 6, year: 2026, hour: 12, minute: 8 },
  },
  {
    cli: "claude-code",
    text: "Your payment is past due. Update your billing to keep using Claude.",
    kind: "account",
    resets: null,
  },
  { cli: "claude-code", text: "Credit balance is too low", kind: "account", resets: null },
  // Not quota problems: the turn failed for another reason and must not set the account aside.
  {
    cli: "codex",
    text: "The 'gpt-5.2-codex' model is not supported when using Codex with a ChatGPT account.",
    kind: null,
    resets: null,
  },
  {
    cli: "claude-code",
    text: "You've used 80% of your weekly limit · resets Nov 8 at 7am (Europe/Madrid)",
    kind: null,
    resets: null,
  },
  { cli: "claude-code", text: "", kind: null, resets: null },
  { cli: "claude-code", text: "Something unrelated went wrong", kind: null, resets: null },
];
