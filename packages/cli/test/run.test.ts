import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { FAKE_CLAUDE_BIN, FAKE_CODEX_BIN, FakeCli, type FakeTurn } from "@pinux/testkit";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EXIT,
  describeError,
  exitOnBrokenPipe,
  CliError,
  parseUntil,
  renderAccounts,
  run,
  toolLine,
  type AccountRow,
  type Io,
} from "../src/index.js";
import {
  ago,
  clock,
  compactNumber,
  fit,
  localizeTimes,
  maskEmail,
  styler,
  table,
  until,
  visible,
} from "../src/format.js";

/** The same commands as the e2e tests, but in this process, so the code that runs is measured. */
let root: string;
let home: string;
let savedHome: string | undefined;
let claude: FakeCli;
let out: string;
let err: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pinux-cli-run-"));
  home = join(root, "home");
  await mkdir(home);
  await mkdir(join(root, "bin"));
  await symlink(FAKE_CLAUDE_BIN, join(root, "bin", "claude"));
  await symlink(FAKE_CODEX_BIN, join(root, "bin", "codex"));
  claude = await FakeCli.create("claude");
  savedHome = process.env["HOME"];
  process.env["HOME"] = home;
  out = "";
  err = "";
});
afterEach(async () => {
  if (savedHome === undefined) delete process.env["HOME"];
  else process.env["HOME"] = savedHome;
  await rm(root, { recursive: true, force: true });
});

const io = (input = "", extra: Partial<Io> = {}): Io => ({
  out: (t) => (out += t),
  err: (t) => (err += t),
  stdin: Readable.from([input]),
  isTTY: false,
  env: { PATH: `${join(root, "bin")}:${process.env["PATH"] ?? ""}`, HOME: home, ...claude.env },
  now: () => new Date(),
  columns: 80,
  ...extra,
});
/** `chat` runs with no boundary here: the fake CLIs live in folders the boundary hides. The boundary has its own tests. */
const unbounded = (args: string[]): string[] =>
  args.includes("chat")
    ? [...args, "--dangerously-skip-universe", "--reason", "tests with fake CLIs"]
    : args;

const pinux = (args: string[], input = "", extra: Partial<Io> = {}): Promise<number> =>
  run(["--home", join(root, "pinux"), ...unbounded(args)], io(input, extra));

async function account(name: string): Promise<string> {
  const dir = join(home, `.claude-${name}`);
  await mkdir(join(dir, "projects"), { recursive: true });
  await writeFile(
    join(dir, ".claude.json"),
    JSON.stringify({
      oauthAccount: { emailAddress: `${name}@example.com`, organizationType: "claude_pro" },
    }),
  );
  expect(await pinux(["accounts", "add", "claude-code", name, "--dir", dir])).toBe(0);
  return dir;
}
const ok = (text: string): FakeTurn => ({
  steps: [
    { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
    { emit: { type: "assistant", message: { id: "m", content: [{ type: "text", text }] } } },
    { emit: { type: "result", subtype: "success", is_error: false, result: text } },
  ],
});
const limit: FakeTurn = {
  steps: [
    {
      emit: {
        type: "result",
        subtype: "success",
        is_error: true,
        result: "You've hit your limit · resets 11pm (Europe/Madrid)",
      },
    },
    { exit: 1 },
  ],
};

describe("run: accounts", () => {
  it("covers the whole account life", async () => {
    await account("work");
    await account("play");
    expect(await pinux(["accounts"])).toBe(0);
    expect(out).toContain("claude-code-work");
    out = "";
    expect(await pinux(["accounts", "list", "--json"])).toBe(0);
    expect(JSON.parse(out)).toHaveLength(2);
    expect(await pinux(["accounts", "disable", "claude-code-work"])).toBe(0);
    expect(await pinux(["accounts", "enable", "claude-code-work"])).toBe(0);
    expect(await pinux(["accounts", "order", "claude-code-play", "1"])).toBe(0);
    expect(await pinux(["accounts", "pause", "claude-code-play", "--until", "23:59"])).toBe(0);
    expect(await pinux(["accounts", "resume", "claude-code-play"])).toBe(0);
    expect(await pinux(["accounts", "remove", "claude-code-play", "--yes"])).toBe(0);
    out = "";
    expect(await pinux(["accounts", "discover"])).toBe(0);
    // the removed account's folder is still there, so it shows up as unregistered again
    expect(out).toContain("pinux accounts add claude-code play --dir");
  });

  it("says what resume lifted for each kind of hold", async () => {
    await account("work");
    const said = (text: string): FakeTurn => ({
      steps: [
        { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
        { emit: { type: "result", subtype: "success", is_error: true, result: text } },
        { exit: 1 },
      ],
    });
    const resume = async (): Promise<string> => {
      out = "";
      expect(await pinux(["accounts", "resume", "claude-code-work"])).toBe(0);
      return out;
    };
    const chatPinned = async (turn: FakeTurn): Promise<void> => {
      await claude.script([turn]);
      await pinux(["chat", "--account", "claude-code-work"], "hi\n");
    };
    const at = String.raw`until (?:\d\d-\d\d )?\d\d:\d\d`;

    await pinux(["accounts", "pause", "claude-code-work"]);
    expect(await resume()).toBe("claude-code-work is back. It was paused.\n");

    await chatPinned(
      said("Claude Code can't use your Claude subscription, usually because a payment is past due"),
    );
    out = "";
    await pinux(["accounts"]);
    expect(out).toMatch(/claude-code-work +cooling \(billing\) until/);
    expect(await resume()).toMatch(
      new RegExp(`It was cooling \\(billing\\) ${at}\\. If its subscription is still unusable`),
    );

    await chatPinned(limit);
    expect(await resume()).toMatch(new RegExp(`It was cooling \\(usage limit\\) ${at}\\.\\n$`));

    await chatPinned(said("Not logged in · Please run /login"));
    expect(await resume()).toMatch(new RegExp(`It was set aside as signed out ${at}\\.\\n$`));

    expect(await resume()).toBe("claude-code-work was not set aside: nothing to lift.\n");
  });

  it("asks before removing when there is a terminal, and respects a no", async () => {
    await account("work");
    expect(await pinux(["accounts", "remove", "claude-code-work"], "n\n", { isTTY: true })).toBe(0);
    expect(out).toContain("Nothing removed.");
    expect(await pinux(["accounts", "remove", "claude-code-work"], "yes\n", { isTTY: true })).toBe(
      0,
    );
    expect(out).toContain("Removed claude-code-work");
    expect(await pinux(["accounts", "remove", "ghost", "--yes"])).toBe(1);
  });

  it("reports wrong input with exit code 2 and unknown things with 1", async () => {
    expect(await pinux(["accounts", "order", "x", "first"])).toBe(EXIT.usage);
    expect(await pinux(["accounts", "pause", "x", "--until", "noon"])).toBe(EXIT.usage);
    expect(await pinux(["nope"])).toBe(EXIT.usage);
    expect(await pinux(["--help"])).toBe(EXIT.ok);
    expect(await pinux(["accounts", "enable", "ghost"])).toBe(EXIT.error);
  });

  it("opens the sign-in of a new account and confirms who signed in", async () => {
    const seen: string[] = [];
    const runLogin = async (login: { command: string; args: string[] }): Promise<number> => {
      seen.push(`${login.command} ${login.args.join(" ")}`);
      const dir = join(root, "pinux", "accounts", "claude-code-fresh");
      await writeFile(
        join(dir, ".claude.json"),
        JSON.stringify({
          oauthAccount: { emailAddress: "zed@example.com", organizationType: "claude_max" },
        }),
      );
      return 0;
    };
    expect(await pinux(["accounts", "add", "claude-code", "fresh"], "", { runLogin })).toBe(0);
    expect(seen).toEqual(["claude auth login"]);
    expect(out).toContain("Signed in: z**@example.com · claude_max");
    expect(
      await pinux(["accounts", "add", "codex", "other"], "", {
        runLogin: () => Promise.resolve(1),
      }),
    ).toBe(0);
    expect(err).toContain("The sign-in ended with code 1");
    expect(out).toContain("Still signed out. Sign in with: codex login");
  });

  it("reports a sign-in that cannot start", async () => {
    const code = await run(
      ["--home", join(root, "pinux"), "accounts", "add", "claude-code", "fresh"],
      io("", { env: { ...io().env, PATH: "/nonexistent" } }),
    );
    expect(code).toBe(0);
    expect(err).toContain("The sign-in ended with code 127");
  });
});

describe("run: chat, usage and sessions", () => {
  it("chats, relays, lists sessions and shows tokens", async () => {
    await account("work");
    await account("play");
    await claude.script([ok("one"), limit, ok("two")]);
    expect(await pinux(["chat"], "a\nb\n\n/exit\n")).toBe(0);
    expect(out).toContain("Switched account: claude-code-work → claude-code-play");
    out = "";
    expect(await pinux(["sessions"])).toBe(0);
    expect(out).toMatch(/SESSION +PROVIDER/);
    out = "";
    expect(await pinux(["usage", "--tokens"])).toBe(0);
    expect(await pinux(["usage", "ghost"])).toBe(1);
  });

  it("shows an empty state for sessions and usage", async () => {
    expect(await pinux(["sessions"])).toBe(0);
    expect(out).toContain("No sessions yet");
    expect(await pinux(["sessions", "--json"])).toBe(0);
  });

  it("stops a running turn with Ctrl+C and keeps the chat alive", async () => {
    await account("work");
    await claude.script([
      {
        steps: [
          { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
          { waitForSignal: true },
        ],
      },
      ok("after"),
    ]);
    const stdin = new Readable({ read() {} });
    const done = run(["--home", join(root, "pinux"), ...unbounded(["chat"])], io("", { stdin }));
    stdin.push("long task\n");
    await new Promise((r) => setTimeout(r, 700));
    process.emit("SIGINT");
    await new Promise((r) => setTimeout(r, 700));
    stdin.push("next\n/exit\n");
    stdin.push(null);
    expect(await done).toBe(0);
    expect(err).toContain("Stopped.");
    expect(out).toContain("after");
  }, 30_000);

  it("leaves the chat on Ctrl+C at the prompt", async () => {
    await account("work");
    const stdin = new Readable({ read() {} });
    const done = run(
      ["--home", join(root, "pinux"), ...unbounded(["chat"])],
      io("", { stdin, isTTY: true }),
    );
    await new Promise((r) => setTimeout(r, 400));
    process.emit("SIGINT");
    expect(await done).toBe(0);
  });

  it("prints a terminal prompt and hint when there is a TTY", async () => {
    await account("work");
    await claude.script([ok("hi")]);
    expect(await pinux(["chat"], "hello\n/quit\n", { isTTY: true })).toBe(0);
    expect(out).toContain("Type /exit to leave");
    expect(out).toContain("> ");
  });
});

describe("run: more chat paths", () => {
  it("chats with Codex and with a pinned account", async () => {
    const dir = join(home, ".codex-main");
    await mkdir(join(dir, "sessions"), { recursive: true });
    await writeFile(join(dir, "auth.json"), "{}");
    expect(await pinux(["accounts", "add", "codex", "main", "--dir", dir])).toBe(0);
    out = "";
    expect(
      await pinux(
        [
          "chat",
          "--provider",
          "codex",
          "--effort",
          "low",
          "--model",
          "gpt-x",
          "--permission-mode",
          "plan",
        ],
        "hi\n",
      ),
    ).toBe(0);
    expect(out).toContain("hello from the fake");
    out = "";
    expect(await pinux(["chat", "--account", "codex-main", "--cwd", home], "hi\n")).toBe(0);
    expect(out).toContain("hello from the fake");
  });

  it("exits 75 when the chat cannot even open", async () => {
    expect(await pinux(["chat"])).toBe(EXIT.noAccount);
    expect(err).toContain("Register one");
  });

  it("exits 1 for a turn that fails for another reason and keeps going", async () => {
    await account("work");
    await claude.script([
      {
        steps: [
          {
            emit: {
              type: "result",
              subtype: "success",
              is_error: true,
              result: "something strange",
            },
          },
          { exit: 1 },
        ],
      },
      ok("fine"),
    ]);
    expect(await pinux(["chat"], "a\nb\n")).toBe(0);
    expect(err).toContain("Error: something strange");
    expect(out).toContain("fine");
  });

  it("prints a reply with no streamed text and no trailing newline cleanly", async () => {
    await account("work");
    await claude.script([
      {
        steps: [
          { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
          {
            emit: {
              type: "stream_event",
              event: { type: "content_block_start", index: 0, content_block: { type: "text" } },
            },
          },
          {
            emit: {
              type: "stream_event",
              event: {
                type: "content_block_delta",
                index: 0,
                delta: { type: "text_delta", text: "partial " },
              },
            },
          },
          {
            emit: {
              type: "assistant",
              message: { id: "m", content: [{ type: "text", text: "partial " }] },
            },
          },
          { emit: { type: "result", subtype: "success", is_error: false, result: "partial " } },
        ],
      },
    ]);
    out = "";
    expect(await pinux(["chat"], "go\n")).toBe(0);
    expect(out).toMatch(/^partial \nSession: /);
  });
});

describe("run: output in the middle of a line", () => {
  const delta = (text: string) => ({
    emit: {
      type: "stream_event",
      event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    },
  });
  const start = {
    emit: {
      type: "stream_event",
      event: { type: "content_block_start", index: 0, content_block: { type: "text" } },
    },
  };

  it("starts a tool line and a relay notice on a fresh line, and resumes with an explicit folder", async () => {
    await account("work");
    await account("play");
    await claude.script([
      {
        steps: [
          { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
          start,
          delta("working"),
          {
            emit: {
              type: "assistant",
              message: {
                id: "m",
                content: [{ type: "tool_use", id: "t", name: "Read", input: { file_path: "/a" } }],
              },
            },
          },
          delta(" more"),
          {
            emit: {
              type: "result",
              subtype: "success",
              is_error: true,
              result: "You've hit your limit · resets 11pm",
            },
          },
          { exit: 1 },
        ],
      },
      ok("done"),
    ]);
    out = "";
    expect(await pinux(["chat", "--cwd", home], "go\n")).toBe(0);
    expect(out).toMatch(/working\n· Read: \/a\n more\nSwitched account: /);
    const id = /Session: (\S+)/.exec(out)?.[1] ?? "";
    out = "";
    await claude.script([ok("again")]);
    expect(await pinux(["chat", "--resume", id, "--cwd", home], "more\n")).toBe(0);
    expect(out).toContain("again");
  });

  it("rejects a pinned account that does not exist", async () => {
    expect(await pinux(["chat", "--account", "ghost"])).toBe(1);
    expect(err).toContain('No account "ghost"');
  });
});

describe("run: what the windows and the state look like", () => {
  const soon = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString();
  async function withUsage(name: string, utilization: object): Promise<string> {
    const dir = join(home, `.claude-${name}`);
    await mkdir(join(dir, "projects"), { recursive: true });
    await writeFile(
      join(dir, ".claude.json"),
      JSON.stringify({
        oauthAccount: {
          emailAddress: `${name}@example.com`,
          organizationName: "Acme",
          organizationType: "claude_max",
        },
        cachedUsageUtilization: { fetchedAtMs: Date.now() - 3 * 3_600_000, utilization },
      }),
    );
    expect(await pinux(["accounts", "add", "claude-code", name, "--dir", dir])).toBe(0);
    return dir;
  }

  it("shows a window above 75 % as a warning, an expired window as a dash, and identity details", async () => {
    await withUsage("hot", {
      five_hour: { utilization: 82, resets_at: soon(106) },
      seven_day: { utilization: 10, resets_at: soon(-60) },
    });
    out = "";
    expect(await pinux(["accounts"])).toBe(0);
    expect(out).toMatch(/hot +warning 82% 5h +82% 1h4\d +- +3h ago/);
    expect(out).toContain("claude_max");
    out = "";
    expect(await pinux(["usage", "claude-code-hot"])).toBe(0);
    expect(out).toMatch(/5 h: 82%, resets in 1h4\d\n {2}7 d: 10% \(window already reset\)/);
  });

  it("shows a window with no reset time, a missing window and the plain usage JSON", async () => {
    await withUsage("odd", { five_hour: { utilization: 40 } });
    out = "";
    expect(await pinux(["usage", "--json"])).toBe(0);
    const [row] = JSON.parse(out) as {
      usage: { status: string; fiveHour: { percent: number }; sevenDay: null };
    }[];
    expect(row?.usage).toMatchObject({ status: "ok", fiveHour: { percent: 40 }, sevenDay: null });
    out = "";
    expect(await pinux(["usage"])).toBe(0);
    expect(out).toMatch(/5 h: 40%\n {2}7 d: -/);
  });

  it("lists discover results as JSON, and unregistered signed-out folders", async () => {
    const dir = join(home, ".claude-new");
    await mkdir(join(dir, "projects"), { recursive: true });
    expect(await pinux(["accounts", "discover"])).toBe(0);
    expect(out).toMatch(/signed out/);
    out = "";
    expect(await pinux(["accounts", "discover", "--json"])).toBe(0);
    expect(JSON.parse(out)).toHaveLength(1);
    // a folder with a default-style name gets the label "default"
    await mkdir(join(home, ".codex", "sessions"), { recursive: true });
    out = "";
    await pinux(["accounts", "discover"]);
    expect(out).toContain("pinux accounts add codex default --dir");
  });

  it("shows the paused-with-no-end and the cooling states from the pool", async () => {
    await account("work");
    expect(await pinux(["accounts", "pause", "claude-code-work"])).toBe(0);
    out = "";
    expect(await pinux(["accounts"])).toBe(0);
    expect(out).toMatch(/claude-code-work +paused +-/);
  });
});

describe("a closed pipe", () => {
  it("leaves quietly on EPIPE (pinux accounts | head) and rethrows anything else", () => {
    const stream = new EventEmitter();
    const exits: number[] = [];
    exitOnBrokenPipe(stream, (code) => exits.push(code));
    stream.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
    expect(exits).toEqual([0]);
    expect(() => stream.emit("error", Object.assign(new Error("disk"), { code: "EIO" }))).toThrow(
      "disk",
    );
  });
});

describe("helpers", () => {
  const now = new Date("2026-11-28T12:00:00");

  it("formats durations, ages and clock times", () => {
    expect(until(new Date(now.getTime() + 106 * 60_000).toISOString(), now)).toBe("1h46");
    expect(until(new Date(now.getTime() + 5 * 24 * 3_600_000).toISOString(), now)).toBe("5d");
    expect(until(new Date(now.getTime() + 20_000).toISOString(), now)).toBe("1m");
    expect(until(new Date(now.getTime() + 20 * 60_000).toISOString(), now)).toBe("20m");
    expect([until(null, now), until("2020-01-01T00:00:00Z", now)]).toEqual(["-", "-"]);
    expect(ago(new Date(now.getTime() - 30_000).toISOString(), now)).toBe("now");
    expect(ago(new Date(now.getTime() - 51 * 60_000).toISOString(), now)).toBe("51m ago");
    expect(ago(new Date(now.getTime() - 13 * 3_600_000).toISOString(), now)).toBe("13h ago");
    expect(ago(new Date(now.getTime() - 3 * 24 * 3_600_000).toISOString(), now)).toBe("3d ago");
    expect(ago(null, now)).toBe("-");
    expect(clock(new Date(2026, 10, 28, 18, 5).toISOString(), now)).toBe("18:05");
    expect(clock(new Date(2026, 11, 2, 9, 0).toISOString(), now)).toMatch(/^12-0[12] \d\d:00$/);
  });

  it("masks emails, shortens text and numbers", () => {
    expect(maskEmail("ana@example.com")).toBe("a**@example.com");
    expect(maskEmail("nonsense")).toBe("***");
    expect(fit("abcdef", 4)).toBe("abc…");
    expect(fit("abc", 1)).toBe("a");
    expect(compactNumber(12)).toBe("12");
    expect(compactNumber(1500)).toBe("1.5k");
    expect(compactNumber(25_000)).toBe("25k");
    expect(compactNumber(2_500_000)).toBe("2.5M");
  });

  it("makes a table that fits the width and keeps protected columns whole", () => {
    const rows = [["1", "a-very-long-account-name-that-goes-on", "x".repeat(60)]];
    const fitted = table(["#", "ACCOUNT", "OTHER"], rows, 40);
    for (const line of fitted.split("\n")) expect(line.length).toBeLessThanOrEqual(40);
    expect(
      table(["#", "ID", "OTHER"], [["1", "id-0123456789-abcdef", "x".repeat(60)]], 40, [2]),
    ).toContain("id-0123456789-abcdef");
    expect(table(["A"], [["short"]], 3)).toContain("short");
  });

  it("only uses colors on a terminal without NO_COLOR", () => {
    expect(styler({ isTTY: true, env: {} }).green("x")).toBe("\u001B[32mx\u001B[0m");
    expect(styler({ isTTY: true, env: { NO_COLOR: "1" } }).green("x")).toBe("x");
    expect(styler({ isTTY: false, env: {} }).red("x")).toBe("x");
    expect(visible("\u001B[32mx\u001B[0m")).toBe("x");
  });

  it("shows the times inside a message as local clock times", () => {
    const at = new Date(2026, 10, 28, 23, 59);
    expect(
      localizeTimes(`It comes back at ${at.toISOString()}. Bye.`, new Date(2026, 10, 28, 12, 0)),
    ).toBe("It comes back at 23:59. Bye.");
    expect(localizeTimes("no time here", at)).toBe("no time here");
  });

  it("parses --until as today or tomorrow", () => {
    expect(parseUntil("18:30", now).getHours()).toBe(18);
    expect(parseUntil("08:00", now).getDate()).toBe(29);
    expect(() => parseUntil("99:99", now)).toThrow(CliError);
  });

  it("describes errors with the right exit code", () => {
    expect(describeError(new CliError("x", 2))).toEqual({ message: "x", exitCode: 2 });
    expect(describeError("plain string")).toEqual({ message: "plain string", exitCode: 1 });
    expect(describeError(new Error("boom"))).toEqual({ message: "boom", exitCode: 1 });
  });

  it("summarizes a tool call in one short line", () => {
    expect(toolLine("Bash", { command: "ls   -la" })).toBe("· Bash: ls -la");
    expect(toolLine("Read", { file_path: "/a/b.txt" })).toBe("· Read: /a/b.txt");
    expect(toolLine("Odd", undefined)).toBe("· Odd");
    expect(toolLine("Bash", { command: "x".repeat(100) }).length).toBeLessThanOrEqual(72);
  });

  it("renders every state in the table", () => {
    const base = {
      order: 1,
      provider: "p",
      label: "l",
      enabled: true,
      loggedIn: true,
      problems: [],
      identity: null,
      configDir: "/x",
      activity: { sessions: 0, lastActivityAt: null },
      usage: { status: "unavailable", reason: "n", source: "p" },
      window: null,
      percent: null,
      until: null,
    } as const;
    const states = ["ready", "warning", "paused", "cooling", "disabled", "logged-out"] as const;
    const rows = states.map((state, i) => ({
      ...base,
      id: `acc-${String(i)}`,
      state,
      ...(state === "warning" ? { percent: 82, window: "fiveHour" as const } : {}),
      ...(state === "cooling" ? { until: new Date(Date.now() + 3_600_000).toISOString() } : {}),
    })) as unknown as AccountRow[];
    const text = renderAccounts(
      rows,
      new Date(),
      { columns: 80, isTTY: false, env: {} },
      styler({ isTTY: false, env: {} }),
    );
    expect(text).toMatch(/warning 82% 5h/);
    expect(text).toMatch(/cooling until/);
    expect(text).toMatch(/logged out/);
    expect(text).toContain("signed out");
  });
});
