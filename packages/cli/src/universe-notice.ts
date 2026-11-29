import { homedir } from "node:os";
import type { Universe, UniverseViolation } from "@pinux/universe";

/** Hosts where anyone can host content, so allowing them lets data leave to any account on them. */
const OPEN_HOSTS = [
  "github.com",
  "githubusercontent.com",
  "gist.github.com",
  "pastebin.com",
  "dropbox.com",
  "drive.google.com",
  "docs.google.com",
  "s3.amazonaws.com",
  "amazonaws.com",
  "cloudfront.net",
  "web.app",
  "firebaseapp.com",
  "herokuapp.com",
  "vercel.app",
  "netlify.app",
  "pages.dev",
  "workers.dev",
];

/** True when allowing this domain lets data leave to places the person did not choose. */
export function isBroadDomain(pattern: string): boolean {
  const host = pattern.startsWith("*.") ? pattern.slice(2) : pattern;
  return OPEN_HOSTS.some((open) => host === open || host.endsWith(`.${open}`));
}

/** `/home/ana/proj` → `~/proj`. */
export function shorten(path: string, home: string = homedir()): string {
  return path === home ? "~" : path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** What to tell the person when a session starts: the universe in one line, then one line per thing worth a second look. */
export function universeLines(
  universe: Universe,
  home: string = homedir(),
): { info: string[]; warnings: string[] } {
  if (universe.unrestricted) {
    return {
      info: [],
      warnings: [
        `warning: NO BOUNDARY — the agent can reach everything you can (${universe.unrestricted.reason})`,
      ],
    };
  }
  const domains = universe.allowedDomains;
  const own = domains.filter((d) => d.origin !== "provider");
  const zones = universe.zones.length;
  const network =
    own.length === 0 ? "provider only" : `provider + ${own.map((d) => d.pattern).join(", ")}`;
  const info = [
    `universe: ${shorten(universe.root, home)} (${universe.level}) · ${String(zones)} ${zones === 1 ? "zone" : "zones"} · network: ${network}`,
  ];
  const warnings: string[] = [];
  const fromFile = domains.filter((d) => d.origin === "project-file");
  if (fromFile.length > 0 && universe.projectFile) {
    warnings.push(
      `network: ${shorten(universe.projectFile, home)} allows ${fromFile.map((d) => d.pattern).join(", ")}`,
    );
  }
  for (const domain of domains.filter((d) => d.origin !== "provider" && isBroadDomain(d.pattern))) {
    warnings.push(`warning: ${domain.pattern} lets data leave to any account on it`);
  }
  return { info, warnings };
}

/** One line for something the boundary stopped, with the option that would allow it when there is one. */
export function violationLine(violation: UniverseViolation, home: string = homedir()): string {
  if (violation.via === "post-turn-check") {
    return `removed: ${shorten(violation.target, home)} (created inside a protected path)`;
  }
  if (violation.kind === "network") {
    const host = violation.target.replace(/:\d+$/, "");
    return `blocked: network ${violation.target} — allow it with --allow-domain ${host}`;
  }
  return `blocked: ${violation.access ?? "access"} ${shorten(violation.target, home)}`;
}

/** Reads a CLI makes of its own surroundings when it starts. They are blocked and harmless, and they bury what matters. */
const STARTUP_PROBES = [
  /\/\.gitconfig$/,
  /\/\.config\/git\//,
  /\/\.npmrc$/,
  /\/\.z(?:shrc|shenv|profile|login)$/,
  /\/\.bash(?:rc|_profile)$/,
];

/** Temporary files a shell and a CLI make for themselves when they start. */
const OWN_TEMP = [/\/zsh[A-Za-z0-9]+$/, /\/claude-\d+\//];

/** At most this many lines for what was only read in one turn; the rest is counted. */
export const MAX_READ_LINES = 5;

/**
 * Prints what the boundary stopped in one turn without burying the person. Network stops and writes always get a line (they are
 * what an agent should not do). Reads outside the universe are the CLI probing itself as much as anything: the ones in the
 * folders of the PATH and in the usual configuration files are left out, and the rest are capped and counted.
 */
export function createViolationPrinter(
  print: (line: string) => void,
  options: { pathDirs: readonly string[]; home?: string },
): { add(violation: UniverseViolation): void; finish(): void } {
  const seen = new Set<string>();
  let reads = 0;
  let hidden = 0;
  return {
    add(violation) {
      const key = `${violation.kind}|${violation.access ?? ""}|${violation.target}`;
      if (seen.has(key)) return;
      seen.add(key);
      if (violation.kind === "file" && OWN_TEMP.some((pattern) => pattern.test(violation.target)))
        return;
      const readOnly = violation.kind === "file" && violation.access === "read";
      if (readOnly) {
        const target = violation.target;
        const onPath = options.pathDirs.some(
          (dir) => dir !== "" && (target === dir || target.startsWith(`${dir}/`)),
        );
        if (onPath || STARTUP_PROBES.some((pattern) => pattern.test(target))) return;
        reads += 1;
        if (reads > MAX_READ_LINES) {
          hidden += 1;
          return;
        }
      }
      print(violationLine(violation, options.home));
    },
    finish() {
      if (hidden > 0) print(`blocked: ${String(hidden)} more reads outside the universe`);
    },
  };
}
