import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { UniverseError } from "../errors.js";
import type { ProjectFile, UniverseSource } from "../ports.js";

/** Where a project keeps its universe. */
export const PROJECT_FILE = ".pinux/universe.json";

const MAX_BYTES = 64 * 1024;

/** Reads `<dir>/.pinux/universe.json`. There is no search upwards: a parent folder's file never applies by accident. */
export function createProjectFileSource(): UniverseSource {
  return {
    async read(dir: string): Promise<ProjectFile | undefined> {
      const path = join(dir, PROJECT_FILE);
      const info = await stat(path).catch((error: unknown) => {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") return undefined;
        throw error;
      });
      if (!info) return undefined;
      if (!info.isFile() || info.size > MAX_BYTES) {
        throw new UniverseError(
          "UNIVERSE_CONFIG_INVALID",
          `${path}: it must be a regular file of at most ${String(MAX_BYTES / 1024)} KiB`,
          { details: { file: path, field: "(file)" } },
        );
      }
      return { path, text: await readFile(path, "utf8") };
    },
  };
}
