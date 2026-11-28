import { readFile, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  isDirectory,
  pathExists,
  stripBillingEnv,
  type AccountIdentity,
  type AccountProvider,
  type LoginCommand,
  type ProcessEnv,
} from "@pinux/accounts";

export const CLAUDE_CODE = "claude-code";

/** Folders in `~` that start with `.claude` but are not a config folder (backups, other tools). */
const NOT_A_CONFIG_DIR = /^\.claude(\.backup|-mem$|-server-commander$|\.json)/;

export interface ClaudeCodeOptions {
  /** The user's home. Default: `os.homedir()`. Tests point it at a temp folder. */
  home?: string;
}

/**
 * Where Claude Code keeps the identity: with `CLAUDE_CONFIG_DIR` the `.claude.json` file lives INSIDE the folder;
 * the default folder (`~/.claude`) keeps it outside, in `~/.claude.json`.
 */
function identityFileFor(configDir: string, home: string): string {
  return configDir === join(home, ".claude")
    ? join(home, ".claude.json")
    : join(configDir, ".claude.json");
}

/** Reads ONLY email, organization and plan. Never tokens and never the whole file. */
async function readIdentity(configDir: string, home: string): Promise<AccountIdentity | undefined> {
  try {
    const raw = JSON.parse(await readFile(identityFileFor(configDir, home), "utf8")) as unknown;
    const account = (raw as { oauthAccount?: Record<string, unknown> } | null)?.oauthAccount;
    const text = (value: unknown): string | undefined =>
      typeof value === "string" && value !== "" ? value : undefined;
    const email = text(account?.["emailAddress"]);
    if (email === undefined) return undefined;
    const organization = text(account?.["organizationName"]);
    const plan =
      text(account?.["organizationType"]) ?? text(account?.["organizationRateLimitTier"]);
    return { email, ...(organization ? { organization } : {}), ...(plan ? { plan } : {}) };
  } catch {
    return undefined;
  }
}

export function createClaudeAccountProvider(options: ClaudeCodeOptions = {}): AccountProvider {
  const home = options.home ?? homedir();
  const defaultDir = join(home, ".claude");

  const processEnv = (
    configDir: string,
    base: Readonly<Record<string, string | undefined>> = process.env,
  ): ProcessEnv => {
    const cleaned = stripBillingEnv(base);
    // The default folder must NOT carry CLAUDE_CONFIG_DIR: setting it moves `.claude.json` and changes the keychain
    // entry, so the person would look signed out.
    if (configDir === defaultDir) delete cleaned.env["CLAUDE_CONFIG_DIR"];
    else cleaned.env["CLAUDE_CONFIG_DIR"] = configDir;
    return cleaned;
  };

  return {
    id: CLAUDE_CODE,
    defaultConfigDir: () => defaultDir,
    async isConfigDir(configDir) {
      if (!(await isDirectory(configDir))) return false;
      for (const marker of ["projects", "settings.json", ".claude.json"]) {
        if (await pathExists(join(configDir, marker))) return true;
      }
      return configDir === defaultDir && (await pathExists(join(home, ".claude.json")));
    },
    identity: (configDir) => readIdentity(configDir, home),
    async isLoggedIn(configDir) {
      return (await readIdentity(configDir, home)) !== undefined;
    },
    loginCommand(configDir, baseEnv): LoginCommand {
      return {
        command: "claude",
        args: ["auth", "login"],
        env: processEnv(configDir, baseEnv).env,
      };
    },
    processEnv,
    async discover() {
      const found: { configDir: string; loggedIn: boolean; identity?: AccountIdentity }[] = [];
      for (const entry of await readdir(home, { withFileTypes: true })) {
        if (
          !entry.isDirectory() ||
          !entry.name.startsWith(".claude") ||
          NOT_A_CONFIG_DIR.test(entry.name)
        )
          continue;
        const configDir = join(home, entry.name);
        if (!(await pathExists(join(configDir, "projects")))) continue;
        const identity = await readIdentity(configDir, home);
        found.push({
          configDir,
          loggedIn: identity !== undefined,
          ...(identity ? { identity } : {}),
        });
      }
      return found.sort((a, b) => a.configDir.localeCompare(b.configDir));
    },
  };
}
