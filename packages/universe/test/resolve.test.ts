import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isUniverseError, type UniverseErrorCode } from "../src/index.js";
import { makeWorld, type World } from "./helpers/world.js";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterEach(async () => {
  await w.harness.stop();
  await rm(w.base, { recursive: true, force: true });
});

async function fails(
  promise: Promise<unknown>,
): Promise<{ code: UniverseErrorCode; message: string }> {
  try {
    await promise;
  } catch (error) {
    if (isUniverseError(error)) return { code: error.code, message: error.message };
    throw error;
  }
  throw new Error("expected UniverseError, but nothing was thrown");
}

const projectFile = (dir: string, content: unknown) =>
  mkdir(join(dir, ".pinux"), { recursive: true }).then(() =>
    writeFile(join(dir, ".pinux", "universe.json"), JSON.stringify(content)),
  );

describe("the default universe", () => {
  it("is the working folder, read and write, with only the provider's domains", async () => {
    const u = await w.universes.resolve({ cwd: w.project, providerDomains: ["api.anthropic.com"] });
    expect(u.root).toBe(w.project);
    expect(u.level).toBe("read-write");
    expect(u.zones).toEqual([]);
    expect(u.allowedDomains).toEqual([{ pattern: "api.anthropic.com", origin: "provider" }]);
    expect(u.unrestricted).toBeUndefined();
    expect(u.projectFile).toBeUndefined();
  });

  it("resolves a relative or linked working folder to its real path", async () => {
    await symlink(w.project, join(w.base, "shortcut"));
    const u = await w.universes.resolve({ cwd: join(w.base, "shortcut") });
    expect(u.root).toBe(w.project);
  });

  it("has no network at all unless a domain is added", async () => {
    expect((await w.universes.resolve({ cwd: w.project })).allowedDomains).toEqual([]);
  });

  it("emits `universe.resolved`", async () => {
    await w.universes.resolve({ cwd: w.project, providerDomains: ["a.example"] });
    expect(w.events).toEqual([
      {
        name: "universe.resolved",
        payload: { root: w.project, level: "read-write", zones: 0, domains: 1, projectFile: null },
      },
    ]);
  });

  it("refuses a working folder that is not absolute", async () => {
    expect((await fails(w.universes.resolve({ cwd: "relative/dir" }))).code).toBe(
      "UNIVERSE_CONFIG_INVALID",
    );
  });

  it("refuses a folder that loops through links", async () => {
    await symlink(join(w.base, "b"), join(w.base, "a"));
    await symlink(join(w.base, "a"), join(w.base, "b"));
    expect((await fails(w.universes.resolve({ cwd: join(w.base, "a") }))).message).toContain(
      "cannot be resolved",
    );
  });
});

describe("the root", () => {
  it("can be another folder", async () => {
    const u = await w.universes.resolve({ cwd: w.project, root: "..", level: "read" });
    expect(u.root).toBe(w.home);
    expect(u.level).toBe("read");
  });

  it("cannot be the whole disk", async () => {
    expect((await fails(w.universes.resolve({ cwd: w.project, root: "/" }))).message).toContain(
      "whole disk",
    );
  });

  it("cannot be inside a protected folder", async () => {
    const r = await fails(w.universes.resolve({ cwd: w.project, root: join(w.home, ".ssh") }));
    expect(r.message).toContain("inside a protected path");
  });

  it("can be the home folder: the secrets inside it stay closed", async () => {
    const u = await w.universes.resolve({ cwd: w.project, root: w.home });
    expect((await w.universes.check(u, ".ssh/id_rsa", "read")).allowed).toBe(false);
    expect((await w.universes.check(u, ".zshrc", "read")).allowed).toBe(true);
    expect((await w.universes.check(u, ".zshrc", "write")).rule).toBe("read-only-path");
  });
});

describe("the project file", () => {
  it("adds zones, a level and domains, and says where they come from", async () => {
    await mkdir(join(w.project, "docs"));
    await projectFile(w.project, {
      version: 1,
      level: "read-write",
      zones: [{ path: "docs", level: "read" }],
      allowedDomains: ["registry.npmjs.org"],
    });
    const u = await w.universes.resolve({ cwd: w.project, providerDomains: ["api.anthropic.com"] });
    expect(u.projectFile).toBe(join(w.project, ".pinux", "universe.json"));
    expect(u.zones).toEqual([
      { path: join(w.project, "docs"), level: "read", origin: "project-file" },
    ]);
    expect(u.allowedDomains.map((d) => [d.pattern, d.origin])).toEqual([
      ["api.anthropic.com", "provider"],
      ["registry.npmjs.org", "project-file"],
    ]);
    expect((await w.universes.check(u, "docs/readme.md", "write")).allowed).toBe(false);
    expect((await w.universes.check(u, "src/main.ts", "write")).allowed).toBe(true);
  });

  it("can narrow the project folder to read-only", async () => {
    await projectFile(w.project, { version: 1, level: "read" });
    const u = await w.universes.resolve({ cwd: w.project });
    expect((await w.universes.check(u, "src/main.ts", "write")).allowed).toBe(false);
    expect((await w.universes.check(u, "src/main.ts", "read")).allowed).toBe(true);
  });

  it("is ignored when asked", async () => {
    await projectFile(w.project, { version: 1, level: "none" });
    const u = await w.universes.resolve({ cwd: w.project, useProjectFile: false });
    expect(u.level).toBe("read-write");
  });

  it.each([
    ["a path with ..", "../outside"],
    ["an absolute path", "/etc"],
    ["the home folder", "~"],
  ])("cannot open a zone outside the project: %s", async (_name, path) => {
    await projectFile(w.project, {
      version: 1,
      level: "read-write",
      zones: [{ path, level: "read" }],
    });
    const r = await fails(w.universes.resolve({ cwd: w.project }));
    expect(r.code).toBe("UNIVERSE_CONFIG_INVALID");
    expect(r.message).toContain("outside the project folder");
    expect(r.message).toContain("universe.json");
  });

  it("cannot open a zone through a link that points outside", async () => {
    await symlink(w.outside, join(w.project, "shared"));
    await projectFile(w.project, {
      version: 1,
      level: "read-write",
      zones: [{ path: "shared", level: "read-write" }],
    });
    expect((await fails(w.universes.resolve({ cwd: w.project }))).message).toContain(
      "outside the project folder",
    );
  });

  it("cannot open a protected path even inside the project", async () => {
    await projectFile(w.project, {
      version: 1,
      level: "read-write",
      zones: [{ path: ".git/hooks", level: "read-write" }],
    });
    expect((await fails(w.universes.resolve({ cwd: w.project }))).message).toContain(
      "cannot be opened as read-write",
    );
  });

  it("can hide a folder", async () => {
    await mkdir(join(w.project, "vendor"));
    await projectFile(w.project, {
      version: 1,
      level: "read-write",
      zones: [{ path: "vendor", level: "none" }],
    });
    const u = await w.universes.resolve({ cwd: w.project });
    expect((await w.universes.check(u, "vendor/x.js", "read")).reason).toContain("hidden");
  });

  it("reports an invalid file with its path and field", async () => {
    await projectFile(w.project, { version: 1, allowedDomains: ["https://x.example"] });
    const r = await fails(w.universes.resolve({ cwd: w.project }));
    expect(r.message).toContain("allowedDomains.0");
    expect(r.message).toContain("universe.json");
  });

  it("must be a regular file of a sensible size", async () => {
    await mkdir(join(w.project, ".pinux", "universe.json"), { recursive: true });
    expect((await fails(w.universes.resolve({ cwd: w.project }))).message).toContain(
      "regular file",
    );
    await rm(join(w.project, ".pinux"), { recursive: true });
    await mkdir(join(w.project, ".pinux"));
    await writeFile(join(w.project, ".pinux", "universe.json"), " ".repeat(70 * 1024));
    expect((await fails(w.universes.resolve({ cwd: w.project }))).message).toContain("64 KiB");
  });

  it("is not searched for in a parent folder", async () => {
    await projectFile(w.home, { version: 1, level: "none" });
    expect((await w.universes.resolve({ cwd: w.project })).level).toBe("read-write");
  });

  it("applies its level to the project folder when the root is another folder", async () => {
    await projectFile(w.project, { version: 1, level: "read" });
    const u = await w.universes.resolve({ cwd: w.project, root: w.home });
    expect(u.level).toBe("read-write");
    expect((await w.universes.check(u, "proj/src/main.ts", "write")).allowed).toBe(false);
  });
});

describe("options", () => {
  it("override the project file on the same folder", async () => {
    await mkdir(join(w.project, "docs"));
    await projectFile(w.project, {
      version: 1,
      level: "read-write",
      zones: [{ path: "docs", level: "none" }],
    });
    const u = await w.universes.resolve({
      cwd: w.project,
      zones: [{ path: "docs", level: "read" }],
      origin: "option",
    });
    expect(u.zones).toEqual([{ path: join(w.project, "docs"), level: "read", origin: "option" }]);
  });

  it("can open a folder outside the project, read-only", async () => {
    const u = await w.universes.resolve({
      cwd: w.project,
      zones: [{ path: "../../outside", level: "read" }],
    });
    expect((await w.universes.check(u, w.canary, "read")).allowed).toBe(true);
    expect((await w.universes.check(u, w.canary, "write")).allowed).toBe(false);
  });

  it("cannot open a protected folder", async () => {
    const r = await fails(
      w.universes.resolve({ cwd: w.project, zones: [{ path: "~/.ssh", level: "read" }] }),
    );
    expect(r.message).toContain("protected");
  });

  it("can open a startup file for reading but not for writing", async () => {
    const read = await w.universes.resolve({
      cwd: w.project,
      zones: [{ path: "~/.zshrc", level: "read" }],
    });
    expect((await w.universes.check(read, "~/.zshrc", "read")).allowed).toBe(true);
    const write = await fails(
      w.universes.resolve({ cwd: w.project, zones: [{ path: "~/.zshrc", level: "read-write" }] }),
    );
    expect(write.message).toContain("cannot be opened as read-write");
  });

  it("protects what the caller lists, such as the folders of other accounts", async () => {
    const other = join(w.base, "other-account");
    await mkdir(other);
    const u = await w.universes.resolve({
      cwd: w.project,
      root: w.base,
      protect: [other],
    });
    expect((await w.universes.check(u, join(other, "creds"), "read")).rule).toBe("protected-path");
  });

  it("add domains with their origin and drop duplicates", async () => {
    const u = await w.universes.resolve({
      cwd: w.project,
      providerDomains: ["a.example"],
      allowDomains: ["a.example", "B.example"],
      origin: "option",
    });
    expect(u.allowedDomains).toEqual([
      { pattern: "a.example", origin: "provider" },
      { pattern: "b.example", origin: "option" },
    ]);
  });

  it("refuse a domain that is not valid", async () => {
    const r = await fails(w.universes.resolve({ cwd: w.project, allowDomains: ["*"] }));
    expect(r.message).toContain("allowDomains.0");
    expect(r.message).toContain("every host");
  });
});

describe("running with no boundary", () => {
  it("needs a reason", async () => {
    const r = await fails(w.universes.resolve({ cwd: w.project, unrestricted: { reason: "  " } }));
    expect(r.message).toContain("needs a reason");
  });

  it("is explicit, allows everything and emits `universe.disabled`", async () => {
    const u = await w.universes.resolve({
      cwd: w.project,
      unrestricted: { reason: "trusted container" },
    });
    expect(u.unrestricted).toEqual({ reason: "trusted container" });
    expect((await w.universes.check(u, "~/.ssh/id_rsa", "write")).rule).toBe("unrestricted");
    expect(w.events).toEqual([
      { name: "universe.disabled", payload: { reason: "trusted container" } },
    ]);
  });
});

describe("assert and report", () => {
  it("throws UNIVERSE_ESCAPE with the path, the access and the rule", async () => {
    const u = await w.universes.resolve({ cwd: w.project });
    const r = await w.universes.assert(u, w.canary, "read").then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(isUniverseError(r, "UNIVERSE_ESCAPE")).toBe(true);
    expect((r as { details?: unknown }).details).toEqual({
      path: w.canary,
      access: "read",
      rule: "outside-universe",
    });
    await expect(w.universes.assert(u, "src/main.ts", "write")).resolves.toBeUndefined();
  });

  it("report emits `universe.violation`", () => {
    const violation = {
      kind: "network",
      target: "example.com:443",
      rule: "not allowed",
      via: "proxy",
    } as const;
    w.universes.report(violation);
    expect(w.events).toEqual([{ name: "universe.violation", payload: violation }]);
  });
});

describe("stopping", () => {
  it("stops the Confinement Plug with the harness, so it cannot keep the process alive", async () => {
    const { Harness, bind, definePlug } = await import("@pinux/harness");
    const { ConfinementPort, nodeUniverse, universeModule } = await import("../src/index.js");
    let disposed = 0;
    const plug = definePlug({
      name: "c",
      provides: [
        bind(ConfinementPort, {
          id: "c",
          available: () => Promise.resolve({ available: true }),
          wrap: () => Promise.reject(new Error("unused")),
          dispose: () => {
            disposed += 1;
            return Promise.resolve();
          },
        }),
      ],
    });
    const harness = await Harness.create({
      modules: [universeModule()],
      plugs: [await nodeUniverse({ home: w.home }), plug],
      home: join(w.base, "h2"),
    });
    await harness.stop();
    expect(disposed).toBe(1);
  });
});
