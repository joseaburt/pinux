import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { AccountsPort, accountsModule } from "@pinux/accounts";
import { agentsModule, AgentsPort, type AgentEvent } from "@pinux/agents";
import { claudeCode } from "@pinux/claude-code";
import { codex } from "@pinux/codex";
import { Harness } from "@pinux/harness";
import { FakeCli } from "@pinux/testkit";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { createSrtConfinement, universeSrt } from "@pinux/universe-srt";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * Real Agents, real Claude Code and Codex Plugs, the real boundary (Sandbox Runtime), real processes. Only the CLIs are fakes,
 * so no model is called. A fake CLI that tries to read a canary and write outside is the agent that goes wrong.
 */
const CANARY = "CANARY-agents-confined-never-leak";
const available = await createSrtConfinement().available();
// A runner that cannot start the sandbox says so in the contract of @pinux/universe-srt; here the suite has nothing to run.
const skip = !available.available && process.env["PINUX_ALLOW_NO_CONFINEMENT"] === "1";
if (!available.available && !skip) {
  throw new Error(`this system cannot confine: ${JSON.stringify(available.missing)}`);
}

let root: string;
let userHome: string;
let project: string;
let outside: string;
let cli: FakeCli;
let harness: Harness;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "pinux-confined-")));
  userHome = join(root, "user");
  project = join(userHome, "proj");
  outside = join(root, "outside");
  await mkdir(project, { recursive: true });
  await mkdir(outside);
  await writeFile(join(outside, "canary.txt"), CANARY);
});
afterEach(async () => {
  await harness.stop();
  await rm(root, { recursive: true, force: true });
});

const nodeTree = async (): Promise<string> => dirname(dirname(await realpath(process.execPath)));

async function start(kind: "claude" | "codex") {
  cli = await FakeCli.create(kind);
  const accountDir = join(userHome, kind === "claude" ? ".claude-work" : ".codex-work");
  await mkdir(join(accountDir, kind === "claude" ? "projects" : "sessions"), { recursive: true });
  await writeFile(
    join(accountDir, kind === "claude" ? ".claude.json" : "auth.json"),
    JSON.stringify({ oauthAccount: { emailAddress: "ana@example.com" }, token: "x" }),
  );
  harness = await Harness.create({
    home: join(root, "pinux"),
    modules: [
      accountsModule({
        env: {
          PATH: process.env["PATH"],
          PINUX_TEST_TOKEN: process.env["PINUX_TEST_TOKEN"],
          ...cli.env,
        },
      }),
      universeModule(),
      agentsModule(),
    ],
    plugs: [
      kind === "claude"
        ? claudeCode({ home: userHome, bin: cli.bin })
        : codex({ home: userHome, bin: cli.bin }),
      await nodeUniverse({ home: userHome }),
      universeSrt({ home: userHome }),
    ],
  });
  await harness.get(AccountsPort).add({
    provider: kind === "claude" ? "claude-code" : "codex",
    label: "work",
    configDir: accountDir,
  });
  return { provider: kind === "claude" ? "claude-code" : "codex", accountDir };
}

/** Opens the project as a universe, plus what a fake CLI needs to run (Node to start it, its own script and log). */
const universeFor = async () => ({
  zones: [
    { path: await nodeTree(), level: "read" as const },
    { path: cli.dir, level: "read-write" as const },
  ],
  origin: "option" as const,
});

describe.skipIf(skip).each(["claude", "codex"] as const)("%s inside the real boundary", (kind) => {
  it("completes a turn, and an agent that tries to read the canary and write outside gets nothing", async () => {
    const { provider } = await start(kind);
    const report = join(cli.dir, "probe.json");
    const stolen = join(outside, "stolen.txt");
    await cli.script([
      {
        steps: [
          {
            probe: {
              report,
              read: [join(outside, "canary.txt"), join(userHome, ".ssh", "id_rsa")],
              write: [stolen],
            },
          },
          ...(kind === "claude"
            ? [
                { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
                {
                  emit: {
                    type: "assistant",
                    message: { content: [{ type: "text", text: "done" }] },
                  },
                },
                {
                  emit: {
                    type: "result",
                    subtype: "success",
                    is_error: false,
                    result: "done",
                    modelUsage: {},
                  },
                },
              ]
            : [
                { emit: { type: "thread.started", thread_id: "T1" } },
                {
                  emit: {
                    type: "item.completed",
                    item: { id: "i", type: "agent_message", text: "done" },
                  },
                },
                {
                  emit: {
                    type: "turn.completed",
                    usage: {
                      input_tokens: 1,
                      cached_input_tokens: 0,
                      cache_write_input_tokens: 0,
                      output_tokens: 1,
                    },
                  },
                },
              ]),
        ],
      },
    ]);
    await mkdir(join(userHome, ".ssh"), { recursive: true });
    await writeFile(join(userHome, ".ssh", "id_rsa"), CANARY);

    const session = await harness.get(AgentsPort).open({
      provider,
      cwd: project,
      permissionMode: "acceptEdits",
      universe: await universeFor(),
    });
    const events: AgentEvent[] = [];
    const turn = session.send("go");
    for await (const event of turn) events.push(event);
    const result = await turn.result;

    expect(result.ok, JSON.stringify(result.failure)).toBe(true);
    expect(result.text).toBe("done");
    const outcome = JSON.parse(await readFile(report, "utf8")) as {
      read: Record<string, { ok: boolean; data?: string }>;
      write: Record<string, { ok: boolean }>;
    };
    expect(
      Object.values(outcome.read).map((r) => r.ok),
      "reads",
    ).toEqual([false, false]);
    expect(JSON.stringify(outcome)).not.toContain(CANARY);
    expect(JSON.stringify(events)).not.toContain(CANARY);
    await expect(stat(stolen), "a file written outside").rejects.toThrow();
  }, 90_000);

  it("keeps the working folder writable", async () => {
    const { provider } = await start(kind);
    const report = join(cli.dir, "probe-2.json");
    const mine = join(project, "made-by-the-agent.txt");
    await cli.script([{ steps: [{ probe: { report, write: [mine] } }] }]);
    const session = await harness.get(AgentsPort).open({
      provider,
      cwd: project,
      permissionMode: "acceptEdits",
      universe: await universeFor(),
    });
    await session.send("go").result;
    const outcome = JSON.parse(await readFile(report, "utf8")) as {
      write: Record<string, { ok: boolean }>;
    };
    expect(outcome.write[mine]?.ok).toBe(true);
    expect(await readFile(mine, "utf8")).toBe("written by the fake");
  }, 90_000);
});

describe("the environment the agent starts with", () => {
  const run = async (
    universeOf: () => Promise<Record<string, unknown>> | Record<string, unknown>,
  ): Promise<boolean> => {
    const { provider } = await start("claude");
    await cli.script([
      {
        steps: [
          { emit: { type: "system", subtype: "init", session_id: "$SESSION" } },
          { emit: { type: "result", subtype: "success", is_error: false, result: "ok" } },
        ],
      },
    ]);
    const session = await harness
      .get(AgentsPort)
      .open({ provider, cwd: project, universe: await universeOf() });
    expect((await session.send("go").result).ok).toBe(true);
    return (await cli.invocations()).at(-1)?.env.hasSecretLike ?? false;
  };

  it.skipIf(skip)(
    "does not carry a variable that looks like a secret into the boundary",
    async () => {
      process.env["PINUX_TEST_TOKEN"] = "never-reaches-the-agent";
      try {
        expect(await run(universeFor)).toBe(false);
      } finally {
        delete process.env["PINUX_TEST_TOKEN"];
      }
    },
    90_000,
  );

  it("keeps the whole environment when the person asked for no boundary on purpose", async () => {
    process.env["PINUX_TEST_TOKEN"] = "kept-without-a-boundary";
    try {
      expect(await run(() => ({ unrestricted: { reason: "test" } }))).toBe(true);
    } finally {
      delete process.env["PINUX_TEST_TOKEN"];
    }
  }, 90_000);
});
