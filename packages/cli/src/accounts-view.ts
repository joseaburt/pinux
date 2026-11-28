import type {
  Account,
  AccountHealth,
  AccountUsage,
  CooldownKind,
  PoolAccountStatus,
} from "@pinux/accounts";
import type { Services } from "./context.js";
import { ago, clock, maskEmail, until, type Style } from "./format.js";

/** The JSON shape of `pinux accounts --json`. Keys are stable; new keys may be added, none are renamed. */
export interface AccountRow {
  order: number;
  id: string;
  provider: string;
  label: string;
  enabled: boolean;
  state: PoolAccountStatus["state"];
  until: string | null;
  window: "fiveHour" | "sevenDay" | null;
  percent: number | null;
  /** When `cooling`: `limit` (usage limit) or `account` (unusable subscription: billing). */
  cooldown: { kind: CooldownKind } | null;
  loggedIn: boolean;
  problems: string[];
  identity: { email?: string; organization?: string; plan?: string; note?: string } | null;
  usage: AccountUsage;
  activity: { sessions: number; lastActivityAt: string | null };
  configDir: string;
}

/** Loads what `pinux accounts` shows, one row per account. */
export async function loadRows(
  services: Services,
  options: { showEmail: boolean },
): Promise<AccountRow[]> {
  const status = new Map((await services.pool.status()).map((s) => [s.id, s]));
  const rows: AccountRow[] = [];
  for (const account of await services.accounts.list()) {
    const [health, usage, activity] = await Promise.all([
      services.accounts.health(account.id),
      services.accounts.usage(account.id),
      services.accounts.activity(account.id),
    ]);
    rows.push(toRow(account, status.get(account.id), health, usage, activity, options.showEmail));
  }
  return rows;
}

function toRow(
  account: Account,
  status: PoolAccountStatus | undefined,
  health: AccountHealth,
  usage: AccountUsage,
  activity: AccountRow["activity"],
  showEmail: boolean,
): AccountRow {
  const identity = health.identity
    ? {
        ...(health.identity.email
          ? { email: showEmail ? health.identity.email : maskEmail(health.identity.email) }
          : {}),
        ...(health.identity.organization ? { organization: health.identity.organization } : {}),
        ...(health.identity.plan ? { plan: health.identity.plan } : {}),
        ...(health.identity.note ? { note: health.identity.note } : {}),
      }
    : null;
  return {
    order: account.order,
    id: account.id,
    provider: account.provider,
    label: account.label,
    enabled: account.enabled,
    state: status?.state ?? "ready",
    until: status?.until ?? null,
    window: status?.window ?? null,
    percent: status?.percent ?? null,
    cooldown: status?.cooldown ? { kind: status.cooldown.kind } : null,
    loggedIn: health.loggedIn,
    problems: health.problems,
    identity,
    usage,
    activity,
    configDir: account.configDir,
  };
}

/** `ready`, `warning 82% 5h`, `paused until 18:00`, `cooling until 17:10`, `cooling (billing) until 01:22`, `disabled`, `logged out`. */
export function stateText(row: AccountRow, now: Date, style: Style): string {
  const at = row.until ? ` until ${clock(row.until, now)}` : "";
  switch (row.state) {
    case "ready":
      return style.green("ready");
    case "warning":
      return style.yellow(
        `warning ${String(row.percent ?? "")}%${row.window === "fiveHour" ? " 5h" : " 7d"}`,
      );
    case "paused":
      return style.yellow(`paused${at}`);
    case "cooling":
      return style.yellow(`cooling${row.cooldown?.kind === "account" ? " (billing)" : ""}${at}`);
    case "disabled":
      return style.dim("disabled");
    case "logged-out":
      return style.red(`logged out${at}`);
  }
}

/** `29% 1h46`: how much of a window is used and when it resets. A window that already reset shows `-`. */
export function windowText(
  window: { percent: number; resetsAt: string | null; expired: boolean } | null | undefined,
  now: Date,
): string {
  if (!window || window.expired) return "-";
  const left = until(window.resetsAt, now);
  return `${String(Math.round(window.percent))}%${left === "-" ? "" : ` ${left}`}`;
}

/** How old the usage reading of an account is (`51m ago`). */
export const ageOf = (row: AccountRow, now: Date): string =>
  row.usage.status === "ok" ? ago(row.usage.fetchedAt, now) : "-";
