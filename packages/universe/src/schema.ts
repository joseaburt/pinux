import { z } from "zod";
import { UniverseError } from "./errors.js";
import type { AccessLevel } from "./types.js";

const level = z.enum(["none", "read", "read-write"]);

/** `.pinux/universe.json`. Unknown fields are errors, so a typo cannot silently drop a rule. */
export const universeFileSchema = z.strictObject({
  version: z.literal(1),
  /** Level of the project folder. Required when `zones` is not empty. */
  level: level.optional(),
  zones: z
    .array(z.strictObject({ path: z.string().min(1).max(4096), level }))
    .max(100)
    .optional(),
  allowedDomains: z.array(z.string().min(1).max(253)).max(100).optional(),
});

/** What a valid project file holds. */
export interface UniverseFile {
  readonly level?: AccessLevel;
  readonly zones: readonly { path: string; level: AccessLevel }[];
  readonly allowedDomains: readonly string[];
}

/** Reads and checks the text of a project file. Errors say the file, the field and what to do. */
export function parseUniverseFile(path: string, text: string): UniverseFile {
  const fail = (field: string, reason: string): never => {
    throw new UniverseError("UNIVERSE_CONFIG_INVALID", `${path}: ${field}: ${reason}`, {
      details: { file: path, field },
    });
  };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return fail("(file)", `it is not valid JSON (${(error as Error).message})`);
  }
  const parsed = universeFileSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue && issue.path.length > 0 ? issue.path.map(String).join(".") : "(file)";
    return fail(field, issue?.message ?? "it does not match the expected shape");
  }
  const file = parsed.data;
  if ((file.zones?.length ?? 0) > 0 && file.level === undefined) {
    return fail(
      "level",
      "it is required when `zones` is not empty: say what the project folder allows",
    );
  }
  return {
    ...(file.level ? { level: file.level } : {}),
    zones: file.zones ?? [],
    allowedDomains: file.allowedDomains ?? [],
  };
}
