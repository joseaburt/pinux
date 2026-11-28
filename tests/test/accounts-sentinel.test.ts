import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AccountPoolPort, AccountsPort, accountsModule } from "@pinux/accounts";
import { claudeCode } from "@pinux/claude-code";
import { codex } from "@pinux/codex";
import { Harness, type HarnessEvent } from "@pinux/harness";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * The sentinel test: fake credentials are planted everywhere a real one could live. No operation, event or file
 * the harness writes may contain them.
 */
const SENTINEL = "SENTINEL-must-never-appear-anywhere";
let root: string;
let userHome: string;
let pinuxHome: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pinux-sentinel-"));
  userHome = join(root, "user");
  pinuxHome = join(root, "pinux");
  await mkdir(userHome);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function plantCredentials(): Promise<{ claudeDir: string; codexDir: string }> {
  const claudeDir = join(userHome, ".claude-work");
  await mkdir(join(claudeDir, "projects"), { recursive: true });
  await writeFile(
    join(claudeDir, ".claude.json"),
    JSON.stringify({
      oauthAccount: {
        emailAddress: "ana@example.com",
        organizationType: "claude_pro",
        accessToken: SENTINEL,
      },
      apiKey: SENTINEL,
    }),
  );
  await writeFile(
    join(claudeDir, ".credentials.json"),
    JSON.stringify({ claudeAiOauth: { accessToken: SENTINEL } }),
  );
  const codexDir = join(userHome, ".codex-work");
  await mkdir(join(codexDir, "sessions"), { recursive: true });
  await writeFile(
    join(codexDir, "auth.json"),
    JSON.stringify({ OPENAI_API_KEY: SENTINEL, tokens: { access_token: SENTINEL } }),
  );
  await chmod(join(codexDir, "auth.json"), 0o000);
  return { claudeDir, codexDir };
}

async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) out.push(join(entry.parentPath, entry.name));
  }
  return out;
}

describe("accounts with the real Claude Code and Codex plugs", () => {
  it("never outputs, emits or stores a credential", async () => {
    const { claudeDir, codexDir } = await plantCredentials();
    const env = {
      PATH: "/usr/bin",
      ANTHROPIC_API_KEY: SENTINEL,
      OPENAI_API_KEY: SENTINEL,
      CODEX_API_KEY: SENTINEL,
    };
    const harness = await Harness.create({
      home: pinuxHome,
      modules: [accountsModule({ env })],
      plugs: [claudeCode({ home: userHome }), codex({ home: userHome })],
    });
    const events: HarnessEvent[] = [];
    harness.events.onAny("*", (e) => events.push(e));
    const accounts = harness.get(AccountsPort);

    const outputs: unknown[] = [];
    outputs.push(
      await accounts.add({ provider: "claude-code", label: "work", configDir: claudeDir }),
    );
    outputs.push(await accounts.add({ provider: "codex", label: "work", configDir: codexDir }));
    outputs.push(await accounts.add({ provider: "claude-code", label: "fresh" }));
    outputs.push(await accounts.list());
    for (const id of ["claude-code-work", "codex-work", "claude-code-fresh"]) {
      outputs.push(
        await accounts.health(id),
        await accounts.loginCommand(id),
        await accounts.processEnv(id),
        await accounts.usage(id),
        await accounts.activity(id),
      );
      await accounts.recordTokenUsage(id, "some-model", { input: 1, output: 2 });
      outputs.push(await accounts.tokenUsage(id));
    }
    outputs.push(await accounts.discover());
    // What a CLI says when it hits a limit is stored: a credential in it must be masked first.
    const pool = harness.get(AccountPoolPort);
    await pool.reportLimit("claude-code-work", {
      kind: "limit",
      message: `rate limited; OPENAI_API_KEY=${SENTINEL}`,
    });
    outputs.push(await pool.status(), await pool.resume("claude-code-work"));
    await pool.reportLimit("claude-code-work", {
      kind: "account",
      message: `payment is past due; token: ${SENTINEL}`,
    });
    outputs.push(await pool.status());
    await accounts.disable("codex-work");
    await accounts.reorder("claude-code-fresh", 1);
    await harness.stop();

    expect(JSON.stringify(outputs)).not.toContain(SENTINEL);
    expect(JSON.stringify(events)).not.toContain(SENTINEL);
    for (const file of await filesUnder(pinuxHome)) {
      expect(await readFile(file, "utf8"), file).not.toContain(SENTINEL);
    }
    // The harness only wrote its own state, with private permissions.
    expect((await stat(pinuxHome)).mode & 0o777).toBe(0o700);
    expect((await stat(join(pinuxHome, "state", "accounts", "registry.json"))).mode & 0o777).toBe(
      0o600,
    );
  });

  it("gives each account the environment of its own folder and none of the billing variables", async () => {
    const { claudeDir, codexDir } = await plantCredentials();
    const env = { PATH: "/usr/bin", ANTHROPIC_API_KEY: SENTINEL, CODEX_API_KEY: SENTINEL };
    const harness = await Harness.create({
      home: pinuxHome,
      modules: [accountsModule({ env })],
      plugs: [claudeCode({ home: userHome }), codex({ home: userHome })],
    });
    const accounts = harness.get(AccountsPort);
    await accounts.add({ provider: "claude-code", label: "work", configDir: claudeDir });
    await accounts.add({ provider: "codex", label: "work", configDir: codexDir });

    const claudeEnv = await accounts.processEnv("claude-code-work");
    expect(claudeEnv.env).toEqual({ PATH: "/usr/bin", CLAUDE_CONFIG_DIR: claudeDir });
    expect(claudeEnv.removed.sort()).toEqual(["ANTHROPIC_API_KEY", "CODEX_API_KEY"]);
    expect((await accounts.processEnv("codex-work")).env).toEqual({
      PATH: "/usr/bin",
      CODEX_HOME: codexDir,
    });
    await harness.stop();
  });

  it("registers the default folders without CLAUDE_CONFIG_DIR or CODEX_HOME (A2)", async () => {
    await mkdir(join(userHome, ".claude", "projects"), { recursive: true });
    await writeFile(
      join(userHome, ".claude.json"),
      JSON.stringify({ oauthAccount: { emailAddress: "d@example.com" } }),
    );
    await mkdir(join(userHome, ".codex", "sessions"), { recursive: true });
    const harness = await Harness.create({
      home: pinuxHome,
      modules: [accountsModule({ env: { CLAUDE_CONFIG_DIR: "/stale", CODEX_HOME: "/stale" } })],
      plugs: [claudeCode({ home: userHome }), codex({ home: userHome })],
    });
    const accounts = harness.get(AccountsPort);
    await accounts.add({
      provider: "claude-code",
      label: "default",
      configDir: join(userHome, ".claude"),
    });
    await accounts.add({
      provider: "codex",
      label: "default",
      configDir: join(userHome, ".codex"),
    });
    expect((await accounts.processEnv("claude-code-default")).env).toEqual({
      CODEX_HOME: "/stale",
    });
    expect((await accounts.processEnv("codex-default")).env).toEqual({
      CLAUDE_CONFIG_DIR: "/stale",
    });
    await harness.stop();
  });
});
