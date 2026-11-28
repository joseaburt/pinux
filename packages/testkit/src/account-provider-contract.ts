import { isAbsolute } from "node:path";
import type { AccountProvider } from "@pinux/accounts";
import { describe, expect, it } from "vitest";

/** What a contract run needs from a provider Plug: the Plug and a set of fake folders to point it at. */
export interface AccountProviderFixture {
  provider: AccountProvider;
  /** A config folder with a signed-in session (fake data). */
  loggedInDir: string;
  /** A folder that looks like the provider's but has no session. */
  loggedOutDir: string;
  /** An existing folder that is NOT this provider's. */
  unrelatedDir: string;
  /** A path that does not exist. */
  missingDir: string;
  /** Folders `discover()` must report (the signed-in one among them). */
  discoverable: string[];
  /** Name of the variable that selects the config folder (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`). */
  configEnvVar: string;
  /** A fake value planted in every credential file and variable. It must never come out of the Plug. */
  sentinel: string;
}

/**
 * The tests every `AccountProvider` Plug must pass, so Claude Code and Codex are interchangeable.
 * Call it inside a test file: `accountProviderContract("claude-code", () => makeFixture())`.
 */
export function accountProviderContract(
  name: string,
  setup: () => Promise<AccountProviderFixture>,
): void {
  describe(`AccountProvider contract: ${name}`, () => {
    it("has an id and an absolute default folder", async () => {
      const { provider } = await setup();
      expect(provider.id).toMatch(/^[a-z0-9-]+$/);
      expect(isAbsolute(provider.defaultConfigDir())).toBe(true);
    });

    it("recognises its own folders and rejects others", async () => {
      const f = await setup();
      expect(await f.provider.isConfigDir(f.loggedInDir)).toBe(true);
      expect(await f.provider.isConfigDir(f.loggedOutDir)).toBe(true);
      expect(await f.provider.isConfigDir(f.unrelatedDir)).toBe(false);
      expect(await f.provider.isConfigDir(f.missingDir)).toBe(false);
    });

    it("detects a signed-in session", async () => {
      const f = await setup();
      expect(await f.provider.isLoggedIn(f.loggedInDir)).toBe(true);
      expect(await f.provider.isLoggedIn(f.loggedOutDir)).toBe(false);
      expect(await f.provider.isLoggedIn(f.missingDir)).toBe(false);
    });

    it("shows an identity only when signed in, and never a credential", async () => {
      const f = await setup();
      const identity = await f.provider.identity(f.loggedInDir);
      expect(identity).toBeDefined();
      expect(JSON.stringify(identity)).not.toContain(f.sentinel);
      expect(await f.provider.identity(f.loggedOutDir)).toBeUndefined();
    });

    it("removes every API-billing variable from the child environment, reporting names only", async () => {
      const f = await setup();
      const base = {
        PATH: "/usr/bin",
        ANTHROPIC_API_KEY: f.sentinel,
        ANTHROPIC_AUTH_TOKEN: f.sentinel,
        CLAUDE_CODE_OAUTH_TOKEN: f.sentinel,
        OPENAI_API_KEY: f.sentinel,
        CODEX_API_KEY: f.sentinel,
      };
      const { env, removed } = f.provider.processEnv(f.loggedInDir, base);
      expect(env["PATH"]).toBe("/usr/bin");
      expect(removed.sort()).toEqual([
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_AUTH_TOKEN",
        "CLAUDE_CODE_OAUTH_TOKEN",
        "CODEX_API_KEY",
        "OPENAI_API_KEY",
      ]);
      expect(JSON.stringify({ env, removed })).not.toContain(f.sentinel);
      expect(base.ANTHROPIC_API_KEY).toBe(f.sentinel);
    });

    it("selects a non-default folder through its variable, and leaves the default folder without it", async () => {
      const f = await setup();
      const other = f.provider.processEnv(f.loggedInDir, { [f.configEnvVar]: "/stale" });
      expect(other.env[f.configEnvVar]).toBe(f.loggedInDir);
      const own = f.provider.processEnv(f.provider.defaultConfigDir(), {
        [f.configEnvVar]: "/stale",
      });
      expect(own.env[f.configEnvVar]).toBeUndefined();
    });

    it("builds a login command as a program and arguments, never as a shell string", async () => {
      const f = await setup();
      const login = f.provider.loginCommand(f.loggedOutDir, { ANTHROPIC_API_KEY: f.sentinel });
      expect(login.command).toMatch(/^[a-z-]+$/);
      expect(Array.isArray(login.args)).toBe(true);
      expect(login.env[f.configEnvVar]).toBe(f.loggedOutDir);
      expect(login.env["ANTHROPIC_API_KEY"]).toBeUndefined();
      expect(JSON.stringify(login)).not.toContain(f.sentinel);
    });

    it("discovers its folders without reading credentials", async () => {
      const f = await setup();
      const found = await f.provider.discover();
      expect(found.map((d) => d.configDir)).toEqual(expect.arrayContaining(f.discoverable));
      expect(found.find((d) => d.configDir === f.loggedInDir)?.loggedIn).toBe(true);
      expect(JSON.stringify(found)).not.toContain(f.sentinel);
    });
  });
}
