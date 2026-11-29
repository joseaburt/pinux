import { createInterface } from "node:readline";
import type { AgentEvent, Session, SessionRef, UniverseOptions } from "@pinux/agents";
import type { Services } from "./context.js";
import { CliError, EXIT } from "./errors.js";
import { localizeTimes, styler } from "./format.js";
import type { Io } from "./io.js";
import { createViolationPrinter, universeLines } from "./universe-notice.js";

/** Options of `pinux chat`. */
export interface ChatOptions {
  provider?: string;
  model?: string;
  effort?: string;
  account?: string;
  resume?: string;
  cwd?: string;
  permissionMode?: "plan" | "acceptEdits" | "bypassPermissions";
  /** Another universe folder than the working one. */
  universe?: string;
  /** Extra zones as `<path>:<none|read|read-write>`. */
  zone?: string[];
  /** Extra domains the agent may call. */
  allowDomain?: string[];
  /** Run with no boundary. Needs `reason`. */
  dangerouslySkipUniverse?: boolean;
  reason?: string;
}

const LEVELS = ["none", "read", "read-write"] as const;

/** The universe the options ask for. Everything it does not say stays at the default: the working folder. */
export function universeOf(options: ChatOptions): UniverseOptions | undefined {
  if (options.dangerouslySkipUniverse === true) {
    const reason = options.reason?.trim();
    if (!reason) {
      throw new CliError(
        '--dangerously-skip-universe runs the agent with no boundary at all: say why with --reason "…".',
        EXIT.usage,
      );
    }
    return { unrestricted: { reason } };
  }
  const zones = (options.zone ?? []).map((text) => {
    const at = text.lastIndexOf(":");
    const level = text.slice(at + 1);
    if (at <= 0 || !LEVELS.includes(level as (typeof LEVELS)[number])) {
      throw new CliError(
        `Bad --zone "${text}". Write it as <path>:<none|read|read-write>, for example ../shared:read.`,
        EXIT.usage,
      );
    }
    return { path: text.slice(0, at), level: level as (typeof LEVELS)[number] };
  });
  const allowDomains = options.allowDomain ?? [];
  if (options.universe === undefined && zones.length === 0 && allowDomains.length === 0) {
    return undefined;
  }
  return {
    origin: "option",
    ...(options.universe === undefined ? {} : { root: options.universe }),
    ...(zones.length > 0 ? { zones } : {}),
    ...(allowDomains.length > 0 ? { allowDomains } : {}),
  };
}

/** One short line for a tool: `· Bash: ls -la`. */
export function toolLine(name: string, input: unknown): string {
  const i = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const detail = [i["command"], i["file_path"], i["path"], i["pattern"], i["url"]].find(
    (v) => typeof v === "string",
  );
  const text = typeof detail === "string" ? detail.replace(/\s+/g, " ") : "";
  return `· ${name}${text ? `: ${text.length > 60 ? `${text.slice(0, 59)}…` : text}` : ""}`;
}

/** The line printed when a conversation moves to another account. */
export const RELAY_NOTICE = (from: string, to: string): string =>
  `Switched account: ${from} → ${to}. This reply may be slower and use more tokens.`;

/**
 * `pinux chat`: a plain conversation in the terminal. Text streams as it is written, tools get one short line, and a relay is
 * announced. Lines come from stdin (a terminal or a pipe); `/exit` or the end of input leaves; Ctrl+C aborts the running turn.
 */
export async function runChat(services: Services, options: ChatOptions, io: Io): Promise<number> {
  const style = styler(io);
  const session = await openSession(services, options);
  const lines = createInterface({ input: io.stdin, terminal: false });
  const controller = { current: undefined as AbortController | undefined };
  // With no boundary the person is told on every turn, not only at the start.
  const free = { reason: universeOf(options)?.unrestricted?.reason, turns: 0 };
  const onSigint = (): void => {
    if (controller.current) controller.current.abort();
    else lines.close();
  };
  process.on("SIGINT", onSigint);

  let code: number = EXIT.ok;
  try {
    if (io.isTTY)
      io.out(
        style.dim(
          `Chatting on ${session.ref.accountId}. Type /exit to leave, Ctrl+C stops a reply.\n`,
        ),
      );
    const prompt = (): void => {
      if (io.isTTY) io.out(style.bold("> "));
    };
    prompt();
    for await (const raw of lines) {
      const text = raw.trim();
      if (text === "") {
        prompt();
        continue;
      }
      if (text === "/exit" || text === "/quit") break;
      code = await turn(session, text, io, style, controller, free);
      prompt();
    }
  } finally {
    process.off("SIGINT", onSigint);
    lines.close();
  }
  const id = session.ref.sessionId;
  io.out(
    `${io.isTTY ? "\n" : ""}${id ? `Session: ${id}  (resume with: pinux chat --resume ${id})\n` : ""}`,
  );
  return code;
}

const pickUniverse = (universe: UniverseOptions | undefined): { universe?: UniverseOptions } =>
  universe ? { universe } : {};

async function openSession(services: Services, options: ChatOptions): Promise<Session> {
  const common = {
    ...(options.model ? { model: options.model } : {}),
    ...(options.effort ? { effort: options.effort } : {}),
    ...(options.permissionMode ? { permissionMode: options.permissionMode } : {}),
    cwd: options.cwd ?? process.cwd(),
    ...pickUniverse(universeOf(options)),
  };
  if (options.resume) {
    const record = (await services.agents.list()).find((r) => r.sessionId === options.resume);
    if (!record)
      throw new CliError(
        `No remembered session "${options.resume}". Run "pinux sessions" to see them.`,
      );
    const ref: SessionRef = {
      provider: record.provider,
      accountId: record.accountId,
      sessionId: record.sessionId,
      started: true,
    };
    return services.agents.resume(ref, { ...common, cwd: options.cwd ?? record.cwd });
  }
  const accountProvider = options.account
    ? (await services.accounts.get(options.account)).provider
    : undefined;
  const provider = options.provider ?? accountProvider ?? "claude-code";
  return services.agents.open({
    provider,
    ...common,
    ...(options.account ? { accountId: options.account } : {}),
  });
}

/** Runs one turn, printing as it goes. Returns 0, or 75 when no account could take it. */
async function turn(
  session: Session,
  text: string,
  io: Io,
  style: ReturnType<typeof styler>,
  controller: { current: AbortController | undefined },
  free: { reason: string | undefined; turns: number },
): Promise<number> {
  if (free.reason !== undefined && free.turns > 0) {
    io.err(
      `${style.red(`warning: NO BOUNDARY — the agent can reach everything you can (${free.reason})`)}\n`,
    );
  }
  free.turns += 1;
  const abort = new AbortController();
  controller.current = abort;
  let streamed = false;
  const state = { atLineStart: true };
  const write = (s: string): void => {
    io.out(s);
    state.atLineStart = s.endsWith("\n");
  };
  const stream = session.send(text, { signal: abort.signal });
  const stopped = createViolationPrinter(
    (line) => {
      io.err(`${style.yellow(line)}\n`);
    },
    {
      pathDirs: (io.env["PATH"] ?? "").split(":"),
    },
  );
  for await (const event of stream) {
    if (event.type === "universe.violation") {
      stopped.add(event);
      continue;
    }
    if (event.type === "universe.ready") free.reason = event.universe.unrestricted?.reason;
    streamed = show(event, io, style, write, streamed, () => state.atLineStart);
  }
  const result = await stream.result;
  stopped.finish();
  controller.current = undefined;
  if (!state.atLineStart) write("\n");
  if (result.ok) return EXIT.ok;
  const failure = result.failure;
  if (failure?.kind === "aborted") {
    io.err(style.dim("Stopped.\n"));
    return EXIT.ok;
  }
  io.err(`Error: ${localizeTimes(failure?.message ?? "The turn failed.", io.now())}\n`);
  if (failure?.kind === "no-account-available") {
    if (failure.pendingPrompt)
      io.err(`Your message was not lost: ${JSON.stringify(failure.pendingPrompt)}\n`);
    return EXIT.noAccount;
  }
  return EXIT.error;
}

/** Prints one event. Returns whether text has been streamed in the current block (so the completed block is not printed twice). */
function show(
  event: AgentEvent,
  io: Io,
  style: ReturnType<typeof styler>,
  write: (s: string) => void,
  streamed: boolean,
  atLineStart: () => boolean,
): boolean {
  switch (event.type) {
    case "text.delta":
      write(event.text);
      return true;
    case "text.completed":
      if (!streamed) write(`${event.text}\n`);
      else if (!atLineStart()) write("\n");
      return false;
    case "tool.started":
      if (!atLineStart()) write("\n");
      write(`${style.dim(toolLine(event.name, event.input))}\n`);
      return streamed;
    case "account.relayed":
      if (!atLineStart()) write("\n");
      write(`${style.yellow(RELAY_NOTICE(event.from, event.to))}\n`);
      return false;
    case "universe.ready": {
      const { info, warnings } = universeLines(event.universe);
      for (const line of info) io.err(`${style.dim(line)}\n`);
      for (const line of warnings) io.err(`${style.red(line)}\n`);
      return streamed;
    }
    default:
      return streamed;
  }
}
