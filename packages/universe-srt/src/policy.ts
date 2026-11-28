import type { ConfinementNeeds, Universe } from "@pinux/universe";

/** What the operating system gets, in the words of Sandbox Runtime. */
export interface FilesystemPolicy {
  allowRead: string[];
  denyRead: string[];
  allowWrite: string[];
  denyWrite: string[];
}

/** The things a policy depends on that are not in the universe. */
export interface PolicyEnvironment {
  /** The person's real home folder. */
  home: string;
  platform: NodeJS.Platform;
}

/**
 * Folders where people and other programs keep their files. Everything inside them is closed unless the universe opens it:
 * homes, mounted volumes and the temporary folders (a canary left in /tmp must not be readable).
 * System folders (`/usr`, `/bin`, `/etc`, `/System`…) stay readable: a process cannot start without them.
 */
export function hiddenAreas(env: PolicyEnvironment): string[] {
  const areas =
    env.platform === "darwin"
      ? ["/Users", "/Volumes", "/private/tmp", "/private/var/tmp", "/private/var/folders"]
      : ["/home", "/root", "/mnt", "/media", "/srv", "/tmp", "/var/tmp", "/run/user"];
  return [...new Set([env.home, ...areas])];
}

const unique = (list: readonly string[]): string[] => [...new Set(list)];

/**
 * Translates a universe and what the CLI needs into read and write rules.
 *
 * - Write is allow-only: the root when it is read-write, the read-write zones and what the CLI needs to write.
 * - What must stay read-only inside those folders (protected paths, zones that are `read` or `none`) is denied for writing.
 *   A deny wins over an allow, so a read-write zone nested inside a read-only one is also closed at this level:
 *   the operating system is stricter than `Universes.check` there, never looser.
 * - Read is deny-then-allow: the hidden areas are closed and the universe is opened again.
 *   A deny that is more specific than an allow stays closed, so `none` zones and secrets inside the root hold.
 */
export function filesystemPolicy(
  universe: Universe,
  needs: ConfinementNeeds,
  env: PolicyEnvironment,
): FilesystemPolicy {
  const readable = [
    ...(universe.level === "none" ? [] : [universe.root]),
    ...universe.zones.filter((z) => z.level !== "none").map((z) => z.path),
  ];
  const allowWrite = [
    ...(universe.level === "read-write" ? [universe.root] : []),
    ...universe.zones.filter((z) => z.level === "read-write").map((z) => z.path),
    ...needs.write,
  ];
  const denyWrite = [
    ...universe.protectedPaths.map((p) => p.path),
    ...universe.zones.filter((z) => z.level !== "read-write").map((z) => z.path),
  ];
  const denyRead = [
    ...hiddenAreas(env),
    ...universe.zones.filter((z) => z.level === "none").map((z) => z.path),
    ...universe.protectedPaths.filter((p) => p.deny === "read-write").map((p) => p.path),
  ];
  return {
    allowRead: unique([...readable, ...needs.read, ...needs.write]),
    denyRead: unique(denyRead),
    allowWrite: unique(allowWrite),
    denyWrite: unique(denyWrite),
  };
}

/** Quotes one word for a POSIX shell: nothing in it can be read as syntax. */
export function shellQuote(word: string): string {
  if (word.includes("\0")) throw new Error("a NUL character cannot be part of a command");
  return `'${word.replaceAll("'", "'\\''")}'`;
}

/** The command line as one string for the shell that Sandbox Runtime starts inside the boundary. */
export function commandLine(command: string, args: readonly string[]): string {
  return [command, ...args].map(shellQuote).join(" ");
}
