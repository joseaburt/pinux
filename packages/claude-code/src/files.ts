import { join } from "node:path";

/**
 * Where Claude Code keeps the identity: with `CLAUDE_CONFIG_DIR` the `.claude.json` file lives INSIDE the folder;
 * the default folder (`~/.claude`) keeps it outside, in `~/.claude.json`.
 */
export function identityFileFor(configDir: string, home: string): string {
  return configDir === join(home, ".claude")
    ? join(home, ".claude.json")
    : join(configDir, ".claude.json");
}
