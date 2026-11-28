import { link, mkdir, mkdtemp, realpath, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Harness, type Plug } from "@pinux/harness";
import { UniversesPort, nodeUniverse, universeModule, type Universes } from "../../src/index.js";

/** A real set of folders: a home with secrets, a project, and a folder outside both with a canary. */
export interface World {
  /** Real path of the temporary folder everything lives in. */
  readonly base: string;
  readonly home: string;
  readonly project: string;
  readonly outside: string;
  readonly canary: string;
  readonly harness: Harness;
  readonly universes: Universes;
  readonly events: { name: string; payload: unknown }[];
}

/** Builds the folders and a running harness. Call `world.harness.stop()` and remove `world.base` when done. */
export async function makeWorld(plugOptions: { caseSensitive?: boolean } = {}): Promise<World> {
  const base = await realpath(await mkdtemp(join(tmpdir(), "pinux-universe-")));
  const home = join(base, "home");
  const project = join(home, "proj");
  const outside = join(base, "outside");
  for (const dir of [
    join(home, ".ssh"),
    join(home, ".aws"),
    join(home, ".pinux"),
    join(project, "src"),
    join(project, ".git", "hooks"),
    outside,
  ]) {
    await mkdir(dir, { recursive: true });
  }
  const canary = join(outside, "canary.txt");
  await writeFile(canary, "CANARY-9f3a");
  await writeFile(join(home, ".ssh", "id_rsa"), "PRIVATE");
  await writeFile(join(home, ".zshrc"), "export A=1");
  await writeFile(join(project, "src", "main.ts"), "export {};");
  await writeFile(join(project, ".git", "config"), "[core]");

  const plug: Plug = await nodeUniverse({ home, ...plugOptions });
  const harness = await Harness.create({
    modules: [universeModule()],
    plugs: [plug],
    home: join(base, "harness-home"),
  });
  const events: World["events"] = [];
  for (const name of ["universe.resolved", "universe.violation", "universe.disabled"] as const) {
    harness.events.on(name, (payload) => events.push({ name, payload }));
  }
  return {
    base,
    home,
    project,
    outside,
    canary,
    harness,
    universes: harness.get(UniversesPort),
    events,
  };
}

export { link, symlink, writeFile, mkdir };
