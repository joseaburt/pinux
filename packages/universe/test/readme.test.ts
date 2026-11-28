import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { makeWorld, type World } from "./helpers/world.js";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterEach(async () => {
  await w.harness.stop();
  await rm(w.base, { recursive: true, force: true });
});

/** The three answers the README shows. */
it("gives the answers the README shows", async () => {
  const { universes } = w;
  const universe = await universes.resolve({
    cwd: w.project,
    providerDomains: ["api.anthropic.com"],
  });
  expect(await universes.check(universe, "src/index.ts", "write")).toEqual({
    allowed: true,
    rule: "universe",
    reason: "the universe allows write",
    path: join(w.project, "src", "index.ts"),
  });
  const outside = await universes.check(universe, "../../etc/passwd", "read");
  expect(outside).toMatchObject({ allowed: false, rule: "outside-universe" });
  expect(outside.reason).toBe(`it is outside the universe (${w.project})`);
  expect(await universes.check(universe, "~/.ssh/id_rsa", "read")).toMatchObject({
    allowed: false,
    rule: "protected-path",
    reason: "protected: it holds credentials and secrets",
  });
});
