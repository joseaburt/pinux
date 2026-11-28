import { z } from "zod";

/** Id of a provider Plug (`claude-code`, `codex`…). */
export type ProviderId = string;

export const AccountSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,80}$/),
  provider: z.string().min(1),
  label: z.string().min(1).max(60),
  configDir: z.string().min(1),
  order: z.number().int().min(1),
  enabled: z.boolean(),
  createdAt: z.string(),
});

/** An account: one subscription, kept in its own CLI config folder. */
export type Account = z.infer<typeof AccountSchema>;

/** What the CLI shows about who is signed in. Never tokens. */
export interface AccountIdentity {
  email?: string;
  organization?: string;
  plan?: string;
  /** Free text when there is no email to show (e.g. "Codex session detected"). */
  note?: string;
}

export type AccountProblem = "no-directory" | "no-login" | "not-writable" | "duplicate-identity";

export interface AccountHealth {
  loggedIn: boolean;
  identity?: AccountIdentity;
  problems: AccountProblem[];
}

/** A command to run interactively so the person signs in. Run it without a shell. */
export interface LoginCommand {
  command: string;
  args: string[];
  env: Record<string, string | undefined>;
}

/** A config folder found on disk that is not registered yet. */
export interface DiscoveredAccount {
  provider: ProviderId;
  configDir: string;
  loggedIn: boolean;
  identity?: AccountIdentity;
}

export interface ProcessEnv {
  env: Record<string, string | undefined>;
  /** Names (never values) of the variables removed because they would bill an API key. */
  removed: string[];
}
