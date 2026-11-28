import { readdir } from "node:fs/promises";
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

/** Id of the Codex provider. */
export const CODEX = "codex";

/** Options of the Codex account provider. */
export interface CodexOptions {
  /** The user's home. Default: `os.homedir()`. Tests point it at a temp folder. */
  home?: string;
}

/**
 * Codex keeps its tokens in `auth.json`. We never open it: a signed-in session is detected because the file EXISTS,
 * so there is no email to show. Each CODEX_HOME has its own `auth.json` and its refresh tokens are single-use:
 * copying one would break the original session.
 */
export function createCodexAccountProvider(options: CodexOptions = {}): AccountProvider {
  const home = options.home ?? homedir();
  const defaultDir = join(home, ".codex");
  const hasAuth = (configDir: string): Promise<boolean> => pathExists(join(configDir, "auth.json"));
  const identityOf = async (configDir: string): Promise<AccountIdentity | undefined> =>
    (await hasAuth(configDir)) ? { note: "Codex session detected" } : undefined;

  const processEnv = (
    configDir: string,
    base: Readonly<Record<string, string | undefined>> = process.env,
  ): ProcessEnv => {
    const cleaned = stripBillingEnv(base);
    // Like Claude: the default folder must not carry CODEX_HOME.
    if (configDir === defaultDir) delete cleaned.env["CODEX_HOME"];
    else cleaned.env["CODEX_HOME"] = configDir;
    return cleaned;
  };

  return {
    id: CODEX,
    defaultConfigDir: () => defaultDir,
    async isConfigDir(configDir) {
      if (!(await isDirectory(configDir))) return false;
      for (const marker of ["sessions", "auth.json", "config.toml"]) {
        if (await pathExists(join(configDir, marker))) return true;
      }
      return false;
    },
    identity: identityOf,
    isLoggedIn: hasAuth,
    loginCommand(configDir, baseEnv): LoginCommand {
      return { command: "codex", args: ["login"], env: processEnv(configDir, baseEnv).env };
    },
    processEnv,
    async discover() {
      const found: { configDir: string; loggedIn: boolean; identity?: AccountIdentity }[] = [];
      for (const entry of await readdir(home, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.startsWith(".codex")) continue;
        const configDir = join(home, entry.name);
        if (!(await pathExists(join(configDir, "sessions")))) continue;
        const identity = await identityOf(configDir);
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
