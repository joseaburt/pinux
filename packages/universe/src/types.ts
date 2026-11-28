/** What a zone allows. `none`: invisible to the agent. `read`: it can read. `read-write`: it can read and write. */
export type AccessLevel = "none" | "read" | "read-write";

/** What an agent wants to do with a path. */
export type Access = "read" | "write";

/** Where a rule comes from, so it can be shown and explained. */
export type RuleOrigin = "default" | "provider" | "project-file" | "option" | "code";

/** A folder with its own access level. The most specific zone wins. */
export interface Zone {
  /** Absolute, real path (symbolic links resolved). */
  readonly path: string;
  readonly level: AccessLevel;
  readonly origin: RuleOrigin;
}

/** A domain the agent may call: `example.com` or `*.example.com` (subdomains only). */
export interface DomainRule {
  readonly pattern: string;
  readonly origin: RuleOrigin;
}

/** A path no zone can open. `deny: "write"` leaves it readable. */
export interface ProtectedPath {
  /** Absolute, real path. */
  readonly path: string;
  readonly deny: "read-write" | "write";
  readonly reason: string;
}

/** Everything an agent session may see and touch. Build it with `Universes.resolve`. */
export interface Universe {
  /** Absolute, real path of the universe folder. */
  readonly root: string;
  /** Level of the root folder (zones refine it). */
  readonly level: AccessLevel;
  readonly zones: readonly Zone[];
  readonly allowedDomains: readonly DomainRule[];
  readonly protectedPaths: readonly ProtectedPath[];
  /** Set only when the person chose to run with no boundary. The reason is mandatory. */
  readonly unrestricted?: { readonly reason: string };
  /** The project file the universe was read from, when there was one. */
  readonly projectFile?: string;
}

/** Why a path was allowed or denied. */
export type DecisionRule =
  | "unrestricted"
  | "zone"
  | "universe"
  | "outside-universe"
  | "protected-path"
  | "read-only-path"
  | "hard-link"
  | "invalid-path";

/** The answer of `Universes.check`. */
export interface Decision {
  readonly allowed: boolean;
  readonly rule: DecisionRule;
  /** One sentence that says why, fit to show a person. */
  readonly reason: string;
  /** The real path that was decided (after resolving links). */
  readonly path: string;
}

/** A zone as a person or a program writes it, before it is resolved. */
export interface ZoneInput {
  readonly path: string;
  readonly level: AccessLevel;
}

/** What `Universes.resolve` takes. Everything is optional but `cwd`. */
export interface ResolveInput {
  /** The folder the agent works in. Also where `.pinux/universe.json` is looked for. */
  readonly cwd: string;
  /** Another universe folder than `cwd` (the CLI's `--universe`). */
  readonly root?: string;
  /** Level of the root folder. Default: what the project file says, or `read-write`. */
  readonly level?: AccessLevel;
  /** Extra zones. Relative paths are relative to `cwd`; `~` is the home folder. They may lie outside the root. */
  readonly zones?: readonly ZoneInput[];
  /** Extra domains the agent may call. */
  readonly allowDomains?: readonly string[];
  /** Domains the session's provider needs (always allowed, and shown as such). */
  readonly providerDomains?: readonly string[];
  /** Extra paths nobody may read or write: the folders of other accounts, the harness home. */
  readonly protect?: readonly string[];
  /** Read `.pinux/universe.json` from `cwd`. Default: true. */
  readonly useProjectFile?: boolean;
  /** Where `root`, `level`, `zones` and `allowDomains` come from: a command-line option or code. Default: `code`. */
  readonly origin?: "option" | "code";
  /** Run with no boundary. The reason is mandatory and it is recorded in an event. */
  readonly unrestricted?: { readonly reason: string };
}

/** Something an agent tried and the boundary stopped (or would have). */
export interface UniverseViolation {
  readonly kind: "file" | "network";
  readonly access?: Access;
  /** The path, or the `host:port`. */
  readonly target: string;
  /** The rule that decided, in words. */
  readonly rule: string;
  /** Who noticed: the harness check, the operating system's error, the network proxy or the check after a turn. */
  readonly via: "path-check" | "os" | "proxy" | "post-turn-check";
}
