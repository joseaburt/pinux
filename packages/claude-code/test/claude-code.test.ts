import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountProviderContract } from "@pinux/testkit";
import { afterAll, describe, expect, it } from "vitest";
import { claudeCode, createClaudeAccountProvider } from "../src/index.js";

const SENTINEL = "SENTINEL-claude-never-leaks";
const homes: string[] = [];
afterAll(async () => {
  await Promise.all(homes.map((h) => rm(h, { recursive: true, force: true })));
});

/** A fake `~` with two non-default accounts, a default one, a backup folder and an unrelated folder. */
async function fakeHome() {
  const home = await mkdtemp(join(tmpdir(), "pinux-claude-"));
  homes.push(home);
  const claudeJson = (email: string) =>
    JSON.stringify({
      oauthAccount: {
        emailAddress: email,
        organizationName: "Acme",
        organizationType: "claude_max",
        accessToken: SENTINEL,
      },
      primaryApiKey: SENTINEL,
      userID: SENTINEL,
    });
  const work = join(home, ".claude-work");
  await mkdir(join(work, "projects"), { recursive: true });
  await writeFile(join(work, ".claude.json"), claudeJson("ana@example.com"));
  const fresh = join(home, ".claude-new");
  await mkdir(join(fresh, "projects"), { recursive: true });
  await mkdir(join(home, ".claude", "projects"), { recursive: true });
  await writeFile(join(home, ".claude.json"), claudeJson("default@example.com"));
  await mkdir(join(home, ".claude.backup-1", "projects"), { recursive: true });
  await mkdir(join(home, ".claude-mem", "projects"), { recursive: true });
  await mkdir(join(home, "unrelated"));
  return { home, work, fresh, provider: createClaudeAccountProvider({ home }) };
}

accountProviderContract("claude-code", async () => {
  const f = await fakeHome();
  return {
    provider: f.provider,
    loggedInDir: f.work,
    loggedOutDir: f.fresh,
    unrelatedDir: join(f.home, "unrelated"),
    missingDir: join(f.home, "missing"),
    discoverable: [f.work, f.fresh],
    configEnvVar: "CLAUDE_CONFIG_DIR",
    sentinel: SENTINEL,
  };
});

describe("claude-code plug", () => {
  it("reads only email, organization and plan from .claude.json", async () => {
    const f = await fakeHome();
    expect(await f.provider.identity(f.work)).toEqual({
      email: "ana@example.com",
      organization: "Acme",
      plan: "claude_max",
    });
  });

  it("reads the default folder's identity from ~/.claude.json, outside the folder", async () => {
    const f = await fakeHome();
    expect((await f.provider.identity(join(f.home, ".claude")))?.email).toBe("default@example.com");
    expect(await f.provider.isConfigDir(join(f.home, ".claude"))).toBe(true);
  });

  it("falls back to the rate-limit tier when there is no organization type", async () => {
    const f = await fakeHome();
    await writeFile(
      join(f.work, ".claude.json"),
      JSON.stringify({
        oauthAccount: { emailAddress: "a@b.c", organizationRateLimitTier: "tier_4" },
      }),
    );
    expect(await f.provider.identity(f.work)).toEqual({ email: "a@b.c", plan: "tier_4" });
  });

  it.each([
    ["not json", "{nope"],
    ["no account", "{}"],
    ["no email", '{"oauthAccount":{"emailAddress":""}}'],
    ["null", "null"],
  ])("treats a .claude.json with %s as signed out", async (_name, content) => {
    const f = await fakeHome();
    await writeFile(join(f.work, ".claude.json"), content);
    expect(await f.provider.identity(f.work)).toBeUndefined();
    expect(await f.provider.isLoggedIn(f.work)).toBe(false);
  });

  it("discovers the default folder but not backups or tool folders", async () => {
    const f = await fakeHome();
    const found = (await f.provider.discover()).map((d) => d.configDir.replace(f.home, "~"));
    expect(found).toEqual(["~/.claude", "~/.claude-new", "~/.claude-work"]);
  });

  it("signs in with `claude auth login` and a clean environment", async () => {
    const f = await fakeHome();
    const login = f.provider.loginCommand(f.fresh, { HOME: "/h", OPENAI_API_KEY: SENTINEL });
    expect(login).toEqual({
      command: "claude",
      args: ["auth", "login"],
      env: { HOME: "/h", CLAUDE_CONFIG_DIR: f.fresh },
    });
  });

  it("uses process.env when no base environment is given", async () => {
    const f = await fakeHome();
    expect(f.provider.processEnv(f.fresh).env["CLAUDE_CONFIG_DIR"]).toBe(f.fresh);
    expect(f.provider.loginCommand(f.fresh).env["CLAUDE_CONFIG_DIR"]).toBe(f.fresh);
  });

  it("is a Plug named claude-code", () => {
    expect(claudeCode({ home: "/h" }).name).toBe("claude-code");
    expect(claudeCode().provides).toHaveLength(1);
  });
});
