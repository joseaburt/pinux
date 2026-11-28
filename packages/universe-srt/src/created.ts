import { lstat } from "node:fs/promises";
import type { Universe, UniverseViolation } from "@pinux/universe";

const exists = (path: string): Promise<boolean> =>
  lstat(path).then(
    () => true,
    () => false,
  );

/**
 * What a protected path looked like before the process ran. On Linux the operating system cannot block creating a path that
 * does not exist yet (a `.mcp.json`, a `.claude` folder), so after the process ends the harness looks again and reports
 * what appeared. Deciding what to do with it (remove it) belongs to the caller.
 */
export async function snapshotMissing(universe: Universe): Promise<string[]> {
  const missing: string[] = [];
  for (const rule of universe.protectedPaths) {
    if (rule.deny === "write" && !(await exists(rule.path))) missing.push(rule.path);
  }
  return missing;
}

/** Reports the protected paths in `missing` that exist now: something created what the system could not stop. */
export async function createdSince(missing: readonly string[]): Promise<UniverseViolation[]> {
  const created: UniverseViolation[] = [];
  for (const path of missing) {
    if (await exists(path)) {
      created.push({
        kind: "file",
        access: "write",
        target: path,
        rule: "created inside a protected path (the system cannot block what does not exist yet)",
        via: "post-turn-check",
      });
    }
  }
  return created;
}
