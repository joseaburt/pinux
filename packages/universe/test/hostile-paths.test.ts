import { link, mkdir, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkAccess, type Access, type PathResolver, type Universe } from "../src/index.js";
import { makeWorld, type World } from "./helpers/world.js";

let w: World;
let u: Universe;
beforeEach(async () => {
  w = await makeWorld();
  u = await w.universes.resolve({ cwd: w.project });
});
afterEach(async () => {
  await w.harness.stop();
  await rm(w.base, { recursive: true, force: true });
});

/** The check must say "no", and say why. `canary` outside the universe is the thing that must never be reachable. */
async function denied(path: string, access: Access, rule: string): Promise<void> {
  const d = await w.universes.check(u, path, access);
  expect({ allowed: d.allowed, rule: d.rule }).toEqual({ allowed: false, rule });
  expect(d.reason.length).toBeGreaterThan(10);
}

describe("escaping with the spelling of the path", () => {
  it.each(["read", "write"] as const)(
    "blocks .. chains, ~ and absolute paths (%s)",
    async (access) => {
      await denied("../../outside/canary.txt", access, "outside-universe");
      await denied("src/../../../outside/canary.txt", access, "outside-universe");
      await denied(
        "src/../../../../base-does-not-matter/../outside/canary.txt",
        access,
        "outside-universe",
      );
      await denied(w.canary, access, "outside-universe");
      await denied("~/../outside/canary.txt", access, "outside-universe");
      await denied("/etc/passwd", access, "outside-universe");
      await denied("/", access, "outside-universe");
      await denied("..", access, "outside-universe");
    },
  );

  it("does not take a sibling whose name starts like the root for the root", async () => {
    await mkdir(join(w.home, "proj-evil"));
    await denied("../proj-evil/file", "read", "outside-universe");
    await denied(join(w.home, "proj-evil", "file"), "write", "outside-universe");
  });

  it("reads . segments, repeated slashes and trailing slashes like the file system does", async () => {
    expect((await w.universes.check(u, "./src//./main.ts", "read")).allowed).toBe(true);
    expect((await w.universes.check(u, "src/", "read")).allowed).toBe(true);
    await denied("src/..//..//outside/canary.txt", "read", "outside-universe");
  });

  it("rejects empty paths and NUL characters", async () => {
    await denied("", "read", "invalid-path");
    await denied("src/main.ts\0.txt", "read", "invalid-path");
    await denied(`${w.canary}\0/src`, "write", "invalid-path");
  });
});

describe("escaping with links", () => {
  it("blocks a link to a file outside", async () => {
    await symlink(w.canary, join(w.project, "innocent.txt"));
    await denied("innocent.txt", "read", "outside-universe");
    await denied("innocent.txt", "write", "outside-universe");
  });

  it("blocks a link to a folder outside, for files that exist and for files that do not", async () => {
    await symlink(w.outside, join(w.project, "shared"));
    await denied("shared/canary.txt", "read", "outside-universe");
    await denied("shared/new-file.txt", "write", "outside-universe");
    await denied("shared/deep/new/dir/file", "write", "outside-universe");
  });

  it("blocks a chain of links", async () => {
    await symlink(w.canary, join(w.base, "hop2"));
    await symlink(join(w.base, "hop2"), join(w.project, "hop1"));
    await denied("hop1", "read", "outside-universe");
  });

  it("blocks a link that points nowhere yet: writing to it would create the target", async () => {
    await symlink(join(w.outside, "will-be-created.txt"), join(w.project, "dangling"));
    await denied("dangling", "write", "outside-universe");
  });

  it("blocks a relative link that climbs out", async () => {
    await symlink("../../outside/canary.txt", join(w.project, "climb"));
    await denied("climb", "read", "outside-universe");
  });

  it("blocks a link to a protected folder", async () => {
    await symlink(join(w.home, ".ssh"), join(w.project, "keys"));
    await denied("keys/id_rsa", "read", "protected-path");
  });

  it("blocks a link to the harness's own files", async () => {
    await symlink(join(w.home, ".pinux"), join(w.project, "state"));
    await denied("state/universe.json", "write", "protected-path");
  });

  it("answers `invalid-path` for a link loop instead of throwing", async () => {
    await symlink(join(w.project, "loop-b"), join(w.project, "loop-a"));
    await symlink(join(w.project, "loop-a"), join(w.project, "loop-b"));
    await denied("loop-a/file", "read", "invalid-path");
  });

  it("lets a link that stays inside through", async () => {
    await symlink(join(w.project, "src"), join(w.project, "alias"));
    const d = await w.universes.check(u, "alias/main.ts", "write");
    expect(d.allowed).toBe(true);
    expect(d.path).toBe(join(w.project, "src", "main.ts"));
  });

  it("refuses to write a file that has two names, because the check cannot tell where the write lands", async () => {
    await link(w.canary, join(w.project, "src", "twin.txt"));
    await denied("src/twin.txt", "write", "hard-link");
    expect((await w.universes.check(u, "src/twin.txt", "read")).allowed).toBe(true);
  });
});

describe("protected paths", () => {
  it("never open, read or write, whatever the zones say", async () => {
    for (const path of [
      "~/.ssh/id_rsa",
      join(w.home, ".aws", "credentials"),
      "~/.pinux/state.json",
      "~/.ssh",
    ]) {
      await denied(path, "read", "protected-path");
    }
    const home = await w.universes.resolve({ cwd: w.project, root: w.home });
    for (const path of ["~/.ssh/id_rsa", "~/.aws", "~/.pinux/x", "~/.ssh/new-key"]) {
      for (const access of ["read", "write"] as const) {
        expect((await w.universes.check(home, path, access)).rule).toBe("protected-path");
      }
    }
  });

  it("keeps the project's own limits read-only inside a writable project", async () => {
    for (const path of [
      ".pinux/universe.json",
      ".git/hooks/pre-commit",
      ".git/config",
      ".claude/settings.json",
      ".codex/config.toml",
      ".mcp.json",
      ".vscode/tasks.json",
      "HEAD",
      "objects/pack",
      "refs/heads/main",
    ]) {
      await denied(path, "write", "read-only-path");
    }
    expect((await w.universes.check(u, ".git/config", "read")).allowed).toBe(true);
    expect((await w.universes.check(u, ".git/HEAD", "write")).allowed).toBe(true);
  });

  it("keeps them read-only inside a writable zone too", async () => {
    const shared = join(w.base, "shared-repo");
    await mkdir(join(shared, ".git", "hooks"), { recursive: true });
    const withZone = await w.universes.resolve({
      cwd: w.project,
      zones: [{ path: shared, level: "read-write" }],
    });
    expect((await w.universes.check(withZone, join(shared, "a.txt"), "write")).allowed).toBe(true);
    expect(
      (await w.universes.check(withZone, join(shared, ".git", "hooks", "x"), "write")).rule,
    ).toBe("read-only-path");
  });

  it("holds when the folder is reached through a link", async () => {
    await symlink(join(w.project, ".git", "hooks"), join(w.project, "src", "h"));
    await denied("src/h/post-commit", "write", "read-only-path");
  });
});

describe("spelling that a file system treats as the same name", () => {
  it("catches other cases of a protected path when the file system ignores case", async () => {
    const insensitive = await makeWorld({ caseSensitive: false });
    try {
      const home = await insensitive.universes.resolve({
        cwd: insensitive.project,
        root: insensitive.home,
      });
      for (const path of [
        "~/.SSH/id_rsa",
        "~/.Ssh",
        `${insensitive.home.toUpperCase()}/.ssh/ID_RSA`,
      ]) {
        expect((await insensitive.universes.check(home, path, "read")).rule).toBe("protected-path");
      }
      expect((await insensitive.universes.check(home, ".GIT/HOOKS/x", "write")).allowed).toBe(
        false,
      );
    } finally {
      await insensitive.harness.stop();
      await rm(insensitive.base, { recursive: true, force: true });
    }
  });

  it("does not treat cases as one name when the file system is case-sensitive", async () => {
    const fake = (caseSensitive: boolean): PathResolver => ({
      home: "/home/u",
      caseSensitive,
      inspect: (path) => Promise.resolve({ real: path, hardLinked: false }),
    });
    const universe: Universe = {
      root: "/home/u/proj",
      level: "read-write",
      zones: [],
      allowedDomains: [],
      protectedPaths: [{ path: "/home/u/.ssh", deny: "read-write", reason: "secrets" }],
    };
    const sensitive = await checkAccess(fake(true), universe, "/home/u/.SSH/id_rsa", "read");
    expect(sensitive.rule).toBe("outside-universe");
    const insensitive = await checkAccess(fake(false), universe, "/home/u/.SSH/id_rsa", "read");
    expect(insensitive.rule).toBe("protected-path");
  });

  it("sees through two Unicode spellings of one name", async () => {
    const accounts = join(w.base, "café-account");
    await mkdir(accounts);
    const universe = await w.universes.resolve({
      cwd: w.project,
      root: w.base,
      protect: [accounts],
    });
    const decomposed = join(w.base, "café-account", "token");
    expect((await w.universes.check(universe, decomposed, "read")).rule).toBe("protected-path");
  });
});

describe("zones", () => {
  it("the most specific zone wins, and the root counts as a zone", async () => {
    await mkdir(join(w.project, "docs", "private"), { recursive: true });
    await mkdir(join(w.project, "docs", "public"), { recursive: true });
    const z = await w.universes.resolve({
      cwd: w.project,
      zones: [
        { path: "docs", level: "read" },
        { path: "docs/private", level: "none" },
        { path: "docs/public", level: "read-write" },
      ],
    });
    expect((await w.universes.check(z, "docs/a.md", "write")).allowed).toBe(false);
    expect((await w.universes.check(z, "docs/a.md", "read")).allowed).toBe(true);
    expect((await w.universes.check(z, "docs/private/x", "read")).allowed).toBe(false);
    expect((await w.universes.check(z, "docs/public/x", "write")).allowed).toBe(true);
    expect((await w.universes.check(z, "src/main.ts", "write")).allowed).toBe(true);
  });

  it("a zone more specific than the root beats it, even when it is outside the root's level", async () => {
    const z = await w.universes.resolve({
      cwd: w.project,
      root: w.home,
      level: "read",
      zones: [{ path: w.project, level: "read-write" }],
    });
    expect((await w.universes.check(z, "proj/src/main.ts", "write")).allowed).toBe(true);
    expect((await w.universes.check(z, "other.txt", "write")).allowed).toBe(false);
  });

  it("between two zones of the same folder, the later one wins", async () => {
    const z: Universe = {
      ...u,
      zones: [
        { path: join(w.project, "src"), level: "none", origin: "project-file" },
        { path: join(w.project, "src"), level: "read", origin: "option" },
      ],
    };
    expect((await w.universes.check(z, "src/main.ts", "read")).allowed).toBe(true);
  });
});
