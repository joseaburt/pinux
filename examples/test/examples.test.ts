import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { createEventBus } from "@pinux/harness";
import { FAKE_CLAUDE_BIN, FakeCli, type FakeTurn } from "@pinux/testkit";
import { createSrtConfinement } from "@pinux/universe-srt";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

declare module "@pinux/harness" {
  interface EventMap {
    "example.ping": { n: number };
  }
}

// A runner that cannot start the sandbox (Ubuntu 26.04) says so and sets PINUX_ALLOW_NO_CONFINEMENT=1; every other system runs it.
const confinement = await createSrtConfinement().available();
const noSandbox = !confinement.available && process.env["PINUX_ALLOW_NO_CONFINEMENT"] === "1";

const run = promisify(execFile);
const examples = join(import.meta.dirname, "..");
let root: string;
let home: string;
let claude: FakeCli;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pinux-examples-"));
  home = join(root, "home");
  await mkdir(home);
  await mkdir(join(root, "bin"));
  await symlink(FAKE_CLAUDE_BIN, join(root, "bin", "claude"));
  claude = await FakeCli.create("claude");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Runs an example as a person would: `node examples/<file>.ts`, with a temporary HOME and PINUX_HOME and a fake `claude`. */
async function example(file: string, args: string[] = []): Promise<string> {
  const { stdout } = await run("node", ["--disable-warning=ExperimentalWarning", file, ...args], {
    cwd: examples,
    env: {
      PATH: `${join(root, "bin")}:${process.env["PATH"] ?? ""}`,
      HOME: home,
      PINUX_HOME: join(root, "pinux"),
      ...claude.env,
    },
  });
  return stdout;
}
async function claudeFolder(name: string): Promise<string> {
  const dir = join(home, `.claude-${name}`);
  await mkdir(join(dir, "projects"), { recursive: true });
  await writeFile(
    join(dir, ".claude.json"),
    JSON.stringify({ oauthAccount: { emailAddress: `${name}@example.com` } }),
  );
  return dir;
}
const turn = (text: string): FakeTurn => ({
  steps: [
    { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
    { emit: { type: "assistant", message: { id: "m", content: [{ type: "text", text }] } } },
    { emit: { type: "result", subtype: "success", is_error: false, result: text } },
  ],
});

describe("examples", () => {
  it("00-hello-module prints its greeting", async () => {
    expect(await example("00-hello-module.ts")).toBe("HELLO, ADA!\n");
  });

  it("01-list-accounts shows what is on the machine, then what is registered", async () => {
    await claudeFolder("work");
    expect(await example("01-list-accounts.ts")).toMatch(
      /Not registered yet: claude-code .*\.claude-work \(signed in\)/,
    );
    // register it the way the CLI would, then list again
    const { run: pinux } = await import("@pinux/cli");
    const io = {
      out: () => undefined,
      err: () => undefined,
      stdin: process.stdin,
      isTTY: false,
      env: { HOME: home },
      now: () => new Date(),
      columns: 80,
    };
    process.env["HOME"] = home;
    expect(
      await pinux(
        [
          "--home",
          join(root, "pinux"),
          "accounts",
          "add",
          "claude-code",
          "work",
          "--dir",
          join(home, ".claude-work"),
        ],
        io,
      ),
    ).toBe(0);
    expect(await example("01-list-accounts.ts")).toBe(
      "claude-code-work: signed in, usage unknown\n",
    );
  });

  it.skipIf(noSandbox)(
    "02-chat-with-relay continues the conversation on the other account",
    async () => {
      const a = await claudeFolder("one");
      const b = await claudeFolder("two");
      await claude.script([turn("ok"), turn("PINEAPPLE")]);
      // The example runs inside its universe: the fake program, Node and the fake's own files are folders it must be let into.
      const zone = (path: string, level: string): string[] => ["--zone", `${path}:${level}`];
      const out = await example("02-chat-with-relay.ts", [
        "--a",
        a,
        "--b",
        b,
        ...zone(dirname(dirname(await realpath(process.execPath))), "read"),
        ...zone(dirname(await realpath(FAKE_CLAUDE_BIN)), "read"),
        ...zone(join(root, "bin"), "read"),
        ...zone(claude.dir, "read-write"),
      ]);
      expect(out).toContain(
        "(Switched account: claude-code-a → claude-code-b. This reply may be slower and use more tokens.)",
      );
      expect(out).toContain("PINEAPPLE");
      expect((await claude.invocations()).map((c) => c.env.CLAUDE_CONFIG_DIR)).toEqual([a, b]);
    },
  );

  it.skipIf(noSandbox)(
    "04-universe runs the agent inside its universe and says what it is",
    async () => {
      const dir = await claudeFolder("solo");
      await claude.script([turn("hello")]);
      const zone = (path: string, level: string): string[] => ["--zone", `${path}:${level}`];
      const out = await example("04-universe.ts", [
        "--account",
        dir,
        ...zone(dirname(dirname(await realpath(process.execPath))), "read"),
        ...zone(dirname(await realpath(FAKE_CLAUDE_BIN)), "read"),
        ...zone(join(root, "bin"), "read"),
        ...zone(claude.dir, "read-write"),
      ]);
      expect(out).toContain("universe: ");
      expect(out).toContain("· 4 zone(s)");
      expect(out).toContain(
        "network: api.anthropic.com, claude.ai, platform.claude.com, registry.npmjs.org",
      );
      expect(out).toContain("hello");
    },
  );

  it("03-custom-plug reads usage through a Plug written in the example", async () => {
    expect(await example("03-custom-plug.ts")).toBe("demo-mine: 42% of the 5 h window\n");
  });

  it("lets a package add its own typed events by augmenting EventMap", () => {
    const bus = createEventBus();
    const seen: number[] = [];
    bus.on("example.ping", (payload) => seen.push(payload.n));
    bus.emit("example.ping", { n: 2 });
    expect(seen).toEqual([2]);
  });
});
