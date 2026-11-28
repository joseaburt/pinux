import { depth, isWithin, resolvePath } from "./paths.js";
import type { PathResolver } from "./ports.js";
import type { Access, Decision, Universe } from "./types.js";

const deny = (rule: Decision["rule"], reason: string, path: string): Decision => ({
  allowed: false,
  rule,
  reason,
  path,
});

/**
 * Decides whether `input` is allowed for `access` in `universe`. It resolves the real path first, so `..`, `~`, absolute paths
 * and links cannot fool it. Order: protected paths, then the most specific zone (the root counts as one), then outside.
 */
export async function checkAccess(
  resolver: PathResolver,
  universe: Universe,
  input: string,
  access: Access,
): Promise<Decision> {
  if (input.includes("\0") || input === "") {
    return deny("invalid-path", "the path is empty or has a NUL character", input);
  }
  if (universe.unrestricted) {
    return {
      allowed: true,
      rule: "unrestricted",
      reason: `no boundary: ${universe.unrestricted.reason}`,
      path: input,
    };
  }
  const absolute = resolvePath(universe.root, input, resolver.home);
  let real: string;
  let hardLinked: boolean;
  try {
    ({ real, hardLinked } = await resolver.inspect(absolute));
  } catch (error) {
    return deny("invalid-path", `it cannot be resolved (${(error as Error).message})`, absolute);
  }
  const cs = resolver.caseSensitive;

  for (const rule of universe.protectedPaths) {
    if (!isWithin(real, rule.path, cs)) continue;
    if (rule.deny === "read-write") return deny("protected-path", rule.reason, real);
    if (access === "write") return deny("read-only-path", rule.reason, real);
  }

  const regions = [
    { path: universe.root, level: universe.level, zone: false },
    ...universe.zones.map((z) => ({ path: z.path, level: z.level, zone: true })),
  ].filter((r) => isWithin(real, r.path, cs));
  const best = regions.reduce<(typeof regions)[number] | undefined>((a, r) => {
    if (!a) return r;
    const d = depth(r.path) - depth(a.path);
    return d > 0 || (d === 0 && r.zone) ? r : a;
  }, undefined);
  if (!best) {
    return deny("outside-universe", `it is outside the universe (${universe.root})`, real);
  }
  const rule = best.zone ? "zone" : "universe";
  const where = best.zone ? `zone ${best.path}` : "the universe";
  if (best.level === "none") return deny(rule, `${where} is hidden from the agent`, real);
  if (access === "write" && best.level !== "read-write") {
    return deny(rule, `${where} is read-only`, real);
  }
  if (access === "write" && hardLinked) {
    return deny(
      "hard-link",
      "the file has more than one name, so the harness cannot tell where a write would land",
      real,
    );
  }
  return { allowed: true, rule, reason: `${where} allows ${access}`, path: real };
}
