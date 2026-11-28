/**
 * Paths no zone opens, as the person's home folder and a project folder name them.
 * The list follows the one Claude Code keeps for its own sandbox (ADR 0003).
 */

/** In the home folder: secrets and the harness data. Nobody reads or writes them. */
export const HOME_SECRETS = [
  ".ssh",
  ".aws",
  ".gnupg",
  ".kube",
  ".config/gcloud",
  ".pinux",
] as const;

/** In the home folder: files a shell runs later. They stay readable but nobody writes them. */
export const HOME_STARTUP_FILES = [
  ".zshrc",
  ".zshenv",
  ".zprofile",
  ".zlogin",
  ".bashrc",
  ".bash_profile",
  ".bash_login",
  ".profile",
  ".gitconfig",
] as const;

/**
 * In every writable folder of a project: its own limits, what Git runs later, what an editor runs, and the CLIs' configuration.
 * `HEAD`, `objects` and `refs` at the top would turn the folder into a bare repository.
 */
export const PROJECT_READ_ONLY = [
  ".pinux",
  ".git/hooks",
  ".git/config",
  "HEAD",
  "objects",
  "refs",
  ".vscode",
  ".idea",
  ".mcp.json",
  ".claude",
  ".codex",
  ".agents",
] as const;
