import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { ProcessEnv } from "./types.js";

/**
 * Variables that make a CLI bill an API key instead of using the subscription of its config folder.
 * They are removed from the environment of every child process, whatever the provider.
 */
export const BILLING_ENV_VARS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
] as const;

/** Copy of `base` without the billing variables, and the names that were removed. */
export function stripBillingEnv(base: Readonly<Record<string, string | undefined>>): ProcessEnv {
  const billing = new Set<string>(BILLING_ENV_VARS);
  const env = Object.fromEntries(Object.entries(base).filter(([name]) => !billing.has(name)));
  const removed = BILLING_ENV_VARS.filter((name) => base[name] !== undefined);
  return { env, removed };
}

/** True when a file or folder exists. Never throws. */
export const pathExists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );

/** True when `path` is a folder. Never throws. */
export const isDirectory = (path: string): Promise<boolean> =>
  stat(path).then(
    (info) => info.isDirectory(),
    () => false,
  );

/** Expands a leading `~` and makes the path absolute. */
export function normalizePath(path: string, home: string = homedir()): string {
  if (path === "~") return home;
  return resolve(path.startsWith("~/") ? join(home, path.slice(2)) : path);
}

/** `Work Account!` becomes `work-account`. Empty when nothing usable remains. */
export function slugify(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** The real location of a path (symbolic links resolved) or the path itself when it does not exist yet. */
export const canonicalPath = (path: string): Promise<string> => realpath(path).catch(() => path);
