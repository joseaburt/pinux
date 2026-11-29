import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Command, CommanderError } from "commander";
import type { LoginCommand, ResumeResult } from "@pinux/accounts";
import { loadRows, ageOf, stateText, windowText, type AccountRow } from "./accounts-view.js";
import { runChat, universeOf, type ChatOptions } from "./chat.js";
import { openServices, type Services } from "./context.js";
import { CliError, describeError, EXIT } from "./errors.js";
import { ago, clock, compactNumber, maskEmail, styler, table, until } from "./format.js";
import type { Io } from "./io.js";

interface GlobalOptions {
  home?: string;
  json?: boolean;
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** `18:00` as a time today, or tomorrow if it already passed. */
export function parseUntil(text: string, now: Date): Date {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match)
    throw new CliError(
      `"${text}" is not a time. Use HH:MM, for example --until 18:00.`,
      EXIT.usage,
    );
  const at = new Date(now);
  at.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}

async function confirm(question: string, io: Io): Promise<boolean> {
  if (!io.isTTY) throw new CliError(`${question} Pass --yes to confirm when there is no terminal.`);
  io.out(`${question} [y/N] `);
  const lines = createInterface({ input: io.stdin });
  for await (const line of lines) {
    lines.close();
    return /^y(es)?$/i.test(line.trim());
  }
  return false;
}

/** Runs the sign-in command of a CLI interactively, with the terminal. Never sees what is typed or the token. */
function runLogin(login: LoginCommand): Promise<number> {
  return new Promise((resolve) => {
    const env = Object.fromEntries(
      Object.entries(login.env).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const child = spawn(login.command, login.args, { stdio: "inherit", env });
    child.on("error", () => {
      resolve(127);
    });
    child.on("close", (code) => {
      resolve(code ?? 1);
    });
  });
}

async function version(): Promise<string> {
  const text = await readFile(new URL("../package.json", import.meta.url), "utf8");
  return (JSON.parse(text) as { version: string }).version;
}

/** Builds the command tree. `exitOverride` turns commander's exits into exceptions the caller maps to codes. */
export function buildProgram(
  io: Io,
  versionText: string,
): {
  program: Command;
  withServices: <T>(fn: (s: Services, opts: GlobalOptions) => Promise<T>) => Promise<T>;
} {
  const program = new Command("pinux");
  program
    .description(
      "Manage your AI subscriptions and chat with Claude Code or Codex, switching accounts by itself.",
    )
    .version(versionText, "-v, --version")
    .option("--home <dir>", "folder where pinux keeps its data (default: $PINUX_HOME or ~/.pinux)")
    .option("--json", "machine-readable output (read commands)")
    .exitOverride()
    .configureOutput({
      writeOut: (s) => {
        io.out(s);
      },
      writeErr: (s) => {
        io.err(s);
      },
    })
    .showHelpAfterError("(run with --help for usage)");

  const globals = (): GlobalOptions => program.opts<GlobalOptions>();
  const withServices = async <T>(
    fn: (s: Services, opts: GlobalOptions) => Promise<T>,
  ): Promise<T> => {
    const services = await openServices(globals().home, io);
    try {
      return await fn(services, globals());
    } finally {
      await services.harness.stop();
    }
  };
  const style = styler(io);
  const now = (): Date => io.now();

  // ---- accounts -------------------------------------------------------------------------------------------------------
  const accounts = program
    .command("accounts")
    .description("Your accounts: list, add, remove, order, pause…");
  accounts
    .command("list", { isDefault: true })
    .description("Show every account: state, usage of the 5 h and 7 d windows, and activity")
    .option("--show-email", "show full emails instead of masked ones")
    .action(async (opts: { showEmail?: boolean }) => {
      await withServices(async (services, g) => {
        const rows = await loadRows(services, { showEmail: opts.showEmail === true });
        if (g.json === true) {
          io.out(json(rows));
          return;
        }
        if (rows.length === 0) {
          io.out(
            "No accounts yet. Add one with: pinux accounts add <claude-code|codex> <label> [--dir <folder>]\nSee what is on this machine: pinux accounts discover\n",
          );
          return;
        }
        io.out(`${renderAccounts(rows, now(), io, style)}\n`);
      });
    });

  accounts
    .command("add <provider> <label>")
    .description(
      "Register an account. With --dir, a folder where the CLI is already signed in; without it, a new folder and its sign-in",
    )
    .option("--dir <folder>", "an existing account folder (for example ~/.claude-work)")
    .action(async (provider: string, label: string, opts: { dir?: string }) => {
      await withServices(async (services) => {
        const { account, login } = await services.accounts.add({
          provider,
          label,
          ...(opts.dir ? { configDir: opts.dir } : {}),
        });
        io.out(`Registered ${account.id} (${account.configDir}).\n`);
        if (login) {
          io.out(
            `Not signed in yet. Opening "${login.command} ${login.args.join(" ")}" for this account…\n`,
          );
          const code = await (io.runLogin ?? runLogin)(login);
          if (code !== 0)
            io.err(
              `The sign-in ended with code ${String(code)}. Run it again with: pinux accounts add ... or sign in by hand.\n`,
            );
        }
        const health = await services.accounts.health(account.id);
        if (health.loggedIn) {
          const who = health.identity?.email
            ? maskEmail(health.identity.email)
            : (health.identity?.note ?? "signed in");
          io.out(`Signed in: ${who}${health.identity?.plan ? ` · ${health.identity.plan}` : ""}\n`);
        } else {
          io.out(
            `Still signed out. Sign in with: ${login ? `${login.command} ${login.args.join(" ")}` : "the CLI's own login"}\n`,
          );
        }
      });
    });

  accounts
    .command("remove <id>")
    .description("Unregister an account. Its folder is never deleted")
    .option("-y, --yes", "do not ask")
    .action(async (id: string, opts: { yes?: boolean }) => {
      await withServices(async (services) => {
        const account = await services.accounts.get(id);
        if (
          opts.yes !== true &&
          !(await confirm(`Remove ${id}? Its folder ${account.configDir} will NOT be deleted.`, io))
        ) {
          io.out("Nothing removed.\n");
          return;
        }
        await services.accounts.remove(id);
        io.out(`Removed ${id}. Its folder was not deleted: ${account.configDir}\n`);
      });
    });

  for (const [name, verb] of [
    ["enable", "Use"],
    ["disable", "Stop using"],
  ] as const) {
    accounts
      .command(`${name} <id>`)
      .description(`${verb} an account for new work`)
      .action(async (id: string) => {
        await withServices(async (services) => {
          await (name === "enable" ? services.accounts.enable(id) : services.accounts.disable(id));
          io.out(`${id} is now ${name === "enable" ? "enabled" : "disabled"}.\n`);
        });
      });
  }

  accounts
    .command("order <id> <position>")
    .description("Move an account to a position (1 = first)")
    .action(async (id: string, position: string) => {
      await withServices(async (services) => {
        const n = Number(position);
        if (!Number.isInteger(n))
          throw new CliError(
            `"${position}" is not a position. Use a whole number from 1.`,
            EXIT.usage,
          );
        const list = await services.accounts.reorder(id, n);
        io.out(`${list.map((a) => `${String(a.order)}. ${a.id}`).join("\n")}\n`);
      });
    });

  accounts
    .command("pause <id>")
    .description(
      "Keep an account out of the distribution (to reserve it). Sessions on it move to another account",
    )
    .option("--until <HH:MM>", "resume by itself at this time (today, or tomorrow if it passed)")
    .action(async (id: string, opts: { until?: string }) => {
      await withServices(async (services) => {
        const until_ = opts.until ? parseUntil(opts.until, now()) : undefined;
        await services.pool.pause(id, until_);
        io.out(
          `${id} is paused${until_ ? ` until ${clock(until_.toISOString(), now())}` : " until you run: pinux accounts resume " + id}.\n`,
        );
      });
    });

  accounts
    .command("resume <id>")
    .description(
      "Bring an account back now: lifts its pause, its cool-down (limit or billing) and its signed-out hold",
    )
    .action(async (id: string) => {
      await withServices(async (services) => {
        const lifted = await services.pool.resume(id);
        io.out(`${resumeText(id, lifted, now())}\n`);
      });
    });

  accounts
    .command("discover")
    .description("Account folders on this machine that are not registered yet")
    .action(async () => {
      await withServices(async (services, g) => {
        const found = await services.accounts.discover();
        if (g.json === true) {
          io.out(json(found));
          return;
        }
        if (found.length === 0) {
          io.out("No unregistered account folders found.\n");
          return;
        }
        for (const d of found) {
          const label =
            (d.configDir.split("/").at(-1) ?? "account").replace(/^\.(claude|codex)-?/, "") ||
            "default";
          io.out(
            `${d.provider}  ${d.configDir}  ${d.loggedIn ? "signed in" : "signed out"}\n  pinux accounts add ${d.provider} ${label} --dir ${d.configDir}\n`,
          );
        }
      });
    });

  // ---- usage ----------------------------------------------------------------------------------------------------------
  program
    .command("usage [id]")
    .description("Quota used in the 5 h and 7 d windows and, with --tokens, tokens per model")
    .option("--tokens", "also show tokens per model")
    .action(async (id: string | undefined, opts: { tokens?: boolean }) => {
      await withServices(async (services, g) => {
        const list = (await services.accounts.list()).filter(
          (a) => id === undefined || a.id === id,
        );
        if (id !== undefined && list.length === 0) await services.accounts.get(id);
        const data = await Promise.all(
          list.map(async (a) => ({
            id: a.id,
            usage: await services.accounts.usage(a.id),
            ...(opts.tokens === true ? { tokens: await services.accounts.tokenUsage(a.id) } : {}),
          })),
        );
        if (g.json === true) {
          io.out(json(data));
          return;
        }
        for (const d of data) {
          io.out(`${style.bold(d.id)}\n`);
          if (d.usage.status === "ok") {
            const cell = (w: typeof d.usage.fiveHour): string =>
              w
                ? `${String(Math.round(w.percent))}%${w.expired ? " (window already reset)" : w.resetsAt ? `, resets in ${until(w.resetsAt, now())}` : ""}`
                : "-";
            io.out(
              `  5 h: ${cell(d.usage.fiveHour)}\n  7 d: ${cell(d.usage.sevenDay)}\n  data: ${ago(d.usage.fetchedAt, now())}\n`,
            );
          } else io.out(`  usage unavailable: ${d.usage.reason}\n`);
          if ("tokens" in d) {
            const rows = Object.entries(d.tokens).map(([model, t]) => [
              model,
              compactNumber(t.input),
              compactNumber(t.output),
              compactNumber(t.cacheRead),
              compactNumber(t.cacheWrite),
            ]);
            io.out(
              rows.length > 0
                ? `${table(
                    ["  MODEL", "INPUT", "OUTPUT", "CACHE READ", "CACHE WRITE"],
                    rows.map((r) => [`  ${r[0] ?? ""}`, ...r.slice(1)]),
                    io.columns,
                  )}\n`
                : "  tokens: none recorded yet\n",
            );
          }
        }
      });
    });

  // ---- chat -----------------------------------------------------------------------------------------------------------
  program
    .command("chat")
    .description(
      "Talk to Claude Code or Codex. If the account runs out, the same conversation goes on in another one",
    )
    .option("--provider <name>", "claude-code or codex (default: claude-code)")
    .option("--model <name>", "model as the CLI takes it, for example haiku")
    .option("--effort <level>", "reasoning effort as the CLI takes it")
    .option("--account <id>", "use this account and never switch to another")
    .option("--resume <sessionId>", "pick up a session from `pinux sessions`")
    .option("--cwd <folder>", "folder the agent works in (default: here)")
    .option(
      "--permission-mode <mode>",
      "plan, acceptEdits or bypassPermissions (default: the CLI's own)",
    )
    .option(
      "--universe <folder>",
      "the folder the agent may see and touch (default: the working folder)",
    )
    .option(
      "--zone <path:level>",
      "open another folder: <path>:<none|read|read-write>. Repeat it for more",
      (value: string, previous: string[]) => [...previous, value],
      [] as string[],
    )
    .option(
      "--allow-domain <domain>",
      "let the agent call this domain, or *.domain for its subdomains. Repeat it for more",
      (value: string, previous: string[]) => [...previous, value],
      [] as string[],
    )
    .option(
      "--dangerously-skip-universe",
      "run with NO boundary: the agent can reach everything you can",
    )
    .option(
      "--reason <text>",
      "why you run with no boundary (needed by --dangerously-skip-universe)",
    )
    .action(async (opts: ChatOptions & { permissionMode?: string }) => {
      universeOf(opts); // a bad option is a usage error before anything opens
      const mode = opts.permissionMode;
      if (mode !== undefined && !["plan", "acceptEdits", "bypassPermissions"].includes(mode)) {
        throw new CliError(
          `Unknown permission mode "${mode}". Use plan, acceptEdits or bypassPermissions.`,
          EXIT.usage,
        );
      }
      const code = await withServices((services) => runChat(services, opts, io));
      process.exitCode = code;
      exitCode.value = code;
    });

  // ---- sessions -------------------------------------------------------------------------------------------------------
  program
    .command("sessions")
    .description("Sessions pinux remembers, newest first")
    .action(async () => {
      await withServices(async (services, g) => {
        const list = await services.agents.list();
        if (g.json === true) {
          io.out(json(list));
          return;
        }
        if (list.length === 0) {
          io.out("No sessions yet. Start one with: pinux chat\n");
          return;
        }
        io.out(
          `${table(
            ["SESSION", "PROVIDER", "ACCOUNT", "WHEN", "FOLDER", "TITLE"],
            list.map((r) => [
              r.sessionId,
              r.provider,
              r.accountId,
              ago(r.updatedAt, now()),
              r.cwd,
              r.title,
            ]),
            io.columns,
            [4, 5],
          )}\n`,
        );
      });
    });

  return { program, withServices };
}

const exitCode = { value: 0 as number };

/** `pinux accounts` as a table (80 columns), plus who is signed in. */
export function renderAccounts(
  rows: AccountRow[],
  now: Date,
  io: Pick<Io, "columns" | "isTTY" | "env">,
  style: ReturnType<typeof styler>,
): string {
  const body = rows.map((r) => [
    String(r.order),
    r.id,
    stateText(r, now, style),
    windowText(r.usage.status === "ok" ? r.usage.fiveHour : null, now),
    windowText(r.usage.status === "ok" ? r.usage.sevenDay : null, now),
    ageOf(r, now),
    `${String(r.activity.sessions)}${r.activity.lastActivityAt ? ` · ${ago(r.activity.lastActivityAt, now)}` : ""}`,
  ]);
  const who = rows.map((r) => {
    const i = r.identity;
    const text = [i?.email, i?.plan, i?.note]
      .filter((x) => x !== undefined && x !== "")
      .join(" · ");
    return `  ${r.id}: ${text === "" ? style.dim("signed out") : text}`;
  });
  return `${table(["#", "ACCOUNT", "STATE", "5H", "7D", "DATA", "SESSIONS"], body, io.columns)}\n\n${who.join("\n")}`;
}

/** Runs the CLI with `argv` (without `node` and the script) and returns the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  exitCode.value = 0;
  try {
    const { program } = buildProgram(io, await version());
    await program.parseAsync(argv, { from: "user" });
    return exitCode.value;
  } catch (error) {
    if (error instanceof CommanderError) {
      // --help and --version are not errors; a wrong usage is code 2.
      return error.exitCode === 0 ? EXIT.ok : EXIT.usage;
    }
    const { message, exitCode: code } = describeError(error, io.now());
    io.err(`Error: ${message}\n`);
    return code;
  }
}

/** What `pinux accounts resume` says: what it lifted, or that nothing held the account. */
function resumeText(id: string, lifted: ResumeResult, now: Date): string {
  const end = (iso: string | null): string => (iso ? ` until ${clock(iso, now)}` : "");
  const parts = [
    ...(lifted.pause ? [`paused${end(lifted.pause.until)}`] : []),
    ...(lifted.cooldown
      ? [
          `cooling${lifted.cooldown.kind === "account" ? " (billing)" : " (usage limit)"}${end(lifted.cooldown.until)}`,
        ]
      : []),
    ...(lifted.auth ? [`set aside as signed out${end(lifted.auth.until)}`] : []),
  ];
  if (parts.length === 0) return `${id} was not set aside: nothing to lift.`;
  const back = `${id} is back. It was ${parts.join(", ")}.`;
  return lifted.cooldown?.kind === "account"
    ? `${back} If its subscription is still unusable, it will be set aside again on the next turn.`
    : back;
}
