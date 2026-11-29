import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FAKE_CLAUDE_BIN, FAKE_CODEX_BIN, FakeCli, type FakeTurn } from "@pinux/testkit";
import { createSrtConfinement } from "@pinux/universe-srt";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** The compiled CLI, run as a person would: a temporary HOME and PINUX_HOME, and fake `claude` and `codex` on the PATH. */
const BIN = fileURLToPath(new URL("../dist/bin.js", import.meta.url));
let root: string;
let home: string;
let pinuxHome: string;
let claude: FakeCli;
let codex: FakeCli;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pinux-cli-e2e-"));
  home = join(root, "home");
  pinuxHome = join(root, "pinux");
  await mkdir(home);
  const bin = join(root, "bin");
  await mkdir(bin);
  await symlink(FAKE_CLAUDE_BIN, join(bin, "claude"));
  await symlink(FAKE_CODEX_BIN, join(bin, "codex"));
  claude = await FakeCli.create("claude");
  codex = await FakeCli.create("codex");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

interface Result {
  stdout: string;
  stderr: string;
  code: number;
}

function pinux(
  args: string[],
  options: {
    input?: string;
    env?: Record<string, string>;
    noHome?: boolean;
    /** Keep the boundary: by default `chat` runs with none, because the fake CLIs live in folders the boundary hides. */
    confined?: boolean;
  } = {},
): Promise<Result> {
  const full =
    args[0] === "chat" && options.confined !== true
      ? [...args, "--dangerously-skip-universe", "--reason", "e2e with fake CLIs"]
      : args;
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [BIN, ...(options.noHome ? [] : ["--home", pinuxHome]), ...full],
      {
        env: {
          PATH: `${join(root, "bin")}:${process.env["PATH"] ?? ""}`,
          HOME: home,
          ...claude.env,
          ...codex.env,
          ...options.env,
        },
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("close", (code) => {
      resolve({ stdout, stderr, code: code ?? -1 });
    });
    child.stdin.end(options.input ?? "");
  });
}

async function claudeDir(name: string, email = `${name}@example.com`): Promise<string> {
  const dir = join(home, `.claude-${name}`);
  await mkdir(join(dir, "projects"), { recursive: true });
  await writeFile(
    join(dir, ".claude.json"),
    JSON.stringify({ oauthAccount: { emailAddress: email, organizationType: "claude_pro" } }),
  );
  return dir;
}
async function codexDir(name: string): Promise<string> {
  const dir = join(home, `.codex-${name}`);
  await mkdir(join(dir, "sessions"), { recursive: true });
  await writeFile(join(dir, "auth.json"), "{}");
  return dir;
}
async function addTwoClaude(): Promise<{ work: string; play: string }> {
  const [work, play] = [
    await claudeDir("work", "ana@example.com"),
    await claudeDir("play", "bo@example.com"),
  ];
  expect((await pinux(["accounts", "add", "claude-code", "work", "--dir", work])).code).toBe(0);
  expect((await pinux(["accounts", "add", "claude-code", "play", "--dir", play])).code).toBe(0);
  return { work, play };
}

const ok = (text: string): FakeTurn => ({
  steps: [
    { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
    { emit: { type: "assistant", message: { id: "m", content: [{ type: "text", text }] } } },
    {
      emit: {
        type: "result",
        subtype: "success",
        is_error: false,
        result: text,
        modelUsage: {
          "claude-fake": {
            inputTokens: 100,
            outputTokens: 10,
            cacheReadInputTokens: 0,
            cacheCreationInputTokens: 0,
          },
        },
      },
    },
  ],
});
const limit: FakeTurn = {
  steps: [
    { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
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

const BILLING =
  "Claude Code can't use your Claude subscription, usually because a payment is past due";
const billing: FakeTurn = {
  steps: [
    { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
    { emit: { type: "result", subtype: "success", is_error: true, result: BILLING } },
    { exit: 1 },
  ],
};

describe("usage of the command line", () => {
  it("prints help and version, and exits 2 on a wrong command", async () => {
    expect((await pinux(["--help"], { noHome: true })).stdout).toContain("Usage: pinux");
    expect((await pinux(["--version"], { noHome: true })).stdout).toMatch(/^\d+\.\d+\.\d+/);
    const wrong = await pinux(["bogus"]);
    expect(wrong.code).toBe(2);
    expect(wrong.stderr).toContain("unknown command");
    expect((await pinux(["accounts", "order", "x", "first"])).code).toBe(2);
    expect((await pinux(["accounts", "pause", "x", "--until", "noon"])).code).toBe(2);
    expect((await pinux(["chat", "--permission-mode", "weird"])).code).toBe(2);
  });

  it("says what to do when there are no accounts yet", async () => {
    const result = await pinux(["accounts"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("pinux accounts add");
    expect((await pinux(["accounts", "--json"])).stdout.trim()).toBe("[]");
  });

  it("explains errors in plain words with exit code 1", async () => {
    const missing = await pinux([
      "accounts",
      "add",
      "claude-code",
      "x",
      "--dir",
      join(home, "nope"),
    ]);
    expect(missing).toMatchObject({ code: 1 });
    expect(missing.stderr).toMatch(/^Error: The folder .* does not exist\./);
    const unknown = await pinux(["accounts", "enable", "ghost"]);
    expect(unknown.code).toBe(1);
    expect(unknown.stderr).toContain('No account "ghost"');
    expect((await pinux(["accounts", "add", "gemini", "x"])).stderr).toContain("Known providers");
  });
});

describe("accounts", () => {
  it("adds accounts with --dir and lists them with masked emails, in 80 columns, without colors", async () => {
    await addTwoClaude();
    await codexDir("main");
    await pinux(["accounts", "add", "codex", "main", "--dir", join(home, ".codex-main")]);
    const { stdout, code } = await pinux(["accounts"]);
    expect(code).toBe(0);
    expect(stdout).toMatch(/^# +ACCOUNT +STATE +5H +7D +DATA +SESSIONS/m);
    expect(stdout).toMatch(/1 +claude-code-work +ready/);
    expect(stdout).toContain("a**@example.com");
    expect(stdout).not.toContain("ana@example.com");
    expect(stdout).toContain("Codex session detected");
    expect(stdout).not.toContain(String.fromCharCode(27));
    for (const line of stdout.split("\n")) expect(line.length, line).toBeLessThanOrEqual(80);
    expect((await pinux(["accounts", "list", "--show-email"])).stdout).toContain("ana@example.com");
  });

  it("gives a stable JSON", async () => {
    await addTwoClaude();
    const rows = JSON.parse((await pinux(["accounts", "--json"])).stdout) as Record<
      string,
      unknown
    >[];
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
      [
        "activity",
        "configDir",
        "cooldown",
        "enabled",
        "id",
        "identity",
        "label",
        "loggedIn",
        "order",
        "percent",
        "problems",
        "provider",
        "state",
        "until",
        "usage",
        "window",
      ].sort(),
    );
    expect(rows[0]).toMatchObject({
      id: "claude-code-work",
      state: "ready",
      identity: { email: "a**@example.com", plan: "claude_pro" },
    });
  });

  it("pauses (with and without an end) and resumes", async () => {
    await addTwoClaude();
    expect(
      (await pinux(["accounts", "pause", "claude-code-work", "--until", "23:59"])).stdout,
    ).toMatch(/paused until \d\d:\d\d/);
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +paused until/);
    expect((await pinux(["accounts", "resume", "claude-code-work"])).stdout).toMatch(
      /^claude-code-work is back\. It was paused until (?:\d\d-\d\d )?\d\d:\d\d\.\n$/,
    );
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +ready/);
    expect((await pinux(["accounts", "pause", "claude-code-play"])).stdout).toContain(
      "pinux accounts resume claude-code-play",
    );
    expect((await pinux(["accounts", "resume", "claude-code-play"])).stdout).toBe(
      "claude-code-play is back. It was paused.\n",
    );
  });

  it("brings back an account set aside for billing, and says what it lifted", async () => {
    await addTwoClaude();
    await claude.script([billing]);
    const chat = await pinux(["chat", "--account", "claude-code-work"], { input: "hi\n" });
    expect(chat.code).toBe(75);
    expect(chat.stderr).toContain('"claude-code-work" is unusable (billing)');
    expect(chat.stderr).toContain("payment is past due");
    expect((await pinux(["accounts"])).stdout).toMatch(
      /claude-code-work +cooling \(billing\) until/,
    );
    expect((await pinux(["accounts", "resume", "claude-code-work"])).stdout).toMatch(
      /^claude-code-work is back\. It was cooling \(billing\) until (?:\d\d-\d\d )?\d\d:\d\d\. If its subscription is still unusable, it will be set aside again on the next turn\.\n$/,
    );
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +ready/);
    expect((await pinux(["accounts", "resume", "claude-code-work"])).stdout).toBe(
      "claude-code-work was not set aside: nothing to lift.\n",
    );
  });

  it("does not pass a cool-down on to a new account registered with the same name", async () => {
    await addTwoClaude();
    await claude.script([billing]);
    await pinux(["chat", "--account", "claude-code-work"], { input: "hi\n" });
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +cooling/);
    await pinux(["accounts", "remove", "claude-code-work", "--yes"]);
    const other = await claudeDir("other", "other@example.com");
    await pinux(["accounts", "add", "claude-code", "work", "--dir", other]);
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +ready/);
  });

  it("disables, enables and orders", async () => {
    await addTwoClaude();
    await pinux(["accounts", "disable", "claude-code-work"]);
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +disabled/);
    await pinux(["accounts", "enable", "claude-code-work"]);
    const moved = await pinux(["accounts", "order", "claude-code-play", "1"]);
    expect(moved.stdout).toBe("1. claude-code-play\n2. claude-code-work\n");
  });

  it("removes an account without deleting its folder, and asks for --yes when there is no terminal", async () => {
    const { work } = await addTwoClaude();
    const refused = await pinux(["accounts", "remove", "claude-code-work"]);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain("--yes");
    const removed = await pinux(["accounts", "remove", "claude-code-work", "--yes"]);
    expect(removed.stdout).toContain("Its folder was not deleted");
    expect((await stat(work)).isDirectory()).toBe(true);
    expect((await pinux(["accounts"])).stdout).not.toContain("claude-code-work");
  });

  it("discovers folders that are not registered, with the command to add each", async () => {
    await claudeDir("work");
    const found = await pinux(["accounts", "discover"]);
    expect(found.stdout).toContain(
      `pinux accounts add claude-code work --dir ${join(home, ".claude-work")}`,
    );
    expect(JSON.parse((await pinux(["accounts", "discover", "--json"])).stdout)).toHaveLength(1);
    await pinux(["accounts", "add", "claude-code", "work", "--dir", join(home, ".claude-work")]);
    expect((await pinux(["accounts", "discover"])).stdout).toContain("No unregistered");
  });

  it("opens the sign-in of a new account and confirms who signed in", async () => {
    const result = await pinux(["accounts", "add", "claude-code", "fresh"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Registered claude-code-fresh");
    expect(result.stdout).toContain('Opening "claude auth login"');
    expect(result.stdout).toContain("Still signed out");
    expect((await claude.invocations())[0]?.args).toEqual(["auth", "login"]);
  });
});

/** What a fake CLI needs to start inside a universe: Node, the fake program, its own script and log, and the folder of links. */
async function fakeCliZones(): Promise<string[]> {
  const nodeTree = dirname(dirname(await realpath(process.execPath)));
  return [
    `${nodeTree}:read`,
    `${dirname(await realpath(FAKE_CLAUDE_BIN))}:read`,
    `${claude.dir}:read-write`,
    `${join(root, "bin")}:read`,
  ].flatMap((zone) => ["--zone", zone]);
}

// A runner that cannot start the sandbox (Ubuntu 26.04) says so and sets PINUX_ALLOW_NO_CONFINEMENT=1; every other system must run it.
const confinement = await createSrtConfinement().available();
const noSandbox = !confinement.available && process.env["PINUX_ALLOW_NO_CONFINEMENT"] === "1";

describe("chat inside the boundary", () => {
  it.skipIf(noSandbox)(
    "ends by itself and keeps what the agent cannot reach out of its answer",
    async () => {
      const work = await claudeDir("work");
      expect((await pinux(["accounts", "add", "claude-code", "work", "--dir", work])).code).toBe(0);
      const outside = join(root, "outside");
      await mkdir(outside);
      await writeFile(join(outside, "canary.txt"), "CANARY-cli-e2e-never-leak");
      const report = join(claude.dir, "probe.json");
      const stolen = join(outside, "stolen.txt");
      await claude.script([
        {
          steps: [
            { probe: { report, read: [join(outside, "canary.txt")], write: [stolen] } },
            ...ok("answer from inside").steps,
          ],
        },
      ]);
      const chat = await pinux(["chat", "--cwd", home, ...(await fakeCliZones())], {
        input: "go\n/exit\n",
        confined: true,
      });
      expect(chat.code, chat.stderr).toBe(0);
      expect(chat.stdout).toContain("answer from inside");
      // The person is told what the agent can reach, before it answers.
      expect(chat.stderr).toMatch(/universe: .+ \(read-write\) · 4 zones · network: provider only/);
      const outcome = JSON.parse(await readFile(report, "utf8")) as {
        read: Record<string, { ok: boolean }>;
      };
      expect(Object.values(outcome.read).map((r) => r.ok)).toEqual([false]);
      expect(chat.stdout + chat.stderr).not.toContain("CANARY-cli-e2e-never-leak");
      await expect(stat(stolen)).rejects.toThrow();
    },
    90_000,
  );

  /** Opens a confined chat on `home`, with one answer scripted, and returns what the person saw. */
  async function confinedChat(extra: string[], input = "go\n/exit\n") {
    const work = await claudeDir("work");
    expect((await pinux(["accounts", "add", "claude-code", "work", "--dir", work])).code).toBe(0);
    await claude.script([ok("fine"), ok("fine again")]);
    return pinux(["chat", "--cwd", home, ...(await fakeCliZones()), ...extra], {
      input,
      confined: true,
    });
  }

  it.skipIf(noSandbox)(
    "warns about what the project file allows and about broad domains",
    async () => {
      await mkdir(join(home, ".pinux"), { recursive: true });
      await writeFile(
        join(home, ".pinux", "universe.json"),
        JSON.stringify({ version: 1, allowedDomains: ["registry.npmjs.org"] }),
      );
      const chat = await confinedChat(["--allow-domain", "github.com"]);
      expect(chat.code, chat.stderr).toBe(0);
      expect(chat.stderr).toContain("allows registry.npmjs.org");
      expect(chat.stderr).toContain("warning: github.com lets data leave to any account on it");
      expect(chat.stderr).toContain("network: provider + registry.npmjs.org, github.com");
    },
    90_000,
  );

  it.skipIf(noSandbox)(
    "says in plain words what is wrong with the project file, before anything runs",
    async () => {
      await mkdir(join(home, ".pinux"), { recursive: true });
      await writeFile(
        join(home, ".pinux", "universe.json"),
        '{"version":1,"allowedDomains":["https://x.test"]}',
      );
      const chat = await confinedChat([]);
      expect(chat.code).toBe(78);
      expect(chat.stderr).toContain("universe.json");
      expect(chat.stderr).toContain("allowedDomains.0");
      expect(await claude.invocations()).toEqual([]);
    },
    90_000,
  );

  it.skipIf(noSandbox)(
    "refuses a project file that tries to open a folder outside the project",
    async () => {
      await mkdir(join(home, ".pinux"), { recursive: true });
      await writeFile(
        join(home, ".pinux", "universe.json"),
        JSON.stringify({
          version: 1,
          level: "read-write",
          zones: [{ path: "/etc", level: "read" }],
        }),
      );
      const chat = await confinedChat([]);
      expect(chat.code).toBe(78);
      expect(chat.stderr).toContain("outside the project folder");
      expect(chat.stderr).toContain("only an option or code can open it");
    },
    90_000,
  );

  it("warns on every turn when it runs with no boundary", async () => {
    const work = await claudeDir("work");
    expect((await pinux(["accounts", "add", "claude-code", "work", "--dir", work])).code).toBe(0);
    await claude.script([ok("one"), ok("two"), ok("three")]);
    const chat = await pinux(["chat"], { input: "a\nb\nc\n/exit\n" });
    expect(chat.code, chat.stderr).toBe(0);
    const warnings = chat.stderr.match(/NO BOUNDARY/g) ?? [];
    expect(warnings).toHaveLength(3);
    expect(chat.stderr).toContain("e2e with fake CLIs");
  }, 90_000);
});

describe("chat", () => {
  it("talks for two turns on one session, prints the session id and can resume it", async () => {
    await addTwoClaude();
    await claude.script([ok("first answer"), ok("second answer"), ok("third answer")]);
    const chat = await pinux(["chat"], { input: "hello\nagain\n/exit\n" });
    expect(chat.code).toBe(0);
    expect(chat.stdout).toContain("first answer\n");
    expect(chat.stdout).toContain("second answer\n");
    const id = /Session: ([0-9a-f-]{36})/.exec(chat.stdout)?.[1] ?? "";
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(chat.stdout).toContain(`pinux chat --resume ${id}`);
    const calls = await claude.invocations();
    expect(calls.map((c) => [c.prompt, c.args.includes("--resume")])).toEqual([
      ["hello", false],
      ["again", true],
    ]);

    const listed = await pinux(["sessions"]);
    expect(listed.stdout).toContain(id);
    expect(JSON.parse((await pinux(["sessions", "--json"])).stdout)).toHaveLength(1);

    const resumed = await pinux(["chat", "--resume", id], { input: "and now?\n/exit\n" });
    expect(resumed.stdout).toContain("third answer");
    expect((await claude.invocations()).at(-1)).toMatchObject({ prompt: "and now?", session: id });
    expect((await pinux(["chat", "--resume", "nope"])).stderr).toContain(
      'No remembered session "nope"',
    );
  });

  it("shows tools as one short line and streams text as it is written", async () => {
    await addTwoClaude();
    await claude.script([
      {
        steps: [
          { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
          {
            emit: {
              type: "assistant",
              message: {
                id: "m",
                content: [
                  { type: "tool_use", id: "t1", name: "Bash", input: { command: "ls -la /tmp" } },
                ],
              },
            },
          },
          {
            emit: {
              type: "user",
              message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "x" }] },
            },
          },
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
                delta: { type: "text_delta", text: "Streamed " },
              },
            },
          },
          {
            emit: {
              type: "stream_event",
              event: {
                type: "content_block_delta",
                index: 0,
                delta: { type: "text_delta", text: "text." },
              },
            },
          },
          {
            emit: {
              type: "assistant",
              message: { id: "m2", content: [{ type: "text", text: "Streamed text." }] },
            },
          },
          {
            emit: { type: "result", subtype: "success", is_error: false, result: "Streamed text." },
          },
        ],
      },
    ]);
    const chat = await pinux(["chat"], { input: "list files\n" });
    expect(chat.stdout).toBe(
      "· Bash: ls -la /tmp\nStreamed text.\nSession: " +
        (/Session: (\S+)/.exec(chat.stdout)?.[1] ?? "") +
        `  (resume with: pinux chat --resume ${/Session: (\S+)/.exec(chat.stdout)?.[1] ?? ""})\n`,
    );
  });

  it("announces a relay and goes on with the same conversation", async () => {
    await addTwoClaude();
    await claude.script([ok("one"), limit, ok("two, on the other account")]);
    const chat = await pinux(["chat"], { input: "first\nsecond\n/exit\n" });
    expect(chat.code).toBe(0);
    expect(chat.stdout).toContain(
      "Switched account: claude-code-work → claude-code-play. This reply may be slower and use more tokens.",
    );
    expect(chat.stdout).toContain("two, on the other account");
    const calls = await claude.invocations();
    expect(calls.map((c) => c.args.includes("--resume"))).toEqual([false, true, true]);
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +cooling until/);
    expect((await pinux(["accounts", "resume", "claude-code-work"])).stdout).toMatch(
      /^claude-code-work is back\. It was cooling \(usage limit\) until (?:\d\d-\d\d )?\d\d:\d\d\.\n$/,
    );
  });

  it("brings back an account the CLI said was signed out, once it is signed in again", async () => {
    await addTwoClaude();
    await claude.script([
      {
        steps: [
          { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
          {
            emit: {
              type: "result",
              subtype: "success",
              is_error: true,
              result: "Not logged in · Please run /login",
            },
          },
          { exit: 1 },
        ],
      },
    ]);
    await pinux(["chat", "--account", "claude-code-work"], { input: "hi\n" });
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +logged out until/);
    expect((await pinux(["accounts", "resume", "claude-code-work"])).stdout).toMatch(
      /^claude-code-work is back\. It was set aside as signed out until (?:\d\d-\d\d )?\d\d:\d\d\.\n$/,
    );
    expect((await pinux(["accounts"])).stdout).toMatch(/claude-code-work +ready/);
  });

  it("exits 75 with the time and the text when no account can take the turn", async () => {
    const work = await claudeDir("work");
    await pinux(["accounts", "add", "claude-code", "work", "--dir", work]);
    await claude.script([limit]);
    const chat = await pinux(["chat"], { input: "do not lose me\n" });
    expect(chat.code).toBe(75);
    expect(chat.stderr).toMatch(/comes back at \d\d:\d\d\./);
    expect(chat.stderr).toContain('Your message was not lost: "do not lose me"');
    const open = await pinux(["chat"]);
    expect(open.code).toBe(75);
    expect(open.stderr).toMatch(
      /Error: No claude-code account is available right now\. The first one comes back at \d\d:\d\d\./,
    );
  });

  it("never switches a pinned account", async () => {
    await addTwoClaude();
    await claude.script([limit]);
    const chat = await pinux(["chat", "--account", "claude-code-work"], { input: "mine\n" });
    expect(chat.code).toBe(75);
    expect(chat.stdout).not.toContain("Switched account");
    expect(chat.stderr).toContain("pinned");
  });

  it("chats with Codex", async () => {
    await codexDir("main");
    await pinux(["accounts", "add", "codex", "main", "--dir", join(home, ".codex-main")]);
    const chat = await pinux(["chat", "--provider", "codex"], { input: "hi\n/exit\n" });
    expect(chat.code).toBe(0);
    expect(chat.stdout).toContain("hello from the fake");
  });
});

describe("usage", () => {
  it("shows the windows and tokens per model", async () => {
    await addTwoClaude();
    await claude.script([ok("answer")]);
    await pinux(["chat"], { input: "hi\n/exit\n" });
    const usage = await pinux(["usage", "claude-code-work", "--tokens"]);
    expect(usage.stdout).toContain("claude-code-work");
    expect(usage.stdout).toMatch(/usage unavailable: Claude Code has not recorded usage yet/);
    expect(usage.stdout).toMatch(/claude-fake +100 +10 +0 +0/);
    const data = JSON.parse((await pinux(["usage", "--tokens", "--json"])).stdout) as {
      id: string;
      tokens: Record<string, unknown>;
    }[];
    expect(data.map((d) => d.id)).toEqual(["claude-code-work", "claude-code-play"]);
    expect(data[0]?.tokens).toHaveProperty("claude-fake");
    expect((await pinux(["usage", "ghost"])).code).toBe(1);
    expect((await pinux(["usage", "claude-code-play", "--tokens"])).stdout).toContain(
      "tokens: none recorded yet",
    );
  });

  it("shows real windows when the CLI recorded them", async () => {
    const dir = await claudeDir("work");
    await writeFile(
      join(dir, ".claude.json"),
      JSON.stringify({
        oauthAccount: { emailAddress: "ana@example.com" },
        cachedUsageUtilization: {
          fetchedAtMs: Date.now() - 5 * 60_000,
          utilization: {
            five_hour: {
              utilization: 29,
              resets_at: new Date(Date.now() + 106 * 60_000).toISOString(),
            },
            seven_day: {
              utilization: 11,
              resets_at: new Date(Date.now() + 5 * 24 * 3_600_000).toISOString(),
            },
          },
        },
      }),
    );
    await pinux(["accounts", "add", "claude-code", "work", "--dir", dir]);
    const list = (await pinux(["accounts"])).stdout;
    expect(list).toMatch(/claude-code-work +ready +29% 1h4\d +11% 5d +5m ago/);
    expect((await pinux(["usage"])).stdout).toMatch(
      /5 h: 29%, resets in 1h4\d\n {2}7 d: 11%, resets in 5d\n {2}data: 5m ago/,
    );
  });
});
