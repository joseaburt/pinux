import { lstat, readlink, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { PathInfo, PathResolver } from "../ports.js";

const MAX_LINKS = 40;

/**
 * The real path of `path`, even when it does not exist yet: links are followed (a link that points nowhere is followed to
 * where it points, because writing to it would create that file), and the part that does not exist is added back.
 */
async function resolveReal(path: string, links = 0): Promise<string> {
  if (links > MAX_LINKS) throw new Error("too many levels of symbolic links");
  const absolute = resolve(path);
  try {
    return await realpath(absolute);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
  }
  const info = await lstat(absolute).catch(() => undefined);
  if (info?.isSymbolicLink()) {
    const target = await readlink(absolute);
    return resolveReal(resolve(dirname(absolute), target), links + 1);
  }
  const parent = dirname(absolute);
  if (parent === absolute) return absolute;
  return join(await resolveReal(parent, links + 1), basename(absolute));
}

/** Options of the Node path resolver. */
export interface NodePathResolverOptions {
  /** The home folder. Default: the user's. */
  home?: string;
  /** Default: false on macOS and Windows, true elsewhere. */
  caseSensitive?: boolean;
}

/** Looks paths up on this machine's file system. */
export async function createNodePathResolver(
  options: NodePathResolverOptions = {},
): Promise<PathResolver> {
  const home = await resolveReal(options.home ?? homedir());
  const caseSensitive = options.caseSensitive ?? !["darwin", "win32"].includes(process.platform);
  return {
    home,
    caseSensitive,
    async inspect(path: string): Promise<PathInfo> {
      const real = await resolveReal(path);
      const info = await stat(real).catch(() => undefined);
      return { real, hardLinked: info !== undefined && info.isFile() && info.nlink > 1 };
    },
  };
}
