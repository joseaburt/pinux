import { parseDomain } from "./domains.js";
import { UniverseError } from "./errors.js";
import { fold, isWithin, resolvePath } from "./paths.js";
import type { PathResolver, UniverseSource } from "./ports.js";
import { HOME_SECRETS, HOME_STARTUP_FILES, PROJECT_READ_ONLY } from "./protected.js";
import { parseUniverseFile, type UniverseFile } from "./schema.js";
import type {
  AccessLevel,
  DomainRule,
  ProtectedPath,
  ResolveInput,
  RuleOrigin,
  Universe,
  Zone,
} from "./types.js";

/** What resolving needs from the system. */
export interface ResolveDeps {
  readonly resolver: PathResolver;
  readonly source: UniverseSource;
}

const invalid = (message: string, field?: string): never => {
  throw new UniverseError("UNIVERSE_CONFIG_INVALID", message, {
    details: field === undefined ? {} : { field },
  });
};

/**
 * Builds the universe of a session. Precedence: options and code, then the project file, then the defaults
 * (the working folder, read and write). A project file can only narrow things inside its own folder and add domains:
 * it can never open a path outside the project or a protected one, because a cloned repository must not widen what the agent sees.
 */
export async function resolveUniverse(deps: ResolveDeps, input: ResolveInput): Promise<Universe> {
  const { resolver } = deps;
  const home = resolver.home;
  const cs = resolver.caseSensitive;
  const origin: RuleOrigin = input.origin ?? "code";

  const real = async (path: string, what: string): Promise<string> => {
    try {
      return (await resolver.inspect(path)).real;
    } catch (error) {
      return invalid(`${what}: ${path} cannot be resolved (${(error as Error).message})`, what);
    }
  };

  if (!input.cwd.startsWith("/") && !input.cwd.startsWith("~")) {
    invalid(`cwd must be an absolute path, got "${input.cwd}"`, "cwd");
  }
  const cwd = await real(resolvePath("/", input.cwd, home), "cwd");

  if (input.unrestricted) {
    const reason = input.unrestricted.reason.trim();
    if (reason === "") invalid("running with no boundary needs a reason", "unrestricted.reason");
    return {
      root: cwd,
      level: "read-write",
      zones: [],
      allowedDomains: [],
      protectedPaths: [],
      unrestricted: { reason },
    };
  }

  const root =
    input.root === undefined ? cwd : await real(resolvePath(cwd, input.root, home), "root");
  if (root === "/") invalid("the universe cannot be the whole disk (/)", "root");

  // The project file.
  let file: UniverseFile | undefined;
  let projectFile: string | undefined;
  if (input.useProjectFile !== false) {
    const found = await deps.source.read(cwd);
    if (found) {
      file = parseUniverseFile(found.path, found.text);
      projectFile = found.path;
    }
  }
  const rootIsCwd = fold(root, cs) === fold(cwd, cs);

  // Protected paths (the project's read-only parts are added once the writable folders are known).
  const protectedPaths: ProtectedPath[] = [];
  const protect = async (path: string, deny: ProtectedPath["deny"], reason: string) => {
    protectedPaths.push({ path: await real(path, "protected path"), deny, reason });
  };
  for (const name of HOME_SECRETS) {
    const reason =
      name === ".pinux"
        ? "protected: it holds the harness data"
        : "protected: it holds credentials and secrets";
    await protect(`${home}/${name}`, "read-write", reason);
  }
  for (const name of HOME_STARTUP_FILES) {
    await protect(`${home}/${name}`, "write", "protected: a shell or Git runs it later");
  }
  for (const extra of input.protect ?? []) {
    await protect(
      resolvePath(cwd, extra, home),
      "read-write",
      "protected: it belongs to another account or to the harness",
    );
  }

  const blocking = (path: string, level: AccessLevel): ProtectedPath | undefined => {
    if (level === "none") return undefined;
    return protectedPaths.find(
      (p) => isWithin(path, p.path, cs) && (level === "read-write" || p.deny === "read-write"),
    );
  };

  if (blocking(root, "read")) {
    invalid(`the universe folder ${root} is inside a protected path`, "root");
  }

  // Zones. The project file's come first, so an option on the same folder overrides it.
  const zones = new Map<string, Zone>();
  const zoneFields = new Map<string, string>();
  const addZone = async (
    rawPath: string,
    level: AccessLevel,
    zoneOrigin: RuleOrigin,
    field: string,
  ) => {
    const path = await real(resolvePath(cwd, rawPath, home), field);
    if (zoneOrigin === "project-file" && !isWithin(path, cwd, cs)) {
      invalid(
        `${projectFile ?? "the project file"}: ${field}: ${rawPath} is outside the project folder; ` +
          "only an option or code can open it",
        field,
      );
    }
    const hit = blocking(path, level);
    if (hit) {
      invalid(
        `${field}: ${rawPath} cannot be opened as ${level}: ${hit.reason} (${hit.path})`,
        field,
      );
    }
    zones.set(fold(path, cs), { path, level, origin: zoneOrigin });
    zoneFields.set(fold(path, cs), field);
  };
  for (const [i, zone] of (file?.zones ?? []).entries()) {
    await addZone(zone.path, zone.level, "project-file", `zones.${String(i)}.path`);
  }
  if (file?.level !== undefined && !rootIsCwd) {
    zones.set(fold(cwd, cs), { path: cwd, level: file.level, origin: "project-file" });
  }
  for (const [i, zone] of (input.zones ?? []).entries()) {
    await addZone(zone.path, zone.level, origin, `zones.${String(i)}`);
  }

  const level: AccessLevel = input.level ?? (rootIsCwd ? file?.level : undefined) ?? "read-write";

  // Folders where the agent writes get their read-only parts (its own limits, Git hooks, editor and CLI configuration).
  const writable = [
    ...(level === "read-write" ? [root] : []),
    ...[...zones.values()].filter((z) => z.level === "read-write").map((z) => z.path),
  ];
  for (const folder of writable) {
    for (const name of PROJECT_READ_ONLY) {
      await protect(
        `${folder}/${name}`,
        "write",
        "read-only: the agent may not change its own limits, Git hooks, editor or CLI configuration",
      );
    }
  }

  // The read-only parts of the project exist now: a zone cannot open one of them either.
  for (const [key, zone] of zones) {
    const hit = blocking(zone.path, zone.level);
    if (hit) {
      const field = zoneFields.get(key) ?? "zones";
      invalid(
        `${field}: ${zone.path} cannot be opened as ${zone.level}: ${hit.reason} (${hit.path})`,
        field,
      );
    }
  }

  // Domains.
  const domains = new Map<string, DomainRule>();
  const addDomains = (list: readonly string[], domainOrigin: RuleOrigin, field: string) => {
    for (const [i, raw] of list.entries()) {
      const parsed = parseDomain(raw);
      if (!parsed.ok)
        invalid(
          `${domainOrigin === "project-file" && projectFile ? `${projectFile}: ` : ""}${field}.${String(i)}: "${raw}": ${parsed.reason}`,
          `${field}.${String(i)}`,
        );
      else if (!domains.has(parsed.pattern)) {
        domains.set(parsed.pattern, { pattern: parsed.pattern, origin: domainOrigin });
      }
    }
  };
  addDomains(input.providerDomains ?? [], "provider", "providerDomains");
  addDomains(file?.allowedDomains ?? [], "project-file", "allowedDomains");
  addDomains(input.allowDomains ?? [], origin, "allowDomains");

  return {
    root,
    level,
    zones: [...zones.values()],
    allowedDomains: [...domains.values()],
    protectedPaths: dedupe(protectedPaths, cs),
    ...(projectFile ? { projectFile } : {}),
  };
}

function dedupe(paths: readonly ProtectedPath[], caseSensitive: boolean): ProtectedPath[] {
  const seen = new Set<string>();
  return paths.filter((p) => {
    const key = `${p.deny}:${fold(p.path, caseSensitive)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
